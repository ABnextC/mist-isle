// 실사 채집물(2026-12-27, REAL일 때만): 스캔 모형으로 바꿀 수 있는 것은 스캔으로, 스캔이 없는 버섯·갈대·해초·물고기는 촘촘히 새로 짠다.
// 조각 형식은 nodes.js와 같다({ geo, mat, when, shrink, leaves }).

import * as THREE from 'three';
import { natModel } from '../gfx/natkit.js';
import { rng, P, xf, merge, lathe, prep, n3, taperTube } from './build.js';
import { rockModel, realRocks } from './rockkit.js';
import { addScan, scanReady } from './realkit.js';

// 스캔 조각 모으기: 재질마다 한 덩이
function collect(fill, when = 'both', shrink = undefined) {
  const by = {};
  fill((m, g) => (by[m] ||= []).push(g));
  return Object.entries(by).map(([mat, list]) => ({ geo: merge(list), mat, when, ...(shrink ? { shrink } : {}) }));
}
function rockPile(seed, mats, main, s, shrink, extra = 3) {
  const R = rng(seed);
  const list = [];
  const put = (name, t) => {
    for (const g of Object.values(rockModel(name))) list.push(xf(prep(g.toNonIndexed()), t));
  };
  put(main, { y: -0.08, ry: R() * 6, s });
  for (let i = 0; i < extra; i++) {
    const a = R() * Math.PI * 2;
    put(main === 'boulder_b' ? 'boulder_b_far' : main, { x: Math.cos(a) * s * 1.05, z: Math.sin(a) * s * 1.05, y: -0.04, ry: R() * 6, s: 0.2 + R() * 0.2 });
  }
  return [{ geo: merge(list), mat: mats, when: 'both', shrink }];
}

