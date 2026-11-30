// ===================== app.js : 3D scene + pendant UI =====================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('krlpg:' + k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem('krlpg:' + k, JSON.stringify(v)); } catch (e) { } },
  del(k) { try { localStorage.removeItem('krlpg:' + k); } catch (e) { } },
};

// ---------------- simulation ----------------
const sim = new Sim();
sim.breakpoints = new Set();
const _load = sim.load.bind(sim);
sim.load = files => { const ok = _load(files); if (ok) sim.interp.breakpoints = sim.breakpoints; return ok; };
await sim.loadConfig(CONFIG_DAT);
sim.selectTool(1);

// ---------------- three.js scene ----------------
THREE.Object3D.DEFAULT_UP.set(0, 0, 1);
const canvas = $('c3d');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd7dbde);
scene.fog = new THREE.Fog(0xd7dbde, 5000, 11000);
const camera = new THREE.PerspectiveCamera(40, 1, 10, 20000);
const HOME_VIEW = { pos: [3100, -1250, 2100], target: [380, 60, 160] };
camera.position.set(...HOME_VIEW.pos);
const controls = new OrbitControls(camera, canvas);
controls.target.set(...HOME_VIEW.target); controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.495;
controls.update();

scene.add(new THREE.HemisphereLight(0xf4f6f8, 0x7d858c, 1.15));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(900, -1200, 2600); sun.target.position.set(400, 0, 0);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -1500, right: 1500, top: 1500, bottom: -1500, near: 500, far: 5000 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

const mat = (color, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.6, metalness: 0.1 }, o));
const M = {
  orange: mat(0xe8762c, { roughness: 0.45 }), dark: mat(0x33383d, { roughness: 0.5, metalness: 0.3 }), black: mat(0x16191c, { roughness: 0.4 }),
  steel: mat(0xaab3ba, { roughness: 0.35, metalness: 0.6 }), table: mat(0x858e96, { roughness: 0.7, metalness: 0.2 }), belt: mat(0x2b2f33, { roughness: 0.9 }),
  frame: mat(0xa9b0b6, { roughness: 0.4, metalness: 0.5 }), yellow: mat(0xf2c230), tray: mat(0x4e6b7e, { roughness: 0.5, metalness: 0.3 }),
  floor: mat(0xb3b9be, { roughness: 0.95 }), lens: mat(0x0b1d33, { roughness: 0.1, metalness: 0.8 }),
};
function mesh(geo, m, cast = true, recv = true) { const o = new THREE.Mesh(geo, m); o.castShadow = cast; o.receiveShadow = recv; return o; }
function box(x0, x1, y0, y1, z0, z1, m) { const o = mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m); o.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return o; }
function cyl(r, h, axis, m, seg = 32, r2) {
  const g = new THREE.CylinderGeometry(r2 === undefined ? r : r2, r, h, seg);
  if (axis === 'x') g.rotateZ(-Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2);
  return mesh(g, m);
}
function at(o, x, y, z) { o.position.set(x, y, z); return o; }
function toM4(Tm) { const m = new THREE.Matrix4(); const R = Tm.R, p = Tm.p; m.set(R[0], R[1], R[2], p[0], R[3], R[4], R[5], p[1], R[6], R[7], R[8], p[2], 0, 0, 0, 1); return m; }
function setT(o, Tm) { o.matrixAutoUpdate = false; o.matrix.copy(toM4(Tm)); o.matrixWorldNeedsUpdate = true; }

// floor + table
const floor = mesh(new THREE.PlaneGeometry(14000, 14000), M.floor, false, true); floor.position.z = -750; scene.add(floor);
const grid = new THREE.GridHelper(14000, 70, 0x9aa1a7, 0xa7adb2); grid.rotation.x = Math.PI / 2; grid.position.z = -749; scene.add(grid);
const TB = CELL.table;
scene.add(box(TB.x0, TB.x1, TB.y0, TB.y1, -40, 0, M.table));
for (const x of [TB.x0 + 40, TB.x1 - 40]) for (const y of [TB.y0 + 40, TB.y1 - 40]) scene.add(box(x - 30, x + 30, y - 30, y + 30, -750, -40, M.dark));
// reject area tape
{
  const g = new THREE.Group(); const tape = mat(0xf2c230, { roughness: 0.8 });
  const x0 = -340, x1 = 190, y0 = -520, y1 = -440, w = 6;
  g.add(box(x0, x1, y0, y0 + w, 0, 0.6, tape), box(x0, x1, y1 - w, y1, 0, 0.6, tape), box(x0, x0 + w, y0, y1, 0, 0.6, tape), box(x1 - w, x1, y0, y1, 0, 0.6, tape));
  g.children.forEach(c => c.castShadow = false); scene.add(g);
}

// conveyor
const B = CELL.belt;
const beltLen = B.xMax - B.xMin, beltCx = (B.xMin + B.xMax) / 2;
const beltTex = (() => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 32; const x = c.getContext('2d');
  x.fillStyle = '#2b2f33'; x.fillRect(0, 0, 256, 32); x.fillStyle = '#353a3f';
  for (let i = 0; i < 256; i += 32) x.fillRect(i, 0, 14, 32);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(beltLen / 256 * 4, 1); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const beltMat = mat(0xffffff, { map: beltTex, roughness: 0.9 });
const belt = box(B.xMin, B.xMax, B.y - B.half, B.y + B.half, B.z - 10, B.z, beltMat); scene.add(belt);
scene.add(box(B.xMin, B.xMax, B.y - B.half - 14, B.y - B.half - 2, B.z - 40, B.z + 15, M.frame));
scene.add(box(B.xMin, B.xMax, B.y + B.half + 2, B.y + B.half + 14, B.z - 40, B.z + 15, M.frame));
scene.add(box(B.xMin + 20, B.xMax - 20, B.y - B.half + 10, B.y + B.half - 10, 0, B.z - 10, M.dark));
for (const x of [B.xMin, B.xMax]) scene.add(at(cyl(14, B.half * 2, 'y', M.steel), x, B.y, B.z - 14));
scene.add(box(B.xMin - 26, B.xMin - 4, B.y - B.half - 14, B.y + B.half + 14, B.z - 10, B.z + 30, M.yellow));
// photo-eye
const eyeY0 = B.y - B.half - 30, eyeY1 = B.y + B.half + 30;
for (const y of [eyeY0, eyeY1]) { scene.add(box(B.eyeX - 8, B.eyeX + 8, y - 8, y + 8, B.z - 40, B.z + 40, M.dark)); }
const beamMat = new THREE.MeshBasicMaterial({ color: 0xff3b2f, transparent: true, opacity: 0.35 });
const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, eyeY1 - eyeY0, 8), beamMat); beam.position.set(B.eyeX, B.y, B.z + 20); scene.add(beam);
// overhead camera gantry
{
  const C = CELL.ovh.p; const py = -790;
  scene.add(at(cyl(22, 960, 'z', M.frame), C[0], py, 480));
  scene.add(box(C[0] - 20, C[0] + 20, py, C[1] + 30, C[2] + 70, C[2] + 105, M.frame));
  scene.add(box(C[0] - 30, C[0] + 30, C[1] - 30, C[1] + 30, C[2] + 18, C[2] + 105, M.black));
  scene.add(at(cyl(16, 20, 'z', M.lens), C[0], C[1], C[2] + 8));
}
// tray
const trayGroup = new THREE.Group(); scene.add(trayGroup);
function markerTexture(id) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#f2f3ef'; x.fillRect(0, 0, 256, 256);
  const S = 167, o = (256 - S) / 2, cell = S / 7;
  x.fillStyle = '#111'; x.fillRect(o, o, S, S);
  let h = (id * 2654435761) >>> 0;
  for (let r = 0; r < 5; r++) for (let q = 0; q < 5; q++) {
    h = (h * 1103515245 + 12345) >>> 0; let white = (h >>> 16) & 1;
    if (r === 0 && q === 0) white = 1; if (r === 0 && q === 4) white = 0; if (r === 4 && q === 0) white = 0; if (r === 4 && q === 4) white = 0;
    if (white) { x.fillStyle = '#f2f3ef'; x.fillRect(o + (q + 1) * cell, o + (r + 1) * cell, cell + 0.5, cell + 0.5); }
  }
  x.fillStyle = '#5c6b74'; x.font = '600 30px Barlow, sans-serif'; x.fillText(String(id), 10, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
{
  const [hx, hy] = CELL.trayHalf;
  trayGroup.add(box(-hx, hx, -hy, hy, -CELL.trayNom.Z, 0, M.tray));
  CELL.slots.forEach((s, i) => {
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), new THREE.MeshStandardMaterial({ map: markerTexture(i + 1), roughness: 0.8 }));
    pad.position.set(s[0], s[1], 0.15); pad.receiveShadow = true; trayGroup.add(pad);
  });
  trayGroup.add(box(-hx - 12, -hx - 2, -40, 40, -CELL.trayNom.Z, 8, M.dark));
}

