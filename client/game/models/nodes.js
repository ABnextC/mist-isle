// 자원 노드 모형. 종류마다 모양 변형을 몇 개 만들고, 조각(줄기·가지·잎 등)마다 재질이 다르다.
// when: 'live'는 캘 수 있을 때만, 'empty'는 다 캤을 때만, 'both'는 늘 보인다.
// shrink: 다 캤을 때 줄어드는 비율(1이면 그대로).

import * as THREE from 'three';
import { natReady, natModel } from '../gfx/natkit.js';
import { rng, P, xf, merge, taperTube, bentPath, rockGeo, leafCard, lathe, prep } from './build.js';
import { rockModel, rockReady } from './rockkit.js';
import { realNodes } from './realnodes.js';
import { REAL } from '../gfx/real.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function birch(seed) {
  const R = rng(seed);
  const H = 7.4 + R() * 1.8;
  const pts = bentPath(V(0, -0.35, 0), V(0, 1, 0), H, 16, V((R() - 0.5) * 0.3, 0, (R() - 0.5) * 0.3), R);
  const radii = pts.map((_, i) => 0.2 * Math.pow(1 - (i / (pts.length - 1)) * 0.86, 1.15) + (i < 2 ? 0.04 : 0));
  const trunk = taperTube(pts, radii, { radial: 10, vScale: 2.2 });
  const branches = [];
  const centers = [];
  const nb = 9 + Math.floor(R() * 3);
  for (let b = 0; b < nb; b++) {
    const t = 0.36 + (b / nb) * 0.56 + (R() - 0.5) * 0.06;
    const i = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1)));
    const yaw = b * 2.4 + R() * 0.8;
    const dir = V(Math.cos(yaw), 0.55 + R() * 0.5, Math.sin(yaw));
    const L = (1.5 + R() * 1.3) * (1.15 - t * 0.55);
    const bp = bentPath(pts[i], dir, L, 5, V(0, 0.5, 0), R);
    branches.push(taperTube(bp, bp.map((_, k) => radii[i] * 0.42 * (1 - (k / (bp.length - 1)) * 0.85)), { radial: 5, vScale: 2.2 }));
    for (let k = 2; k < bp.length; k++) centers.push(bp[k]);
  }
  for (let k = 0; k < 6; k++) centers.push(pts[pts.length - 1 - k]);
  const crown = V(0, H * 0.7, 0);
  const cards = [];
  for (const c of centers) {
    for (let k = 0; k < 4; k++) {
      const o = V((R() - 0.5) * 1.1, (R() - 0.65) * 1.0, (R() - 0.5) * 1.1);
      cards.push(leafCard(c.clone().add(o), 1.15 + R() * 0.55, R() * Math.PI * 2, (R() - 0.5) * 1.1, crown));
    }
  }
  const stump = taperTube([V(0, -0.3, 0), V(0, 0.2, 0), V(0, 0.42, 0)], [0.26, 0.21, 0.2], { radial: 10, vScale: 2.2, cap: true });
  return [
    { geo: trunk, mat: 'birch', when: 'live' },
    { geo: merge(branches), mat: 'birch', when: 'live' },
    { geo: merge(cards), mat: 'birchLeaves', when: 'live', leaves: 'birchLeaves' },
    { geo: stump, mat: 'birch', when: 'empty' },
  ];
}

function stonePile(seed) {
  const R = rng(seed);
  const parts = [];
  const n = 3 + Math.floor(R() * 3);
  for (let i = 0; i < n; i++) {
    const r = i === 0 ? 0.5 + R() * 0.2 : 0.22 + R() * 0.25;
    const a = R() * Math.PI * 2;
    const d = i === 0 ? 0 : 0.45 + R() * 0.35;
    parts.push(xf(rockGeo(seed * 7 + i, r, { sy: 0.55 + R() * 0.3, sx: 0.9 + R() * 0.3, rough: 0.3 }), {
      x: Math.cos(a) * d, z: Math.sin(a) * d, y: -0.05, ry: R() * 6,
    }));
  }
  return [{ geo: merge(parts), mat: 'rock', when: 'both', shrink: 0.45 }];
}