// 버섯: 갓은 살짝 우그러지고 가장자리가 얇게 말리며, 아랫면에 주름살이 한 장씩 서 있다. 대에는 턱받이와 밑동 혹이 있다
export function realMushrooms(seed, { n = 8, spread = 0.42, scale = 1 } = {}) {
  const R = rng(seed);
  const parts = [];
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2;
    const d = Math.sqrt(R()) * spread;
    const age = 0.35 + R() * 0.65; // 어릴수록 갓이 오므라든다
    const h = 0.11 + age * 0.09;
    const r = 0.05 + age * 0.09;
    const dome = 0.075 * (1.35 - age * 0.75);
    const base = new THREE.Color().setHSL(0.055 + R() * 0.02, 0.6 + R() * 0.2, 0.1 + R() * 0.07);
    const pale = new THREE.Color(0x9a7a4c);
    const SEG = 40;
    const RING = 12;
    const cap = new THREE.PlaneGeometry(1, 1, SEG, RING);
    const p = cap.attributes.position;
    const col = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let k = 0; k < p.count; k++) {
      const u = (k % (SEG + 1)) / SEG;
      const v = Math.floor(k / (SEG + 1)) / RING;
      const th = (k % (SEG + 1) === SEG ? 0 : u) * Math.PI * 2;
      const wob = 1 + (n3(Math.cos(th) * 1.3 + seed, Math.sin(th) * 1.3, i * 3.7) - 0.5) * 0.22 * v;
      const rr = r * Math.sin(v * Math.PI * 0.52) * wob;
      const lip = Math.max(0, v - 0.86) * 0.14;
      p.setXYZ(k, Math.cos(th) * rr, h + dome * Math.cos(v * Math.PI * 0.5) - lip + (n3(Math.cos(th) * v * 5, i, Math.sin(th) * v * 5) - 0.5) * 0.006, Math.sin(th) * rr);
      // 가운데가 짙고 가장자리로 옅어지며, 잔 비늘과 방사 결이 있다
      const fib = 0.86 + 0.28 * n3(th * 14, v * 2.5, i + 9);
      const fleck = n3(Math.cos(th) * v * 22, i * 2, Math.sin(th) * v * 22) > 0.66 ? 1.35 : 1;
      c.copy(base).lerp(pale, v ** 3 * 0.55).multiplyScalar(fib * fleck * (0.75 + 0.3 * v));
      col.set([c.r, c.g, c.b], k * 3);
    }
    cap.setAttribute('color', new THREE.BufferAttribute(col, 3));
    cap.computeVertexNormals();
    const bits = [prep(cap)];
    // 주름살: 가운데로 갈수록 좁아지는 얇은 판
    const G = 34;
    const gp = [];
    const gc = [];
    for (let k = 0; k < G; k++) {
      const th = (k / G) * Math.PI * 2;
      const q = (rr, y) => [Math.cos(th) * rr, y, Math.sin(th) * rr];
      const r0 = r * 0.14;
      const r1 = r * 0.94;
      const A = q(r0, h + dome * 0.45);
      const B = q(r1, h - 0.004);
      const C = q(r * 0.6, h - 0.012);
      const D = q(r0, h + 0.004);
      gp.push(...A, ...C, ...B, ...A, ...D, ...C);
      for (let z = 0; z < 6; z++) gc.push(...(z % 3 === 1 ? [0.62, 0.5, 0.36] : [0.42, 0.32, 0.22]));
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
    gg.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3));
    gg.computeVertexNormals();
    bits.push(prep(gg));
    const w = 0.011 + age * 0.008;
    const stem = lathe([[0, -0.03], [w * 1.7, -0.025], [w * 1.9, 0.0], [w * 1.45, 0.02], [w * 1.05, h * 0.4], [w, h * 0.66], [w * 1.55, h * 0.68], [w * 1.5, h * 0.7], [w * 0.95, h * 0.72], [w * 1.15, h + dome * 0.4]], 16, 0xffffff);
    const sp = stem.attributes.position;
    const sc = stem.attributes.color;
    for (let k = 0; k < sp.count; k++) {
      const th = Math.atan2(sp.getZ(k), sp.getX(k));
      const f = (0.72 + 0.3 * n3(th * 6, sp.getY(k) * 26, i)) * (0.72 + 0.28 * Math.min(1, Math.max(0, sp.getY(k) / 0.05)));
      sc.setXYZ(k, 0.55 * f, 0.44 * f, 0.3 * f);
    }
    bits.push(stem);
    const tilt = (R() - 0.5) * 0.45;
    parts.push(xf(merge(bits), { s: (0.8 + R() * 0.7) * scale, rz: tilt, rx: (R() - 0.5) * 0.4, ry: R() * 6, x: Math.cos(a) * d, z: Math.sin(a) * d }));
  }
  return merge(parts);
}

// 잎 한 장: 가운데 골이 접히고 끝으로 갈수록 비틀리며 휜다
export function blade(R, { x, z, h, w, bend, yaw, c0, c1, segs = 7, fold = 0.35, twist = 0.6, ruffle = 0 }) {
  const g = new THREE.PlaneGeometry(1, 1, 2, segs);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const a = new THREE.Color(c0);
  const b = new THREE.Color(c1);
  const c = new THREE.Color();
  const tw = (R() - 0.5) * twist * 2;
  const ph = R() * 6;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5;
    const e = p.getX(i) * 2;
    const ww = w * 0.5 * Math.min(1, 0.55 + t * 2.2) * (1 - t ** 3 * 0.97);
    const an = tw * t;
    const off = e * ww;
    const cup = Math.abs(e) * ww * fold + (ruffle ? Math.sin(t * 22 + ph + e) * ruffle * Math.abs(e) : 0);
    const drop = bend * t * t * h;
    p.setXYZ(i, off * Math.cos(an) - cup * Math.sin(an), h * t * (1 - bend * t * 0.35), drop + off * Math.sin(an) + cup * Math.cos(an));
    c.copy(a).lerp(b, t ** 1.4).multiplyScalar(e === 0 ? 1.18 : 0.92 + R() * 0.12);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return xf(prep(g), { ry: yaw, x, z });
}

