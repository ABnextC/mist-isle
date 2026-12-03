// 집 내부(v3.23): 벽 선분·문·계단·2층. 모든 이동은 resolve()를 지나므로 거기서 벽을 밀어낸다.
// 배치는 data/housing.json interiors 하나에서 나오고, 화면도 같은 값으로 벽을 세운다.
// 지역 좌표: 집터 중심이 원점, +z가 문 쪽. 월드로는 집터 rot만큼 돈다(three.js rotation.y와 같은 방향).
// 월드 선분은 지을 때 한 번만 3~5자리로 굳힌다. 틱마다 삼각함수를 쓰지 않는다(재현성).
import { plotPos } from './housing.js';

const r3 = (v) => Math.round(v * 1000) / 1000;
const r5 = (v) => Math.round(v * 100000) / 100000;
const MARGIN = 0.6; // 벽 바깥으로 '안'으로 치지 않는 여유

// 마을 공용 건물의 월드 자리: 마을 + (dx, dz), 방향 rot
export function buildingPos(ctx, p) {
  const t = ctx.data.settlements[p.at];
  return { x: t.x + p.dx, z: t.z + p.dz, rot: p.rot };
}

export function interiorDef(ctx, tier) {
  return ctx.data.housing.interiors?.[tier] || null;
}

function makeBuilding(ctx, p, h, kind = 'home') {
  const def = interiorDef(ctx, h.tier);
  if (!def) return null;
  const q = kind === 'home' ? plotPos(ctx, p) : buildingPos(ctx, p);
  const c = r5(Math.cos(q.rot));
  const s = r5(Math.sin(q.rot));
  const toW = (lx, lz) => [r3(q.x + lx * c + lz * s), r3(q.z - lx * s + lz * c)];
  const toL = (x, z) => [(x - q.x) * c - (z - q.z) * s, (x - q.x) * s + (z - q.z) * c];
  const hw = def.w / 2;
  const hd = def.d / 2;
  const st = def.stair;
  const sx0 = st.x - st.w / 2;
  const sx1 = st.x + st.w / 2;
  const L = [[], []]; // 층별 지역 선분 [x1,z1,x2,z2]
  const dg = def.doorW / 2;
  for (const f of [0, 1]) {
    L[f].push([-hw, -hd, hw, -hd]); // 뒷벽
    L[f].push([-hw, -hd, -hw, hd]); // 왼벽
    L[f].push([hw, -hd, hw, hd]); // 오른벽
    if (f === 0) {
      L[f].push([-hw, hd, -dg, hd]); // 앞벽: 문 틈
      L[f].push([dg, hd, hw, hd]);
    } else L[f].push([-hw, hd, hw, hd]);
    // 계단 옆벽(양쪽 층 모두)
    L[f].push([sx0, st.z1, sx0, st.z0]);
    L[f].push([sx1, st.z1, sx1, st.z0]);
  }
  L[0].push([sx0, st.z1, sx1, st.z1]); // 1층에선 계단 윗끝을 막는다
  L[1].push([sx0, st.z0, sx1, st.z0]); // 2층에선 계단 아랫끝을 막는다
  const segs = L.map((list) => list.map(([a, b, cc, d]) => [...toW(a, b), ...toW(cc, d)]));
  // 바닥 높이: 발밑 땅의 가장 높은 곳 + 얕은 단. 땅이 마룻바닥을 뚫지 않는다
  let top = -1e9;
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) top = Math.max(top, ctx.terrain.height(...toW((i / 4) * (hw + 0.8), (j / 4) * (hd + 0.8))));
  const [dx, dz] = toW(0, hd);
  return { plot: p.id, id: p.id, kind, tier: h.tier, x: q.x, z: q.z, rot: q.rot, c, s, def, segs, base: r3(top + 0.08), toL, toW, door: [dx, dz], rad: Math.hypot(hw, hd) + MARGIN };
}

export function buildInteriors(ctx) {
  const list = [];
  for (const p of ctx.data.housing.plots) {
    const h = ctx.state.houses?.[p.id];
    if (!h) continue;
    const b = makeBuilding(ctx, p, h);
    if (b) list.push(b);
  }
  // 마을 공용 건물(여관 같은 것): 늘 서 있다(v3.25)
  for (const p of ctx.data.housing.buildings || []) {
    const b = makeBuilding(ctx, p, { tier: p.layout }, p.kind);
    if (b) list.push(b);
  }
  return {
    list,
    at(x, z) {
      for (const b of list) {
        if ((x - b.x) ** 2 + (z - b.z) ** 2 > b.rad * b.rad) continue;
        const [lx, lz] = b.toL(x, z);
        if (Math.abs(lx) <= b.def.w / 2 + MARGIN && Math.abs(lz) <= b.def.d / 2 + MARGIN) return b;
      }
      return null;
    },
    byPlot: (id) => list.find((b) => b.plot === id) || null,
  };
}

