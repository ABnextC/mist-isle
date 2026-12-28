// 집 내부 모형(v3.23): 벽·마루·계단·지붕·가구를 조각별로 만들어 화면이 가리고 보이게 한다.
// 값은 data/housing.json interiors 하나에서 온다(코어 충돌과 같은 선분). 지역 좌표: 원점은 마루 가운데, 문은 +z.
import * as THREE from 'three';
import { addScan, scanReady } from './realkit.js';
import { P, xf, prep } from './build.js';
import { addVk, vkReady } from './vkit.js';
import { addRock, realRocks } from './rockkit.js';

const box = (w, h, d, t = {}, c = 0xffffff) => P(new THREE.BoxGeometry(w, h, d), c, t);
const cyl = (rt, rb, h, seg, t = {}, c = 0xffffff) => P(new THREE.CylinderGeometry(rt, rb, h, seg), c, t);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const PUBLIC = new Set(['inn', 'tavern', 'shop']); // 마을 공용 건물
const TH = 0.24; // 벽 두께
const LOW = 1.1; // 가려진 벽 높이
const WALL = { hut: 0xe3cfa4, house: 0xece2cb, manor: 0xdcd9bd, inn: 0xe2cfa8, tavern: 0xd8c29a, shop: 0xe6dcc0 };
// 창 모듈(v3.53): 등급마다 [1층, 2층] 모듈과 줄임 비율. gc = 유리 가운데 높이(모형 좌표)
const WIN = {
  hut: [['Window_Thin_Flat1', 'Window_Thin_Flat1'], 0.66],
  house: [['Window_Wide_Flat1', 'Window_Wide_Flat1'], 0.62],
  manor: [['Window_Wide_Round1', 'Window_Wide_Round1'], 0.6],
  inn: [['Window_Wide_Flat1', 'Window_Thin_Round1'], 0.62],
  tavern: [['Window_Wide_Flat1', 'Window_Thin_Round1'], 0.62],
  shop: [['Window_Wide_Flat1', 'Window_Thin_Round1'], 0.62],
};
// 유리 [반너비, 아래, 위] (모형 좌표)
const GLASS = { Window_Thin_Flat1: [0.272, 1.128, 2.392], Window_Wide_Flat1: [0.505, 1.097, 2.355], Window_Wide_Round1: [0.544, 1.065, 2.619], Window_Thin_Round1: [0.279, 1.088, 2.479] };
const GC = { Window_Thin_Flat1: 1.76, Window_Wide_Flat1: 1.73, Window_Wide_Round1: 1.84, Window_Thin_Round1: 1.785 };
const HALFW = { Window_Thin_Flat1: 0.41, Window_Wide_Flat1: 0.8, Window_Wide_Round1: 0.68, Window_Thin_Round1: 0.44 };
const SHUTW = { Window_Thin_Flat1: 0.69, Window_Wide_Flat1: 1.24, Window_Thin_Round1: 0.82 }; // 덧문을 연 너비의 반
const SHUT = { Window_Thin_Flat1: 'WindowShutters_Thin_Flat_Open', Window_Wide_Flat1: 'WindowShutters_Wide_Flat_Open', Window_Thin_Round1: 'WindowShutters_Thin_Round_Open' };
const SIDES = ['front', 'right', 'back', 'left'];
const RIDGE = { hut: 1.7, house: 2.4, manor: 2.9, inn: 2.7, tavern: 2.7, shop: 2.7 };

function kit() {
  const parts = {};
  const fx = { fires: [], smokes: [], lights: [], glows: [], candles: [], hearths: [] };
  const add = (m, g) => ((parts[m] ||= []).push(g), g);
  add.fx = fx; // lay()가 놓은 초마다 불꽃 자리를 여기에 적는다(v3.91)
  return { parts, fx, add };
}

export function topOf(def, tier) {
  return tier === 'hut' ? def.floorH + 1.5 : def.floorH * 2;
}

// 창 구멍을 낸 회벽 한 장. 상자를 이어 붙이면 깎인 모서리마다 줄이 보여서 한 덩이로 뽑는다(v3.91)
function holedWall(a, b, y0, y1, holes, alongX, at, col) {
  const k = alongX ? 1 : -1; // 옆벽은 90도 돌리므로 좌우를 뒤집어 그린다
  const sh = new THREE.Shape([[a, y0], [b, y0], [b, y1], [a, y1]].map(([x, y]) => new THREE.Vector2(x * k, y)));
  for (const q of holes) sh.holes.push(new THREE.Path([[-1, 0], [-1, 1], [1, 1], [1, 0]].map(([sx, top]) => new THREE.Vector2((q.c + sx * q.hw) * k, top ? q.y1 : q.y0))));
  const g = prep(new THREE.ExtrudeGeometry(sh, { depth: TH, bevelEnabled: false }), col);
  return xf(g, alongX ? { z: at - TH / 2 } : { ry: Math.PI / 2, x: at - TH / 2 });
}
// 안쪽 창틀: 옆 기둥 둘, 윗틀, 튀어나온 창턱(살은 바깥 창 모듈에 있다)
function innerFrame(add, q, alongX, at, s) {
  const face = at + s * (TH / 2);
  const bar = (w, h, d, c, y, o) => add('planksDark', alongX ? box(w, h, d, { x: c, y, z: o }) : box(d, h, w, { x: o, y, z: c }));
  const H = q.y1 - q.y0;
  const my = (q.y0 + q.y1) / 2;
  for (const e of [-1, 1]) bar(0.08, H + 0.16, 0.06, q.c + e * (q.hw + 0.03), my, face + s * 0.015);
  bar(q.hw * 2 + 0.2, 0.09, 0.07, q.c, q.y1 + 0.035, face + s * 0.02);
  bar(q.hw * 2 + 0.26, 0.05, 0.2, q.c, q.y0 - 0.015, face + s * 0.03);
}