export function realReeds(seed, { n = 90, head = 0x4a2d18, dry = 0.3, flower = null } = {}) {
  const R = rng(seed);
  const parts = [];
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2;
    const d = Math.sqrt(R()) * 0.75;
    const old = R() < dry;
    parts.push(blade(R, { x: Math.cos(a) * d, z: Math.sin(a) * d, h: 0.9 + R() * 1.15, w: 0.02 + R() * 0.016, bend: 0.1 + R() * 0.55, yaw: R() * 6.28, c0: old ? 0x6a5a30 : 0x2a4418, c1: old ? 0xb39a5c : 0x7a9048 }));
  }
  for (let i = 0; i < 12; i++) {
    const a = R() * Math.PI * 2;
    const d = Math.sqrt(R()) * 0.6;
    const h = 1.4 + R() * 0.65;
    const t = { x: Math.cos(a) * d, z: Math.sin(a) * d, rz: (R() - 0.5) * 0.16, rx: (R() - 0.5) * 0.16 };
    const bits = [P(new THREE.CylinderGeometry(0.004, 0.008, h, 7), 0x76803c, { y: h / 2 })];
    if (flower != null) {
      for (let k = 0; k < 5; k++) {
        const pa = (k / 5) * 6.283;
        bits.push(P(new THREE.CircleGeometry(0.022, 7), flower, { x: Math.cos(pa) * 0.018, y: h, z: Math.sin(pa) * 0.018, rx: -1.2, order: 'YXZ', ry: -pa + Math.PI / 2 }));
      }
    } else {
      // 부들 이삭: 잔털이 난 갈색 방망이와 뾰족한 수꽃대
      const hd = lathe([[0.004, -0.11], [0.019, -0.1], [0.023, -0.05], [0.0235, 0.04], [0.02, 0.09], [0.006, 0.105], [0.0045, 0.2], [0, 0.23]], 14, head);
      const hp = hd.attributes.position;
      const hc = hd.attributes.color;
      for (let k = 0; k < hp.count; k++) {
        const f = 0.7 + 0.6 * n3(hp.getX(k) * 160, hp.getY(k) * 90, hp.getZ(k) * 160 + i);
        hc.setXYZ(k, hc.getX(k) * f, hc.getY(k) * f, hc.getZ(k) * f);
      }
      bits.push(xf(hd, { y: h - 0.05 }));
    }
    parts.push(xf(merge(bits), t));
  }
  return [{ geo: merge(parts), mat: 'reed', when: 'both', shrink: 0.3 }];
}

function realBerry(seed) {
  const R = rng(seed);
  const bush = natModel('RBush');
  if (!bush) return null;
  const g0 = Object.values(bush)[0];
  g0.computeBoundingBox();
  const s = 1.15 / (g0.boundingBox.max.y - Math.max(0, g0.boundingBox.min.y));
  const out = Object.entries(bush).map(([k, g]) => ({ geo: g.clone().scale(s, s, s), mat: k.startsWith('leaf') ? 'nk_leafBerry' : 'nk_barkBerry', when: 'both', shrink: 0.85, leaves: k.startsWith('leaf') ? 'nk_leafBerry' : null }));
  // 열매: 잎이 실제로 있는 자리 가까이에 송이로 단다. 알마다 꽃받침 자국이 있다
  const leaf = out.find((o) => o.leaves) || out[0];
  const p = leaf.geo.attributes.position;
  const berries = [];
  const col = new THREE.Color();
  for (let i = 0; i < 26; i++) {
    const k = Math.floor(R() * p.count);
    const [x, y, z] = [p.getX(k) * 1.02, p.getY(k), p.getZ(k) * 1.02];
    if (y < 0.2) continue;
    for (let b = 0; b < 5; b++) {
      col.setHSL(0.98 + R() * 0.03, 0.82, 0.2 + R() * 0.12);
      const r = 0.014 + R() * 0.006;
      const t = { x: x + (R() - 0.5) * 0.06, y: y - R() * 0.06, z: z + (R() - 0.5) * 0.06 };
      berries.push(P(new THREE.SphereGeometry(r, 9, 6), col.getHex(), t));
      berries.push(P(new THREE.CircleGeometry(r * 0.4, 5), 0x2a1208, { ...t, y: t.y - r * 1.0, rx: Math.PI / 2 }));
    }
  }
  return [...out, { geo: merge(berries), mat: 'berry', when: 'live' }];
}

