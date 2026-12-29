// 척박한 땅의 살림(v3.96): 재·눈·폭풍·심장부 구역에 마른 풀 포기와 수정을 심는다. 부딪히지 않는 장식이다.
// 마른 풀은 바람에 눕고, 가까운 칸만 그린다. 수정은 땅에 그린 영맥(terrain.js의 n1 식)을 여기서 똑같이 셈해 금을 따라 돋는다.
import * as THREE from 'three';
import { rng, merge, prep, xf } from '../models/build.js';
import { hashStr } from '../../../core/terrain.js';
import { crystalGeo, crystalMaterial } from './crystal.js';
import { G } from './materials.js';

// glsl.js의 hash12·vnoise·fbm3과 같은 식
const fr = (x) => x - Math.floor(x);
export function hash12(x, y) {
  let a = fr(x * 0.1031);
  let b = fr(y * 0.1031);
  let c = a;
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d;
  return fr((a + b) * c);
}
export function vnoise(x, y) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = (x - i) ** 2 * (3 - 2 * (x - i));
  const v = (y - j) ** 2 * (3 - 2 * (y - j));
  const p = hash12(i, j) * (1 - u) + hash12(i + 1, j) * u;
  const q = hash12(i, j + 1) * (1 - u) + hash12(i + 1, j + 1) * u;
  return p * (1 - v) + q * v;
}
export const fbm3 = (x, y) => vnoise(x, y) * 0.5 + vnoise(x * 2.03 + 7.1, y * 2.03 + 7.1) * 0.3 + vnoise(x * 4.11 + 3.7, y * 4.11 + 3.7) * 0.2;
// 영맥까지의 거리 값(0이면 금 위)과 금이 이어지는 정도
export function veinAt(x, z) {
  const n1 = fbm3(x * 0.045 + 3.1, z * 0.045 + 3.1) + (fbm3(x * 0.21 - 5.7, z * 0.21 - 5.7) - 0.5) * 0.2 + (fbm3(x * 1.3 + 9.3, z * 1.3 + 9.3) - 0.5) * 0.035;
  const b = Math.min(1, Math.max(0, (fbm3(x * 0.11 - 2.3, z * 0.11 - 2.3) - 0.38) / 0.22));
  return { d: Math.abs(n1 - 0.5), on: b * b * (3 - 2 * b) };
}

// 구역마다: grass 포기가 날 확률(가장 무성한 자리), tint 빛깔 셋, scree 잔돌이 날 확률, stone 잔돌 빛깔, size 키, clump 무리 짓는 정도(클수록 성긴 무리)
export const BARREN = {
  ash: { grass: 0.6, tint: [0x2a221c, 0x4a3826, 0x6e5838], size: 1.05, clump: 0.45, scree: 0.3, stone: 0x6a605a },
  snow: { grass: 0.4, tint: [0xa88a58, 0x8a6e46, 0xc0ab80], size: 1.25, clump: 0.5, scree: 0.05, stone: 0x767c86 },
  storm: { grass: 0.95, tint: [0x9a8a62, 0x7c6e50, 0xb4a47c], size: 1.5, clump: 0.36, scree: 0.16, stone: 0x857c84 },
  core: { grass: 0.5, tint: [0x8e98a0, 0x68727a, 0xb0bcc0], size: 1.15, clump: 0.46, scree: 0.4, stone: 0x7c8494 },
};
const CELL = 0.85; // m
const TILE = 12; // m. 이 칸 단위로 켜고 끈다
const RANGE = 46; // m
const MAX = 6500;