// 한 변의 한 층 벽. side: front/back/left/right. y0~y1 높이. door: 앞벽 1층 문 틈. low: 가려진 낮은 벽
function wall(tier, def, side, level, low) {
  const { add, parts, fx } = kit();
  const hw = def.w / 2;
  const hd = def.d / 2;
  const fh = def.floorH;
  const y0 = level === 0 ? 0 : fh;
  const y1 = level === 0 ? (low ? LOW : fh) : low ? fh + LOW : topOf(def, tier);
  const h = y1 - y0;
  const col = WALL[tier];
  const alongX = side === 'front' || side === 'back';
  const len = alongX ? def.w : def.d;
  const at = side === 'front' ? hd : side === 'back' ? -hd : side === 'left' ? -hw : hw;
  // 길이 방향 조각 [a,b] (좌표는 변의 가운데가 0)
  let spans = [[-len / 2 - TH / 2, len / 2 + TH / 2]];
  const dg = def.doorW / 2;
  if (side === 'front' && level === 0) spans = [[-len / 2 - TH / 2, -dg], [dg, len / 2 + TH / 2]];
  // 창 자리: 한 층에 둘~셋. 마을 키트가 있으면 유리 크기만큼 벽을 뚫는다(v3.91)
  const vk = vkReady();
  const [wmods, ws] = WIN[tier] || WIN.house;
  const wm = wmods[level];
  const wy = y0 + (level === 0 ? 1.45 : 1.25);
  const cols = [];
  if (!low && wy + 0.5 <= y1) {
    const n = Math.max(1, Math.round(len / 3.2));
    for (let i = 0; i < n; i++) {
      const c = -len / 2 + (i + 0.5) * (len / n);
      if (side === 'front' && level === 0 && Math.abs(c) < dg + 0.9) continue;
      if (side === 'left' && level === 0 && Math.abs(c - def.stair.z0) < 3) continue;
      cols.push(c);
    }
  }
  const [gw, g0, g1] = GLASS[wm];
  const holes = vk ? cols.map((c) => ({ c, hw: gw * ws, y0: wy + (g0 - GC[wm]) * ws, y1: wy + (g1 - GC[wm]) * ws })) : [];
  for (const [a, b] of spans) {
    const w = b - a;
    const c = (a + b) / 2;
    const cut = holes.filter((q) => q.c > a && q.c < b);
    if (cut.length) {
      add('plaster', holedWall(a, b, y0, y1, cut, alongX, at, col));
      continue;
    }
    add('plaster', alongX ? box(w, h, TH, { x: c, y: y0 + h / 2, z: at }, col) : box(TH, h, w, { x: at, y: y0 + h / 2, z: c }, col));
  }
  // 아랫돌·허리띠(층 사이 가로대)·모서리 기둥
  if (level === 0) add('stone', alongX ? box(len + TH, 0.5, TH + 0.08, { y: 0.25, z: at }) : box(TH + 0.08, 0.5, len + TH, { x: at, y: 0.25 }));
  if (level === 1 && !low) {
    // v3.65: 층 사이 들보를 바깥으로 내밀고(두께 0.26) 앞·뒤엔 장선 끝을 줄지어 보인다
    const out1 = side === 'front' || side === 'right' ? 1 : -1;
    add('planksDark', alongX ? box(len + TH + 0.2, 0.26, TH + 0.2, { y: fh + 0.1, z: at + out1 * 0.06 }) : box(TH + 0.2, 0.26, len + TH + 0.2, { x: at + out1 * 0.06, y: fh + 0.1 }));
    if (alongX) {
      const n = Math.round(len / 0.6);
      for (let i = 0; i <= n; i++) add('planksDark', box(0.14, 0.14, 0.2, { x: -len / 2 + (i * len) / n, y: fh - 0.08, z: at + out1 * (TH / 2 + 0.1) }));
    }
  }
  // v3.65: 1층 모서리에 엇갈린 모퉁잇돌(회벽 상자 모서리가 밋밋하지 않게)
  if (level === 0 && !low) {
    const out0 = side === 'front' || side === 'right' ? 1 : -1;
    for (const sgn of [-1, 1]) for (let i = 0; i < Math.floor((fh - 0.5) / 0.38); i++) {
      const wq = i % 2 ? 0.34 : 0.56;
      const yq = 0.5 + 0.19 + i * 0.38;
      const cq = sgn * (len / 2 + TH / 2 - wq / 2 + 0.03);
      add('stone', alongX ? box(wq, 0.32, 0.08, { x: cq, y: yq, z: at + out0 * (TH / 2 + 0.02) }) : box(0.08, 0.32, wq, { x: at + out0 * (TH / 2 + 0.02), y: yq, z: cq }));
    }
  }
  for (const s of [-1, 1]) {
    const c = s * len / 2;
    add('planksDark', alongX ? box(0.2, h, 0.2, { x: c, y: y0 + h / 2, z: at }) : box(0.2, h, 0.2, { x: at, y: y0 + h / 2, z: c }));
  }
  // 허리판(v3.28): 여관·술집·상점은 1층 안쪽 벽 아랫부분에 판자를 대고 윗단에 가로대를 둔다(밋밋한 회반죽 벽 보완)
  if (level === 0 && !low && PUBLIC.has(tier)) {
    const inner = side === 'front' ? -1 : side === 'back' || side === 'left' ? 1 : -1;
    const o = at + inner * (TH / 2 + 0.022);
    for (const [a, b] of spans) {
      const w = b - a - 0.2;
      const c = (a + b) / 2;
      if (w <= 0.1) continue;
      add('planks', alongX ? box(w, 0.45, 0.044, { x: c, y: 0.725, z: o }) : box(0.044, 0.45, w, { x: o, y: 0.725, z: c }));
      add('planksDark', alongX ? box(w, 0.06, 0.07, { x: c, y: 0.98, z: o + inner * 0.012 }) : box(0.07, 0.06, w, { x: o + inner * 0.012, y: 0.98, z: c }));
    }
  }
  // 문틀·문 위 보
  if (side === 'front' && level === 0) {
    const top = low ? LOW : fh;
    const dh = Math.min(2.2, top);
    const vkDoor = vkReady() && !low; // 마을 키트 문틀이 대신한다(v3.53)
    if (!vkDoor) for (const s of [-1, 1]) add('planksDark', box(0.14, dh, TH + 0.1, { x: s * dg, y: dh / 2, z: at }));
    if (!low) {
      if (!vkDoor) add('planksDark', box(def.doorW + 0.3, 0.16, TH + 0.12, { y: dh + 0.08, z: at }));
      add('plaster', box(def.doorW, fh - dh - 0.16, TH, { y: dh + 0.16 + (fh - dh - 0.16) / 2, z: at }, col));
    }
  }
  // 창: 마을 키트가 없으면 안팎에 얇은 판을 붙인다.
  // 마을 키트가 있으면(v3.53) 바깥쪽은 나무 창틀 모듈(유리·창턱·덧문)로 바꾼다
  const out = side === 'front' || side === 'right' ? 1 : -1; // 바깥 방향(벽의 법선 부호)
  const ry = side === 'front' ? 0 : side === 'back' ? Math.PI : side === 'right' ? Math.PI / 2 : -Math.PI / 2;
  // 유리는 비치는 'pane'으로 바꿔 단다. 안쪽은 뚫린 구멍 둘레에 나무 틀·창턱을 댄다(v3.91)
  const addWin = (k, g) => add(k === 'window' ? 'pane' : k, g);
  {
    for (const [i, c] of cols.entries()) {
      for (const s of [-1, 1]) {
        const o = at + s * (TH / 2 + 0.01);
        if (vk && s !== out) {
          innerFrame(add, holes[i], alongX, at, s);
          continue;
        }
        if (vk) {
          const o2 = at + out * (TH / 2 + 0.004);
          const p = alongX ? { x: c, z: o2 } : { x: o2, z: c };
          addVk(addWin, wm, { ...p, y: wy - GC[wm] * ws, ry, s: ws });
          // 덧문: 1층 창 가운데 몇 개(등급·변·자리로 정해진다 — 난수를 안 쓴다)
          const sh = SHUT[wm];
          if (sh && (i + level * 2 + SIDES.indexOf(side) + tier.length) % 3 !== 1) addVk(add, sh, { ...p, y: wy - GC[wm] * ws, ry, s: ws });
          continue;
        }
        add('window', alongX ? box(0.8, 0.95, 0.04, { x: c, y: wy, z: o }) : box(0.04, 0.95, 0.8, { x: o, y: wy, z: c }));
        add('planksDark', alongX ? box(1.0, 0.1, 0.1, { x: c, y: wy - 0.52, z: o + s * 0.03 }) : box(0.1, 0.1, 1.0, { x: o + s * 0.03, y: wy - 0.52, z: c }));
      }
    }
  }
  // 바깥 목조 뼈대(v3.53): 2층 바깥 면에 창 옆 샛기둥과 모서리 버팀대. 1층은 회벽·아랫돌 그대로
  if (vk && !low && level === 1) {
    const o = at + out * (TH / 2 + 0.025);
    const beam = (a, yc, w, hh, rz) => add('planksDark', alongX
      ? box(w, hh, 0.05, { x: a, y: yc, z: o, rz })
      : box(0.05, hh, w, { x: o, y: yc, z: a, rx: -rz }));
    const hw2 = Math.max(HALFW[wm], SHUTW[wm] || 0) * ws - 0.04; // 샛기둥은 덧문 바깥에
    for (const c of cols) for (const sgn of [-1, 1]) beam(c + sgn * (hw2 + 0.1), y0 + h / 2, 0.13, h, 0);
    const bh = Math.min(h, 2.3) - 0.2;
    const run = 0.62;
    const L = Math.hypot(run, bh);
    for (const sgn of [-1, 1]) {
      const near = Math.min(...cols.map((c) => Math.abs(sgn * len / 2 - c)), 9);
      if (near < hw2 + 0.35 + run) continue; // 창에 걸리면 버팀대를 뺀다
      beam(sgn * (len / 2 - 0.1 - run / 2), y0 + 0.1 + bh / 2, 0.12, L, sgn * Math.atan2(run, bh));
    }
  }
  // 문틀(v3.53): 앞벽 1층 문에 나무 문틀 모듈
  if (vk && !low && side === 'front' && level === 0) {
    const dh = Math.min(2.2, fh);
    addVk(add, 'DoorFrame_Flat_WoodDark', { z: at + 0.04, sx: (dg + 0.16) / 0.79, sy: (dh + 0.14) / 2.3, sz: 1 });
  }
  // 덩굴(v3.53): 몇 집만 1층 앞벽 문 옆에 늘어진 덩굴
  if (vk && !low && level === 0 && ((side === 'front' && tier !== 'shop') || (side === 'right' && tier === 'manor'))) {
    const c = side === 'front' ? dg + 0.75 : -len / 2 + 0.9;
    const o = at + out * (TH / 2 + 0.03);
    addVk(add, tier === 'manor' ? 'Prop_Vine2' : 'Prop_Vine1', { ...(alongX ? { x: c, z: o } : { x: o, z: c }), y: fh - 0.05, ry, s: 0.9 });
  }
  // 박공(양옆 벽의 맨 위 세모)
  if (level === 1 && !low && (side === 'left' || side === 'right')) {
    const tri = new THREE.Shape();
    tri.moveTo(-hd - TH / 2, 0);
    tri.lineTo(hd + TH / 2, 0);
    tri.lineTo(0, RIDGE[tier]);
    tri.closePath();
    const g = new THREE.ExtrudeGeometry(tri, { depth: TH, bevelEnabled: false });
    add('plaster', xf(prep(g, col), { ry: Math.PI / 2, x: at - TH / 2, y: y1 }));
  }
  return { parts, fx };
}