function copperRock(seed) {
  const R = rng(seed);
  const parts = [xf(rockGeo(seed * 5 + 1, 1.0, { sy: 0.78, sx: 1.15, rough: 0.34, detail: 4 }), { y: -0.1, ry: R() * 6 })];
  for (let i = 0; i < 3; i++) {
    const a = R() * Math.PI * 2;
    parts.push(xf(rockGeo(seed * 5 + 2 + i, 0.3 + R() * 0.25, { sy: 0.7, rough: 0.3 }), { x: Math.cos(a) * 1.15, z: Math.sin(a) * 1.15, y: -0.06 }));
  }
  return [{ geo: merge(parts), mat: 'copper', when: 'both', shrink: 0.6 }];
}

function driftwood(seed) {
  const R = rng(seed);
  const logs = [];
  const n = 2 + Math.floor(R() * 2);
  for (let i = 0; i < n; i++) {
    const L = 1.8 + R() * 1.4;
    const yaw = R() * Math.PI * 2;
    const r0 = 0.13 + R() * 0.07;
    const start = V(Math.cos(yaw) * -L / 2 + (R() - 0.5) * 0.6, r0 * 0.75 + i * 0.12, Math.sin(yaw) * -L / 2 + (R() - 0.5) * 0.6);
    const pts = bentPath(start, V(Math.cos(yaw), 0.02, Math.sin(yaw)), L, 8, V((R() - 0.5) * 0.4, 0, (R() - 0.5) * 0.4), R);
    logs.push(taperTube(pts, pts.map((_, k) => r0 * (1 - (k / (pts.length - 1)) * 0.45)), { radial: 9, vScale: 1.4, cap: true }));
    // 뿌리 쪽 혹과 잔가지
    if (R() < 0.7) {
      for (let k = 0; k < 3; k++) {
        const a = R() * Math.PI * 2;
        const rp = bentPath(start, V(Math.cos(a) * 0.6 - Math.cos(yaw), Math.sin(a) * 0.5, Math.sin(a) * 0.6 - Math.sin(yaw)), 0.35 + R() * 0.3, 3, V(0, -0.4, 0), R);
        logs.push(taperTube(rp, rp.map((_, q) => r0 * 0.45 * (1 - q / (rp.length - 1) * 0.8)), { radial: 5, vScale: 1.4 }));
      }
    }
  }
  return [{ geo: merge(logs), mat: 'driftwood', when: 'both', shrink: 0.4 }];
}

function bladeStrip(x, z, h, w, lean, yaw, c0, c1, segs = 4) {
  const g = new THREE.PlaneGeometry(w, h, 1, segs);
  g.translate(0, h / 2, 0);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const a = new THREE.Color(c0);
  const b = new THREE.Color(c1);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h;
    p.setX(i, p.getX(i) * (1 - t * 0.85));
    p.setZ(i, lean * t * t * h);
    c.copy(a).lerp(b, t);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  xf(g, { ry: yaw });
  g.translate(x, 0, z);
  return prep(g);
}

function reeds(seed) {
  const R = rng(seed);
  const parts = [];
  for (let i = 0; i < 46; i++) {
    const a = R() * Math.PI * 2;
    const d = Math.sqrt(R()) * 0.75;
    parts.push(bladeStrip(Math.cos(a) * d, Math.sin(a) * d, 1.1 + R() * 0.9, 0.05 + R() * 0.03, 0.15 + R() * 0.35, R() * 6.28, 0x2d4a1a, R() < 0.3 ? 0xb8a860 : 0x7d9a45));
  }
  for (let i = 0; i < 9; i++) {
    const a = R() * Math.PI * 2;
    const d = Math.sqrt(R()) * 0.6;
    const h = 1.5 + R() * 0.5;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    parts.push(P(new THREE.CylinderGeometry(0.008, 0.012, h, 4), 0x6f7f3a, { x, y: h / 2, z }));
    parts.push(P(new THREE.CapsuleGeometry(0.03, 0.18, 2, 6), 0x5a3a20, { x, y: h - 0.12, z }));
  }
  return [{ geo: merge(parts), mat: 'reed', when: 'both', shrink: 0.3 }];
}

