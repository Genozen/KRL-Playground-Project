// ===================== sim.js : controller (ties robot, cell, interpreter) =====================
const NULLF = () => ({ $t: 'FRAME', X: 0, Y: 0, Z: 0, A: 0, B: 0, C: 0 });
function asFrame(v) { return { $t: 'FRAME', X: v.X || 0, Y: v.Y || 0, Z: v.Z || 0, A: v.A || 0, B: v.B || 0, C: v.C || 0 }; }

class Sim {
  constructor(seed) {
    this.sys = {
      tool: NULLF(), base: NULLF(), ov: 100, mode: 'T1',
      velCP: 0.5, velOri1: 200, velOri2: 200, accCP: 2.0,
      velAxis: [100, 100, 100, 100, 100, 100], accAxis: [100, 100, 100, 100, 100, 100], apo: { CVEL: 100, CPTP: 10, CDIS: 10, CORI: 10 },
    };
    this.robot = new Robot(this.sys); this.cell = new Cell(seed);
    this.time = 0; this.waiters = []; this.msgs = []; this.state = 'idle';
    this.timers = []; for (let i = 0; i <= 16; i++) this.timers.push({ acc: 0, stopped: true, t0: 0 });
    this.interp = null; this.line = null; this.jog = null; this.pulses = [];
    this.lastOvh = null; this.lastEoe = null; this.listeners = {};
    this.toolData = []; this.baseData = [];
    this.trace = []; this.cycle = 0;
    this.builtins = this.makeBuiltins();
  }
  on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
  fire(ev, d) { (this.listeners[ev] || []).forEach(f => f(d)); }
  msg(type, text) { const m = { type, text, t: this.time, id: Math.random() }; this.msgs.push(m); if (this.msgs.length > 200) this.msgs.shift(); this.fire('msg', m); }

  // ---------- host API used by interpreter ----------
  setLine(file, line) { this.line = { file, line }; }
  waitUntil(fn, ignorePause) {
    return new Promise(res => { if (fn()) return res(); this.waiters.push({ fn, res, ignorePause }); });
  }
  waitSec(t, abortFn) { return new Promise(res => { if (t <= 0) return res(); this.waiters.push({ remaining: t, res, abortFn }); }); }
  nextFrame() { return new Promise(res => this.waiters.push({ frame: true, res })); }
  onState() { this.fire('state'); }
  onStack(s) { this.callStack = s; }
  async execMotion(plan, kw) {
    if (this.robot.plan) this.robot.abort();
    try { await this.robot.start(plan); }
    catch (e) { throw new KrlError(e.message, this.line && this.line.line, this.line && this.line.file); }
  }
  timerGet(i) { const t = this.timers[i]; return Math.round(t.stopped ? t.acc : t.acc + (this.time - t.t0) * 1000); }

