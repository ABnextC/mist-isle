// 개척민 AI (기본형 + 페르소나 성향).
// 플레이어와 똑같이 명령(ctx.command)으로만 움직인다. 기억은 actor.ai.mem(상태 안, 순수 데이터)에 둔다.
// 흐름: 채집 → 가방이 차면 귀환 → 창고에 넣기 → 작업대마다 걸어가 정제·제작 → 다시 채집
//
// 성향 값 (data/agents.json)
//   thinkEvery  판단 간격(초). 반응이 느릴수록 크다
//   quality     속성 1점에 몇 m를 더 걸을 의향이 있는가
//   explore     처음 보는 순환 산지에 주는 가산(m)
//   detour      가장 좋은 노드 대신 엉뚱한 노드를 고를 확률(실수)
//   tune        도구를 만들 때 집중력으로 조율하는가

import { regionAt } from '../terrain.js';
import { keyOf, avgProps, countItem, qtyOf } from '../inventory.js';
import { dist, settlementAt, nearestStation, bestTool, toolTier, storeOf, hasStation, stationIn, workSpots } from '../world.js';
import { entryStar, tradable, baseValue, bestBid, bestAsk, npcPrice, repairCost, refPrice, bookOf, ordersOf } from '../market.js';
import { countDeliverable } from '../orders.js';
import { openProjects, needLeft, silverLeft, shipFee } from '../settlements.js';
import { startFight } from './fighter.js';
import { corpseOpen, isAlive } from '../systems/mobs.js';
import { levelOf } from '../systems/level.js';
import { questStep } from './questor.js';

const REFINES = ['rc_ingot_copper', 'rc_lumber_birch', 'rc_lumber_drift', 'rc_cloth_reed', 'rc_leather', 'rc_ingot_iron', 'rc_lumber_oak'];
const ARMOR_RC = { head: 'rc_leather_hood', legs: 'rc_leather_pants', chest: 'rc_leather_vest' };

const fightOpts = (prof) => ({ read: prof.read ?? 0.45, block: prof.block ?? 0.3, heal: 0.45, flee: prof.flee ?? 0.22 });
const prof0 = (ctx, actor) => ctx.data.agents[actor.ai.profile] || ctx.data.agents.settler;

// v0.4: 창고가 마을마다 따로다.
//   local: 가방 + 지금 서 있는 마을 창고(여기서 쓸 수 있는 것)
//   owned: 가방 + 모든 마을 창고(가진 것 전부, 무엇을 더 캘지·만들지 정할 때)
function localLists(ctx, actor) {
  const s = settlementAt(ctx, actor);
  return s ? [actor.bag, storeOf(actor, s.id)] : [actor.bag];
}
const ownedLists = (actor) => [actor.bag, ...Object.values(actor.storages || {})];
const flat = (lists) => lists.flat();

export function thinkSettler(ctx, actor) {
  const prof = ctx.data.agents[actor.ai.profile] || ctx.data.agents.settler;
  const mem = actor.ai.mem;
  const t = ctx.state.t;
  if (!mem.mode) {
    Object.assign(mem, {
      mode: 'gather', skill: null, streak: 0, rounds: 0, misses: 0,
      next: 0, target: null, plan: null, queued: 0, avoid: {}, seen: [],
    });
  }
  // v0.3: 쓰러지면 마을에서 일어나니 돌아온 셈 친다
  if (actor.cb?.downUntil > 0) {
    // v3.4: 쓰러진 곳은 한동안 피한다(같은 곳에서 거듭 쓰러지면 더 넓게·오래)
    if (mem.lastDown !== actor.cb.downUntil) {
      mem.lastDown = actor.cb.downUntil;
      noteLoss(ctx, actor);
      markDanger(ctx, mem, actor.x, actor.z, 1);
    }
    mem.mode = 'return';
    mem.target = null;
    mem.hunt = null;
    mem.fleeUntil = 0;
    return;
  }
  // 물러서는 중(v3.4): 싸움을 접었으면 마을로 달아난다. 덤비는 것은 상대하지 않는다
  if (mem.fleeFrom) {
    noteLoss(ctx, actor);
    markDanger(ctx, mem, mem.fleeFrom.x, mem.fleeFrom.z, 0.7);
    mem.fleeFrom = null;
    mem.fleeUntil = t + 25;
    mem.mode = 'return';
    mem.hunt = null;
    mem.target = null;
    goHome(ctx, actor);
    return;
  }
  if (mem.fleeUntil > t) {
    if (!actor.dest && !actor.move) goHome(ctx, actor);
    return;
  }
  // 덤비는 짐승이 있으면 맞서 싸운다(싸우는 동안은 ai/fighter.js가 몸을 쓴다).
  // v3.4: 나보다 훨씬 센 것(레벨 +3 넘게)이 덤비면 싸우지 않고 물러선다
  for (const m of Object.values(ctx.state.mobs)) {
    if (m.target === actor.id && isAlive(m) && m.mode !== 'return') {
      if (tooStrong(ctx, actor, m.type)) {
        mem.fleeFrom = { x: actor.x, z: actor.z, t };
        return;
      }
      startFight(actor, m.id, fightOpts(prof));
      return;
    }
  }
  if (actor.action || actor.dest || actor.move) return;
  if (t < mem.next) return;
  mem.next = t + (prof.thinkEvery ?? 0.4);
  // v3.20: 퀘스트 자동 진행이 켜져 있으면 퀘스트 쪽이 먼저 맡는다(멈추면 스스로 꺼진다)
  if (actor.ai.quest && questStep(ctx, actor, prof, mem, { moveNear, fightOpts })) return;
  // 싸우다 쓰러뜨린 짐승이 가까이 있으면 손질부터 한다
  if (mem.mode !== 'craft' && mem.mode !== 'hunt' && skinNearby(ctx, actor, 8)) return;
  pruneAvoid(mem, t);
  if (mem.mode === 'gather') return gatherStep(ctx, actor, prof, mem);
  if (mem.mode === 'return') return returnStep(ctx, actor, mem);
  if (mem.mode === 'craft') return craftStep(ctx, actor, prof, mem);
  if (mem.mode === 'hunt') return huntStep(ctx, actor, prof, mem);
}

// ── 위험 피하기(v3.4) ─────────────────────────────
// 쓰러졌거나 달아난 곳(mem.danger, 상태 안)과, 나보다 레벨이 3 넘게 높은 덤비는 무리 둘레는 채집·사냥 자리로 고르지 않는다.
const DANGER_SEC = 1800;
function markDanger(ctx, mem, x, z, w) {
  const t = ctx.state.t;
  mem.danger = (mem.danger || []).filter((d) => d.until > t);
  const d = mem.danger.find((o) => Math.hypot(o.x - x, o.z - z) < o.r);
  if (d) {
    d.r = Math.min(80, d.r + 12 * w);
    d.until = Math.max(d.until, t + DANGER_SEC * (1 + w));
  } else mem.danger.push({ x: Math.round(x), z: Math.round(z), r: Math.round(30 + 10 * w), until: t + DANGER_SEC * w });
}
const mem0 = (actor) => actor.ai.mem;
// 너무 센가: 레벨이 6 넘게 높거나, 그 짐승에게 두 번 넘게 졌고 이긴 수가 진 수의 세 배가 안 되면
function tooStrong(ctx, actor, type) {
  if ((ctx.data.creatures[type]?.level ?? 1) > levelOf(actor).lvl + 6) return true;
  const lost = actor.ai.mem.lost?.[type] || 0;
  return lost >= 2 && (actor.stats.kills?.[type] || 0) < lost * 3;
}
// 진 상대를 적어 둔다(나를 노리던 것들)
function noteLoss(ctx, actor) {
  const mem = actor.ai.mem;
  mem.lost = mem.lost || {};
  const seen = new Set();
  for (const m of Object.values(ctx.state.mobs)) {
    if (m.target !== actor.id || seen.has(m.type) || Math.hypot(m.x - actor.x, m.z - actor.z) > 20) continue;
    seen.add(m.type);
    mem.lost[m.type] = (mem.lost[m.type] || 0) + 1;
  }
}
const DZ = new WeakMap();
function dangerZones(ctx, actor) {
  const t = ctx.state.t;
  const c = DZ.get(actor);
  if (c && c.t > t - 5 && c.state === ctx.state) return c.list;
  const list = [];
  for (const g of Object.values(ctx.state.mobGroups)) {
    const type = ctx.data.creatures[g.type];
    if (!type || type.temper !== 'aggressive' || !tooStrong(ctx, actor, g.type)) continue;
    if (!g.mobs.some((id) => isAlive(ctx.state.mobs[id]))) continue;
    list.push({ x: g.x, z: g.z, r: (g.r || 10) + (type.aggro || 8) + 8 });
  }
  for (const d of actor.ai.mem.danger || []) if (d.until > t) list.push(d);
  DZ.set(actor, { t, list, state: ctx.state });
  return list;
}
const inDanger = (zones, p) => zones.some((d) => Math.hypot(p.x - d.x, p.z - d.z) < d.r);
// 같은 섬인가(v3.4): 다른 섬의 노드·짐승은 걸어서 못 간다(안개 벽 너머를 쫓느라 하루를 다 쓰던 것)
const sameIsland = (ctx, actor, p) => regionAt(ctx.data.lists.regions, p.x).island === regionAt(ctx.data.lists.regions, actor.x).island;

