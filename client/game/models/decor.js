// 맵 꾸미기 소품(v3.5): 마을 안 우물·수레·짚단·통 무더기·벤치·이정표, 들판의 돌무더기·선돌·버섯 무리,
// 물가의 부표·그물 말뚝·쪽배·갈대 무리. 모두 충돌 없는 장식이다(화면에서만 그린다).
// 각 함수는 { 재질이름: [조각...] }을 돌려준다. 원점은 바닥 가운데, 앞은 +z. 같은 재질 조각은 bake()가 합친다.

import * as THREE from 'three';
import { rng, P, xf, merge, taperTube, rockGeo, lathe } from './build.js';
import { addProp, propsReady } from './props.js';
import { addVk } from './vkit.js';
import { REAL } from '../gfx/real.js';
import { blade, realMushrooms, realReeds } from './realnodes.js';
import { realRocks, addRock, rockReady } from './rockkit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const box = (w, h, d, t = {}, c = 0xffffff) => P(new THREE.BoxGeometry(w, h, d), c, t);
const cyl = (rt, rb, h, seg, t = {}, c = 0xffffff) => P(new THREE.CylinderGeometry(rt, rb, h, seg), c, t);

function kit() {
  const parts = {};
  const add = (mat, g) => {
    (parts[mat] ||= []).push(g);
    return g;
  };
  return { parts, add };
}

export function bakeParts(model) {
  const out = {};
  for (const [mat, list] of Object.entries(model.parts)) out[mat] = merge(list);
  return out;
}

// 돌 우물: 돌 둘레, 두 기둥과 가로대, 작은 지붕, 두레박
export function well() {
  const { parts, add } = kit();
  if (addProp(add, 'well')) return { parts }; // Blender 우물(v3.50)
  add('stone', lathe([[0.62, 0], [0.74, 0.04], [0.76, 0.5], [0.62, 0.52], [0.56, 0.5], [0.56, 0.04]], 14));
  add('painted', P(new THREE.CircleGeometry(0.56, 12), 0x10181a, { rx: -Math.PI / 2, y: 0.3 }));
  for (const s of [-1, 1]) add('barkDark', taperTube([V(s * 0.66, 0.4, 0), V(s * 0.66, 1.75, 0)], [0.06, 0.05], { radial: 6, vScale: 1, cap: true }));
  add('barkDark', taperTube([V(-0.78, 1.55, 0), V(0.78, 1.55, 0)], [0.05, 0.05], { radial: 6, vScale: 1, cap: true }));
  for (const s of [-1, 1]) add('shingleWood', box(0.95, 0.06, 1.1, { x: s * 0.42, y: 1.96 - Math.abs(s) * 0.0, rz: -s * 0.42 }));
  add('rope', cyl(0.012, 0.012, 0.7, 4, { y: 1.2 }));
  add('planksDark', cyl(0.12, 0.1, 0.16, 8, { y: 0.8 }));
  return { parts };
}

// 손수레: 바퀴 하나, 짐칸, 두 손잡이, 자루 둘
export function cart() {
  const { parts, add } = kit();
  if (addProp(add, 'cart')) return { parts }; // Blender 손수레(v3.50)
  add('planks', box(1.1, 0.08, 0.7, { y: 0.55 }));
  for (const s of [-1, 1]) add('planksDark', box(1.1, 0.26, 0.05, { y: 0.7, z: s * 0.33 }));
  add('planksDark', box(0.05, 0.26, 0.7, { x: -0.55, y: 0.7 }));
  add('planksDark', box(0.05, 0.26, 0.7, { x: 0.55, y: 0.7 }));
  add('barkDark', P(new THREE.TorusGeometry(0.34, 0.045, 5, 14), 0xffffff, { y: 0.34, x: 0.35, ry: Math.PI / 2 }));
  add('iron', cyl(0.04, 0.04, 0.8, 5, { y: 0.34, x: 0.35, rx: Math.PI / 2 }));
  for (const s of [-1, 1]) add('barkDark', taperTube([V(-0.4, 0.5, s * 0.3), V(-1.35, 0.32, s * 0.28)], [0.04, 0.035], { radial: 5, vScale: 1, cap: true }));
  add('barkDark', box(0.05, 0.3, 0.05, { x: -1.3, y: 0.17, z: 0.28 }));
  add('barkDark', box(0.05, 0.3, 0.05, { x: -1.3, y: 0.17, z: -0.28 }));
  add('sack', lathe([[0, 0], [0.2, 0.02], [0.24, 0.2], [0.2, 0.4], [0.08, 0.5], [0, 0.51]], 9).translate(-0.15, 0.58, 0.1));
  add('sack', lathe([[0, 0], [0.18, 0.02], [0.22, 0.18], [0.18, 0.36], [0.06, 0.44], [0, 0.45]], 9).translate(0.25, 0.58, -0.12));
  return { parts };
}