function berryBush(seed) {
  const R = rng(seed);
  const cards = [];
  const stems = [];
  const berries = [];
  const crown = V(0, 0.55, 0);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + R() * 0.5;
    const sp = bentPath(V(0, 0, 0), V(Math.cos(a) * 0.7, 1, Math.sin(a) * 0.7), 0.9 + R() * 0.3, 4, V(Math.cos(a) * 0.4, -0.5, Math.sin(a) * 0.4), R);
    stems.push(taperTube(sp, sp.map((_, k) => 0.025 * (1 - k / (sp.length - 1) * 0.7)), { radial: 4, vScale: 1 }));
  }
  for (let i = 0; i < 70; i++) {
    const a = R() * Math.PI * 2;
    const el = R() * 1.2;
    const r = 0.45 + R() * 0.35;
    const c = V(Math.cos(a) * Math.cos(el) * r * 1.1, 0.25 + Math.sin(el) * r * 0.8, Math.sin(a) * Math.cos(el) * r * 1.1);
    cards.push(leafCard(c, 0.55 + R() * 0.3, R() * 6.28, (R() - 0.5) * 1.4, crown));
  }
  const berry = new THREE.Color();
  for (let i = 0; i < 16; i++) {
    const a = R() * Math.PI * 2;
    const el = R() * 1.0;
    const r = 0.62 + R() * 0.18;
    const cx = Math.cos(a) * Math.cos(el) * r * 1.1;
    const cy = 0.28 + Math.sin(el) * r * 0.8;
    const cz = Math.sin(a) * Math.cos(el) * r * 1.1;
    for (let k = 0; k < 3; k++) {
      berry.setHSL(0.985 + R() * 0.02, 0.75, 0.32 + R() * 0.1);
      berries.push(P(new THREE.IcosahedronGeometry(0.032 + R() * 0.01, 1), berry.getHex(), { x: cx + (R() - 0.5) * 0.08, y: cy + (R() - 0.5) * 0.06, z: cz + (R() - 0.5) * 0.08 }));
    }
  }
  return [
    { geo: merge(cards), mat: 'bushLeaves', when: 'both', leaves: 'bushLeaves', shrink: 0.85 },
    { geo: merge(stems), mat: 'barkDark', when: 'both', shrink: 0.85 },
    { geo: merge(berries), mat: 'berry', when: 'live' },
  ];
}

function seaweed(seed) {
  const R = rng(seed);
  const rock = xf(rockGeo(seed * 3 + 2, 0.75, { sy: 0.5, sx: 1.2, rough: 0.32 }), { y: -0.12 });
  const strips = [];
  for (let i = 0; i < 14; i++) {
    const a = R() * Math.PI * 2;
    const g = bladeStrip(0, 0, 0.9 + R() * 0.6, 0.12 + R() * 0.06, -0.6, 0, 0x4a4418, R() < 0.5 ? 0x8a7a2a : 0x5e6a24, 6);
    // 바위 위에서 바깥으로 늘어진다
    xf(g, { rx: Math.PI / 2 - 0.35, ry: a });
    g.translate(Math.cos(a) * 0.25, 0.42, Math.sin(a) * 0.25);
    strips.push(g);
  }
  return [
    { geo: rock, mat: 'rockWet', when: 'both' },
    { geo: merge(strips), mat: 'seaweed', when: 'live' },
  ];
}

