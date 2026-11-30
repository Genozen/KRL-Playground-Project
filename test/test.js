// Headless test suite: node test/test.js   (npm test)
// Runs without a browser: kinematics, interpreter, example programs, and the code samples in docs/KRL-reference.md.
const fs = require('fs'), path = require('path');
const load = require('./load.js');
const L = load(['math.js', 'krl.js', 'robot.js', 'cell.js', 'sim.js', 'programs.js']);

let failed = 0, passed = 0;
function ok(cond, name, extra) {
  if (cond) { passed++; console.log('  ok   ' + name); }
  else { failed++; console.log('  FAIL ' + name + (extra ? '\n       ' + extra : '')); }
}
const tick = () => new Promise(r => setImmediate(r));

// Run one program headlessly; returns {state, msgs, sim}
async function runProgram(src, dat, opts = {}) {
  const sim = new L.Sim(opts.seed || 12345);
  sim.sys.mode = 'AUT';
  if (opts.random === false) { sim.cell.randomize = false; sim.cell.reset(); }
  await sim.loadConfig(L.CONFIG_DAT);
  const msgs = []; sim.on('msg', m => msgs.push(m));
  const files = { cfg: L.CONFIG_DAT, src, dat: dat || 'DEFDAT t\nENDDAT\n', srcName: 't.src', datName: 't.dat' };
  let done = false; sim.start(false, files).then(() => done = true);
  const maxT = opts.maxT || 120, stopAt = opts.stopWhen;
  while (!done && sim.time < maxT) {
    sim.step(1 / 60); await tick();
    if (stopAt && stopAt(sim)) { sim.reset(); await tick(); break; }
  }
  return { state: sim.state, msgs, sim, errors: msgs.filter(m => m.type === 'error').map(m => m.text) };
}

