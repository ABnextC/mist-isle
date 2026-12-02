import { homeStation } from './systems/housing.js';
import { buildInteriors } from './systems/interiors.js';
// 위치·정착지·도구·장애물처럼 여러 곳에서 쓰는 조회 함수.
// 상태를 읽기만 한다.

export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function settlementAt(ctx, actor) {
  for (const s of Object.values(ctx.state.settlements)) if (dist(actor, s) <= s.radius) return s;
  return null;
}

export function nearestSettlement(ctx, actor) {
  let best = null;
  let bd = Infinity;
  for (const s of Object.values(ctx.state.settlements)) {
    const d = dist(actor, s);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

// 작업대 앞(config.craft.rangeM 안)에 있어야 제작할 수 있다. 맨손 제작은 어디서나.
export function stationFor(ctx, actor, type) {
  if (type === 'hand') return { type: 'hand', tier: 1 };
  const range = ctx.cfg.craft.rangeM;
  for (const s of Object.values(ctx.state.settlements)) {
    for (const st of s.stations) if (st.type === type && dist(actor, st) <= range) return st;
  }
  return homeStation(ctx, actor, type); // 내 집 작업대(v0.8)
}

export function nearestStation(ctx, actor, type) {
  let best = null;
  let bd = Infinity;
  for (const s of Object.values(ctx.state.settlements)) {
    for (const st of s.stations) {
      if (st.type !== type) continue;
      const d = dist(actor, st);
      if (d < bd) {
        bd = d;
        best = st;
      }
    }
  }
  return best;
}

// 그 스킬에 쓸 가장 좋은 도구: 티어 → 속도 → uid 순
export function bestTool(ctx, actor, skill) {
  let best = null;
  for (const e of actor.bag) {
    if (!e.uid || e.broken) continue;
    const def = ctx.data.items[e.item];
    if (!def.tool || def.tool.skill !== skill) continue;
    if (!best) {
      best = e;
      continue;
    }
    const bt = ctx.data.items[best.item].tool.tier;
    const et = def.tool.tier;
    if (et > bt || (et === bt && (e.stats.gatherSpeed > best.stats.gatherSpeed ||
      (e.stats.gatherSpeed === best.stats.gatherSpeed && e.uid < best.uid)))) best = e;
  }
  return best;
}

export const toolTier = (ctx, entry) => (entry ? ctx.data.items[entry.item].tool.tier : -1);

// 정착지 건물·장식처럼 움직이지 않는 것들의 자리. 화면과 충돌 판정이 같이 쓴다.
// built: 끝난 마을 사업 id 모음. 사업으로 짓는 건물(build)은 끝난 뒤에만 들어간다.
export function layoutStatics(region, terrain, built = null, npcs = []) {
  const out = [];
  for (const s of region.settlements) {
    for (const st of s.structures || []) {
      if (st.build && !(built && built.has(st.build))) continue;
      out.push({ kind: st.kind, x: s.x + st.dx, z: s.z + st.dz, r: st.r, rot: st.rot || 0, at: s.id, build: st.build || null, ...(st.way ? { way: st.way } : null) });
    }
  }
  for (const d of region.decor || []) {
    const [x, z] = terrain.beachPoint(d.x, d.inland);
    out.push({ kind: d.kind, x, z, r: d.r, rot: d.rot || 0 });
  }
  // 자리(v0.5): 야영지 소품과 퀘스트 물체(궤짝·보급 상자·탁자)
  for (const s of region.sites || []) {
    const [sx, sz] = siteXZ(terrain, s);
    for (const st of s.structures || []) out.push({ kind: st.kind, x: sx + st.dx, z: sz + st.dz, r: st.r || 0, rot: st.rot || 0, site: s.id, len: st.len || null, ...(st.way ? { way: st.way } : null) });
    for (const o of s.objects || []) out.push({ kind: o.kind, x: sx + o.dx, z: sz + o.dz, r: OBJ_R[o.kind] ?? 0.5, rot: o.rot || 0, site: s.id, obj: o.id });
  }
  // NPC(v0.5): 서 있는 자리에 작은 원(몸이 겹치지 않게). 정착지(at)나 자리(site, v0.5.1) 기준
  for (const n of npcs) {
    const t = n.at ? region.settlements.find((x) => x.id === n.at) : null;
    const s = n.site ? (region.sites || []).find((x) => x.id === n.site) : null;
    const base = t ? [t.x, t.z] : s ? siteXZ(terrain, s) : null;
    if (base) out.push({ kind: 'npc', x: base[0] + n.dx, z: base[1] + n.dz, r: 0.35, rot: n.yaw || 0, at: t?.id || null, site: s?.id || null, npc: n.id });
  }
  return out;
}

const OBJ_R = { chest: 0.55, supply: 0.6, papers: 0.75, brazier: 0.45, door: 0.25 };

// 자리 가운데(v0.5). beach: [x, 뭍으로 m]이면 해안선에서 잰다
export function siteXZ(terrain, s) {
  return s.beach ? terrain.beachPoint(s.beach[0], s.beach[1]) : [s.x, s.z];
}

export function sitePos(ctx, id) {
  const s = ctx.data.sites[id];
  if (!s) return null;
  const [x, z] = siteXZ(ctx.terrain, s);
  return { x, z, r: s.r, name: s.name, id };
}

// NPC 자리: 놓아 둔 statics에서 읽는다(자리 NPC는 해안선을 따라 놓이므로 지형이 있어야 한다)
// 하루 동선(v1.5): routine [{h, at|site, dx, dz, yaw, what}] — h는 하루 시각(0=동틀 녘, 24=다음 동틀 녘).
// 시각이 바뀌면 앞 자리에서 새 자리로 걸어간다(초속 1.3m). 코어와 화면이 같은 값을 쓴다.
const WALK = 1.3;
function spotXZ(ctx, sp) {
  const b = sp.at ? ctx.data.settlements[sp.at] : ctx.data.sites?.[sp.site];
  if (!b) return null;
  const [bx, bz] = b.x != null ? [b.x, b.z] : ctx.terrain ? siteXZ(ctx.terrain, b) : [null, null];
  return bx == null ? null : { x: bx + (sp.dx || 0), z: bz + (sp.dz || 0), yaw: sp.yaw || 0, what: sp.what || null };
}
export function npcRoutine(ctx, n) {
  const R = n?.routine;
  const T = ctx.data?.config?.time;
  if (!R?.length || !T || !ctx.state) return null;
  const dayLen = T.secondsPerGameDay;
  const hourLen = dayLen / 24;
  const tt = (((ctx.state.t + (T.startPhase || 0) * dayLen) % dayLen) + dayLen) % dayLen;
  const hour = tt / hourLen;
  let i = R.length - 1;
  for (let k = 0; k < R.length; k++) if (R[k].h <= hour) i = k;
  const cur = spotXZ(ctx, R[i]);
  const pre = spotXZ(ctx, R[(i - 1 + R.length) % R.length]);
  if (!cur) return null;
  let since = tt - R[i].h * hourLen;
  if (since < 0) since += dayLen;
  const d = pre ? Math.hypot(cur.x - pre.x, cur.z - pre.z) : 0;
  const walk = d / WALK;
  if (pre && since < walk && d < 200) {
    const k = since / walk;
    return { x: pre.x + (cur.x - pre.x) * k, z: pre.z + (cur.z - pre.z) * k, yaw: Math.atan2(cur.x - pre.x, cur.z - pre.z), what: '걸어가는 중', walking: true };
  }
  return cur;
}

export function npcPos(ctx, id) {
  // 이야기 중(v3.3.2): 말을 건 사람이 있으면 그 자리에 멈춰 선다
  const h = ctx.state?.npcHold?.[id];
  if (h && h.until > ctx.state.t) return { x: h.x, z: h.z, yaw: h.yaw, what: '이야기하는 중', hold: true };
  const r = npcRoutine(ctx, ctx.data?.npcs[id]);
  if (r) return r;
  const o = ctx.statics?.find((x) => x.npc === id);
  if (o) return { x: o.x, z: o.z, yaw: o.rot };
  const n = ctx.data?.npcs[id];
  const s = n?.at && ctx.data.settlements[n.at];
  return s ? { x: s.x + n.dx, z: s.z + n.dz, yaw: n.yaw || 0 } : null;
}

export function objPos(ctx, id) {
  const o = ctx.data.objects[id];
  if (!o) return null;
  const [x, z] = siteXZ(ctx.terrain, ctx.data.sites[o.site]);
  return { x: x + o.dx, z: z + o.dz };
}

// 처음부터 있는 작업대. 마을 사업으로 짓는 작업대(build)는 빠진다.
export function stationLayout(sdef) {
  return sdef.stations.filter((st) => !st.build).map((st) => stationAt(sdef, st));
}

export function stationAt(sdef, st, tier = st.tier ?? 1) {
  return { type: st.type, tier, base: tier, x: sdef.x + st.dx, z: sdef.z + st.dz, rot: st.rot || 0 };
}

// 작업대 좌표(모형 기준, 회전 전) → 월드. 화면의 rotation.y와 같은 방향으로 돈다.
export function stationPoint(st, lx, lz) {
  const c = Math.cos(st.rot || 0);
  const s = Math.sin(st.rot || 0);
  return [st.x + lx * c + lz * s, st.z - lx * s + lz * c];
}

// 몸이 못 들어가는 원들(v0.4.9). 모양대로 여러 원을 두어 탁자 앞에 바짝 설 수 있게 한다.
export function stationSolids(data, st) {
  const def = data.stations[st.type];
  if (!def.solid) return [{ x: st.x, z: st.z, r: def.r || 0.8 }];
  return def.solid.map(([lx, lz, r]) => {
    const [x, z] = stationPoint(st, lx, lz);
    return { x, z, r };
  });
}

// 일하는 자리(v0.4.9): 선 곳과 바라보는 점. 작업 동작이 작업면에 닿도록 작업대마다 정했다.
export function workSpots(data, st) {
  const def = data.stations[st.type];
  return (def.work || []).map(([lx, lz, fx, fz]) => {
    const [x, z] = stationPoint(st, lx, lz);
    const [ax, az] = stationPoint(st, fx, fz);
    return { x, z, ax, az };
  });
}

// 끝난 마을 사업 id 모음(상태에서 읽는다)
export function builtSet(state) {
  return new Set(Object.values(state.projects || {}).filter((p) => p.done).map((p) => p.id));
}

// 기여 명성 단계(v0.4): 그 마을에서 받는 수수료·운송비 할인
export function standingTier(ctx, actor, sid) {
  const pts = actor?.standing?.[sid] || 0;
  let tier = ctx.cfg.settle.standing[0];
  for (const t of ctx.cfg.settle.standing) if (pts >= t.min) tier = t;
  return tier;
}

// ── 창고(v0.4: 정착지마다 따로) ─────────────────────────
export function storeOf(actor, sid) {
  if (!actor.storages) actor.storages = {};
  return actor.storages[sid] || (actor.storages[sid] = []);
}

// 지금 서 있는 마을의 창고. 마을 밖이면 null
export function localStore(ctx, actor) {
  const s = settlementAt(ctx, actor);
  return s ? storeOf(actor, s.id) : null;
}

// 가방 + (마을 안이면) 그 마을 창고
export function reachable(ctx, actor) {
  const st = localStore(ctx, actor);
  return st ? [actor.bag, st] : [actor.bag];
}

// 그 마을에 그 종류 작업대가 있는가(티어 이상)
export function hasStation(s, type, tier = 1) {
  return s.stations.some((st) => st.type === type && st.tier >= tier);
}

export function stationIn(s, type) {
  return s.stations.find((st) => st.type === type) || null;
}

// 원형 장애물 격자. 노드가 바뀌면 다시 만든다(상태가 아니라 상태에서 나온 값이다).
export function buildObstacles(ctx) {
  const interiors = buildInteriors(ctx);
  const cell = 8;
  const grid = new Map();
  const add = (x, z, r) => {
    const k = Math.floor(x / cell) + ',' + Math.floor(z / cell);
    let arr = grid.get(k);
    if (!arr) grid.set(k, (arr = []));
    arr.push({ x, z, r });
  };
  for (const n of Object.values(ctx.state.nodes)) {
    const r = ctx.data.nodes[n.type].solid || 0;
    if (r > 0) add(n.x, n.z, r);
  }
  for (const s of Object.values(ctx.state.settlements)) {
    for (const st of s.stations) for (const o of stationSolids(ctx.data, st)) add(o.x, o.z, o.r);
  }
  // 하루 동선이 있는 NPC(v1.5)는 제자리에 없으니 몸 자리를 막지 않는다(v3.3.2)
  for (const o of ctx.statics) if (o.r > 0 && !(o.kind === 'npc' && ctx.data.npcs[o.npc]?.routine?.length)) add(o.x, o.z, o.r);
  return {
    interiors,
    near(x, z) {
      const cx = Math.floor(x / cell);
      const cz = Math.floor(z / cell);
      const out = [];
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          const arr = grid.get((cx + i) + ',' + (cz + j));
          if (arr) for (const o of arr) out.push(o);
        }
      }
      return out;
    },
  };
}
