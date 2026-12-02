// 퀘스트 자동 진행(v3.20): 자동 조종(actor.ai.quest = true)이 메인 퀘스트를 따라간다.
// 플레이어와 같은 명령(ctx.command)으로만 움직이고, 기억은 actor.ai.mem.q(상태 안, 순수 데이터)에 둔다.
// 난수·실제 시계를 쓰지 않는다(멀티 잠금 걸음에서 같은 결과).
//
// 못 하는 단계를 만나면 조용히 헤매지 않고 멈춘다: 'autopilot.stuck' 이벤트(퀘스트·단계·까닭)를 내고 자동 조종을 끈다.
//   하는 단계: talk(건넬 물건 있으면 멈춤) · go · kill(레벨 모자라면 사냥으로 올림) · use · defend · have/gather(노드 캐기) · eat
//   멈추는 단계: faction(한 번 고르면 못 돌림) · 뱃길 건너기(한 번 건너면 못 돌아옴) · sell · store · repair · project · survey · craft · dismantle

import { stepOf, stepGoal, available, giverNow, takeMet, TALK_RANGE, USE_RANGE } from '../systems/quests.js';
import { startFight } from './fighter.js';
import { freeSpot } from './settler.js';
import { levelOf } from '../systems/level.js';
import { isAlive } from '../systems/mobs.js';
import { dist, npcPos, sitePos, settlementAt, storeOf, nearestStation, bestTool } from '../world.js';
import { regionAt } from '../terrain.js';
import { keyOf, countItem } from '../inventory.js';
import { recipeAllowed } from '../systems/factions.js';
import { tradable, baseValue } from '../market.js';

const STUCK_SEC = 900; // 같은 단계에서 이만큼(게임 초) 진척이 없으면 멈춘다
const GRIND_SEC = 600; // 레벨이 모자라면 한 번에 이만큼 사냥한다
const GRIND_MAX = 4; // 사냥으로 올려 보는 횟수
const DOWN_MAX = 3; // 같은 단계에서 이만큼 쓰러지면 멈춘다
const LEVEL_GAP = 3; // 짐승 레벨이 내 레벨 + 이만큼보다 높으면 먼저 레벨을 올린다

const mainOrder = (ctx) => ctx.data.chapters.flatMap((c) => c.quests);

function stuck(ctx, actor, mem, why, detail = {}) {
  const id = mem.q?.id || null;
  const p = id ? actor.quests.active[id] : null;
  ctx.emit('autopilot.stuck', { actor: actor.id, quest: id, step: p ? p.step : null, stepType: id ? stepOf(ctx, actor, id)?.type ?? null : null, why, ...detail });
  actor.ai.quest = false;
  actor.ai.on = false;
  actor.move = null;
  actor.dest = null;
  return true;
}

// 지금 따라갈 퀘스트: 하고 있는 메인 퀘스트, 없으면 받을 수 있는 다음 메인 퀘스트
function pick(ctx, actor) {
  const Q = actor.quests;
  const act = Object.keys(Q.active).filter((id) => ctx.data.quests[id]?.kind === 'main');
  if (act.length) return { id: act.sort((a, b) => mainOrder(ctx).indexOf(a) - mainOrder(ctx).indexOf(b))[0], accept: false };
  for (const id of mainOrder(ctx)) {
    if (Q.done[id] != null) continue;
    const q = ctx.data.quests[id];
    if (available(ctx, actor, q)) return { id, accept: true };
  }
  return null;
}