// parts
const PART_COLORS = [0, 0xd8402f, 0x3a9d4c, 0x2f6fc0, 0xe9b92c];
const partGeo = new THREE.BoxGeometry(40, 40, 40), partEdges = new THREE.EdgesGeometry(partGeo);
const partMats = PART_COLORS.map(c => mat(c, { roughness: 0.5 }));
const edgeMat = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 });
const partMeshes = new Map();
function syncParts() {
  const seen = new Set();
  for (const p of sim.cell.parts) {
    let m = partMeshes.get(p.id);
    if (!m) { m = mesh(partGeo, partMats[p.color]); m.add(new THREE.LineSegments(partEdges, edgeMat)); scene.add(m); partMeshes.set(p.id, m); }
    setT(m, p.T); seen.add(p.id);
  }
  for (const [id, m] of partMeshes) if (!seen.has(id)) { scene.remove(m); partMeshes.delete(id); }
}

// ---------------- robot model ----------------
const links = [];
const robotBase = new THREE.Group(); scene.add(robotBase);
robotBase.add(at(cyl(118, 22, 'z', M.dark), 0, 0, 11));
robotBase.add(at(cyl(100, 60, 'z', M.dark), 0, 0, 52));
for (let i = 0; i < 7; i++) { const g = new THREE.Group(); g.matrixAutoUpdate = false; scene.add(g); links.push(g); }
{
  const [L1, L2, L3, L4, L5, L6, LF] = links;
  L1.add(at(cyl(92, 170, 'z', M.orange), 0, 0, 165));
  L1.add(box(-70, 105, -80, 80, 240, 330, M.orange));
  L1.add(at(cyl(72, 150, 'y', M.orange), 25, 0, 400));
  L1.add(at(cyl(46, 70, 'y', M.dark), 25, -115, 400));
  L1.add(at(cyl(40, 90, 'z', M.dark), -70, 60, 290));
  L2.add(at(cyl(66, 120, 'y', M.orange), 0, 0, 0));
  L2.add(box(30, 420, -42, 42, -48, 48, M.orange));
  L2.add(at(cyl(58, 110, 'y', M.orange), 455, 0, 0));
  L3.add(box(-60, 115, -56, 56, -48, 90, M.orange));
  L3.add(at(cyl(56, 120, 'y', M.orange), 0, 0, 0));
  L3.add(at(cyl(30, 90, 'x', M.dark), -95, 0, 35));
  L3.add(at(cyl(26, 50, 'x', M.dark), -80, 32, 70));
  L4.add(at(cyl(40, 230, 'x', M.orange, 32, 46), 225, 0, 0));
  L4.add(box(335, 425, 40, 52, -34, 34, M.orange));
  L4.add(box(335, 425, -52, -40, -34, 34, M.orange));
  L4.add(box(320, 345, -52, 52, -34, 34, M.orange));
  L5.add(at(cyl(34, 80, 'y', M.orange), 0, 0, 0));
  L5.add(at(cyl(30, 56, 'x', M.dark), 38, 0, 0));
  L6.add(at(cyl(31, 12, 'x', M.steel), 74, 0, 0));
  // tool (flange frame, Z out of flange)
  LF.add(box(-25, 25, -46, 46, 0, 58, M.dark));
  LF.add(box(-14, 14, -42, 42, 58, 66, M.steel));
  const fMat = mat(0xc9d0d5, { roughness: 0.3, metalness: 0.7 });
  const f1 = box(-10, 10, -5, 5, 60, 160, fMat), f2 = box(-10, 10, -5, 5, 60, 160, fMat);
  f1.position.z = f2.position.z = 110; LF.add(f1, f2); LF.userData.fingers = [f1, f2];
  LF.add(box(26, 44, -12, 12, 40, 70, M.dark));
  LF.add(box(44, 76, -17, 17, 52, 86, M.black));
  LF.add(at(cyl(10, 8, 'z', M.lens), 60, 0, 89));
  LF.add(at(new THREE.Mesh(new THREE.TorusGeometry(14, 2.2, 8, 24), new THREE.MeshBasicMaterial({ color: 0xcfe6ff })), 60, 0, 87));
}
function syncRobot() {
  const L = fkLinks(sim.robot.q);
  L.forEach((Tm, i) => setT(links[i], Tm));
  const [f1, f2] = links[6].userData.fingers; const g = sim.cell.grip.gap;
  f1.position.y = g / 2 + 5; f2.position.y = -(g / 2 + 5);
}

