// 장식 식물과 돌: 섬 가장자리 숲(들어갈 수 없는 곳), 들판의 덤불·들꽃·잔돌.
// v0.4.2: 비탈의 바위 무더기, 숲 속 이끼 바위·쓰러진 나무·그루터기·고사리를 더했다.
// 채집할 수 없는 장식이라 충돌이 없다. 화질 단계에 따라 개수를 줄인다.

import * as THREE from 'three';
import { siteXZ } from '../../../core/world.js';
import { smoothstep, hashStr } from '../../../core/terrain.js';
import { mergeVertices, toCreasedNormals } from 'three-addons';
import { rng, xf, merge, prep, taperTube, bentPath, rockGeo, leafCard, n3 } from '../models/build.js';
import { rockModel } from '../models/rockkit.js';
import { AREA } from './terrain.js';
import { natReady, natModel, natMaterials, realReady } from './natkit.js';
import { REAL, REAL_LOD } from './real.js';
import { createBarrens } from './barrens.js';
import { realMushrooms } from '../models/realnodes.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 전나무(v0.4.2): 줄기 + 층층이 돌려나는 가지 카드. 아래 가지는 길고 처지며 위로 갈수록 짧아진다.
// 가까이는 가지가 촘촘한 수관, 멀리는 같은 모양을 큰 카드 몇 장으로 줄인 수관을 쓴다(삼각형 1/5).
function pineCrown(R, H, base, { gap, per, grow, wide }) {
  const cards = [];
  let y = base;
  while (y < H - 0.4) {
    const t = (y - base) / (H - base);
    const len = ((1 - t) * H * 0.24 + 0.45) * grow;
    const nb = per + Math.floor(R() * 3);
    const rot0 = R() * 6.28;
    for (let b = 0; b < nb; b++) {
      const a = rot0 + (b / nb) * Math.PI * 2 + (R() - 0.5) * 0.5;
      const L = len * (0.8 + R() * 0.35);
      const g = new THREE.PlaneGeometry(L, L * wide);
      g.rotateX(-Math.PI / 2);
      g.translate(L / 2 + 0.05, 0, 0);
      xf(g, { rz: -(0.22 + R() * 0.25 + (1 - t) * 0.18), rx: (R() - 0.5) * 0.5 });
      xf(g, { ry: a, y: y + (R() - 0.5) * 0.15 });
      const p = g.attributes.position;
      const n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        const d = V(p.getX(i), 0, p.getZ(i)).normalize();
        n.setXYZ(i, d.x * 0.62, 0.78, d.z * 0.62);
      }
      cards.push(g);
    }
    y += gap * (0.5 + R() * 0.3 + t * 0.15);
  }
  const top = new THREE.PlaneGeometry(1.4, 0.5);
  xf(top, { rz: Math.PI / 2, y: H - 0.1 });
  const top2 = top.clone();
  xf(top2, { ry: Math.PI / 2 });
  cards.push(top, top2);
  return merge(cards.map((g) => { const c = g.toNonIndexed(); c.setAttribute('color', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count * 3).fill(1), 3)); return c; }));
}

function pine(seed) {
  const R = rng(seed);
  const H = 12 + R() * 6;
  const pts = bentPath(V(0, -0.5, 0), V(0, 1, 0), H, 7, V((R() - 0.5) * 0.08, 0, (R() - 0.5) * 0.08), R);
  const trunk = taperTube(pts, pts.map((_, i) => 0.3 * (1 - (i / (pts.length - 1)) * 0.9)), { radial: 6, vScale: 2 });
  const base = H * (0.2 + R() * 0.1);
  const crown = pineCrown(R, H, base, { gap: 1, per: 5, grow: 1, wide: 0.5 });
  const far = pineCrown(rng(seed * 7 + 3), H, base, { gap: 2.1, per: 4, grow: 1.18, wide: 0.75 });
  return { trunk, crown, far };
}

function bush(seed, size) {
  const R = rng(seed);
  const crown = V(0, size * 0.45, 0);
  const cards = [];
  for (let i = 0; i < 26; i++) {
    const a = R() * Math.PI * 2;
    const el = R() * 1.2;
    const r = size * (0.5 + R() * 0.4);
    cards.push(leafCard(V(Math.cos(a) * Math.cos(el) * r, size * 0.2 + Math.sin(el) * r * 0.8, Math.sin(a) * Math.cos(el) * r), size * (0.6 + R() * 0.3), R() * 6.28, (R() - 0.5) * 1.4, crown));
  }
  return merge(cards);
}

function flowerTuft() {
  const a = new THREE.PlaneGeometry(0.42, 0.42);
  a.translate(0, 0.2, 0);
  const b = a.clone();
  b.rotateY(Math.PI / 2);
  const out = [a, b].map((g) => {
    const c = g.toNonIndexed();
    c.setAttribute('color', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count * 3).fill(1), 3));
    const n = c.attributes.normal;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0.3);
    return c;
  });
  return merge(out);
}

// 모난 바위(절벽 조각): 울퉁불퉁한 공을 무작위 평면 여러 장으로 깎고, 가로 결(지층)을 살짝 계단지게 한다
function crag(seed) {
  const R = rng(seed);
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position;
  const planes = [];
  for (let i = 0; i < 9; i++) planes.push([V(R() - 0.5, (R() - 0.5) * 0.8, R() - 0.5).normalize(), 0.55 + R() * 0.3]);
  planes.push([V((R() - 0.5) * 0.3, 1, (R() - 0.5) * 0.3).normalize(), 0.45 + R() * 0.25]);
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(0.9 + (n3(v.x * 2.1 + seed, v.y * 2.1, v.z * 2.1) - 0.5) * 0.35);
    for (const [n, d] of planes) {
      const t = v.dot(n);
      if (t > d) v.addScaledVector(n, -(t - d));
    }
    const ys = Math.round(v.y / 0.22) * 0.22;
    v.y += (ys - v.y) * 0.35;
    if (v.y < -0.55) v.y = -0.55 + (v.y + 0.55) * 0.2;
    p.setXYZ(i, v.x, v.y + 0.55, v.z);
  }
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  const m = mergeVertices(g, 1e-4);
  m.computeVertexNormals();
  return prep(toCreasedNormals(m, 0.6));
}

// 쓰러진 나무: 휘어진 통나무 + 부러진 가지 두셋. 땅에 반쯤 묻히게 놓는다
function log(seed) {
  const R = rng(seed);
  const L = 3.5 + R() * 3;
  const r0 = 0.22 + R() * 0.12;
  const pts = bentPath(V(-L / 2, r0 * 0.75, 0), V(1, 0, 0), L, 8, V(0, (R() - 0.5) * 0.04, (R() - 0.5) * 0.15), R);
  const parts = [taperTube(pts, pts.map((_, i) => r0 * (1 - (i / (pts.length - 1)) * 0.35)), { radial: 9, vScale: 2, cap: true })];
  const nb = 2 + Math.floor(R() * 2);
  for (let b = 0; b < nb; b++) {
    const base = pts[Math.floor((0.25 + R() * 0.6) * (pts.length - 1))];
    const dir = V((R() - 0.5) * 0.6, 0.5 + R() * 0.6, (R() > 0.5 ? 1 : -1) * (0.5 + R() * 0.5)).normalize();
    parts.push(taperTube([base.clone(), base.clone().addScaledVector(dir, 0.5 + R() * 0.9)], [r0 * 0.3, r0 * 0.14], { radial: 6, vScale: 2, cap: true }));
  }
  return merge(parts);
}

// 그루터기: 짧은 줄기와 뿌리 넷
function stump(seed) {
  const R = rng(seed);
  const r = 0.28 + R() * 0.14;
  const h = 0.35 + R() * 0.45;
  const parts = [taperTube([V(0, -0.15, 0), V(0, h * 0.5, 0), V(0, h, 0)], [r * 1.25, r * 1.02, r], { radial: 10, vScale: 1.2, cap: true })];
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + R() * 0.6;
    parts.push(taperTube([V(Math.cos(a) * r * 0.6, 0.14, Math.sin(a) * r * 0.6), V(Math.cos(a) * r * 2, -0.08, Math.sin(a) * r * 2)], [r * 0.35, r * 0.1], { radial: 6, vScale: 1 }));
  }
  return merge(parts);
}

