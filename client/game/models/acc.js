// 개척자 소품(v3.28): 앞치마·가죽 가방·망토를 코드로 빚어 뼈에 단다.
// 설계는 남자 몸 기준 세계 좌표(m)로 쓰고, 몸 키(height)에 맞춰 줄인 뒤 달 뼈의 위치를 빼서 뼈 좌표로 바꾼다.
// 뼈 축이 세계축과 같아서(actor.js) 이 계산이 그대로 맞는다.

import * as THREE from 'three';
import { taperTube } from './build.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const MALE_H = 1.735;

export const ACC_KINDS = ['apron', 'satchel', 'cape'];
export const WRAP_COLORS = [0xa23c32, 0x2f5f86, 0x4f6a3c, 0x7a4a7a, 0xb8862e];
const APRON = [0xb4a384, 0x7a5a3c, 0x5e6c4e, 0x8a8a84];
const LEATHER = [0x5a3a22, 0x7a5a36, 0x4a3a2e, 0x6a4a2c];
const CAPE = [0x3a4a3a, 0x5a2e2a, 0x2e3a4e, 0x4a4036, 0x4e3e58];

function cloth(color, rough = 0.92) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, side: THREE.DoubleSide });
}

// 세로로 늘어진 천(폭 위·아래, 높이). 가운데가 앞으로 살짝 불룩하고 아래로 갈수록 퍼진다.
function drape({ w0, w1, y0, y1, z0, z1, belly = 0.02, wave = 0.006, cx = 0, nx = 6, ny = 9 }) {
  const pos = [];
  const uv = [];
  const idx = [];
  for (let j = 0; j <= ny; j++) {
    const t = j / ny;
    const y = y0 + (y1 - y0) * t;
    const hw = (w0 + (w1 - w0) * t) / 2;
    const zc = z0 + (z1 - z0) * t;
    for (let i = 0; i <= nx; i++) {
      const s = (i / nx) * 2 - 1;
      const bulge = belly * (1 - s * s) * (1 - t * 0.5);
      const fold = Math.sin(s * 6.0 + t * 2.0) * wave * (0.3 + t);
      pos.push(cx + s * hw, y, zc + bulge * Math.sign(z0 || 1) + fold);
      uv.push(i / nx, t);
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const b = a + nx + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function mesh(geo, mat) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// 달 뼈 기준으로 옮긴다: 세계 좌표 지오메트리 → 키에 맞춰 줄이고 → 뼈 위치를 뺀다.
function toBone(geo, s, bonePos) {
  geo.scale(s, s, s);
  geo.translate(-bonePos[0], -bonePos[1], -bonePos[2]);
  return geo;
}

/**
 * kind: 'apron' | 'satchel' | 'cape'
 * 돌려주는 값: { bone: 뼈 이름, obj: Object3D }
 */
export function buildAcc(kind, { seed = 1, female = false, height = MALE_H, bonePos }) {
  const s = height / MALE_H;
  const g = new THREE.Group();
  const f = female ? 1 : 0;
  if (kind === 'apron') {
    // 허리 아래 앞치마: 가슴받이 + 치마폭 + 허리끈. 엉덩이 뼈에 단다(걸을 때 다리와 함께 흔들리지 않게 짧게).
    const col = APRON[seed % APRON.length];
    const m = cloth(col);
    const top = female ? 1.22 : 1.27;
    const zf = female ? 0.178 : 0.168;
    g.add(mesh(toBone(drape({ w0: 0.2, w1: 0.34, y0: top, y1: 0.74, z0: zf, z1: zf + 0.012, belly: 0.016 }), s, bonePos), m));
    // 앞주머니와 목끈
    const pocketM = cloth(new THREE.Color(col).multiplyScalar(0.72));
    const pocket = new THREE.BoxGeometry(0.15, 0.085, 0.006);
    pocket.translate(0, 0.9, zf + 0.026);
    g.add(mesh(toBone(pocket, s, bonePos), pocketM));
    const band = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.8, metalness: 0 });
    for (const sx of [-1, 1]) {
      const ns = taperTube([V(sx * 0.1, top - 0.01, zf + 0.008), V(sx * 0.085, top + 0.09, zf - 0.03), V(sx * 0.05, top + 0.17, 0.085), V(0, top + 0.19, 0.0)], [0.007, 0.007, 0.007, 0.007], { radial: 5 });
      g.add(mesh(toBone(ns, s, bonePos), band));
    }
    const waist = taperTube([V(-0.17, 0.995, 0.11), V(-0.14, 0.995, 0.165), V(0, 0.995, 0.178), V(0.14, 0.995, 0.165), V(0.17, 0.995, 0.11)], [0.011, 0.011, 0.011, 0.011, 0.011], { radial: 6 });
    g.add(mesh(toBone(waist, s, bonePos), band));
    // 끈 매듭 꼬리(뒤허리)
    const tail = taperTube([V(0.17, 0.995, 0.11), V(0.2, 0.99, -0.02), V(0.1, 0.99, -0.11), V(0.07, 0.9, -0.12)], [0.009, 0.009, 0.009, 0.008], { radial: 5 });
    g.add(mesh(toBone(tail, s, bonePos), band));
    return { bone: 'hips', obj: g };
  }
  if (kind === 'satchel') {
    // 비스듬한 어깨끈 + 뒤허리 가죽 가방. 허리(spine) 뼈에 단다.
    const col = LEATHER[seed % LEATHER.length];
    const lm = new THREE.MeshStandardMaterial({ color: col, roughness: 0.78, metalness: 0 });
    const zf = female ? 0.168 : 0.158;
    const zb = -0.105;
    const strap = taperTube([
      V(-0.135, 1.43, 0.02), V(-0.12, 1.4, zf - 0.04), V(-0.04, 1.27, zf + 0.008), V(0.07, 1.12, zf + 0.004), V(0.19, 0.98, zf - 0.04),
      V(0.235, 0.95, 0.02), V(0.2, 0.96, zb), V(0.09, 1.12, zb - 0.012), V(-0.04, 1.3, zb - 0.01), V(-0.135, 1.43, zb + 0.04), V(-0.135, 1.43, 0.02),
    ], new Array(11).fill(0.013), { radial: 6 });
    g.add(mesh(toBone(strap, s, bonePos), lm));
    const bag = new THREE.BoxGeometry(0.25, 0.2, 0.085, 3, 3, 2);
    bag.translate(0.115, 0.88, zb - 0.06);
    const flap = new THREE.BoxGeometry(0.255, 0.085, 0.092);
    flap.translate(0.115, 0.945, zb - 0.06);
    g.add(mesh(toBone(bag, s, bonePos), lm));
    const lm2 = new THREE.MeshStandardMaterial({ color: new THREE.Color(col).multiplyScalar(0.75), roughness: 0.7, metalness: 0 });
    g.add(mesh(toBone(flap, s, bonePos), lm2));
    const buckle = new THREE.BoxGeometry(0.03, 0.026, 0.01);
    buckle.translate(0.115, 0.915, zb - 0.108);
    g.add(mesh(toBone(buckle, s, bonePos), new THREE.MeshStandardMaterial({ color: 0xb09a58, roughness: 0.4, metalness: 0.6 })));
    return { bone: 'spine', obj: g };
  }
  if (kind === 'cape') {
    // 어깨에서 늘어진 망토 + 목 앞 끈과 걸쇠. 가슴 뼈에 단다.
    const col = CAPE[seed % CAPE.length];
    const m = cloth(col, 0.95);
    const zt = female ? -0.098 : -0.112;
    g.add(mesh(toBone(drape({ w0: 0.3, w1: 0.5, y0: 1.47, y1: 0.78, z0: zt, z1: zt - 0.075, belly: 0.012, wave: 0.012, nx: 8, ny: 10 }), s, bonePos), m));
    // 어깨 덮개(앞쪽으로 살짝 넘어오는 어깨선)
    for (const sx of [-1, 1]) {
      const sh = taperTube([V(sx * 0.07, 1.485, -0.02), V(sx * 0.15, 1.465, -0.01), V(sx * 0.225, 1.4, -0.005), V(sx * 0.255, 1.33, -0.04)], [0.03, 0.032, 0.03, 0.026], { radial: 8 });
      g.add(mesh(toBone(sh, s, bonePos), m));
    }
    const cord = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.8, metalness: 0 });
    const tie = taperTube([V(-0.15, 1.45, 0.0), V(-0.1, 1.435, 0.085), V(0, 1.425, 0.115 + f * 0.01), V(0.1, 1.435, 0.085), V(0.15, 1.45, 0.0)], [0.008, 0.008, 0.008, 0.008, 0.008], { radial: 5 });
    g.add(mesh(toBone(tie, s, bonePos), cord));
    const br = new THREE.SphereGeometry(0.017, 10, 8);
    br.translate(0, 1.425, 0.122 + f * 0.01);
    g.add(mesh(toBone(br, s, bonePos), new THREE.MeshStandardMaterial({ color: 0xb09a58, roughness: 0.35, metalness: 0.7 })));
    return { bone: 'chest', obj: g };
  }
  return null;
}
