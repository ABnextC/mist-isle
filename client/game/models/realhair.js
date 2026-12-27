// 실사 머리카락(2026-12-27): 넓은 카드 한 장(폭 1.4cm)을 가는 가닥 여러 올로 가른다.
// 가닥은 늘 카메라를 보는 띠라 옆에서 봐도 사라지지 않고, 멀어지면 한 화소보다 가늘어지지 않는다.
// 카드는 속을 채우는 밑머리로 남기되 끝을 잘라(uTip) 뭉툭한 딱지가 보이지 않게 한다.
import * as THREE from 'three';

const cache = new WeakMap();
const rnd = (i, k) => {
  const x = Math.sin(i * 12.9898 + k * 78.233 + 0.5) * 43758.5453;
  return x - Math.floor(x);
};

// 머리뼈 기준 높이마다 머리카락이 머물 반지름: 귀 옆은 두개골에 붙고, 목에서 좁아졌다가 어깨에서 넓어진다
const capAt = (y) => 0.112 - 0.008 * THREE.MathUtils.smoothstep(-y, 0, 0.06) + 0.06 * THREE.MathUtils.smoothstep(-y, 0.08, 0.3);

// 긴 머리가 종처럼 벌어지지 않게 모으고, 얼굴 앞으로 쏟아진 앞머리는 눈 바깥으로 가른다
// dir: 이 카드가 쓸려 가는 쪽(−1·1)
function shape(p, pad, dir) {
  const rad = Math.hypot(p.x, p.z);
  const cap = capAt(p.y) + pad;
  if (p.y < 0.13 && rad > cap) {
    const q = THREE.MathUtils.lerp(1, (cap + (rad - cap) * 0.3) / rad, THREE.MathUtils.smoothstep(-p.y, -0.13, 0.03) * (1 - THREE.MathUtils.smoothstep(p.z, 0.05, 0.09))); // 이마 앞머리까지 모으면 머리뼈 속으로 묻힌다
    p.x *= q;
    p.z *= q;
  }
  if (!dir) return; // 짧은 머리는 앞머리를 가르지 않는다
  const low = THREE.MathUtils.smoothstep(-p.y, -0.103, -0.083);
  const open = 0.06 + pad;
  const x = p.x * dir;
  if (low > 0 && p.z > 0.03 && x < open && x > -open) {
    const nx = Math.max(x, 0.048 + pad + (x + open) * 0.16);
    const to = THREE.MathUtils.lerp(x, nx, low);
    // 이마는 둥글다: 옆으로 간 만큼 뒤로 물린다
    p.z -= Math.max(0, to * to - x * x) * 1.2;
    p.x = to * dir;
  }
}

const sweep = (P, start, rows) => {
  const x0 = P.getX(start);
  const x1 = P.getX(start + (rows - 1) * 2);
  if (P.getY(start + (rows - 1) * 2) > 0.085) return 0;
  return (Math.abs(x1 - x0) > 0.004 ? x1 - x0 : x1) < 0 ? -1 : 1;
};

// 카드 묶음은 [왼, 오] 점 쌍이 뿌리(uv.y 1)에서 끝으로 이어진다. per: 카드 한 장에서 뽑을 가닥 수
export function strandGeometry(geo, per = 9, slim = 1) {
  if (cache.has(geo)) return cache.get(geo);
  const P = geo.attributes.position;
  const N = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const C = geo.attributes.color;
  const cards = [];
  for (let i = 0; i + 1 < P.count; i += 2) {
    if (uv.getY(i) > 0.999 || !cards.length) cards.push([i, 0]);
    cards[cards.length - 1][1]++;
  }
  const total = cards.reduce((s, c) => s + c[1], 0) * per * 2;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const tan = new Float32Array(total * 3);
  const uvs = new Float32Array(total * 2);
  const col = new Float32Array(total * 4);
  const side = new Float32Array(total);
  const idx = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const n = new THREE.Vector3();
  const across = new THREE.Vector3();
  const pts = [];
  let o = 0;
  let id = 0;
  for (const [start, rows] of cards) {
    const dir = sweep(P, start, rows);
    const clump = 0.3 + 0.4 * rnd(start, 1);
    for (let k = 0; k < per; k++, id++) {
      const t0 = (k + rnd(id, 2)) / per;
      const len = 0.62 + 0.38 * Math.sqrt(rnd(id, 3));
      const lift = (rnd(id, 4) - 0.35) * 0.007;
      const wave = (rnd(id, 5) - 0.5) * 0.004;
      const ph = rnd(id, 6) * 6.28;
      const stray = rnd(id, 7) > 0.93 ? 2.6 : 1;
      const w = 0.00042 + 0.0004 * rnd(id, 8);
      pts.length = 0;
      for (let r = 0; r < rows; r++) {
        // 짧은 가닥은 같은 줄 수로 앞쪽만 따라간다
        const f = (r / (rows - 1)) * len * (rows - 1);
        const r0 = Math.min(rows - 2, Math.floor(f));
        const g = f - r0;
        const u = r / (rows - 1);
        const t = t0 + (clump - t0) * u * u * 0.55;
        const at = (row, out) => {
          const i = start + row * 2;
          a.fromBufferAttribute(P, i);
          b.fromBufferAttribute(P, i + 1);
          across.subVectors(b, a);
          return out.copy(a).addScaledVector(across, t);
        };
        const p = at(r0, new THREE.Vector3()).lerp(at(r0 + 1, new THREE.Vector3()), g);
        n.fromBufferAttribute(N, start + r0 * 2).normalize();
        across.normalize();
        p.addScaledVector(n, lift * stray * u + 0.0008).addScaledVector(across, Math.sin(u * 7 + ph) * wave * stray * u);
        if (slim) shape(p, 0.002, dir);
        pts.push(p);
        const i = start + r0 * 2;
        for (const s of [-1, 1]) {
          p.toArray(pos, o * 3);
          n.toArray(nor, o * 3);
          uvs[o * 2] = rnd(id, 9);
          uvs[o * 2 + 1] = 1 - u;
          col.set([C.getX(i), C.getY(i), C.getZ(i), C.getW(i)], o * 4);
          side[o] = s * w * (1 - 0.75 * u * u);
          if (r && s === 1) idx.push(o - 3, o - 2, o, o - 3, o, o - 1);
          o++;
        }
      }
      for (let r = 0; r < rows; r++) {
        a.subVectors(pts[Math.min(rows - 1, r + 1)], pts[Math.max(0, r - 1)]).normalize();
        const q = o - (rows - r) * 2;
        a.toArray(tan, q * 3);
        a.toArray(tan, (q + 1) * 3);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aTan', new THREE.BufferAttribute(tan, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  cache.set(geo, g);
  return g;
}

const slimmed = new WeakMap();
// 밑머리 카드도 가닥과 같은 폭으로 모은다
export function slimCards(geo) {
  if (slimmed.has(geo)) return slimmed.get(geo);
  const g = geo.clone();
  const P = g.attributes.position;
  const uv = g.attributes.uv;
  const v = new THREE.Vector3();
  let dir = 1;
  for (let i = 0; i < P.count; i++) {
    if (i % 2 === 0 && uv.getY(i) > 0.999) {
      let e = i + 2;
      while (e < P.count && uv.getY(e) <= 0.999) e += 2;
      dir = sweep(P, i, (e - i) / 2);
    }
    v.fromBufferAttribute(P, i);
    shape(v, 0, dir);
    P.setXYZ(i, v.x, v.y, v.z);
  }
  slimmed.set(geo, g);
  return g;
}