// 고사리: 휘어진 잎 카드 6~8장을 둥글게. 잎자루에서 솟았다가 끝으로 늘어진다
function fern(seed) {
  const R = rng(seed);
  const n = 6 + Math.floor(R() * 3);
  const fronds = [];
  for (let f = 0; f < n; f++) {
    const yaw = (f / n) * Math.PI * 2 + R() * 0.5;
    const L = 0.7 + R() * 0.45;
    const W = 0.36 * L;
    const seg = 6;
    const up0 = 0.95 + R() * 0.3;
    const pos = [];
    const uv = [];
    const nor = [];
    const idx = [];
    let x = 0;
    let y = 0;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const ang = up0 - t * (up0 + 0.35);
      if (i > 0) {
        x += Math.cos(ang) * L / seg;
        y += Math.sin(ang) * L / seg;
      }
      const wk = t < 0.12 ? t / 0.12 : 1;
      for (const sd of [-1, 1]) {
        const w = W * 0.5 * sd * wk;
        pos.push(x, y + Math.abs(w) * 0.18, w);
        uv.push(sd < 0 ? 0 : 1, t);
        nor.push(0.25, 1, 0);
      }
      if (i < seg) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    fronds.push(xf(prep(g), { ry: yaw }));
  }
  const out = merge(fronds);
  const nn = out.attributes.normal;
  for (let i = 0; i < nn.count; i++) {
    const v = V(nn.getX(i), nn.getY(i), nn.getZ(i)).normalize();
    nn.setXYZ(i, v.x, v.y, v.z);
  }
  return out;
}

// 실사 바위(2026-12-27): 가까이는 스캔 판, 멀리는 삼각형 1/10 판(_far). 돌아온 함수를 update에서 부른다
const ROCK_NEAR = 34;
function rockSet(scene, name, list, mats, shadow) {
  const near = rockModel(name);
  if (!near || !list.length) return null;
  const mk = (parts, sh) => Object.entries(parts).map(([k, g]) => instanced(scene, g, mats['rk_' + k], list, { shadow: sh }));
  const A = mk(near, shadow);
  const lo = rockModel(name + '_far');
  if (!lo) return () => {};
  const B = mk(lo, false);
  const m4 = A[0].instanceMatrix.array.slice();
  return (px, pz) => {
    const n = [0, 0];
    list.forEach((t, i) => {
      const v = Math.hypot(t.x - px, t.z - pz) < ROCK_NEAR ? 0 : 1;
      for (const m of v ? B : A) m.instanceMatrix.array.set(m4.subarray(i * 16, i * 16 + 16), n[v] * 16);
      n[v]++;
    });
    [A, B].forEach((L, v) => L.forEach((m) => {
      m.count = n[v];
      m.instanceMatrix.needsUpdate = true;
    }));
  };
}

function instanced(scene, geo, mat, list, { shadow = false, depthMap = null } = {}) {
  if (!list.length) return null;
  const m = new THREE.InstancedMesh(geo, mat, list.length);
  const d = new THREE.Object3D();
  list.forEach((t, i) => {
    d.position.set(t.x, t.y, t.z);
    d.rotation.set(t.rx || 0, t.ry || 0, t.rz || 0);
    if (t.sx) d.scale.set(t.sx, t.sy, t.sz);
    else d.scale.setScalar(t.s || 1);
    d.updateMatrix();
    m.setMatrixAt(i, d.matrix);
  });
  m.castShadow = shadow;
  m.receiveShadow = true;
  if (depthMap) m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: depthMap, alphaTest: 0.45 });
  m.computeBoundingSphere();
  scene.add(m);
  return m;
}