// 짚 한 단: 둘레가 울퉁불퉁하고, 길이 방향 짚 가닥 줄무늬가 있고, 양 끝은 감긴 짚 고리 무늬다
function strawGeo(R, r = 0.4, len = 0.8) {
  const g = new THREE.CylinderGeometry(r, r, len, 20, 8, false);
  const pos = g.attributes.position;
  const n = pos.count;
  const col = new Float32Array(n * 3);
  const hash = (i) => ((Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1 + 1) % 1;
  const salt = R() * 50;
  for (let i = 0; i < n; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const rr = Math.hypot(x, z);
    const ang = Math.atan2(z, x);
    const cap = Math.abs(Math.abs(y) - len / 2) < 1e-4 && rr < r - 1e-4;
    // 옆면은 가닥 따라 조금 부풀고, 양 끝은 안쪽으로 오목하다
    if (!cap && rr > 1e-4) {
      const k = 1 + 0.045 * Math.sin(ang * 9 + salt) + 0.03 * Math.sin(y * 17 + ang * 3);
      x *= k;
      z *= k;
    }
    const strand = hash(Math.floor((ang + Math.PI) * 10) + salt);
    let b = 0.82 + 0.3 * strand + 0.1 * Math.sin(y * 23 + strand * 9);
    if (cap || (rr > r - 0.03 && Math.abs(Math.abs(y) - len / 2) < 1e-4)) {
      const ring = 0.5 + 0.5 * Math.sin(rr * 55);
      b = (0.62 + 0.3 * ring) * (0.9 + 0.2 * hash(i));
    }
    const warm = 0.92 + 0.12 * strand;
    if (REAL) {
      // 짚 결은 사진 질감이 맡고, 꼭짓점 색은 그늘만
      col.fill(Math.min(1, b), i * 3, i * 3 + 3);
      pos.setXYZ(i, x, y, z);
      continue;
    }
    col[i * 3] = Math.min(1, 0.52 * b * warm);
    col[i * 3 + 1] = Math.min(1, 0.37 * b);
    col[i * 3 + 2] = Math.min(1, 0.11 * b);
    pos.setXYZ(i, x, y, z);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// 짚단: 누운 원통 둘과 그 위에 하나
export function haybale() {
  const { parts, add } = kit();
  const R = rng(77);
  for (const [x, y, z] of [[-0.42, 0.33, 0], [0.42, 0.33, 0], [0, 0.95, 0]]) {
    add(REAL ? 'straw' : 'painted', P(strawGeo(R), 0xffffff, { x, y, z, rz: Math.PI / 2, ry: 0.15 * (x + 1) }));
    // 끈 두 줄(살짝 굵게, 짚 속으로 파묻힌 듯)
    for (const dx of [-0.2, 0.2]) add('rope', cyl(0.412, 0.412, 0.035, 20, { x: x + dx, y, z, rz: Math.PI / 2 }));
  }
  return { parts };
}

// 통과 상자 무더기(마을 길목)
export function barrels(seed = 1) {
  const { parts, add } = kit();
  const R = rng(seed + 1300);
  if (propsReady()) {
    // Blender 통·상자·자루(v3.50): 변형마다 놓임을 바꾼다
    const lay = [
      [['barrel', -0.35, 0, 0], ['barrel', 0.3, 0.1, 0], ['barrel', 0, -0.5, 0], ['crate', 0.85, -0.3, 0.55]],
      [['barrel', -0.3, 0.05, 0], ['crate', 0.45, -0.1, 0.65], ['crate', 0.4, -0.05, 0.45, 0.65], ['sack', -0.4, -0.6, 0]],
      [['barrel', 0, 0, 0], ['barrel', 0.55, 0.25, 0], ['sack', -0.5, 0.2, 0], ['sack', -0.25, -0.45, 0]],
    ][(seed - 1) % 3];
    for (const [k, x, z, s, y = 0] of lay) addProp(add, k, { x, y, z, ry: R() * 6.28, ...(k === 'crate' ? { s } : {}) });
    return { parts };
  }
  const barrel = (x, z, h = 0.84) => {
    add('planks', xf(lathe([[0, 0], [0.26, 0], [0.3, 0.2], [0.32, 0.42], [0.3, 0.64], [0.26, h], [0, h]], 12), { x, z }));
    for (const y of [0.12, h - 0.12]) add('iron', P(new THREE.TorusGeometry(0.295, 0.015, 4, 14), 0xffffff, { rx: Math.PI / 2, y, x, z }));
  };
  barrel(-0.35, 0);
  barrel(0.3, 0.1);
  barrel(0, -0.5);
  add('planks', box(0.55, 0.5, 0.55, { x: 0.85, y: 0.25, z: -0.3, ry: R() * 0.5 }));
  add('planksDark', box(0.04, 0.52, 0.57, { x: 0.85 - 0.2, y: 0.25, z: -0.3 }));
  return { parts };
}

// 벤치: 판 두 장과 다리 둘
export function bench() {
  const { parts, add } = kit();
  if (addProp(add, 'bench')) return { parts }; // Blender 벤치(v3.50)
  add('planks', box(1.5, 0.06, 0.38, { y: 0.45 }));
  add('planks', box(1.5, 0.28, 0.05, { y: 0.78, z: -0.18, rx: -0.12 }));
  for (const s of [-1, 1]) add('planksDark', box(0.07, 0.45, 0.34, { x: s * 0.62, y: 0.225 }));
  return { parts };
}

// 이정표: 기둥에 화살 팻말 둘
export function signpost(seed = 1) {
  const { parts, add } = kit();
  if (addProp(add, 'signpost')) return { parts }; // Blender 이정표(v3.80)
  const R = rng(seed + 1700);
  add('barkDark', taperTube([V(0, -0.2, 0), V(0, 2.1, 0)], [0.07, 0.06], { radial: 6, vScale: 1.2, cap: true }));
  for (const [y, dir] of [[1.85, 1], [1.45, -1]]) {
    const a = (R() - 0.5) * 0.5;
    add('planks', box(0.9, 0.2, 0.04, { x: dir * 0.4, y, ry: a }));
    add('planks', P(new THREE.ConeGeometry(0.14, 0.2, 3), 0xffffff, { x: dir * 0.9, y, ry: a, rz: -dir * Math.PI / 2, rx: Math.PI / 2 }));
  }
  return { parts };
}

// 돌무더기(탑): 큰 돌에서 작은 돌로 쌓는다
export function cairn(seed = 1) {
  const { parts, add } = kit();
  const R = rng(seed + 2100);
  if (realRocks()) {
    // 실사: 납작한 스캔 돌을 크기 순으로 쌓는다
    let yy = -0.05;
    let s = 0.55 + R() * 0.12;
    for (let i = 0; i < 6; i++) {
      addRock(add, ['stone_a', 'rock_b', 'rock_a'][(i + seed) % 3], { x: (R() - 0.5) * 0.1, y: yy, z: (R() - 0.5) * 0.1, ry: R() * 6, s, sy: s * 0.62 });
      yy += s * 0.42;
      s *= 0.78;
    }
    return { parts };
  }
  let y = 0;
  let r = 0.5 + R() * 0.15;
  for (let i = 0; i < 5; i++) {
    add(i % 2 ? 'rock' : 'rockBare', xf(rockGeo(seed * 10 + i, r, { sy: 0.55, detail: 1 }), { x: (R() - 0.5) * 0.12, y: y + r * 0.32, z: (R() - 0.5) * 0.12, ry: R() * 6 }));
    y += r * 0.55;
    r *= 0.78;
  }
  return { parts };
}

function addRealStone(add, seed, h, R) {
  if (!realRocks()) return false;
  return addRock(add, seed % 2 ? 'boulder_a' : 'moss_a', { y: -0.25, ry: R() * 6, rz: (R() - 0.5) * 0.14, sx: 0.42, sz: 0.34, sy: h * 0.8 });
}

// 선돌: 기울어진 긴 돌 하나
export function standingStone(seed = 1) {
  const { parts, add } = kit();
  const R = rng(seed + 2500);
  const h = 1.8 + R() * 1.4;
  if (addRealStone(add, seed, h, R)) return { parts };
  add('rock', xf(rockGeo(seed * 7 + 1, 0.55, { sx: 0.7, sy: h / 0.55 / 2, sz: 0.5, detail: 2 }), { y: h * 0.45, rz: (R() - 0.5) * 0.14, rx: (R() - 0.5) * 0.1 }));
  return { parts };
}

// 버섯 무리: 갓 색이 다른 버섯 여럿
export function mushrooms(seed = 1) {
  const { parts, add } = kit();
  const R = rng(seed + 2900);
  if (REAL) {
    add('mushroom', realMushrooms(seed + 80, { n: 6, spread: 0.4, scale: 0.8 }));
    return { parts };
  }
  const caps = [0xc4452e, 0xe0b25a, 0xd9d2c0, 0x8a5a3a];
  const n = 5 + Math.floor(R() * 4);
  for (let i = 0; i < n; i++) {
    const a = R() * 6.28;
    const d = 0.1 + R() * 0.55;
    const s = 0.5 + R() * 0.8;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    add('mushroom', P(new THREE.CylinderGeometry(0.03 * s, 0.04 * s, 0.14 * s, 6), 0xe8dfc8, { x, z, y: 0.07 * s }));
    add('mushroom', P(new THREE.SphereGeometry(0.1 * s, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), caps[Math.floor(R() * caps.length)], { x, z, y: 0.13 * s, sy: 0.75 }));
  }
  return { parts };
}

// 부표: 줄 달린 둥근 띠와 말뚝. 물가에 놓는다
export function buoy(seed = 1) {
  const { parts, add } = kit();
  const R = rng(seed + 3300);
  add('painted', P(new THREE.SphereGeometry(0.22, 10, 8), R() < 0.5 ? 0xb8402e : 0xd8a53a, { y: 0.1, sy: 1.15 }));
  add('painted', P(new THREE.TorusGeometry(0.2, 0.04, 5, 12), 0xe8e2d0, { y: 0.14, rx: Math.PI / 2 }));
  add('iron', cyl(0.015, 0.015, 0.35, 4, { y: 0.45 }));
  return { parts };
}

// 그물 말뚝: 말뚝 둘에 걸친 그물과 매단 부표
export function netPoles(seed = 1) {
  const { parts, add } = kit();
  const R = rng(seed + 3700);
  for (const s of [-1, 1]) add('barkDark', taperTube([V(s * 1.5, -0.3, 0), V(s * 1.5, 1.7, 0)], [0.07, 0.06], { radial: 6, vScale: 1.3, cap: true }));
  for (let y = 0.5; y <= 1.55; y += 0.22) add('thread', box(3.0, 0.015, 0.015, { y, rz: (R() - 0.5) * 0.04 }));
  for (let x = -1.3; x <= 1.3; x += 0.3) add('thread', box(0.012, 1.2, 0.012, { x, y: 0.95 }));
  for (const x of [-1, 0, 1]) add('painted', P(new THREE.SphereGeometry(0.07, 6, 5), 0xd8a53a, { x: x * 0.9, y: 1.58 }));
  return { parts };
}

// 쪽배: 물가에 끌어 올린 작은 배. 안쪽이 비어 있고 노가 놓여 있다
export function rowboat(seed = 1) {
  const { parts, add } = kit();
  if (addProp(add, 'rowboat')) return { parts }; // Blender 쪽배(v3.80): 겹붙인 널·갈빗대·앉을판·노
  const R = rng(seed + 4100);
  add('planks', P(new THREE.CapsuleGeometry(0.46, 1.5, 3, 10), 0xd8b27a, { rz: Math.PI / 2, y: 0.24, sx: 0.6, sz: 0.85 }));
  add('planksDark', P(new THREE.CapsuleGeometry(0.34, 1.4, 3, 10), 0x7a5a3a, { rz: Math.PI / 2, y: 0.4, sx: 0.3, sz: 0.78 }));
  for (const x of [-0.45, 0.4]) add('planks', box(0.1, 0.04, 0.8, { x, y: 0.4, rx: 0 }));
  add('barkDark', taperTube([V(-0.3, 0.45, 0.2), V(0.7, 0.62, -0.5)], [0.025, 0.02], { radial: 5, vScale: 1, cap: true }));
  void R;
  return { parts };
}

// 갈대 무리: 물가에 모여 자란 키 큰 풀(세 겹 카드)
export function reedClump(seed = 1) {
  const { parts, add } = kit();
  const R = rng(seed + 4500);
  if (REAL) {
    add('reed', realReeds(seed + 40, { n: 46, dry: 0.4 })[0].geo);
    return { parts };
  }
  const n = 9 + Math.floor(R() * 7);
  for (let i = 0; i < n; i++) {
    const a = R() * 6.28;
    const d = R() * 0.55;
    const h = 1.0 + R() * 0.9;
    const g = new THREE.PlaneGeometry(0.07, h, 1, 3);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) p.setX(k, p.getX(k) + Math.pow((p.getY(k) + h / 2) / h, 2) * 0.18);
    xf(g, { y: h / 2, x: Math.cos(a) * d, z: Math.sin(a) * d, ry: R() * 3.14, rz: (R() - 0.5) * 0.22 });
    const c = new THREE.Color().setHSL(0.2 + R() * 0.05, 0.4, 0.3 + R() * 0.12);
    const gg = g.toNonIndexed();
    const arr = new Float32Array(gg.attributes.position.count * 3);
    for (let k = 0; k < arr.length; k += 3) {
      arr[k] = c.r;
      arr[k + 1] = c.g;
      arr[k + 2] = c.b;
    }
    gg.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (!gg.attributes.uv) gg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(gg.attributes.position.count * 2), 2));
    add('reed', gg);
    if (i % 4 === 0) add('barkDark', P(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 5), 0x5a3a22, { x: Math.cos(a) * d, z: Math.sin(a) * d, y: h * 0.95 }));
  }
  return { parts };
}