// ── 물건 얻기 계획(v3.20): 모자란 재료는 캐고, 제작법이 있으면 만든다. 못 하면 까닭을 돌려준다 ─────
const isle = (ctx, o) => regionAt(ctx.data.lists.regions, o.x)?.island;
const sameIsle = (ctx, a, o) => isle(ctx, a) === isle(ctx, o);
// 곁 40m 안에 나보다 훨씬 센 짐승(무리·야영지)이 있나
const dangerNear = (ctx, all, x, lvl) => all.some((o) => o !== x && (ctx.data.creatures[o.type]?.level ?? 1) > lvl + 2 && Math.hypot(o.x - x.x, o.z - x.z) < 40);
const slotMatch = (data, item, slot) => {
  const def = data.items[item];
  if (!def || def.kind !== 'material') return false;
  if (slot.item) return item === slot.item;
  if (slot.family && def.family !== slot.family) return false;
  if (slot.stage && def.stage !== slot.stage) return false;
  if (slot.minTier != null && def.tier < slot.minTier) return false;
  return true;
};
function haveLists(ctx, actor) {
  const here = settlementAt(ctx, actor);
  return here ? [actor.bag, storeOf(actor, here.id)] : [actor.bag];
}
const knowsRecipe = (ctx, actor, r) => recipeAllowed(ctx, actor, r) && (!r.blueprint || actor.known?.[r.id]) && actor.skills[r.skill].level >= r.level;
function nodeFor(ctx, actor, item) {
  let best = null;
  for (const n of Object.values(ctx.state.nodes)) {
    const def = ctx.data.nodes[n.type];
    if (def.item !== item || n.charges <= 0) continue;
    if (def.tier > 0 && !bestTool(ctx, actor, def.skill)) continue;
    if (!sameIsle(ctx, actor, n)) continue;
    const d = dist(actor, n);
    if (!best || d < best.d) best = { node: n, d };
  }
  return best;
}
// → { do: 'done' } | { do: 'gather', node } | { do: 'craft', recipe } | { do: 'station', type } | { do: 'fail', why }
export function planItem(ctx, actor, item, qty, depth = 0) {
  if (countItem(haveLists(ctx, actor), item) >= qty) return { do: 'done' };
  const nf = nodeFor(ctx, actor, item);
  if (nf) return { do: 'gather', node: nf.node };
  if (depth > 3) return { do: 'fail', why: 'too_deep', item };
  const r = ctx.data.lists.recipes.filter((x) => x.output.item === item && knowsRecipe(ctx, actor, x)).sort((a, b) => a.level - b.level)[0];
  if (!r) return { do: 'fail', why: 'no_source', item };
  return planRecipe(ctx, actor, r, depth);
}
function planRecipe(ctx, actor, r, depth = 0) {
  if (actor.queue.length) return { do: 'wait' };
  const cmd = { type: 'CRAFT', actor: actor.id, recipe: r.id, auto: 'best' };
  const c = ctx.check(cmd);
  if (c.ok) return { do: 'craft', cmd };
  if (c.error === 'no_station' || c.error === 'station_tier') {
    const st = nearestStation(ctx, actor, r.station);
    return st ? { do: 'station', st } : { do: 'fail', why: 'no_station', item: r.station };
  }
  if (c.error === 'missing_materials') {
    const lists = haveLists(ctx, actor);
    for (const slot of r.slots) {
      const got = lists.flat().filter((e) => !e.uid && slotMatch(ctx.data, e.item, slot)).reduce((n, e) => n + e.qty, 0);
      if (got >= slot.qty) continue;
      // 이 슬롯에 맞는 물건 가운데 얻기 쉬운 것(캘 수 있는 가까운 노드 → 만들 수 있는 것)
      const cands = ctx.data.lists.items.filter((d) => slotMatch(ctx.data, d.id, slot)).map((d) => d.id);
      let best = null;
      for (const it of cands) {
        const nf = nodeFor(ctx, actor, it);
        if (nf && (!best || nf.d < best.d)) best = { it, d: nf.d };
      }
      if (best) return { do: 'gather', node: nodeFor(ctx, actor, best.it).node };
      for (const it of cands) {
        const pl = planItem(ctx, actor, it, slot.qty - got + countItem(lists, it), depth + 1);
        if (pl.do !== 'fail') return pl;
      }
      return { do: 'fail', why: 'no_source', item: slot.item || slot.family || '?' };
    }
  }
  return { do: 'fail', why: c.error, item: r.id };
}


// 계획 하나를 실행한다. true = 이번 판단을 썼다
function runPlan(ctx, actor, mem, pl, H) {
  switch (pl.do) {
    case 'wait':
      return true;
    case 'gather': {
      const n = pl.node;
      if (dist(actor, n) > ctx.cfg.gather.rangeM - 0.4) {
        H.moveNear(ctx, actor, n, 1.4);
        return true;
      }
      const r = ctx.command({ type: 'GATHER', actor: actor.id, node: n.id, focus: false });
      if (!r.ok) return stuck(ctx, actor, mem, 'gather_failed', { error: r.error, node: n.type });
      return true;
    }
    case 'craft': {
      const r = ctx.command(pl.cmd);
      if (!r.ok) return stuck(ctx, actor, mem, 'craft_failed', { error: r.error, recipe: pl.cmd.recipe });
      return true;
    }
    case 'station': {
      // 작업대의 서는 자리(일자리)로 간다. 없으면 가까이
      const sp = freeSpot(ctx, actor, pl.st);
      if (sp) ctx.command({ type: 'MOVE', actor: actor.id, x: sp.x, z: sp.z });
      else H.moveNear(ctx, actor, pl.st, 1.6);
      return true;
    }
    default:
      return stuck(ctx, actor, mem, pl.why || 'plan_failed', { item: pl.item });
  }
}
// 건넬·가질 물건들을 채우는 다음 계획(다 채웠으면 null)
function planNeeds(ctx, actor, need) {
  for (const [item, qty] of Object.entries(need)) {
    const pl = planItem(ctx, actor, item, qty);
    if (pl.do !== 'done') return pl;
  }
  return null;
}

