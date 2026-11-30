// ===================== cell.js : conveyor, parts, gripper, tray, vision =====================
const CELL = {
  belt: { y: -450, z: 80, xMin: 320, xMax: 1320, half: 100, vmax: 120, stopX: 344, eyeX: 440, spawnX: 1250 },
  cube: 40,
  conveyorBase: { X: 450, Y: -450, Z: 80, A: 0, B: 0, C: 0 },
  ovh: { p: [450, -450, 850], vfov: 20, aspect: 4 / 3 },
  eoe: { mount: { X: 60, Y: 0, Z: 90, A: 0, B: 0, C: 0 }, vfov: 50, aspect: 4 / 3 },
  gripTcp: { X: 0, Y: 0, Z: 160, A: 0, B: 0, C: 0 },
  grip: { open: 70, empty: 26, speed: 180 },
  trayNom: { X: 480, Y: 400, Z: 20, A: 0, B: 0, C: 0 },
  trayHalf: [85, 120],
  slots: [[-35, -70], [35, -70], [-35, 0], [35, 0], [-35, 70], [35, 70]],
  table: { x0: -450, x1: 1400, y0: -800, y1: 800 },
  colors: ['', 'red', 'green', 'blue', 'yellow'],
};
CELL.ovhT = { R: rotX(180), p: CELL.ovh.p.slice() };

