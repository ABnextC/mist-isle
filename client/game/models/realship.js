// 실사 배(2026-12-27, REAL일 때만): 겹쳐 붙인 판자 선체, 늑골, 못, 갑판, 돛과 밧줄을 낱낱이 짠다.
// 좌표는 town.js의 예전 배와 같다. x가 길이(뱃머리 +x), 바닥 용골이 y=0 언저리.

import * as THREE from 'three';
import { rng, P, prep, xf, taperTube, bentPath } from './build.js';
import { addScan } from './realkit.js';

const V3 = THREE.Vector3;
const V = (x, y, z) => new V3(x, y, z);
const mix = (a, b, t) => a + (b - a) * t;
const OLD = [0.86, 0.84, 0.8]; // 바닷바람에 센 나무

// 판자 하나: 자리마다 아랫변 A, 윗변 B, 바깥 방향 n. t0·t1은 아랫변·윗변 두께. 결은 길이를 따라 흐른다
function board(st, { t0 = 0.05, t1 = 0.05, tone = 1, tint = OLD, uvAt = 0 }) {
  const pos = [], nor = [], uv = [], col = [], idx = [];
  let s = 0;
  const rows = st.map((q, i) => {
    if (i) s += q.A.distanceTo(st[i - 1].A);
    const w = q.B.clone().sub(q.A);
    const W = w.length();
    w.normalize();
    const c = Math.min(0.012, W * 0.12, t0 * 0.3);
    const at = (a, n) => q.A.clone().addScaledVector(w, a).addScaledVector(q.n, n);
    const n1 = w.clone().add(q.n).normalize();
    const n0 = q.n.clone().sub(w).normalize();
    return { s, ring: [
      [at(0, 0), w.clone().negate(), 0, 0.7], [at(0, t0 - c), w.clone().negate(), t0, 0.7], [at(0, t0 - c), n0, t0, 1.15], [at(c, t0), n0, t0 + c, 1.15], [at(c, t0), q.n, t0 + c, 1], [at(W - c, t1), q.n, t0 + W - c, 1],
      [at(W - c, t1), n1, t0 + W - c, 1.2], [at(W, t1 - c), n1, t0 + W, 1.2], [at(W, t1 - c), w, t0 + W, 0.8], [at(W, 0), w, t0 + W + t1, 0.7], [at(W, 0), q.n.clone().negate(), t0 + W + t1, 0.85], [at(0, 0), q.n.clone().negate(), t0 + 2 * W + t1, 0.85],
    ] };
  });
  const n = 12;
  rows.forEach((r, i) => {
    for (const [p, nn, across, k] of r.ring) { pos.push(p.x, p.y, p.z); nor.push(nn.x, nn.y, nn.z); uv.push(50 + uvAt * 3 + r.s, uvAt * 7 + across); for (const c of tint) col.push(c * tone * k); }
    if (i) for (let j = 0; j < n; j += 2) { const a = (i - 1) * n + j; const b = i * n + j; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  });
  for (const e of [0, rows.length - 1]) { // 마구리
    const o = pos.length / 3;
    const d = st[e].A.clone().sub(st[e ? e - 1 : 1].A).normalize();
    for (const j of [0, 1, 3, 5, 7, 9]) { const p = rows[e].ring[j][0]; pos.push(p.x, p.y, p.z); nor.push(d.x, d.y, d.z); uv.push(50 + uvAt + p.y * 0.3, uvAt + p.z); for (const c of tint) col.push(c * tone * 0.75); }
    for (let j = 1; j < 5; j++) idx.push(o, o + j, o + j + 1);
  }
  // 감긴 방향을 법선에 맞춘다
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]].map((k) => V(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]));
    const f = b.sub(a).cross(c.sub(a));
    const k = idx[i] * 3;
    if (f.x * nor[k] + f.y * nor[k + 1] + f.z * nor[k + 2] < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return prep(g);
}

// 두 점을 잇는 둥근 나무(돛대·활대)
function pole(a, b, r0, r1, seg = 20) {
  const d = b.clone().sub(a);
  const g = P(new THREE.CylinderGeometry(r1, r0, d.length(), seg, 1), 0xe0dcd4);
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1)));
  return g;
}
const line = (a, b, r = 0.014, sag = 0) => taperTube([0, 1, 2, 3, 4].map((i) => { const p = a.clone().lerp(b, i / 4); p.y -= sag * Math.sin((i / 4) * Math.PI); return p; }), new Array(5).fill(r), { radial: 6, vScale: 1 });