// ── 사냥(v0.3) ─────────────────────────────────────
function gearTier(ctx, e, kind) {
  if (!e) return -1;
  const def = ctx.data.items[e.item];
  return kind === 'weapon' ? def.weapon.tier : 1;
}

// 가방·이 마을 창고에서 가장 좋은 무기(공격력)나 그 부위 갑옷(방어)
function bestGear(ctx, actor, slot, lists = localLists(ctx, actor)) {
  let best = null;
  for (const e of flat(lists)) {
    if (!e.uid || e.broken) continue;
    const def = ctx.data.items[e.item];
    const ok = slot === 'weapon' ? !!def.weapon : def.armor?.slot === slot;
    if (!ok) continue;
    const v = slot === 'weapon' ? e.stats.attack : e.stats.armor;
    if (!best || v > best.v) best = { e, v };
  }
  return best ? best.e : null;
}

// 어느 마을 창고에든 있으면 새로 만들지 않는다
const ownedGear = (ctx, actor, slot) => bestGear(ctx, actor, slot, ownedLists(actor));

function equipBest(ctx, actor) {
  const inTown = !!settlementAt(ctx, actor);
  for (const slot of ['weapon', 'head', 'chest', 'legs']) {
    const e = bestGear(ctx, actor, slot);
    if (!e || actor.equip?.[slot] === e.uid) continue;
    if (!actor.bag.includes(e)) {
      if (!inTown) continue;
      ctx.command({ type: 'TAKE', actor: actor.id, key: e.uid });
    }
    ctx.command({ type: 'EQUIP', actor: actor.id, uid: e.uid, keep: true });
  }
}

function armorCount(ctx, actor) {
  return ['head', 'chest', 'legs'].filter((s) => actor.equip?.[s] && actor.bag.some((e) => e.uid === actor.equip[s] && !e.broken)).length;
}

// ── 장비 바꾸기·고치기(v3.4) ──────────────────────
// 도구·무기는 "지금 것보다 GEAR_GAIN배 넘게 나은 것"을 만들 수 있으면 만든다(티어가 같아도, 숙련이 올라 더 잘 나오면).
// 모자란 재료가 정제로 나오면 정제부터 한다. 고치기는 등급과 상관없이 값이 맞으면 고친다(v3.3.1 뒤 일반·고급이 흔해서).
const GEAR_GAIN = 1.1;
const knows = (actor, r) => !r.blueprint || !!actor.known?.[r.id];
const toolVal = (e) => (e && !e.broken ? e.stats?.gatherSpeed ?? 0 : 0);
const weaponVal = (e) => (e && !e.broken ? e.stats?.attack ?? 0 : 0);

// 작업대 앞에 선 셈 치고 만들어질 물건을 미리 본다(상태는 바꾸지 않는다)
function estimate(ctx, actor, here, r) {
  let st = null;
  if (r.station !== 'hand') {
    st = here ? stationIn(here, r.station) : nearestStation(ctx, actor, r.station);
    if (!st || st.tier < (r.stationTier || 1)) return { ok: false, error: 'no_station' };
  }
  const { x, z, queue } = actor;
  if (st) Object.assign(actor, { x: st.x, z: st.z });
  actor.queue = [];
  try {
    return ctx.preview({ type: 'CRAFT', actor: actor.id, recipe: r.id, auto: 'best' });
  } finally {
    Object.assign(actor, { x, z, queue });
  }
}

// 이 슬롯 재료가 모자라면 정제로 채울 수 있나: [{recipe, n}] 또는 null
function refinesFor(ctx, actor, here, r, lists) {
  const pre = [];
  for (const slot of r.slots) {
    if (!slot.item) continue;
    const short = slot.qty - countItem(lists, slot.item);
    if (short <= 0) continue;
    const rf = ctx.data.lists.recipes.find((x) => x.type === 'refine' && x.output.item === slot.item && knows(actor, x) && actor.skills[x.skill].level >= x.level);
    if (!rf) return null;
    const pv = estimate(ctx, actor, here, rf);
    if (!pv.ok) return null;
    pre.push({ recipe: rf.id, n: Math.ceil(short / rf.output.qty), catalyst: true, focus: true });
  }
  return pre;
}

// 더 나은 도구·무기 만들 계획: match(def)로 고른 제작법 가운데 지금 것(cur)보다 나은 것
function upgradeSteps(ctx, actor, here, match, cur, key, tune, tag) {
  const { data } = ctx;
  const lists = localLists(ctx, actor);
  const curVal = key === 'gatherSpeed' ? toolVal(cur) : weaponVal(cur);
  const curTier = cur && !cur.broken ? (data.items[cur.item].tool?.tier ?? data.items[cur.item].weapon?.tier ?? 0) : -1;
  let ready = null;
  let later = null;
  for (const r of data.lists.recipes) {
    const def = data.items[r.output.item];
    if (r.type !== 'craft' || !match(def) || !knows(actor, r) || actor.skills[r.skill].level < r.level) continue;
    const pv = estimate(ctx, actor, here, r);
    const tier = def.tool?.tier ?? def.weapon?.tier ?? 0;
    if (pv.ok) {
      const v = pv.stats[key] ?? 0;
      if (v > curVal * GEAR_GAIN && (!ready || v > ready.v)) ready = { r, v };
    } else if (pv.error === 'missing_materials' && tier > curTier && (!later || tier > later.tier)) {
      const pre = refinesFor(ctx, actor, here, r, lists);
      if (pre?.length) later = { r, tier, pre };
    }
  }
  if (ready) return [{ recipe: ready.r.id, n: 1, tune, upgrade: { tag, key, gain: GEAR_GAIN } }];
  if (later) return [...later.pre, { recipe: later.r.id, n: 1, tune, upgrade: { tag, key, gain: GEAR_GAIN } }];
  return [];
}

// 고칠 만한가: 많이 닳았거나 부서졌고, 최대 내구가 처음의 80% 넘게 남았고, 은화가 넉넉하다
function repairWorth(ctx, actor, prof, e) {
  if (!e?.uid) return false;
  const worn = prof.market === 'quality' ? 0.5 : 0.35;
  if (!(e.broken || e.dur <= e.maxDur * worn)) return false;
  if (e.maxDur < (e.stats?.durability ?? e.maxDur) * ctx.cfg.repair.minMaxShare) return false;
  return actor.silver >= repairCost(ctx, e, actor) + 40;
}

// 지금 쓰는 무기 갈래(손에 든 것, 없으면 성향의 갈래)
function weaponKind(ctx, actor, prof) {
  const w = actor.equip?.weapon && [...actor.bag, ...flat(localLists(ctx, actor))].find((e) => e.uid === actor.equip.weapon);
  const ty = w && ctx.data.items[w.item].weapon?.type;
  return ty && ty !== 'club' ? ty : prof.weapon || 'sword';
}

// 가방·이 마을 창고의 설계도는 읽어 둔다
function learnBlueprints(ctx, actor) {
  const here = settlementAt(ctx, actor);
  if (here) {
    for (const e of [...storeOf(actor, here.id)]) {
      const def = ctx.data.items[e.item];
      if (def.blueprint && !actor.known?.[def.recipe]) ctx.command({ type: 'TAKE', actor: actor.id, key: keyOf(e), qty: 1 });
    }
  }
  for (const e of [...actor.bag]) {
    const def = ctx.data.items[e.item];
    if (def.blueprint && !actor.known?.[def.recipe]) ctx.command({ type: 'LEARN_BP', actor: actor.id, key: keyOf(e) });
  }
}

