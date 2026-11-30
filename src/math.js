// ===================== math.js : frames, rotations, kinematics =====================
const D2R = Math.PI / 180, R2D = 180 / Math.PI;

function rotX(d) { const t = d * D2R, c = Math.cos(t), s = Math.sin(t); return [1, 0, 0, 0, c, -s, 0, s, c]; }
function rotY(d) { const t = d * D2R, c = Math.cos(t), s = Math.sin(t); return [c, 0, s, 0, 1, 0, -s, 0, c]; }
function rotZ(d) { const t = d * D2R, c = Math.cos(t), s = Math.sin(t); return [c, -s, 0, s, c, 0, 0, 0, 1]; }
function m3mul(A, B) {
  const R = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
    R[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
  return R;
}
function m3T(A) { return [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]]; }
function m3v(A, v) { return [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]]; }
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

// Homogeneous transform: {R:[9], p:[3]}
function T(R, p) { return { R: R || I3.slice(), p: p || [0, 0, 0] }; }
function tmul(A, B) { const p = m3v(A.R, B.p); return { R: m3mul(A.R, B.R), p: [A.p[0] + p[0], A.p[1] + p[1], A.p[2] + p[2]] }; }
function tinv(A) { const RT = m3T(A.R), p = m3v(RT, A.p); return { R: RT, p: [-p[0], -p[1], -p[2]] }; }
function tpt(A, v) { const p = m3v(A.R, v); return [A.p[0] + p[0], A.p[1] + p[1], A.p[2] + p[2]]; }
function trans(x, y, z) { return { R: I3.slice(), p: [x, y, z] }; }
function rotT(R) { return { R, p: [0, 0, 0] }; }

// KUKA frame {X,Y,Z,A,B,C}: R = Rz(A) * Ry(B) * Rx(C)
function frameToT(f) {
  const g = k => (f && typeof f[k] === 'number') ? f[k] : 0;
  return { R: m3mul(m3mul(rotZ(g('A')), rotY(g('B'))), rotX(g('C'))), p: [g('X'), g('Y'), g('Z')] };
}
function RtoABC(R) {
  const cb = Math.hypot(R[0], R[3]);
  let A, B, C;
  if (cb > 1e-7) {
    A = Math.atan2(R[3], R[0]); B = Math.atan2(-R[6], cb); C = Math.atan2(R[7], R[8]);
  } else {
    A = Math.atan2(-R[1], R[4]); B = Math.atan2(-R[6], cb); C = 0;
  }
  return [A * R2D, B * R2D, C * R2D];
}
function TtoFrame(Tm) {
  const [A, B, C] = RtoABC(Tm.R);
  return { X: Tm.p[0], Y: Tm.p[1], Z: Tm.p[2], A, B, C };
}

// ---- quaternions for orientation interpolation ----
function RtoQ(R) {
  const m00 = R[0], m01 = R[1], m02 = R[2], m10 = R[3], m11 = R[4], m12 = R[5], m20 = R[6], m21 = R[7], m22 = R[8];
  const tr = m00 + m11 + m22; let w, x, y, z;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; w = s / 4; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s; }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; w = (m21 - m12) / s; x = s / 4; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; w = (m02 - m20) / s; x = (m01 + m10) / s; y = s / 4; z = (m12 + m21) / s; }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = s / 4; }
  return [w, x, y, z];
}
function QtoR(q) {
  const [w, x, y, z] = q;
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
}
function qslerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) { b = b.map(v => -v); d = -d; }
  if (d > 0.9995) { const r = a.map((v, i) => v + (b[i] - v) * t); const n = Math.hypot(...r); return r.map(v => v / n); }
  const th = Math.acos(d), s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
  return a.map((v, i) => wa * v + wb * b[i]);
}
function rotAngle(Ra, Rb) { // angle between two orientations (deg)
  const R = m3mul(m3T(Ra), Rb); const c = Math.max(-1, Math.min(1, (R[0] + R[4] + R[8] - 1) / 2));
  return Math.acos(c) * R2D;
}

// ---- trapezoidal velocity profile, normalized ----
function trapProfile(D, v, a) {
  D = Math.abs(D);
  if (D < 1e-9) return { T: 0, s: () => 1 };
  let T, ta, vp;
  if (D < v * v / a) { ta = Math.sqrt(D / a); vp = a * ta; T = 2 * ta; }
  else { ta = v / a; vp = v; T = D / v + ta; }
  const s = t => {
    if (t <= 0) return 0; if (t >= T) return 1;
    let d;
    if (t < ta) d = 0.5 * a * t * t;
    else if (t < T - ta) d = 0.5 * a * ta * ta + vp * (t - ta);
    else { const r = T - t; d = D - 0.5 * a * r * r; }
    return d / D;
  };
  return { T, s };
}

// ===================== Robot kinematics (KR 6 R900-like geometry) =====================
const KIN = { d1: 400, a1: 25, a2: 455, a3: 35, d4: 420, d6: 80 };
const JLIM = [[-170, 170], [-190, 45], [-120, 156], [-185, 185], [-120, 120], [-350, 350]];
const JVEL = [360, 300, 360, 381, 388, 615]; // deg/s max
const R_FL = rotY(90), R_FL_INV = rotY(-90);

