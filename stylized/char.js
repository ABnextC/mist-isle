// 스타일화 캐릭터 시험판(본 게임과 별개). 코드로 모델·질감·윤곽선을 만든다.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

// ───────── 선택지 ─────────
const SKINS = ['#f7d9c4', '#efc29c', '#dca27a', '#b87850', '#8a5638'];
const HAIRS = ['#3a2a22', '#7a4a2a', '#c99a54', '#d8d2c6', '#a8442e', '#2f3f63'];
const EYES = ['#5b3a24', '#3f7a52', '#3b66a8', '#7a5aa8', '#8a8a92'];
const CLOTHS = [
  { name: '청록', main: '#2f8f8a', sub: '#e9dfc8', pants: '#34405a' },
  { name: '적갈', main: '#a8472f', sub: '#efe4cf', pants: '#4a3a30' },
  { name: '남색', main: '#34508c', sub: '#e4e4dc', pants: '#2f3036' },
  { name: '올리브', main: '#6c7a3a', sub: '#eadfc2', pants: '#4b4034' },
];
const HAIR_STYLES = [['long', '긴 머리'], ['bob', '단발'], ['tail', '묶음'], ['short', '짧은 머리']];
const OUTFITS = [['tunic', '튜닉'], ['dress', '원피스'], ['vest', '조끼']];

const cfg = { hair: 'long', hairC: 1, eye: 2, skin: 1, cloth: 0, outfit: 'tunic', build: 0, rot: true };

// ───────── 렌더러·장면 ─────────
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = false;
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
scene.add(new THREE.HemisphereLight(0xfff4e0, 0x8aa0b8, 1.15));
const key = new THREE.DirectionalLight(0xfff0d8, 2.2);
key.position.set(2.4, 3.6, 3.2);
scene.add(key);
const fill = new THREE.DirectionalLight(0xbcd0ff, 0.5);
fill.position.set(-3, 1.5, -2);
scene.add(fill);

// 부드러운 그림자 판
{
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, 'rgba(40,40,30,.38)'); gr.addColorStop(1, 'rgba(40,40,30,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.002;
  scene.add(m);
}

// ───────── 툰 재질 ─────────
// 그늘은 살짝 차갑게, 빛은 따뜻하게. 네 단계.
const grad = (() => {
  const d = new Uint8Array([
    128, 120, 160, 255,
    196, 186, 204, 255,
    240, 236, 232, 255,
    255, 255, 255, 255]);
  const t = new THREE.DataTexture(d, 4, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
})();
const INK = 0x2a1e1a;

function toon(color, map, extra = {}) {
  return new THREE.MeshToonMaterial({ color, map: map || null, gradientMap: grad, ...extra });
}
// 뒤집은 껍데기 윤곽선
function inked(mesh, w = 0.008, color = INK) {
  const s = mesh.scale;
  const k = w / ((Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3);
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed += normalize(normal) * ' + k.toFixed(5) + ';');
  };
  const o = new THREE.Mesh(mesh.geometry, m);
  o.userData.outline = true;
  mesh.add(o);
  return mesh;
}
function part(geo, mat, w = 0.008) {
  const m = new THREE.Mesh(geo, mat);
  m._w = w;
  return m;
}
// 크기를 정한 뒤 윤곽선을 붙인다
function fin(m, w) { return inked(m, w ?? m._w ?? 0.008); }

// ───────── 손으로 그린 듯한 질감(캔버스) ─────────
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
function blobs(g, w, h, n, rMin, rMax, col, a) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, r = mix(rMin, rMax, rnd());
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, col.replace('A', a)); gr.addColorStop(1, col.replace('A', 0));
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
function clothTex(repeat) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    blobs(g, w, h, 40, 20, 60, 'rgba(120,110,130,A)', 0.10);
    blobs(g, w, h, 24, 16, 40, 'rgba(255,255,255,A)', 0.35);
    g.strokeStyle = 'rgba(90,80,100,.07)'; g.lineWidth = 1;
    for (let i = -h; i < w; i += 7) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); }
    for (let i = 0; i < w; i += 9) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); }
  }, repeat);
}
function leatherTex(repeat) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    blobs(g, w, h, 60, 10, 50, 'rgba(70,40,20,A)', 0.14);
    blobs(g, w, h, 30, 10, 36, 'rgba(255,240,220,A)', 0.4);
    g.strokeStyle = 'rgba(60,35,20,.18)'; g.lineWidth = 1.2;
    for (let i = 0; i < 14; i++) { const x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd() * 30 - 15, y + rnd() * 30 - 15); g.stroke(); }
  }, repeat);
}
// 머리: 결(세로선) + 윗면 빛 띠
function hairTex(ring) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = rnd() * w, dark = rnd() < 0.5;
      g.strokeStyle = dark ? 'rgba(60,40,50,.16)' : 'rgba(255,255,255,.55)';
      g.lineWidth = 1 + rnd() * 2.5;
      g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + rnd() * 8 - 4, h * .3, x + rnd() * 8 - 4, h * .7, x + rnd() * 6 - 3, h); g.stroke();
    }
    if (ring) {
      const gr = g.createLinearGradient(0, h * 0.50, 0, h * 0.82);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, h * 0.5, w, h * 0.32);
      const gr2 = g.createLinearGradient(0, h * 0.82, 0, h);
      gr2.addColorStop(0, 'rgba(70,50,70,0)'); gr2.addColorStop(1, 'rgba(70,50,70,.28)');
      g.fillStyle = gr2; g.fillRect(0, h * 0.82, w, h * 0.18);
    }
  });
}