// 선분과 점(반지름 R)의 가장 가까운 점
function closest(x, z, s) {
  const dx = s[2] - s[0];
  const dz = s[3] - s[1];
  const t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz)));
  return [s[0] + dx * t, s[1] + dz * t];
}

const cross = (ax, az, bx, bz, cx, cz) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
function crosses(x1, z1, x2, z2, s) {
  const d1 = cross(s[0], s[1], s[2], s[3], x1, z1);
  const d2 = cross(s[0], s[1], s[2], s[3], x2, z2);
  const d3 = cross(x1, z1, x2, z2, s[0], s[1]);
  const d4 = cross(x1, z1, x2, z2, s[2], s[3]);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

// resolve()에서 부른다: 벽을 밀어내고, 계단 위에서 층을 바꾼다. 가까운 집이 없으면 그대로 돌려준다.
export function resolveInterior(ctx, a, nx, nz) {
  const I = ctx.obstacles.interiors;
  if (!I || !I.list.length) {
    if (a.floor) a.floor = 0;
    return [nx, nz];
  }
  const R = ctx.cfg.move.radius;
  const fl = a.floor || 0;
  const b = I.at(nx, nz) || I.at(a.x, a.z);
  if (!b) {
    if (a.floor) a.floor = 0;
    return [nx, nz];
  }
  const segs = b.segs[fl];
  for (const s of segs) {
    if (!crosses(a.x, a.z, nx, nz, s)) continue;
    // 한 걸음에 벽을 뚫지 못한다. 빠른 걸음은 벽을 따라 미끄러지고, 그래도 가로지르면 선다.
    const wx = s[2] - s[0];
    const wz = s[3] - s[1];
    const wl = Math.hypot(wx, wz);
    const k = ((nx - a.x) * wx + (nz - a.z) * wz) / (wl * wl);
    nx = a.x + wx * k;
    nz = a.z + wz * k;
    for (const o of segs) if (crosses(a.x, a.z, nx, nz, o)) return [a.x, a.z];
    break;
  }
  for (let pass = 0; pass < 2; pass++) {
    for (const s of segs) {
      const [px, pz] = closest(nx, nz, s);
      const dx = nx - px;
      const dz = nz - pz;
      const d = Math.hypot(dx, dz);
      if (d < R && d > 1e-6) {
        nx = px + (dx / d) * R;
        nz = pz + (dz / d) * R;
      }
    }
  }
  if (a.floor !== undefined) {
    const [lx, lz] = b.toL(nx, nz);
    const st = b.def.stair;
    if (Math.abs(lx - st.x) <= st.w / 2 && lz <= st.z0 && lz >= st.z1) {
      const t = (st.z0 - lz) / (st.z0 - st.z1);
      if (fl === 0 && t >= 0.5) a.floor = 1;
      else if (fl === 1 && t < 0.5) a.floor = 0;
    }
  }
  return [nx, nz];
}

// 서 있는 곳의 높이. 집 밖이면 땅, 안이면 마루/계단, 문 앞은 땅에서 마루로 이어준다.
// 건물 둘레 돌아가기(v3.26): 출발점에서 도착점까지 곧장 가는 선이 건물(부풀린 바닥 사각형)을 가로지르면,
// 돌아갈 모서리 하나를 돌려준다. 시작이나 도착이 건물 곁(부푼 사각형 안)이면 null(안으로 드나드는 길이다).
function segHitsBox(x0, z0, x1, z1, hw, hd) {
  let t0 = 0;
  let t1 = 1;
  for (const [p, d, h] of [[x0, x1 - x0, hw], [z0, z1 - z0, hd]]) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p) >= h) return false;
    } else {
      let ta = (-h - p) / d;
      let tb = (h - p) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 >= t1) return false;
    }
  }
  return true;
}