// 선체 곡면. u: -1 고물 ~ 1 뱃머리, v: 0 용골 ~ 1 뱃전
function hullShape(L, beam, depth) {
  const b = (u) => (beam / 2) * (u > 0 ? 1 - 0.97 * u ** 2.7 : 1 - 0.42 * (-u) ** 2.4);
  const top = (u) => depth * (0.95 + 0.2 * u * u + (u > 0 ? 0.13 * u ** 3 : 0.05 * -(u ** 3)));
  const bot = (u) => depth * (0.02 + (u > 0 ? 0.36 * u ** 6 : 0.12 * u ** 6));
  const at = (u, v, side) => {
    const th = v * Math.PI / 2;
    const full = 1 - Math.abs(u) ** 2.5 * 0.75;
    const z = b(u) * mix(v ** 1.15, Math.sin(th) ** 0.8, full);
    const y = mix(bot(u), top(u), mix(v, 1 - Math.cos(th) ** 1.1, full));
    const x = (u * L) / 2 + (u > 0 ? 0.13 * v * u ** 6 : -0.06 * v * u ** 6) * depth * 2;
    return V(x, y, side * z);
  };
  const normal = (u, v, side) => {
    const e = 0.004;
    const du = at(Math.min(1, u + e), v, side).sub(at(Math.max(-1, u - e), v, side));
    const dv = at(u, Math.min(1, v + e), side).sub(at(u, Math.max(0, v - e), side));
    const n = du.cross(dv).normalize();
    return n.z * side < 0 ? n.negate() : n;
  };
  return { at, normal, b, top, bot };
}