// ───────── 얼굴 그림(머리 앞면 판에 입힘) ─────────
const FACE_W = 512, FACE_H = 370, PX = 284.5; // 1라디안당 픽셀
function drawFace(g, c, blink) {
  g.clearRect(0, 0, FACE_W, FACE_H);
  const eyeY = 188, eyeDX = 106, ink = '#2a1e1a';
  // 홍조
  for (const s of [-1, 1]) {
    const x = 256 + s * 128, y = 248;
    const gr = g.createRadialGradient(x, y, 0, x, y, 34);
    gr.addColorStop(0, 'rgba(240,120,120,.40)'); gr.addColorStop(1, 'rgba(240,120,120,0)');
    g.fillStyle = gr; g.fillRect(x - 34, y - 34, 68, 68);
  }
  // 눈썹
  g.strokeStyle = HAIRS[c.hairC]; g.lineCap = 'round'; g.lineWidth = 8;
  for (const s of [-1, 1]) {
    const x = 256 + s * eyeDX;
    g.beginPath(); g.moveTo(x - s * 38, 124 + 2); g.quadraticCurveTo(x + s * 2, 112, x + s * 40, 124 + 4); g.stroke();
  }
  for (const s of [-1, 1]) {
    const x = 256 + s * eyeDX, y = eyeY;
    if (blink) {
      g.strokeStyle = ink; g.lineWidth = 6;
      g.beginPath(); g.moveTo(x - 38, y + 6); g.quadraticCurveTo(x, y + 20, x + 38, y + 6); g.stroke();
      continue;
    }
    // 흰자
    g.fillStyle = '#fdfaf6';
    g.beginPath(); g.ellipse(x, y, 38, 44, 0, 0, TAU); g.fill();
    // 눈동자
    const ix = x + s * -3, iy = y + 6;
    const ic = EYES[c.eye];
    const gr = g.createLinearGradient(0, iy - 36, 0, iy + 40);
    gr.addColorStop(0, shade(ic, -0.45)); gr.addColorStop(0.55, ic); gr.addColorStop(1, shade(ic, 0.35));
    g.save();
    g.beginPath(); g.ellipse(x, y, 38, 44, 0, 0, TAU); g.clip();
    g.fillStyle = gr; g.beginPath(); g.ellipse(ix, iy, 27, 34, 0, 0, TAU); g.fill();
    g.fillStyle = '#1a1210'; g.beginPath(); g.ellipse(ix, iy + 2, 12, 16, 0, 0, TAU); g.fill();
    // 위 눈꺼풀 그림자
    const sg = g.createLinearGradient(0, y - 46, 0, y - 10);
    sg.addColorStop(0, 'rgba(60,40,50,.45)'); sg.addColorStop(1, 'rgba(60,40,50,0)');
    g.fillStyle = sg; g.fillRect(x - 40, y - 46, 80, 40);
    g.restore();
    // 빛 점
    g.fillStyle = '#fff';
    g.beginPath(); g.ellipse(ix - 9, iy - 12, 8, 9, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(ix + 10, iy + 12, 4, 4.5, 0, 0, TAU); g.fill();
    // 윗선(속눈썹 굵게)
    g.strokeStyle = ink; g.lineWidth = 8; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x - 41, y + 2); g.bezierCurveTo(x - 30, y - 40, x + 30, y - 44, x + 42, y - 4); g.stroke();
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(x + s * 40, y - 4); g.lineTo(x + s * 52, y - 12); g.stroke();
    // 아랫선(가늘게)
    g.strokeStyle = 'rgba(42,30,26,.45)'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(x - 30, y + 36); g.quadraticCurveTo(x, y + 48, x + 30, y + 36); g.stroke();
  }
  // 입
  g.strokeStyle = '#8f3d3a'; g.lineWidth = 5; g.lineCap = 'round';
  g.beginPath(); g.moveTo(256 - 20, 298); g.quadraticCurveTo(256, 312, 256 + 20, 298); g.stroke();
  g.fillStyle = 'rgba(210,100,96,.55)';
  g.beginPath(); g.ellipse(256, 303, 9, 3.2, 0, 0, TAU); g.fill();
  // 콧방울 점
  g.fillStyle = 'rgba(150,80,60,.35)';
  g.beginPath(); g.ellipse(256 - 8, 252, 3, 2.2, 0, 0, TAU); g.fill();
  g.beginPath(); g.ellipse(256 + 8, 252, 3, 2.2, 0, 0, TAU); g.fill();
}
function shade(hex, k) {
  const c = new THREE.Color(hex);
  const o = k < 0 ? c.clone().multiplyScalar(1 + k) : c.clone().lerp(new THREE.Color(1, 1, 1), k);
  return '#' + o.getHexString();
}