  installSystemVars(I) {
    const S = this.sys, sim = this;
    const chk = (i, n) => { if (i < 1 || i > n) I.err(`Index ${i} out of range (1..${n})`); };
    I.sysVar('$IN', { type: 'BOOL', ro: true, elemGet: i => { chk(i, 64); return sim.cell.inputs()[i]; }, elemSet: () => I.err('$IN is write-protected') });
    I.sysVar('$OUT', { type: 'BOOL', elemGet: i => { chk(i, 64); return sim.cell.out[i]; }, elemSet: (i, v) => { chk(i, 64); sim.cell.setOut(i, v); } });
    I.sysVar('$POS_ACT', { type: 'E6POS', ro: true, get: () => sim.robot.posAct() });
    I.sysVar('$AXIS_ACT', { type: 'E6AXIS', ro: true, get: () => { const q = sim.robot.q; return { $t: 'E6AXIS', A1: q[0], A2: q[1], A3: q[2], A4: q[3], A5: q[4], A6: q[5], E1: 0, E2: 0, E3: 0, E4: 0, E5: 0, E6: 0 }; } });
    I.sysVar('$BASE', { type: 'FRAME', get: () => asFrame(S.base), set: v => { S.base = asFrame(v); sim.fire('frames'); } });
    I.sysVar('$TOOL', { type: 'FRAME', get: () => asFrame(S.tool), set: v => { S.tool = asFrame(v); sim.fire('frames'); } });
    I.sysVar('$NULLFRAME', { type: 'FRAME', ro: true, get: NULLF });
    I.sysVar('$WORLD', { type: 'FRAME', ro: true, get: NULLF });
    I.sysVar('$VEL', { type: 'VEL_STRUC', get: () => ({ $t: 'VEL_STRUC', CP: S.velCP, ORI1: S.velOri1, ORI2: S.velOri2 }), set: v => { if (v.CP !== undefined) S.velCP = Math.max(0.001, Math.min(2, v.CP)); if (v.ORI1 !== undefined) S.velOri1 = v.ORI1; if (v.ORI2 !== undefined) S.velOri2 = v.ORI2; } });
    I.sysVar('$ACC', { type: 'ACC_STRUC', get: () => ({ $t: 'ACC_STRUC', CP: S.accCP, ORI1: 400, ORI2: 400 }), set: v => { if (v.CP !== undefined) S.accCP = Math.max(0.1, v.CP); } });
    I.sysVar('$APO', { type: 'APO_STRUC', get: () => Object.assign({ $t: 'APO_STRUC' }, S.apo), set: v => Object.assign(S.apo, v) });
    I.sysVar('$VEL_AXIS', { type: 'INT', elemGet: i => { chk(i, 6); return S.velAxis[i - 1]; }, elemSet: (i, v) => { chk(i, 6); S.velAxis[i - 1] = Math.max(1, Math.min(100, v)); } });
    I.sysVar('$ACC_AXIS', { type: 'INT', elemGet: i => { chk(i, 6); return S.accAxis[i - 1]; }, elemSet: (i, v) => { chk(i, 6); S.accAxis[i - 1] = Math.max(1, Math.min(100, v)); } });
    I.sysVar('$OV_PRO', { type: 'INT', get: () => S.ov, set: v => { S.ov = Math.max(0, Math.min(100, v)); sim.fire('ov'); } });
    I.sysVar('$MODE_OP', { type: 'ENUM', ro: true, get: () => '#' + S.mode });
    I.sysVar('$TIMER', { type: 'INT', elemGet: i => { chk(i, 16); return sim.timerGet(i); }, elemSet: (i, v) => { chk(i, 16); const t = sim.timers[i]; t.acc = v; t.t0 = sim.time; } });
    I.sysVar('$TIMER_STOP', { type: 'BOOL', elemGet: i => { chk(i, 16); return sim.timers[i].stopped; }, elemSet: (i, v) => { chk(i, 16); const t = sim.timers[i]; if (v && !t.stopped) { t.acc = sim.timerGet(i); t.stopped = true; } else if (!v && t.stopped) { t.t0 = sim.time; t.stopped = false; } } });
    I.sysVar('$ACT_TOOL', { type: 'INT', get: () => sim.actIndex('tool'), set: v => { try { sim.selectTool(v); } catch (e) { I.err(e.message); } } });
    I.sysVar('$ACT_BASE', { type: 'INT', get: () => sim.actIndex('base'), set: v => { try { sim.selectBase(v); } catch (e) { I.err(e.message); } } });
    this.I = I;
  }
  // tool / base data from $config
  cfgArray(name, i) { const I = this.I || this.cfgInterp; const r = I && I.globals.get(name); return r && r.value ? r.value[i - 1] : undefined; }
  actIndex(kind) {
    const cur = kind === 'tool' ? this.sys.tool : this.sys.base; const name = kind === 'tool' ? 'TOOL_DATA' : 'BASE_DATA';
    const same = (a, b) => b && ['X', 'Y', 'Z', 'A', 'B', 'C'].every(k => Math.abs((a[k] || 0) - (b[k] || 0)) < 1e-6);
    if (['X', 'Y', 'Z', 'A', 'B', 'C'].every(k => Math.abs(cur[k] || 0) < 1e-9)) return 0;
    for (let i = 1; i <= 16; i++) if (same(cur, this.cfgArray(name, i))) return i;
    return -1;
  }
  selectTool(n) { if (n === 0) this.sys.tool = NULLF(); else { const f = this.cfgArray('TOOL_DATA', n); if (!f) throw new Error(`TOOL_DATA[${n}] not defined`); this.sys.tool = asFrame(f); } this.fire('frames'); }
  selectBase(n) { if (n === 0) this.sys.base = NULLF(); else { const f = this.cfgArray('BASE_DATA', n); if (!f) throw new Error(`BASE_DATA[${n}] not defined`); this.sys.base = asFrame(f); } this.fire('frames'); }