// 선체를 짠다. broken: 옆구리가 뜯긴 난파선
function buildHull(add, { L, beam, depth, K, ribs, thick, seed, broken = false, tint = OLD, mat = 'planksDark', nails = true }) {
  const R = rng(seed);
  const H = hullShape(L, beam, depth);
  const nail = new THREE.OctahedronGeometry(1, 0);
  nail.computeVertexNormals();
  const ribU = Array.from({ length: ribs }, (_, i) => mix(-0.9, 0.86, i / (ribs - 1)));
  for (const side of [-1, 1]) {
    for (let k = 0; k < K; k++) {
      const v0 = k / K;
      const v1 = (k + 1.12) / K; // 윗판자가 아랫판자를 조금 덮는다
      // 한 줄을 두세 장으로 나누고, 이음은 늑골 위에 둔다
      const cuts = [-1];
      let c = 1 + Math.floor(R() * (ribs * 0.45));
      while (c < ribs - 2) { cuts.push(ribU[c]); c += 3 + Math.floor(R() * ribs * 0.4); }
      cuts.push(1);
      for (let j = 0; j + 1 < cuts.length; j++) {
        let [a, b] = [cuts[j] + 0.0012, cuts[j + 1] - 0.0012];
        let jag = false;
        if (broken) {
          const mid = (a + b) / 2;
          const p = side > 0 && k > K * 0.35 ? 0.62 - Math.abs(mid) * 0.3 : k > K * 0.75 ? 0.3 : 0.05;
          if (R() < p) {
            if (R() < 0.45) continue;
            // 부러져 끝만 남은 판자
            if (R() < 0.5) b = mix(a, b, 0.25 + R() * 0.35); else a = mix(a, b, 0.4 + R() * 0.35);
            jag = true;
          }
        }
        const n = Math.max(3, Math.ceil(((b - a) * L) / 0.42));
        const st = [];
        const loose = broken && R() < 0.12 ? 0.05 + R() * 0.08 : 0; // 들뜬 판자
        for (let i = 0; i <= n; i++) {
          const u = mix(a, b, i / n);
          const nn = H.normal(u, Math.min(0.98, (v0 + v1) / 2), side);
          const up = loose * (i / n) ** 2;
          const A = H.at(u, v0, side).addScaledVector(nn, thick * 0.55 + up);
          const B = H.at(u, Math.min(1, v1), side).addScaledVector(nn, up);
          if (jag && (i === 0 || i === n)) A.lerp(B, 0.35 + R() * 0.4);
          st.push({ A, B, n: nn });
        }
        add(mat, board(st, { t0: thick, t1: thick * 0.75, tone: (0.72 + R() * 0.5) * (k < K * 0.3 ? 0.72 : 1), tint, uvAt: R() * 9 }));
        if (nails) for (const u of ribU) if (u > a && u < b) for (const f of [0.3, 0.72]) {
          const nn = H.normal(u, mix(v0, v1, f), side);
          const st0 = H.at(u, v0, side).addScaledVector(nn, thick * 1.55).lerp(H.at(u, Math.min(1, v1), side).addScaledVector(nn, thick * 0.75), f);
          add('iron', prep(xf(nail.clone(), { x: st0.x, y: st0.y, z: st0.z, s: 0.013 }), 0x8a6a54));
        }
      }
    }
    // 늑골: 안쪽에 세운 각재. 난파선은 위가 부러져 들쭉날쭉하다
    ribU.forEach((u) => {
      const end = broken ? (side > 0 ? 0.72 + R() * 0.36 : 0.95 + R() * 0.12) : 1;
      const st = [];
      const w = thick * 1.3;
      for (let i = 0; i <= 14; i++) {
        const v = Math.min(1, (i / 14) * end);
        const nn = H.normal(u, Math.max(0.03, v), side);
        const p = H.at(u, v, side).addScaledVector(nn, -thick * 0.1);
        if (end > 1 && i === 14) p.y += (end - 1) * depth;
        st.push({ A: p.clone().add(V(-w, 0, 0)), B: p.clone().add(V(w, 0, 0)), n: nn.negate() });
      }
      add(mat, board(st, { t0: thick * 2.2, t1: thick * 2.2, tone: 0.6 + R() * 0.25, tint, uvAt: R() * 9 }));
    });
    // 뱃전 덮개와 허리띠 각재
    for (const [v, w, t] of [[1, thick * 1.5, thick * 1.1], [0.8, thick * 1.1, thick * 1.2]]) {
      if (broken && side > 0 && v < 1) continue;
      const [a, b] = broken && side > 0 ? [-1, -0.35] : [-1, 0.995];
      const st = [];
      for (let i = 0; i <= 34; i++) {
        const u = mix(a, b, i / 34);
        const nn = H.normal(u, 0.97, side);
        const p = H.at(u, v, side);
        if (v === 1) { const o = V(nn.x, 0, nn.z).normalize(); st.push({ A: p.clone().addScaledVector(o, -w * 0.9), B: p.clone().addScaledVector(o, w * 1.3), n: V(0, 1, 0) }); }
        else st.push({ A: p.clone().addScaledVector(nn, thick * 0.9).add(V(0, -w, 0)), B: p.clone().addScaledVector(nn, thick * 0.9).add(V(0, w, 0)), n: nn });
      }
      add(mat, board(st, { t0: t, t1: t, tone: 0.85, tint, uvAt: R() * 9 }));
    }
  }
  // 용골과 뱃머리 기둥
  const kw = thick * 1.6;
  const keel = [];
  for (let i = 0; i <= 40; i++) {
    const u = mix(-1, 1, i / 40);
    const p = H.at(u, 0, 1);
    keel.push({ A: V(p.x, p.y - thick, -kw), B: V(p.x, p.y - thick, kw), n: V(0, -1, 0) });
  }
  add(mat, board(keel, { t0: thick * 3, t1: thick * 3, tone: 0.55, tint, uvAt: 2 }));
  const stem = [[0.88, 0.25, -0.97], [0.94, 0.5, -0.87], [0.98, 0.75, -0.66]].map(([u, nx, ny]) => { const p = H.at(u, 0, 1); return { A: V(p.x, p.y - thick, -kw), B: V(p.x, p.y - thick, kw), n: V(nx, ny, 0).normalize() }; });
  for (let i = 0; i <= 12; i++) {
    const p = H.at(1, Math.min(1, i / 11), 1);
    if (i === 12) p.add(V(0.06 * depth, 0.16 * depth, 0));
    stem.push({ A: V(p.x - 0.03, p.y - thick, -kw), B: V(p.x - 0.03, p.y - thick, kw), n: V(0.92, -0.38, 0).normalize() });
  }
  add(mat, board(stem, { t0: thick * 3, t1: thick * 3, tone: 0.7, tint, uvAt: 4 }));
  // 고물 막음판
  const TK = Math.max(3, Math.round(K * 0.7));
  for (let k = 0; k < TK; k++) {
    if (broken && k > TK * 0.55 && R() < 0.45) continue;
    const [v0, v1] = [0.12 + 0.88 * (k / TK), 0.12 + 0.88 * ((k + 0.98) / TK)];
    const st = [];
    for (let i = 0; i <= 8; i++) {
      const s = (i / 8) * 2 - 1;
      const [a, b] = [H.at(-1, v0, 1), H.at(-1, v1, 1)];
      st.push({ A: V(a.x, a.y, s * a.z), B: V(b.x, b.y, s * b.z), n: V(-1, 0, 0) });
    }
    add(mat, board(st, { t0: thick, t1: thick, tone: 0.7 + R() * 0.4, tint, uvAt: R() * 9 }));
  }
  return { H, R, ribU };
}