function mushrooms(seed) {
  const R = rng(seed);
  const parts = [];
  const n = 6 + Math.floor(R() * 4);
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2;
    const d = Math.sqrt(R()) * 0.45;
    const s = 0.7 + R() * 0.8;
    const tilt = (R() - 0.5) * 0.4;
    const capC = new THREE.Color().setHSL(0.07 + R() * 0.03, 0.45 + R() * 0.2, 0.28 + R() * 0.14);
    const stem = lathe([[0.0, 0], [0.032, 0], [0.036, 0.04], [0.028, 0.12], [0.03, 0.15], [0, 0.15]], 10, 0xd9cdb4);
    const cap = lathe([[0, 0.205], [0.05, 0.2], [0.1, 0.18], [0.135, 0.145], [0.14, 0.13], [0.11, 0.128], [0.05, 0.145], [0, 0.15]], 16, capC.getHex());
    const capG = cap;
    // 갓 아랫면(주름)은 밝게
    const col = capG.attributes.color;
    const pos = capG.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      if (pos.getY(k) < 0.15 && Math.hypot(pos.getX(k), pos.getZ(k)) < 0.13) col.setXYZ(k, 0.78, 0.7, 0.58);
    }
    parts.push(xf(merge([stem, capG]), { s, rz: tilt, rx: tilt * 0.6, x: Math.cos(a) * d, z: Math.sin(a) * d }));
  }
  return [{ geo: merge(parts), mat: 'mushroom', when: 'both', shrink: 0.35 }];
}

// 참나무(T2): 굵고 짧은 줄기, 옆으로 퍼지는 큰 가지, 짙은 잎 덩이
function oak(seed) {
  const R = rng(seed);
  const H = 4.2 + R() * 1.0;
  const pts = bentPath(V(0, -0.4, 0), V(0, 1, 0), H, 10, V((R() - 0.5) * 0.5, 0, (R() - 0.5) * 0.5), R);
  const radii = pts.map((_, i) => 0.42 * Math.pow(1 - (i / (pts.length - 1)) * 0.7, 1.1) + (i < 2 ? 0.12 : 0));
  const trunk = taperTube(pts, radii, { radial: 12, vScale: 1.5 });
  const branches = [];
  const centers = [];
  const nb = 6 + Math.floor(R() * 3);
  for (let b = 0; b < nb; b++) {
    const t = 0.5 + (b / nb) * 0.45;
    const i = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1)));
    const yaw = b * 2.3 + R() * 0.7;
    const dir = V(Math.cos(yaw), 0.35 + R() * 0.35, Math.sin(yaw));
    const L = 2.4 + R() * 1.6;
    const bp = bentPath(pts[i], dir, L, 6, V(0, 0.35, 0), R);
    branches.push(taperTube(bp, bp.map((_, k) => radii[i] * 0.55 * (1 - (k / (bp.length - 1)) * 0.8)), { radial: 6, vScale: 1.5 }));
    for (let k = 2; k < bp.length; k++) centers.push(bp[k]);
  }
  for (let k = 0; k < 4; k++) centers.push(pts[pts.length - 1 - k]);
  const crown = V(0, H + 1.2, 0);
  const cards = [];
  for (const c of centers) {
    for (let k = 0; k < 5; k++) {
      const o = V((R() - 0.5) * 1.6, (R() - 0.4) * 1.1, (R() - 0.5) * 1.6);
      cards.push(leafCard(c.clone().add(o), 1.5 + R() * 0.7, R() * Math.PI * 2, (R() - 0.5) * 0.9, crown));
    }
  }
  const stump = taperTube([V(0, -0.35, 0), V(0, 0.25, 0), V(0, 0.5, 0)], [0.6, 0.5, 0.47], { radial: 12, vScale: 1.5, cap: true });
  return [
    { geo: trunk, mat: 'barkDark', when: 'live' },
    { geo: merge(branches), mat: 'barkDark', when: 'live' },
    { geo: merge(cards), mat: 'bushLeaves', when: 'live', leaves: 'bushLeaves' },
    { geo: stump, mat: 'barkDark', when: 'empty' },
  ];
}

function ironRock(seed) {
  const R = rng(seed);
  const parts = [xf(rockGeo(seed * 7 + 3, 1.15, { sy: 0.85, sx: 1.05, rough: 0.4, detail: 4 }), { y: -0.12, ry: R() * 6 })];
  for (let i = 0; i < 4; i++) {
    const a = R() * Math.PI * 2;
    parts.push(xf(rockGeo(seed * 7 + 4 + i, 0.28 + R() * 0.3, { sy: 0.8, rough: 0.35 }), { x: Math.cos(a) * 1.25, z: Math.sin(a) * 1.25, y: -0.05 }));
  }
  return [{ geo: merge(parts), mat: 'ironOre', when: 'both', shrink: 0.6 }];
}

