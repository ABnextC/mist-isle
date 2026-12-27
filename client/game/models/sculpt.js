// 덩어리 빚기(실사, 2026-12-27): 타원체·캡슐을 매끈하게 이어 붙인 거리장을 표면 그물(surface nets)로 뜬다.
// 공을 겹쳐 놓은 몸 대신 근육·주름·비늘 둔덕까지 한 덩어리로 이어진 겉면이 나온다. 결과는 부르는 쪽에서 종류마다 한 번만 만든다.
import * as THREE from 'three';

const C = new THREE.Color();
const rgb = (c) => { C.set(c); return [C.r, C.g, C.b]; };

// 타원체. o: { rx, ry, rz(라디안 회전), k(이음매 폭), sub(파내기) }
export function E(sx, sy, sz, at, color, o = {}) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0)).invert();
  const m = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q)).elements;
  return { t: 0, x: at[0], y: at[1], z: at[2], sx, sy, sz, m, c: rgb(color), k: o.k, sub: !!o.sub, R: Math.max(sx, sy, sz) };
}
// 캡슐: a→b로 가며 굵기가 ra→rb
export function K(a, b, ra, rb, color, o = {}) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  return { t: 1, x: a[0], y: a[1], z: a[2], d, dd: d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1e-9, ra, rb, c: rgb(color), k: o.k, sub: !!o.sub, R: Math.hypot(...d) + Math.max(ra, rb) };
}

function dist(p, x, y, z) {
  const X = x - p.x;
  const Y = y - p.y;
  const Z = z - p.z;
  if (p.t) {
    const h = Math.max(0, Math.min(1, (X * p.d[0] + Y * p.d[1] + Z * p.d[2]) / p.dd));
    return Math.hypot(X - p.d[0] * h, Y - p.d[1] * h, Z - p.d[2] * h) - (p.ra + (p.rb - p.ra) * h);
  }
  const m = p.m;
  const a = (m[0] * X + m[3] * Y + m[6] * Z) / p.sx;
  const b = (m[1] * X + m[4] * Y + m[7] * Z) / p.sy;
  const c = (m[2] * X + m[5] * Y + m[8] * Z) / p.sz;
  const k0 = Math.sqrt(a * a + b * b + c * c);
  const k1 = Math.sqrt((a / p.sx) ** 2 + (b / p.sy) ** 2 + (c / p.sz) ** 2);
  return k1 < 1e-6 ? -Math.min(p.sx, p.sy, p.sz) : (k0 * (k0 - 1)) / k1;
}

// 값 잡음(표면 요철용)
const h3 = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
export function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  let f = x - i, g = y - j, h = z - k;
  f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); h = h * h * (3 - 2 * h);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(h3(i, j, k), h3(i + 1, j, k), f), l(h3(i, j + 1, k), h3(i + 1, j + 1, k), f), g),
    l(l(h3(i, j, k + 1), h3(i + 1, j, k + 1), f), l(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), f), g), h);
}

// res: 격자 칸 m, k: 기본 이음매 폭 m, bump(x,y,z): 겉면을 미는 높이 m, paint(rgb,x,y,z,ny): 색 손질
export function sculpt(prims, { res = 0.02, k = 0.05, bump = null, paint = null, pad = 0.06 } = {}) {
  const lo = [1e9, 1e9, 1e9];
  const hi = [-1e9, -1e9, -1e9];
  for (const p of prims) {
    if (p.sub) continue;
    const ends = p.t ? [[p.x, p.y, p.z], [p.x + p.d[0], p.y + p.d[1], p.z + p.d[2]]] : [[p.x, p.y, p.z]];
    const r = (p.t ? Math.max(p.ra, p.rb) : p.R) + pad;
    for (const e of ends) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], e[a] - r); hi[a] = Math.max(hi[a], e[a] + r); }
  }
  const n = lo.map((v, a) => Math.ceil((hi[a] - v) / res) + 1);
  const field = (x, y, z, full) => {
    let d = 1e9;
    for (const p of prims) {
      const kk = p.k ?? k;
      if (p.sub) {
        const e = -dist(p, x, y, z);
        const h = Math.max(kk - Math.abs(d - e), 0) / kk;
        d = Math.max(d, e) + h * h * kk * 0.25;
        continue;
      }
      // 멀리 있는 덩어리는 건너뛴다
      if (!full) { const q = Math.hypot(x - p.x, y - p.y, z - p.z) - p.R; if (q > d + kk && q > 0.1) continue; }
      const e = dist(p, x, y, z);
      if (d > 1e8) { d = e; continue; }
      const h = Math.max(kk - Math.abs(d - e), 0) / kk;
      d = Math.min(d, e) - h * h * kk * 0.25;
    }
    return bump && Math.abs(d) < 0.09 ? d - bump(x, y, z) : d;
  };
  const [nx, ny, nz] = n;
  const F = new Float32Array(nx * ny * nz);
  for (let l = 0, z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, l++) F[l] = field(lo[0] + x * res, lo[1] + y * res, lo[2] + z * res);
  const id = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [];
  const idx = [];
  const sx = 1, sy = nx, sz = nx * ny;
  const corner = [0, sx, sy, sx + sy, sz, sx + sz, sy + sz, sx + sy + sz];
  const EDGE = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const o = x + y * sy + z * sz;
    let mask = 0;
    for (let c = 0; c < 8; c++) if (F[o + corner[c]] < 0) mask |= 1 << c;
    if (mask === 0 || mask === 255) continue;
    let px = 0, py = 0, pz = 0, cnt = 0;
    for (const [a, b] of EDGE) {
      if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
      const fa = F[o + corner[a]];
      const t = fa / (fa - F[o + corner[b]]);
      px += (a & 1) + ((b & 1) - (a & 1)) * t;
      py += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
      pz += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
      cnt++;
    }
    id[o] = pos.length / 3;
    pos.push(lo[0] + (x + px / cnt) * res, lo[1] + (y + py / cnt) * res, lo[2] + (z + pz / cnt) * res);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const o = x + y * sy + z * sz;
    const s = F[o] < 0;
    if (s !== F[o + sx] < 0) quad(id[o - sy - sz], id[o - sz], id[o], id[o - sy], !s);
    if (s !== F[o + sy] < 0) quad(id[o - sx - sz], id[o - sx], id[o], id[o - sz], !s);
    if (s !== F[o + sz] < 0) quad(id[o - sx - sy], id[o - sy], id[o], id[o - sx], !s);
  }
  const N = pos.length / 3;
  const nor = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const h = res * 0.45;
  const w = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    let gx = field(x + h, y, z, 1) - field(x - h, y, z, 1);
    let gy = field(x, y + h, z, 1) - field(x, y - h, z, 1);
    let gz = field(x, y, z + h, 1) - field(x, y, z - h, 1);
    const L = Math.hypot(gx, gy, gz) || 1;
    gx /= L; gy /= L; gz /= L;
    nor.set([gx, gy, gz], i * 3);
    let s = 0;
    w[0] = w[1] = w[2] = 0;
    for (const p of prims) {
      const g = Math.exp(-Math.abs(dist(p, x, y, z)) / (res * 1.1));
      s += g;
      for (let a = 0; a < 3; a++) w[a] += p.c[a] * g;
    }
    const c = s > 1e-6 ? [w[0] / s, w[1] / s, w[2] / s] : [...prims[0].c];
    if (paint) paint(c, x, y, z, gy);
    col.set(c, i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.userData.sculpt = true;
  return geo;
}