// 갑판: x 방향 널. hole(x,z)이면 비운다. drop: 널이 빠질 확률
function deck(add, H, R, { L, y, from, to, drop = 0, hole = null }) {
  const W = 0.175;
  const half = (x) => { // 갑판 높이에서 선체 반폭
    const u = Math.max(-1, Math.min(1, (x * 2) / L));
    let v = 0.5;
    for (let s = 0.25; s > 0.004; s /= 2) v += H.at(u, v, 1).y < y ? s : -s;
    return H.at(u, v, 1).z - 0.05;
  };
  for (let k = -12; k <= 12; k++) {
    const z = k * (W + 0.006);
    let run = [];
    const flush = () => {
      if (run.length > 2 && R() >= drop) add('planksDark', board(run, { t0: 0.045, t1: 0.045, tone: 0.8 + R() * 0.4, uvAt: R() * 9 }));
      run = [];
    };
    let cut = 5 + Math.floor(R() * 9);
    for (let x = from; x <= to; x += 0.2) {
      if (half(x) < Math.abs(z) + W / 2 || hole?.(x, z)) { flush(); continue; }
      const q = { A: V(x, y, z - W / 2), B: V(x, y, z + W / 2), n: V(0, 1, 0) };
      run.push(q);
      if (--cut <= 0) { flush(); run.push({ ...q, A: q.A.clone().add(V(0.006, 0, 0)), B: q.B.clone().add(V(0.006, 0, 0)) }); cut = 9 + Math.floor(R() * 9); }
    }
    flush();
  }
  for (let x = from + 0.3; x < to; x += 0.95) { // 갑판 밑 들보
    const h = half(x);
    if (h > 0.3) add('planksDark', board([-1, 0, 1].map((s) => ({ A: V(x - 0.07, y - 0.13, s * h), B: V(x + 0.07, y - 0.13, s * h), n: V(0, 1, 0) })), { t0: 0.125, t1: 0.125, tone: 0.6, uvAt: x }));
  }
  return half;
}

const HULL = { L: 10.5, beam: 3.3, depth: 2.2, K: 13, ribs: 15, thick: 0.05 };

// 밝은 널을 쓰는 배: 어두운 널 자리를 모두 바꾼다
const pale = (add) => (mat, g) => add(mat === 'planksDark' ? 'planks' : mat, g);