// 자작나무(펜둘라): 줄기는 곧고 희며, 큰 가지는 비스듬히 오르다 끝이 늘어진다. 잔가지는 짙은 갈색이고 잎은 세모꼴 한 장씩이다.
// far: 잎을 크게·적게, 줄기 면을 줄인 먼 판
function realBirch(seed, far) {
  const R = rng(seed);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const H = 8.2 + R() * 1.8;
  const N = far ? 7 : 26;
  const lean = V((R() - 0.5) * 0.7, 0, (R() - 0.5) * 0.7);
  const ph = R() * 6;
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    pts.push(V(lean.x * t * t + Math.sin(t * 7 + ph) * 0.07 * t, -0.35 + t * (H + 0.35), lean.z * t * t + Math.cos(t * 6 + ph) * 0.07 * t));
  }
  const rad = pts.map((p, i) => 0.165 * (1 - (i / N) * 0.93) + 0.09 * Math.exp(-Math.max(0, p.y) * 5));
  const wood = [taperTube(pts, rad, { radial: far ? 6 : 18, vScale: 2 })];
  const pos = [];
  const nor = [];
  const col = [];
  const twigs = [];
  const c = new THREE.Color();
  const mid = V(0, H * 0.62, 0);
  const X = V(0, 0, 0), Y = V(0, 0, 0), Z = V(0, 0, 0), P0 = V(0, 0, 0);
  // 잎 한 장: 가운데 골이 접힌 네모꼴(뾰족한 끝이 아래로)
  const leaf = (q, size) => {
    const yaw = R() * 6.283;
    const droop = 0.5 + R() * 0.9;
    Y.set(Math.cos(yaw) * Math.cos(droop), -Math.sin(droop), Math.sin(yaw) * Math.cos(droop));
    X.set(-Math.sin(yaw), (R() - 0.5) * 0.7, Math.cos(yaw)).normalize();
    Z.crossVectors(X, Y).normalize();
    const A = P0.copy(q).clone();
    const B = A.clone().addScaledVector(Y, size * 0.38).addScaledVector(X, size * 0.4).addScaledVector(Z, size * 0.1);
    const C = A.clone().addScaledVector(Y, size);
    const D = A.clone().addScaledVector(Y, size * 0.38).addScaledVector(X, -size * 0.4).addScaledVector(Z, size * 0.1);
    const out = q.clone().sub(mid).normalize();
    const depth = Math.min(1, Math.hypot(q.x, q.z) / 1.7);
    const n = Z.clone().multiplyScalar(Z.dot(out) < 0 ? -0.6 : 0.6).add(out).normalize();
    c.setHSL(0.215 + R() * 0.05 - (R() < 0.05 ? 0.07 : 0), 0.44 + R() * 0.14, (0.33 + R() * 0.13) * (0.7 + 0.3 * depth));
    for (const v of [A, B, C, A, C, D]) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b); }
  };
  const nb = 26;
  for (let b = 0; b < nb; b++) {
    const t = 0.27 + (b / nb) * 0.7;
    const i = Math.min(N - 1, Math.floor(t * N));
    const o = pts[i].clone().lerp(pts[i + 1], t * N - i);
    const yaw = b * 2.4 + R() * 0.7;
    const L = (0.7 + 1.75 * Math.sin(Math.PI * Math.min(1, (1 - t) * 1.25 + 0.08)) ** 0.8) * (0.8 + R() * 0.4);
    const bp = [];
    for (let k = 0; k <= 8; k++) {
      const u = k / 8;
      bp.push(V(o.x + Math.cos(yaw + u * 0.3) * L * u * 0.85, o.y + L * (1.25 * u - 0.7 * u * u), o.z + Math.sin(yaw + u * 0.3) * L * u * 0.85));
    }
    const r0 = Math.min(rad[i] * 0.5, 0.045);
    if (!far || b % 3 === 0) wood.push(taperTube(bp, bp.map((_, k) => r0 * (1 - (k / 8) * 0.85)), { radial: far ? 3 : 7, vScale: 2 }));
    const nt = far ? 8 : 30;
    for (let k = 0; k < nt; k++) {
      const u = 0.22 + 0.78 * ((k + R()) / nt);
      const j = Math.min(7, Math.floor(u * 8));
      const q = bp[j].clone().lerp(bp[j + 1], u * 8 - j);
      const ty = yaw + (R() - 0.5) * 3.4;
      const tl = 0.35 + R() * 0.6;
      const rise = R() * 0.9;
      const tp = [0, 1, 2, 3, 4].map((e) => V(q.x + Math.cos(ty) * tl * 0.75 * Math.sqrt(e / 4), q.y + tl * (rise * (e / 4) - 0.8 * (e / 4) ** 2), q.z + Math.sin(ty) * tl * 0.75 * Math.sqrt(e / 4)));
      if (!far) twigs.push(taperTube(tp, [0.006, 0.005, 0.004, 0.003, 0.0015], { radial: 3, color: 0x3a2416 }));
      const nl = far ? 5 : 18;
      for (let m = 0; m < nl; m++) {
        const e = Math.min(3.999, (0.12 + 0.88 * (m / nl)) * 4);
        const lp = tp[Math.floor(e)].clone().lerp(tp[Math.floor(e) + 1], e % 1);
        const sc = far ? 0.3 : 0.11;
        lp.set(lp.x + (R() - 0.5) * sc, lp.y + (R() - 0.5) * sc, lp.z + (R() - 0.5) * sc);
        leaf(lp, (far ? 0.27 : 0.085) * (0.8 + R() * 0.45));
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return [{ geo: merge(wood), mat: 'birch', when: 'live' }, { geo: merge([prep(g), ...twigs]), mat: 'birchLeaf', when: 'live' }];
}

// 바닷말 한 가닥: 바위 위에서 흘러내려 바닥에 눕는다. 가장자리가 물결치고 군데군데 공기주머니가 있다
function kelp(R) {
  const a0 = Math.floor(R() * 4) * 1.7 + (R() - 0.5) * 1.5; // 몇 갈래로 쏠려 바위 결이 드러난다
  const len = 0.35 + R() * 0.75;
  const top = 0.13 + R() * 0.09;
  const x0 = (R() - 0.5) * 0.3;
  const z0 = (R() - 0.5) * 0.3;
  const w = 0.016 + R() * 0.02;
  const N = 16;
  const base = new THREE.Color(R() < 0.5 ? 0x4a3a10 : 0x3a3c12);
  const tip = new THREE.Color(R() < 0.5 ? 0x7a5f1c : 0x5a5a1e);
  const pos = [];
  const col = [];
  const idx = [];
  const c = new THREE.Color();
  const ph = R() * 6;
  const wig = 0.25 + R() * 0.5;
  const bits = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const r = 0.06 + t * len;
    const a = a0 + Math.sin(t * 5 + ph) * wig * t * 0.5;
    const y = 0.015 + top / (1 + (r / 0.34) ** 5) + 0.007 * Math.sin(t * 17 + ph);
    const ww = w * (0.45 + 1.1 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.1)));
    for (let k = -1; k <= 1; k++) {
      pos.push(x0 + Math.cos(a) * r - Math.sin(a) * ww * k, y + (k ? Math.sin(t * 26 + ph + k * 1.3) * 0.009 : 0.004), z0 + Math.sin(a) * r + Math.cos(a) * ww * k);
      c.copy(base).lerp(tip, t).multiplyScalar((k ? 0.85 : 1.2) * (0.8 + R() * 0.3));
      col.push(c.r, c.g, c.b);
    }
    if (i < N) for (let k = 0; k < 2; k++) { const q = i * 3 + k; idx.push(q, q + 1, q + 3, q + 1, q + 4, q + 3); }
    if (i > 4 && R() < 0.16) bits.push(P(new THREE.SphereGeometry(0.005 + R() * 0.004, 7, 5), 0x7a6420, { x: x0 + Math.cos(a) * r, y: y + 0.006, z: z0 + Math.sin(a) * r }));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return [prep(g), ...bits];
}