// 사냥감 고르기: 손질할 수 있는(수렵 레벨) 짐승만. 늑대·멧돼지는 쇠붙이 무기와 갑옷을 갖췄을 때만(무진은 무기만 있으면 간다).
function huntable(ctx, actor, prof, type) {
  if (!type.hunt || type.night || type.body) return false; // 사람 모양 적·밤 짐승은 사냥감이 아니다(v0.5)
  if (actor.skills.hunting.level < type.hunt.level) return false;
  const wt = gearTier(ctx, bestGear(ctx, actor, 'weapon'), 'weapon');
  if (type.id === 'deer') return wt >= 1;
  if (type.temper === 'aggressive' || type.temper === 'defensive') return wt >= 1 && (armorCount(ctx, actor) >= 2 || prof.brave);
  return true;
}

function chooseHuntGroup(ctx, actor, prof) {
  const { state, data } = ctx;
  let best = null;
  const zones = dangerZones(ctx, actor);
  for (const g of Object.values(state.mobGroups)) {
    const type = data.creatures[g.type];
    if (!huntable(ctx, actor, prof, type)) continue;
    if (tooStrong(ctx, actor, g.type) || inDanger(zones, g) || !sameIsland(ctx, actor, g) || mem0(actor).avoid?.['g:' + g.id] > state.t) continue;
    const alive = g.mobs.filter((id) => isAlive(state.mobs[id]) && state.mobs[id].mode !== 'return').length;
    if (!alive) continue;
    const lot = state.lots[Object.values(g.lots)[0]];
    const score = dist(actor, g) - type.hunt.level * 4 - (avgProps(lot?.props || {}) - 40) * (prof.quality ?? 1);
    if (!best || score < best.score) best = { g, score };
  }
  return best ? best.g : null;
}

function skinNearby(ctx, actor, range) {
  if (ctx.cfg.bag.slots - actor.bag.length <= 2) return false;
  let best = null;
  let bd = range;
  for (const m of Object.values(ctx.state.mobs)) {
    if (m.killer !== actor.id || !corpseOpen(ctx, m)) continue;
    if (actor.skills.hunting.level < ctx.data.creatures[m.type].hunt.level) continue;
    const d = dist(actor, m);
    if (d < bd) {
      bd = d;
      best = m;
    }
  }
  if (!best) return false;
  // v0.4.9: 사체 옆(칼이 닿는 거리)으로 한 번 걸어간 뒤 벗긴다
  const mem = actor.ai.mem;
  if (Math.abs(bd - ctx.cfg.gather.skinWorkM) > ctx.cfg.gather.workSlackM && mem.skinWalk !== best.id) {
    mem.skinWalk = best.id;
    moveNear(ctx, actor, best, ctx.cfg.gather.skinWorkM);
  } else if (bd <= 2.6) ctx.command({ type: 'SKIN', actor: actor.id, mob: best.id });
  else moveNear(ctx, actor, best, ctx.cfg.gather.skinWorkM);
  return true;
}

function nextTrip(ctx, actor, prof, mem) {
  mem.rounds = 0;
  mem.mode = 'gather';
  if (!(prof.hunt > 0) || !ctx.rng.chance(prof.hunt)) return;
  if (!chooseHuntGroup(ctx, actor, prof)) return;
  mem.mode = 'hunt';
  mem.hunt = { group: null, k0: totalKills(actor), since: ctx.state.t };
}

const totalKills = (actor) => Object.values(actor.stats.kills || {}).reduce((s, n) => s + n, 0);

function huntStep(ctx, actor, prof, mem) {
  const { state, data, cfg } = ctx;
  const h = mem.hunt || (mem.hunt = { group: null, k0: totalKills(actor), since: state.t });
  const heal = actor.bag.some((e) => data.items[e.item].effect === 'heal');
  const done = rawCount(ctx, actor) >= prof.trip || cfg.bag.slots - actor.bag.length <= 3
    || totalKills(actor) - h.k0 >= (prof.huntKills ?? 8) || state.t - h.since > 1200
    || (actor.cb.hp < actor.cb.maxHp * 0.4 && !heal);
  // 내가 쓰러뜨린 사체부터 손질한다
  let corpse = null;
  let cd = 30;
  for (const m of Object.values(state.mobs)) {
    if (m.killer !== actor.id || !corpseOpen(ctx, m)) continue;
    if (actor.skills.hunting.level < data.creatures[m.type].hunt.level) continue;
    const d = dist(actor, m);
    if (d < cd) {
      cd = d;
      corpse = m;
    }
  }
  if (corpse && cfg.bag.slots - actor.bag.length > 2) {
    // v0.4.9: 사체 바로 옆(무릎 꿇고 칼이 닿는 거리)으로 가서 벗긴다. 한 번 걸어갔는데도 못 붙으면 그 자리에서
    if (Math.abs(cd - cfg.gather.skinWorkM) > cfg.gather.workSlackM && mem.skinWalk !== corpse.id) {
      mem.skinWalk = corpse.id;
      moveNear(ctx, actor, corpse, cfg.gather.skinWorkM);
    } else if (cd <= 2.6) ctx.command({ type: 'SKIN', actor: actor.id, mob: corpse.id });
    else moveNear(ctx, actor, corpse, cfg.gather.skinWorkM);
    return;
  }
  if (done) {
    mem.hunt = null;
    mem.mode = 'return';
    goHome(ctx, actor);
    return;
  }
  let g = h.group ? state.mobGroups[h.group] : null;
  const aliveOf = (grp) => grp.mobs.map((id) => state.mobs[id]).filter((m) => isAlive(m) && m.mode !== 'return');
  if (!g || !aliveOf(g).length) {
    g = chooseHuntGroup(ctx, actor, prof);
    if (!g) {
      mem.hunt = null;
      mem.mode = 'return';
      goHome(ctx, actor);
      return;
    }
    h.group = g.id;
  }
  const alive = aliveOf(g).sort((p, q) => dist(actor, p) - dist(actor, q));
  const m = alive[0];
  if (dist(actor, m) > 8) {
    // v3.4: 90초를 쫓아도 못 붙으면 그 무리는 10분 동안 놓아준다
    if (h.chase?.g !== g.id) h.chase = { g: g.id, since: state.t };
    if (state.t - h.chase.since > 90) {
      mem.avoid['g:' + g.id] = state.t + 600;
      h.group = null;
      h.chase = null;
      return;
    }
    moveNear(ctx, actor, m, 5);
    return;
  }
  h.chase = null;
  startFight(actor, m.id, fightOpts(prof));
}

function pruneAvoid(mem, t) {
  const keys = Object.keys(mem.avoid);
  if (keys.length < 40) return;
  for (const k of keys) if (mem.avoid[k] <= t) delete mem.avoid[k];
}

// 대상 둘레 standoff m 지점으로 걸어간다. 행위자 쪽부터 30°씩 돌며
// 다른 장애물이나 물에 걸리지 않는 자리를 고른다.
const RING = [[1, 0], [0.86603, 0.5], [0.5, 0.86603], [0, 1], [-0.5, 0.86603], [-0.86603, 0.5], [-1, 0]];

function clearSpot(ctx, x, z) {
  if (!ctx.terrain.walkable(x, z)) return false;
  const R = ctx.cfg.move.radius + 0.05;
  for (const o of ctx.obstacles.near(x, z)) if (Math.hypot(x - o.x, z - o.z) < o.r + R) return false;
  return true;
}

