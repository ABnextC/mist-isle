// 실사 털(2026-12-27, REAL일 때만): 짐승 몸 위에 얇은 껍질을 여러 겹 띄우고, 겹마다 털 가닥 자리만 남겨 한 올씩 선 털을 만든다.
// 가닥 자리는 뼈가 움직이기 전 몸 자리(3차원 칸)로 정해 솔기가 없고, 걸어도 털이 미끄러지지 않는다.
// 색·번쩍임은 몸 재질의 color·emissive 객체를 그대로 나눠 쓴다(맞을 때·준비 동작이 털에도 보인다).

import * as THREE from 'three';

const VERT_HEAD = `#include <common>
attribute float aShell;
attribute float aFur;
uniform float uFurLen;
uniform float uFurLay;
varying float vShell;
varying float vFur;
varying vec3 vFurP;`;
const FRAG_HEAD = `#include <common>
uniform float uFurDen;
varying float vShell;
varying float vFur;
varying vec3 vFurP;
vec3 furHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}`;
const FRAG_BODY = `
  float furTone = 1.0;
  {
    vec3 q = vFurP * uFurDen;
    vec3 c = floor(q);
    float keep = 0.0;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) for (int k = -1; k <= 1; k++) {
      vec3 g = c + vec3(float(i), float(j), float(k));
      vec3 h = furHash(g + 71.0);
      float tall = 0.45 + 0.55 * h.x;               // 가닥마다 길이가 다르다
      float r = 0.62 * (1.0 - vShell / tall);       // 끝으로 갈수록 가늘다
      float d = length(q - g - 0.5 - (h - 0.5) * 0.7);
      if (r > 0.0 && d < r && r - d > keep) { keep = r - d; furTone = 0.72 + 0.56 * h.y; }
    }
    if (keep <= 0.0 || vFur < 0.02) discard;
  }
  // 뿌리는 그늘지고 끝은 밝다
  diffuseColor.rgb *= furTone * mix(0.42, 1.25, pow(vShell, 0.8));`;

// len: 털 길이(모형 좌표), den: 가닥 칸 수/단위, lay: 눕는 정도, back: 털이 눕는 쪽(모형 좌표)
export function furMaterial(base, { len, den, lay = 0.8, back = [0, -0.5, -1] }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 });
  m.color = base.color;
  m.emissive = base.emissive;
  const U = { uFurLen: { value: len }, uFurDen: { value: den }, uFurLay: { value: lay } };
  m.userData.u = U;
  const b = new THREE.Vector3(...back).normalize();
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT_HEAD)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vShell = aShell; vFur = aFur; vFurP = position;
  {
    vec3 N = normalize(normal);
    vec3 B = vec3(${b.toArray().map((v) => v.toFixed(3)).join(', ')});
    vec3 T = B - N * dot(B, N);
    transformed += (N * (1.0 - 0.35 * uFurLay * aShell) + T * uFurLay * aShell) * uFurLen * aFur * aShell;
  }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', FRAG_HEAD).replace('#include <color_fragment>', '#include <color_fragment>' + FRAG_BODY);
  };
  m.customProgramCacheKey = () => 'realfur|' + b.toArray().join(',');
  return m;
}

const cache = new WeakMap();
// 몸 형상을 n겹 겹친 털 형상. lenAt(i): 꼭짓점마다 털 길이 배수(0이면 털 없음)
export function furGeometry(geo, n, lenAt) {
  const key = cache.get(geo);
  if (key) return key;
  const V = geo.attributes.position.count;
  const src = geo.index ? geo.index.array : Uint32Array.from({ length: V }, (_, i) => i);
  const L = Float32Array.from({ length: V }, (_, i) => lenAt(i));
  // 털 없는 면(발굽·코·뿔)은 겹치지 않는다
  const tri = [];
  for (let i = 0; i < src.length; i += 3) if (L[src[i]] + L[src[i + 1]] + L[src[i + 2]] > 0.03) tri.push(src[i], src[i + 1], src[i + 2]);
  const out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(geo.attributes)) {
    const w = a.array.length;
    const arr = new a.array.constructor(w * n);
    for (let s = 0; s < n; s++) arr.set(a.array, w * s);
    out.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
  }
  const sh = new Float32Array(V * n);
  const fl = new Float32Array(V * n);
  const idx = new Uint32Array(tri.length * n);
  for (let s = 0; s < n; s++) {
    sh.fill((s + 1) / n, V * s, V * (s + 1));
    fl.set(L, V * s);
    for (let i = 0; i < tri.length; i++) idx[tri.length * s + i] = tri[i] + V * s;
  }
  out.setAttribute('aShell', new THREE.BufferAttribute(sh, 1));
  out.setAttribute('aFur', new THREE.BufferAttribute(fl, 1));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  cache.set(geo, out);
  return out;
}