// 풀잎 다발의 공통 틀(v3.17): 같은 방식으로 갈대·모래풀·고사리를 만든다. 잎은 꼭대기로 갈수록 휘고 정점 색으로 칠한다
function bladeBundle(add, R, { n, hMin, hMax, spread, bend, width, hue, sat, lig, lean }) {
  if (REAL) {
    // 실사: 폭을 실제 풀잎만큼 줄이고 수를 늘린다. 골이 접히고 끝이 비틀린 잎
    const c0 = new THREE.Color().setHSL(hue, sat * 0.9, lig * 0.45);
    const c1 = new THREE.Color().setHSL(hue - 0.02, sat * 0.8, lig * 0.95);
    for (let i = 0; i < n * 4; i++) {
      const a = R() * 6.28;
      const d = R() * spread;
      add('reed', blade(R, { x: Math.cos(a) * d, z: Math.sin(a) * d, h: hMin + R() * (hMax - hMin), w: Math.min(0.05, width * 0.28), bend: bend * 1.6 + R() * lean * 0.5, yaw: R() * 6.28, c0, c1, segs: 5 }));
    }
    return;
  }
  for (let i = 0; i < n; i++) {
    const a = R() * 6.28;
    const d = R() * spread;
    const h = hMin + R() * (hMax - hMin);
    const g = new THREE.PlaneGeometry(width, h, 1, 3);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) p.setX(k, p.getX(k) + Math.pow((p.getY(k) + h / 2) / h, 2) * bend);
    xf(g, { y: h / 2, x: Math.cos(a) * d, z: Math.sin(a) * d, ry: R() * 3.14, rz: (R() - 0.5) * lean });
    const c = new THREE.Color().setHSL(hue + R() * 0.05, sat, lig + R() * 0.12);
    const gg = g.toNonIndexed();
    const arr = new Float32Array(gg.attributes.position.count * 3);
    for (let k = 0; k < arr.length; k += 3) { arr[k] = c.r; arr[k + 1] = c.g; arr[k + 2] = c.b; }
    gg.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (!gg.attributes.uv) gg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(gg.attributes.position.count * 2), 2));
    add('reed', gg);
  }
}