// ---------------- frames + trace ----------------
function labelSprite(text) {
  const c = document.createElement('canvas'); const x0 = c.getContext('2d'); const font = '600 30px "Barlow Semi Condensed", Barlow, sans-serif';
  x0.font = font; const w = Math.ceil(x0.measureText(text).width) + 30;
  c.width = w; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = 'rgba(32,38,44,.85)'; x.beginPath(); x.roundRect(2, 8, w - 4, 48, 10); x.fill();
  x.fillStyle = '#fff'; x.font = font; x.textBaseline = 'middle'; x.fillText(text, 14, 33);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  s.scale.set(w * 0.7, 45, 1); s.center.set(0, 0); s.renderOrder = 10; return s;
}
function axes(len, label) {
  const g = new THREE.Group();
  const mk = (color, rot) => {
    const m = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 });
    const a = new THREE.Group();
    const s = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, len, 8), m); s.position.y = len / 2;
    const h = new THREE.Mesh(new THREE.ConeGeometry(6, 16, 12), m); h.position.y = len + 8;
    a.add(s, h); rot(a); a.renderOrder = 9; a.children.forEach(c => c.renderOrder = 9); g.add(a);
  };
  mk(0xe23b2e, a => a.rotation.z = -Math.PI / 2); mk(0x2f9e4f, () => { }); mk(0x2e6da4, a => a.rotation.x = Math.PI / 2);
  if (label) { const s = labelSprite(label); s.position.set(10, 10, 10); g.add(s); }
  return g;
}
const frames = new THREE.Group(); scene.add(frames);
const fWorld = axes(140, 'World'), fB1 = axes(90, 'Base 1 Conveyor'), fB2 = axes(90, 'Base 2 Tray (nominal)'), fTcp = axes(70, 'TCP');
frames.add(fWorld, fB1, fB2, fTcp);
frames.traverse(o => o.layers.set(1));
setT(fB1, frameToT(CELL.conveyorBase)); setT(fB2, frameToT(CELL.trayNom));
const traceGeo = new THREE.BufferGeometry(); traceGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(1500 * 3), 3));
const trace = new THREE.Line(traceGeo, new THREE.LineBasicMaterial({ color: 0xc9930a })); trace.frustumCulled = false; trace.layers.set(1); scene.add(trace);
camera.layers.enable(1);
function syncTrace() {
  const a = traceGeo.attributes.position.array, t = sim.trace;
  for (let i = 0; i < t.length; i++) { a[i * 3] = t[i][0]; a[i * 3 + 1] = t[i][1]; a[i * 3 + 2] = t[i][2]; }
  traceGeo.setDrawRange(0, t.length); traceGeo.attributes.position.needsUpdate = true;
}