export function detourPoint(ctx, ax, az, tx, tz) {
  const list = ctx.obstacles?.interiors?.list;
  if (!list) return null;
  const m = ctx.cfg.move.radius + 0.9;
  for (const b of list) {
    // 대략 거리로 먼저 거른다
    const far = b.rad + m + 2;
    if (Math.hypot(ax - b.x, az - b.z) > far + Math.hypot(tx - ax, tz - az) || Math.hypot(tx - b.x, tz - b.z) > far + Math.hypot(tx - ax, tz - az)) continue;
    const hw = b.def.w / 2 + m;
    const hd = b.def.d / 2 + m;
    const [sx, sz] = b.toL(ax, az);
    const [ex, ez] = b.toL(tx, tz);
    if (Math.abs(sx) < hw && Math.abs(sz) < hd) continue;
    if (Math.abs(ex) < hw && Math.abs(ez) < hd) continue;
    if (!segHitsBox(sx, sz, ex, ez, hw * 0.98, hd * 0.98)) continue;
    let best = null;
    let bestLen = Infinity;
    for (const [cx, cz] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) {
      const l1 = Math.hypot(cx - sx, cz - sz);
      const l2 = Math.hypot(ex - cx, ez - cz);
      const clear1 = !segHitsBox(sx, sz, cx, cz, hw * 0.98, hd * 0.98);
      const clear2 = !segHitsBox(cx, cz, ex, ez, hw * 0.98, hd * 0.98);
      // 둘 다 트이면 그 모서리 하나로 돌고, 아니면 가까운 트인 모서리로 먼저 간다(다음 틱에 또 계산)
      const len = clear1 && clear2 ? l1 + l2 : clear1 ? 1e6 + l1 + l2 : Infinity;
      if (len < bestLen) {
        bestLen = len;
        best = [cx, cz];
      }
    }
    if (best) return b.toW(best[0], best[1]);
  }
  return null;
}

export function standY(ctx, x, z, floor = 0, ground = null) {
  const g = ground ?? ctx.terrain.height(x, z);
  const I = ctx.obstacles?.interiors;
  if (!I || !I.list.length) return g;
  for (const b of I.list) {
    if ((x - b.x) ** 2 + (z - b.z) ** 2 > (b.rad + 3) ** 2) continue;
    const [lx, lz] = b.toL(x, z);
    const hd = b.def.d / 2;
    const st = b.def.stair;
    if (Math.abs(lx) <= b.def.w / 2 && Math.abs(lz) <= hd) {
      if (Math.abs(lx - st.x) <= st.w / 2 && lz <= st.z0 + 0.2 && lz >= st.z1 - 0.2) {
        const t = Math.max(0, Math.min(1, (st.z0 - lz) / (st.z0 - st.z1)));
        return b.base + t * b.def.floorH;
      }
      return b.base + (floor ? b.def.floorH : 0);
    }
    const k = lz - hd; // 문 앞 땅에서 마루로 이어 준다
    if (Math.abs(lx) <= b.def.doorW && k > 0 && k < 2.8) {
      const w = 1 - k / 2.8;
      return g + (b.base - g) * w * w * (3 - 2 * w);
    }
  }
  return g;
}

// 안에 있는 건물(없으면 null)
export const insideOf = (ctx, a) => ctx.obstacles?.interiors?.at(a.x, a.z) || null;

export const inHome = (ctx, a, plotId) => {
  const b = ctx.obstacles?.interiors?.byPlot(plotId);
  return !!b && ctx.obstacles.interiors.at(a.x, a.z) === b;
};

// ── 가구·작업대 자리(v3.24) ──
// 집은 자리(slot)를 내놓고, 놓은 가구·설치한 작업대가 그 자리에 선다. 새 가구·작업대는 데이터만 더하면 된다.
// 자리 종류: floor(바닥) · wall(벽걸이). 같은 갈래 빈 자리가 없으면 아무 빈 자리나 쓴다. 순서가 같으면 늘 같은 자리다.
export function assignSlots(def, furniture, items) {
  const slots = def?.slots || [];
  const used = new Set();
  const out = [];
  for (const e of furniture || []) {
    const want = items[e.item]?.furnish?.slot || 'floor';
    let i = slots.findIndex((s, k) => !used.has(k) && s.kind === want);
    if (i < 0) i = slots.findIndex((s, k) => !used.has(k));
    if (i < 0) continue;
    used.add(i);
    out.push({ entry: e, slot: slots[i] });
  }
  return out;
}

// 이 집에 있는 작업대: 단계가 갖춘 것 + 설치한 것(h.stations)
export function stationTypes(tier, h) {
  return [...(tier?.stations || []), ...(h?.stations || [])];
}

// 작업대 자리: 이름 붙은 자리(단계 작업대) 먼저, 설치한 것은 extraStations를 순서대로
export function stationSlots(def, tier, h) {
  const out = [];
  let k = 0;
  for (const t of tier?.stations || []) {
    const s = def?.stations?.[t] || def?.extraStations?.[k++];
    if (s) out.push({ type: t, slot: s });
  }
  for (const t of h?.stations || []) {
    const s = def?.extraStations?.[k++];
    if (s) out.push({ type: t, slot: s });
  }
  return out;
}

// 지역 자리 → 월드 좌표
export const slotWorld = (b, s) => b.toW(s.x, s.z);