// 모래풀(v3.17): 해안 모래언덕에 나는 낮고 빛바랜 풀 다발
export function duneGrass(seed = 1) {
  const { parts, add } = kit();
  bladeBundle(add, rng(seed + 5100), { n: 14 + (seed % 3) * 3, hMin: 0.35, hMax: 0.85, spread: 0.4, bend: 0.22, width: 0.05, hue: 0.13, sat: 0.38, lig: 0.46, lean: 0.35 });
  return { parts };
}

// 고사리(v3.17): 냇가·숲 그늘의 넓게 퍼진 잎 다발
export function fernClump(seed = 1) {
  const { parts, add } = kit();
  bladeBundle(add, rng(seed + 5300), { n: 9 + (seed % 3) * 2, hMin: 0.5, hMax: 0.95, spread: 0.18, bend: 0.5, width: 0.26, hue: 0.27, sat: 0.5, lig: 0.26, lean: 0.9 });
  return { parts };
}

// 몽돌(v3.17): 물가에 깔린 젖은 작은 돌 여럿
export function pebbles(seed = 1) {
  const { parts, add } = kit();
  const R = rng(seed + 5500);
  const n = 4 + Math.floor(R() * 4);
  for (let i = 0; i < n; i++) {
    const r = 0.1 + R() * 0.2;
    // 바위 스캔(v3.55): 작은 돌 둘을 번갈아
    if (addRock(add, ['peb_c', 'peb_a', 'peb_b'][i % 3], { x: (R() - 0.5) * 1.1, z: (R() - 0.5) * 1.1, y: -r * 0.15, ry: R() * 6, s: r })) continue;
    add(i % 3 ? 'rockWet' : 'rock', xf(rockGeo(seed * 17 + i, r, { sy: 0.55, detail: 1 }), { x: (R() - 0.5) * 1.1, z: (R() - 0.5) * 1.1, y: r * 0.2, ry: R() * 6 }));
  }
  return { parts };
}