  makeBuiltins() {
    const sim = this;
    const num = (I, v, n) => { if (typeof v !== 'number') I.err(`${n}: number expected`); return v; };
    const setG = (I, name, v) => { const r = I.globals.get(name); if (r) r.value = v; };
    const fmt = (I, text, args) => {
      if (typeof text !== 'string') I.err('MsgNotify: text must be a string');
      return text.replace(/%(\d)/g, (m, d) => { const v = args[+d - 1]; return v === undefined ? m : fmtVal(v).replace(/^"|"$/g, ''); });
    };
    return {
      SIN: { n: 1, f: ([a]) => Math.sin(num(this.I, a, 'SIN') * D2R) },
      COS: { n: 1, f: ([a]) => Math.cos(num(this.I, a, 'COS') * D2R) },
      TAN: { n: 1, f: ([a]) => Math.tan(num(this.I, a, 'TAN') * D2R) },
      ASIN: { n: 1, f: function ([a]) { if (typeof a !== 'number' || Math.abs(a) > 1) this.err('ASIN: value must be between -1 and 1'); return Math.asin(a) * R2D; } },
      ACOS: { n: 1, f: function ([a]) { if (typeof a !== 'number' || Math.abs(a) > 1) this.err('ACOS: value must be between -1 and 1'); return Math.acos(a) * R2D; } },
      ATAN2: { n: 2, f: ([y, x]) => Math.atan2(y, x) * R2D },
      SQRT: { n: 1, f: function ([a]) { if (a < 0) this.err('SQRT of negative number'); return Math.sqrt(a); } },
      ABS: { n: 1, f: ([a]) => Math.abs(a) },
      INV_POS: { n: 1, f: function ([a]) { if (!isStruct(a)) this.err('INV_POS: FRAME expected'); return Object.assign({ $t: 'FRAME' }, TtoFrame(tinv(frameToT(a)))); } },
      BAS: {
        nmin: 1, n: 2, f: function (args) {
          const [what, val] = args; const S = sim.sys;
          switch (what) {
            case '#INITMOV': S.velAxis = [100, 100, 100, 100, 100, 100]; S.accAxis = [100, 100, 100, 100, 100, 100]; S.velCP = 0.5; S.velOri1 = 200; S.velOri2 = 200; S.accCP = 2.0; break;
            case '#VEL_PTP': S.velAxis = S.velAxis.map(() => Math.max(1, Math.min(100, val))); break;
            case '#ACC_PTP': S.accAxis = S.accAxis.map(() => Math.max(1, Math.min(100, val))); break;
            case '#VEL_CP': S.velCP = Math.max(0.001, Math.min(2, val)); break;
            case '#ACC_CP': S.accCP = Math.max(0.1, val); break;
            case '#TOOL': try { sim.selectTool(val); } catch (e) { this.err(e.message); } break;
            case '#BASE': try { sim.selectBase(val); } catch (e) { this.err(e.message); } break;
            case '#PTP_PARAMS': case '#CP_PARAMS': break;
            default: sim.msg('warn', `BAS(${what}) ignored by simulator`);
          }
        }
      },
      MSGNOTIFY: { nmin: 1, n: 4, f: function ([t, ...a]) { sim.msg('info', fmt(this, t, a)); } },
      MSGQUIT: { nmin: 1, n: 4, f: function ([t, ...a]) { sim.msg('ack', fmt(this, t, a)); } },
      PULSE: {
        n: 3, refArgs: [0], f: async function ([r, v, t]) {
          if (typeof v !== 'boolean' || typeof t !== 'number') this.err('PULSE(signal, BOOL, time)');
          const set = async x => (r.async ? await r.set(x) : r.set(x));
          await set(v); sim.pulses.push({ until: sim.time + t, set: () => set(!v) });
        }
      },
      OVH_SNAP: {
        n: 0, f: async function () {
          const res = sim.cell.ovhSnap(sim.robot.q); sim.lastOvh = res; sim.fire('ovh', res);
          await sim.waitSec(0.12, () => this.abortFlag);
          setG(this, 'VIS_COUNT', res.count);
          if (res.ok) { setG(this, 'VIS_PART', res.frame); setG(this, 'VIS_COLOR', res.color); setG(this, 'VIS_SCORE', res.score); }
          else sim.msg('warn', 'OVH_SNAP: ' + res.reason);
          return res.ok;
        }
      },
      EOE_SNAP: {
        n: 0, f: async function () {
          const res = sim.cell.eoeSnap(sim.robot.q); sim.lastEoe = res; sim.fire('eoe', res);
          await sim.waitSec(0.08, () => this.abortFlag);
          if (res.ok) { setG(this, 'VIS_MARK', res.frame); setG(this, 'VIS_MARK_ID', res.id); }
          else sim.msg('warn', 'EOE_SNAP: ' + res.reason);
          return res.ok;
        }
      },
    };
  }

