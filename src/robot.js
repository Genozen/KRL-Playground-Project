// ===================== robot.js : motion planning & execution =====================
class Robot {
  constructor(sys) {
    this.sys = sys; this.q = [0, -90, 90, 0, 0, 0];
    this.plan = null; this.trace = [];
  }
  get tool() { return frameToT(this.sys.tool); }
  get base() { return frameToT(this.sys.base); }
  flange() { return fk(this.q); }
  tcpWorld(q) { return tmul(fk(q || this.q), this.tool); }
  posAct() {
    const Tb = tmul(tinv(this.base), this.tcpWorld());
    const f = TtoFrame(Tb);
    const q = this.q; let Tt = 0; for (let i = 0; i < 6; i++) if (q[i] < 0) Tt |= (1 << i);
    let S = 0; if (q[2] >= Math.atan2(KIN.a3, KIN.d4) * R2D) S |= 2; if (q[4] < 0) S |= 4;
    return Object.assign({ $t: 'E6POS' }, f, { S, T: Tt, E1: 0, E2: 0, E3: 0, E4: 0, E5: 0, E6: 0 });
  }
  completeFrame(tgt) {
    const cur = this.posAct(); const o = {};
    for (const k of ['X', 'Y', 'Z', 'A', 'B', 'C']) o[k] = (typeof tgt[k] === 'number') ? tgt[k] : cur[k];
    return o;
  }
  ovr() { return Math.max(0.01, this.sys.ov / 100); }
  // ----- PTP -----
  ptpVelScale(ov) { return ov * (this.sys.mode === 'T1' ? 0.25 : 1); }
  planPTPJoints(qT) {
    const lim = checkLimits(qT); if (lim) throw new Error(lim);
    const q0 = this.q.slice(); const ov = this.ovr();
    let best = { T: 0, s: () => 1 };
    for (let i = 0; i < 6; i++) {
      const d = qT[i] - q0[i]; if (Math.abs(d) < 1e-9) continue;
      const v = JVEL[i] * (this.sys.velAxis[i] / 100) * this.ptpVelScale(ov);
      const a = JVEL[i] * 2.5 * (this.sys.accAxis[i] / 100);
      const p = trapProfile(d, v, a); if (p.T > best.T) best = p;
    }
    return { type: 'joint', q0, q1: qT.slice(), T: best.T, s: best.s, ovPlan: ov, rate: () => this.ptpVelScale(this.ovr()) / this.ptpVelScale(ov) };
  }
  targetFlange(frame) {
    const Tw = tmul(this.base, frameToT(this.completeFrame(frame)));
    return tmul(Tw, tinv(this.tool));
  }
  planPTPCart(frame) {
    const F = this.targetFlange(frame);
    const r = ik(F, this.q); if (r.err) throw new Error('PTP: ' + r.err);
    return this.planPTPJoints(r.q);
  }
  // ----- LIN / CIRC -----
  linVel(ov) { const v = this.sys.velCP * 1000 * ov; return this.sys.mode === 'T1' ? Math.min(v, 250) : v; }
  makeCartPlan(Ts, at, len, ang, label) {
    const ov = this.ovr(); const tool = this.tool;
    const v = this.linVel(ov), a = Math.max(100, this.sys.accCP * 1000);
    const w = this.sys.velOri1 * ov * (this.sys.mode === 'T1' ? 0.5 : 1), wa = Math.max(50, w * 4);
    const p1 = trapProfile(len, v, a), p2 = trapProfile(ang, w, wa);
    const prof = p1.T >= p2.T ? p1 : p2;
    // validate path
    let q = this.q.slice(); const N = Math.max(10, Math.ceil(len / 5) + Math.ceil(ang / 2));
    for (let k = 1; k <= N; k++) {
      const Tw = at(k / N); const r = ik(tmul(Tw, tinv(tool)), q);
      if (r.err) throw new Error(`${label}: ${r.err} (on path at ${Math.round(100 * k / N)}%)`);
      for (let j = 0; j < 6; j++) if (Math.abs(r.q[j] - q[j]) > 20) throw new Error(`${label}: wrist singularity on path (A4/A6 would flip) – use PTP or change orientation`);
      q = r.q;
    }
    return { type: 'cart', T: prof.T, s: prof.s, at, tool, ovPlan: ov, rate: () => this.linVel(this.ovr()) / this.linVel(ov), q1: q };
  }
  planLIN(frame) {
    const Ts = this.tcpWorld();
    const Te = tmul(this.base, frameToT(this.completeFrame(frame)));
    return this.planLINWorld(Ts, Te, 'LIN');
  }
  planLINWorld(Ts, Te, label) {
    const qs = RtoQ(Ts.R), qe = RtoQ(Te.R);
    const len = Math.hypot(Te.p[0] - Ts.p[0], Te.p[1] - Ts.p[1], Te.p[2] - Ts.p[2]);
    const ang = rotAngle(Ts.R, Te.R);
    const at = u => ({ R: QtoR(qslerp(qs, qe, u)), p: Ts.p.map((v, i) => v + (Te.p[i] - v) * u) });
    return this.makeCartPlan(Ts, at, len, ang, label);
  }
  planLINJoints(q) {
    const lim = checkLimits(q); if (lim) throw new Error(lim);
    return this.planLINWorld(this.tcpWorld(), this.tcpWorld(q), 'LIN');
  }
  planCIRC(aux, end) {
    const Ts = this.tcpWorld();
    const Ta = tmul(this.base, frameToT(this.completeFrame(aux)));
    const Te = tmul(this.base, frameToT(this.completeFrame(end)));
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const a = sub(Ta.p, Ts.p), b = sub(Te.p, Ts.p), n = cross(a, b), nn = dot(n, n);
    if (Math.sqrt(nn) < 1e-3 * Math.max(1, dot(a, a))) throw new Error('CIRC: start, auxiliary and end point are on one line');
    if (dot(a, a) < 1 || dot(b, b) < 1) throw new Error('CIRC: points too close together');
    const t1 = cross(b, n).map(v => v * dot(a, a)), t2 = cross(n, a).map(v => v * dot(b, b));
    const c = [0, 1, 2].map(i => Ts.p[i] + (t1[i] + t2[i]) / (2 * nn));
    const u0 = sub(Ts.p, c); const r = Math.sqrt(dot(u0, u0));
    const u = u0.map(v => v / r), w = n.map(v => v / Math.sqrt(nn)), vv = cross(w, u);
    const angOf = P => { const d = sub(P, c); let t = Math.atan2(dot(d, vv), dot(d, u)); if (t < 0) t += 2 * Math.PI; return t; };
    const th = angOf(Te.p);
    const qs = RtoQ(Ts.R), qe = RtoQ(Te.R);
    const at = s => { const t = th * s, cs = Math.cos(t), sn = Math.sin(t); return { R: QtoR(qslerp(qs, qe, s)), p: [0, 1, 2].map(i => c[i] + r * (cs * u[i] + sn * vv[i])) }; };
    return this.makeCartPlan(Ts, at, r * th, rotAngle(Ts.R, Te.R), 'CIRC');
  }
  relTarget(rel, mode) {
    const Tc = tmul(tinv(this.base), this.tcpWorld());
    const Tr = frameToT(rel);
    let Tn;
    if (mode === 'TOOL') Tn = tmul(Tc, Tr);
    else Tn = { R: m3mul(Tr.R, Tc.R), p: [Tc.p[0] + Tr.p[0], Tc.p[1] + Tr.p[1], Tc.p[2] + Tr.p[2]] };
    return TtoFrame(Tn);
  }
  // ----- execution -----
  start(plan) {
    return new Promise((resolve, reject) => {
      plan.t = 0; plan.resolve = resolve; plan.reject = reject; this.plan = plan;
      if (plan.T <= 0) { this.finish(); }
    });
  }
  finish() { const p = this.plan; this.plan = null; if (p) { if (p.type === 'joint') this.q = p.q1.slice(); p.resolve(); } }
  abort(err) { const p = this.plan; this.plan = null; if (p) { if (err) p.reject(err); else p.resolve(); } }
  update(dt) {
    const p = this.plan; if (!p) return;
    p.t += dt * p.rate();
    const s = p.s(Math.min(p.t, p.T));
    if (p.type === 'joint') this.q = p.q0.map((v, i) => v + (p.q1[i] - v) * s);
    else {
      const Tw = p.at(s); const r = ik(tmul(Tw, tinv(p.tool)), this.q);
      if (r.err) { this.abort(new Error(r.err)); return; }
      this.q = r.q;
    }
    if (p.t >= p.T) this.finish();
  }
}