// ───────── 기하 도우미 ─────────
// 턱을 좁힌 머리 구
function deformHead(geo, R) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = clamp(-y / R, 0, 1);
    const k = 1 - 0.34 * Math.pow(t, 1.5);
    x *= k; z *= k * (1 - 0.06 * t);
    p.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}
// 머리카락 덮개: 앞은 이마선, 옆·뒤는 길게. 삼각형을 걸러 만든다.
function hairCapGeo(R, A, B) {
  const g = new THREE.SphereGeometry(R, 72, 56);
  const p = g.attributes.position, idx = g.index.array, keep = [];
  const lim = (i) => {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const f = z / R, th = Math.acos(clamp(y / R, -1, 1));
    const b = clamp((1 - f) / 2, 0, 1);
    const limit = 1.08 + A * sstep(0.07, 0.5, b) + B * sstep(0.6, 0.95, b) + 0.04 * Math.sin(x * 40) * (1 - b);
    return th <= limit;
  };
  for (let i = 0; i < idx.length; i += 3) if (lim(idx[i]) && lim(idx[i + 1]) && lim(idx[i + 2])) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  g.setIndex(keep);
  return g;
}
// 가닥: 곡선을 따라 굵기가 줄어드는 관
function taper(points, r0, r1, flat = 1, seg = 28, rad = 10) {
  const curve = new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(...q)));
  const fr = curve.computeFrenetFrames(seg, false);
  const pos = [], uv = [], ind = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, c = curve.getPoint(t);
    const r = mix(r0, r1, Math.pow(t, 0.8)) * (t > 0.92 ? mix(1, 0.15, (t - 0.92) / 0.08) : 1);
    for (let j = 0; j <= rad; j++) {
      const a = (j / rad) * TAU;
      const n = fr.normals[i], b = fr.binormals[i];
      pos.push(c.x + (n.x * Math.cos(a) + b.x * Math.sin(a)) * r, c.y + (n.y * Math.cos(a) + b.y * Math.sin(a)) * r, c.z + (n.z * Math.cos(a) + b.z * Math.sin(a)) * r * flat);
      uv.push(j / rad, 1 - t);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) {
    const a = i * (rad + 1) + j, b = a + rad + 1;
    ind.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ind); g.computeVertexNormals();
  return g;
}
const mirror = (pts) => pts.map(([x, y, z]) => [-x, y, z]);