(async () => {
  // ---------------------------------------------------------------- kinematics
  console.log('Kinematics');
  {
    let bad = 0, n = 0;
    const rng = L.mulberry32(7);
    for (let i = 0; i < 3000; i++) {
      const q = [(rng() * 2 - 1) * 160, -150 + rng() * 180, -100 + rng() * 240, (rng() * 2 - 1) * 170, (rng() * 2 - 1) * 110, (rng() * 2 - 1) * 300];
      if (Math.abs(q[4]) < 2) continue;
      const F = L.fk(q), r = L.ik(F, q.map(v => v + (rng() - 0.5) * 10)); n++;
      if (r.err) continue;
      const F2 = L.fk(r.q);
      const e = Math.hypot(...F.p.map((v, k) => v - F2.p[k])) + F.R.reduce((s, v, k) => s + Math.abs(v - F2.R[k]), 0);
      if (e > 1e-6) bad++;
    }
    ok(bad === 0, `IK reproduces FK for ${n} random poses`, `${bad} mismatches`);
    const f = { X: 450, Y: -450, Z: 340, A: 20, B: 0, C: 180 };
    const r = L.ik(L.frameToT(f), [0, -90, 90, 0, 0, 0]);
    const back = L.TtoFrame(L.fk(r.q));
    ok(!r.err && Math.abs(back.X - 450) < 1e-6 && Math.abs(back.A - 20) < 1e-6, 'IK for a downward pick pose');
    ok(!!L.ik(L.frameToT({ X: 3000, Y: 0, Z: 300, A: 0, B: 0, C: 180 })).err, 'IK reports unreachable targets');
  }

  // ---------------------------------------------------------------- interpreter
  console.log('Interpreter');
  const expectErr = async (name, src, re) => {
    const r = await runProgram(src, null, { maxT: 10 });
    ok(r.errors.some(e => re.test(e)), name, 'errors: ' + JSON.stringify(r.errors));
  };
  const expectMsgs = async (name, src, want, dat) => {
    const r = await runProgram(src, dat, { maxT: 20 });
    const got = r.msgs.filter(m => m.type === 'info' && !/^Program/.test(m.text)).map(m => m.text);
    ok(r.state === 'done' && JSON.stringify(got) === JSON.stringify(want), name, `state ${r.state}, got ${JSON.stringify(got)} errors ${JSON.stringify(r.errors)}`);
  };
  await expectErr('missing ENDIF is a syntax error', 'DEF a()\n IF TRUE THEN\n  $OUT[1]=TRUE\nEND', /ELSE or ENDIF expected, found END/);
  await expectErr('undeclared variable', 'DEF a()\n x = 5\nEND', /Variable X not declared/);
  await expectErr('BOOL into INT', 'DEF a()\n DECL INT i\n i = TRUE\nEND', /Type mismatch/);
  await expectErr('reading an unset variable', 'DEF a()\n DECL INT i\n i = i + 1\nEND', /not initialized/);
  await expectErr('writing an input', 'DEF a()\n $IN[1] = TRUE\nEND', /write-protected/);
  await expectErr('array index range', 'DEF a()\n DECL INT k[3]\n k[4] = 1\nEND', /out of range/);
  await expectErr('unreachable target', 'DEF a()\n BAS(#TOOL,1)\n PTP {X 2000, Y 0, Z 300, A 0, B 0, C 180}\nEND', /out of reach/);
  await expectErr('ASIN outside -1..1', 'DEF a()\n DECL REAL r\n r = ASIN(2)\nEND', /between -1 and 1/);
  await expectErr('unknown tool number', 'DEF a()\n $ACT_TOOL = 9\nEND', /TOOL_DATA\[9\] not defined/);
  await expectErr('DEF used as a function', 'DEF a()\n DECL INT i\n i = b()\nEND\nDEF b()\nEND', /is a DEF, not a DEFFCT/);
  await expectMsgs('INT and REAL division', 'DEF a()\n DECL INT i\n DECL REAL r\n i = 7/2\n r = 7/2.0\n MsgNotify("%1 %2", i, r)\nEND', ['3 3.5']);
  await expectMsgs('REAL into INT rounds', 'DEF a()\n DECL INT i\n i = 2.6\n MsgNotify("%1", i)\nEND', ['3']);
  await expectMsgs('DEFFCT and OUT parameter', 'DEF a()\n DECL INT k\n k = sq(4)\n add(k)\n MsgNotify("%1", k)\nEND\nDEFFCT INT sq(v:IN)\n DECL INT v\n RETURN v*v\nENDFCT\nDEF add(z:OUT)\n DECL INT z\n z = z + 100\nEND', ['116']);
  await expectMsgs('SWITCH with several values per CASE', 'DEF a()\n DECL INT i\n FOR i = 1 TO 3\n  SWITCH i\n  CASE 1\n   MsgNotify("one")\n  CASE 2,3\n   MsgNotify("x%1", i)\n  ENDSWITCH\n ENDFOR\nEND', ['one', 'x2', 'x3']);
  await expectMsgs('FOR with negative STEP, EXIT from LOOP', 'DEF a()\n DECL INT i, n\n FOR i = 6 TO 0 STEP -3\n  MsgNotify("%1", i)\n ENDFOR\n n = 0\n LOOP\n  n = n + 1\n  IF n >= 4 THEN\n   EXIT\n  ENDIF\n ENDLOOP\n MsgNotify("n%1", n)\nEND', ['6', '3', '0', 'n4']);
  await expectMsgs('partial aggregate keeps other components', 'DEF a()\n DECL FRAME f\n f = {X 1, Y 2, Z 3, A 0, B 0, C 0}\n f = {Z 9}\n MsgNotify("%1 %2 %3", f.X, f.Y, f.Z)\nEND', ['1 2 9']);
  await expectMsgs('geometric operator and INV_POS', 'DEF a()\n DECL FRAME f, g\n f = {X 10, Y 0, Z 0, A 90, B 0, C 0}\n g = f : {X 5, Y 0, Z 0, A 0, B 0, C 0}\n MsgNotify("%1 %2", g.X, g.Y)\n g = f : INV_POS(f)\n MsgNotify("%1", ABS(g.X) + ABS(g.A))\nEND', ['10 5', '0']);

  // ---------------------------------------------------------------- example programs
  console.log('Example programs');
  const ex = id => L.EXAMPLES.find(e => e.id === id);
  {
    const r = await runProgram(ex('basics').src, ex('basics').dat, { maxT: 60 });
    ok(r.state === 'done', '01 motion basics finishes', JSON.stringify(r.errors));
  }
  {
    const r = await runProgram(ex('io').src, ex('io').dat, { maxT: 90, random: false });
    ok(r.state === 'done' && r.sim.cell.results.length === 3, '02 I/O places 3 parts with random positions off', `state ${r.state}, placed ${r.sim.cell.results.length}, ${JSON.stringify(r.errors)}`);
  }
  {
    const r = await runProgram(ex('vision').src, ex('vision').dat, { maxT: 120, stopWhen: s => s.cell.results.length >= 8 });
    const res = r.sim.cell.results;
    const worst = Math.max(...res.map(x => Math.hypot(x.dx, x.dy)));
    ok(res.length >= 8 && r.errors.length === 0 && res.every(x => x.rating === 'PRECISE'), `03 vision cell places 8 parts precisely across a tray change (worst ${worst.toFixed(3)} mm)`, `${res.length} placed, ${JSON.stringify(res.map(x => x.rating))} ${JSON.stringify(r.errors)}`);
  }
  {
    const r = await runProgram(ex('sort').src, ex('sort').dat, { maxT: 240 });
    ok(r.state === 'done' && r.sim.cell.results.length === 6, '04 colour sort fills the tray', `state ${r.state}, placed ${r.sim.cell.results.length}, ${JSON.stringify(r.errors)}`);
  }

  // ---------------------------------------------------------------- reference samples
  console.log('Code samples in docs/KRL-reference.md');
  {
    const md = fs.readFileSync(path.join(__dirname, '../docs/KRL-reference.md'), 'utf8');
    const blocks = [...md.matchAll(/```krl\n([\s\S]*?)```/g)].map(m => m[1]);
    const docDat = 'DEFDAT t\nDECL E6POS P1={X 500.0,Y 0.0,Z 300.0,A 0.0,B 0.0,C 180.0}\nDECL E6POS P2={X 600.0,Y 100.0,Z 300.0,A 0.0,B 0.0,C 180.0}\nENDDAT\n';
    let parsed = 0;
    for (const [i, b] of blocks.entries()) {
      const head = b.replace(/^(\s*(;.*)?\n)*/, '');
      try {
        if (/^\s*DEFDAT/i.test(head)) { new L.KrlParser(b, 'doc.dat').parseDat(); }
        else if (/^\s*(&|DEF)/i.test(head)) {
          new L.KrlParser(b, 'doc.src').parseSrc();
          const r = await runProgram(b, docDat, { maxT: 60, random: false });
          ok(r.state === 'done', `sample ${i + 1} (${/DEF\s+(\w+)/i.exec(b)[1]}) runs without errors`, JSON.stringify(r.errors));
          if (/DEF out_demo/i.test(b)) ok(r.msgs.some(m => m.text === 'total is 10'), 'sample out_demo shows "total is 10"');
        } else { new L.KrlParser('DEF t()\n' + b + '\nEND\n', 'doc.src').parseSrc(); }
        parsed++;
      } catch (e) { ok(false, `sample ${i + 1} parses`, e.message + ' (line ' + e.line + ')\n' + b.split('\n').slice(0, 3).join('\n')); }
    }
    ok(parsed === blocks.length, `all ${blocks.length} KRL samples parse`);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