export function createFlora(scene, { hf, paths, ground, region, tier, mats, ctex, game, renderer = null }) {
  const groundAt = (_hf, _paths, x, z) => ground.groundAt(x, z);
  const canopy = ground.canopy;
  const R = rng(region.id.length * 9973 + 17);
  const k = tier.flora;
  const [bx0, bz0, bx1, bz1] = region.bounds;
  const edge = region.terrain.edge ?? 12;
  // 마을과 약탈단 자리(v0.5) 안에는 덤불·바위를 두지 않는다
  const towns = [...region.settlements, ...(region.sites || []).filter((st) => st.members || st.structures).map((st) => {
    const [x, z] = siteXZ(game.terrain, st);
    return { x, z, radius: st.r };
  })];
  const nodes = Object.values(game.state.nodes);
  const nearNode = (x, z, r) => nodes.some((n) => Math.abs(n.x - x) < r && Math.abs(n.z - z) < r && Math.hypot(n.x - x, n.z - z) < r);

  // 가장자리 숲
  const pines = [pine(1), pine(2), pine(3)];
  const pineLists = [[], [], []];
  const bushGeo = [bush(5, 1.0), bush(6, 1.4)];
  const bushLists = [[], []];
  const step = 7.5 / Math.sqrt(k);
  for (let z = AREA.z0; z < AREA.z0 + AREA.size; z += step) {
    for (let x = AREA.x0; x < AREA.x0 + AREA.size; x += step) {
      const px = x + (R() - 0.5) * step * 0.9;
      const pz = z + (R() - 0.5) * step * 0.9;
      const inBand = px < bx0 + edge - 1 || px > bx1 - edge + 1 || pz > bz1 - edge + 1;
      if (!inBand) continue;
      const h = hf.height(px, pz);
      if (h < 2.2 || hf.slope(px, pz) > 0.7) continue;
      const v = Math.floor(R() * 3);
      pineLists[v].push({ x: px, y: h - 0.2, z: pz, ry: R() * 6.28, s: 0.75 + R() * 0.5 });
      if (R() < 0.5) bushLists[Math.floor(R() * 2)].push({ x: px + (R() - 0.5) * 4, y: h - 0.1, z: pz + (R() - 0.5) * 4, ry: R() * 6.28, s: 0.8 + R() * 0.6 });
    }
  }

  // 참나무 숲(v0.3): 구역 안쪽에 배경 나무와 덤불을 촘촘히 세운다(캘 수 있는 참나무는 노드로 따로 있다)
  const zone = (region.zones || [])[0];
  // 안개 늪(v0.6): 나무가 드물고, 물가엔 쓰러진 나무와 그루터기가 많다
  const swamp = (region.zones || []).find((zz) => zz.id === 'swamp');
  const inSwamp = (z) => swamp && z > swamp.z0 - 4;
  const zoneAt = (z) => (region.zones || []).reduce((best, zz) => (z > zz.z0 - 4 ? zz : best), null);
  if (zone) {
    const fstep = 7 / Math.sqrt(k); // v3.66: 9m → 7m 칸(나무 약 1.9배)
    const groups = Object.values(game.state.mobGroups || {});
    for (let z = zone.z0 + 4; z < bz1 - edge; z += fstep) {
      for (let x = bx0 + edge; x < bx1 - edge; x += fstep) {
        const px = x + (R() - 0.5) * fstep * 0.9;
        const pz = z + (R() - 0.5) * fstep * 0.9;
        if (R() > 0.34 + Math.min(0.25, (pz - zone.z0) / 300)) continue;
        if (inSwamp(pz) && hf.height(px, pz) < 0.35) continue;
        // 구역마다 나무 밀도(v0.9): 늪은 드물고, 잿빛 능선·설원은 거의 맨땅
        const zz = zoneAt(pz);
        if (zz?.trees != null && R() > zz.trees) continue;
        if (nearNode(px, pz, 4.5) || groups.some((g) => Math.hypot(g.x - px, g.z - pz) < g.radius + 3)) continue;
        if (towns.some((town) => Math.hypot(px - town.x, pz - town.z) < town.radius + 6)) continue;
        const g = groundAt(hf, paths, px, pz);
        if (g.path > 0.15 || g.river > 0.05 || hf.slope(px, pz) > 0.6) continue;
        if (g.h > 34 && R() < smoothstep(34, 56, g.h)) continue; // 나무 한계선(v3.17): 높은 산 위로 갈수록 드물어진다
        const v = Math.floor(R() * 3);
        pineLists[v].push({ x: px, y: g.h - 0.2, z: pz, ry: R() * 6.28, s: 0.6 + R() * 0.45, zone: true });
        if (R() < 0.85) bushLists[Math.floor(R() * 2)].push({ x: px + (R() - 0.5) * 5, y: g.h - 0.1, z: pz + (R() - 0.5) * 5, ry: R() * 6.28, s: 0.7 + R() * 0.6 });
        // 숲 아래층(v3.66): 덤불 하나 더(늪·잿빛 땅처럼 나무가 드문 구역은 빼고)
        if (zz?.trees == null && R() < 0.45) bushLists[Math.floor(R() * 2)].push({ x: px + (R() - 0.5) * 7, y: g.h - 0.1, z: pz + (R() - 0.5) * 7, ry: R() * 6.28, s: 0.55 + R() * 0.5 });
      }
    }
  }

  // 지역별 숲(v3.56): 나무마다 조합 이름을 단다(결정적: 위치로만 정함)
  for (const list of pineLists) for (const t of list) t.mix = forestMix(region.id, zoneAt(t.z)?.id, !!t.zone);

  // 나무 그늘 지도: 낙엽 바닥을 깔고, 그림자 범위 밖 숲을 어둡게 한다
  if (canopy) {
    for (const list of pineLists) for (const t of list) canopy.add(t.x, t.z, 3.2 * t.s, 1);
    for (const list of bushLists) for (const t of list) canopy.add(t.x, t.z, 1.3 * t.s, 0.5);
    for (const n of nodes) {
      if (n.type === 'node_oak') canopy.add(n.x, n.z, 5, 0.9);
      else if (n.type === 'node_birch') canopy.add(n.x, n.z, 3, 0.6);
    }
    canopy.commit();
  }

  // 들판: 덤불·들꽃·잔돌
  const flowers = [];
  const rocks = [[], []];
  const inner = 3 / Math.sqrt(k);
  for (let z = bz0 + 2; z < bz1 - edge; z += inner) {
    for (let x = bx0 + edge; x < bx1 - edge; x += inner) {
      const px = x + (R() - 0.5) * inner;
      const pz = z + (R() - 0.5) * inner;
      if (towns.some((town) => Math.hypot(px - town.x, pz - town.z) < town.radius + 4)) continue;
      const g = groundAt(hf, paths, px, pz);
      if (g.path > 0.2 || g.river > 0.05) continue;
      const roll = R();
      if (g.grass > 0.6 && g.h > 1.8 && !((zoneAt(pz)?.bare || 0) > 0.5)) {
        if (roll < 0.05 * k * 3 && !nearNode(px, pz, 2.5)) flowers.push({ x: px, y: g.h - 0.02, z: pz, ry: R() * 6.28, s: 0.7 + R() * 0.6 });
        else if (roll > 0.994 && !nearNode(px, pz, 3)) bushLists[Math.floor(R() * 2)].push({ x: px, y: g.h - 0.1, z: pz, ry: R() * 6.28, s: 0.55 + R() * 0.35 });
      }
      if ((g.rock > 0.3 || (g.sand > 0.5 && g.h > 0.4)) && roll > 0.97 && !nearNode(px, pz, 2)) {
        rocks[Math.floor(R() * 2)].push({ x: px, y: g.h - 0.05, z: pz, ry: R() * 6.28, s: 0.5 + R() * 0.7 });
      }
    }
  }
  // 바위 무더기: 비탈(경사)에 모여 있고, 숲 속에는 이끼 바위가 드문드문, 들판에는 아주 드물게
  const cragGeo = [crag(301), crag(302), crag(303), crag(304)];
  const cragBare = [[], [], [], []];
  const cragMoss = [[], [], [], []];
  const cstep = 5.5 / Math.sqrt(k);
  const inZone = (z) => zone && z > zone.z0;
  for (let z = bz0 + 4; z < bz1 - 4; z += cstep) {
    for (let x = bx0 + 4; x < bx1 - 4; x += cstep) {
      const px = x + (R() - 0.5) * cstep * 0.9;
      const pz = z + (R() - 0.5) * cstep * 0.9;
      const h = hf.height(px, pz);
      if (h < 1.2) continue;
      const sl = hf.slope(px, pz);
      let p = sl > 0.3 ? Math.min(1, (sl - 0.3) / 0.25) * 0.55 : 0;
      if (inZone(pz)) p += 0.035;
      p += 0.004;
      if (R() > p) continue;
      if (towns.some((town) => Math.hypot(px - town.x, pz - town.z) < town.radius + 8)) continue;
      if (paths.sample(px, pz) > 0.05 || (paths.river && paths.river(px, pz) > 0.05) || nearNode(px, pz, 4)) continue;
      const g = groundAt(hf, paths, px, pz);
      const mossy = inZone(pz) || g.canopy > 0.3 || R() < 0.3;
      const n = 1 + Math.floor(R() * (sl > 0.35 ? 3 : 2));
      for (let i = 0; i < n; i++) {
        const qx = px + (R() - 0.5) * 4;
        const qz = pz + (R() - 0.5) * 4;
        const s = (sl > 0.35 ? 1.1 : 0.7) + R() * (sl > 0.35 ? 1.8 : 1.0);
        const v = Math.floor(R() * 4);
        (mossy ? cragMoss : cragBare)[v].push({
          x: qx, y: hf.height(qx, qz) - s * 0.28, z: qz, ry: R() * 6.28, rx: (R() - 0.5) * 0.3, rz: (R() - 0.5) * 0.3,
          sx: s * (0.8 + R() * 0.6), sy: s * (0.55 + R() * 0.45), sz: s * (0.8 + R() * 0.6),
        });
      }
    }
  }

  // 숲 바닥: 쓰러진 나무·그루터기·고사리(참나무 숲과 가장자리 숲 안쪽)
  const logGeo = [log(401), log(402), log(403)];
  const stumpGeo = [stump(501), stump(502)];
  const fernGeo = [fern(601), fern(602), fern(603)];
  const logLists = [[], [], []];
  const stumpLists = [[], []];
  const fernLists = [[], [], []];
  const mushLists = [[], []]; // 자연 키트(v3.52)일 때만 그린다
  const fstep2 = 2.2 / Math.sqrt(k); // v3.66: 2.6m → 2.2m
  for (let z = bz0 + 4; z < bz1 - 2; z += fstep2) {
    for (let x = bx0 + 2; x < bx1 - 2; x += fstep2) {
      const px = x + (R() - 0.5) * fstep2;
      const pz = z + (R() - 0.5) * fstep2;
      const band = px < bx0 + edge + 6 || px > bx1 - edge - 6 || pz > bz1 - edge - 6;
      const wood = inZone(pz) || band;
      if (!wood) continue;
      const g = groundAt(hf, paths, px, pz);
      if (g.path > 0.1 || g.river > 0.05 || g.h < (inSwamp(pz) ? 0.25 : 1.6) || g.rock > 0.4) continue;
      const shade = Math.max(g.canopy, inZone(pz) ? 0.5 : 0);
      if (shade < 0.25) continue;
      const roll = R();
      if (nearNode(px, pz, 2.5)) continue;
      if ((zoneAt(pz)?.bare || 0) > R()) continue;
      if (roll < 0.48 * shade) { // v3.66: 숲 바닥 풀 0.3 → 0.48
        fernLists[Math.floor(R() * 3)].push({ x: px, y: g.h - 0.05, z: pz, ry: R() * 6.28, s: 0.7 + R() * 0.6 });
        if (R() < 0.12) mushLists[Math.floor(R() * 2)].push({ x: px + (R() - 0.5) * 1.5, y: g.h - 0.02, z: pz + (R() - 0.5) * 1.5, ry: R() * 6.28, s: 0.8 + R() * 0.6 });
      } else if (roll > 0.988 - 0.008 * shade) {
        const v = Math.floor(R() * 3);
        const ry = R() * 6.28;
        const L = 5;
        const dx = Math.cos(ry) * L * 0.5;
        const dz = -Math.sin(ry) * L * 0.5;
        const dh = hf.height(px + dx, pz + dz) - hf.height(px - dx, pz - dz);
        logLists[v].push({ x: px, y: g.h - 0.12, z: pz, ry, rz: Math.atan2(dh, L), s: 0.85 + R() * 0.35 });
      } else if (roll > 0.976 - 0.008 * shade) {
        stumpLists[Math.floor(R() * 2)].push({ x: px, y: g.h - 0.05, z: pz, ry: R() * 6.28, s: 0.8 + R() * 0.5 });
      }
    }
  }
  // 본섬 밖 구역 꾸밈(v3.58): 맨땅·드문 숲 구역에 마른 나무·쓰러진 나무·바위·잔돌·풀을 더한다(지역 id 씨앗)
  const dressGrass = [[], []];
  const dressRock = {};
  // 비탈에서 아래쪽이 뜨지 않게, 둘레 네 곳 가운데 낮은 쪽에 맞춰 묻는다(v3.96)
  const seat = (x, z, r) => Math.min(hf.height(x - r, z), hf.height(x + r, z), hf.height(x, z - r), hf.height(x, z + r));
  if (natReady()) {
    const RD = rng(hashStr(region.id) + 4100);
    const ds = 6 / Math.sqrt(k);
    const groups = Object.values(game.state.mobGroups || {});
    for (let z = bz0 + 6; z < bz1 - 4; z += ds) {
      for (let x = bx0 + 4; x < bx1 - 4; x += ds) {
        const px = x + (RD() - 0.5) * ds;
        const pz = z + (RD() - 0.5) * ds;
        const zid = forestMix(region.id, zoneAt(pz)?.id, true);
        const P = DRESS[zid];
        const roll = RD();
        if (!P) continue;
        const g = groundAt(hf, paths, px, pz);
        if (g.path > 0.1 || g.river > 0.05 || g.h < (zid === 'swamp' ? 0.15 : 0.5) || hf.slope(px, pz) > 0.6) continue;
        if (towns.some((town) => Math.hypot(px - town.x, pz - town.z) < town.radius + 5) || nearNode(px, pz, 3)) continue;
        let acc = 0;
        const ry = RD() * 6.28;
        const pick = (key) => { acc += P[key] || 0; return roll < acc; };
        if (pick('snag')) {
          if (groups.some((gg) => Math.hypot(gg.x - px, gg.z - pz) < gg.radius + 2)) continue;
          pineLists[0].push({ x: px, y: g.h - 0.2, z: pz, ry, s: 0.45 + RD() * 0.3, mix: 'snag' });
        } else if (pick('log')) {
          const L = 5;
          const dh = hf.height(px + Math.cos(ry) * L * 0.5, pz - Math.sin(ry) * L * 0.5) - hf.height(px - Math.cos(ry) * L * 0.5, pz + Math.sin(ry) * L * 0.5);
          logLists[Math.floor(RD() * 3)].push({ x: px, y: g.h - 0.12, z: pz, ry, rz: Math.atan2(dh, L), s: 0.8 + RD() * 0.4 });
        } else if (pick('rock')) {
          const keys = DRESS_ROCK[zid];
          const key = keys[Math.floor(RD() * keys.length)];
          const s = 0.45 + RD() * 0.6; // 부딪힘이 없으니 무릎~허리 높이까지만(v3.58)
          (dressRock[key] ||= []).push({ x: px, y: seat(px, pz, s * 0.4) - s * 0.15, z: pz, ry, s });
        } else if (pick('peb')) {
          const n = 2 + Math.floor(RD() * 3);
          for (let i = 0; i < n; i++) {
            const a = RD() * 6.28;
            const d = RD() * 1.6;
            const qx = px + Math.cos(a) * d;
            const qz = pz + Math.sin(a) * d;
            (dressRock[['peb_a', 'peb_b', 'peb_c'][i % 3]] ||= []).push({ x: qx, y: hf.height(qx, qz) - 0.04, z: qz, ry: RD() * 6.28, s: 0.25 + RD() * 0.35 });
          }
        } else if (pick('bush')) {
          bushLists[Math.floor(RD() * 2)].push({ x: px, y: g.h - 0.1, z: pz, ry, s: 0.7 + RD() * 0.5 });
        } else if (pick('tall')) {
          for (let i = 0; i < 3; i++) dressGrass[1].push({ x: px + (RD() - 0.5) * 3, y: g.h - 0.03, z: pz + (RD() - 0.5) * 3, ry: RD() * 6.28, s: 0.5 + RD() * 0.3 });
        } else if (pick('wisp')) {
          for (let i = 0; i < 2; i++) dressGrass[0].push({ x: px + (RD() - 0.5) * 2, y: g.h - 0.03, z: pz + (RD() - 0.5) * 2, ry: RD() * 6.28, s: 0.4 + RD() * 0.25 });
        }
      }
    }
  }
  // 척박한 구역의 마른 풀과 영맥 수정(v3.96)
  const barrens = REAL && natReady() ? createBarrens(scene, {
    region, hf, tier,
    zoneId: (z) => forestMix(region.id, zoneAt(z)?.id, true),
    rockList: (key) => (dressRock[key] ||= []),
    free: (x, z, r) => {
      const g = groundAt(hf, paths, x, z);
      if (g.path > 0.12 || g.river > 0.05 || g.h < 0.6 || g.rock > 0.6 || hf.slope(x, z) > 0.75) return null;
      if (towns.some((t) => Math.hypot(x - t.x, z - t.z) < t.radius + r) || nearNode(x, z, 0.8 + r)) return null;
      return g;
    },
  }) : null;
  // 마을 나무·집 둘레 덤불(v3.66): 따로 씨앗(앞 자리들이 바뀌지 않게). 건물·작업대·NPC 서는 자리·노드·길 한가운데를 피한다
  {
    const RT = rng(hashStr(region.id) + 6600);
    const bl = [];
    const blds = [];
    for (const o of game.statics || []) {
      if (o.x < bx0 - 4 || o.x > bx1 + 4) continue;
      let w = 0;
      let d = 0;
      let x = o.x;
      let z = o.z;
      let rot = o.rot || 0;
      if (o.kind === 'house') { w = 5; d = 4.2; } else if (o.kind === 'cabin') { w = 4.4; d = 3.6; } else if (o.bld) {
        const b = game.interior?.(o.bld);
        if (b) { w = b.def.w; d = b.def.d; x = b.x; z = b.z; rot = b.rot; }
      }
      const B = w ? { x, z, rot, w, d } : null;
      if (B) blds.push(B);
      bl.push({ x, z, r: B ? Math.hypot(w, d) / 2 : (o.r || 0.6) + 1 + (o.len ? o.len / 2 : 0), B });
    }
    for (const t of region.settlements || []) for (const st of t.stations || []) bl.push({ x: t.x + st.dx, z: t.z + st.dz, r: 3 });
    for (const n of Object.values(game.data?.npcs || {})) {
      for (const sp of [{ at: n.at, site: n.site, dx: n.dx, dz: n.dz }, ...(n.routine || [])]) {
        const b = sp.at ? game.data.settlements?.[sp.at] : sp.site ? game.data.sites?.[sp.site] : null;
        if (!b) continue;
        const [x, z] = b.x != null ? [b.x, b.z] : siteXZ(game.terrain, b);
        if (x >= bx0 - 4 && x <= bx1 + 4) bl.push({ x: x + (sp.dx || 0), z: z + (sp.dz || 0), r: 1.6 });
      }
    }
    const clear = (x, z, r, self = null) => !bl.some((o) => o.B !== self && Math.hypot(o.x - x, o.z - z) < o.r + r) && !nearNode(x, z, 3 + r);
    const flat = (x, z, pathMax) => {
      const g = groundAt(hf, paths, x, z);
      return g.path < pathMax && g.river < 0.05 && g.h > 0.6 && hf.slope(x, z) < 0.4 ? g : null;
    };
    // 그늘 나무: 마을 둘레(반지름 0.65~1.15배)에 드문드문
    const trees = [];
    for (const t of region.settlements || []) {
      if (t.x < bx0 || t.x > bx1) continue;
      const want = Math.round((t.radius / 3.2) * Math.min(1, k));
      let done = 0;
      for (let i = 0; i < want * 40 && done < want; i++) {
        const a = RT() * 6.2832;
        const dd = t.radius * (0.65 + RT() * 0.5);
        const x = t.x + Math.cos(a) * dd;
        const z = t.z + Math.sin(a) * dd;
        const g = flat(x, z, 0.1);
        if (!g || !clear(x, z, 2.6) || trees.some((q) => Math.hypot(q.x - x, q.z - z) < 7.5)) continue;
        const tr = { x, z, y: g.h - 0.2, ry: RT() * 6.28, s: 0.55 + RT() * 0.3, mix: 'town' };
        trees.push(tr);
        pineLists[done % 3].push(tr);
        if (RT() < 0.6) bushLists[Math.floor(RT() * 2)].push({ x: x + (RT() - 0.5) * 3, y: g.h - 0.1, z: z + (RT() - 0.5) * 3, ry: RT() * 6.28, s: 0.5 + RT() * 0.35 });
        done++;
      }
    }
    // 집 옆·뒤 벽을 따라 덤불과 꽃
    for (const B of blds) {
      const c = Math.cos(B.rot);
      const sn = Math.sin(B.rot);
      const W = (lx, lz) => [B.x + lx * c + lz * sn, B.z - lx * sn + lz * c];
      const spots = [];
      for (const sx of [-1, 1]) spots.push([sx * (B.w / 2 + 0.75), B.d * 0.28]); // 옆벽 뒤쪽 절반은 장작·통 자리(decor.js)
      for (const f of [-0.3, 0.3]) spots.push([B.w * f, -(B.d / 2 + 0.75)]);
      for (const [lx, lz] of spots) {
        if (RT() > 0.62) continue;
        const [x, z] = W(lx + (RT() - 0.5) * 0.4, lz + (RT() - 0.5) * 0.3);
        const g = flat(x, z, 0.4);
        if (!g || !clear(x, z, 0.4, B) || blds.some((o) => o !== B && Math.hypot(o.x - x, o.z - z) < Math.max(o.w, o.d) / 2 + 0.8)) continue;
        bushLists[Math.floor(RT() * 2)].push({ x, y: g.h - 0.08, z, ry: RT() * 6.28, s: 0.45 + RT() * 0.3, town: true });
        for (let j = 0; j < 2; j++) {
          const fx = x + (RT() - 0.5) * 1.6;
          const fz = z + (RT() - 0.5) * 1.6;
          if (flat(fx, fz, 0.3)) flowers.push({ x: fx, y: hf.height(fx, fz) - 0.02, z: fz, ry: RT() * 6.28, s: 0.7 + RT() * 0.5 });
        }
      }
    }
  }
  const hiShadow = tier.rank >= 2;
  const rockLod = [];
  const cragKeys = ['crag_a', 'crag_b', 'crag_c', 'crag_d'];
  const realCrag = !!rockModel('crag_a');
  if (realCrag) cragKeys.forEach((name, i) => {
    const u = rockSet(scene, name, [...cragBare[i], ...cragMoss[i]], mats, tier.id !== 'low');
    if (u) rockLod.push(u);
  });
  else cragGeo.forEach((geo, i) => {
    instanced(scene, geo, mats.rockBare, cragBare[i], { shadow: tier.id !== 'low' });
    instanced(scene, geo, mats.rock, cragMoss[i], { shadow: tier.id !== 'low' });
  });
  if (!realReady()) logGeo.forEach((geo, i) => instanced(scene, geo, mats.barkDark, logLists[i], { shadow: tier.id !== 'low' }));
  if (!realReady()) stumpGeo.forEach((geo, i) => instanced(scene, geo, mats.barkDark, stumpLists[i], { shadow: hiShadow }));
  const counts = () => ({
    pines: pineLists.flat().length, bushes: bushLists.flat().length, flowers: flowers.length, rocks: rocks.flat().length,
    crags: cragBare.flat().length + cragMoss.flat().length, logs: logLists.flat().length, stumps: stumpLists.flat().length, ferns: fernLists.flat().length,
    mush: mushLists.flat().length,
  });
  if (natReady()) {
    // 들판 키 큰 풀 무더기(자연 키트일 때만, v3.52). 마을 길 디딤돌은 흙 위에 얼룩처럼 떠 보여 뺐다
    const RS = rng(region.id.length * 53 + 11);
    const tallGrass = [[], []];
    const tg = 2.2 / Math.sqrt(k);
    for (let z = bz0 + 2; z < bz1 - edge; z += tg) {
      for (let x = bx0 + edge; x < bx1 - edge; x += tg) {
        const px = x + (RS() - 0.5) * tg;
        const pz = z + (RS() - 0.5) * tg;
        const g = groundAt(hf, paths, px, pz);
        if (g.grass < 0.45 || g.path > 0.35 || g.river > 0.05 || g.h < 1.8) continue;
        // 길가·물가·숲 가장자리에 무리 지어 난다
        const edgeK = (g.path > 0.04 ? 0.35 : 0) + (g.canopy > 0.1 && g.canopy < 0.5 ? 0.25 : 0) + 0.035;
        if (RS() > edgeK) continue;
        if (towns.some((town) => Math.hypot(px - town.x, pz - town.z) < town.radius - 2) || nearNode(px, pz, 2)) continue;
        tallGrass[RS() < 0.5 ? 0 : 1].push({ x: px, y: g.h - 0.03, z: pz, ry: RS() * 6.28, s: 0.45 + RS() * 0.25 });
      }
    }
    tallGrass[0].push(...dressGrass[0]);
    tallGrass[1].push(...dressGrass[1]);
    for (const [key, list] of Object.entries(dressRock)) {
      const u = rockSet(scene, key, list, mats, tier.id !== 'low');
      if (u) rockLod.push(u);
    }
    const upd = natFlora(scene, { R: rng(region.id.length * 31 + 5), hf, tier, pineLists, bushLists, fernLists, flowers, rocks, mushLists, tallGrass, mats, logs: logLists.flat(), stumps: stumpLists.flat() });
    let rx = 1e9;
    let rz = 1e9;
    const update = (px, pz) => {
      upd(px, pz);
      barrens?.update(px, pz);
      if (Math.hypot(px - rx, pz - rz) < 8) return;
      rx = px;
      rz = pz;
      for (const u of rockLod) u(px, pz);
    };
    const farN = tier.farForest && renderer && ground.outer ? farForest(scene, renderer, region, tier, ground.outer) : 0;
    return { update, counts: { ...counts(), nat: true, farForest: farN } };
  }
  fernGeo.forEach((geo, i) => instanced(scene, geo, mats.fern, fernLists[i], { shadow: false }));

  // 전나무: 줄기는 한 벌, 수관은 가까운 것(촘촘)과 먼 것(성김) 두 벌. 플레이어가 움직이면 나눠 담는다
  const nearR = tier.nearCrown ?? 55;
  const tmp = new THREE.Object3D();
  const pineSets = pines.map((p, i) => {
    const list = pineLists[i];
    instanced(scene, p.trunk, mats.barkDark, list, { shadow: tier.rank >= 2 });
    const near = instanced(scene, p.crown, mats.pineNeedles, list, { shadow: tier.rank >= 2, depthMap: ctex.pineNeedles });
    const far = instanced(scene, p.far, mats.pineNeedles, list, { shadow: tier.rank >= 2, depthMap: ctex.pineNeedles });
    const m4 = list.map((t) => {
      tmp.position.set(t.x, t.y, t.z);
      tmp.rotation.set(0, t.ry || 0, 0);
      tmp.scale.setScalar(t.s || 1);
      tmp.updateMatrix();
      return tmp.matrix.clone();
    });
    return { list, near, far, m4, isNear: new Uint8Array(list.length).fill(2) };
  });
  let lastX = 1e9;
  let lastZ = 1e9;
  // 8m 움직일 때마다 가까운 나무를 다시 고른다. 바뀐 나무가 없으면 GPU로 다시 보내지 않는다
  function update(px, pz) {
    if (Math.hypot(px - lastX, pz - lastZ) < 8) return;
    lastX = px;
    lastZ = pz;
    for (const S of pineSets) {
      if (!S.near) continue;
      let changed = false;
      for (let i = 0; i < S.list.length; i++) {
        const t = S.list[i];
        const v = Math.hypot(t.x - px, t.z - pz) < nearR ? 1 : 0;
        if (v !== S.isNear[i]) {
          S.isNear[i] = v;
          changed = true;
        }
      }
      if (!changed) continue;
      let n = 0;
      let f = 0;
      for (let i = 0; i < S.list.length; i++) {
        if (S.isNear[i]) S.near.setMatrixAt(n++, S.m4[i]);
        else S.far.setMatrixAt(f++, S.m4[i]);
      }
      S.near.count = n;
      S.far.count = f;
      S.near.instanceMatrix.clearUpdateRanges();
      S.far.instanceMatrix.clearUpdateRanges();
      if (n) S.near.instanceMatrix.addUpdateRange(0, n * 16);
      if (f) S.far.instanceMatrix.addUpdateRange(0, f * 16);
      S.near.instanceMatrix.needsUpdate = true;
      S.far.instanceMatrix.needsUpdate = true;
    }
  }
  bushGeo.forEach((g, i) => instanced(scene, g, mats.bushLeaves, bushLists[i], { shadow: tier.id !== 'low', depthMap: ctex.bushLeaves }));
  instanced(scene, flowerTuft(), mats.flowers, flowers);
  instanced(scene, rockGeo(41, 0.3, { sy: 0.6, detail: 2 }), mats.rockBare, rocks[0], { shadow: true });
  instanced(scene, rockGeo(42, 0.24, { sy: 0.7, detail: 2 }), mats.rock, rocks[1], { shadow: true });
  return {
    update,
    counts: counts(),
  };
}