// ---------------- vision cameras ----------------
const RX180 = rotT(rotX(180));
function makeCam(canvasEl, vfov) {
  const r = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true }); r.setPixelRatio(1); r.setSize(320, 240, false);
  const c = new THREE.PerspectiveCamera(vfov, 4 / 3, 5, 5000); c.matrixAutoUpdate = false;
  return { r, c, freezeUntil: 0 };
}
const camOvh = makeCam($('cOvh'), CELL.ovh.vfov), camEoe = makeCam($('cEoe'), CELL.eoe.vfov);
camOvh.c.matrix.copy(toM4(tmul(CELL.ovhT, RX180))); camOvh.c.matrixWorldNeedsUpdate = true;
function project(Tc, vfov, p, W, H) {
  const l = tpt(tinv(Tc), p); const f = (H / 2) / Math.tan(vfov / 2 * D2R);
  return [W / 2 + f * l[0] / l[2], H / 2 + f * l[1] / l[2], l[2]];
}
const ovl = { ovh: $('oOvh').getContext('2d'), eoe: $('oEoe').getContext('2d') };
let ovhShow = null, eoeShow = null;
sim.on('ovh', r => { ovhShow = { r, until: performance.now() + 2500 }; camOvh.freezeUntil = performance.now() + 900; camOvh.snapPending = true; });
sim.on('eoe', r => { eoeShow = { r, until: performance.now() + 1800 }; camEoe.freezeUntil = performance.now() + 500; camEoe.snapPending = true; });
const COLOR_NAMES = ['', 'red', 'green', 'blue', 'yellow'];
function drawOverlays(now) {
  const W = 640, H = 480;
  // overhead
  let x = ovl.ovh; x.clearRect(0, 0, W, H);
  x.lineWidth = 2; x.font = '600 22px "Barlow Semi Condensed", sans-serif';
  const zb = CELL.ovh.p[2] - CELL.belt.z, tv = Math.tan(CELL.ovh.vfov / 2 * D2R);
  x.strokeStyle = 'rgba(255,255,255,.35)'; x.setLineDash([8, 6]);
  const c0 = project(CELL.ovhT, CELL.ovh.vfov, [CELL.ovh.p[0] - (tv * 4 / 3 * zb - 28), CELL.ovh.p[1] + (tv * zb - 28), CELL.belt.z], W, H);
  const c1 = project(CELL.ovhT, CELL.ovh.vfov, [CELL.ovh.p[0] + (tv * 4 / 3 * zb - 28), CELL.ovh.p[1] - (tv * zb - 28), CELL.belt.z], W, H);
  x.strokeRect(c0[0], c0[1], c1[0] - c0[0], c1[1] - c0[1]); x.setLineDash([]);
  const oi = $('ovhInfo');
  if (ovhShow && now < ovhShow.until) {
    const r = ovhShow.r;
    if (r.ok) {
      x.strokeStyle = '#7dff95'; x.beginPath();
      r.corners.forEach((p, i) => { const q = project(CELL.ovhT, CELL.ovh.vfov, p, W, H); i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); x.closePath(); x.stroke();
      const q = project(CELL.ovhT, CELL.ovh.vfov, r.center, W, H);
      x.beginPath(); x.moveTo(q[0] - 14, q[1]); x.lineTo(q[0] + 14, q[1]); x.moveTo(q[0], q[1] - 14); x.lineTo(q[0], q[1] + 14); x.stroke();
      const f = r.frame, txt = `X ${f.X.toFixed(1)}  Y ${f.Y.toFixed(1)}  A ${f.A.toFixed(1)}°  ${COLOR_NAMES[r.color]}`;
      x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(8, H - 38, x.measureText(txt).width + 16, 30); x.fillStyle = '#7dff95'; x.fillText(txt, 16, H - 16);
      oi.textContent = `found ${r.count}, score ${r.score.toFixed(2)}`; oi.className = 'ok';
    } else {
      x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(8, H - 38, x.measureText(r.reason).width + 16, 30); x.fillStyle = '#ff8a7f'; x.fillText(r.reason, 16, H - 16);
      oi.textContent = 'no result'; oi.className = 'bad';
    }
  } else { oi.textContent = 'live'; oi.className = ''; }
  // wrist
  x = ovl.eoe; x.clearRect(0, 0, W, H); x.lineWidth = 2; x.font = '600 22px "Barlow Semi Condensed", sans-serif';
  x.strokeStyle = 'rgba(255,214,64,.85)';
  x.beginPath(); x.moveTo(W / 2 - 30, H / 2); x.lineTo(W / 2 + 30, H / 2); x.moveTo(W / 2, H / 2 - 30); x.lineTo(W / 2, H / 2 + 30); x.stroke();
  x.strokeRect(W / 2 - 46, H / 2 - 46, 92, 92);
  const ei = $('eoeInfo');
  if (eoeShow && now < eoeShow.until) {
    const r = eoeShow.r;
    if (r.ok) {
      x.strokeStyle = '#7dff95'; x.beginPath();
      r.corners.forEach((p, i) => { const q = project(r.Tc, CELL.eoe.vfov, p, W, H); i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); x.closePath(); x.stroke();
      const q = project(r.Tc, CELL.eoe.vfov, r.center, W, H);
      x.beginPath(); x.moveTo(W / 2, H / 2); x.lineTo(q[0], q[1]); x.stroke();
      const f = r.frame, txt = `ID ${r.id}  X ${f.X.toFixed(2)}  Y ${f.Y.toFixed(2)}  A ${f.A.toFixed(2)}°  Z ${f.Z.toFixed(1)}`;
      x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(8, H - 38, x.measureText(txt).width + 16, 30); x.fillStyle = '#7dff95'; x.fillText(txt, 16, H - 16);
      const err = Math.hypot(f.X, f.Y); ei.textContent = `marker ${r.id}, off ${err.toFixed(2)} mm`; ei.className = 'ok';
    } else {
      x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(8, H - 38, x.measureText(r.reason).width + 16, 30); x.fillStyle = '#ff8a7f'; x.fillText(r.reason, 16, H - 16);
      ei.textContent = 'no result'; ei.className = 'bad';
    }
  } else { ei.textContent = 'live'; ei.className = ''; }
}

// ---------------- program files & editor ----------------
const exSel = $('exSel');
EXAMPLES.forEach(e => { const o = document.createElement('option'); o.value = e.id; o.textContent = e.title; exSel.appendChild(o); });
let prog = null; // {id, srcName, datName, src, dat}
let curFile = 'src';
function progName(ex) { const m = /DEF\s+(\w+)/i.exec(ex.src); return m ? m[1].toLowerCase() : ex.id; }
function loadExample(id, keepCell) {
  const ex = EXAMPLES.find(e => e.id === id) || EXAMPLES[0];
  const saved = store.get('prog:' + ex.id);
  const name = progName(ex);
  prog = { id: ex.id, srcName: name + '.src', datName: name + '.dat', src: saved ? saved.src : ex.src, dat: saved ? saved.dat : ex.dat };
  exSel.value = ex.id; store.set('last', ex.id);
  curFile = 'src'; errorMark = null; renderFileTabs(); showFile();
  if (!keepCell) {
    const want = ex.random === false ? false : true;
    if (sim.cell.randomize !== want) {
      sim.cell.randomize = want; $('cRandom').checked = want;
      sim.msg('info', want ? 'Random part & tray positions switched ON' : 'Random part & tray positions switched OFF for this lesson');
    }
  }
}
function renderFileTabs() {
  const ft = $('fileTabs'); ft.innerHTML = '';
  [['src', prog.srcName], ['dat', prog.datName], ['cfg', '$config.dat']].forEach(([k, n]) => {
    const b = document.createElement('button'); b.textContent = n; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(k === curFile));
    b.onclick = () => { saveEditor(); curFile = k; renderFileTabs(); showFile(); }; ft.appendChild(b);
  });
}
const code = $('code'), hl = $('hl'), gutter = $('gutter');
function fileText(k) { return k === 'src' ? prog.src : k === 'dat' ? prog.dat : CONFIG_DAT; }
function fileName(k) { return k === 'src' ? prog.srcName : k === 'dat' ? prog.datName : '$config.dat'; }
function saveEditor() {
  if (curFile === 'cfg' || code.readOnly) return;
  if (curFile === 'src') prog.src = code.value; else prog.dat = code.value;
  store.set('prog:' + prog.id, { src: prog.src, dat: prog.dat });
}
function showFile() { code.value = fileText(curFile); code.scrollTop = 0; updateLock(); renderCode(); }
const KW = new Set([...KEYWORDS, 'ENDFCT', 'IN', 'OUT', ...ALL_TYPES]);
const BUILTIN_FNS = new Set(['BAS', 'MSGNOTIFY', 'MSGQUIT', 'PULSE', 'OVH_SNAP', 'EOE_SNAP', 'SIN', 'COS', 'TAN', 'ASIN', 'ACOS', 'ATAN2', 'SQRT', 'ABS', 'INV_POS']);
function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function hiLine(s) {
  let out = '', i = 0;
  while (i < s.length) {
    const r = s.slice(i);
    let m;
    if (r[0] === ';' || r[0] === '&') { out += `<span class="c">${esc(r)}</span>`; break; }
    if ((m = /^"[^"]*"?/.exec(r))) { out += `<span class="s">${esc(m[0])}</span>`; i += m[0].length; continue; }
    if ((m = /^#\w+/.exec(r))) { out += `<span class="e">${esc(m[0])}</span>`; i += m[0].length; continue; }
    if ((m = /^\$\w+/.exec(r))) { out += `<span class="v">${esc(m[0])}</span>`; i += m[0].length; continue; }
    if ((m = /^[A-Za-z_]\w*/.exec(r))) {
      const u = m[0].toUpperCase();
      out += KW.has(u) ? `<span class="k">${m[0]}</span>` : BUILTIN_FNS.has(u) ? `<span class="f">${m[0]}</span>` : m[0];
      i += m[0].length; continue;
    }
    if ((m = /^\d+(\.\d*)?([eE][+-]?\d+)?/.exec(r))) { out += `<span class="n">${m[0]}</span>`; i += m[0].length; continue; }
    out += esc(r[0]); i++;
  }
  return out;
}
let lineEls = [], ptrLine = null, errorMark = null;
function renderCode() {
  const lines = code.value.split('\n');
  hl.innerHTML = lines.map(l => `<span class="L">${hiLine(l) || ' '}</span>`).join('');
  lineEls = Array.from(hl.children);
  const fn = fileName(curFile);
  gutter.innerHTML = lines.map((_, i) => `<div data-l="${i + 1}" class="${sim.breakpoints.has(fn + ':' + (i + 1)) ? 'bp' : ''}">${i + 1}</div>`).join('');
  ptrLine = null; markLines(true); syncScroll();
}
function markLines(force) {
  const fn = fileName(curFile);
  const want = sim.line && sim.line.file === fn && (sim.status === 'running' || sim.status === 'paused' || sim.status === 'error') ? sim.line.line : null;
  if (want !== ptrLine || force) {
    if (ptrLine && lineEls[ptrLine - 1]) { lineEls[ptrLine - 1].classList.remove('cur'); gutter.children[ptrLine - 1] && gutter.children[ptrLine - 1].classList.remove('ptr'); }
    ptrLine = want;
    if (want && lineEls[want - 1]) {
      lineEls[want - 1].classList.add('cur'); gutter.children[want - 1] && gutter.children[want - 1].classList.add('ptr');
      const top = (want - 1) * 20, vis = code.clientHeight;
      if (top < code.scrollTop + 20 || top > code.scrollTop + vis - 60) { code.scrollTop = Math.max(0, top - vis / 3); syncScroll(); }
    }
  }
  lineEls.forEach((el, i) => el.classList.toggle('err', !!errorMark && errorMark.file === fn && errorMark.line === i + 1));
}
function syncScroll() { hl.scrollTop = code.scrollTop; hl.scrollLeft = code.scrollLeft; gutter.scrollTop = code.scrollTop; }
code.addEventListener('scroll', syncScroll);
code.addEventListener('input', () => { errorMark = null; renderCode(); saveEditor(); });
code.addEventListener('keydown', e => {
  if (e.key === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '  '); }
});
const updCursor = () => { const ln = code.value.slice(0, code.selectionStart).split('\n').length; $('cursorPos').textContent = `Ln ${ln}`; };
code.addEventListener('keyup', updCursor); code.addEventListener('click', updCursor);
gutter.addEventListener('click', e => {
  const d = e.target.closest('div[data-l]'); if (!d) return;
  const key = fileName(curFile) + ':' + d.dataset.l;
  if (sim.breakpoints.has(key)) sim.breakpoints.delete(key); else sim.breakpoints.add(key);
  d.classList.toggle('bp');
});
gutter.addEventListener('wheel', e => { code.scrollTop += e.deltaY; }, { passive: true });
function updateLock() {
  const busy = sim.status === 'running' || sim.status === 'paused';
  code.readOnly = busy || curFile === 'cfg';
  $('lockNote').classList.toggle('on', busy);
  $('lockNote').textContent = curFile === 'cfg' && !busy ? '$config.dat is read-only: it describes the cell (tools, bases, I/O names, vision results).' : 'The program is running. Press Reset to edit it.';
  if (curFile === 'cfg') $('lockNote').classList.add('on');
  ['btnAddPTP', 'btnAddLIN', 'btnTouch', 'btnRevert'].forEach(id => $(id).disabled = busy);
}
exSel.onchange = () => { saveEditor(); doReset(); loadExample(exSel.value); resetCell(); };
$('btnRevert').onclick = () => { store.del('prog:' + prog.id); loadExample(prog.id, true); sim.msg('info', `${prog.srcName} reverted to the original example`); };
$('btnCheck').onclick = () => {
  saveEditor();
  try { new KrlInterp(sim).load(files()); errorMark = null; markLines(true); sim.msg('ack', `${prog.srcName}: no syntax errors`); }
  catch (e) { if (!e.krl) throw e; showError(e); sim.msg('error', `Syntax error in ${e.file}, line ${e.line}: ${e.message}`); }
};
function files() { return { cfg: CONFIG_DAT, src: prog.src, dat: prog.dat, srcName: prog.srcName, datName: prog.datName }; }
function showError(e) {
  errorMark = { file: e.file, line: e.line };
  const k = e.file === prog.srcName ? 'src' : e.file === prog.datName ? 'dat' : e.file === '$config.dat' ? 'cfg' : null;
  if (k && k !== curFile) { saveEditor(); curFile = k; renderFileTabs(); showFile(); }
  markLines(true);
  const top = (e.line - 1) * 20; code.scrollTop = Math.max(0, top - code.clientHeight / 3); syncScroll();
}
sim.on('error', showError);

// ---------------- teach (touch up / insert motion) ----------------
function fmtF(v) { return (Math.round(v * 100) / 100).toFixed(2).replace(/\.?0+$/, m => m.startsWith('.') ? '.0' : m).replace(/^-0\.0$/, '0.0'); }
function nowValue(type) {
  const p = sim.robot.posAct(), q = sim.robot.q;
  const f = k => `${k} ${fmtF(p[k])}`;
  if (type === 'E6AXIS' || type === 'AXIS') return '{' + q.map((v, i) => `A${i + 1} ${fmtF(v)}`).join(',') + (type === 'E6AXIS' ? ',E1 0.0,E2 0.0,E3 0.0,E4 0.0,E5 0.0,E6 0.0' : '') + '}';
  const xyz = ['X', 'Y', 'Z', 'A', 'B', 'C'].map(f).join(',');
  if (type === 'FRAME') return `{${xyz}}`;
  return `{${xyz},S ${p.S},T ${p.T}` + (type === 'E6POS' ? ',E1 0.0,E2 0.0,E3 0.0,E4 0.0,E5 0.0,E6 0.0}' : '}');
}
function teachComment() { return `; TOOL ${sim.actIndex('tool')}, BASE ${sim.actIndex('base')}`; }
function upsertPoint(name) {
  const lines = prog.dat.split('\n');
  const re = new RegExp(`^(\\s*DECL\\s+(?:GLOBAL\\s+)?)(E6POS|POS|FRAME|E6AXIS|AXIS)(\\s+${name}\\s*=\\s*)\\{[^}]*\\}(.*)$`, 'i');
  for (let i = 0; i < lines.length; i++) {
    const m = re.exec(lines[i]);
    if (m) { lines[i] = `${m[1]}${m[2]}${m[3]}${nowValue(m[2].toUpperCase())}  ${teachComment()}`; prog.dat = lines.join('\n'); return 'updated'; }
  }
  if (new RegExp(`^\\s*DECL\\s+\\w+\\s+${name}\\b`, 'im').test(prog.dat)) return 'notpoint';
  const decl = `DECL E6POS ${name}=${nowValue('E6POS')}  ${teachComment()}`;
  const k = lines.findIndex(l => /^\s*ENDDAT/i.test(l));
  if (k >= 0) lines.splice(k, 0, decl); else lines.push(decl);
  prog.dat = lines.join('\n'); return 'added';
}
function cursorLineIdx() { saveEditor(); return code.value.slice(0, code.selectionStart).split('\n').length - 1; }
$('btnTouch').onclick = () => {
  if (curFile !== 'src') { sim.msg('warn', 'Touch up works on motion lines in the .src file'); return; }
  const li = cursorLineIdx(); const line = prog.src.split('\n')[li] || '';
  const m = /^\s*(?:S?PTP|S?LIN)\s+([A-Za-z_]\w*)\s*(?:C_\w+\s*)?(?:;.*)?$/i.exec(line) || /^\s*S?CIRC\s+[A-Za-z_]\w*\s*,\s*([A-Za-z_]\w*)/i.exec(line);
  if (!m || /^(XHOME|\$)/i.test(m[1])) { sim.msg('warn', 'Put the cursor on a motion line like "LIN P3" to touch up its point'); return; }
  const r = upsertPoint(m[1]);
  if (r === 'notpoint') { sim.msg('warn', `${m[1]} is not a position variable in ${prog.datName}`); return; }
  store.set('prog:' + prog.id, { src: prog.src, dat: prog.dat });
  sim.msg('ack', `Point ${m[1]} ${r === 'added' ? 'created' : 'touched up'} in ${prog.datName} (${teachComment().slice(2)})`);
};
function insertMotion(kind) {
  if (curFile !== 'src') { curFile = 'src'; renderFileTabs(); showFile(); }
  const li = cursorLineIdx(); const lines = prog.src.split('\n');
  let n = 1; while (new RegExp(`\\bP${n}\\b`, 'i').test(prog.src + prog.dat)) n++;
  const indent = (/^(\s*)/.exec(lines[li] || '  ')[1]) || '  ';
  const at = /^\s*END\b/i.test(lines[li] || '') ? li : li + 1;
  lines.splice(at, 0, `${indent}${kind} P${n}`);
  prog.src = lines.join('\n'); upsertPoint('P' + n);
  store.set('prog:' + prog.id, { src: prog.src, dat: prog.dat });
  showFile();
  const pos = lines.slice(0, at + 1).join('\n').length; code.focus(); code.setSelectionRange(pos, pos); updCursor();
  sim.msg('ack', `${kind} P${n} inserted, point stored in ${prog.datName} (${teachComment().slice(2)})`);
}
$('btnAddPTP').onclick = () => insertMotion('PTP');
$('btnAddLIN').onclick = () => insertMotion('LIN');

// ---------------- run keys ----------------
function doStart(step) {
  if (sim.status === 'running' || sim.status === 'paused') { sim.start(step); return; }
  saveEditor(); errorMark = null;
  if (sim.robot.plan) { sim.msg('warn', 'Wait until the jog motion has finished'); return; }
  sim.jogStop();
  sim.start(step, files());
}
function doReset(full) {
  sim.reset(); errorMark = null;
  if (full) {
    sim.jogStop(); sim.robot.plan = null; sim.robot.q = [0, -90, 90, 0, 0, 0];
    sim.selectTool(1); sim.selectBase(0);
    resetCell();
  }
  updateLock(); markLines(true);
}
$('kStart').onclick = () => doStart(false);
$('kStep').onclick = () => doStart(true);
$('kStop').onclick = () => sim.stop();
$('kReset').onclick = () => { doReset(true); sim.msg('info', 'Reset: program back to the first line, robot at home, gripper open, new parts and tray'); };
sim.on('state', () => { updateLock(); markLines(true); });
window.addEventListener('keydown', e => {
  if (e.target === code || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.key === 'F5') { e.preventDefault(); doStart(false); }
  if (e.key === 'F10') { e.preventDefault(); doStart(true); }
  if (e.key === 'Escape') sim.stop();
});

// override + mode
const ov = $('ov');
ov.oninput = () => { sim.sys.ov = +ov.value; };
sim.on('ov', () => { ov.value = sim.sys.ov; });
$('modeSeg').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (sim.status === 'running' && !sim.paused) { sim.msg('warn', 'Stop the program before changing the operating mode'); return; }
  sim.sys.mode = b.dataset.m;
  for (const x of $('modeSeg').children) x.setAttribute('aria-pressed', String(x === b));
  sim.msg('info', b.dataset.m === 'T1' ? 'Mode T1: reduced speed (max 250 mm/s)' : 'Mode AUT: full programmed speed');
};

// tabs
document.querySelector('.tabs').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  for (const x of document.querySelectorAll('.tabs button')) x.setAttribute('aria-selected', String(x === b));
  for (const p of document.querySelectorAll('.panel')) p.classList.toggle('on', p.id === 'tab-' + b.dataset.tab);
};

// ---------------- jog ----------------
let jogMode = 'axis', jogInc = 0;
function buildJogRows() {
  const rows = $('jogRows'); rows.innerHTML = '';
  const names = jogMode === 'axis' ? ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'] : ['X', 'Y', 'Z', 'A', 'B', 'C'];
  names.forEach((n, i) => {
    const lab = document.createElement('div'); lab.className = 'ax'; lab.textContent = n;
    const minus = document.createElement('button'); minus.textContent = '−'; minus.setAttribute('aria-label', `${n} minus`);
    const val = document.createElement('div'); val.className = 'val'; val.id = 'jv' + i;
    const plus = document.createElement('button'); plus.textContent = '+'; plus.setAttribute('aria-label', `${n} plus`);
    for (const [b, d] of [[minus, -1], [plus, 1]]) {
      b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); if (jogInc > 0) sim.jogIncrement(jogMode, i, d, jogInc); else sim.jogStart(jogMode, i, d); });
      const up = () => sim.jogStop(); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    }
    rows.append(lab, minus, val, plus);
  });
}
buildJogRows();
function segHandler(id, fn) {
  $(id).onclick = e => { const b = e.target.closest('button'); if (!b) return; for (const x of $(id).children) x.setAttribute('aria-pressed', String(x === b)); fn(b.dataset.v); };
}
segHandler('jogMode', v => { jogMode = v; buildJogRows(); });
segHandler('jogInc', v => { jogInc = +v; });
$('toolSel').onchange = e => { sim.selectTool(+e.target.value); };
$('baseSel').onchange = e => { sim.selectBase(+e.target.value); };
$('jGripOpen').onclick = () => sim.cell.setOut(2, false);
$('jGripClose').onclick = () => sim.cell.setOut(2, true);
$('jConv').onclick = () => sim.cell.setOut(1, !sim.cell.out[1]);
$('jHome').onclick = () => {
  if ((sim.status === 'running' && !sim.paused) || sim.robot.plan) { sim.msg('warn', 'Robot is busy'); return; }
  try { sim.robot.start(sim.robot.planPTPJoints([0, -90, 90, 0, 0, 0])).catch(e => sim.msg('warn', e.message)); } catch (e) { sim.msg('warn', e.message); }
};