export function realWreck(kit) {
  const { parts, fx, add: put } = kit();
  const add = pale(put);
  const { H, R } = buildHull(add, { ...HULL, seed: 41, broken: true });
  deck(add, H, R, { L: HULL.L, y: 1.45, from: -5.0, to: -1.6, drop: 0.22 });
  deck(add, H, R, { L: HULL.L, y: 1.5, from: 2.4, to: 4.6, drop: 0.45 });
  // 부러진 돛대: 끝이 갈래갈래 찢겼다
  const top = V(-0.75, 3.7, 0.42);
  add('planksDark', pole(V(-0.5, 0.1, 0), top, 0.2, 0.16, 20));
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2;
    const r = 0.13 * (0.35 + R() * 0.65);
    const b = top.clone().add(V(Math.cos(a) * r, -0.05, Math.sin(a) * r));
    add('planksDark', pole(b, b.clone().add(V((R() - 0.6) * 0.12, 0.18 + R() * 0.42, (R() - 0.4) * 0.12)), 0.035, 0.004, 6));
  }
  for (const y of [1.2, 2.5]) add('iron', P(new THREE.CylinderGeometry(0.2 - y * 0.008, 0.2 - y * 0.008, 0.07, 24, 1, true), 0x9a6a50, { x: -0.5 - y * 0.066, y, z: y * 0.11, rz: 0.066, rx: 0.11 }));
  // 쓰러진 활대와 축 늘어진 밧줄
  add('planksDark', pole(V(-2.6, 1.62, -1.5), V(2.6, 2.25, 1.75), 0.08, 0.05, 14));
  for (const [z, len] of [[0.35, 3.2], [-0.2, 2.4], [0.1, 1.7]]) add('rope', taperTube(bentPath(V(-0.7, 3.4, 0.35), V(1, -0.6, z), len, 12, V(0, -0.8, 0), R), new Array(13).fill(0.02), { radial: 7 }));
  addScan(add, 'barrel', { x: -3.4, y: 1.5, z: 0.3, ry: 1 });
  return { parts, fx };
}