// Link frames for rendering + flange frame (KUKA flange: Z out of the flange)
function fkLinks(q) {
  const L = [];
  const T1 = rotT(rotZ(-q[0]));
  const T2 = tmul(tmul(T1, trans(KIN.a1, 0, KIN.d1)), rotT(rotY(q[1])));
  const T3 = tmul(tmul(T2, trans(KIN.a2, 0, 0)), rotT(rotY(q[2])));
  const T4 = tmul(tmul(T3, trans(0, 0, KIN.a3)), rotT(rotX(-q[3])));
  const T5 = tmul(tmul(T4, trans(KIN.d4, 0, 0)), rotT(rotY(q[4])));
  const T6 = tmul(T5, rotT(rotX(-q[5])));
  const TF = tmul(tmul(T6, trans(KIN.d6, 0, 0)), rotT(R_FL));
  L.push(T1, T2, T3, T4, T5, T6, TF);
  return L;
}
function fk(q) { return fkLinks(q)[6]; }

function wrapNear(a, ref, lo, hi) {
  // choose a + k*360 nearest to ref, inside [lo,hi]
  let best = null, bd = 1e9;
  for (let k = -2; k <= 2; k++) {
    const v = a + k * 360;
    if (v < lo - 1e-6 || v > hi + 1e-6) continue;
    const d = Math.abs(v - ref);
    if (d < bd) { bd = d; best = v; }
  }
  return best;
}

// Inverse kinematics: flange transform -> joint angles nearest to qref. Returns {q} or {err}
function ik(F, qref) {
  qref = qref || [0, -90, 90, 0, 0, 0];
  const Fz = [F.R[2], F.R[5], F.R[8]];
  const W = [F.p[0] - KIN.d6 * Fz[0], F.p[1] - KIN.d6 * Fz[1], F.p[2] - KIN.d6 * Fz[2]];
  const rxy = Math.hypot(W[0], W[1]);
  if (rxy < 30) return { err: 'Singularity: wrist center above axis A1' };
  let q1 = -Math.atan2(W[1], W[0]) * R2D;
  const q1w = wrapNear(q1, qref[0], JLIM[0][0], JLIM[0][1]);
  if (q1w === null) return { err: 'Software limit switch A1' };
  q1 = q1w;
  const r = rxy - KIN.a1, zp = -(W[2] - KIN.d1);
  const Ld = Math.hypot(KIN.d4, KIN.a3), beta = Math.atan2(KIN.a3, KIN.d4);
  const c = (r * r + zp * zp - KIN.a2 * KIN.a2 - Ld * Ld) / (2 * KIN.a2 * Ld);
  if (c > 1 || c < -1) return { err: 'Workspace error: target out of reach' };
  const qq = Math.acos(c);
  const phi2 = Math.atan2(zp, r) - Math.atan2(Ld * Math.sin(qq), KIN.a2 + Ld * Math.cos(qq));
  const q2 = phi2 * R2D, q3 = (qq + beta) * R2D;
  if (q2 < JLIM[1][0] || q2 > JLIM[1][1]) return { err: 'Software limit switch A2' };
  if (q3 < JLIM[2][0] || q3 > JLIM[2][1]) return { err: 'Software limit switch A3' };
  const R03 = m3mul(rotZ(-q1), rotY(q2 + q3));
  const R06 = m3mul(F.R, R_FL_INV);
  const M = m3mul(m3T(R03), R06);
  const sb = Math.hypot(M[3], M[6]);
  const b = Math.atan2(sb, M[0]) * R2D;
  const cands = [];
  if (sb < 1e-4) {
    const sum = Math.atan2(M[7], M[4]) * R2D; // alpha+gamma
    const q4 = qref[3]; const q6 = -(sum - (-q4));
    cands.push([q4, 0, q6]);
  } else {
    const al = Math.atan2(M[3], -M[6]) * R2D, ga = Math.atan2(M[1], M[2]) * R2D;
    cands.push([-al, b, -ga]);
    cands.push([-(al + 180), -b, -(ga + 180)]);
  }
  let best = null, bc = 1e9;
  for (const [a4, a5, a6] of cands) {
    if (a5 < JLIM[4][0] || a5 > JLIM[4][1]) continue;
    const q4 = wrapNear(a4, qref[3], JLIM[3][0], JLIM[3][1]);
    const q6 = wrapNear(a6, qref[5], JLIM[5][0], JLIM[5][1]);
    if (q4 === null || q6 === null) continue;
    const cost = Math.abs(q4 - qref[3]) + Math.abs(a5 - qref[4]) * 0.5 + Math.abs(q6 - qref[5]);
    if (cost < bc) { bc = cost; best = [q1, q2, q3, q4, a5, q6]; }
  }
  if (!best) return { err: 'Software limit switch A4/A5/A6' };
  return { q: best };
}
function checkLimits(q) {
  for (let i = 0; i < 6; i++) {
    if (q[i] < JLIM[i][0] - 1e-6) return `Software limit switch -A${i + 1}`;
    if (q[i] > JLIM[i][1] + 1e-6) return `Software limit switch +A${i + 1}`;
  }
  return null;
}

// Seeded RNG
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function gauss(rng) { let u = 0, v = 0; while (u === 0) u = rng(); v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function wrap180(a) { a = ((a + 180) % 360 + 360) % 360 - 180; return a; }
function wrap45(a) { a = ((a + 45) % 90 + 90) % 90 - 45; return a; }