// ---------------- cell & I/O ----------------
const IN_NAMES = { 1: ['DI_PART_AT_EYE', 'Part at photo-eye'], 2: ['DI_GRIP_PART', 'Gripper holds a part'], 3: ['DI_GRIP_OPEN', 'Gripper open'], 4: ['DI_TRAY_READY', 'Tray ready'] };
const OUT_NAMES = { 1: ['DO_CONVEYOR', 'Conveyor run'], 2: ['DO_GRIP_CLOSE', 'Close gripper'], 4: ['DO_TRAY_CHANGE', 'Exchange tray'] };
function buildIO() {
  const mk = (el, map, kind) => {
    el.innerHTML = '';
    for (const [n, [sig, desc]] of Object.entries(map)) {
      const l = document.createElement('span'); l.className = 'lamp'; l.id = `${kind}${n}`;
      const c = document.createElement('code'); c.textContent = `$${kind === 'i' ? 'IN' : 'OUT'}[${n}]`;
      let d;
      if (kind === 'o') { d = document.createElement('button'); d.className = 'btn'; d.onclick = () => sim.cell.setOut(+n, !sim.cell.out[n]); }
      else d = document.createElement('span');
      d.innerHTML = `${desc} <small style="color:var(--ink-soft)">${sig}</small>`;
      el.append(l, c, d);
    }
  };
  mk($('ioIn'), IN_NAMES, 'i'); mk($('ioOut'), OUT_NAMES, 'o');
}
buildIO();
function resetCell() { sim.cell.reset(); sim.trace = []; renderResults(); ovhShow = eoeShow = null; }
$('cReset').onclick = () => { if (sim.status === 'running' && !sim.paused) { sim.msg('warn', 'Stop or reset the program first'); return; } const hit = sim.cell.collided; resetCell(); if (hit && sim.cell.checkCollision(sim.robot.q)) { sim.robot.abort(); sim.robot.q = [0, -90, 90, 0, 0, 0]; sim.msg('info', 'Robot was in collision and has been put back at home'); } sim.msg('info', 'Cell reset: new parts on the conveyor, new tray'); };
$('cTray').onclick = () => { sim.cell.setOut(4, true); setTimeout(() => sim.cell.setOut(4, false), 300); };
$('cRandom').onchange = e => { sim.cell.randomize = e.target.checked; sim.msg('info', 'Takes effect for new parts and the next tray (Reset cell)'); };
function renderResults() {
  const tb = document.querySelector('#results tbody');
  const rs = sim.cell.results.slice(-12).reverse();
  tb.innerHTML = rs.length ? rs.map(r => `<tr><td>${r.slot}</td><td class="m">${r.dx.toFixed(2)}</td><td class="m">${r.dy.toFixed(2)}</td><td class="m">${r.da.toFixed(2)}</td><td class="m">${r.drop.toFixed(1)}</td><td><span class="rating ${r.rating}">${r.rating === 'PRECISE' ? 'Precise' : r.rating === 'OK' ? 'OK' : r.rating === 'POOR' ? 'Poor' : 'Missed'}</span></td></tr>`).join('')
    : '<tr><td colspan="6" class="note">No parts placed yet. Run example 03 to fill the tray.</td></tr>';
}
renderResults();