// 자연 키트(v3.52): 나무·덤불·고사리·들꽃·잔돌·버섯을 Quaternius 모형으로. 자리 목록은 예전과 같고 모형만 바뀐다.
// 나무는 가까운 것(원본)과 먼 것(natforge가 줄인 _far) 두 벌을 두고, 8m 움직일 때마다 나눠 담는다.
const TREE_SCALE = { Pine: 1.45, CommonTree: 1.5, TwistedTree: 0.72, DeadTree: 1.05 };
// 지역별 숲(v3.56): 구역마다 배경 나무 조합이 다르다. 캘 수 있는 나무(참나무 CommonTree_1·2·4, 전나무 Pine_1~3,
// 무쇠목 TwistedTree)와 같은 모형은 그 나무가 사는 곳의 배경에 쓰지 않아 한눈에 구분된다.
const TW = ['TwistedTree_1', 'TwistedTree_3', 'TwistedTree_5'];
const DEAD = ['DeadTree_1', 'DeadTree_2', 'DeadTree_4'];
const FOREST = {
  band: [[['Pine_4', 'Pine_5'], 0.68], [['CommonTree_3', 'CommonTree_5'], 0.24], [TW, 0.08]],
  oakwood: [[['CommonTree_3', 'CommonTree_5'], 0.58], [['Pine_4', 'Pine_5'], 0.3], [TW, 0.12]],
  swamp: [[TW, 0.45], [DEAD, 0.35], [['CommonTree_5'], 0.2]],
  ash: [[DEAD, 0.75], [['Pine_5'], 0.25]],
  snow: [[['Pine_4', 'Pine_5'], 0.88], [DEAD, 0.12]],
  storm: [[DEAD, 0.5], [['Pine_4', 'Pine_5'], 0.5]],
  core: [[DEAD, 0.8], [['Pine_5'], 0.2]],
  moonlit: [[TW, 0.5], [['CommonTree_3'], 0.25], [['Pine_4'], 0.25]],
  snag: [[DEAD, 1]],
  town: [[['CommonTree_3', 'CommonTree_5'], 0.85], [['Pine_4'], 0.15]], // 마을 그늘 나무(v3.66) // 구역 꾸밈(v3.58)의 선 채 마른 나무
};
// 본섬 밖 구역 꾸밈(v3.58): 6m 칸마다 놓을 확률. snag 마른 나무, log 쓰러진 나무, rock 큰 바위, peb 잔돌 무더기,
// bush 덤불, tall 키 큰 풀, wisp 마른 풀. 초록 덤불·풀은 눈·재 땅에 두지 않는다
const DRESS = {
  swamp: { snag: 0.05, log: 0.07, tall: 0.3, rock: 0.02, peb: 0.04 },
  ash: { snag: 0.05, rock: 0.09, peb: 0.16, log: 0.035 },
  snow: { snag: 0.025, rock: 0.08, peb: 0.14, log: 0.012 },
  storm: { snag: 0.05, log: 0.03, rock: 0.08, peb: 0.1, wisp: 0.12 },
  core: { snag: 0.03, rock: 0.08, peb: 0.1 },
  moonlit: { bush: 0.05, tall: 0.14, rock: 0.035, peb: 0.05, log: 0.01 },
};
const DRESS_ROCK = { swamp: ['moss_a', 'moss_b'], ash: ['boulder_b', 'rock_b', 'stone_a'], snow: ['boulder_a', 'rock_a'], storm: ['boulder_b', 'rock_b', 'moss_c'], core: ['boulder_a', 'stone_a', 'rock_b'], moonlit: ['boulder_a', 'moss_b', 'coast_a'] };
// 구역 밖(지역 가장자리 띠) 기본 조합
const REGION_FOREST = { ember_ridge: 'ash', mist_heart: 'storm', moon_bay: 'moonlit' };
export function forestMix(regionId, zoneId, inZone) {
  if (zoneId && FOREST[zoneId] && (inZone || zoneId !== 'oakwood')) return zoneId;
  return REGION_FOREST[regionId] || 'band';
}
function pickTree(mix, R) {
  let r = R();
  for (const [names, w] of FOREST[mix]) {
    if (r < w) return names[Math.floor(R() * names.length)];
    r -= w;
  }
  const last = FOREST[mix][FOREST[mix].length - 1][0];
  return last[0];
}
function natFlora(scene, { R, hf, tier, pineLists, bushLists, fernLists, flowers, rocks, mushLists, tallGrass, mats, logs, stumps }) {
  const M = natMaterials();
  const shadowHi = tier.rank >= 2;
  const leafDepth0 = { leafCommon: M.leafCommon.map, leafPine: M.leafPine.map, leafBush: M.leafBush.map, leafTwisted: M.leafBush.map, leaves: M.leaves.map, flowers: M.flowers.map };
  const leafDepth = realReady() ? Object.fromEntries(Object.entries(M).filter(([k]) => k.startsWith('leaf')).map(([k, m]) => [k, m.map])) : leafDepth0;
  // 모형 하나를 재질 조각마다 인스턴스로
  const soft = []; // 실사 시험(2026-12-27): 스캔 식물은 삼각형이 많아 둘레 것만 그린다
  const put = (name, list, { shadow = false, sc = 1, tree = false, range = REAL_LOD.plant, parts = natModel(name) } = {}) => {
    if (!parts || !list.length) return [];
    const L = sc === 1 ? list : list.map((t) => ({ ...t, s: (t.s || 1) * sc }));
    if (realReady() && !tree) {
      const meshes = Object.entries(parts).map(([k, g]) => instanced(scene, g, M[k] || mats[k], L, { shadow, depthMap: leafDepth[k] }));
      soft.push({ L, meshes, range, m4: meshes[0].instanceMatrix.array.slice() });
      return meshes;
    }
    return Object.entries(parts).map(([k, g]) => instanced(scene, g, M[k], L, { shadow, depthMap: shadow ? leafDepth[k] : null }));
  };
  // 나무: 띠 숲은 전나무가 많고, 안쪽 숲은 활엽수가 많다
  const trees = {};
  for (const t of pineLists.flat()) {
    let name = pickTree(t.mix || 'band', R);
    // 실사 시험(2026-12-27): 전나무 넷 중 하나는 키 큰 어른 나무, 하나는 어린 나무로 섞는다
    if (realReady() && name.startsWith('Pine')) name = R() < 0.25 ? 'Pine_6' : R() < 0.33 ? 'Pine_7' : name;
    const fam = name.split('_')[0];
    (trees[name] ||= []).push({ ...t, y: t.y + (fam === 'DeadTree' ? 0.05 : 0.15) - (realReady() ? Math.min(1.2, hf.slope(t.x, t.z)) * 0.7 : 0), s: t.s * TREE_SCALE[fam] * (0.9 + R() * 0.2) });
  }
  // 낮은 화질은 가까운 나무도 줄인 판으로 그린다
  const nearR = realReady() ? REAL_LOD.near : tier.rank >= 1 ? (tier.nearCrown ?? 55) : 0;
  // 세 단계 LOD(v3.80): fullR 안은 원래 모형, nearR 안은 Blender로 줄인 중간 판(_mid, 줄기 35%), 그 밖은 먼 판(_far).
  // 중간 판이 없는 옛 묶음(natforge --grid)은 예전처럼 두 단계로 돈다
  const fullR = realReady() ? Math.min(nearR, REAL_LOD.full) : natModel(Object.keys(trees)[0] + '_mid') ? Math.min(nearR, tier.fullCrown ?? 32) : nearR;
  const tmp = new THREE.Object3D();
  const sets = Object.entries(trees).map(([name, list]) => {
    const near = put(name, list, { shadow: shadowHi, tree: true });
    const mid = fullR < nearR ? put(name + '_mid', list, { shadow: shadowHi, tree: true }) : [];
    const far = put(name + '_far', list, { shadow: false, tree: true }); // 먼 나무는 그림자 범위(60m) 밖이다
    const m4 = list.map((t) => {
      tmp.position.set(t.x, t.y, t.z);
      tmp.rotation.set(0, t.ry || 0, 0);
      tmp.scale.setScalar(t.s || 1);
      tmp.updateMatrix();
      return tmp.matrix.clone();
    });
    return { list, near, mid, far, m4, isNear: new Uint8Array(list.length).fill(3) };
  });
  // 덤불: 꽃 덤불 넷에 하나
  const bushes = bushLists.flat();
  if (realReady()) {
    put('RBush', bushes, { shadow: shadowHi, range: REAL_LOD.big });
    put('RLog', logs.filter((t) => hf.slope(t.x, t.z) < 0.3), { shadow: shadowHi, range: REAL_LOD.big });
    put('RStump', stumps, { shadow: shadowHi, range: REAL_LOD.big });
    // 숲 바닥이 비지 않게 고사리·풀 자리 둘레에 무리를 지어 더 심는다
    for (const L of fernLists) {
      const more = [];
      for (const t of L) for (let k = 0; k < 3; k++) {
        const a = R() * 6.28;
        const d = 0.5 + R() * 2.4;
        const x = t.x + Math.cos(a) * d;
        const z = t.z + Math.sin(a) * d;
        more.push({ ...t, x, z, y: hf.height(x, z) - 0.02, ry: R() * 6.28, s: (t.s || 1) * (0.6 + R() * 0.6) });
      }
      L.push(...more);
    }
    // 떨어진 가지와 나무껍질을 나무 밑동 둘레에 흩는다
    const drop = Object.values(trees).flat().map((t) => {
      const a = R() * 6.28;
      const d = 0.6 + R() * 2.2;
      return { x: t.x + Math.cos(a) * d, y: t.y - 0.13, z: t.z + Math.sin(a) * d, ry: R() * 6.28, s: 0.8 + R() * 0.8 };
    });
    put('RBranch', drop.filter((_, i) => i % 2));
    put('RDebris', drop.filter((_, i) => !(i % 2)));
  } else {
    put('Bush_Common', bushes.filter((_, i) => i % 4), { shadow: shadowHi, sc: 1.05 });
    put('Bush_Common_Flowers', bushes.filter((_, i) => !(i % 4)), { shadow: shadowHi, sc: 1.05 });
  }
  // 숲 바닥 풀: 고사리(큰 모형이라 줄인다)·넓은 잎 풀·작은 잎 풀
  put('Fern_1', fernLists[0], { sc: 0.2 });
  put('Plant_1', fernLists[1], { sc: 0.85 });
  put('Plant_1_Big', fernLists[2].filter((_, i) => i % 3 === 0), { sc: 0.4 });
  put('Plant_7_Big', fernLists[2].filter((_, i) => i % 3), { sc: 1.1 });
  // 들꽃: 꽃 무리 둘과 토끼풀
  put('Flower_3_Group', flowers.filter((_, i) => i % 6 === 0), { sc: 0.34 });
  put('Flower_3_Single', flowers.filter((_, i) => i % 6 === 1 || i % 6 === 3), { sc: 0.4 });
  put('Flower_4_Single', flowers.filter((_, i) => i % 6 === 5), { sc: 0.32 });
  put('Clover_1', flowers.filter((_, i) => i % 6 === 2 || i % 6 === 4), { sc: 0.5 });
  // 잔돌
  // 잔돌: 바위 스캔이 있으면 그것으로(v3.55)
  const putRock = (name, list, sc) => {
    const parts = rockModel(name);
    if (!parts || !list.length) return false;
    const L = list.map((t) => ({ ...t, y: t.y - 0.04, s: (t.s || 1) * sc }));
    for (const [k, g] of Object.entries(parts)) instanced(scene, g, mats['rk_' + k], L, { shadow: true });
    return true;
  };
  if (!putRock('rock_a', rocks[0], 0.32)) put('Pebble_Round_2', rocks[0], { shadow: true, sc: 1.6 });
  if (!putRock('moss_c', rocks[1], 0.3)) put('Pebble_Square_3', rocks[1], { shadow: true, sc: 1.8 });
  // 버섯은 삼각형이 많아 줄여 쓴다(화질 중간 이상, 그림자 없음)
  if (tier.rank >= 1 && realReady()) {
    // 실사: 주름살까지 짠 버섯 두 무리(가까이만)
    put('m', mushLists[0], { parts: { mushroom: realMushrooms(5, { n: 5, spread: 0.16, scale: 0.6 }) }, range: 16 });
    put('m', mushLists[1], { parts: { mushroom: realMushrooms(6, { n: 7, spread: 0.22, scale: 0.55 }) }, range: 16 });
  } else if (tier.rank >= 1) {
    put('Mushroom_Common', mushLists[0], { sc: realReady() ? 0.3 : 0.9 });
    put('Mushroom_Laetiporus', mushLists[1].filter((_, i) => i % 4 === 0), { sc: realReady() ? 0.3 : 0.6 });
  }
  put('Grass_Wispy_Short', tallGrass[0], { sc: 1.3 });
  // 숲 바닥 덮개: 고사리 자리 둘레에 토끼풀·짧은 풀을 더 심는다
  const cover = [[], []];
  if (tier.rank >= 2) for (const t of fernLists.flat()) {
    for (let k = 0; k < 2; k++) {
      if (R() < 0.4) continue;
      const a = R() * 6.28;
      const d = 0.8 + R() * 1.4;
      cover[k].push({ x: t.x + Math.cos(a) * d, y: t.y, z: t.z + Math.sin(a) * d, ry: R() * 6.28, s: 0.5 + R() * 0.3 });
    }
  }
  put('Plant_7', cover[0], { sc: 1.2 });
  put('Grass_Common_Short', cover[1], { sc: 0.9 });
  put('Grass_Common_Tall', tallGrass[1]);
  let lastX = 1e9;
  let lastZ = 1e9;
  return function update(px, pz) {
    if (Math.hypot(px - lastX, pz - lastZ) < 8) return;
    lastX = px;
    lastZ = pz;
    for (const S of soft) {
      let n = 0;
      for (let i = 0; i < S.L.length; i++) {
        if (Math.hypot(S.L[i].x - px, S.L[i].z - pz) > S.range) continue;
        for (const m of S.meshes) m.instanceMatrix.array.set(S.m4.subarray(i * 16, i * 16 + 16), n * 16);
        n++;
      }
      for (const m of S.meshes) {
        m.count = n;
        m.instanceMatrix.clearUpdateRanges();
        if (n) m.instanceMatrix.addUpdateRange(0, n * 16);
        m.instanceMatrix.needsUpdate = true;
      }
    }
    for (const S of sets) {
      let changed = false;
      for (let i = 0; i < S.list.length; i++) {
        const t = S.list[i];
        const d = Math.hypot(t.x - px, t.z - pz);
        const v = d < fullR ? 2 : d < nearR ? 1 : 0; // 2 원래 · 1 중간 · 0 먼 판
        if (v !== S.isNear[i]) {
          S.isNear[i] = v;
          changed = true;
        }
      }
      if (!changed) continue;
      const cnt = [0, 0, 0];
      const arrs = [S.far, S.mid, S.near];
      for (let i = 0; i < S.list.length; i++) {
        const v = S.isNear[i];
        for (const m of arrs[v]) m.setMatrixAt(cnt[v], S.m4[i]);
        cnt[v]++;
      }
      for (let v = 0; v < 3; v++) {
        for (const m of arrs[v]) {
          m.count = cnt[v];
          m.instanceMatrix.clearUpdateRanges();
          if (cnt[v]) m.instanceMatrix.addUpdateRange(0, cnt[v] * 16);
          m.instanceMatrix.needsUpdate = true;
        }
      }
    }
  };
}