// 지붕: 박공 두 쪽 + 용마루 + 처마
// v3.65: 한 장 판이던 지붕을 기와 줄(층마다 빛깔·기울기 조금씩 다름)로 얹고, 두꺼운 처마널·박공널·용마루 기와를 단다.
// 박공 쪽 처마도 0.45→0.7m로 내밀어 멀리서 상자에 판을 얹은 것처럼 보이지 않게 했다.
function roof(tier, def) {
  const { add, parts, fx } = kit();
  const hd = def.d / 2;
  const top = topOf(def, tier);
  const rh = RIDGE[tier];
  const over = 0.6;
  const run = hd + over;
  const rise = (rh * run) / hd;
  const L = Math.hypot(run, rise);
  const ang = Math.atan2(rise, run);
  const W = def.w + 1.4; // 박공 쪽 내밈 0.7m씩
  let seed = (def.w * 13.7 + def.d * 7.1 + rh * 3.3) % 1;
  const R = () => (seed = (seed * 9301 + 0.4927) % 1);
  const ROWS = Math.max(6, Math.round(L / 0.55));
  const rowL = L / ROWS;
  for (const s of [-1, 1]) {
    // 밑판(지붕 두께)
    add('planksDark', box(W - 0.06, 0.14, L + 0.05, { x: 0, y: top + rh - rise / 2 - 0.02, z: (s * run) / 2, rx: s * ang }));
    for (let r = 0; r < ROWS; r++) {
      const k = (r + 0.5) / ROWS - 0.5; // 처마(-0.5) → 용마루(+0.5)
      const along = -k * L; // 비탈을 따라 가운데에서 잰 거리(+ = 처마 쪽)
      const kick = r === 0 ? 0.07 : 0; // 맨 아랫줄은 살짝 들린다(처마 끝 휨)
      const a = s * (ang - kick);
      const c = 0.84 + R() * 0.26;
      const cy = top + rh - rise / 2 + 0.07 - along * Math.sin(ang) + (ROWS - r) * 0.006;
      const cz = (s * run) / 2 + s * along * Math.cos(ang);
      add('shingle', box(W, 0.09, rowL * 1.32, { x: (R() - 0.5) * 0.04, y: cy, z: cz, rx: a }, new THREE.Color(c, c * 0.97, c * 0.93).getHex()));
    }
    // 처마널(두껍게)과 그 밑 서까래 끝
    const ey = top - (rh * over) / hd - 0.06;
    add('planksDark', box(W + 0.04, 0.26, 0.12, { y: ey, z: s * (run + 0.02) }));
    const nR = Math.round(def.w / 0.7);
    for (let i = 0; i <= nR; i++) add('planksDark', box(0.1, 0.12, 0.5, { x: -def.w / 2 + (i * def.w) / nR, y: ey + 0.06 + 0.2, z: s * (run - 0.3), rx: s * ang }));
    // 박공널: 박공 끝 비탈을 따라 두꺼운 널
    for (const sx of [-1, 1]) add('planksDark', box(0.12, 0.3, L + 0.1, { x: sx * (W / 2 + 0.02), y: top + rh - rise / 2 + 0.02, z: (s * run) / 2, rx: s * ang }));
  }
  // 용마루: 뒤집은 V로 덮은 기와 + 끝 장식
  for (const s of [-1, 1]) add('shingle', box(W + 0.08, 0.1, 0.42, { y: top + rh + 0.13, z: s * 0.13, rx: s * 0.55 }, 0xb8b0a6));
  add('planksDark', box(W + 0.1, 0.12, 0.16, { y: top + rh + 0.06 }));
  return { parts, fx };
}