// ───────── 캐릭터 만들기 ─────────
function build(c) {
  const root = new THREE.Group();
  const skin = new THREE.Color(SKINS[c.skin]);
  const cl = CLOTHS[c.cloth];
  const bw = mix(0.98, 1.14, c.build); // 어깨·엉덩이 폭
  const matSkin = toon(skin);
  const clothT = clothTex([2, 2]), leatherT = leatherTex([2, 2]);
  const matMain = toon(cl.main, clothT), matSub = toon(cl.sub, clothT), matPants = toon(cl.pants, clothT);
  const matLeather = toon('#7a5236', leatherT), matLeatherD = toon('#4e3322', leatherT);
  const matGold = toon('#d8b44a');
  const hairC = HAIRS[c.hairC];
  const matHairCap = toon(hairC, hairTex(true), { side: THREE.DoubleSide });
  const matHair = toon(hairC, hairTex(false), { side: THREE.DoubleSide });
  const add = (parent, m, w) => { parent.add(fin(m, w)); return m; };

  const rig = {};
  // 몸통 (셔츠)
  const torsoPts = [[0.17, 0.84], [0.158, 0.92], [0.145, 1.02], [0.152, 1.12], [0.17, 1.22], [0.178, 1.30], [0.12, 1.36], [0.056, 1.40]]
    .map(([r, y]) => new THREE.Vector2(r * bw, y));
  const body = new THREE.Group(); root.add(body); rig.body = body;
  const torso = part(new THREE.LatheGeometry(torsoPts, 36), c.outfit === 'vest' ? matSub : matSub, 0.007);
  torso.scale.z = 0.72; add(body, torso);
  // 목
  const neck = part(new THREE.CylinderGeometry(0.052, 0.058, 0.12, 14), matSkin, 0.006); neck.position.y = 1.4; add(body, neck);

  // 윗옷
  const wear = (pts, mat, sz = 0.74, w = 0.008) => {
    const m = part(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r * bw, y)), 40), mat, w);
    m.scale.z = sz; m.material.side = THREE.DoubleSide; add(body, m); return m;
  };
  if (c.outfit === 'tunic') {
    wear([[0.205, 0.60], [0.215, 0.70], [0.20, 0.82], [0.175, 0.98], [0.175, 1.12], [0.192, 1.23], [0.19, 1.30], [0.125, 1.355], [0.078, 1.37]], matMain);
    // 목선 트임 느낌의 칼라
    const col = part(new THREE.TorusGeometry(0.078, 0.014, 8, 26), matSub, 0.004); col.rotation.x = Math.PI / 2 - 0.25; col.position.set(0, 1.372, 0.012); col.scale.y = 0.8; add(body, col);
  } else if (c.outfit === 'dress') {
    wear([[0.36, 0.32], [0.33, 0.42], [0.28, 0.6], [0.22, 0.8], [0.16, 0.98], [0.17, 1.12], [0.192, 1.23], [0.19, 1.30], [0.125, 1.355], [0.078, 1.37]], matMain, 0.82);
    const hem = part(new THREE.TorusGeometry(0.352, 0.014, 8, 40), matSub, 0.004); hem.rotation.x = Math.PI / 2; hem.position.y = 0.325; hem.scale.y = 0.82; add(body, hem);
  } else {
    wear([[0.188, 0.90], [0.186, 1.0], [0.18, 1.12], [0.198, 1.23], [0.196, 1.30], [0.14, 1.34], [0.13, 1.30]], matLeather, 0.76);
  }
  // 허리띠 · 주머니
  const belt = part(new THREE.TorusGeometry(0.178 * bw, 0.017, 8, 34), matLeatherD, 0.004); belt.rotation.x = Math.PI / 2; belt.position.y = c.outfit === 'dress' ? 1.0 : 0.97; belt.scale.y = 0.76; add(body, belt);
  const buckle = part(new THREE.BoxGeometry(0.05, 0.045, 0.012), matGold, 0.004); buckle.position.set(0, belt.position.y, 0.178 * 0.76 * bw + 0.016); add(body, buckle);
  if (c.outfit !== 'dress') {
    const pouch = part(new THREE.BoxGeometry(0.075, 0.09, 0.05), matLeather, 0.005); pouch.position.set(0.17 * bw, 0.9, 0.06); pouch.rotation.z = -0.08; add(body, pouch);
  }

  // 다리
  const legs = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(s * 0.082 * bw, 0.88, 0); root.add(leg); legs.push(leg);
    add(leg, part(new THREE.CylinderGeometry(0.083, 0.064, 0.44, 16), matPants, 0.007), 0.007).position.y = -0.22;
    const knee = new THREE.Group(); knee.position.y = -0.44; leg.add(knee);
    add(knee, part(new THREE.SphereGeometry(0.064, 14, 10), matPants, 0.006)).scale.set(1, 0.9, 1);
    add(knee, part(new THREE.CylinderGeometry(0.063, 0.052, 0.3, 14), matPants, 0.007)).position.y = -0.15;
    const boot = part(new THREE.CylinderGeometry(0.066, 0.075, 0.24, 16), matLeather, 0.007); boot.position.y = -0.38; add(knee, boot);
    const cuff = part(new THREE.TorusGeometry(0.07, 0.011, 8, 20), matLeatherD, 0.004); cuff.rotation.x = Math.PI / 2; cuff.position.y = -0.27; add(knee, cuff);
    const foot = part(new THREE.SphereGeometry(0.075, 16, 12), matLeather, 0.007); foot.scale.set(0.95, 0.62, 1.45); foot.position.set(0, -0.44 + 0.0, 0.05); foot.position.y = -0.455 + 0.005; add(knee, foot);
  }

  // 팔
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * (0.205 * bw + 0.022), 1.305, 0); sh.rotation.z = s * 0.1; body.add(sh); arms.push(sh);
    const sleeveMat = c.outfit === 'vest' ? matSub : matMain;
    add(sh, part(new THREE.SphereGeometry(0.054, 14, 10), sleeveMat, 0.006));
    add(sh, part(new THREE.CylinderGeometry(0.058, 0.05, 0.28, 14), sleeveMat, 0.006)).position.y = -0.14;
    const el = new THREE.Group(); el.position.y = -0.28; el.rotation.x = -0.12; sh.add(el);
    add(el, part(new THREE.SphereGeometry(0.05, 12, 10), sleeveMat, 0.005));
    add(el, part(new THREE.CylinderGeometry(0.046, 0.036, 0.25, 14), matSkin, 0.006)).position.y = -0.125;
    const cuff = part(new THREE.CylinderGeometry(0.06, 0.056, 0.07, 14), sleeveMat, 0.005); cuff.position.y = -0.04; add(el, cuff);
    const hand = part(new THREE.SphereGeometry(0.044, 14, 10), matSkin, 0.006); hand.position.y = -0.275; hand.scale.set(0.9, 1.1, 0.8); add(el, hand);
    const thumb = part(new THREE.SphereGeometry(0.016, 8, 6), matSkin, 0.004); thumb.position.set(-s * 0.03, -0.26, 0.022); add(el, thumb);
    sh.userData.el = el;
  }

  // 머리
  const head = new THREE.Group(); head.position.set(0, 1.57, 0); body.add(head); rig.head = head;
  const R = 0.19;
  const headGeo = deformHead(new THREE.SphereGeometry(R, 56, 44), R);
  const hm = part(headGeo, matSkin, 0.007); hm.scale.set(1, 1.04, 0.97); add(head, hm);
  // 얼굴 판(얼굴 그림)
  const fc = document.createElement('canvas'); fc.width = FACE_W; fc.height = FACE_H;
  const fg = fc.getContext('2d'); drawFace(fg, c, false);
  const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace; ft.anisotropy = 4;
  const fgeo = deformHead(new THREE.SphereGeometry(R * 1.004, 48, 30, Math.PI / 2 - 0.9, 1.8, 1.0, 1.3), R);
  const face = new THREE.Mesh(fgeo, new THREE.MeshToonMaterial({ map: ft, gradientMap: grad, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  face.scale.copy(hm.scale); head.add(face);
  // 얼굴 판 밝기: 살갗 색을 따로 칠해 그림자도 받게 한다 (아래 판)
  const faceSkin = new THREE.Mesh(deformHead(new THREE.SphereGeometry(R * 1.002, 48, 30, Math.PI / 2 - 0.9, 1.8, 1.0, 1.3), R), toon(skin, null, { transparent: true, opacity: 0, depthWrite: false }));
  rig.faceTex = { g: fg, t: ft, c };
  // 코 · 귀
  const nose = part(new THREE.SphereGeometry(0.014, 12, 10), toon(skin.clone().multiplyScalar(0.97)), 0.0016); nose.scale.set(0.9, 1.1, 1.0); nose.position.set(0, -0.043, R * 0.985); head.add(nose);
  for (const s of [-1, 1]) {
    const ear = part(new THREE.SphereGeometry(0.04, 12, 10), matSkin, 0.005); ear.scale.set(0.35, 1, 0.7); ear.position.set(s * R * 1.0, -0.008, -0.005); add(head, ear);
  }

  // 머리카락
  const hairG = new THREE.Group(); head.add(hairG); rig.hairG = hairG;
  const capR = R * 1.075;
  const style = {
    long: { side: 0.9, back: 0.35 },
    bob: { side: 0.85, back: 0.3 },
    tail: { side: 0.5, back: 0.6 },
    short: { side: 0.42, back: 0.8 },
  }[c.hair];
  const cap = part(hairCapGeo(capR, style.side, style.back), matHairCap, 0.006); cap.scale.set(1, 1.04, 0.98); cap.position.y = 0.004; add(hairG, cap);
  // 앞머리 (가르마에서 양옆으로)
  const bang = (pts, r0, r1, w = 0.005) => { const m = part(taper(pts, r0, r1, 0.7), matHair, w); add(hairG, m); return m; };
  if (c.hair !== 'short') {
    for (const s of [-1, 1]) {
      bang([[s * 0.01, 0.155, 0.11], [s * 0.05, 0.13, 0.17], [s * 0.1, 0.075, 0.172], [s * 0.15, 0.0, 0.12]], 0.05, 0.012);
      bang([[s * 0.03, 0.165, 0.07], [s * 0.09, 0.14, 0.12], [s * 0.15, 0.08, 0.125], [s * 0.17, 0.0, 0.06]], 0.05, 0.012);
    }
    bang([[0.0, 0.168, 0.09], [0.0, 0.14, 0.15], [-0.02, 0.1, 0.18]], 0.032, 0.008);
  } else {
    bang([[-0.04, 0.17, 0.08], [0.0, 0.14, 0.16], [0.07, 0.1, 0.18], [0.13, 0.05, 0.15]], 0.05, 0.01);
    bang([[-0.08, 0.17, 0.05], [-0.06, 0.13, 0.15], [0.0, 0.11, 0.18]], 0.045, 0.009);
    bang([[0.05, 0.175, 0.02], [0.1, 0.14, 0.1], [0.16, 0.08, 0.1]], 0.045, 0.01);
    for (const [x, z, h] of [[-0.05, -0.05, 0.07], [0.02, -0.08, 0.08], [0.08, -0.02, 0.06]]) {
      const sp = part(new THREE.ConeGeometry(0.04, h, 10), matHairCap, 0.004); sp.position.set(x, 0.205, z); sp.rotation.z = -x * 3; add(hairG, sp);
    }
  }
  if (c.hair === 'long') {
    const back = part(taper([[0, 0.12, -0.1], [0, -0.05, -0.19], [0, -0.3, -0.19], [0, -0.58, -0.14]], 0.19, 0.075, 0.55, 30, 14), matHair, 0.006); add(hairG, back);
    for (const s of [-1, 1]) add(hairG, part(taper([[s * 0.165, 0.02, 0.03], [s * 0.19, -0.14, 0.06], [s * 0.18, -0.34, 0.1], [s * 0.15, -0.5, 0.11]], 0.05, 0.016, 0.8), matHair, 0.005));
  } else if (c.hair === 'bob') {
    const band = part(new THREE.SphereGeometry(capR * 1.03, 56, 18, Math.PI / 2 + 0.95, TAU - 1.9, 1.5, 0.95), matHair, 0.006); band.scale.set(1.0, 1.04, 0.98); add(hairG, band);
    for (const s of [-1, 1]) add(hairG, part(taper([[s * 0.165, 0.03, 0.03], [s * 0.19, -0.07, 0.07], [s * 0.17, -0.15, 0.09]], 0.06, 0.03, 0.8), matHair, 0.005));
  } else if (c.hair === 'tail') {
    add(hairG, part(taper([[0, 0.13, -0.15], [0, 0.17, -0.27], [0, 0.07, -0.37], [0, -0.14, -0.38], [0, -0.34, -0.33]], 0.065, 0.012, 1, 30, 10), matHair, 0.005));
    const tie = part(new THREE.TorusGeometry(0.05, 0.014, 8, 16), toon('#c8453f'), 0.003); tie.position.set(0, 0.15, -0.205); tie.rotation.x = 0.9; add(hairG, tie);
    for (const s of [-1, 1]) add(hairG, part(taper([[s * 0.165, 0.02, 0.03], [s * 0.185, -0.08, 0.06], [s * 0.17, -0.17, 0.08]], 0.045, 0.014, 0.8), matHair, 0.005));
  }

  rig.legs = legs; rig.arms = arms; rig.root = root;
  return rig;
}

// ───────── 장면에 올리기 ─────────
let rig = null, blinkAt = 2, blinking = 0;
function dispose(o) {
  o.traverse((n) => { if (n.geometry && !n.userData.outline) n.geometry.dispose(); if (n.material) { const ms = Array.isArray(n.material) ? n.material : [n.material]; for (const m of ms) { if (m.map) m.map.dispose(); m.dispose(); } } });
}
function rebuild() {
  if (rig) { scene.remove(rig.root); dispose(rig.root); }
  rig = build(cfg);
  scene.add(rig.root);
}

// 카메라 조작
const cm = { yaw: 0.5, pitch: 0.12, dist: 4.4, ty: 0.9 };
// 아래 조작판이 가리는 만큼 캐릭터가 위쪽 빈 곳에 전신으로 들어오게 거리를 잡는다
function fitDist() {
  const ui = document.getElementById('ui').getBoundingClientRect().height, h = innerHeight;
  const vis = Math.max(h - ui, h * 0.4);
  return clamp((2.0 * h) / (2 * Math.tan(14 * Math.PI / 180) * vis * 0.92), 4.4, 9);
}
const ptr = new Map(); let pinch = 0;
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); cfg.rot = false; syncUI(); });
canvas.addEventListener('pointerup', (e) => { ptr.delete(e.pointerId); pinch = 0; });
canvas.addEventListener('pointercancel', (e) => { ptr.delete(e.pointerId); pinch = 0; });
canvas.addEventListener('pointermove', (e) => {
  if (!ptr.has(e.pointerId)) return;
  const [px, py] = ptr.get(e.pointerId);
  ptr.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptr.size === 1) { cm.yaw -= (e.clientX - px) * 0.008; cm.pitch = clamp(cm.pitch + (e.clientY - py) * 0.005, -0.3, 0.7); }
  else if (ptr.size === 2) {
    const [a, b] = [...ptr.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch) cm.dist = clamp(cm.dist * (pinch / d), 1.4, 9); pinch = d;
  }
});
canvas.addEventListener('wheel', (e) => { cm.dist = clamp(cm.dist * (1 + e.deltaY * 0.001), 1.4, 9); e.preventDefault(); }, { passive: false });

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  cam.aspect = w / h;
  // 아래 조작판이 가리는 만큼 캐릭터를 위로 올린다
  const ui = document.getElementById('ui').getBoundingClientRect().height;
  cam.setViewOffset(w, h, 0, ui * 0.5, w, h);
  cam.updateProjectionMatrix();
}
addEventListener('resize', resize);

