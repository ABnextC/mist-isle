// 좌판·부엌의 먹거리(v3.94, 실사에서만): 양배추·고추 꿰미·산딸기·엮은 바구니.
// 스캔 자료에 없는 것만 여기서 빚는다. 색은 꼭짓점 색이고 재질은 'veg' 하나다. 모양은 씨앗으로 정해 늘 같다.
import * as THREE from 'three';
import { rng, prep, xf, merge, taperTube } from './build.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const C = (h) => new THREE.Color(h);
const tmp = new THREE.Color();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 가로 nu × 세로 nv 격자. f(u, v) → { p, c }
function sheet(nu, nv, f) {
  const pos = [];
  const col = [];
  const idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const { p, c } = f(i / nu, j / nv);
    pos.push(p.x, p.y, p.z);
    col.push(c.r, c.g, c.b);
    if (i < nu && j < nv) {
      const a = j * (nu + 1) + i;
      idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return prep(g);
}

// 양배추: 단단한 속 위에 겉잎이 겹겹이 감싼다. 잎맥은 희고 가장자리는 말린다. 원점은 가운데
export function cabbageGeo(seed, r) {
  const R = rng(seed * 71 + 5);
  const vein = C(0xd3dcae);
  const parts = [];
  const leaf = (a, reach, lift, tone, open) => {
    const base = C(0x8fae5a).lerp(C(0x456b2c), tone);
    const w1 = 0.95 + R() * 0.2;
    const ph = R() * 6.28;
    parts.push(sheet(14, 12, (i, j) => {
      const u = i * 2 - 1;
      const th = 0.12 + j * reach; // 밑에서부터 올라온 각
      const wide = w1 * Math.pow(Math.sin(Math.PI * (0.1 + 0.72 * j)), 0.7);
      const edge = Math.max(u * u, j * j * j);
      const side = Math.abs(Math.sin((j * 5.5 - Math.abs(u) * 2.2) * Math.PI));
      const rib = 1 - smooth(0.03, 0.13, Math.abs(u) * wide);
      const v = Math.max(rib * (1 - j * 0.6), (1 - smooth(0.0, 0.3, side)) * 0.55 * (1 - Math.abs(u) * 0.6));
      const rr = r * (lift + open * j ** 3 * 0.5 + edge * 0.045 * Math.sin(u * 8 + j * 9 + ph) + v * 0.018 - side * 0.012);
      const phi = a + u * wide / Math.max(0.45, Math.sin(th));
      return {
        p: V(Math.sin(th) * Math.cos(phi) * rr, -Math.cos(th) * rr * 0.9, Math.sin(th) * Math.sin(phi) * rr),
        c: tmp.copy(base).lerp(vein, v * 0.75 + (1 - smooth(0, 0.25, j)) * 0.5).multiplyScalar(0.82 + 0.18 * j),
      };
    }));
  };
  const t0 = R() * 6.28;
  for (let k = 0; k < 4; k++) leaf(t0 + k * 1.7, 2.75, 0.84 + k * 0.025, 0.05 + R() * 0.15, 0); // 속잎은 꼭대기를 넘어 덮는다
  for (let k = 0; k < 5; k++) leaf(t0 + 0.6 + k * 1.2566, 1.75 + R() * 0.3, 0.95 + (k % 2) * 0.035, 0.45 + R() * 0.45, 0.35 + R() * 0.5);
  return merge(parts);
}

// 말린 고추 꿰미: 줄 하나에 휘고 쭈글쭈글한 고추가 어긋나게 달린다. 원점은 꼭대기
export function chiliString(seed, n = 11, gap = 0.042) {
  const R = rng(seed * 37 + 3);
  const parts = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + R() * 0.5;
    const L = 0.1 + R() * 0.035;
    const y = -0.04 - i * gap;
    const dir = V(Math.cos(a), 0, Math.sin(a));
    const at = (s, out, down) => V(0, y, 0).addScaledVector(dir, out).add(V((R() - 0.5) * 0.004, -down, (R() - 0.5) * 0.004)).multiplyScalar(s);
    const col = C(0x8e1a10).lerp(C(0x4c0d0a), R() * 0.6);
    parts.push(taperTube([at(1, 0.012, 0.004), at(1, 0.032, L * 0.25), at(1, 0.036, L * 0.55), at(1, 0.03, L * 0.85), at(1, 0.018, L * 1.05)], [0.008, 0.0125, 0.0105, 0.007, 0.001], { radial: 7, color: col.getHex() }));
    parts.push(taperTube([V(0, y + 0.012, 0), V(0, y + 0.004, 0).addScaledVector(dir, 0.007), V(0, y - 0.006, 0).addScaledVector(dir, 0.014)], [0.0025, 0.003, 0.0085], { radial: 6, color: 0x5d6a34 }));
  }
  return merge(parts);
}

