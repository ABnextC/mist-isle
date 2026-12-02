// 분해(v3.10, 설계 7.5): 만든 장비를 작업대 앞에서 풀어 재료 일부(기본 20~40%)를 돌려받는다.
// 만들 때의 재료 묶음은 장비에 남지 않아, 돌려받는 재료는 '분해 회수품' 묶음(속성 평범)으로 나온다.
import { rollQty } from '../formulas.js';
import { addEntry, slotsNeeded } from '../inventory.js';
import { stationFor, localStore, storeOf } from '../world.js';
import { settlementAt } from '../world.js';
import { addXp } from './progress.js';
import { questNote } from './quests.js';

export function recipeOf(ctx, item) {
  return Object.values(ctx.data.recipes).find((r) => r.type === 'craft' && r.output.item === item) || null;
}

// 돌려받는 몫: 최소 + (스킬 − 레시피 레벨) × 레벨당, 최대까지
export function fracOf(ctx, a, r) {
  const K = ctx.cfg.dismantle;
  const diff = Math.max(0, (a.skills[r.skill]?.level || 1) - r.level);
  return Math.min(K.max, K.min + diff * K.perLevel);
}

export function findOwn(ctx, a, uid) {
  let i = a.bag.findIndex((x) => x.uid === uid);
  if (i >= 0) return { e: a.bag[i], list: a.bag, i, where: 'bag' };
  const st = localStore(ctx, a);
  if (st) {
    i = st.findIndex((x) => x.uid === uid);
    if (i >= 0) return { e: st[i], list: st, i, where: 'storage' };
  }
  return null;
}

export function dismantleError(ctx, a, c) {
  if (!c.uid) return 'bad_args';
  const f = findOwn(ctx, a, c.uid);
  if (!f) return 'no_item';
  const def = ctx.data.items[f.e.item];
  if (def.kind !== 'equipment') return 'not_equipment';
  if (Object.values(a.equip || {}).includes(f.e.uid)) return 'equipped';
  if (def.bind || f.e.named) return 'bound';
  const r = recipeOf(ctx, f.e.item);
  if (!r) return 'no_recipe_for';
  if (!stationFor(ctx, a, r.station)) return 'no_station';
  return { ...f, def, r };
}

// 회수품 묶음: 물건마다 하나, 속성은 흔한 산지의 가운데 값
function salvageLot(ctx, item) {
  const id = `Lsalv_${item}`;
  if (!ctx.state.lots[id]) {
    const def = ctx.data.items[item];
    const mid = Math.round((ctx.cfg.salvage.prop[0] + ctx.cfg.salvage.prop[1]) / 2);
    const props = {};
    for (const p of def.props || []) props[p] = mid;
    ctx.state.lots[id] = { id, item, name: '분해 회수품', props, vein: null, mix: false };
  }
  return id;
}

export function dismantle(ctx, a, p) {
  const { e, list, i, where, r } = p;
  const frac = fracOf(ctx, a, r);
  list.splice(i, 1);
  const got = [];
  const here = settlementAt(ctx, a);
  for (const sl of r.slots) {
    if (!sl.item) continue;
    const n = rollQty((sl.qty * frac) / (r.output.qty || 1), ctx.rng);
    if (n <= 0) continue;
    const def = ctx.data.items[sl.item];
    const entry = { item: sl.item, lot: def.props?.length ? salvageLot(ctx, sl.item) : null, bonus: null, qty: n };
    const probe = [entry];
    if (here && where === 'storage') addEntry(storeOf(a, here.id), entry);
    else if (a.bag.length + slotsNeeded(a.bag, probe) <= ctx.cfg.bag.slots) addEntry(a.bag, entry);
    else addEntry(storeOf(a, here?.id || a.home), entry);
    got.push({ item: sl.item, qty: n });
  }
  a.stats.dismantle = (a.stats.dismantle || 0) + 1;
  addXp(ctx, a, r.skill, Math.max(1, Math.round(r.xp * ctx.cfg.dismantle.xp)));
  ctx.emit('dismantle', { actor: a.id, uid: e.uid, item: e.item, frac, got });
  questNote(ctx, a, 'dismantle', { item: e.item, skill: r.skill });
}