export function realShip(kit, sailMat) {
  const { parts, fx, add: put } = kit();
  const add = sailMat === 'cloth' ? pale(put) : put;
  const tint = sailMat === 'cloth' ? [0.98, 0.93, 0.84] : [0.78, 0.72, 0.66]; // 검은 돛 배는 역청을 먹였다
  const { H, R } = buildHull(add, { ...HULL, seed: 43, tint });
  const Y = 1.52;
  const hatch = (x, z) => Math.abs(x + 1.5) < 0.62 && Math.abs(z) < 0.5;
  deck(add, H, R, { L: HULL.L, y: Y, from: -5.1, to: 5.0, hole: hatch });
  // 해치: 테두리와 격자 뚜껑
  for (const s of [-1, 1]) {
    add('planksDark', P(new THREE.BoxGeometry(1.4, 0.2, 0.08), 0xc8beb0, { x: -1.5, y: Y + 0.09, z: s * 0.56 }));
    add('planksDark', P(new THREE.BoxGeometry(0.08, 0.2, 1.04), 0xc8beb0, { x: -1.5 + s * 0.66, y: Y + 0.09 }));
  }
  for (let i = -5; i <= 5; i++) add('planksDark', P(new THREE.BoxGeometry(0.045, 0.05, 1.04), 0xb0a696, { x: -1.5 + i * 0.115, y: Y + 0.14 }));
  for (let i = -4; i <= 4; i++) add('planksDark', P(new THREE.BoxGeometry(1.24, 0.045, 0.045), 0xa89e8e, { x: -1.5, y: Y + 0.15, z: i * 0.115 }));
  // 돛대·활대·쇠띠
  const MX = 0.6;
  const mast = V(MX - 0.05, 8.3, 0);
  add('planksDark', pole(V(MX, 0.1, 0), mast, 0.19, 0.105, 24));
  add('planksDark', P(new THREE.SphereGeometry(0.13, 16, 10), 0xc8beb0, { x: mast.x, y: 8.36 }));
  for (const y of [1.75, 3.0, 4.6, 6.3, 7.6]) { const r = mix(0.19, 0.105, (y - 0.1) / 8.2) + 0.006; add('iron', P(new THREE.CylinderGeometry(r, r, 0.06, 24, 1, true), 0xb0a8a0, { x: MX - 0.006 * y, y })); }
  add('rope', taperTube(Array.from({ length: 120 }, (_, i) => V(MX - 0.02 + Math.cos(i * 0.62) * 0.2, 2.1 + i * 0.0033, Math.sin(i * 0.62) * 0.2)), new Array(120).fill(0.017), { radial: 6 }));
  const yard = (y, w, r) => { add('planksDark', pole(V(MX + 0.2, y, 0), V(MX + 0.2, y, -w), r, r * 0.6, 16)); add('planksDark', pole(V(MX + 0.2, y, 0), V(MX + 0.2, y, w), r, r * 0.6, 16)); };
  yard(7.25, 2.55, 0.085);
  yard(3.42, 2.4, 0.075);
  // 돛: 폭 여섯을 이어 박은 천. 가운데가 부풀고 네 귀에서 주름이 뻗는다
  const W = 2.2;
  const [y0, y1] = [3.5, 7.16];
  const at = (u, v) => { // u -1~1, v 0(아래)~1
    const belly = (1 - u * u) ** 0.8 * Math.sin(Math.PI * mix(0.12, 0.97, v)) * 0.62;
    let w = 0;
    for (const [cu, cv, n] of [[-1, 0, 17], [1, 0, 17], [-1, 1, 13], [1, 1, 13]]) { const [dx, dy] = [(u - cu) * W, (v - cv) * 3.6]; const d = Math.hypot(dx, dy); w += Math.sin(Math.atan2(dy, dx) * n) * 0.05 * Math.exp(-d * 1.1) * Math.min(1, d * 3); }
    w += Math.sin(u * 31 + Math.sin(v * 5) * 1.3) * 0.014 * v ** 3 + Math.sin(u * 23 + 2) * 0.012 * (1 - v) ** 4;
    const lee = 1 - 0.07 * Math.sin(Math.PI * v);
    return V(MX + 0.2 + belly + w, mix(y0 + 0.2 * (1 - u * u), y1 - 0.02 * Math.abs(Math.sin(u * 17)), v), u * W * lee);
  };
  const us = [];
  for (let p = 0; p < 6; p++) for (const f of [0.03, 0.1, 0.24, 0.38, 0.5, 0.62, 0.76, 0.9, 0.97]) us.push([((p + f) / 6) * 2 - 1, f < 0.05 || f > 0.95 ? 0.62 : 1, p]);
  us[0][0] = -1;
  us[us.length - 1][0] = 1;
  const rows = 64;
  const [pos, uv, col, idx] = [[], [], [], []];
  for (let j = 0; j <= rows; j++) for (const [u, k, p] of us) {
    const v = j / rows;
    const q = at(u, v);
    pos.push(q.x, q.y, q.z);
    uv.push(u, v);
    const dirt = (0.86 + 0.14 * Math.min(1, v * 3)) * (0.93 + 0.12 * ((p * 7) % 5) / 5) * k * (j < 2 || j > rows - 2 ? 0.65 : 1);
    col.push(dirt, dirt, dirt);
  }
  const C = us.length;
  for (let j = 0; j < rows; j++) for (let i = 0; i + 1 < C; i++) { const a = j * C + i; idx.push(a, a + C, a + 1, a + 1, a + C, a + C + 1); }
  const sail = new THREE.BufferGeometry();
  sail.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  sail.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  sail.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  sail.setIndex(idx);
  sail.computeVertexNormals();
  add(sailMat, prep(sail));
  // 돛 가장자리 밧줄, 활대에 묶은 고리, 돛 줄임 끈 두 줄
  const edge = (f) => taperTube(Array.from({ length: 41 }, (_, i) => f(i / 40)), new Array(41).fill(0.017), { radial: 6 });
  add('rope', edge((t) => at(-1, t)));
  add('rope', edge((t) => at(1, t)));
  add('rope', edge((t) => at(t * 2 - 1, 0)));
  add('rope', edge((t) => at(t * 2 - 1, 1)));
  for (let i = 0; i <= 14; i++) { const z = (i / 14) * 2 - 1; add('rope', P(new THREE.TorusGeometry(0.098 - 0.02 * Math.abs(z), 0.012, 6, 18), 0xffffff, { x: MX + 0.2, y: 7.22, z: z * W * 0.99, rx: 0.15 })); }
  for (const v of [0.62, 0.8]) for (let i = 1; i < 12; i++) {
    const q = at((i / 12) * 2 - 1, v);
    add('rope', taperTube([q.clone().add(V(0.012, 0.01, 0)), q.clone().add(V(0.05, -0.08, 0.01)), q.clone().add(V(0.035, -0.26 - R() * 0.07, 0.02))], [0.009, 0.009, 0.007], { radial: 5 }));
  }
  // 옆 버팀줄과 줄사다리, 앞뒤 버팀줄
  const head = V(mast.x, 7.75, 0);
  for (const s of [-1, 1]) {
    const feet = [-0.85, -0.25, 0.35].map((dx) => { const x = MX + dx - 0.35; const p = H.at((x * 2) / HULL.L, 1, s); return V(p.x, p.y + 0.02, p.z + s * 0.05); });
    for (const f of feet) {
      add('rope', line(f.clone().add(V(0, 0.36, -s * 0.03)), head, 0.016));
      for (const h of [0.08, 0.34]) add('planksDark', P(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 14), 0x8a7a68, { x: f.x, y: f.y + h, z: f.z - s * 0.02, rx: Math.PI / 2 }));
      for (const d of [-0.025, 0.025]) add('rope', line(f.clone().add(V(d, 0.08, 0)), f.clone().add(V(d, 0.34, 0)), 0.007));
    }
    for (let k = 1; k <= 14; k++) { const t = k / 17; const [a, b] = [feet[0].clone().add(V(0, 0.36, 0)).lerp(head, t), feet[2].clone().add(V(0, 0.36, 0)).lerp(head, t)]; add('rope', line(a, b, 0.009, 0.015)); }
    for (const [y, x] of [[7.25, -3.9], [3.42, -4.2]]) { const p = H.at((x * 2) / HULL.L, 1, s); add('rope', line(V(MX + 0.2, y, s * 2.35), p, 0.011, 0.12)); } // 활대 당김줄
  }
  const bow = H.at(1, 1, 1);
  const stern = H.at(-1, 1, 1);
  add('rope', line(head, V(bow.x - 0.05, bow.y + 0.1, 0), 0.02, 0.05));
  add('rope', line(head, V(stern.x + 0.1, stern.y - 0.05, 0), 0.018, 0.08));
  // 키와 손잡이
  const rud = [0, 1, 2, 3].map((i) => { const y = 0.15 + i * 0.68; return { A: V(stern.x - 0.48 + i * 0.08, y, 0.035), B: V(stern.x - 0.05, y, 0.035), n: V(0, 0, -1) }; });
  add('planksDark', board(rud, { t0: 0.07, t1: 0.07, tone: 0.8, tint, uvAt: 5 }));
  add('planksDark', pole(V(stern.x - 0.2, 2.3, 0), V(stern.x + 1.5, 2.55, 0), 0.05, 0.03, 12));
  // 갑판 살림: 통·상자·밧줄 똬리
  addScan(add, 'barrel', { x: 2.9, y: Y + 0.045, z: 0.55 });
  addScan(add, 'barrel', { x: 3.15, y: Y + 0.045, z: -0.35, ry: 2 });
  addScan(add, 'box', { x: -3.4, y: Y + 0.045, z: -0.65, ry: 0.2 });
  for (const [x, z] of [[1.9, -0.95], [-2.9, 0.85]]) add('rope', taperTube(Array.from({ length: 110 }, (_, i) => { const r = 0.1 + ((i % 40) / 40) * 0.17; return V(x + Math.cos(i * 0.35) * r, Y + 0.065 + Math.floor(i / 40) * 0.035, z + Math.sin(i * 0.35) * r); }), new Array(110).fill(0.018), { radial: 6 }));
  return { parts, fx };
}

// 선착장에 매어 둔 쪽배. 길이는 z 방향, t로 옮긴다
export function realBoat(add, t) {
  const put = (mat, g) => add(mat, xf(xf(g, { ry: Math.PI / 2 }), t));
  const { H } = buildHull(put, { L: 3.4, beam: 1.3, depth: 0.55, K: 6, ribs: 8, thick: 0.022, seed: 47, tint: [0.95, 0.88, 0.78] });
  for (const x of [-0.85, 0.15, 1.0]) { const w = H.b((x * 2) / 3.4) * 0.95; put('planksDark', P(new THREE.BoxGeometry(0.24, 0.03, w * 2), 0xe0d4c0, { x, y: 0.42 })); }
  for (const s of [-1, 1]) {
    put('planksDark', pole(V(-1.1, 0.47, s * 0.2), V(1.05, 0.5, s * 0.32), 0.02, 0.018, 10));
    put('planksDark', P(new THREE.BoxGeometry(0.5, 0.018, 0.13), 0xe0d4c0, { x: -1.3, y: 0.465, z: s * 0.19 }));
  }
}