// 뼈 이름으로 털 길이를 정한다: 목·꼬리는 길고, 얼굴·다리는 짧고, 발은 없다
const BY_BONE = [[/^(FF|FFB|IK|Pole)/, 0], [/LowerLeg/, 0.3], [/UpperLeg/, 0.6], [/Leg/, 0.75], [/Ear/, 0.35], [/^Head/, 0.26], [/Neck/, 1.25], [/Tail/, 1.3]];
const KIT_FUR = { wolf: { len: 0.2, den: 42, lay: 0.9 }, deer: { len: 0.085, den: 40, lay: 1.2 }, stag: { len: 0.11, den: 34, lay: 1.2 } };
export function furBeast(q, K, n = 18) {
  const F = KIT_FUR[q.kit];
  const g = K.geo;
  const rate = K.bones.map((b) => (BY_BONE.find(([re]) => re.test(b.name)) || [0, 1])[1]);
  const si = g.attributes.skinIndex;
  const sw = g.attributes.skinWeight;
  const col = g.attributes.color;
  const pos = g.attributes.position;
  const at = (i) => {
    if (q.kit === 'stag' && pos.getY(i) > 4.15) return 0; // 뿔
    if (0.3 * col.getX(i) + 0.6 * col.getY(i) + 0.1 * col.getZ(i) < 0.012) return 0; // 눈·코·발굽
    let L = 0;
    let W = 0;
    for (let k = 0; k < 4; k++) { const w = sw.array[i * 4 + k]; L += rate[si.array[i * 4 + k]] * w; W += w; }
    let f = W ? L / W : 1;
    if (q.kit === 'boar') f *= 0.75 + 1.6 * ss(0.35, 0.1, Math.abs(pos.getX(i))) * ss(2.05, 2.3, pos.getY(i)) * ss(2.2, 1.6, pos.getZ(i)); // 등갈기
    return f;
  };
  const fur = new THREE.SkinnedMesh(furGeometry(g, n, at), furMaterial(q.m, { ...F, back: [0, -0.45, -1] }));
  fur.frustumCulled = false;
  fur.receiveShadow = true;
  q.mesh.parent.add(fur);
  fur.bind(q.mesh.skeleton, q.mesh.bindMatrix);
  q.fur = fur;
  return q;
}