  // ---------- program control ----------
  load(files) {
    try {
      const I = new KrlInterp(this);
      I.load(files);
      this.interp = I; this.files = files; this.state = 'idle';
      return true;
    } catch (e) {
      if (!e.krl) throw e;
      this.msg('error', `Syntax error in ${e.file}, line ${e.line}: ${e.message}`);
      this.fire('error', e); return false;
    }
  }
  // parse $config only (for jogging/tool selection before a program runs)
  loadConfig(cfg) {
    const I = new KrlInterp(this); I.cfgP = new KrlParser(cfg, '$config.dat').parseDat(); I.datP = { stmts: [] };
    I.globals = new Map(); this.installSystemVars(I);
    const p = (async () => { for (const s of I.cfgP.stmts) await I.execSimple(s); })();
    this.cfgInterp = I; return p;
  }
  async start(stepMode, files) {
    if (this.state === 'running') {
      const I = this.interp; I.stepMode = !!stepMode; I.paused = false; this.fire('state'); return;
    }
    if (files && !this.load(files)) { this.state = 'error'; this.fire('state'); return; }
    if (!this.interp) return;
    if (this.cell.collided) { this.msg('error', 'Robot is in collision – jog it free or reset the cell'); return; }
    this.state = 'running'; this.jog = null; this.cycle++;
    this.fire('state');
    this.msg('info', `Program ${this.files.srcName} started${stepMode ? ' (step mode)' : ''}`);
    const r = await this.interp.run(stepMode);
    if (r.error) {
      this.state = 'error'; this.robot.abort();
      this.msg('error', `${r.error.file || ''} line ${r.error.line || '?'}: ${r.error.message}`);
      this.fire('error', r.error);
    } else if (r.aborted) { this.state = 'idle'; }
    else { this.state = 'done'; this.msg('info', `Program ${this.files.srcName} finished`); }
    this.callStack = [];
    this.fire('state');
  }
  stop() { if (this.interp && this.state === 'running') { this.interp.paused = true; this.fire('state'); } }
  get status() { return this.state === 'running' ? (this.paused ? 'paused' : 'running') : this.state; }
  reset() {
    if (this.interp) { this.interp.abortFlag = true; this.interp.paused = false; }
    this.robot.abort();
    for (const w of this.waiters) w.res(); this.waiters = []; this.pulses = []; this.jog = null;
    this.state = 'idle'; this.line = null; this.callStack = []; this.fire('state');
  }
  get paused() { return !!(this.interp && this.interp.running && this.interp.paused); }