// 반환: true = 이번 판단은 퀘스트 쪽이 맡았다 / false = 일반 자동 조종(사냥 등)에 맡긴다
export function questStep(ctx, actor, prof, mem, H) {
  const t = ctx.state.t;
  const q = mem.q || (mem.q = { id: null, key: '', since: t, downs: 0, downAt: 0, grindUntil: 0, grinds: 0 });
  // 레벨을 올리는 사냥 시간 동안은 일반 자동 조종이 한다

  const sel = pick(ctx, actor);
  if (!sel) {
    const left = mainOrder(ctx).filter((id) => actor.quests.done[id] == null).length;
    return stuck(ctx, actor, mem, left ? 'no_quest' : 'all_done', { left });
  }
  const id = sel.id;
  const quest = ctx.data.quests[id];
  q.id = id;

  // 쓰러진 횟수(같은 단계에서)
  if (actor.cb?.downUntil > 0 && q.downAt !== actor.cb.downUntil) {
    q.downAt = actor.cb.downUntil;
    q.downs++;
  }

  // 퀘스트 받으러 가기
  if (sel.accept) {
    const key = `${id}:accept`;
    if (q.key !== key) Object.assign(q, { key, since: t, downs: 0, grinds: 0 });
    if (t - q.since > STUCK_SEC) return stuck(ctx, actor, mem, 'no_progress');
    if (!quest.giver || quest.giver === 'board') return stuck(ctx, actor, mem, 'board_giver');
    const npc = giverNow(ctx, actor, quest);
    const pos = npcPos(ctx, npc);
    if (!pos) return stuck(ctx, actor, mem, 'npc_missing', { npc });
    if (dist(actor, pos) > TALK_RANGE) {
      H.moveNear(ctx, actor, pos, 2.2);
      return true;
    }
    const r = ctx.command({ type: 'QUEST_ACCEPT', actor: actor.id, quest: id });
    if (!r.ok) return stuck(ctx, actor, mem, 'accept_failed', { error: r.error });
    return true;
  }

  const p = actor.quests.active[id];
  const st = stepOf(ctx, actor, id);
  if (!st) return stuck(ctx, actor, mem, 'no_step');
  const key = `${id}:${p.step}:${p.n}:${p.used?.length || 0}:${Math.floor(levelOf(actor).xp / 15)}`;
  if (q.key !== key) Object.assign(q, { key, since: t, downs: 0, grinds: q.key.startsWith(`${id}:${p.step}:`) ? q.grinds : 0 });
  if (t - q.since > STUCK_SEC) return stuck(ctx, actor, mem, 'no_progress');
  if (q.downs >= DOWN_MAX) return stuck(ctx, actor, mem, 'died_repeatedly', { downs: q.downs });

  // 쉬어야 하면 쉰다(싸움 앞에서만)
  const fighting = st.type === 'kill' || st.type === 'defend';
  if (fighting && actor.cb && actor.cb.hp < actor.cb.maxHp * 0.55) return true;

  const goal = stepGoal(ctx, actor, id);
  const go = (pos, standoff = 1.4) => {
    H.moveNear(ctx, actor, pos, standoff);
    return true;
  };

  switch (st.type) {
    case 'talk': {
      if (!goal || goal.kind !== 'npc') return stuck(ctx, actor, mem, 'no_goal');
      if (!takeMet(ctx, actor, st)) return runPlan(ctx, actor, mem, planNeeds(ctx, actor, st.take) || { do: 'wait' }, H);
      if (dist(actor, goal) > TALK_RANGE) return go(goal, 2.2);
      const r = ctx.command({ type: 'TALK', actor: actor.id, npc: goal.npc, quest: id });
      if (!r.ok) return stuck(ctx, actor, mem, 'talk_failed', { error: r.error, npc: goal.npc });
      return true;
    }
    case 'go': {
      if (!goal) return stuck(ctx, actor, mem, 'no_goal');
      const site = sitePos(ctx, st.site);
      if (site && regionAt(ctx.data.lists.regions, site.x).island !== regionAt(ctx.data.lists.regions, actor.x).island) {
        return stuck(ctx, actor, mem, 'crossing', { site: st.site });
      }
      return go(goal, 0.4 * (goal.r || 3));
    }
    case 'use': {
      if (!goal) return stuck(ctx, actor, mem, 'no_goal');
      if (dist(actor, goal) > USE_RANGE - 0.4) return go(goal, 1.3);
      const r = ctx.command({ type: 'QUEST_USE', actor: actor.id, obj: goal.obj });
      if (!r.ok) return stuck(ctx, actor, mem, 'use_failed', { error: r.error, obj: goal.obj });
      return true;
    }
    case 'kill':
    case 'defend': {
      const mobs = st.type === 'kill' ? st.mobs : [...new Set((st.waves || []).flatMap((w) => Object.keys(w)))];
      const need = Math.max(...mobs.map((m) => ctx.data.creatures[m]?.level ?? 1));
      const lvl = levelOf(actor).lvl;
      // 이 짐승에게 진 적이 새로 생기면 레벨을 둘 더 올린 뒤에 다시 간다
      const lostN = mobs.reduce((n, m) => n + (mem.lost?.[m] || 0), 0);
      if (lostN > (q.lostSeen || 0)) {
        q.lostSeen = lostN;
        q.minLvl = Math.min(lvl + 1, need + 2);
      }
      if (need > lvl + LEVEL_GAP || lvl < (q.minLvl || 0)) {
        if (q.grinds >= GRIND_MAX && q.grindUntil <= t) return stuck(ctx, actor, mem, 'too_weak', { level: lvl, need });
        if (q.grindUntil <= t) q.grinds++;
        if (q.grindUntil <= t) q.grindUntil = t + GRIND_SEC;
        // 내게 알맞은 짐승(레벨 내 레벨 −3 ~ +1)을 가까운 것부터 잡아 레벨을 올린다
        const all = Object.values(ctx.state.mobs).filter((x) => isAlive(x) && sameIsle(ctx, actor, x));
        const pool = all.filter((x) => {
          const L = ctx.data.creatures[x.type]?.level ?? 1;
          // 곁에 훨씬 센 짐승(무리·야영지)이 있으면 건너뛴다
          if (dangerNear(ctx, all, x, lvl)) return false;
          if (all.filter((o) => o !== x && Math.hypot(o.x - x.x, o.z - x.z) < 22).length >= 2) return false; // 무리는 피한다
          return L <= lvl + 1 && L >= Math.max(1, lvl - 3) && !mobs.includes(x.type) && !(mem.lost?.[x.type] > 1);
        });
        const m = pool.sort((a, b) => dist(actor, a) - dist(actor, b))[0];
        if (!m) return false; // 알맞은 짐승이 없으면 평소 생활로
        if (dist(actor, m) <= 8) startFight(actor, m.id, H.fightOpts(prof));
        else H.moveNear(ctx, actor, m, 5);
        return true;
      }
      if (st.type === 'defend') {
        if (!goal) return stuck(ctx, actor, mem, 'no_goal');
        if (dist(actor, goal) > 0.5 * (goal.r || 8)) return go(goal, 0.3 * (goal.r || 8));
        return true; // 습격 물결은 오는 대로 맞선다
      }
      {
        const here = Object.values(ctx.state.mobs).filter((x) => isAlive(x) && sameIsle(ctx, actor, x));
        const site = st.site ? sitePos(ctx, st.site) : null;
        const ref = site || actor;
        const live = here.filter((x) => st.mobs.includes(x.type) && !(site && Math.hypot(x.x - site.x, x.z - site.z) > (site.r || 8) * 2.5 + 10) && !dangerNear(ctx, here, x, lvl));
        const m = live.sort((a, b) => dist(ref, a) - dist(ref, b))[0];
        if (m) {
          if (dist(actor, m) <= 8) startFight(actor, m.id, H.fightOpts(prof));
          else H.moveNear(ctx, actor, m, 5);
          return true;
        }
        if (goal && goal.kind === 'site') return go(goal, 0.3 * (goal.r || 8));
      }
      return true; // 짐승이 다시 나올 때까지 기다린다
    }
    case 'have':
    case 'gather': {
      if (st.type === 'have') {
        // 모자란 것을 채우는 계획. 가질 물건이 '이 중 하나'(any)이면 만들 수 있는 것부터
        let pl = null;
        if (st.any) {
          if (st.equip) {
            const worn = new Set(Object.values(actor.equip || {}).filter(Boolean));
            const e = actor.bag.find((x) => x.uid && st.any.includes(x.item));
            if (e) {
              if (!worn.has(e.uid)) {
                const r = ctx.command({ type: 'EQUIP', actor: actor.id, uid: e.uid });
                if (!r.ok) return stuck(ctx, actor, mem, 'equip_failed', { error: r.error });
              }
              return true;
            }
          } else if (st.any.some((it) => countItem(haveLists(ctx, actor), it) >= 1)) return true;
          for (const it of st.any) {
            const c = planItem(ctx, actor, it, 1);
            if (c.do !== 'fail') {
              pl = c;
              break;
            }
            pl = pl || c;
          }
        } else if (st.need) {
          pl = planNeeds(ctx, actor, st.need);
          if (!pl && st.orAny) pl = null;
        }
        if (pl) return runPlan(ctx, actor, mem, pl, H);
        return true; // 다 모았으니 퀘스트가 넘길 때까지 잠깐
      }
      if (!goal || goal.kind !== 'node') return stuck(ctx, actor, mem, 'no_goal');
      return runPlan(ctx, actor, mem, { do: 'gather', node: Object.values(ctx.state.nodes).filter((n) => n.charges > 0 && Math.hypot(n.x - goal.x, n.z - goal.z) < 0.5)[0] || { id: null, x: goal.x, z: goal.z, type: '?' } }, H);
    }
    case 'craft': {
      const item = st.items[0];
      const r = ctx.data.lists.recipes.filter((x) => x.output.item === item && knowsRecipe(ctx, actor, x)).sort((a, b) => a.level - b.level)[0];
      if (!r) return stuck(ctx, actor, mem, 'no_source', { item });
      return runPlan(ctx, actor, mem, planRecipe(ctx, actor, r), H);
    }
    case 'sell': {
      if (!settlementAt(ctx, actor)) return goal ? go(goal, 2) : stuck(ctx, actor, mem, 'no_goal');
      const e = actor.bag.find((x) => tradable(ctx, x));
      if (!e) return stuck(ctx, actor, mem, 'need_items', { items: ['sellable'] });
      const r = ctx.command({ type: 'MARKET_SELL', actor: actor.id, key: keyOf(e), qty: 1, price: Math.max(1, Math.round(baseValue(ctx, e.item, e.star) * 1.5)) });
      if (!r.ok) return stuck(ctx, actor, mem, 'sell_failed', { error: r.error });
      return true;
    }
    case 'store': {
      const here = settlementAt(ctx, actor);
      if (!here || (st.at && here.id !== st.at)) return goal ? go(goal, 2) : stuck(ctx, actor, mem, 'no_goal');
      const r = ctx.command({ type: 'STORE', actor: actor.id, all: true });
      if (!r.ok) return stuck(ctx, actor, mem, 'store_failed', { error: r.error });
      return true;
    }
    case 'repair': {
      const worn = actor.bag.find((x) => x.uid && x.maxDur != null && (x.broken || x.dur < x.maxDur));
      if (!worn) return stuck(ctx, actor, mem, 'need_items', { items: ['damaged_gear'] });
      if (goal && dist(actor, goal) > ctx.cfg.craft.rangeM - 0.8) return go(goal, 1.6);
      const r = ctx.command({ type: 'REPAIR', actor: actor.id, uid: worn.uid });
      if (!r.ok) return stuck(ctx, actor, mem, 'repair_failed', { error: r.error });
      return true;
    }
    case 'eat': {
      const food = actor.bag.find((e) => !e.uid && ctx.data.items[e.item].kind === 'consumable');
      if (!food) {
        // 먹을 것이 없으면 얻기 쉬운 음식부터 구한다(캘 수 있는 것 → 만들 수 있는 것)
        const edible = ctx.data.lists.items.filter((d) => d.kind === 'consumable' && !d.potion && (d.buff || d.effect === 'heal')).map((d) => d.id);
        let pl = null;
        for (const it of edible) {
          const c = planItem(ctx, actor, it, 1);
          if (c.do === 'fail') continue;
          if (!pl || (c.do === 'gather' && pl.do !== 'gather')) pl = c;
          if (pl.do === 'gather') break;
        }
        if (!pl) return stuck(ctx, actor, mem, 'need_items', { items: ['food'] });
        return runPlan(ctx, actor, mem, pl, H);
      }
      ctx.command({ type: 'EAT', actor: actor.id, key: keyOf(food) });
      return true;
    }
    case 'faction':
      return stuck(ctx, actor, mem, 'faction_choice');
    default:
      return stuck(ctx, actor, mem, 'unsupported_step', { stepType: st.type });
  }
}