// 큰 바위(v3.17): 산비탈에 흩어진 거대한 돌덩이 하나와 곁돌
export function boulder(seed = 1) {
  const { parts, add } = kit();
  const R = rng(seed + 5700);
  if (rockReady()) {
    // 바위 스캔(v3.55): 큰 바위 하나(변형마다 다른 스캔) + 곁돌 둘
    addRock(add, ['boulder_a', 'boulder_b', 'moss_b'][(seed - 1) % 3], { y: -0.15, ry: R() * 6, s: 1.3 });
    for (let i = 0; i < 2; i++) addRock(add, i ? 'peb_a' : 'peb_b', { x: (R() - 0.5) * 3.2, z: (R() - 0.5) * 3.2, y: -0.08, ry: R() * 6, s: 0.45 + R() * 0.25 });
    return { parts };
  }
  add('rock', xf(rockGeo(seed * 31 + 1, 1, { sx: 1.25, sy: 0.85, sz: 1, detail: 2, rough: 0.34 }), { y: 0.45, ry: R() * 6 }));
  for (let i = 0; i < 2; i++) add('rockBare', xf(rockGeo(seed * 31 + 5 + i, 0.5 + R() * 0.25, { sy: 0.7, detail: 1 }), { x: (R() - 0.5) * 2.6, z: (R() - 0.5) * 2.6, y: 0.18, ry: R() * 6 }));
  return { parts };
}