  // ---------- jogging ----------
  jogStart(mode, idx, dir) {
    if (this.state === 'running' && !this.paused) { this.msg('warn', 'Stop the program before jogging'); return; }
    if (this.robot.plan) { this.msg('warn', 'Motion in progress'); return; }
    this.jog = { mode, idx, dir };
  }
  jogStop() { this.jog = null; }
  jogFrameT() { // jog reference frame (world rotation)
    const j = this.jog; if (j.mode === 'world') return { R: I3.slice(), p: [0, 0, 0] };
    if (j.mode === 'base') return frameToT(this.sys.base);
    return this.robot.tcpWorld();
  }
  jogStep(dt) {
    const j = this.jog; if (!j || this.robot.plan) return;
    const ov = this.sys.ov / 100 * (this.sys.mode === 'T1' ? 1 : 1);
    const R = this.robot;
    if (j.mode === 'axis') {
      const q = R.q.slice(); q[j.idx] += j.dir * 30 * ov * dt;
      const l = checkLimits(q); if (l) { this.msg('warn', l); this.jog = null; return; }
      R.q = q; return;
    }
    const v = 120 * ov * dt, w = 25 * ov * dt;
    const Tw = R.tcpWorld(); const F = this.jogFrameT();
    let Tn;
    if (j.idx < 3) {
      const d = [0, 0, 0]; d[j.idx] = j.dir * v; const dw = m3v(F.R, d);
      Tn = { R: Tw.R, p: [Tw.p[0] + dw[0], Tw.p[1] + dw[1], Tw.p[2] + dw[2]] };
    } else {
      // A about Z, B about Y, C about X of the jog frame, around the TCP
      const ax = [rotZ, rotY, rotX][j.idx - 3](j.dir * w);
      const Rw = m3mul(m3mul(F.R, ax), m3T(F.R));
      Tn = { R: m3mul(Rw, Tw.R), p: Tw.p };
    }
    const r = ik(tmul(Tn, tinv(R.tool)), R.q);
    if (r.err) { this.msg('warn', 'Jog: ' + r.err); this.jog = null; return; }
    for (let k = 0; k < 6; k++) if (Math.abs(r.q[k] - R.q[k]) > 8) { this.msg('warn', 'Jog: wrist singularity – jog A5 away from 0°'); this.jog = null; return; }
    R.q = r.q;
  }
  jogIncrement(mode, idx, dir, inc) {
    if ((this.state === 'running' && !this.paused) || this.robot.plan) return;
    const R = this.robot;
    try {
      if (mode === 'axis') { const q = R.q.slice(); q[idx] += dir * inc; this.robot.start(R.planPTPJoints(q)).catch(e => this.msg('warn', e.message)); return; }
      this.jog = { mode, idx, dir }; const F = this.jogFrameT(); this.jog = null;
      const Tw = R.tcpWorld(); let Tn;
      if (idx < 3) { const d = [0, 0, 0]; d[idx] = dir * inc; const dw = m3v(F.R, d); Tn = { R: Tw.R, p: Tw.p.map((v, i) => v + dw[i]) }; }
      else { const ax = [rotZ, rotY, rotX][idx - 3](dir * inc); Tn = { R: m3mul(m3mul(m3mul(F.R, ax), m3T(F.R)), Tw.R), p: Tw.p }; }
      this.robot.start(R.planLINWorld(Tw, Tn, 'Jog')).catch(e => this.msg('warn', e.message));
    } catch (e) { this.msg('warn', e.message); }
  }

  // ---------- main step ----------
  step(dt) {
    const paused = this.paused;
    if (!paused) this.robot.update(dt);
    if (this.jog) this.jogStep(dt);
    this.time += dt;
    for (let i = this.pulses.length - 1; i >= 0; i--) if (this.time >= this.pulses[i].until) { const p = this.pulses.splice(i, 1)[0]; Promise.resolve(p.set()).catch(() => { }); }
    const hit = this.cell.step(dt, this.robot.q);
    if (hit) {
      this.msg('error', 'COLLISION: ' + hit + ' – robot stopped');
      this.jog = null;
      if (this.robot.plan) this.robot.abort(new Error('Collision detected: ' + hit));
      this.fire('collision', hit);
    }
    // trace
    const tcp = this.cell.gripT(this.robot.q).p;
    const last = this.trace[this.trace.length - 1];
    if (!last || Math.hypot(tcp[0] - last[0], tcp[1] - last[1], tcp[2] - last[2]) > 3) { this.trace.push(tcp); if (this.trace.length > 1500) this.trace.shift(); }
    // waiters
    const ws = this.waiters; this.waiters = [];
    for (const w of ws) {
      let done = false;
      if (w.frame) done = true;
      else if (w.remaining !== undefined) { if (w.abortFn && w.abortFn()) done = true; else if (!paused) { w.remaining -= dt; done = w.remaining <= 0; } }
      else if (w.ignorePause || !paused) { try { done = w.fn(); } catch (e) { done = true; } }
      if (done) w.res(); else this.waiters.push(w);
    }
  }
}