// 각진 몸 펴기: 같은 자리 점을 묶어 법선·색을 고르고, 모서리마다 가운데 점을 더해 둥글게 부풀린다(퐁 테셀레이션, k번)
export function smoothBody(geo, k = 1, blur = 1) {
  const A = geo.attributes;
  const nV = A.position.count;
  const ids = new Map();
  const id = new Int32Array(nV);
  const P = [];
  const C = [];
  const S = []; // 뼈 무게: { 뼈: 무게 }
  for (let i = 0; i < nV; i++) {
    const p = [A.position.getX(i), A.position.getY(i), A.position.getZ(i)];
    const key = p.map((v) => Math.round(v * 2e3)).join();
    let j = ids.get(key);
    if (j === undefined) {
      j = P.length;
      ids.set(key, j);
      P.push(p);
      C.push([0, 0, 0, 0]);
      const w = {};
      if (A.skinIndex) for (let q = 0; q < 4; q++) { const v = A.skinWeight.array[i * 4 + q]; if (v) w[A.skinIndex.array[i * 4 + q]] = v; }
      S.push(w);
    }
    C[j][0] += A.color.getX(i); C[j][1] += A.color.getY(i); C[j][2] += A.color.getZ(i); C[j][3]++;
    id[i] = j;
  }
  let col = C.map((c) => [c[0] / c[3], c[1] / c[3], c[2] / c[3]]);
  let T = [];
  const src = geo.index ? geo.index.array : Uint32Array.from({ length: nV }, (_, i) => i);
  for (let i = 0; i < src.length; i += 3) {
    const t = [id[src[i]], id[src[i + 1]], id[src[i + 2]]];
    if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) T.push(t);
  }
  const normals = () => {
    const N = P.map(() => [0, 0, 0]);
    for (const [a, b, c] of T) {
      const u = P[b].map((v, q) => v - P[a][q]);
      const w = P[c].map((v, q) => v - P[a][q]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      for (const v of [a, b, c]) for (let q = 0; q < 3; q++) N[v][q] += n[q];
    }
    return N.map((n) => { const l = Math.hypot(...n) || 1; return n.map((v) => v / l); });
  };
  for (let step = 0; step < k; step++) {
    const N = normals();
    const mids = new Map();
    const mid = (a, b) => {
      const key = a < b ? a * 1e6 + b : b * 1e6 + a;
      let m = mids.get(key);
      if (m !== undefined) return m;
      const c = P[a].map((v, q) => (v + P[b][q]) / 2);
      const pull = (v) => { const d = c.reduce((s, x, q) => s + (x - P[v][q]) * N[v][q], 0); return c.map((x, q) => x - d * N[v][q]); };
      const pa = pull(a);
      const pb = pull(b);
      m = P.length;
      P.push(c.map((x, q) => x * 0.35 + (pa[q] + pb[q]) * 0.325));
      col.push(col[a].map((v, q) => (v + col[b][q]) / 2));
      const w = {};
      for (const o of [S[a], S[b]]) for (const [bone, v] of Object.entries(o)) w[bone] = (w[bone] || 0) + v / 2;
      S.push(w);
      mids.set(key, m);
      return m;
    };
    T = T.flatMap(([a, b, c]) => { const [d, e, f] = [mid(a, b), mid(b, c), mid(c, a)]; return [[a, d, f], [d, b, e], [f, e, c], [d, e, f]]; });
  }
  // 색 경계 번지기(눈·코처럼 짙은 점은 그대로)
  for (let step = 0; step < blur; step++) {
    const sum = col.map((c) => [...c.map((v) => v * 3), 3]);
    for (const t of T) for (const a of t) for (const b of t) if (a !== b) { for (let q = 0; q < 3; q++) sum[a][q] += col[b][q] * 0.5; sum[a][3] += 0.5; }
    col = col.map((c, i) => (c[0] + c[1] + c[2] < 0.05 ? c : sum[i].slice(0, 3).map((v) => v / sum[i][3])));
  }
  const N = normals();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N.flat(), 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col.flat(), 3));
  if (A.skinIndex) {
    const si = new Uint16Array(P.length * 4);
    const sw = new Float32Array(P.length * 4);
    S.forEach((w, i) => {
      const top = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 4);
      const s = top.reduce((a, b) => a + b[1], 0) || 1;
      top.forEach(([b, v], q) => { si[i * 4 + q] = +b; sw[i * 4 + q] = v / s; });
    });
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  }
  g.setIndex(T.flat());
  g.computeBoundingSphere();
  return g;
}