// 산딸기 한 알: 잔 알갱이가 도드라진다
export function raspberryGeo(seed, r) {
  const R = rng(seed * 13 + 1);
  const ph = R() * 6.28;
  const dark = C(0x6d0f1c);
  const lite = C(0xb8283a);
  return sheet(12, 8, (i, j) => {
    const a = i * Math.PI * 2;
    const th = j * Math.PI;
    const bump = Math.abs(Math.sin(th * 4) * Math.sin(a * 4 + ph + Math.floor(j * 4) * 0.8)) ** 0.7;
    const rr = r * (0.84 + 0.2 * bump);
    return { p: V(Math.sin(th) * Math.cos(a) * rr, Math.cos(th) * rr * 1.12, -Math.sin(th) * Math.sin(a) * rr), c: tmp.copy(dark).lerp(lite, bump) };
  });
}

// 버들 바구니: 세로 날대 사이로 버들 줄이 안팎을 번갈아 지난다. 원점은 바닥 가운데, r은 아가리 반지름
export function wickerGeo(seed, r, h) {
  const R = rng(seed * 19 + 7);
  const N = 18; // 날대 수(짝수)
  const rad = (y) => r * (0.74 + 0.26 * Math.sin(Math.min(1, y / h) * Math.PI * 0.5));
  const tone = () => C(0x9a7444).lerp(C(0x5e4224), R() * 0.75).getHex();
  const parts = [];
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2;
    parts.push(taperTube([0, 0.5, 1].map((t) => V(Math.cos(a) * rad(t * h), t * h, Math.sin(a) * rad(t * h))), [0.0045, 0.004, 0.0035], { radial: 5, color: 0x6a4c2a }));
  }
  const thick = 0.0062;
  const rows = Math.max(5, Math.round(h / (thick * 1.75)));
  for (let j = 0; j < rows; j++) {
    const y = thick + (j / (rows - 1)) * (h - thick);
    const pts = [];
    for (let k = 0; k <= N * 2; k++) {
      const a = (k / (N * 2)) * Math.PI * 2;
      const d = rad(y) + Math.cos((k / 2) * Math.PI + j * Math.PI) * 0.0052;
      pts.push(V(Math.cos(a) * d, y, Math.sin(a) * d));
    }
    parts.push(taperTube(pts, pts.map(() => thick), { radial: 5, color: tone() }));
  }
  // 아가리: 두 가닥을 꼬아 두른다
  for (const s of [0, Math.PI]) {
    const pts = [];
    for (let k = 0; k <= 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      const t = a * 12 + s;
      pts.push(V(Math.cos(a) * (rad(h) + Math.cos(t) * 0.006), h + 0.006 + Math.sin(t) * 0.006, Math.sin(a) * (rad(h) + Math.cos(t) * 0.006)));
    }
    parts.push(taperTube(pts, pts.map(() => 0.0068), { radial: 5, color: tone() }));
  }
  parts.push(prep(new THREE.CircleGeometry(rad(0), 24).rotateX(-Math.PI / 2).translate(0, 0.006, 0), 0x3c2a18));
  return merge(parts);
}

// 모형 kit에 바로 붙이는 줄임말
export const addVeg = (add, g, t) => add('veg', xf(g, t));