// 먼 숲 판자(v3.59, 최고·높음): 섬 밖 먼 산줄기에 나무를 엇갈린 판으로 세운다(v3.82: 세 장 앞뒤, 나무 하나에 삼각형 12개).
// 판 그림은 불러올 때 먼 나무 모형(_far)을 옆에서 한 번 찍어 만든다. 빛 없이 바탕색만 찍고, 빛은 장면에서 받는다.
const FAR_KINDS = { band: ['Pine_4', 'Pine_5', 'CommonTree_3', 'CommonTree_5'], ash: ['DeadTree_1', 'Pine_5'], storm: ['DeadTree_2', 'Pine_4'], moonlit: ['TwistedTree_1', 'CommonTree_3'] };
function bakeBillboard(renderer, name) {
  const parts = natModel(name + '_far');
  if (!parts) return null;
  const M = natMaterials();
  const sc = new THREE.Scene();
  const box = new THREE.Box3();
  const tmpMats = [];
  for (const [k, g] of Object.entries(parts)) {
    const src = M[k] || {};
    const b = new THREE.MeshBasicMaterial({ map: src.map || null, color: src.color ? src.color.clone() : new THREE.Color(1, 1, 1), alphaTest: src.map ? 0.45 : 0, side: THREE.DoubleSide });
    tmpMats.push(b);
    sc.add(new THREE.Mesh(g, b));
    if (!g.boundingBox) g.computeBoundingBox();
    box.union(g.boundingBox);
  }
  const cx = (box.min.x + box.max.x) / 2;
  const hw = Math.max((box.max.x - box.min.x) / 2, (box.max.z - box.min.z) / 2, (box.max.y - box.min.y) / 4) * 1.02;
  const cam = new THREE.OrthographicCamera(-hw, hw, 2 * hw, -2 * hw, 0.1, 400);
  cam.position.set(cx, box.min.y + 2 * hw, (box.min.z + box.max.z) / 2 + 200);
  cam.lookAt(cx, box.min.y + 2 * hw, (box.min.z + box.max.z) / 2);
  const rt = new THREE.WebGLRenderTarget(256, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const prevT = renderer.getRenderTarget();
  const prevC = renderer.getClearColor(new THREE.Color());
  const prevA = renderer.getClearAlpha();
  const prevSh = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x3a4630, 0); // 잎 가장자리가 검게 번지지 않게 비슷한 빛깔로 비운다
  renderer.clear();
  renderer.render(sc, cam);
  renderer.setRenderTarget(prevT);
  renderer.setClearColor(prevC, prevA);
  renderer.shadowMap.autoUpdate = prevSh;
  for (const m of tmpMats) m.dispose();
  // 엇갈린 판 세 장. 법선은 위쪽으로 기울여 해가 높을 때 수관처럼 밝게 받는다
  const w = 2 * hw;
  const h = 4 * hw;
  const a = new THREE.PlaneGeometry(w, h);
  a.translate(cx, box.min.y + h / 2, 0);
  // v3.82: 판 세 장(60°씩)이라 옆에서 봐도 얇은 선이 안 남는다. 뒷면은 감김을 뒤집은 복사본으로 따로 둔다
  // (DoubleSide는 뒷면 법선을 아래로 뒤집어 반쪽이 시커멓게 보였다)
  const back = a.clone();
  const ix = back.index.array;
  for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  const bn = back.attributes.normal;
  for (let i = 0; i < bn.count; i++) bn.setZ(i, -bn.getZ(i));
  const planes = [];
  for (let k = 0; k < 3; k++) for (const g of [a, back]) { const c = g.clone(); c.rotateY((k * Math.PI) / 3); planes.push(c); }
  const geo = merge(planes);
  const nor = geo.attributes.normal;
  for (let i = 0; i < nor.count; i++) nor.setXYZ(i, nor.getX(i) * 0.35, 0.94, nor.getZ(i) * 0.35);
  // 찍은 바탕색은 그늘 없는 잎빛이라 실제 숲보다 밝다. 숲 속 그늘만큼 눌러 준다
  const mat = new THREE.MeshLambertMaterial({ map: rt.texture, color: new THREE.Color(0.55, 0.58, 0.55), alphaTest: 0.4 });
  return { geo, mat };
}
function farForest(scene, renderer, region, tier, O) {
  const kinds = FAR_KINDS[forestMix(region.id, null, false)] || FAR_KINDS.band;
  const boards = kinds.map((k) => bakeBillboard(renderer, k));
  const lists = kinds.map(() => []);
  const RF = rng(hashStr(region.id) + 5150);
  const FS = tier.farForest;
  const end = O.z0 + O.step * O.n;
  for (let z = O.z0 + FS; z < end - FS; z += FS) {
    for (let x = O.x0 + FS; x < O.x0 + O.step * O.n - FS; x += FS) {
      const px = x + (RF() - 0.5) * FS * 0.9;
      const pz = z + (RF() - 0.5) * FS * 0.9;
      const r = RF();
      const ki = Math.floor(RF() * kinds.length);
      const s0 = RF();
      if (O.inside(px, pz)) continue;
      const g = O.sample(px, pz);
      if (!g || g.h < 3 || g.ny < 0.72) continue; // 바닷가·바위 벽은 비운다(v3.71: 0.85 → 0.72, 비탈에도 숲)
      // 숲과 빈 풀밭이 덩어리로 갈리게: 느린 물결 두 개를 곱한 밀도
      const dens = 0.5 + 0.5 * Math.sin(px * 0.011 + Math.sin(pz * 0.013) * 2.2) * Math.cos(pz * 0.009 - Math.sin(px * 0.008) * 1.8);
      if (r > 0.3 + dens * 1.2) continue; // v3.82: 0.15+1.1 → 0.3+1.2, 성긴 언덕을 숲 덩어리로
      if (g.h > 48 && r < smoothstep(48, 80, g.h) + 0.15) continue; // 높은 능선 위로는 드물게
      const fam = kinds[ki].split('_')[0];
      // v3.82: 나무마다 빛깔을 달리(밝기 0.5~1.6, 누런 초록~푸른 초록, 활엽수는 밝고 따뜻하게), 큰 무리 단위로도 한 번 더 갈린다
      const hv = (Math.sin(px * 12.9898 + pz * 78.233) * 43758.5453) % 1;
      const h1 = Math.abs(hv), h2 = Math.abs((hv * 7.13) % 1);
      const grove = 0.5 + 0.5 * Math.sin(px * 0.031 + 1.7) * Math.sin(pz * 0.027 - 0.6);
      const broad = fam === 'CommonTree' || fam === 'TwistedTree';
      // 침엽수는 세 갈래로 나눈다: 검푸른 가문비(35%) · 보통 · 누런 소나무(25%)
      const cone = broad ? 0 : h2 < 0.35 ? -1 : h2 > 0.75 ? 1 : 0;
      const lum = (broad ? 0.95 : 0.66 + cone * 0.16) + h1 * 0.6 + (grove - 0.5) * 0.36;
      const warm = (h2 - 0.5) * 0.6 + (grove - 0.5) * 0.4 + (broad ? 0.25 : -0.1 + cone * 0.28);
      lists[ki].push({ x: px, y: g.h - 0.8, z: pz, ry: s0 * 6.28, s: (1.0 + s0 * 0.5) * TREE_SCALE[fam], c: [lum * (1 + warm), lum * (1 + warm * 0.25), lum * (1 - warm * 1.5)] });
    }
  }
  let n = 0;
  boards.forEach((bd, i) => {
    if (!bd || !lists[i].length) return;
    const m = instanced(scene, bd.geo, bd.mat, lists[i], { shadow: false });
    m.receiveShadow = false;
    const col = new THREE.Color();
    lists[i].forEach((t, j) => m.setColorAt(j, col.setRGB(t.c[0], t.c[1], t.c[2])));
    m.instanceColor.needsUpdate = true;
    n += lists[i].length;
  });
  return n;
}