// 마른 풀 포기: 밑동에서 갈라져 한쪽(+x)으로 눕는 가는 잎. 꼭짓점 색은 밝기만 담는다
export function tuftGeo(seed, blades) {
  const R = rng(seed * 101 + 9);
  const pos = [];
  const col = [];
  const idx = [];
  for (let b = 0; b < blades; b++) {
    const a = R() * 6.283;
    const d = Math.sqrt(R()) * 0.13;
    const len = 0.22 + R() * R() * 0.42;
    const w = 0.004 + R() * 0.005;
    const lean = 0.25 + R() * 0.75;
    const bx = Math.cos(a) * d;
    const bz = Math.sin(a) * d;
    const dx = Math.cos(a) * 0.5 * lean + 0.35 * R();
    const dz = Math.sin(a) * 0.5 * lean;
    const face = R() * 6.283;
    const snap = R() < 0.18 ? 0.5 + R() * 0.3 : 9; // 부러져 꺾인 잎
    const sh = 0.7 + R() * 0.5;
    const o = pos.length / 3;
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const bend = t * t;
      let y = len * (t - bend * 0.28 * lean);
      if (t > snap) y -= (t - snap) * len * 1.5;
      const ww = w * (1 - t * 0.85);
      const cx = bx + dx * len * bend;
      const cz = bz + dz * len * bend;
      for (const s of [-1, 1]) {
        pos.push(cx + Math.cos(face) * ww * s, y - 0.02, cz + Math.sin(face) * ww * s);
        const v = sh * (0.45 + 0.65 * t);
        col.push(v, v, v);
      }
      if (i < 4) { const k = o + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // 법선은 위로 눕힌다: 가는 잎이 앞뒤로 번갈아 검게 뒤집히지 않는다
  const n = new Float32Array(pos.length);
  for (let i = 0; i < n.length; i += 3) n.set([0.25, 0.94, 0.2], i);
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  g.setIndex(idx);
  return g;
}
// 잔돌 무리: 주먹보다 작은 모난 돌 열둘이 흩어진 한 덩이
export function screeGeo(seed) {
  const R = rng(seed * 77 + 5);
  const parts = [];
  for (let i = 0; i < 12; i++) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    const c = R() * 9;
    const cuts = Array.from({ length: 7 }, () => {
      const y = R() * 2 - 1;
      const t = R() * 6.283;
      const h = Math.sqrt(1 - y * y);
      return [Math.cos(t) * h, y, Math.sin(t) * h, 0.3 + R() * 0.35];
    });
    const col = [];
    const sh = 0.7 + R() * 0.6;
    for (let k = 0; k < p.count; k++) {
      const [x, y, z] = [p.getX(k), p.getY(k), p.getZ(k)];
      let [px, py, pz] = [x, y, z];
      // 깨진 면: 아무 방향으로 난 평면 여섯에 눌러 모를 낸다
      for (const [nx, ny, nz, off] of cuts) {
        const o = px * nx + py * ny + pz * nz - off;
        if (o > 0) { px -= nx * o; py -= ny * o; pz -= nz * o; }
      }
      p.setXYZ(k, px, py, pz);
      const v = sh * (0.75 + 0.4 * vnoise(x * 4 + c, z * 4 + y * 3));
      col.push(v, v, v);
    }
    g.computeVertexNormals(); // 면마다 각이 서게(이 도형은 꼭짓점을 나눠 쓰지 않는다)
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    const s = 0.014 + R() * R() * R() * 0.12;
    const t = R() * 6.283;
    const r = 0.05 + R() * 0.7;
    g.scale(s * (0.9 + R() * 0.5), s * 0.75, s);
    g.rotateY(R() * 6.283);
    g.translate(Math.cos(t) * r, s * 0.25, Math.sin(t) * r);
    parts.push(g);
  }
  return merge(parts);
}
function grassMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = G.uTime;
    sh.uniforms.uWind = G.uWind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec3 wp = instanceMatrix[3].xyz;
          float k = max(position.y, 0.0);
          float gust = sin(uTime * 1.7 + wp.x * 0.35 + wp.z * 0.22) * 0.6 + sin(uTime * 4.3 + wp.x * 1.9 + position.x * 9.0) * 0.4;
          transformed.x += k * k * (0.5 + gust * 0.5) * uWind * 0.7;
          // 끝 칸에서는 땅으로 잦아든다
          transformed *= 1.0 - smoothstep(${(RANGE * 0.72).toFixed(1)}, ${(RANGE * 0.98).toFixed(1)}, distance(wp.xz, cameraPosition.xz));
        }`)
      // 양면 재질은 뒷면에서 법선을 뒤집으므로 아래에서 되돌린다
      .replace('#include <fog_vertex>', '#include <fog_vertex>');
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  m.customProgramCacheKey = () => 'drygrass';
  return m;
}

// 수정 무더기 넷: 큰 다발, 누운 다발, 잔 무리, 외톨이. 바닥 원점, 키 약 1
function clusterGeo(v) {
  const R = rng(900 + v * 37);
  const parts = [];
  const shard = (x, z, r, h, lean, dir, glow) => parts.push(xf(prep(crystalGeo(r, h, R, glow)), { x, y: -0.06, z, rx: Math.cos(dir) * lean, rz: -Math.sin(dir) * lean }));
  const [n, spread, main] = [[9, 0.34, 1], [7, 0.4, 0.75], [11, 0.42, 0.42], [3, 0.12, 0.85]][v];
  shard(0, 0, 0.11 * (0.6 + main * 0.5), main, v === 1 ? 0.5 : 0.08, R() * 6.28, 1.1);
  for (let i = 1; i < n; i++) {
    const a = (i / (n - 1)) * 6.283 + R() * 0.6;
    const d = spread * (0.3 + R() * 0.7);
    const h = main * (0.25 + R() * 0.5) * (1 - d * 0.6);
    shard(Math.cos(a) * d, Math.sin(a) * d, 0.035 + h * 0.07, h, 0.2 + d * 1.3 + (v === 1 ? 0.2 : 0), Math.PI / 2 - a, 0.7 + R() * 0.4);
  }
  return merge(parts);
}

// free(x, z, r): 심어도 되는 자리면 땅 정보, 아니면 null. rockList(이름): 바위를 더할 목록
export function createBarrens(scene, { region, hf, tier, free, zoneId, rockList }) {
  const [bx0, bz0, bx1, bz1] = region.bounds;
  const zones = (region.zones || []).filter((z) => BARREN[z.id]);
  if (!zones.length) return null;
  const k = Math.min(1, tier.flora);
  // ── 마른 풀 자리 ──
  const tiles = new Map();
  const R = rng(hashStr(region.id) + 9600);
  const c = new THREE.Color();
  for (let z = zones[0].z0 - 8; z < bz1; z += CELL) for (let x = bx0; x < bx1; x += CELL) {
    const [a, b, e, f, q] = [R(), R(), R(), R(), R()];
    const px = x + (a - 0.5) * CELL;
    const pz = z + (b - 0.5) * CELL;
    const B = BARREN[zoneId(pz)];
    if (!B) continue;
    // 무리: 큰 결로 성긴 곳과 무성한 곳을 가른다
    const lush = Math.min(1, Math.max(0, (fbm3(px * 0.09 + 31, pz * 0.09 + 31) - B.clump) / 0.16));
    const key = Math.floor(px / TILE) + ',' + Math.floor(pz / TILE);
    if (q < B.scree * (1.4 - lush) * k) {
      const g = free(px, pz, 0);
      if (g) {
        c.setHex(B.stone).multiplyScalar(0.8 + f * 0.5);
        if (!tiles.has(key)) tiles.set(key, []);
        tiles.get(key).push([px, g.h - 0.01, pz, 0.7 + a * 0.9, b * 6.283, c.r, c.g, c.b, 3 + (Math.floor(f * 97) % 2)]);
      }
    }
    if (e > B.grass * (0.12 + 0.88 * lush) * k) continue;
    const g = free(px, pz, 0.2);
    if (!g) continue;
    const s = B.size * (0.65 + f * 0.7) * (0.75 + 0.35 * lush);
    c.setHex(B.tint[Math.floor(b * 3)]).multiplyScalar(0.85 + a * 0.3);
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key).push([px, g.h, pz, s, (b - 0.5) * 1.3, c.r, c.g, c.b, Math.floor(f * 97) % 3]);
  }
  const mat = grassMaterial();
  const stone = new THREE.MeshStandardMaterial({ roughness: 0.95, vertexColors: true });
  const meshes = [0, 1, 2, 3, 4].map((v) => {
    const m = new THREE.InstancedMesh(v < 3 ? tuftGeo(v, tier.rank >= 2 ? 46 : 26) : screeGeo(v), v < 3 ? mat : stone, MAX);
    m.setColorAt(0, c);
    m.count = 0;
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.name = (v < 3 ? 'drygrass' : 'scree') + v;
    scene.add(m);
    return m;
  });
  const m4 = new THREE.Matrix4();
  const qt = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const P = new THREE.Vector3();
  const S = new THREE.Vector3();

  // ── 심장부 수정 ──
  const crystals = [[], [], [], []];
  const core = zones.find((zz) => zz.id === 'core');
  if (core) {
    const heart = (region.sites || []).find((s) => s.id === 'heart') || { x: 3220, z: 415 };
    const RC = rng(hashStr(region.id) + 9700);
    const step = 1.5;
    for (let z = core.z0 - 6; z < bz1 - 6; z += step) for (let x = bx0 + 6; x < bx1 - 6; x += step) {
      const [a, b, e, f, q] = [RC(), RC(), RC(), RC(), RC()];
      let px = x + (a - 0.5) * step;
      let pz = z + (b - 0.5) * step;
      let vn = veinAt(px, pz);
      if (vn.on < 0.3 || vn.d > 0.04) continue;
      // 금 쪽으로 당긴다
      for (let i = 0; i < 6 && vn.d > 0.004; i++) {
        const [dx, dz] = [veinAt(px + 0.1, pz).d - vn.d, veinAt(px, pz + 0.1).d - vn.d];
        const l = Math.hypot(dx, dz) || 1;
        px -= (dx / l) * 0.22;
        pz -= (dz / l) * 0.22;
        vn = veinAt(px, pz);
      }
      if (vn.d > 0.012) continue;
      const near = 1 - Math.min(1, Math.hypot(px - heart.x, pz - heart.z) / 110); // 심장에 가까울수록 크고 잦다
      if (e > 0.42 * (0.7 + near) * k) continue;
      const g = free(px, pz, 1.1);
      if (!g) continue;
      const big = f > 0.8 - near * 0.15;
      const v = big ? (q < 0.6 ? 0 : 1) : q < 0.6 ? 2 : 3;
      const s = big ? 0.9 + q * 0.8 + near * 0.5 : 0.35 + q * 0.5;
      crystals[v].push({ x: px, y: g.h, z: pz, ry: a * 6.28, s });
      // 큰 다발 옆에는 갈라져 들린 돌 하나
      if (big) {
        const [rx, rz] = [px + Math.cos(b * 6.28) * s * 0.62, pz + Math.sin(b * 6.28) * s * 0.62];
        rockList('stone_a').push({ x: rx, y: hf.height(rx, rz) - 0.08, z: rz, ry: b * 19, s: 0.16 + s * 0.08 });
      }
    }
    const cm = crystalMaterial({ deep: 0x1c6690, light: 0xb8ecfa, glow: 0.8, breath: 0.22 });
    crystals.forEach((list, v) => {
      if (!list.length) return;
      const m = new THREE.InstancedMesh(clusterGeo(v), cm, list.length);
      list.forEach((t, i) => m.setMatrixAt(i, m4.compose(P.set(t.x, t.y, t.z), qt.setFromAxisAngle(UP, t.ry), S.setScalar(t.s))));
      m.castShadow = m.receiveShadow = true;
      m.computeBoundingSphere();
      m.name = 'veincrystal' + v;
      scene.add(m);
    });
  }

  let lx = 1e9;
  let lz = 1e9;
  function update(px, pz) {
    if (Math.hypot(px - lx, pz - lz) < 5) return;
    lx = px;
    lz = pz;
    const n = [0, 0, 0, 0, 0];
    const r = Math.ceil(RANGE / TILE);
    const [ti, tj] = [Math.floor(px / TILE), Math.floor(pz / TILE)];
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      for (const t of tiles.get(ti + i + ',' + (tj + j)) || []) {
        if (n[t[8]] >= MAX || Math.hypot(t[0] - px, t[2] - pz) > RANGE + 6) continue;
        const m = meshes[t[8]];
        const o = n[t[8]]++;
        m.setMatrixAt(o, m4.compose(P.set(t[0], t[1], t[2]), qt.setFromAxisAngle(UP, t[4]), S.setScalar(t[3])));
        m.instanceColor.array.set([t[5], t[6], t[7]], o * 3);
      }
    }
    meshes.forEach((m, v) => {
      m.count = n[v];
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    });
  }
  return { update, crystals: crystals.reduce((s, l) => s + l.length, 0), tufts: [...tiles.values()].reduce((s, l) => s + l.length, 0) };
}