// 곰·멧돼지: 같은 네발 뼈대(늑대)의 몸을 부위마다 늘이고 부풀려 다시 빚는다. 뼈는 그대로라 걸음·공격 동작을 함께 쓴다.
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mixv = (a, b, t) => a + (b - a) * t;
const SHAPES = {
  bear(x, y, z) {
    const sx = Math.sign(x) || 1;
    const tail = ss(-1.1, -1.25, z) * ss(1.35, 1.55, y);
    const leg = ss(1.55, 0.7, y);
    const head = ss(1.4, 1.75, z);
    const body = (1 - leg) * (1 - head) * (1 - tail);
    let [X, Y, Z] = [x, y, z];
    X = mixv(X, x * 1.62, body);
    Y = mixv(Y, 1.72 + (y - 1.72) * (y > 1.72 ? 1.3 : 1.5) + 0.2 * Math.exp(-(((z - 0.85) / 0.45) ** 2)) * ss(1.8, 2.2, y), body);
    const zc = z > 0 ? 0.95 : -1.0;
    X = mixv(X, sx * 0.44 + (x - sx * 0.35) * mixv(1.75, 2.1, ss(0.3, 1.0, y)), leg);
    Z = mixv(Z, zc + (z - zc) * mixv(1.2, 1.6, ss(0.2, 0.6, y)), leg);
    X = mixv(X, x * 1.62, head);
    Y = mixv(Y, 1.92 + ((y > 2.42 ? 2.42 + (y - 2.42) * 0.6 : y) - 2.0) * 1.35, head);
    Z = mixv(Z, 1.62 + (z - 1.6) * 1.0, head);
    if (tail) { Z = mixv(Z, -1.2 + (z + 1.2) * 0.1, tail); X = mixv(X, x * 1.2, tail); }
    return [X, Y, Z];
  },
  boar(x, y, z) {
    const sx = Math.sign(x) || 1;
    const tail = ss(-1.1, -1.3, z) * ss(1.35, 1.55, y);
    const leg = ss(1.1, 0.75, y);
    const head = ss(1.35, 1.7, z);
    const body = (1 - leg) * (1 - head) * (1 - tail);
    let [X, Y, Z] = [x, y, z];
    X = mixv(X, x * 1.3, body);
    Y = mixv(Y, 1.72 + (y - 1.72) * (y > 1.72 ? 1.1 + 0.5 * ss(-0.6, 0.9, z) : 1.75), body);
    X = mixv(X, sx * 0.35 + (x - sx * 0.35) * mixv(0.72, 1.05, ss(0.15, 0.5, y)), leg);
    { const zc = z > 0 ? 1.05 : -0.95; Z = mixv(Z, zc + (z - zc) * mixv(0.7, 1, ss(0.15, 0.5, y)), leg); }
    // 머리: 쐐기꼴로 길고, 코끝은 낮다
    const sn = ss(1.9, 2.5, z);
    X = mixv(X, x * mixv(1.15, 1.0, sn), head);
    Y = mixv(Y, y > 2.45 ? 2.45 + (y - 2.45) * 0.8 : mixv(1.95 + (y - 1.95) * 1.25, 1.72 + (y - 1.9) * 1.15, sn), head);
    Z = mixv(Z, 1.6 + (z - 1.6) * 1.3, head);
    if (tail) { Z = mixv(Z, -1.2 + (z + 1.2) * 0.35, tail); X = mixv(X, x * 0.3, tail); Y = mixv(Y, 1.9 + (y - 1.9) * 0.3, tail); }
    return [X, Y, Z];
  },
};
const COATS = { // 부위 밝기(재질 색에 곱한다)
  bear: (x, y, z) => mixv(0.62, 1, ss(0.5, 1.4, y)) * mixv(1, 1.35, ss(1.95, 2.3, z)),
  boar: (x, y, z) => mixv(0.45, 1, ss(0.5, 1.2, y)) * mixv(1, 0.7, ss(2.2, 2.7, z)) * mixv(1, 1.25, ss(1.9, 1.3, y)),
};
export function shapeKit(K, name) {
  const g = K.geo.clone();
  const p = g.attributes.position;
  const c = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)];
    const dark = c.getX(i) + c.getY(i) + c.getZ(i) < 0.05;
    const s = COATS[name](...v) * 0.75;
    if (!dark) c.setXYZ(i, s, s, s);
    p.setXYZ(i, ...SHAPES[name](...v));
  }
  const geo = smoothBody(g, 1, 2);
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  return { ...K, geo, bounds: { h: b.max.y, z0: b.min.z, z1: b.max.z } };
}
KIT_FUR.bear = { len: 0.17, den: 40, lay: 0.9 };
KIT_FUR.boar = { len: 0.13, den: 34, lay: 1.0 };

// 멧돼지 엄니: 머리뼈에 붙인다(자리는 몸 좌표)
export function addTusks(q, K) {
  const hi = K.bones.findIndex((b) => b.name === 'Head');
  const m = new THREE.MeshStandardMaterial({ color: 0xe9dfc4, roughness: 0.35 });
  for (const sx of [-1, 1]) {
    const pts = [0, 1, 2, 3, 4].map((i) => new THREE.Vector3(sx * (0.13 + i * 0.022), 1.66 + i * 0.05, 2.5 + i * 0.02 - i * i * 0.008));
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.024, 7);
    g.applyMatrix4(K.ibm[hi]);
    const o = new THREE.Mesh(g, m);
    o.castShadow = true;
    q.mesh.skeleton.bones[hi].add(o);
  }
}