// 바닥·기초: 땅이 마루를 뚫지 않도록 아래로 깊게 내린 돌 기초
function base(tier, def) {
  const { add, parts, fx } = kit();
  const { w, d } = def;
  add('stone', box(w + 0.5, 2.6, d + 0.5, { y: -1.44 }));
  add('planks', box(w, 0.14, d, { y: -0.07 }));
  // 문 앞 디딤돌
  add('stone', box(def.doorW + 0.8, 0.22, 0.9, { y: -0.11, z: d / 2 + 0.55 }));
  // 굴뚝(뒷벽 바깥)
  const cx = w * 0.18;
  const CH = topOf(def, tier) + RIDGE[tier] + 0.7;
  if (vkReady()) {
    // 아래는 돌기둥, 지붕 위로 나온 윗부분(2.7m)은 마을 키트 굴뚝 모듈(v3.53+)
    add('stone', box(1.1, CH - 2.6, 0.8, { x: cx, y: (CH - 2.6) / 2, z: -d / 2 - 0.42 }));
    addVk(add, 'Prop_Chimney2', { x: cx, y: CH - 2.75, z: -d / 2 - 0.42, sx: 1.1, sy: 0.92, sz: 0.82 });
  } else {
    add('stone', box(1.1, CH, 0.7, { x: cx, y: CH / 2, z: -d / 2 - 0.42 }));
    add('stone', box(1.3, 0.16, 0.9, { x: cx, y: CH + 0.05, z: -d / 2 - 0.42 }));
  }
  if (PUBLIC.has(tier)) {
    // 문 곁에 걸린 간판: 기둥·팔·매단 판. 여관은 붉은 천, 술집은 술통, 상점은 쇠판과 꾸러미
    const sx = def.doorW / 2 + 1.1;
    add('planksDark', box(0.14, 3.2, 0.14, { x: sx, y: 1.6, z: d / 2 + 0.9 }));
    add('planksDark', box(0.14, 0.14, 1.1, { x: sx, y: 3.0, z: d / 2 + 0.4 }));
    add('planks', box(0.08, 0.7, 0.8, { x: sx, y: 2.45, z: d / 2 + 0.4 }));
    if (tier === 'inn') add('clothRed', box(0.1, 0.5, 0.62, { x: sx, y: 2.45, z: d / 2 + 0.4 }));
    else if (tier === 'tavern') barrel(add, sx + 0.18, 2.1, d / 2 + 0.4, 0.55);
    else {
      add('iron', box(0.1, 0.5, 0.62, { x: sx, y: 2.45, z: d / 2 + 0.4 }));
      add('planksDark', box(0.34, 0.3, 0.34, { x: sx + 0.2, y: 2.0, z: d / 2 + 0.4 }));
    }
  }
  fx.smokes.push(V(cx, topOf(def, tier) + RIDGE[tier] + 0.9, -d / 2 - 0.42));
  return { parts, fx };
}

// 2층 마루: 계단 구멍을 뚫는다
function slab(tier, def) {
  const { add, parts, fx } = kit();
  const hw = def.w / 2;
  const hd = def.d / 2;
  const st = def.stair;
  const y = def.floorH - 0.1;
  const sx0 = st.x - st.w / 2;
  const sx1 = st.x + st.w / 2;
  const piece = (xa, xb, za, zb) => {
    if (xb - xa < 0.05 || zb - za < 0.05) return;
    add('planks', box(xb - xa, 0.2, zb - za, { x: (xa + xb) / 2, y, z: (za + zb) / 2 }));
  };
  piece(-hw, sx0, -hd, hd);
  piece(sx1, hw, -hd, hd);
  piece(sx0, sx1, -hd, st.z1);
  piece(sx0, sx1, st.z0, hd);
  // 마루 밑 들보
  for (let i = -1; i <= 1; i += 2) add('planksDark', box(0.16, 0.2, def.d, { x: i * hw * 0.5, y: y - 0.2 }));
  return { parts, fx };
}

function stairs(tier, def) {
  const { add, parts, fx } = kit();
  const st = def.stair;
  const n = Math.round(def.floorH / 0.2);
  const run = (st.z0 - st.z1) / n;
  for (let i = 0; i < n; i++) {
    const top = ((i + 1) * def.floorH) / n;
    add('planks', box(st.w, top, run + 0.01, { x: st.x, y: top / 2, z: st.z0 - (i + 0.5) * run }));
  }
  const len = Math.hypot(st.z0 - st.z1, def.floorH);
  for (const s of [-1, 1]) add('planksDark', box(0.1, 0.3, len, { x: st.x + (s * st.w) / 2, y: def.floorH / 2 + 0.1, z: (st.z0 + st.z1) / 2, rx: Math.atan2(def.floorH, st.z0 - st.z1) }));
  return { parts, fx };
}