// 무너진 돌담: 굵은 돌 층 몇 개와 흩어진 돌
export function ruinWall(seed = 1, len = 4) {
  const { parts, add } = kit();
  const R = rng(seed + 4900);
  const rows = 3;
  for (let r = 0; r < rows; r++) {
    const n = Math.max(2, Math.round(len / 0.7) - r);
    for (let i = 0; i < n; i++) {
      const w = 0.55 + R() * 0.3;
      const x = (i - (n - 1) / 2) * 0.72 + (R() - 0.5) * 0.08;
      if (r === 2 && R() < 0.5) continue;
      add(R() < 0.3 ? 'stone' : 'rockBare', box(w, 0.36, 0.5, { x, y: 0.18 + r * 0.37, rz: (R() - 0.5) * 0.06, ry: (R() - 0.5) * 0.08 }));
    }
  }
  for (let i = 0; i < 4; i++) add('rockBare', box(0.3 + R() * 0.2, 0.2, 0.3, { x: (R() - 0.5) * len * 1.3, y: 0.1, z: 0.5 + R() * 0.8, ry: R() * 3 }));
  return { parts };
}

// ── 마당(v3.54) ─────────────────────────────────────
// 꽃밭: 막돌 테두리 + 흙 + 잎 다발 + 꽃송이. 길이 1.6m, 깊이 0.6m. 앞(+z)이 길 쪽
const FLOWER = [0xc9433a, 0xe3b53c, 0xe8e2d4, 0x8b5fa8, 0xd8708a, 0xe08a3c];
export function flowerBed(seed = 1) {
  const { parts, add } = kit();
  const R = rng(seed + 6100);
  // 막돌 테두리(앞·양옆)
  for (let i = 0; i < 6; i++) add('stone', box(0.27, 0.12 + R() * 0.05, 0.12, { x: -0.72 + i * 0.29, y: 0.06, z: 0.31, ry: (R() - 0.5) * 0.2 }));
  for (const sx of [-1, 1]) add('stone', box(0.12, 0.13, 0.62, { x: sx * 0.86, y: 0.06, z: 0 }));
  add('painted', box(1.62, 0.1, 0.56, { y: 0.03, z: 0 }, 0x3a2a1c));
  for (let i = 0; i < 5; i++) {
    const x = -0.65 + i * 0.32 + (R() - 0.5) * 0.08;
    const z = (R() - 0.5) * 0.2;
    const g = { n: 7, hMin: 0.22, hMax: 0.42, spread: 0.1, bend: 0.12, width: 0.07, hue: 0.25, sat: 0.45, lig: 0.24, lean: 0.8 };
    const sub = { parts: {}, add: (m, gg) => add(m, xf(gg, { x, z })) };
    bladeBundle(sub.add, R, g);
    const c = FLOWER[(seed + i * 2 + Math.floor(R() * 2)) % FLOWER.length];
    for (let k = 0; k < 4; k++) add('painted', P(new THREE.SphereGeometry(0.05 + R() * 0.02, 6, 4), c, { x: x + (R() - 0.5) * 0.18, y: 0.32 + R() * 0.12, z: z + (R() - 0.5) * 0.16, sy: 0.7 }));
  }
  return { parts };
}