// 조작판
const rowsEl = document.getElementById('rows');
const btns = [];
function row(label, items, get, set, kind) {
  const r = document.createElement('div'); r.className = 'row';
  const b = document.createElement('b'); b.textContent = label; r.appendChild(b);
  items.forEach((it, i) => {
    const el = document.createElement('button');
    if (kind === 'sw') { el.className = 'sw'; el.style.background = it; }
    else el.textContent = Array.isArray(it) ? it[1] : (it.name || it);
    const val = Array.isArray(it) ? it[0] : i;
    el.onclick = () => { set(val); rebuild(); syncUI(); };
    btns.push([el, () => get() === val]);
    r.appendChild(el);
  });
  rowsEl.appendChild(r);
}
row('머리', HAIR_STYLES, () => cfg.hair, (v) => { cfg.hair = v; });
row('머리색', HAIRS, () => cfg.hairC, (v) => { cfg.hairC = v; }, 'sw');
row('눈색', EYES, () => cfg.eye, (v) => { cfg.eye = v; }, 'sw');
row('피부', SKINS, () => cfg.skin, (v) => { cfg.skin = v; }, 'sw');
row('옷', OUTFITS, () => cfg.outfit, (v) => { cfg.outfit = v; });
row('옷색', CLOTHS, () => cfg.cloth, (v) => { cfg.cloth = v; });
row('체형', [[0, '가는'], [1, '단단한']], () => cfg.build, (v) => { cfg.build = v; });
{
  const r = document.createElement('div'); r.className = 'row';
  const b = document.createElement('b'); b.textContent = '보기'; r.appendChild(b);
  const spin = document.createElement('button'); spin.textContent = '자동 회전';
  spin.onclick = () => { cfg.rot = !cfg.rot; syncUI(); };
  btns.push([spin, () => cfg.rot]); r.appendChild(spin);
  for (const [t, y] of [['앞', 0.0], ['옆', 1.2], ['뒤', Math.PI]]) {
    const e = document.createElement('button'); e.textContent = t; e.onclick = () => { cfg.rot = false; cm.yaw = y; cm.dist = fitDist(); cm.ty = 0.9; syncUI(); }; r.appendChild(e);
  }
  const fb = document.createElement('button'); fb.textContent = '얼굴'; fb.onclick = () => { cfg.rot = false; cm.yaw = 0.25; cm.dist = 1.6; cm.ty = 1.57; syncUI(); }; r.appendChild(fb);
  rowsEl.appendChild(r);
}
function syncUI() { for (const [el, f] of btns) el.classList.toggle('on', !!f()); }