function realSeaweed(seed) {
  const R = rng(seed);
  const rock = rockPile(seed, 'wetRock', 'rock_b', 0.5, undefined, 3);
  const strips = [];
  for (let i = 0; i < 46; i++) strips.push(...kelp(R));
  return [{ ...rock[0], shrink: undefined }, { geo: merge(strips), mat: 'seaweed', when: 'live' }];
}

// 물고기: 옆으로 납작한 유선형 몸, 등은 짙고 배는 희며, 지느러미 다섯과 갈라진 꼬리
export function fishBody(L, { back = 0x3c4a50, belly = 0xe2e6e2, spots = 0 } = {}) {
  const N = 18;
  const K = 14;
  const pos = [];
  const col = [];
  const idx = [];
  const A = new THREE.Color(back);
  const B = new THREE.Color(belly);
  const c = new THREE.Color();
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const hh = L * (0.135 * Math.sin(Math.PI * Math.min(1, t * 1.02) ** 0.62) + 0.022 * t);
    for (let k = 0; k <= K; k++) {
      const a = (k / K) * Math.PI * 2;
      const sy = Math.sin(a);
      pos.push(L * (0.5 - t), sy * hh, Math.cos(a) * hh * 0.52);
      c.copy(B).lerp(A, THREE.MathUtils.smoothstep(sy, -0.25, 0.65));
      const scale = 0.9 + 0.18 * (((i * 2 + k) % 2) ? 1 : 0);
      const dot = spots && n3(i * 1.7, k * 1.3, 4) > 0.62 && sy > -0.1 ? 0.45 : 1;
      col.push(c.r * scale * dot, c.g * scale * dot, c.b * scale * dot);
      if (i < N && k < K) {
        const q = i * (K + 1) + k;
        idx.push(q, q + 1, q + K + 1, q + 1, q + K + 2, q + K + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const fin = (pts) => {
    const f = new THREE.BufferGeometry();
    const v = [];
    for (let i = 1; i < pts.length - 1; i++) for (const q of [pts[0], pts[i], pts[i + 1], pts[0], pts[i + 1], pts[i]]) v.push(...q.map((e) => e * L));
    f.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    f.computeVertexNormals();
    return prep(f, back);
  };
  const eye = [-1, 1].map((s) => P(new THREE.SphereGeometry(L * 0.014, 8, 6), 0x0a0a0a, { x: L * 0.41, y: L * 0.022, z: s * L * 0.043 }));
  return merge([prep(g), ...eye,
    fin([[-0.46, 0, 0], [-0.64, 0.14, 0], [-0.58, 0.01, 0], [-0.64, -0.13, 0]]),
    fin([[0.12, 0.115, 0], [0.02, 0.2, 0], [-0.14, 0.1, 0]]), fin([[-0.24, 0.07, 0], [-0.31, 0.11, 0], [-0.34, 0.05, 0]]),
    fin([[-0.12, -0.1, 0], [-0.22, -0.16, 0], [-0.28, -0.06, 0]]),
    fin([[0.24, -0.04, 0.05], [0.12, -0.1, 0.13], [0.12, -0.05, 0.07]]), fin([[0.24, -0.04, -0.05], [0.12, -0.1, -0.13], [0.12, -0.05, -0.07]])]);
}
function realFish(old, seed, { n = 4, len = 0.36, ...o } = {}) {
  const R = rng(seed);
  const list = [];
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2;
    const d = 0.25 + R() * 0.7;
    list.push(xf(fishBody(len * (0.8 + R() * 0.4), o), { ry: a + Math.PI / 2 + (R() - 0.5), x: Math.cos(a) * d, y: -0.03, z: Math.sin(a) * d }));
  }
  return [old[0], { geo: merge(list), mat: 'fishReal', when: 'live', float: true }];
}

export function realNodes(base, far) {
  const out = { ...base };
  if (scanReady()) {
    const [stumpA, stumpB] = ['stump_a', 'stump_b'].map((k) => collect((m) => addScan(m, k, { s: 0.8, y: -0.05 }), 'empty'));
    for (const t of ['node_oak', 'node_pine', 'node_ironwood']) out[t] = base[t].map((v, i) => [...v.filter((x) => x.when !== 'empty'), ...(i % 2 ? stumpB : stumpA)]);
    out.node_driftwood = [0, 1, 2].map((i) => collect((add) => {
      addScan(add, 'drift_a', { ry: i * 2, y: -0.12, s: 0.85 });
      addScan(add, 'drift_b', { x: 0.3 - i * 0.2, z: 0.55, y: 0.12, ry: 0.5 + i, s: 0.9 }, { rz: Math.PI / 2, x: 0.9 });
      if (i) addScan(add, 'drift_b', { x: -0.2, z: -0.5, y: 0.1, ry: -0.7 - i, s: 0.65 }, { rz: Math.PI / 2, x: 0.9 });
    }, 'both', 0.4));
  }
  // 자작나무: 곧은 흰 줄기 하나에 늘어진 잔가지, 잎은 한 장씩
  const cut = base.node_birch.map((v) => v.filter((x) => x.when === 'empty'));
  out.node_birch = [101, 202, 303].map((q, i) => [...realBirch(q, far), ...cut[i]]);
  if (realRocks()) {
    out.node_copper = [rockPile(21, 'oreCopper', 'boulder_b', 1.15, 0.6), rockPile(23, 'oreCopper', 'boulder_b', 1.0, 0.6)];
    out.node_iron = [rockPile(91, 'oreIron', 'boulder_b', 1.3, 0.6), rockPile(95, 'oreIron', 'boulder_b', 1.15, 0.6)];
    out.node_salt = [rockPile(161, 'saltRock', 'rock_b', 0.62, 0.45, 5), rockPile(162, 'saltRock', 'rock_b', 0.58, 0.45, 5)];
    out.node_seaweed = [realSeaweed(61), realSeaweed(62)];
  }
  const mush = (s) => [{ geo: realMushrooms(s, { n: 9 }), mat: 'mushroom', when: 'both', shrink: 0.35 }];
  out.node_mushroom = [mush(71), mush(72)];
  out.node_reed = [realReeds(41), realReeds(42)];
  out.node_flax = [realReeds(201, { dry: 0.15, flower: 0x6a86d0 }), realReeds(202, { dry: 0.15, flower: 0x7a92dc })];
  out.node_mistsilk = [realReeds(211, { dry: 0.6, head: 0xcfd6e0 }), realReeds(212, { dry: 0.6, head: 0xdde2ea })];
  const b = [realBerry(51), realBerry(52)];
  if (b[0]) out.node_berry = b;
  const moon = natModel('RMoon');
  if (moon) {
    const g = Object.values(moon)[0];
    const mk = (mat) => [0, 1.9].map((ry) => [{ geo: g.clone().rotateY(ry), mat, when: 'both', shrink: 0.5, leaves: 'nk_leafRmoon' }]);
    out.node_moonherb = mk('moonBloom');
    out.node_frostflower = mk('frostBloom');
  }
  out.node_fish = [realFish(base.node_fish[0], 111), realFish(base.node_fish[1], 112, { n: 5, len: 0.3 })];
  out.node_fish_trout = [realFish(base.node_fish_trout[0], 131, { n: 3, len: 0.48, back: 0x5a4a2c, belly: 0xd9c8a0, spots: 1 })];
  // 거리 단계: 촘촘한 새 모형은 가까이만, 멀리는 예전 가벼운 모형(나무는 먼 판)
  for (const [type, vs] of Object.entries(out)) {
    if (vs === base[type]) continue;
    const treeFar = type === 'node_birch' && !far;
    const R0 = treeFar ? 48 : 38;
    out[type] = vs.map((parts, i) => {
      const lo = treeFar ? realBirch([101, 202, 303][i], true) : base[type][i % base[type].length].filter((x) => !parts.includes(x));
      const keep = parts.filter((x) => base[type][i % base[type].length].includes(x));
      return [...keep, ...parts.filter((x) => !keep.includes(x)).map((x) => ({ ...x, near: R0 })), ...lo.map((x) => ({ ...x, from: R0 }))];
    });
  }
  return out;
}