// 텃밭: 흙 두둑 넷 + 배추·잎채소 + 세 면 울타리. 3.2m × 2.4m, 열린 쪽(+z)이 집 쪽
export function vegPatch(seed = 1) {
  const { parts, add } = kit();
  const R = rng(seed + 6300);
  const W = 3.2;
  const D = 2.4;
  add('painted', box(W, 0.06, D, { y: 0.0 }, 0x4a3524));
  for (let r = 0; r < 4; r++) {
    const z = -D / 2 + 0.35 + r * ((D - 0.7) / 3);
    add('painted', box(W - 0.4, 0.14, 0.34, { y: 0.06, z }, 0x3d2b1d));
    const kind = (seed + r) % 3;
    for (let i = 0; i < 7; i++) {
      const x = -W / 2 + 0.45 + i * ((W - 0.9) / 6) + (R() - 0.5) * 0.06;
      if (kind === 0) {
        // 배추: 납작한 공 둘
        add('painted', P(new THREE.SphereGeometry(0.13, 7, 5), 0x8a9e5c, { x, y: 0.19, z, sy: 0.75 }));
        const sub = (m, gg) => add(m, xf(gg, { x, y: 0.12, z }));
        bladeBundle(sub, R, { n: 6, hMin: 0.12, hMax: 0.2, spread: 0.06, bend: 0.12, width: 0.14, hue: 0.24, sat: 0.4, lig: 0.26, lean: 1.4 });
      } else {
        const sub = (m, gg) => add(m, xf(gg, { x, y: 0.12, z }));
        bladeBundle(sub, R, kind === 1
          ? { n: 6, hMin: 0.25, hMax: 0.4, spread: 0.06, bend: 0.1, width: 0.05, hue: 0.24, sat: 0.5, lig: 0.28, lean: 0.6 }
          : { n: 5, hMin: 0.14, hMax: 0.24, spread: 0.08, bend: 0.06, width: 0.1, hue: 0.22, sat: 0.45, lig: 0.32, lean: 1.0 });
      }
    }
  }
  // 울타리: 뒤 한 면(둘 이음) + 양옆
  const F = 'Prop_WoodenFence_Single';
  const fence = (t) => addVk(add, F, t) || add('planks', box(2.0 * (t.sx || 1), 0.08, 0.05, { ...t, y: 0.55 }));
  fence({ x: -W / 4 - 0.05, z: -D / 2 - 0.15, sx: (W / 2 + 0.1) / 2.06 });
  fence({ x: W / 4 + 0.05, z: -D / 2 - 0.15, sx: (W / 2 + 0.1) / 2.06 });
  for (const sx of [-1, 1]) fence({ x: sx * (W / 2 + 0.15), z: -0.1, ry: Math.PI / 2, sx: (D - 0.2) / 2.06 });
  return { parts };
}