class Cell {
  constructor(seed) {
    this.rng = mulberry32(seed || (Date.now() & 0xffffff));
    this.randomize = true; this.results = []; this.events = [];
    this.reset();
  }
  emit(type, data) { this.events.push({ type, data }); }
  reset() {
    this.parts = []; this.nextId = 1; this.out = new Array(65).fill(false);
    this.beltV = 0; this.beltPos = 0; this.eyeOverrun = 0;
    this.grip = { gap: CELL.grip.open, target: CELL.grip.open, held: null, rel: null, closing: false };
    this.tray = { present: true, exch: 0, T: null, offset: null };
    this.newTray();
    this.results = [];
    for (const x of [700, 950, 1200]) this.spawn(x);
    this.collided = false;
    this.emit('reset');
  }
  newTray() {
    const r = this.rng;
    const off = this.randomize ? { dx: (r() * 2 - 1) * 12, dy: (r() * 2 - 1) * 12, da: (r() * 2 - 1) * 5 } : { dx: 0, dy: 0, da: 0 };
    const n = CELL.trayNom;
    this.tray.offset = off;
    this.tray.T = frameToT({ X: n.X + off.dx, Y: n.Y + off.dy, Z: n.Z, A: n.A + off.da, B: 0, C: 0 });
    this.tray.present = true; this.tray.gen = (this.tray.gen || 0) + 1;
    this.emit('tray');
  }
  spawn(x) {
    const r = this.rng;
    const y = CELL.belt.y + (this.randomize ? (r() * 2 - 1) * 35 : 0);
    const yaw = this.randomize ? (r() * 90 - 45) : 0;
    const color = 1 + Math.floor(r() * 4);
    const p = { id: this.nextId++, color, state: 'belt', T: { R: rotZ(yaw), p: [x, y, CELL.belt.z + CELL.cube / 2] } };
    this.parts.push(p); this.emit('spawn', p); return p;
  }
  // ---------- I/O ----------
  inputs() {
    const a = new Array(65).fill(false);
    const b = CELL.belt;
    a[1] = this.parts.some(p => p.state === 'belt' && Math.abs(p.T.p[0] - b.eyeX) <= CELL.cube / 2 && Math.abs(p.T.p[1] - b.y) < b.half);
    a[2] = !!this.grip.held && this.grip.gap <= CELL.cube + 0.5;
    a[3] = this.grip.gap >= CELL.grip.open - 0.05;
    a[4] = this.tray.present && this.tray.exch <= 0;
    return a;
  }
  setOut(i, v) {
    const old = this.out[i]; this.out[i] = v;
    if (i === 2 && v !== old) {
      if (v) { this.grip.target = CELL.grip.empty; this.grip.closing = true; }
      else { this.grip.target = CELL.grip.open; this.grip.closing = false; if (this.grip.held) this.release(); }
    }
    if (i === 4 && v && !old && this.tray.exch <= 0) {
      this.tray.exch = 2.5; this.tray.present = false;
      this.parts = this.parts.filter(p => p.state !== 'tray');
      this.emit('trayOut');
    }
  }
  gripT(q) { return tmul(fk(q), frameToT(CELL.gripTcp)); }
  camT(q) { return tmul(fk(q), frameToT(CELL.eoe.mount)); }
  // ---------- surfaces ----------
  inTray(x, y, margin = 0) {
    if (!this.tray.present) return false;
    const l = tpt(tinv(this.tray.T), [x, y, 0]);
    return Math.abs(l[0]) <= CELL.trayHalf[0] + margin && Math.abs(l[1]) <= CELL.trayHalf[1] + margin;
  }
  surfaceAt(x, y) {
    const b = CELL.belt, t = CELL.table;
    if (this.inTray(x, y)) return { z: CELL.trayNom.Z, kind: 'tray' };
    if (x >= b.xMin - 20 && x <= b.xMax && Math.abs(y - b.y) <= b.half + 15) return { z: b.z, kind: 'conveyor' };
    if (x >= t.x0 && x <= t.x1 && y >= t.y0 && y <= t.y1) return { z: 0, kind: 'table' };
    return { z: -750, kind: 'floor' };
  }
  // ---------- simulation step ----------
  step(dt, q) {
    const b = CELL.belt;
    // conveyor
    const vt = this.out[1] ? b.vmax : 0;
    const acc = this.out[1] ? b.vmax / 0.1 : b.vmax / 0.15;
    if (this.beltV < vt) this.beltV = Math.min(vt, this.beltV + acc * dt); else this.beltV = Math.max(vt, this.beltV - acc * dt);
    if (this.beltV > 0) {
      const d = this.beltV * dt; this.beltPos += d;
      const bp = this.parts.filter(p => p.state === 'belt').sort((a, c) => a.T.p[0] - c.T.p[0]);
      for (let k = 0; k < bp.length; k++) {
        const p = bp[k]; let minX = b.stopX;
        for (let j = 0; j < k; j++) { const o = bp[j]; if (Math.abs(o.T.p[1] - p.T.p[1]) < CELL.cube * 1.2) minX = Math.max(minX, o.T.p[0] + CELL.cube * 1.15); }
        p.T.p[0] = Math.max(Math.min(p.T.p[0], Math.max(minX, p.T.p[0] - d)), p.T.p[0] - d);
      }
      const nb = bp.length; const farthest = bp.length ? bp[bp.length - 1].T.p[0] : -1e9;
      if (nb < 6 && farthest < b.spawnX - 160) this.spawn(b.spawnX);
    }
    // gripper
    const g = this.grip;
    if (g.gap !== g.target) {
      const s = CELL.grip.speed * dt;
      g.gap = g.gap < g.target ? Math.min(g.target, g.gap + s) : Math.max(g.target, g.gap - s);
      if (g.closing && !g.held && g.gap <= CELL.cube + 0.5) {
        const cand = this.findGraspable(q);
        if (cand) { this.attach(cand, q); g.gap = CELL.cube; g.target = CELL.cube; }
      }
      if (g.closing && !g.held && g.gap <= g.target && g.target === CELL.grip.empty) this.emit('gripEmpty');
    }
    if (g.held) g.held.T = tmul(this.gripT(q), g.rel);
    // tray exchange
    if (this.tray.exch > 0) {
      this.tray.exch -= dt;
      if (this.tray.exch <= 0) { this.tray.exch = 0; this.newTray(); }
    }
    // collision
    const c = this.checkCollision(q);
    let hit = null;
    if (c && !this.collided) hit = c;
    this.collided = !!c;
    return hit;
  }
  findGraspable(q) {
    const Tg = this.gripT(q); const iTg = tinv(Tg);
    let best = null, bd = 1e9;
    for (const p of this.parts) {
      if (p === this.grip.held) continue;
      const rel = tmul(iTg, p.T);
      const [x, y, z] = rel.p;
      if (Math.abs(x) > 12 || Math.abs(y) > 14 || Math.abs(z) > 15) continue;
      if (rel.R[8] > -0.95) continue; // part not upright relative to gripper
      const M = m3mul(rotX(180), rel.R); const d = Math.atan2(M[3], M[0]) * R2D;
      if (Math.abs(wrap45(d)) > 15) continue;
      const dist = Math.hypot(x, y, z); if (dist < bd) { bd = dist; best = p; }
    }
    return best;
  }
  attach(p, q) {
    const Tg = this.gripT(q); const rel = tmul(tinv(Tg), p.T);
    const M = m3mul(rotX(180), rel.R); const d = Math.atan2(M[3], M[0]) * R2D;
    const snapped = d - wrap45(d);
    this.grip.rel = { R: m3mul(rotX(180), rotZ(snapped)), p: [0, 0, rel.p[2]] };
    this.grip.held = p; p.state = 'held'; p.slot = null;
    this.emit('grip', p);
  }
  release() {
    const p = this.grip.held; this.grip.held = null; this.grip.rel = null;
    const [x, y, zc] = p.T.p;
    const yaw = Math.atan2(p.T.R[3], p.T.R[0]) * R2D;
    let s = this.surfaceAt(x, y); let support = s.z, kind = s.kind;
    for (const o of this.parts) {
      if (o === p || o.state === 'held') continue;
      if (Math.abs(o.T.p[0] - x) < CELL.cube && Math.abs(o.T.p[1] - y) < CELL.cube) {
        const top = o.T.p[2] + CELL.cube / 2; if (top > support && top <= zc) { support = top; kind = 'part'; }
      }
    }
    const h = Math.max(0, zc - CELL.cube / 2 - support);
    let nx = x, ny = y, nyaw = yaw;
    if (h > 0.5) { nx += gauss(this.rng) * 0.03 * h; ny += gauss(this.rng) * 0.03 * h; nyaw += gauss(this.rng) * 0.05 * h; }
    p.T = { R: rotZ(nyaw), p: [nx, ny, support + CELL.cube / 2] };
    p.state = kind === 'conveyor' ? 'belt' : (kind === 'tray' ? 'tray' : 'table');
    this.emit('release', { part: p, drop: h });
    if (p.state === 'tray') {
      const L = tmul(tinv(this.tray.T), p.T);
      let bi = -1, bd = 1e9;
      CELL.slots.forEach((sxy, i) => { const d = Math.hypot(L.p[0] - sxy[0], L.p[1] - sxy[1]); if (d < bd) { bd = d; bi = i; } });
      const dx = L.p[0] - CELL.slots[bi][0], dy = L.p[1] - CELL.slots[bi][1];
      const da = wrap45(Math.atan2(L.R[3], L.R[0]) * R2D);
      const err = Math.hypot(dx, dy);
      const rating = (bd > 25) ? 'MISS' : (err <= 0.5 && Math.abs(da) <= 0.5) ? 'PRECISE' : (err <= 2 && Math.abs(da) <= 2) ? 'OK' : 'POOR';
      const res = { slot: bi + 1, dx, dy, da, drop: h, rating, color: p.color, kind: 'slot' };
      p.slot = bi + 1; this.results.push(res); this.emit('placed', res);
    }
  }
  // ---------- collisions ----------
  checkCollision(q) {
    const L = fkLinks(q);
    for (const k of [4, 6]) { const pz = L[k].p; const s = this.surfaceAt(pz[0], pz[1]); if (pz[2] < s.z + 30) return `Robot wrist collided with ${s.kind}`; }
    const Tg = this.gripT(q); const g = this.grip;
    const pts = [];
    for (const sy of [-1, 1]) {
      const yc = sy * (g.gap / 2 + 5);
      for (const xx of [-10, 10]) for (const yy of [-5, 5]) for (const zz of [0, -40]) pts.push([xx, yc + yy, zz]);
    }
    for (const xx of [-25, 25]) for (const yy of [-45, 45]) pts.push([xx, yy, -100]);
    const free = this.parts.filter(p => p !== g.held);
    const invs = free.map(p => tinv(p.T));
    const cand = (g.closing && !g.held) ? this.findGraspable(q) : null;
    for (const lp of pts) {
      const w = tpt(Tg, lp); const s = this.surfaceAt(w[0], w[1]);
      if (w[2] < s.z - 0.3) return `Gripper collided with ${s.kind}`;
      for (let i = 0; i < free.length; i++) {
        if (free[i] === cand) continue;
        const l = tpt(invs[i], w); if (Math.abs(l[0]) < 19.5 && Math.abs(l[1]) < 19.5 && Math.abs(l[2]) < 19.5) return 'Gripper collided with a part';
      }
    }
    if (g.held) {
      const h = g.held; const hc = [];
      for (const a of [-20, 20]) for (const b of [-20, 20]) for (const c of [-20, 20]) hc.push(tpt(h.T, [a, b, c]));
      for (const w of hc) {
        const s = this.surfaceAt(w[0], w[1]);
        if (w[2] < s.z - 0.3) return `Gripped part collided with ${s.kind}`;
        for (let i = 0; i < free.length; i++) { const l = tpt(invs[i], w); if (Math.abs(l[0]) < 19.7 && Math.abs(l[1]) < 19.7 && Math.abs(l[2]) < 19.7) return 'Gripped part collided with another part'; }
      }
    }
    return null;
  }
  // ---------- vision ----------
  robotPoints(q) {
    const L = fkLinks(q); const Tg = this.gripT(q);
    const pts = [L[2].p, L[3].p, L[4].p, L[6].p, Tg.p, tpt(L[6], [0, 0, 60])];
    return pts;
  }
  ovhSnap(q) {
    const b = CELL.belt, C = CELL.ovh;
    const res = { ok: false, count: 0, time: Date.now() };
    if (this.beltV > 1) { res.reason = 'Image blurred – conveyor is moving'; return res; }
    const tv = Math.tan(C.vfov / 2 * D2R), th = tv * C.aspect;
    for (const p of this.robotPoints(q)) {
      const d = C.p[2] - p[2];
      if (d > 0 && Math.abs(p[0] - C.p[0]) < th * d + 60 && Math.abs(p[1] - C.p[1]) < tv * d + 60) { res.reason = 'View blocked by robot'; return res; }
    }
    const zb = C.p[2] - b.z;
    const vis = this.parts.filter(p => p.state === 'belt' && Math.abs(p.T.p[0] - C.p[0]) < th * zb - 28 && Math.abs(p.T.p[1] - C.p[1]) < tv * zb - 28);
    res.count = vis.length;
    if (!vis.length) { res.reason = 'No part in field of view'; return res; }
    vis.sort((a, c) => Math.hypot(a.T.p[0] - 450, a.T.p[1] + 450) - Math.hypot(c.T.p[0] - 450, c.T.p[1] + 450));
    const p = vis[0]; const g = () => gauss(this.rng);
    const cb = CELL.conveyorBase;
    const yaw = Math.atan2(p.T.R[3], p.T.R[0]) * R2D;
    res.ok = true; res.part = p; res.color = p.color; res.score = 0.93 + this.rng() * 0.06;
    res.frame = { $t: 'FRAME', X: p.T.p[0] - cb.X + 0.4 + g() * 0.25, Y: p.T.p[1] - cb.Y - 0.3 + g() * 0.25, Z: p.T.p[2] - cb.Z + g() * 0.1, A: wrap45(yaw - cb.A + g() * 0.2), B: 0, C: 180 };
    res.corners = [[-20, -20], [20, -20], [20, 20], [-20, 20]].map(c => tpt(p.T, [c[0], c[1], 20]));
    res.center = tpt(p.T, [0, 0, 20]);
    return res;
  }
  markerT(i) { return tmul(this.tray.T, trans(CELL.slots[i][0], CELL.slots[i][1], 0.1)); }
  eoeSnap(q) {
    const res = { ok: false, time: Date.now() };
    const Tc = this.camT(q), iTc = tinv(Tc); res.Tc = Tc;
    if (!this.tray.present) { res.reason = 'No marker visible (no tray)'; return res; }
    const tv = Math.tan(CELL.eoe.vfov / 2 * D2R), th = tv * CELL.eoe.aspect;
    let best = null, bs = 1e9;
    for (let i = 0; i < CELL.slots.length; i++) {
      const Tm = this.markerT(i);
      const covered = this.parts.some(p => p.state === 'tray' && Math.hypot(p.T.p[0] - Tm.p[0], p.T.p[1] - Tm.p[1]) < 30);
      if (covered) continue;
      const pm = tpt(iTc, Tm.p);
      if (pm[2] < 60 || pm[2] > 450) continue;
      const u = pm[0] / pm[2], v = pm[1] / pm[2], m = 18 / pm[2];
      if (Math.abs(u) > th - m || Math.abs(v) > tv - m) continue;
      const nz = m3mul(iTc.R, Tm.R)[8];
      if (nz > -Math.cos(30 * D2R)) continue;
      const sc = Math.abs(u) + Math.abs(v); if (sc < bs) { bs = sc; best = i; }
    }
    if (best === null) { res.reason = 'No free marker in view'; return res; }
    const Tm = this.markerT(best);
    const f = TtoFrame(tmul(iTc, tmul(Tm, rotT(rotX(180)))));
    const g = () => gauss(this.rng);
    res.ok = true; res.id = best + 1;
    res.frame = { $t: 'FRAME', X: f.X * 1.02 + g() * 0.02, Y: f.Y * 0.985 + g() * 0.02, Z: f.Z + g() * 0.15, A: wrap180(f.A * 1.02 + g() * 0.03), B: f.B, C: f.C };
    res.corners = [[-15, -15], [15, -15], [15, 15], [-15, 15]].map(c => tpt(Tm, [c[0], c[1], 0]));
    res.center = Tm.p.slice();
    return res;
  }
}