// ---------------- messages ----------------
const msgList = $('msgList');
function fmtTime(t) { return t.toFixed(1) + 's'; }
sim.on('msg', m => {
  const d = document.createElement('div'); d.className = 'msg ' + m.type;
  d.innerHTML = `<i></i><time>${fmtTime(m.t)}</time><span></span>`; d.lastChild.textContent = m.text;
  msgList.prepend(d); while (msgList.children.length > 120) msgList.lastChild.remove();
});
$('msgClear').onclick = () => { msgList.innerHTML = ''; };
$('msgBig').onclick = () => { const b = $('msgs').classList.toggle('big'); $('msgBig').textContent = b ? 'Collapse' : 'Expand'; };
sim.on('collision', () => { /* message already posted */ });

// ---------------- view tools ----------------
$('vReset').onclick = () => { userMovedView = false; resize(); };
$('vCams').onclick = e => { const off = $('cams').classList.toggle('off'); e.target.setAttribute('aria-pressed', String(!off)); resize(); };
const compactMQ = window.matchMedia('(max-width:980px) and (orientation:portrait), (max-height:520px) and (orientation:landscape)');
$('msgList').addEventListener('click', () => { if (!compactMQ.matches) return; const b = $('msgs').classList.toggle('big'); $('msgBig').textContent = b ? 'Collapse' : 'Expand'; });
$('vFrames').onclick = e => { frames.visible = !frames.visible; e.target.setAttribute('aria-pressed', String(frames.visible)); };
$('vTrace').onclick = e => { trace.visible = !trace.visible; e.target.setAttribute('aria-pressed', String(trace.visible)); if (trace.visible) sim.trace = []; };
let simSpeed = 1;
$('vSpeed').onclick = e => { simSpeed = simSpeed === 1 ? 2 : simSpeed === 2 ? 4 : 1; e.target.textContent = `Speed ${simSpeed}×`; };