// 물고기 떼(v2.4): 물 위로 등지느러미가 비치고 잔물결이 번진다. float: 물 높이에 띄운다
function fishSchool(seed, mat, { n = 4, len = 0.36, eel = false } = {}) {
  const R = rng(seed);
  const rings = [];
  for (let i = 0; i < 3; i++) {
    const r = 0.45 + i * 0.38 + R() * 0.1;
    rings.push(P(new THREE.TorusGeometry(r, 0.018, 3, 28), 0xffffff, { rx: Math.PI / 2, x: (R() - 0.5) * 0.3, y: 0.03, z: (R() - 0.5) * 0.3 }));
  }
  const fish = [];
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2;
    const d = 0.25 + R() * 0.7;
    const L = len * (0.8 + R() * 0.4);
    const body = eel
      ? taperTube(bentPath(V(0, 0, 0), V(1, 0, 0), L * 2.2, 6, V(0, 0, 0.5), R), [0.035, 0.04, 0.035, 0.03, 0.02, 0.01, 0.005], { radial: 5 })
      : P(new THREE.SphereGeometry(1, 8, 6), 0xffffff, { sx: L / 2, sy: L * 0.13, sz: L * 0.16 });
    const fin = P(new THREE.ConeGeometry(L * 0.09, L * 0.22, 3), 0xffffff, { y: L * 0.12, rz: -0.5 });
    const tail = P(new THREE.ConeGeometry(L * 0.12, L * 0.2, 3), 0xffffff, { x: -L * 0.55, rz: Math.PI / 2, sz: 0.3 });
    const g = merge(eel ? [body] : [body, fin, tail]);
    xf(g, { ry: a + Math.PI / 2 + (R() - 0.5), x: Math.cos(a) * d, y: eel ? -0.01 : -0.02, z: Math.sin(a) * d });
    fish.push(g);
  }
  return [
    { geo: merge(rings), mat: 'ripple', when: 'live', float: true },
    { geo: merge(fish), mat, when: 'live', float: true },
  ];
}

// 달맞이풀(v2.4): 가는 줄기에 옅은 노란 꽃잎. 밤에 은은히 빛난다
function moonherb(seed) {
  const R = rng(seed);
  const stems = [];
  const petals = [];
  for (let i = 0; i < 9; i++) {
    const a = R() * Math.PI * 2;
    const d = R() * 0.45;
    const h = 0.55 + R() * 0.4;
    const sp = bentPath(V(Math.cos(a) * d, 0, Math.sin(a) * d), V((R() - 0.5) * 0.3, 1, (R() - 0.5) * 0.3), h, 4, V(0, 0, 0), R);
    stems.push(taperTube(sp, sp.map((_, k) => 0.012 * (1 - k / (sp.length - 1) * 0.5)), { radial: 4, vScale: 1, color: 0x4a6a2a }));
    const top = sp[sp.length - 1];
    for (let k = 0; k < 4; k++) {
      const pa = (k / 4) * Math.PI * 2 + R();
      petals.push(P(new THREE.CircleGeometry(0.1, 6), 0xffffff, { sx: 1, sy: 0.6, rx: -Math.PI / 2 + 0.6, ry: pa, x: top.x + Math.cos(pa) * 0.075, y: top.y + 0.01, z: top.z + Math.sin(pa) * 0.075 }));
    }
    petals.push(P(new THREE.SphereGeometry(0.028, 6, 4), 0xffffff, { x: top.x, y: top.y + 0.02, z: top.z }));
  }
  for (let i = 0; i < 10; i++) {
    const a = R() * Math.PI * 2;
    stems.push(bladeStrip(Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.25 + R() * 0.15, 0.04, 0.5, a, 0x3a5a22, 0x6f8f45));
  }
  return [
    { geo: merge(stems), mat: 'reed', when: 'both', shrink: 0.5 },
    { geo: merge(petals), mat: 'moonPetal', when: 'live' },
  ];
}