// 작업대의 빈 일자리 중 가장 가까운 곳(v0.4.9). 남이 서 있거나 그리로 가는 자리는 건너뛴다.
export function freeSpot(ctx, actor, st) {
  let best = null;
  let bd = Infinity;
  for (const p of workSpots(ctx.data, st)) {
    const taken = Object.values(ctx.state.actors).some((o) => o !== actor
      && (Math.hypot(o.x - p.x, o.z - p.z) < 0.6 || (o.dest && Math.hypot(o.dest[0] - p.x, o.dest[1] - p.z) < 0.3)));
    if (taken) continue;
    const d = Math.hypot(actor.x - p.x, actor.z - p.z);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

function moveNear(ctx, actor, target, standoff) {
  const dx = actor.x - target.x;
  const dz = actor.z - target.z;
  const d = Math.hypot(dx, dz);
  const ux = d < 0.01 ? 1 : dx / d;
  const uz = d < 0.01 ? 0 : dz / d;
  const [x0, z0, x1, z1] = regionAt(ctx.data.lists.regions, actor.x).bounds;
  const at = (vx, vz) => [
    Math.min(x1 - 2, Math.max(x0 + 2, target.x + vx * standoff)),
    Math.min(z1 - 2, Math.max(z0 + 2, target.z + vz * standoff)),
  ];
  let spot = at(ux, uz);
  search: for (const [c, s] of RING) {
    for (const sd of s ? [1, -1] : [1]) {
      const p = at(ux * c - uz * s * sd, ux * s * sd + uz * c);
      if (clearSpot(ctx, p[0], p[1])) {
        spot = p;
        break search;
      }
    }
  }
  ctx.command({ type: 'MOVE', actor: actor.id, x: spot[0], z: spot[1] });
}

// 가방 짐 가운데 그 마을에서 다루거나 팔 수 있는 몫(0~1)
function cargoUse(ctx, actor, s) {
  let n = 0;
  let u = 0;
  for (const e of actor.bag) {
    if (e.uid || ctx.data.items[e.item].kind !== 'material') continue;
    n += e.qty;
    if (canUseAt(ctx, actor, s, e.item) || bestBid(ctx, s.id, e.item, 5)) u += e.qty;
  }
  return n ? u / n : 1;
}

// 돌아갈 마을(v0.4): 가까우면서 짐을 다루거나 팔 수 있는 마을.
// 하루 넘게 안 간 마을 창고에 물건이 있으면 그 마을로 간다.
function homeTarget(ctx, actor) {
  const mem = actor.ai.mem;
  // v3.4: 걸어서 갈 수 있는 같은 섬의 마을만(다른 섬 마을로 가려다 섬 끝에 갇히던 것)
  if (mem.goTo && ctx.state.settlements[mem.goTo] && !sameIsland(ctx, actor, ctx.state.settlements[mem.goTo])) mem.goTo = null;
  if (mem.goTo && ctx.state.settlements[mem.goTo]) return ctx.state.settlements[mem.goTo];
  let near = null;
  let bs = Infinity;
  for (const s of Object.values(ctx.state.settlements)) {
    if (!sameIsland(ctx, actor, s)) continue;
    const score = dist(actor, s) - cargoUse(ctx, actor, s) * 110;
    if (score < bs) {
      bs = score;
      near = s;
    }
  }
  const day = ctx.clock.dayLen;
  mem.lastVisit = mem.lastVisit || {};
  const prof = ctx.data.agents[actor.ai.profile] || ctx.data.agents.settler;
  const spare = actor.silver - (prof.reserve ?? 800);
  for (const s of Object.values(ctx.state.settlements)) {
    if (s.id === near.id || !sameIsland(ctx, actor, s)) continue;
    const since = ctx.state.t - (mem.lastVisit[s.id] ?? 0);
    const store = actor.storages?.[s.id];
    const waiting = store && store.some((e) => !e.uid);
    // 그 마을 사업에 낼 은화가 넉넉하면 반나절에 한 번은 들른다(사업은 직접 가서 낸다)
    const fund = (prof.donate ?? 0.25) > 0 && spare >= 300 && wantedProjects(ctx, prof, s.id).some((p) => silverLeft(ctx, p.id) > 0);
    if ((waiting && since > day) || (fund && since > day / 2)) {
      mem.goTo = s.id;
      return s;
    }
  }
  return near;
}

// 그 성향이 돕는 사업(장인 성향은 작업대 사업만)
function wantedProjects(ctx, prof, sid) {
  return openProjects(ctx, sid).filter((p) => {
    const e = ctx.data.projects[p.id].effect;
    return prof.projects !== 'station' || e.build || e.upgrade;
  });
}

// 멀면 귀환을 쓰고(귀환 지점으로 갈 때만), 가깝거나 재사용 대기 중이면 걷는다
function goHome(ctx, actor) {
  const s = homeTarget(ctx, actor);
  if (s.id === actor.home && dist(actor, s) > 60 && (actor.recallReadyAt || 0) <= ctx.state.t && ctx.command({ type: 'RECALL', actor: actor.id }).ok) return;
  moveNear(ctx, actor, s, 4);
}

function rawCount(ctx, actor) {
  let n = 0;
  for (const e of actor.bag) if (!e.uid && ctx.data.items[e.item].stage === 'raw') n += e.qty;
  return n;
}

function foods(ctx, actor) {
  let n = 0;
  for (const e of actor.bag) if (!e.uid && ctx.data.items[e.item].kind === 'consumable') n += e.qty;
  return n;
}

function lowestSkill(actor, skills) {
  let best = skills[0];
  for (const s of skills) {
    const a = actor.skills[s];
    const b = actor.skills[best];
    if (a.level < b.level || (a.level === b.level && a.xp < b.xp)) best = s;
  }
  return best;
}

function chooseNode(ctx, actor, skill, prof, mem) {
  const { state, data } = ctx;
  const tool = bestTool(ctx, actor, skill);
  const level = actor.skills[skill].level;
  const lists = ownedLists(actor);
  const cand = [];
  const zones = dangerZones(ctx, actor);
  for (const node of Object.values(state.nodes)) {
    if (node.charges <= 0) continue;
    if (mem.avoid[node.id] > state.t) continue;
    if (inDanger(zones, node) || !sameIsland(ctx, actor, node)) continue;
    const type = data.nodes[node.type];
    if (type.skill !== skill || type.level > level) continue;
    if (!tool && type.tier > 0) continue;
    const vein = state.veins[node.vein];
    const lot = state.lots[vein.lot];
    let score = dist(actor, node) - type.tier * 60 - (avgProps(lot.props) - 40) * (prof.quality ?? 1);
    if (countItem(lists, type.item) < 12) score -= 40; // 모자란 재료 우선
    // v0.4: 섬 어디서도 다루지 못하고 사 줄 사람도 없는 재료는 미룬다(2단계 작업대가 없을 때의 참나무·철광석)
    if (!usableAnywhere(ctx, actor, type.item)) score += 250;
    if (prof.explore && !vein.common && !mem.seen.includes(vein.lot)) score -= prof.explore;
    cand.push({ node, type, score });
  }
  if (!cand.length) return null;
  cand.sort((a, b) => a.score - b.score || (a.node.id < b.node.id ? -1 : 1));
  if (prof.detour && ctx.rng.chance(prof.detour)) return cand[Math.min(cand.length - 1, ctx.rng.int(1, 4))];
  return cand[0];
}

function gatherStep(ctx, actor, prof, mem) {
  const { cfg, data, state } = ctx;
  if (rawCount(ctx, actor) >= prof.trip || cfg.bag.slots - actor.bag.length <= 3) {
    mem.mode = 'return';
    mem.target = null;
    goHome(ctx, actor);
    return;
  }
  if (prof.foodTarget > 0 && !actor.buffs.some((b) => b.type === 'gatherYield')) {
    const food = actor.bag.find((e) => !e.uid && data.items[e.item].kind === 'consumable');
    if (food) {
      ctx.command({ type: 'EAT', actor: actor.id, key: keyOf(food) });
      return;
    }
  }

  // 노리던 노드에 닿았으면 캔다(빌 때까지 이어서)
  if (mem.target) {
    const node = state.nodes[mem.target];
    // 가는 길에 도구가 부서졌으면 티어 1 노드는 포기하고 다시 고른다
    const toolGone = node && data.nodes[node.type].tier > 0 && !bestTool(ctx, actor, data.nodes[node.type].skill);
    if (node && node.charges > 0 && !toolGone) {
      if (dist(actor, node) <= cfg.gather.rangeM) {
        const type = data.nodes[node.type];
        const useFocus = prof.useFocus && (type.byproducts || []).length > 0 &&
          actor.focus >= prof.focusReserve + cfg.focus.cost.gather;
        if (ctx.command({ type: 'GATHER', actor: actor.id, node: node.id, focus: useFocus }).ok) {
          mem.streak++;
          const lot = state.veins[node.vein].lot;
          if (!mem.seen.includes(lot)) {
            mem.seen.push(lot);
            if (mem.seen.length > 80) mem.seen.shift();
          }
          return;
        }
      }
      mem.avoid[node.id] = state.t + 60; // 막혀서 못 닿았거나 캘 수 없음
    }
    mem.target = null;
  }

  if (!mem.skill || mem.streak >= prof.streak) {
    mem.skill = lowestSkill(actor, prof.skills);
    mem.streak = 0;
  }
  const target = chooseNode(ctx, actor, mem.skill, prof, mem);
  if (!target) {
    mem.skill = prof.skills[(prof.skills.indexOf(mem.skill) + 1) % prof.skills.length];
    mem.streak = 0;
    if (++mem.misses > prof.skills.length) {
      mem.misses = 0;
      mem.mode = 'return';
      goHome(ctx, actor);
    }
    return;
  }
  mem.misses = 0;
  mem.target = target.node.id;
  // v0.4.9: 도구가 노드에 닿는 거리(nodes.json work)에 서서 캔다
  const work = target.type.work ?? (target.type.solid || 0) + 0.9;
  if (Math.abs(dist(actor, target.node) - work) > cfg.gather.workSlackM) {
    moveNear(ctx, actor, target.node, work);
  }
}

function returnStep(ctx, actor, mem) {
  const here = settlementAt(ctx, actor);
  if (!here) {
    goHome(ctx, actor);
    return;
  }
  // 들르려던 마을이 아니면 마저 간다(지나가는 길에 들른 마을은 건너뛴다)
  if (mem.goTo && mem.goTo !== here.id) {
    goHome(ctx, actor);
    return;
  }
  mem.goTo = null;
  mem.lastVisit = mem.lastVisit || {};
  mem.lastVisit[here.id] = ctx.state.t;
  // 숲 성향(사냥을 자주 가는 봇)은 숲머리에 제재대가 서면 귀환 지점을 숲머리로 옮긴다(v0.4.1)
  const forest = Object.values(ctx.state.settlements)[1];
  if (forest && here.id === forest.id && actor.home !== forest.id && (prof0(ctx, actor).hunt ?? 0) >= 0.3 && hasStation(forest, 'sawbench', 2)) {
    ctx.command({ type: 'SET_HOME', actor: actor.id });
  }
  ctx.command({ type: 'STORE', actor: actor.id, all: true });
  for (const e of [...actor.bag]) {
    if (!e.uid) continue;
    const def = ctx.data.items[e.item];
    if (!def.tool) continue;
    if (e.broken || bestTool(ctx, actor, def.tool.skill) !== e) ctx.command({ type: 'STORE', actor: actor.id, key: e.uid });
  }
  const prof = ctx.data.agents[actor.ai.profile] || ctx.data.agents.settler;
  equipBest(ctx, actor);
  for (const e of [...actor.bag]) {
    if (!e.uid) continue;
    const def = ctx.data.items[e.item];
    if ((def.weapon || def.armor) && !Object.values(actor.equip || {}).includes(e.uid)) ctx.command({ type: 'STORE', actor: actor.id, key: e.uid });
  }
  deliverOrders(ctx, actor);
  projectRound(ctx, actor, prof);
  shipRound(ctx, actor, prof);
  marketRound(ctx, actor, prof, mem);
  mem.mode = 'craft';
  mem.rounds = 0;
  mem.plan = null;
}

// ── 마을 사업(v0.4) ──────────────────────────────────
// 사업에 내고도 내 몫으로 남겨 둘 양: 정제품은 KEEP, 원자재는 조금(돌은 돌 도구 몇 개 몫)
function projectKeep(ctx, item) {
  if (ctx.data.items[item].stage === 'raw') return 10;
  return KEEP[item] ?? 0;
}

// 성향이 돕는 열린 사업들이 아직 받을 물자: { item: { total, at: { sid: q } } }
function projectShort(ctx, prof) {
  const out = {};
  for (const sid of Object.keys(ctx.state.settlements)) {
    for (const p of wantedProjects(ctx, prof, sid)) {
      for (const item of Object.keys(ctx.data.projects[p.id].needs)) {
        const q = needLeft(ctx, p.id, item);
        if (q <= 0) continue;
        const o = out[item] || (out[item] = { total: 0, at: {} });
        o.total += q;
        o.at[sid] = (o.at[sid] || 0) + q;
      }
    }
  }
  return out;
}

// 남길 은화(reserve)를 뺀 돈의 일부(donate)를 낸다. 남는 물자 가운데 사업에 필요한 것도 낸다.
// projects: 'station'이면 작업대 사업만 돕는다(장인 성향)
function projectRound(ctx, actor, prof) {
  const here = settlementAt(ctx, actor);
  const share = prof.donate ?? 0.25;
  if (!here || share <= 0) return;
  const open = wantedProjects(ctx, prof, here.id);
  if (!open.length) return;
  const lists = localLists(ctx, actor);
  for (const p of open) {
    for (const item of Object.keys(ctx.data.projects[p.id].needs)) {
      const left = needLeft(ctx, p.id, item);
      if (left <= 0) continue;
      // 남겨 둘 양(projectKeep)만 빼고 필요한 만큼 낸다
      const have = countItem(lists, item);
      let q = Math.min(left, Math.max(0, have - projectKeep(ctx, item)));
      for (const e of flat(lists).filter((x) => x.item === item && !x.uid).sort((x, y) => entryStar(ctx, x) - entryStar(ctx, y))) {
        if (q <= 0) break;
        const n = Math.min(q, qtyOf(e));
        if (ctx.command({ type: 'CONTRIBUTE', actor: actor.id, project: p.id, key: keyOf(e), qty: n }).ok) q -= n;
      }
    }
  }
  const spare = Math.floor((actor.silver - (prof.reserve ?? 800)) * share);
  if (spare >= 20) {
    let left = spare;
    for (const p of openProjects(ctx, here.id)) {
      if (left <= 0) break;
      if (!open.includes(p)) continue;
      const q = Math.min(left, silverLeft(ctx, p.id));
      if (q > 0 && ctx.command({ type: 'CONTRIBUTE', actor: actor.id, project: p.id, silver: q }).ok) left -= q;
    }
  }
}

// ── 창고 운송(v0.4) ──────────────────────────────────
// 여기서 못 다루는 재료는 다룰 수 있는 마을로 보낸다. 다룰 곳이 어디에도 없으면 그냥 둔다.
const USES = new WeakMap();
function usesOf(ctx, item) {
  let map = USES.get(ctx.data);
  if (!map) {
    map = {};
    for (const r of ctx.data.lists.recipes) {
      for (const it of ctx.data.lists.items) {
        if (it.kind !== 'material') continue;
        if (r.slots.some((sl) => (sl.item ? sl.item === it.id : (!sl.family || sl.family === it.family) && (!sl.stage || sl.stage === it.stage) && (sl.minTier == null || it.tier >= sl.minTier)))) {
          (map[it.id] = map[it.id] || []).push(r);
        }
      }
    }
    USES.set(ctx.data, map);
  }
  return map[item] || [];
}

// 원자재는 주로 정제해서 쓴다(원목 → 판재). 정제법이 있으면 그것만 본다.
function mainUses(ctx, item) {
  const all = usesOf(ctx, item);
  if (ctx.data.items[item].stage !== 'raw') return all;
  const refine = all.filter((r) => r.type === 'refine' && r.slots[0].item === item);
  return refine.length ? refine : all;
}

function usableAnywhere(ctx, actor, item) {
  return Object.values(ctx.state.settlements).some((s) => canUseAt(ctx, actor, s, item) || bestBid(ctx, s.id, item, 5));
}

function canUseAt(ctx, actor, s, item) {
  return mainUses(ctx, item).some((r) => actor.skills[r.skill].level >= r.level && (r.station === 'hand' || hasStation(s, r.station, r.stationTier || 1)));
}

// 1) 여기서 못 다루는 재료는 다룰 수 있는 마을로 통째로 보낸다(그 마을에서 쓰고, 남으면 거기서 판다).
// 2) 여기서 다루는 재료의 팔 몫은, 다른 마을 사자 값이 운송비를 빼고도 10% 넘게 좋으면 그쪽으로 보낸다.
//    받을 마을도 그 재료를 다룰 수 있어야 한다(아니면 1번 규칙에 걸려 되돌아온다).
function shipRound(ctx, actor, prof) {
  if (prof.ship === false) return;
  const here = settlementAt(ctx, actor);
  if (!here) return;
  const store = storeOf(actor, here.id);
  const others = Object.values(ctx.state.settlements).filter((s) => s.id !== here.id && s.region === here.region); // v3.4: 배는 같은 지역 마을끼리만 다닌다
  const rate = ctx.cfg.settle.ship.rate;
  const byItem = {};
  for (const e of store) {
    if (e.uid || ctx.data.items[e.item].kind !== 'material') continue;
    (byItem[e.item] = byItem[e.item] || []).push(e);
  }
  const whole = {};
  const parts = [];
  const short = (prof.donate ?? 0.25) > 0 ? projectShort(ctx, prof) : {};
  for (const [item, list] of Object.entries(byItem)) {
    // 이 마을 사업이 기다리는 물자는 여기 둔다
    if (short[item]?.at[here.id]) continue;
    const useHere = canUseAt(ctx, actor, here, item);
    const users = others.filter((s) => canUseAt(ctx, actor, s, item));
    if (!useHere && users.length && !Object.keys(short[item]?.at || {}).length) {
      (whole[users[0].id] = whole[users[0].id] || []).push(...list);
      continue;
    }
    // 여기서 다루면 다룰 수 있는 다른 마을로만, 아무 데서도 못 다루면(사고팔기만 하는 물건) 어디로든
    const targets = useHere ? users : others;
    for (const e of list) {
      const q = surplusOf(ctx, actor, e);
      if (q <= 0) continue;
      const star = entryStar(ctx, e);
      const hereBid = bestBid(ctx, here.id, item, star)?.price ?? 0;
      let best = null;
      for (const s of targets) {
        const net = (bestBid(ctx, s.id, item, star)?.price ?? 0) - baseValue(ctx, item, star) * rate;
        if (net > hereBid * 1.1 && net > 0 && (!best || net > best.net)) best = { s, net };
      }
      if (best) parts.push({ to: best.s.id, e, qty: q });
    }
  }
  // 3) 다른 마을 사업에만 필요한 물자는 그 마을로 보낸다(다음에 들러서 낸다)
  for (const [item, o] of Object.entries(short)) {
    if (o.at[here.id]) continue;
    let spare = countItem([store], item) - projectKeep(ctx, item);
    for (const [sid, q] of Object.entries(o.at)) {
      let need = Math.min(spare, q - countItem([storeOf(actor, sid)], item));
      for (const e of byItem[item] || []) {
        if (need <= 0) break;
        const n = Math.min(need, e.qty - (parts.filter((x) => x.e === e).reduce((t, x) => t + x.qty, 0)));
        if (n <= 0) continue;
        parts.push({ to: sid, e, qty: n });
        need -= n;
        spare -= n;
      }
    }
  }
  // 받을 마을마다 한 번에 묶어 보낸다(최소 운송비를 한 번만 낸다)
  const batch = {};
  for (const [to, list] of Object.entries(whole)) for (const e of list) (batch[to] = batch[to] || new Map()).set(e, e.qty);
  for (const mv of parts) {
    const m = batch[mv.to] || (batch[mv.to] = new Map());
    if (!m.has(mv.e)) m.set(mv.e, Math.min(mv.e.qty, mv.qty));
    else m.set(mv.e, Math.min(mv.e.qty, m.get(mv.e) + mv.qty));
  }
  for (const [to, m] of Object.entries(batch)) {
    const list = [...m.entries()].filter(([, q]) => q > 0);
    if (!list.length) continue;
    const fee = shipFee(ctx, actor, here.id, list.map(([e, q]) => ({ item: e.item, star: entryStar(ctx, e), qty: q })));
    if (actor.silver < fee + 40) continue;
    ctx.command({ type: 'SHIP', actor: actor.id, to, items: list.map(([e, q]) => ({ key: keyOf(e), qty: q })) });
  }
}

// 이번 라운드에 만들 것 (순수 데이터 목록)
// 시험에서 계획만 들여다볼 수 있게 내보낸다
export function makePlan(ctx, actor, prof) {
  const { data } = ctx;
  const here = settlementAt(ctx, actor);
  const lists = localLists(ctx, actor);
  const count = (id) => countItem(lists, id);
  const plan = [];
  learnBlueprints(ctx, actor);
  for (const skill of prof.skills) {
    const cur = bestTool(ctx, actor, skill);
    const tier = toolTier(ctx, cur);
    const [stone, copper] = prof.tools[skill];
    // 수리: 쓰던 도구(없으면 창고에서 가장 좋은 것)가 많이 닳았거나 부서졌으면 고친다(v3.4: 등급 상관없이)
    const isTool = (e) => e.uid && data.items[e.item].tool?.skill === skill && data.items[e.item].tool.tier >= 1;
    const want = cur && tier >= 1 && repairWorth(ctx, actor, prof, cur) ? cur
      : flat(lists).filter((e) => isTool(e) && e.broken && repairWorth(ctx, actor, prof, e)).sort((x, y) => toolVal({ ...y, broken: false }) - toolVal({ ...x, broken: false }))[0];
    if (want) plan.push({ repair: want.uid, station: ctx.cfg.repair.stations.tool });
    if (tier < 0) plan.push({ recipe: stone, n: 1, skipIfTool: skill });
    if (tier < 1) plan.push({ recipe: copper, n: 1, tune: 'gatherSpeed', skipIfTier: [skill, 1] });
    // 더 나은 도구(v3.4): 철·낚싯대까지, 같은 티어라도 숙련이 올라 10% 넘게 나으면
    else if (!want) plan.push(...upgradeSteps(ctx, actor, here, (d) => d.tool?.skill === skill, cur, 'gatherSpeed', 'gatherSpeed', skill));
  }
  if (prof.hunt > 0) {
    const kind = weaponKind(ctx, actor, prof);
    const w = bestGear(ctx, actor, 'weapon');
    const wt = Math.max(gearTier(ctx, w, 'weapon'), gearTier(ctx, ownedGear(ctx, actor, 'weapon'), 'weapon'));
    // 무기: 돌 몽둥이부터. 그다음은 쓰는 갈래(검·도끼·창·망치·활·지팡이)에서 지금 것보다 나은 것(v3.4)
    if (wt < 0) plan.push({ recipe: 'rc_club', n: 1, skipIfWeapon: 0 });
    // 고치기(v3.4: 등급 상관없이): 손에 든 무기와 입은 갑옷
    const fixing = new Set();
    const all = flat(lists);
    for (const slot of ['weapon', 'head', 'chest', 'legs']) {
      // 낀 것(부서졌어도), 없으면 가장 좋은 것
      const worn = actor.equip?.[slot] && all.find((x) => x.uid === actor.equip[slot]);
      const e = worn || (slot === 'weapon' ? w : bestGear(ctx, actor, slot));
      if (e && repairWorth(ctx, actor, prof, e)) {
        plan.push({ repair: e.uid, station: ctx.cfg.repair.stations[slot === 'weapon' ? 'weapon' : 'armor'] });
        fixing.add(slot);
      }
    }
    if (!fixing.has('weapon')) plan.push(...upgradeSteps(ctx, actor, here, (d) => d.weapon?.type === kind, w, 'attack', 'attack', 'weapon'));
    // 갑옷: 가죽과 갈대 천이 모이면 두건 → 바지 → 조끼
    for (const slot of ['head', 'legs', 'chest']) {
      if (ownedGear(ctx, actor, slot)) continue;
      plan.push({ recipe: ARMOR_RC[slot], n: 1, tune: 'armor' });
    }
    const heals = flat(lists).filter((e) => data.items[e.item].effect === 'heal').reduce((s2, e) => s2 + e.qty, 0);
    if (heals < 6) plan.push({ recipe: 'rc_meat', n: 2 });
  }
  for (const id of REFINES) {
    const r = data.recipes[id];
    const input = r.slots[0].item;
    plan.push({ recipe: id, n: 6, catalyst: true, focus: true, keepItem: input, keepNeed: r.slots[0].qty, keepQty: prof.keep?.[input] || 0 });
  }
  if (prof.foodTarget > 0 && foods(ctx, actor) < prof.foodTarget) {
    plan.push({ recipe: 'rc_soup', n: 1 });
    plan.push({ recipe: 'rc_dried_berry', n: 1, skipIfFood: true });
  }
  const copperLevel = data.recipes[prof.tools[prof.skills[0]][1]].level;
  if (actor.skills.smithing.level < copperLevel) plan.push({ recipe: 'rc_nails_copper', n: 3 });
  else if (count('ingot_copper') > 9 && count('nails_copper') < 12) plan.push({ recipe: 'rc_nails_copper', n: 1 });
  if (count('lumber_drift') >= 4 && count('stake_wood') < 40) plan.push({ recipe: 'rc_stake_wood', n: 1, auto: 'cheap' });
  if (count('nails_copper') >= 6 && count('crate_wood') < 4) plan.push({ recipe: 'rc_crate', n: 1 });
  // 마을 사업에 모자란 물자 가운데 여기서 만들 수 있는 것은 만든다(구리 못은 대장 경험치가 도는 길, v0.4)
  if (here && (prof.donate ?? 0.25) > 0) {
    const short = projectShort(ctx, prof);
    for (const [item, o] of Object.entries(short)) {
      const elsewhere = Object.keys(ctx.state.settlements).reduce((t, sid) => t + (sid === here.id ? 0 : countItem([storeOf(actor, sid)], item)), 0);
      const spare = o.total - elsewhere - Math.max(0, count(item) - projectKeep(ctx, item));
      if (spare <= 0) continue;
      const r = data.lists.recipes.find((x) => x.output.item === item && actor.skills[x.skill].level >= x.level
        && (x.station === 'hand' || hasStation(here, x.station, x.stationTier || 1)));
      if (!r) continue;
      const input = r.slots[0].item;
      plan.push({ recipe: r.id, n: Math.min(6, Math.ceil(spare / r.output.qty)), catalyst: r.type === 'refine', focus: r.type === 'refine',
        ...(input ? { keepItem: input, keepNeed: r.slots[0].qty, keepQty: 0 } : {}), auto: 'cheap' });
    }
  }
  // 주문 게시판: 만들 수 있는 의뢰는 계획에 넣는다(입문자는 게시판만 보고 만들지는 않는다)
  if (prof.market !== 'ordersOnly') {
    for (const o of ctx.state.orders) {
      if (o.left <= 0 || (here && o.at && o.at !== here.id)) continue;
      const r = Object.values(data.recipes).find((x) => x.output.item === o.item);
      if (!r || actor.skills[r.skill].level < r.level) continue;
      const have = countDeliverable(ctx, lists, o);
      if (have >= o.left) continue;
      const def = data.items[o.item];
      // 장비 의뢰는 한 번만 해 본다(별이 모자라 못 낸 것이 있으면 또 만들지 않는다)
      if (def.kind === 'equipment' && countItem(ownedLists(actor), o.item) >= o.left) continue;
      const n = def.tool ? 1 : Math.min(6, Math.ceil((o.left - have) / r.output.qty));
      plan.push({ recipe: r.id, n, tune: def.tool ? 'gatherSpeed' : null, forOrder: o.id, catalyst: r.type === 'refine', focus: r.type === 'refine' });
    }
  }
  return plan;
}

// 이 마을 주문 게시판에 넘길 수 있는 것은 넘긴다
function deliverOrders(ctx, actor) {
  const here = settlementAt(ctx, actor);
  if (!here) return;
  const lists = localLists(ctx, actor);
  for (const o of ctx.state.orders) {
    if (o.left <= 0 || (o.at && o.at !== here.id)) continue;
    if (countDeliverable(ctx, lists, o) > 0) ctx.command({ type: 'ORDER_DELIVER', actor: actor.id, order: o.id });
  }
}

// 남는 것 팔기. 성향(prof.market)에 따라 다르다.
//  normal: 좋은 사자 주문엔 바로 넘기고, 아니면 남들 최저가보다 조금 싸게 내놓는다(기본값 55% 아래로는 안 판다)
//  quality: ★3 이상은 아껴 두고 나머지만 판다. 도구 재료는 ★3 이상으로 사 온다
//  trader: 주문 게시판에 넘길 물건을 거래소에서 사 오고, 한참 싸게 나온 물건은 사 뒀다가 산 값보다 비싸게 판다
//  dump: 기다리기 싫어한다. '한꺼번에 팔기'로 좋은 사자엔 넘기고 나머지는 시세 95%로 건다(걸 자리가 없으면 상인에게)
//  orders / ordersOnly: 주문만 하고 거래소는 안 쓴다
const KEEP = { ingot_copper: 12, lumber_birch: 12, lumber_drift: 12, nails_copper: 30, sand_fine: 6, sap_birch: 6, food_soup: 6, food_berry: 6, leather: 14, food_meat: 8, ingot_iron: 12, lumber_oak: 4, cloth_reed: 8 };

function surplusOf(ctx, actor, e) {
  const def = ctx.data.items[e.item];
  const have = countItem(localLists(ctx, actor), e.item);
  if (def.stage === 'raw') return Math.max(0, Math.min(qtyOf(e), have - (e.item === 'hide_raw' || e.item === 'meat_raw' ? 30 : 60)));
  return Math.max(0, Math.min(qtyOf(e), have - (KEEP[e.item] ?? 0)));
}

const myMarket = (ctx, actor) => ordersOf(ctx, actor.id, 'actor');

function noteCost(mem, item, star, price) {
  mem.cost = mem.cost || {};
  const k = item + '|' + star;
  mem.cost[k] = mem.cost[k] ? Math.round((mem.cost[k] * 0.7 + price * 0.3) * 100) / 100 : price;
}

// 사 와서 주문에 넘기기(시세 차익). 주문 보상이 거래소 값보다 넉넉할 때만 산다.
function buyForOrders(ctx, actor, mem) {
  const here = settlementAt(ctx, actor);
  const m = bookOf(ctx, here.id);
  const lists = localLists(ctx, actor);
  let budget = Math.floor(actor.silver * 0.6);
  for (const o of ctx.state.orders) {
    if (o.left <= 0 || (o.at && o.at !== here.id)) continue;
    let need = o.left - countDeliverable(ctx, lists, o);
    for (const a of m.asks.filter((x) => x.item === o.item && x.star >= o.minStar && x.owner !== actor.id).sort((x, y) => x.price - y.price)) {
      if (need <= 0 || a.price > o.reward * 0.8 || budget < a.price) break;
      const q = Math.min(a.qty, need, Math.floor(budget / a.price));
      const r = ctx.command({ type: 'MARKET_BUY', actor: actor.id, item: a.item, minStar: a.star, qty: q, price: a.price, ioc: true });
      if (!r.ok) break;
      budget -= q * a.price;
      need -= q;
      noteCost(mem, a.item, a.star, a.price);
    }
  }
  deliverOrders(ctx, actor);
}

function marketRound(ctx, actor, prof, mem) {
  const style = prof.market || 'normal';
  if (style === 'orders' || style === 'ordersOnly') return;
  const here = settlementAt(ctx, actor);
  const at = here.id;
  const m = bookOf(ctx, at);
  const cap = ctx.cfg.market.maxOrdersPerOwner;
  // 반나절 넘게 안 팔린 내 팔자는 거둬서 다시 값을 매긴다
  for (const o of myMarket(ctx, actor)) {
    if (o.entry && ctx.state.t - o.t >= ctx.clock.hourLen * 12) ctx.command({ type: 'MARKET_CANCEL', actor: actor.id, id: o.id });
  }
  if (style === 'trader') buyForOrders(ctx, actor, mem);
  let open = myMarket(ctx, actor).length;
  const mineHere = (item, star) => myMarket(ctx, actor).some((o) => o.at === at && o.entry && o.item === item && o.star === star);
  for (const e of [...storeOf(actor, at)]) {
    if (!tradable(ctx, e)) continue;
    const q = surplusOf(ctx, actor, e);
    if (q <= 0) continue;
    const star = entryStar(ctx, e);
    if (style === 'quality' && star >= 3) continue;
    const base = baseValue(ctx, e.item, star);
    const bid = bestBid(ctx, at, e.item, star);
    const key = keyOf(e);
    const cost = mem.cost?.[e.item + '|' + star];
    if (style === 'dump') {
      // v0.2.1부터 '한꺼번에 팔기'를 쓴다: 시세 85% 이상 사자엔 넘기고, 나머지는 시세 95%로 건다.
      // 걸 자리가 없을 때만 상인에게 넘긴다.
      const ref = refPrice(ctx, at, e.item, star);
      if (bid && bid.price >= ref * 0.85) {
        ctx.command({ type: 'MARKET_SELL', actor: actor.id, key, qty: Math.min(q, bid.qty), price: bid.price, ioc: true });
        continue;
      }
      if (mineHere(e.item, star)) continue;
      if (open < cap - 2) {
        if (ctx.command({ type: 'MARKET_SELL', actor: actor.id, key, qty: q, price: Math.max(npcPrice(ctx, e.item, star) + 1, Math.round(ref * 0.95)) }).ok) open++;
        continue;
      }
      ctx.command({ type: 'MARKET_DUMP', actor: actor.id, key, qty: q });
      continue;
    }
    const floor = Math.max(npcPrice(ctx, e.item, star) + 1, Math.round(cost ? Math.max(cost * 1.12, cost + 2) : base * 0.55));
    if (bid && bid.price >= Math.max(floor, base * 0.85)) {
      ctx.command({ type: 'MARKET_SELL', actor: actor.id, key, qty: Math.min(q, bid.qty), price: bid.price, ioc: true });
      continue;
    }
    if (open >= cap - 2) continue;
    if (mineHere(e.item, star)) continue;
    // 남들 최저가보다 1 싸게, 그러나 바닥값 아래로는 안 내린다
    const low = m.asks.filter((x) => x.item === e.item && x.star === star && x.owner !== actor.id).reduce((p, x) => Math.min(p, x.price), Infinity);
    const price = Math.max(floor, Math.min(Math.round(base * 0.95), low - 1));
    if (ctx.command({ type: 'MARKET_SELL', actor: actor.id, key, qty: q, price }).ok) open++;
  }
  if (style === 'trader') {
    // 한참 싸게 나온 물건 사 두기: 최근 체결가가 넉넉히 높을 때만
    let budget = Math.floor(actor.silver * 0.3);
    for (const a of [...m.asks]) {
      if (budget <= 0) break;
      if (a.owner === actor.id || baseValue(ctx, a.item, a.star) < 6) continue;
      if (a.price > baseValue(ctx, a.item, a.star) * 0.75) continue;
      if ((m.ref[a.item + '|' + a.star] ?? 0) < a.price * 1.15 + 2) continue;
      const q = Math.min(a.qty, Math.floor(budget / a.price), Math.max(0, 40 - countItem([storeOf(actor, at)], a.item)));
      if (q <= 0) continue;
      if (ctx.command({ type: 'MARKET_BUY', actor: actor.id, item: a.item, minStar: a.star, qty: q, price: a.price, ioc: true }).ok) {
        budget -= q * a.price;
        noteCost(mem, a.item, a.star, a.price);
      }
    }
  }
  // 도구 재료가 모자라면 산다(구리주괴). 장인 성향은 ★3 이상만
  const need = 6 - countItem(localLists(ctx, actor), 'ingot_copper');
  if (need > 0 && actor.skills.smithing.level >= 4) {
    const minStar = style === 'quality' ? 3 : 2;
    const ask = bestAsk(ctx, at, 'ingot_copper', minStar);
    if (ask && ask.price <= baseValue(ctx, 'ingot_copper', ask.star) * 1.1 && actor.silver >= ask.price * Math.min(need, ask.qty)) {
      ctx.command({ type: 'MARKET_BUY', actor: actor.id, item: 'ingot_copper', minStar, qty: Math.min(need, ask.qty), price: ask.price, ioc: true });
    }
  }
}

function craftStep(ctx, actor, prof, mem) {
  const { data, cfg } = ctx;
  if (!mem.plan) {
    if (actor.queue.length) {
      // 곧 끝나는 대기열만 기다린다. 길면 걸어 두고 채집하러 간다(설계 7.4).
      // 다음 단계 제작과 주문 납품은 다음 귀환 때 한다.
      const left = actor.queue[actor.queue.length - 1].endsAt - ctx.state.t;
      if (left <= 12) return;
      nextTrip(ctx, actor, prof, mem);
      return;
    }
    if (mem.orderCraft) {
      deliverOrders(ctx, actor);
      mem.orderCraft = false;
    }
    if (mem.rounds >= 3) {
      nextTrip(ctx, actor, prof, mem);
      return;
    }
    mem.rounds++;
    mem.plan = makePlan(ctx, actor, prof);
    mem.queued = 0;
  }
  const here = settlementAt(ctx, actor);
  // 이 마을 작업대만 쓴다(재료가 이 마을 창고에 있다). 마을 밖이면 가장 가까운 것.
  const stationHere = (type, tier = 1) => {
    if (!here) return nearestStation(ctx, actor, type);
    const st = stationIn(here, type);
    return st && st.tier >= tier ? st : null;
  };
  while (mem.plan.length) {
    const step = mem.plan[0];
    if (step.repair) {
      const st = stationHere(step.station || 'forge');
      if (!st) {
        mem.plan.shift();
        continue;
      }
      if (dist(actor, st) > cfg.craft.rangeM - 0.5) {
        if (step.walked) {
          mem.plan.shift();
          continue;
        }
        step.walked = true;
        moveNear(ctx, actor, st, (data.stations[st.type].r || 0.8) + 1.2);
        return;
      }
      if (ctx.command({ type: 'REPAIR', actor: actor.id, uid: step.repair }).ok && here && storeOf(actor, here.id).some((e) => e.uid === step.repair)) {
        ctx.command({ type: 'TAKE', actor: actor.id, key: step.repair });
      }
      mem.plan.shift();
      continue;
    }
    const r = data.recipes[step.recipe];
    if (step.skipIfWeapon != null && gearTier(ctx, bestGear(ctx, actor, 'weapon'), 'weapon') >= step.skipIfWeapon) {
      mem.plan.shift();
      continue;
    }
    if (step.skipIfTier && toolTier(ctx, bestTool(ctx, actor, step.skipIfTier[0])) >= step.skipIfTier[1]) {
      mem.plan.shift();
      continue;
    }
    if (step.skipIfTool && bestTool(ctx, actor, step.skipIfTool)) {
      mem.plan.shift();
      continue;
    }
    if (step.skipIfFood && foods(ctx, actor) >= prof.foodTarget) {
      mem.plan.shift();
      continue;
    }
    // 더 나은 장비(v3.4): 만들기 바로 앞에서 다시 견준다(그사이 더 좋은 것이 생겼거나 재료가 바뀌었을 수 있다)
    if (step.upgrade) {
      const u = step.upgrade;
      const cur = u.tag === 'weapon' ? bestGear(ctx, actor, 'weapon') : bestTool(ctx, actor, u.tag);
      const curV = u.key === 'attack' ? weaponVal(cur) : toolVal(cur);
      const pv = estimate(ctx, actor, here, r);
      if (!pv.ok || (pv.stats[u.key] ?? 0) <= curV * u.gain) {
        mem.plan.shift();
        continue;
      }
    }
    if (r.station !== 'hand') {
      const st = stationHere(r.station, r.stationTier || 1);
      if (!st) {
        mem.plan.shift();
        continue;
      }
      // 작업대의 일하는 자리로 간다(v0.4.9). 자리가 다 찼으면 예전처럼 곁에 선다.
      const far = dist(actor, st) > cfg.craft.rangeM - 0.5;
      const spot = step.walked ? null : freeSpot(ctx, actor, st);
      if (!step.walked && (far || (spot && Math.hypot(actor.x - spot.x, actor.z - spot.z) > 0.5))) {
        step.walked = true;
        if (spot) ctx.command({ type: 'MOVE', actor: actor.id, x: spot.x, z: spot.z });
        else moveNear(ctx, actor, st, (data.stations[st.type].r || 0.8) + 1.2);
        return;
      }
      if (far) {
        mem.plan.shift();
        continue;
      }
    }
    let done = 0;
    while (done < step.n && actor.queue.length < cfg.craft.queueMax) {
      if (step.keepItem && countItem(localLists(ctx, actor), step.keepItem) - step.keepNeed < step.keepQty) break;
      const cmd = { type: 'CRAFT', actor: actor.id, recipe: step.recipe, auto: step.auto || 'best' };
      if (step.catalyst) cmd.catalyst = 'auto';
      if (step.focus && prof.useFocus && actor.focus >= prof.focusReserve + cfg.focus.cost.refine) cmd.focus = true;
      if (step.tune && (prof.tune || step.forOrder) && actor.focus >= prof.focusReserve + cfg.focus.cost.tune) cmd.tune = step.tune;
      if (!ctx.check(cmd).ok) break;
      ctx.command(cmd);
      done++;
      mem.queued++;
      if (step.forOrder) mem.orderCraft = true;
    }
    mem.plan.shift();
  }
  mem.plan = null;
  if (!mem.queued && !actor.queue.length) {
    nextTrip(ctx, actor, prof, mem);
    mem.rounds = 0;
  }
}