// 해안 바위(v3.55): 물가에 반쯤 잠긴 큰 바위 무리(스캔). 없으면 예전 큰 바위
export function coastRock(seed = 1) {
  const { parts, add } = kit();
  const R = rng(seed + 6500);
  if (!rockReady()) return boulder(seed);
  addRock(add, 'coast_a', { y: -0.35, ry: R() * 6, s: 1.0 });
  for (let i = 0; i < 2 + (seed % 2); i++) addRock(add, ['peb_a', 'peb_c', 'peb_b'][i % 3], { x: (R() - 0.5) * 4.5, z: (R() - 0.5) * 4.5, y: -0.12, ry: R() * 6, s: 0.35 + R() * 0.35 });
  return { parts };
}

// 바위 벼랑(v3.55): 가파른 비탈에 드러난 바위 면(스캔). 앞(+z)이 비탈 아래
export function cliffFace(seed = 1) {
  const { parts, add } = kit();
  const R = rng(seed + 6700);
  if (!rockReady()) return boulder(seed);
  addRock(add, seed % 2 ? 'face_a' : 'face_b', { y: -0.6, ry: (R() - 0.5) * 0.4, s: 1.0 });
  return { parts };
}

// 장작더미(v3.66): 집 옆벽에 기대 쌓은 장작 + 기둥 둘과 널 지붕. 1.6m × 0.6m, 벽 쪽이 -z
export function woodpile(seed = 1) {
  const { parts, add } = kit();
  const R = rng(seed + 6700);
  const L = 1.5;
  const rows = 4 + (seed % 2);
  for (let r = 0; r < rows; r++) {
    const n = 7 - Math.floor(r * 0.6);
    for (let i = 0; i < n; i++) {
      const rad = 0.075 + R() * 0.03;
      const x = (R() - 0.5) * 0.08;
      const y = 0.09 + r * 0.17;
      const z = -0.22 + (i / (n - 1 || 1)) * 0.5 - 0.05 + (R() - 0.5) * 0.03;
      const len = L - R() * 0.12;
      add('barkDark', cyl(rad, rad, len, 7, { x, y, z, rz: Math.PI / 2, rx: R() * 3 }));
      for (const s of [-1, 1]) add('planks', cyl(rad * 0.86, rad * 0.86, 0.01, 7, { x: x + s * (len / 2 + 0.004), y, z, rz: Math.PI / 2 }));
    }
  }
  const H = 0.17 * rows + 0.35;
  for (const s of [-1, 1]) add('planksDark', box(0.08, H, 0.08, { x: s * 0.86, y: H / 2, z: 0.2 }));
  add('planksDark', box(1.9, 0.05, 0.8, { y: H + 0.02, z: 0.02, rx: 0.22 }));
  add('planks', box(1.9, 0.06, 0.09, { y: H - 0.06, z: 0.42 }));
  return { parts };
}

// 화분 무리(v3.66): 문 옆 흙 화분 둘·셋, 잎과 꽃
export function flowerPots(seed = 1) {
  const { parts, add } = kit();
  const R = rng(seed + 6900);
  const n = 2 + (seed % 2);
  for (let i = 0; i < n; i++) {
    const sc = 0.75 + R() * 0.5;
    const x = (i - (n - 1) / 2) * 0.42 + (R() - 0.5) * 0.08;
    const z = (R() - 0.5) * 0.2;
    const h = 0.32 * sc;
    add('clay', xf(lathe([[0, 0], [0.12 * sc, 0], [0.16 * sc, h * 0.85], [0.19 * sc, h * 0.88], [0.19 * sc, h], [0.15 * sc, h], [0, h]], 12), { x, z }));
    add('painted', cyl(0.145 * sc, 0.145 * sc, 0.02, 10, { x, y: h - 0.03, z }, 0x3a2a1c));
    const sub = (m, gg) => add(m, xf(gg, { x, y: h - 0.03, z }));
    bladeBundle(sub, R, { n: 8, hMin: 0.18 * sc, hMax: 0.36 * sc, spread: 0.07, bend: 0.14, width: 0.08, hue: 0.26, sat: 0.45, lig: 0.26, lean: 0.9 });
    const col = FLOWER[(seed + i * 3) % FLOWER.length];
    for (let k = 0; k < 4; k++) add('painted', P(new THREE.SphereGeometry(0.045, 6, 4), col, { x: x + (R() - 0.5) * 0.18, y: h + 0.2 * sc + R() * 0.1, z: z + (R() - 0.5) * 0.16, sy: 0.7 }));
  }
  return { parts };
}