// 가구
export const bed = (add, x, y, z, ry = 0) => {
  if (addScan(add, 'bed', { x, y, z, ry, sx: 0.8 })) return;
  add('planks', box(1.0, 0.32, 2.0, { x, y: y + 0.16, z, ry }));
  add('plaster', box(0.9, 0.16, 1.9, { x, y: y + 0.4, z, ry }, 0xe8dcc0));
  add('clothRed', box(0.92, 0.08, 1.1, { x: x + Math.sin(ry) * -0.4, y: y + 0.5, z: z + Math.cos(ry) * -0.4, ry }));
  add('plaster', box(0.7, 0.14, 0.4, { x: x + Math.sin(ry) * 0.7, y: y + 0.55, z: z + Math.cos(ry) * 0.7, ry }, 0xf3eddd));
};
// 음식·부엌 소품(v3.90, nv_*): [이름, x, z, ry, y, 크기, 먼저 할 변환] 목록을 (ox,oy,oz) 자리에 ry만큼 돌려 놓는다. 자료가 없으면 아무것도 놓지 않는다
const WICK = 0.292; // nv_candle 심지 높이
const SCAN_WICK = 0.262; // 나무 촛대(scans.glb candle) 심지 높이
function lay(add, ox, oy, oz, list, ry = 0) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  for (const [n, x, z, r = 0, y = 0, k = 1, pre = null] of list) {
    const px = ox + x * c + z * s;
    const pz = oz - x * s + z * c;
    if (addScan(add, `nv_${n}`, { x: px, y: oy + y, z: pz, ry: ry + r, s: k }, pre) && n === 'candle') add.fx?.candles.push(V(px, oy + y + WICK * k, pz));
  }
}
// 식탁 차림 넷: 빵과 치즈 / 송어구이 / 냄비째 끓인 국 / 술과 소시지
const LIE = { rx: Math.PI / 2 };
const MEALS = [
  [['board', 0.02, 0, 0.2], ['loaf', -0.05, 0.01, 0.5, 0.026, 1.35], ['cheese', 0.13, 0.03, 1.9, 0.026, 1.2], ['plate', -0.5, -0.24], ['plate', 0.5, -0.24], ['plate', -0.5, 0.26], ['mug', -0.28, -0.3, 2.2], ['mug', 0.28, 0.3, 0.7], ['jug', 0.45, 0.12, 2.6, 0, 1.25], ['candle', -0.36, 0.06], ['apple', 0.27, -0.2, 0.4], ['apple', 0.35, -0.13, 2.1]],
  [['board', 0, 0, 0.1, 0, 1.15], ['trout', -0.03, 0, 1.4, 0.03, 0.85], ['bowl', -0.5, -0.24, 0.3], ['bowl', 0.5, 0.25, 1.4], ['plate', 0.5, -0.24], ['pitcher', -0.42, 0.18, 0.9], ['batard', 0.36, 0.04, 0.6, 0, 1.2], ['mug', 0.24, -0.3, 1.1], ['garlic', -0.22, 0.25, 0], ['candle', -0.5, 0.0]],
  [['potcopper', 0, 0, 0.7, 0, 1.15], ['ladle', 0.27, 0.05, 1.2], ['bowl', -0.48, -0.22, 0.5], ['bowl', 0.48, -0.24, 2.2], ['bowl', -0.45, 0.25, 1.1], ['rye', -0.27, 0.12, 0.4, 0, 1.4], ['jug', 0.5, 0.2, 3.5, 0, 1.25], ['mug', -0.24, -0.3, 0.2], ['candle', 0.28, -0.2]],
  [['mug', -0.5, -0.22, 0.4], ['mug', 0.44, -0.26, 2.6], ['mug', 0.12, 0.3, 1.2], ['jug', 0.02, -0.06, 0.8, 0, 1.4], ['board', -0.28, 0.1, 2.9, 0, 0.8], ['sausage', -0.32, 0.0, 0.5, 0.045, 1, LIE], ['cheese', -0.16, 0.16, 0.8, 0.02, 1.1], ['bottle', 0.34, 0.1, 0.5], ['candle', 0.18, -0.24]],
];
// 부엌 일감과 매다는 것
const hang = { rz: Math.PI / 2 }; // 줄기가 위로
function kitchen(add, x, z, w) {
  if (!addScan(add, 'desk', { x, y: 0, z, sx: w / 1.4, sz: 0.75, sy: 0.92 })) return;
  const e = w / 2;
  lay(add, x, 0.91, z, [['board', -0.1, 0.06, 0.15], ['carrot', -0.16, 0.02, 1.2, 0.026], ['carrot', -0.13, 0.08, 1.5, 0.026], ['mushroom', 0.02, 0.1, 0.4, 0.026, 1.2], ['mushroom', 0.05, 0.02, 2.4, 0.026], ['garlic', 0.24, 0.2, 0, 0, 1.1], ['garlic', 0.3, 0.14, 2],
    ['potclay', e - 0.2, -0.08, 0.5], ['cbowl', -e + 0.2, 0.05, 0.4, 0, 1.1], ['apple', -e + 0.17, 0.05, 0, 0.03], ['apple', -e + 0.24, 0.02, 1, 0.035], ['ladle', 0.12, 0.24, 0.2], ['bottle', 0.2, -0.16, 1], ['bottle', 0.0, -0.18, 2, 0, 0.8], ['pitcher', -0.3, -0.16, 0.7]]);
  // 아래: 채소 상자와 호박
  produce(add, x - e * 0.45, 0, z, 'carrot', 0.1);
  lay(add, x + e * 0.35, 0, z, [['squash', 0, 0.05, 0, 0, 2], ['squash', 0.2, -0.05, 1.3, 0, 1.6], ['squash', -0.16, -0.08, 2.4, 0, 1.5]]);
}
// 장대에 매단 약초·소시지·마늘
function hangers(add, x, y, z, w) {
  if (!addScan(add, 'nv_oregano', { x: x - w * 0.4, y: y - 0.17, z, s: 1.4 }, hang)) return;
  add('planksDark', cyl(0.02, 0.02, w + 0.1, 6, { x, y, z, rz: Math.PI / 2 }));
  addScan(add, 'nv_sausage', { x: x - w * 0.2, y: y - 0.31, z, s: 1.3 });
  addScan(add, 'nv_rosemary', { x, y: y - 0.2, z, s: 1.1 }, hang);
  addScan(add, 'nv_sausage', { x: x + w * 0.2, y: y - 0.31, z, s: 1.3, ry: 0.5 });
  addScan(add, 'nv_oregano', { x: x + w * 0.4, y: y - 0.17, z, s: 1.4, ry: 2 }, hang);
}
// 채소가 담긴 나무 궤짝. 겹쳐 쌓되 자리·방향은 순번으로 정해 난수를 쓰지 않는다
const PILE = { apple: [4, 3, 0.085, 1], carrot: [6, 2, 0.045, 1], squash: [3, 2, 0.115, 1.15], garlic: [5, 4, 0.066, 1.2], rye: [2, 2, 0.13, 1.15], batard: [2, 2, 0.13, 1.1], mushroom: [5, 3, 0.062, 1.5] };
function produce(add, x, y, z, what, ry = 0, k = 1) {
  if (!addScan(add, 'nv_crate', { x, y, z, ry, s: k })) return false;
  const [nz, nx, gap, s] = PILE[what];
  const list = [];
  for (let i = 0; i < nz * nx; i++) {
    const a = Math.floor(i / nx) - (nz - 1) / 2;
    const b = (i % nx) - (nx - 1) / 2;
    const long = what === 'carrot';
    list.push([what, (b * (long ? 0.1 : gap) + ((i * 7) % 5 - 2) * 0.004) * k, (a * (long ? 0.05 : gap) + ((i * 3) % 5 - 2) * 0.004) * k, long ? Math.PI / 2 + ((i * 5) % 7 - 3) * 0.1 : i * 2.4, (0.095 + ((i * 11) % 4) * 0.012) * k, s * k]);
  }
  lay(add, x, y, z, list, ry);
  return true;
}
export const table = (add, x, y, z, w = 1.6, d = 0.9, ry = 0, meal = -1) => {
  if (addScan(add, 'desk', { x, y, z, ry, sx: w / 1.4, sz: d / 0.88, sy: 0.8 })) {
    if (meal >= 0 && scanReady('nv_plate')) return void lay(add, x, y + 0.79, z, MEALS[meal % MEALS.length], ry);
    if (meal === -2) return;
    addScan(add, 'candle', { x, y: y + 0.79, z, s: 0.8 });
    add.fx?.candles.push(V(x, y + 0.79 + SCAN_WICK * 0.8, z));
    addScan(add, 'bowl', { x: x + 0.3 * Math.cos(ry), y: y + 0.79, z: z - 0.3 * Math.sin(ry), s: 0.7 });
    return;
  }
  add('planks', box(w, 0.08, d, { x, y: y + 0.76, z, ry }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const lx = sx * (w / 2 - 0.1);
    const lz = sz * (d / 2 - 0.1);
    add('planks', box(0.09, 0.76, 0.09, { x: x + lx * Math.cos(ry) + lz * Math.sin(ry), y: y + 0.38, z: z - lx * Math.sin(ry) + lz * Math.cos(ry) }));
  }
};
export const chair = (add, x, y, z, ry = 0) => {
  if (addScan(add, 'chair', { x, y, z, ry })) return;
  add('planks', box(0.42, 0.06, 0.42, { x, y: y + 0.45, z, ry }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('planks', box(0.05, 0.45, 0.05, { x: x + sx * 0.17, y: y + 0.22, z: z + sz * 0.17 }));
  add('planks', box(0.42, 0.5, 0.05, { x: x + Math.sin(ry) * -0.2, y: y + 0.72, z: z + Math.cos(ry) * -0.2, ry }));
};
// 선반 칸(높이 0.36·0.615·0.885·1.17·1.52m)에 채우는 그릇과 먹을거리
const STOCK = [
  [['potclay', -0.42, 0, 0.4, 1.52, 0.9], ['cbowl', 0.02, 0, 0.3, 1.52], ['jug', 0.4, 0, 0.9, 1.52, 1.3], ['bottle', -0.48, 0, 0, 1.17], ['bottle', -0.27, 0.02, 1, 1.17, 0.9], ['pitcher', -0.02, 0, 0.8, 1.17], ['mug', 0.2, 0.06, 0.5, 1.17], ['mug', 0.33, 0.02, 1.9, 1.17], ['mug', 0.47, 0.06, 2.7, 1.17],
    ['bowl', 0.02, 0.02, 0, 0.885], ['bowl', 0.02, 0.02, 1, 0.917], ['plate', 0.25, 0.02, 0, 0.885], ['plate', 0.25, 0.02, 1, 0.897], ['plate', 0.25, 0.02, 2, 0.909], ['jug', 0.46, 0.02, 2.4, 0.885], ['rye', 0.28, 0.02, 0.4, 0.615, 1.3], ['loaf', 0.48, 0, 0.2, 0.615, 1.2], ['squash', -0.4, 0.02, 0, 0.362, 1.5], ['squash', -0.16, 0.04, 2, 0.362, 1.3]],
  [['jug', -0.46, 0, 0.6, 1.52, 1.3], ['jug', -0.24, 0.02, 1.9, 1.52, 1.2], ['bottle', 0.05, 0, 0.6, 1.52], ['potclay', 0.38, 0, 1.4, 1.52, 0.85], ['cbowl', -0.36, 0, 0.7, 1.17, 1.1], ['apple', -0.4, 0.02, 0, 1.2], ['apple', -0.32, -0.02, 1.4, 1.2], ['bottle', -0.02, -0.03, 0.2, 1.17], ['bottle', 0.2, 0.02, 1.2, 1.17, 0.85], ['pitcher', 0.44, 0, 2.2, 1.17],
    ['batard', 0.05, 0.02, 0.3, 0.885, 1.3], ['batard', 0.27, 0.03, 0.7, 0.885, 1.3], ['cheese', 0.48, 0.05, 1.4, 0.885, 1.4], ['garlic', 0.24, 0.05, 0, 0.615, 1.2], ['garlic', 0.32, 0, 1, 0.615, 1.2], ['garlic', 0.4, 0.06, 2, 0.615, 1.1], ['potclay', -0.4, 0, 0.2, 0.362, 0.75], ['squash', -0.1, 0.04, 1, 0.362, 1.4]],
];
export const shelf = (add, x, y, z, ry = 0, w = 1.4) => {
  if (addScan(add, 'shelf', { x, y, z, ry, sx: w / 1.4, sy: 0.9, sz: 0.68 })) {
    for (let i = 0; i < 3; i++) {
      const o = (i - 1) * 0.36 * w / 1.4;
      addScan(add, ['books', 'pot_clay', 'basket_tall'][i], { x: x + o * Math.cos(ry), y: y + [0.885, 0.615, 0.362][i], z: z - o * Math.sin(ry), ry, s: [0.75, 0.55, 0.6][i] });
    }
    lay(add, x, y, z, STOCK[Math.abs(Math.round(x * 5)) % 2].map(([n, ox, ...q]) => [n, ox * w / 1.4, ...q]), ry);
    return;
  }
  add('planks', box(w, 1.9, 0.38, { x, y: y + 0.95, z, ry }));
  for (let i = 0; i < 4; i++) add('planks', box(w - 0.1, 0.05, 0.36, { x, y: y + 0.35 + i * 0.42, z, ry }));
  for (let i = 0; i < 3; i++) add('clothRed', box(0.28, 0.26, 0.2, { x: x + (i - 1) * 0.4 * Math.cos(ry), y: y + 0.52 + i * 0.42, z: z - (i - 1) * 0.4 * Math.sin(ry) }));
};
export const chest = (add, x, y, z, ry = 0) => {
  if (addScan(add, 'chest', { x, y, z, ry })) return;
  add('planks', box(0.9, 0.5, 0.55, { x, y: y + 0.25, z, ry }));
  add('iron', box(0.92, 0.07, 0.57, { x, y: y + 0.38, z, ry }));
  add('planks', box(0.92, 0.14, 0.57, { x, y: y + 0.55, z, ry }));
};
export const rug = (add, x, y, z, w, d, ry = 0) => add('clothRed', box(w, 0.025, d, { x, y: y + 0.02, z, ry }));
// 숯불 자리(v3.91): 재를 깔고 숯덩이를 두 겹으로 쌓는다. 자리·크기는 순번으로 정한다(난수 없음)
// mat: 'ember' 달아오른 숯, 'coalRock' 꺼진 숯
export function emberBed(add, x, y, z, w, d, round = false, mat = 'ember') {
  add('ash', round ? cyl(w / 2, w / 2, 0.012, 20, { x, y: y + 0.004, z }) : box(w, 0.012, d, { x, y: y + 0.004, z }));
  const step = 0.068;
  const nx = Math.round(w / step);
  const nz = Math.round(d / step);
  for (let l = 0; l < 2; l++) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const h = (i * 37 + j * 61 + l * 23) % 17;
    const px = ((i + 0.5) / nx - 0.5) * w + ((h % 5) - 2) * 0.011;
    const pz = ((j + 0.5) / nz - 0.5) * d + ((h % 7) - 3) * 0.009;
    const e = Math.hypot(px / (w / 2), pz / (d / 2)); // 가운데로 갈수록 수북하다
    if (e > (round ? 0.98 : 1.36) - l * 0.5) continue;
    addRock(add, h % 2 ? 'peb_c' : 'peb_a', { x: x + px, y: y + 0.01 + l * 0.045 + Math.max(0, 1 - e) * 0.02, z: z + pz, ry: h * 1.7, rz: (h % 3 - 1) * 0.5, s: 0.047 + (h % 6) * 0.005, sy: 0.055 + (h % 4) * 0.008 }, mat);
  }
}
function hearth(add, fx, def) {
  const x = def.w * 0.18;
  const z = -def.d / 2 + 0.55;
  add('stone', box(1.9, 0.45, 0.9, { x, y: 0.22, z }));
  add('stone', box(0.35, 1.5, 0.9, { x: x - 0.8, y: 0.75, z }));
  add('stone', box(0.35, 1.5, 0.9, { x: x + 0.8, y: 0.75, z }));
  add('stone', box(1.9, 0.35, 0.9, { x, y: 1.5, z }));
  add('stone', box(1.2, 1.0, 0.5, { x, y: 2.2, z: z - 0.2 }));
  add('stone', box(1.3, 1.25, 0.08, { x, y: 1.0, z: z - 0.4 }, 0x5a5049)); // 그을린 뒷벽(v3.91): 예전에는 불 뒤로 방 벽판이 보였다
  if (realRocks()) emberBed(add, x + 0.06, 0.45, z - 0.04, 0.92, 0.5);
  else add('coal', box(1.0, 0.1, 0.5, { x, y: 0.5, z: z + 0.05 }));
  for (const a of [-0.2, 0.2]) add('barkDark', cyl(0.07, 0.07, 0.8, 6, { x: x + a, y: 0.55, z: z + 0.1, rz: Math.PI / 2, ry: a * 2 }));
  // 벽난로 둘레 살림(v3.90): 선반 위 그릇과 촛대, 불가의 냄비, 앞에 낮은 걸상
  lay(add, x, 1.675, z + 0.24, [['candle', -0.78, 0.05], ['pitcher', -0.52, 0, 0.6], ['cbowl', -0.18, 0.02, 0.4], ['mug', 0.08, 0.05, 2.5], ['pan', 0.42, 0.02, 0.33, 0, 0.8], ['candle', 0.76, 0.05]]);
  lay(add, x, 0.45, z, [['potcopper', -0.42, 0.24, 0.9, 0, 1.2]]);
  if (scanReady('nv_potcopper')) add('barkDark', cyl(0.135, 0.135, 0.02, 16, { x: x - 0.42, y: 0.572, z: z + 0.24 })); // 냄비 속 국: 숯불 판이 냄비 바닥을 뚫고 비치지 않게 덮는다
  lay(add, x, 0, z, [['bench', -0.75, 0.95, 1.2]]);
  fx.fires.push({ p: V(x, 0.62, z + 0.05), s: 0.7, low: true, fine: true });
  fx.hearths.push({ p: V(x + 0.04, 0.53, z - 0.02), s: 1 });
  fx.lights.push({ p: V(x, 1.1, z + 0.5), kind: 'torch', pri: 1 }); // 벽난로 빛은 점광원 풀에서 먼저 뽑힌다
}

// 붙박이: 벽난로·기본 침대만. 나머지 가구는 집에 놓은 물건이 자리(slot)에 선다(models/furniture.js).
// 여관은 집이 아니라 붙박이로 다 갖춘다(카운터·식탁·통, 2층 방).
const barrel = (add, x, y, z, k = 1) => {
  if (addScan(add, 'barrel', { x, y, z, s: 1.04 * k, ry: x * 5 + z * 3 })) return;
  add('planks', cyl(0.38 * k, 0.36 * k, 0.9 * k, 10, { x, y: y + 0.45 * k, z }));
  for (const h of [0.2, 0.7]) add('iron', cyl(0.4 * k, 0.4 * k, 0.05, 10, { x, y: y + h * k, z }));
};
const crate = (add, x, y, z, k = 1) => {
  if (addScan(add, 'box', { x, y, z, sx: 0.88 * k, sy: 1.6 * k, sz: 1.35 * k })) return;
  add('planks', box(0.7 * k, 0.55 * k, 0.55 * k, { x, y: y + 0.28 * k, z }));
  add('planks', box(0.74 * k, 0.06, 0.59 * k, { x, y: y + 0.55 * k, z }));
};
function decor0Base(tier, def) {
  const { add, parts, fx } = kit();
  hearth(add, fx, def);
  if (!PUBLIC.has(tier)) {
    bed(add, -def.w / 2 + 0.8, 0, -def.d / 2 + 1.25, 0);
    return { parts, fx };
  }
  if (tier === 'tavern') {
    // 긴 술청과 높은 의자, 뒤 선반·술통, 둘러앉는 식탁
    add('planks', box(5.2, 1.05, 0.7, { x: -0.4, y: 0.52, z: -2.0 }));
    add('planks', box(5.4, 0.08, 0.9, { x: -0.4, y: 1.08, z: -2.0 }));
    for (const sx of [-2.4, -1.4, -0.4, 0.6, 1.6]) if (!addScan(add, 'nv_stool', { x: sx, y: 0, z: -1.2, ry: sx * 2, sx: 0.8, sz: 0.8, sy: 1.1 })) add('planks', cyl(0.2, 0.2, 0.7, 8, { x: sx, y: 0.35, z: -1.2 }));
    lay(add, -0.4, 1.12, -2.0, [['candle', -2.35, 0.1], ['jug', -2.0, -0.05, 0.8, 0, 1.3], ['mug', -1.75, 0.18, 2], ['mug', -1.6, 0.05, 0.6], ['bottle', -1.2, -0.2, 0.4], ['bottle', -1.0, -0.22, 1.4, 0, 0.85], ['bottle', -0.82, -0.18, 2.4],
      ['board', -0.25, 0.08, 0.2], ['sausage', -0.34, -0.02, 0.6, 0.045, 1.1, LIE], ['cheese', -0.1, 0.14, 1.2, 0.026, 1.3], ['mug', 0.35, 0.2, 1], ['mug', 0.95, 0.16, 2.8], ['pitcher', 1.25, -0.1, 2.2], ['loaf', 1.65, 0.02, 0.3, 0, 1.35], ['batard', 1.95, 0.1, 1.1, 0, 1.3], ['candle', 2.35, 0.1]]);
    hangers(add, 0.9, 2.45, -3.45, 1.4);
    for (const sx of [-2.9, -1.9, 1.6, 2.6]) barrel(add, sx, 0, -3.15);
    shelf(add, -0.4, 0, -3.55, 0, 2.2);
    for (const [tx, tz, meal] of [[-2.3, 1.9, 3], [-0.4, 2.2, 0], [2.6, 2.0, 2], [3.7, 0.2, 3]]) {
      table(add, tx, 0, tz, 1.5, 0.9, 0, meal);
      chair(add, tx - 0.5, 0, tz - 0.8, 0);
      chair(add, tx + 0.5, 0, tz - 0.8, 0);
      chair(add, tx, 0, tz + 0.8, Math.PI);
    }
    barrel(add, 4.3, 0, 2.9);
    rug(add, 0.6, 0, 0.8, 4.2, 1.8);
    fx.lights.push({ p: V(-0.4, 1.7, -0.9), kind: 'torch' });
    return { parts, fx };
  }
  if (tier === 'shop') {
    // 가로 판매대, 뒤 선반 세 줄, 앞쪽 진열 상자·통·진열대
    add('planks', box(4.4, 1.05, 0.7, { x: -0.2, y: 0.52, z: -1.7 }));
    add('planks', box(4.6, 0.08, 0.9, { x: -0.2, y: 1.08, z: -1.7 }));
    for (const sx of [-2.0, -0.2, 1.6]) shelf(add, sx, 0, -3.55, 0, 1.6);
    for (const [cx, cz] of [[3.6, -2.6], [4.2, -2.6], [3.9, -2.0]]) crate(add, cx, 0, cz);
    crate(add, 3.9, 0.55, -2.6);
    lay(add, -0.2, 1.12, -1.7, [['potclay', -1.95, -0.05, 0.4], ['jug', -1.6, 0.1, 1.2, 0, 1.2], ['jug', -1.4, -0.08, 2.6, 0, 1.2], ['bottle', -1.1, 0.05], ['bottle', -0.9, -0.12, 1], ['cbowl', 0.75, 0.05, 0.3, 0, 1.2], ['garlic', 0.72, 0.03, 0, 0.03], ['garlic', 0.79, 0.07, 2, 0.03], ['rye', 1.2, 0.08, 0.5, 0, 1.4], ['loaf', 1.5, -0.02, 1.1, 0, 1.35], ['batard', 1.8, 0.1, 0.4, 0, 1.3], ['candle', 2.1, -0.15]]);
    hangers(add, 0.7, 2.45, -3.45, 1.0);
    barrel(add, 4.2, 0, -0.8);
    barrel(add, -3.4, 0, -3.2);
    table(add, 3.4, 0, 1.4, 1.4, 0.8, 0, -2);
    for (const [cx, cz, what] of [[2.95, 1.4, 'rye'], [3.4, 1.4, 'batard'], [3.85, 1.4, 'mushroom']]) if (!produce(add, cx, 0.79, cz, what)) crate(add, cx, 0.85, cz, 0.45);
    table(add, 0.6, 0, 2.2, 1.6, 0.8, 0, -2);
    for (const [cx, cz, what] of [[0.05, 2.2, 'apple'], [0.42, 2.2, 'carrot'], [0.79, 2.2, 'garlic'], [1.16, 2.2, 'squash']]) if (!produce(add, cx, 0.79, cz, what)) crate(add, cx, 0.85, cz, 0.45);
    rug(add, 0.8, 0, 0.5, 3.4, 1.6);
    fx.lights.push({ p: V(-0.2, 1.7, -0.7), kind: 'torch' });
    return { parts, fx };
  }
  // 여관: 카운터(왼쪽 뒤)와 의자, 뒤쪽 통과 선반
  add('planks', box(3.6, 1.05, 0.7, { x: -2.6, y: 0.52, z: -1.1 }));
  add('planks', box(3.8, 0.08, 0.9, { x: -2.6, y: 1.08, z: -1.1 }));
  for (const sx of [-3.6, -2.6, -1.6]) chair(add, sx, 0, -0.35, Math.PI);
  for (const sx of [-3.6, -1.9]) barrel(add, sx, 0, -3.15);
  shelf(add, -2.6, 0, -3.5, 0, 1.6);
  lay(add, -2.6, 1.12, -1.1, [['candle', -1.65, 0], ['jug', -1.35, -0.1, 0.5, 0, 1.3], ['mug', -1.15, 0.15, 2], ['mug', -1.0, 0.02, 0.8], ['mug', -1.12, -0.18, 1.4], ['bottle', 0.35, -0.2], ['bottle', 0.52, -0.12, 2, 0, 0.85], ['board', 0.9, 0.08, 0.15], ['loaf', 0.84, 0.07, 0.4, 0.026, 1.35], ['cheese', 1.02, 0.12, 1.6, 0.026, 1.3], ['bowl', 1.35, 0.15], ['bowl', 1.35, 0.15, 0, 0.032], ['bowl', 1.35, 0.15, 0, 0.064], ['candle', 1.65, -0.15]]);
  // 부엌(v3.90): 선반과 벽난로 사이 뒷벽에 조리대, 벽에 국자 걸이, 위에 매단 약초와 소시지
  kitchen(add, -0.25, -3.25, 1.7);
  addScan(add, 'nv_rack', { x: -0.95, y: 1.35, z: -3.6, ry: -Math.PI / 2, s: 1.3 });
  hangers(add, -0.25, 2.45, -3.45, 1.6);
  // 식탁 셋과 의자
  for (const [tx, tz, meal] of [[1.6, 1.0, 0], [3.8, 0.1, 1], [3.4, 2.4, 2]]) {
    table(add, tx, 0, tz, 1.6, 0.9, 0, meal);
    chair(add, tx - 0.5, 0, tz - 0.8, 0);
    chair(add, tx + 0.5, 0, tz - 0.8, 0);
    chair(add, tx - 0.5, 0, tz + 0.8, Math.PI);
    chair(add, tx + 0.5, 0, tz + 0.8, Math.PI);
  }
  rug(add, 2.6, 0, 1.2, 4.6, 3.0);
  fx.lights.push({ p: V(-2.6, 1.6, -0.2), kind: 'torch' });
  return { parts, fx };
}

// 공용 건물은 방 가운데에도 등을 하나 더 단다(어두운 실내가 검게 뭉개지지 않게)
function decor0(tier, def) {
  const r = decor0Base(tier, def);
  if (PUBLIC.has(tier)) r.fx.lights.push({ p: V(0.8, 2.2, 1.6), kind: 'lamp' });
  return r;
}
function decor1(tier, def) {
  const { add, parts, fx } = kit();
  if (!PUBLIC.has(tier)) return { parts, fx };
  const y = def.floorH;
  const hw = def.w / 2;
  const hd = def.d / 2;
  if (tier === 'tavern') {
    // 다락: 모여 앉는 긴 탁자와 쌓인 술통, 구석 잠자리 둘
    for (const [tx, tz] of [[1.2, 0.2], [1.2, 2.2]]) {
      table(add, tx, y, tz, 2.6, 0.9, 0, tz > 1 ? 3 : 0);
      chair(add, tx - 0.8, y, tz - 0.8, 0);
      chair(add, tx + 0.8, y, tz - 0.8, 0);
      chair(add, tx - 0.8, y, tz + 0.8, Math.PI);
      chair(add, tx + 0.8, y, tz + 0.8, Math.PI);
    }
    for (const x of [-1.8, 3.2]) bed(add, x, y, -hd + 1.25, 0);
    for (const x of [-0.6, 0.4, 1.4]) barrel(add, x, y, -hd + 0.7);
    rug(add, 1.2, y, 1.2, 4.2, 3.6);
    fx.lights.push({ p: V(1.2, y + 1.4, 1.0), kind: 'torch' });
    return { parts, fx };
  }
  if (tier === 'shop') {
    // 창고 다락: 상자·통을 쌓은 곳, 장부 책상
    for (const x of [-1.8, -0.8, 0.2, 1.2, 2.2, 3.2]) {
      crate(add, x, y, -hd + 0.5);
      crate(add, x, y, -hd + 1.2);
    }
    crate(add, -0.8, y + 0.55, -hd + 0.5);
    crate(add, 2.2, y + 0.55, -hd + 1.2);
    for (const x of [3.9, 4.4]) barrel(add, x, y, -hd + 1.0);
    chest(add, -1.8, y, 0.6, 0);
    chest(add, -0.6, y, 0.6, 0);
    table(add, 2.4, y, 1.8, 1.6, 0.8);
    chair(add, 2.4, y, 2.5, Math.PI);
    fx.lights.push({ p: V(1.5, y + 1.4, 1.2), kind: 'torch' });
    return { parts, fx };
  }
  // 손님방 넷: 뒷벽 따라 침대·상자
  for (const x of [-1.6, 0.5, 2.6, 4.2]) {
    bed(add, x, y, -hd + 1.25, 0);
    chest(add, x, y, -hd + 2.7, 0);
  }
  rug(add, 1.0, y, 1.0, 5.0, 2.4);
  table(add, 3.4, y, 2.4, 1.4, 0.8);
  chair(add, 3.4, y, 3.1, Math.PI);
  fx.lights.push({ p: V(1.5, y + 1.4, 0.5), kind: 'torch' });
  return { parts, fx };
}

// 집 하나의 조각 모음. 화면(town-view)이 조각별로 묶음을 만들어 보이고 감춘다.
export function homeKit(tier, def) {
  const out = { base: base(tier, def), roof: roof(tier, def), slab: slab(tier, def), stairs: stairs(tier, def), decor0: decor0(tier, def), decor1: decor1(tier, def), walls: {} };
  for (const side of ['front', 'back', 'left', 'right']) {
    out.walls[side] = { w0: wall(tier, def, side, 0, false), w0low: wall(tier, def, side, 0, true), w1: wall(tier, def, side, 1, false), w1low: wall(tier, def, side, 1, true) };
  }
  return out;
}