// 쿼리로 시작 상태를 정한다 (?hair=bob&skin=2&yaw=0.3&dist=2&ty=1.5 ...)
{
  const q = new URLSearchParams(location.search);
  for (const k of ['hair', 'outfit']) if (q.get(k)) cfg[k] = q.get(k);
  for (const k of ['hairC', 'eye', 'skin', 'cloth', 'build']) if (q.get(k) !== null) cfg[k] = Number(q.get(k));
  if (q.get('yaw') !== null) { cm.yaw = Number(q.get('yaw')); cfg.rot = false; }
  cm.dist = q.get('dist') ? Number(q.get('dist')) : fitDist();
  if (q.get('ty')) cm.ty = Number(q.get('ty'));
  if (q.get('pitch') !== null) cm.pitch = Number(q.get('pitch'));
  if (q.get('noui')) document.getElementById('ui').style.display = 'none';
}
rebuild(); syncUI(); resize();

// ───────── 움직임 ─────────
const clock = new THREE.Clock();
let frozen = new URLSearchParams(location.search).get('still');
function tick() {
  const t = clock.getElapsedTime(), dt = Math.min(clock.getDelta(), 0.05);
  if (cfg.rot) cm.yaw += 0.006;
  const A = frozen ? 0 : t;
  // 숨쉬기·몸 흔들림
  rig.body.position.y = Math.sin(A * 1.9) * 0.004;
  rig.body.rotation.z = Math.sin(A * 0.9) * 0.012;
  rig.head.rotation.y = Math.sin(A * 0.7) * 0.12;
  rig.head.rotation.z = Math.sin(A * 0.9 + 1) * 0.025;
  rig.hairG.rotation.x = Math.sin(A * 1.9 + 0.6) * 0.012;
  rig.arms.forEach((a, i) => {
    const s = i === 0 ? -1 : 1;
    a.rotation.x = Math.sin(A * 1.3 + i * Math.PI) * 0.05;
    a.rotation.z = s * (0.1 + Math.sin(A * 1.9) * 0.01);
    a.userData.el.rotation.x = -0.12 - Math.sin(A * 1.3 + i * Math.PI + 0.8) * 0.04;
  });
  // 눈 깜빡임
  if (!frozen && t > blinkAt && !blinking) { blinking = t + 0.13; drawFace(rig.faceTex.g, rig.faceTex.c, true); rig.faceTex.t.needsUpdate = true; }
  if (blinking && t > blinking) { blinking = 0; blinkAt = t + 2 + Math.random() * 3; drawFace(rig.faceTex.g, rig.faceTex.c, false); rig.faceTex.t.needsUpdate = true; }
  cam.position.set(Math.sin(cm.yaw) * Math.cos(cm.pitch) * cm.dist, cm.ty + Math.sin(cm.pitch) * cm.dist, Math.cos(cm.yaw) * Math.cos(cm.pitch) * cm.dist);
  cam.lookAt(0, cm.ty, 0);
  renderer.render(scene, cam);
  window.__done = true;
  requestAnimationFrame(tick);
}
tick();