// ---------------- variables view ----------------
function varRows(I) {
  const rows = [];
  const fr = I && I.stack && I.stack[I.stack.length - 1];
  const add = (scope, rec, where) => {
    if (rec.sys) return;
    let v;
    try { v = rec.alias ? (rec.alias.async ? '…' : rec.alias.get()) : (rec.get ? rec.get() : rec.value); } catch (e) { v = undefined; }
    if (rec.signal) { rows.push([where, rec.name, 'SIGNAL', `${rec.signal} = ${fmtVal(v)}`]); return; }
    if (rec.dims && Array.isArray(v)) {
      if (v.length <= 8) v.forEach((x, i) => rows.push([where, `${rec.name}[${i + 1}]`, rec.type, fmtVal(x)]));
      else rows.push([where, rec.name, `${rec.type}[${v.length}]`, '…']);
    } else rows.push([where, rec.name, rec.type || (rec.alias ? rec.declType || 'OUT' : ''), fmtVal(v)]);
  };
  if (fr) for (const [, r] of fr.locals) add(fr.locals, r, fr.routine.name.toLowerCase());
  if (I && I.globals) for (const [, r] of I.globals) {
    if (['TOOL_DATA', 'BASE_DATA'].includes(r.name)) continue;
    add(I.globals, r, 'global');
  }
  return rows;
}
function renderVars() {
  const I = sim.interp && sim.interp.globals && sim.interp.globals.size ? sim.interp : null;
  const rows = varRows(I);
  document.querySelector('#varTable tbody').innerHTML = rows.length
    ? '<tr><th>Scope</th><th>Name</th><th>Type</th><th>Value</th></tr>' + rows.map(r => `<tr><td>${r[0]}</td><td class="m">${r[1]}</td><td>${r[2]}</td><td class="m">${esc(r[3])}</td></tr>`).join('')
    : '<tr><td class="note">Start a program to see its variables.</td></tr>';
  const S = sim.sys, p = sim.robot.posAct();
  const sys = [['$POS_ACT', fmtVal(Object.fromEntries(['X', 'Y', 'Z', 'A', 'B', 'C', 'S', 'T'].map(k => [k, Math.round(p[k] * 100) / 100])))],
  ['$TOOL', fmtVal(S.tool)], ['$BASE', fmtVal(S.base)], ['$VEL.CP', S.velCP + ' m/s'], ['$VEL_AXIS[1..6]', S.velAxis.join(', ') + ' %'],
  ['$OV_PRO', S.ov + ' %'], ['$TIMER[1]', sim.timerGet(1) + ' ms' + (sim.timers[1].stopped ? ' (stopped)' : '')], ['$MODE_OP', '#' + S.mode]];
  document.querySelector('#sysTable tbody').innerHTML = sys.map(r => `<tr><td class="m">${r[0]}</td><td class="m">${esc(r[1])}</td></tr>`).join('');
  $('stackView').textContent = sim.callStack && sim.callStack.length ? sim.callStack.map(s => s.toLowerCase() + '()').join('  ›  ') : 'No program running.';
}

// ---------------- periodic UI ----------------
const STATE_TXT = { idle: 'Idle', running: 'Running', paused: 'Stopped', done: 'Finished', error: 'Error' };
const toolNames = ['Flange', 'Gripper', 'Wrist camera'], baseNames = ['World', 'Conveyor', 'Tray'];
let lastResults = -1;
function uiTick() {
  const st = sim.status;
  $('hudState').textContent = (st === 'paused' && sim.interp && sim.interp.stepMode ? 'Step mode' : STATE_TXT[st]) + (prog ? `  ${prog.srcName}` : '');
  $('hudLamp').className = 'lamp ' + (st === 'running' ? 'run' : st === 'paused' ? 'pause' : st === 'error' ? 'err' : '');
  $('hudMode').textContent = sim.sys.mode; $('hudOv').textContent = sim.sys.ov + '%'; $('ovVal').textContent = sim.sys.ov + '%';
  const ti = sim.actIndex('tool'), bi = sim.actIndex('base');
  $('hudTool').textContent = ti >= 0 ? `${ti} ${toolNames[ti] || ''}` : 'custom'; $('hudBase').textContent = bi >= 0 ? `${bi} ${baseNames[bi] || ''}` : 'custom';
  $('hudTime').textContent = sim.time.toFixed(1) + ' s';
  if (document.activeElement !== $('toolSel')) $('toolSel').value = String(ti);
  if (document.activeElement !== $('baseSel')) $('baseSel').value = String(bi);
  // jog values
  const q = sim.robot.q, p = sim.robot.posAct();
  const vals = jogMode === 'axis' ? q.map(v => v.toFixed(2) + '°') : ['X', 'Y', 'Z', 'A', 'B', 'C'].map((k, i) => p[k].toFixed(2) + (i < 3 ? '' : '°'));
  vals.forEach((v, i) => { const el = $('jv' + i); if (el) el.textContent = v; });
  $('posAxes').innerHTML = q.map((v, i) => `<div><small>A${i + 1}</small>${v.toFixed(2)}</div>`).join('');
  $('posCart').innerHTML = ['X', 'Y', 'Z', 'A', 'B', 'C'].map(k => `<div><small>${k}</small>${p[k].toFixed(2)}</div>`).join('');
  // io
  const ins = sim.cell.inputs();
  for (const n of Object.keys(IN_NAMES)) $('i' + n).classList.toggle('on', ins[n]);
  for (const n of Object.keys(OUT_NAMES)) $('o' + n).classList.toggle('on', sim.cell.out[n]);
  $('jConv').textContent = sim.cell.out[1] ? 'Stop conveyor' : 'Run conveyor';
  const o = sim.cell.tray.offset;
  $('trayTruth').textContent = sim.cell.tray.present ? `Hidden truth: the real tray sits ${o.dx.toFixed(1)} mm in X, ${o.dy.toFixed(1)} mm in Y and ${o.da.toFixed(1)}° away from its nominal base. The wrist camera has to find this.` : 'Tray is being exchanged…';
  if (sim.cell.results.length !== lastResults) { lastResults = sim.cell.results.length; renderResults(); }
  if ($('tab-vars').classList.contains('on')) renderVars();
}