// 종류 → 변형 목록(변형마다 조각 목록)
// 자연 키트(v3.52): 캘 수 있는 참나무·소나무·무쇠목도 Quaternius 나무로. 그루터기는 예전 것을 쓴다.
function natTree(name, stumpOf, sc, far) {
  const p = natModel(far ? name + '_far' : name) || natModel(name);
  if (!p) return stumpOf;
  const out = Object.entries(p).map(([k, g]) => {
    const geo = g.clone().scale(sc, sc, sc);
    return { geo, mat: 'nk_' + k, when: 'live', leaves: k.startsWith('bark') ? null : 'nk_' + k };
  });
  return [...out, ...stumpOf.filter((x) => x.when === 'empty')];
}

// 캐는 돌 무더기(v3.55): 바위 스캔 하나 + 곁돌 둘. 질감 열쇠마다 한 조각
function stoneScan(seed) {
  const R = rng(seed);
  const MAIN = ['moss_a', 'rock_a', 'stone_a'];
  const pieces = [[MAIN[seed % 3], { y: -0.06, ry: R() * 6, s: 0.62 }]];
  for (let i = 0; i < 2; i++) {
    const a = R() * Math.PI * 2;
    pieces.push([i ? 'peb_a' : 'peb_b', { x: Math.cos(a) * 0.75, z: Math.sin(a) * 0.75, y: -0.04, ry: R() * 6, s: 0.22 + R() * 0.12 }]);
  }
  const byKey = {};
  for (const [name, t] of pieces) for (const [k, g] of Object.entries(rockModel(name))) (byKey[k] ||= []).push(xf(g.toNonIndexed(), t));
  return Object.entries(byKey).map(([k, list]) => ({ geo: merge(list), mat: 'rk_' + k, when: 'both', shrink: 0.45 }));
}

// 나무꾼 자리 표시(v3.56): 부스러기 조각 몇 개 + 옆에 누운 짧은 통나무(껍질·흰 단면)
export function chopMark(seed, r0 = 1) {
  const R = rng(seed);
  const chips = [];
  const n = 12 + Math.floor(R() * 5);
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2;
    const d = r0 * (0.7 + R() * 0.8);
    chips.push(prep(xf(new THREE.BoxGeometry(0.2 + R() * 0.12, 0.03, 0.08 + R() * 0.06), { x: Math.cos(a) * d, y: 0.02, z: Math.sin(a) * d, ry: R() * 6, rx: (R() - 0.5) * 0.4 })));
  }
  const a = R() * Math.PI * 2;
  const L = 0.55 + R() * 0.2;
  const rad = 0.2 + R() * 0.05;
  const t = { x: Math.cos(a) * r0 * 1.35, y: rad - 0.02, z: Math.sin(a) * r0 * 1.35, ry: a + 1.2 + R() * 0.6, rz: Math.PI / 2 };
  const side = prep(xf(new THREE.CylinderGeometry(rad, rad * 1.04, L, 9, 1, true), t));
  const caps = [-1, 1].map((sg) => prep(xf(xf(new THREE.CircleGeometry(rad * 0.98, 9), { rx: sg * -Math.PI / 2, y: sg * L / 2 }), t)));
  return [
    { geo: merge(chips), mat: 'sawdust', when: 'live' },
    { geo: side, mat: 'barkDark', when: 'live' },
    { geo: merge(caps), mat: 'sawdust', when: 'live' },
  ];
}

export function buildNodeModels({ far = false } = {}) {
  const base = buildNodeModels1(far);
  return REAL && natReady() ? realNodes(base, far) : base;
}