// ---------------- help ----------------
$('helpBody').innerHTML = `
<h3>How this cell works</h3>
<p>A conveyor brings cubes to a photo-eye. The <b>overhead camera</b> measures where each cube lies and how it is rotated; the robot picks it. The tray is never exactly where it was taught, so the <b>wrist camera</b> looks at the marker printed in each slot, the robot corrects its position until the marker is centred, and only then places the cube. Example 03 does the full job; the Cell tab shows how precisely each part was placed.</p>
<h3>Running a program</h3>
<ul>
<li><b>Start</b> (F5) runs the program; <b>Step</b> (F10) executes one line at a time. The yellow line is the next line to run.</li>
<li><b>Stop</b> (Esc) holds the robot. Start again to continue. <b>Reset</b> cancels the program and restores the whole cell: robot at home, gripper open, new parts and tray. Your code is kept.</li>
<li>Click a line number to set a breakpoint.</li>
<li>T1 limits the speed to 250 mm/s. AUT uses the programmed speed. The override slider scales everything.</li>
</ul>
<h3>Teaching points</h3>
<p>Jog the robot in the Jog tab, put the cursor in the .src file and press <b>+ PTP</b> or <b>+ LIN</b>. The point is stored in the .dat file with the active tool and base, like an inline form. <b>Touch up</b> re-teaches the point used on the cursor line. A point is always interpreted in the <code>$BASE</code> and <code>$TOOL</code> that are active when the motion runs, so select the same tool and base before you teach.</p>
<h3>Coordinates</h3>
<p>Units are mm and degrees. <code>A</code>, <code>B</code>, <code>C</code> rotate about Z, Y and X. With <code>C 180</code> the tool Z axis points down, so a negative Z offset in the tool frame moves <i>up</i>: <code>LIN P1 : {Z -100}</code> is 100 mm above P1. The geometric operator <code>:</code> chains frames: <code>$POS_ACT : VIS_MARK</code> converts a camera measurement into base coordinates.</p>
<table>
<tr><td>BASE_DATA[1]</td><td>Conveyor pick zone, on the belt surface</td></tr>
<tr><td>BASE_DATA[2]</td><td>Nominal tray position (the real tray is shifted)</td></tr>
<tr><td>TOOL_DATA[1]</td><td>Gripper TCP between the fingertips</td></tr>
<tr><td>TOOL_DATA[2]</td><td>Wrist camera, Z = viewing direction</td></tr>
</table>
<h3>Writing KRL</h3>
<p>Switch to <b>KRL reference</b> at the top of this tab for the full language guide: program layout, data types, every motion command, loops and conditions, subprograms, system variables and all built-in functions, with examples you can paste into the editor. It also lists where the simulator differs from a real controller.</p>
<h3>Things to try</h3>
<ul>
<li>Step through example 01 and switch the trace on to compare PTP and LIN paths.</li>
<li>Run example 02, then turn random positions on, reset the cell and run it again.</li>
<li>In example 03, remove the REPEAT loop and place with a single EOE_SNAP(). Compare the results.</li>
<li>Finish example 04: place the sorted parts precisely by calling the alignment from example 03.</li>
<li>Measure the cycle time with $TIMER[1] and make it faster without losing precision.</li>
</ul>
<p class="note">A learning tool, not affiliated with or endorsed by KUKA. KRL behaviour is simplified.</p>
`;

// KRL reference: highlight code samples, keep links inside the panel
for (const c of document.querySelectorAll('#refBody pre code.language-krl')) c.innerHTML = c.textContent.replace(/\n$/, '').split('\n').map(hiLine).join('\n');
$('helpSeg').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  for (const x of $('helpSeg').children) x.setAttribute('aria-pressed', String(x === b));
  for (const id of ['helpBody', 'refBody']) $(id).hidden = id !== b.dataset.v;
  $(b.dataset.v).scrollTop = 0;
};
$('refBody').addEventListener('click', e => {
  const a = e.target.closest('a'); if (!a) return;
  const href = a.getAttribute('href') || '';
  if (href.startsWith('#')) { e.preventDefault(); const t = document.getElementById('ref-' + href.slice(1)); if (t) t.scrollIntoView({ block: 'start' }); }
});

// ---------------- main loop ----------------
let userMovedView = false;
controls.addEventListener('start', () => { userMovedView = true; });
function fitView() {
  // pull the camera back when the free part of the view is narrow
  const r = $('viewport').getBoundingClientRect(), cw = $('cams').getBoundingClientRect().width, mh = Math.min($('msgs').getBoundingClientRect().height, 110);
  const asp = Math.max(0.3, (r.width - cw) / Math.max(1, r.height - mh));
  const small = Math.min(r.width, r.height) < 520;
  const f = Math.min(2.4, Math.max(1, 0.88 / asp)) * (small ? 0.8 : 1);
  const t = HOME_VIEW.target, p = HOME_VIEW.pos;
  camera.position.set(t[0] + (p[0] - t[0]) * f, t[1] + (p[1] - t[1]) * f, t[2] + (p[2] - t[2]) * f);
  controls.target.set(...t); controls.update();
}
function resize() {
  const r = $('viewport').getBoundingClientRect(); if (r.width < 2 || r.height < 2) return;
  renderer.setSize(r.width, r.height, false); camera.aspect = r.width / Math.max(1, r.height);
  const sx = Math.round($('cams').getBoundingClientRect().width / 2), sy = Math.round(Math.min($('msgs').getBoundingClientRect().height, 110) / 2);
  camera.setViewOffset(r.width, r.height, sx, sy, r.width, r.height);
  camera.updateProjectionMatrix();
  if (!userMovedView) fitView();
}
window.addEventListener('resize', resize); new ResizeObserver(resize).observe($('viewport'));
resize();
loadExample(store.get('last') || 'vision');
$('loading').remove();
sim.msg('info', 'Welcome. Pick a program, then press Start or Step. Example 03 runs the full vision cell.');

let last = performance.now(), frameNo = 0, uiT = 0;
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000) * simSpeed; last = now; frameNo++;
  const n = Math.max(1, Math.ceil(dt / 0.01));
  for (let i = 0; i < n; i++) sim.step(dt / n);
  // scene sync
  syncRobot(); syncParts();
  trayGroup.visible = sim.cell.tray.present; if (sim.cell.tray.T) setT(trayGroup, sim.cell.tray.T);
  beltTex.offset.x = (-sim.cell.beltPos / (beltLen / 4)) % 1;
  const blocked = sim.cell.inputs()[1]; beamMat.opacity = blocked ? 0.9 : 0.3; beamMat.color.setHex(blocked ? 0xff2a1a : 0xff6a5f);
  setT(fTcp, tmul(fk(sim.robot.q), frameToT(sim.sys.tool)));
  if (trace.visible) syncTrace();
  controls.update();
  renderer.render(scene, camera);
  // vision feeds
  const camE = tmul(sim.cell.camT(sim.robot.q), RX180);
  camEoe.c.matrix.copy(toM4(camE)); camEoe.c.matrixWorldNeedsUpdate = true;
  for (const cm of [camOvh, camEoe]) {
    if (cm.snapPending || (now > cm.freezeUntil && frameNo % 2 === 0)) { cm.r.render(scene, cm.c); cm.snapPending = false; }
  }
  drawOverlays(now);
  if (now - uiT > 90) { uiT = now; uiTick(); markLines(); }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