function buildNodeModels1(far) {
  if (natReady()) {
    const base = buildNodeModels0();
    if (rockReady()) base.node_stone = [stoneScan(11), stoneScan(12), stoneScan(13)];
    base.node_oak = [natTree('CommonTree_1', base.node_oak[0], 0.95, far), natTree('CommonTree_2', base.node_oak[1], 0.95, far), natTree('CommonTree_4', base.node_oak[2], 0.9, far)];
    base.node_pine = [natTree('Pine_1', base.node_pine[0], 1.25, far), natTree('Pine_2', base.node_pine[1], 1.25, far), natTree('Pine_3', base.node_pine[2], 1.2, far)];
    // 무쇠목(v3.56): 굽은 검은 줄기 나무로. 능선·심장 배경 숲엔 굽은 나무가 없어 한눈에 보인다
    base.node_ironwood = [natTree('TwistedTree_1', base.node_ironwood[0], 0.5, far), natTree('TwistedTree_5', base.node_ironwood[1], 0.56, far)];
    // 캘 수 있는 나무 표시(v3.56): 밑동에 흰 나무 부스러기와 베어 둔 통나무 토막. 배경 나무엔 없다
    for (const [type, seed] of [['node_oak', 801], ['node_pine', 811], ['node_ironwood', 821], ['node_birch', 831]]) {
      if (base[type]) base[type] = base[type].map((m, i) => [...m, ...chopMark(seed + i * 3, type === 'node_pine' ? 1.1 : 1)]);
    }
    return base;
  }
  return buildNodeModels0();
}

function buildNodeModels0() {
  return {
    node_birch: [birch(101), birch(202), birch(303)],
    node_stone: [stonePile(11), stonePile(12), stonePile(13)],
    node_copper: [copperRock(21), copperRock(22)],
    node_driftwood: [driftwood(31), driftwood(32), driftwood(33)],
    node_reed: [reeds(41), reeds(42)],
    node_berry: [berryBush(51), berryBush(52)],
    node_seaweed: [seaweed(61), seaweed(62)],
    node_mushroom: [mushrooms(71), mushrooms(72)],
    node_oak: [oak(81), oak(82), oak(83)],
    node_iron: [ironRock(91), ironRock(92)],
    node_fish: [fishSchool(111, 'fishSilver'), fishSchool(112, 'fishSilver', { n: 5, len: 0.3 })],
    node_fish_eel: [fishSchool(121, 'fishEel', { n: 3, len: 0.4, eel: true })],
    node_fish_trout: [fishSchool(131, 'fishTrout', { n: 3, len: 0.48 })],
    node_fish_glow: [fishSchool(141, 'spirit', { n: 5, len: 0.32 })],
    node_moonherb: [moonherb(151), moonherb(152)],
    node_salt: [stonePile(161), stonePile(162)],
    node_pearl: [fishSchool(171, 'spirit', { n: 4, len: 0.28 })],
    // 콘텐츠 깊이(v3.9): 기존 모양을 다른 씨앗으로 재사용(색은 채집 조각에서 구분)
    node_pine: [oak(181), oak(182), oak(183)],
    node_ironwood: [oak(191), oak(192)],
    node_flax: [reeds(201), reeds(202)],
    node_mistsilk: [reeds(211), reeds(212)],
    node_frostflower: [moonherb(221), moonherb(222)],
  };
}

// 채집할 때 튀는 조각 색
export const NODE_CHIP = {
  node_driftwood: 0xa59a88, node_birch: 0xe8e2d2, node_stone: 0x8c8780, node_copper: 0xc07a45,
  node_reed: 0x9aa860, node_berry: 0xb02838, node_seaweed: 0x4a5a22, node_mushroom: 0x9a7048,
  node_oak: 0x6a4a2c, node_iron: 0x6a4a3a,
  node_fish: 0xdfeff5, node_fish_eel: 0xdfeff5, node_fish_trout: 0xdfeff5, node_fish_glow: 0x9fe6ff, node_moonherb: 0xf3e9b4,
  node_salt: 0xf0f0ec, node_pearl: 0xeadcf2,
  node_pine: 0x4a5a2c, node_ironwood: 0x3a3a44, node_flax: 0xc8b878, node_mistsilk: 0xb8c8dc, node_frostflower: 0xcfe6ff,
};
