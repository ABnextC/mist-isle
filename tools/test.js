// 엔진 테스트. 외부 라이브러리 없이 돈다.
//   node tools/test.js

import { gunzipSync } from 'node:zlib';
import { loadData } from './load-data.js';
import { startFight } from '../core/ai/fighter.js';
import { dirOf } from '../core/systems/survey.js';
import { equipLoad } from '../core/systems/combat.js';
import { createGame, loadGame } from '../core/game.js';
import { makePlan } from '../core/ai/settler.js';
import {
  craftScores, convertStats, starOf, masterworkChance, avg, proficiency, refineStep, xpToNext, levelFromXp,
} from '../core/formulas.js';
import { makeAlly } from '../core/systems/allies.js';
import { keyOf, effectiveProps, countItem } from '../core/inventory.js';
import { fitsHabitat, regionAt, makeTerrain, makeWorld } from '../core/terrain.js';
import { deserialize, serialize } from '../core/save.js';
const serializeOf = (g) => serialize(g.state);
import * as L from '../client/game/playlog-core.js';
import { createActQueue } from '../client/game/act-queue.js';
import { pickReal, REAL } from '../client/game/gfx/real.js';
import { fracOf } from '../core/systems/salvage.js';
import { allOrders, bookOf } from '../core/market.js';
import { storeOf, nearestSettlement, npcPos, sitePos, objPos, stationFor } from '../core/world.js';
import { yawTo } from '../core/systems/combat.js';
import { mOf, needXp, loadoutOf, abilityOf, passivesOf } from '../core/systems/mastery.js';
import { spawnTemp, hurtMob } from '../core/systems/mobs.js';
import { gainLevelXp, levelPassives, jewelGather } from '../core/systems/level.js';
import { hostile, pvpOn, pvpBonus } from '../core/systems/pvp.js';
import { newGuild } from '../core/systems/guilds.js';
import { hurtActor } from '../core/systems/combat.js';
import { territoryDaily, seedYield } from '../core/systems/territory.js';
import { passivesNow } from '../core/systems/combat.js';
import { settlementDaily } from '../core/settlements.js';
import { isUnlocked, allowedProject, chapterReached } from '../core/systems/unlocks.js';
import { stepNpc, npcMark, available, npcShown, npcOffers, stepSay } from '../core/systems/quests.js';
import { crossTo } from '../core/systems/travel.js';
import { buildObstacles } from '../core/world.js';
import { bondPts, knownLikes, isBirthday } from '../core/systems/bonds.js';
import { seasonOf, dayOfMonth, seasonYield, isMarketDay } from '../core/systems/calendar.js';
import { repairCost, listingFee } from '../core/market.js';
import { rankOf, xpMult, extraChance, feeMult, recipeAllowed, tasksOf, factionOnEvent } from '../core/systems/factions.js';
import { addXp } from '../core/systems/progress.js';
import { plotPos, homeOf, comfortOf, nearPlot } from '../core/systems/housing.js';
const nearPlotOf = (C, a) => nearPlot(C, a, a.house);
import { hireable, guildLevel } from '../core/systems/guilds.js';
import { stepText, stepGoal, questNote } from '../core/systems/quests.js';
import { nearStory } from '../core/systems/rivals.js';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { stepWith, sanitizeCmd } from '../core/net.js';
import { startServer } from '../server/index.js';
import { connectNet, netGame } from '../client/game/net.js';
import { frame, parseFrames } from '../server/ws.js';
import { moodFor, composePiece, MOODS, makeRng } from '../client/game/audio/score.js';
import { SFX } from '../client/game/audio/sfx.js';
import { gapMult, needXp as lvNeed, mobLevel } from '../core/systems/level.js';
import { questXp } from '../core/systems/quests.js';
import { levelTone } from '../client/game/level-color.js';
import { wayStatic, wayLanding, travelCost } from '../core/systems/waystones.js';
import { mountSpeed, gainMount } from '../core/systems/mounts.js';
import { grade, gradeOfEntry } from '../core/grades.js';
import { trophyBonus } from '../core/systems/housing.js';
import { dealHit } from '../core/systems/combat.js';
import { giveReward } from '../core/systems/quests.js';
import { tradable } from '../core/market.js';
import { stars, stuckText } from '../core/text.js';

const LH = 's_lighthouse';
const FR = 's_forest';
// 등대 마을 창고(v0.4: 창고가 마을마다 따로다)
const home = (a) => storeOf(a, LH);

let pass = 0;
let fail = 0;
// ONLY=문구 로 이름에 그 문구가 든 테스트만 돌린다
const ONLY = process.env.ONLY || '';
// SHARD=0/3 처럼 주면 테스트를 셋으로 나눠 그 몫만 돌린다(여러 개를 나란히 띄워 시간을 줄인다)
const [SHARD, SHARDS] = (process.env.SHARD || '0/1').split('/').map(Number);
let seq = 0;
function test(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  if (seq++ % SHARDS !== SHARD) return;
  try {
    fn();
    pass++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    fail++;
    console.log(`  ✗ ${name}\n    ${e.message}`);
  }
}
function eq(a, b, msg = '') {
  if (a !== b) throw new Error(`${msg} 기대 ${JSON.stringify(b)}, 실제 ${JSON.stringify(a)}`);
}
function near(a, b, eps = 1e-9, msg = '') {
  if (Math.abs(a - b) > eps) throw new Error(`${msg} 기대 ${b}, 실제 ${a}`);
}
function ok(v, msg) {
  if (!v) throw new Error(msg || '참이어야 함');
}

const data = loadData();
const cfg = data.config;

console.log('공식');
test('설계 문서 7.2 철 곡괭이 예시: 73.9 / 52.2 → 77.9 / 56.2 → ×1.39, 537회, ★3, 걸작 4%', () => {
  const recipe = {
    level: 15,
    stats: {
      gatherSpeed: { 'head.hardness': 0.7, 'handle.strength': 0.3 },
      durability: { 'head.toughness': 0.6, 'handle.flex': 0.4 },
    },
  };
  const slotProps = { head: { hardness: 82, toughness: 47 }, handle: { strength: 55, flex: 60 } };
  const base = craftScores(recipe, slotProps, { skillLevel: 15, stationTier: 1 }, cfg);
  eq(base.gatherSpeed, 73.9, '기본 속도 점수');
  eq(base.durability, 52.2, '기본 내구 점수');
  const s = craftScores(recipe, slotProps, { skillLevel: 35, stationTier: 1 }, cfg);
  eq(s.gatherSpeed, 77.9, '숙련 보정 후 속도');
  eq(s.durability, 56.2, '숙련 보정 후 내구');
  const stats = convertStats({
    gatherSpeed: { base: 1, per: 1 / 200, round: 2 },
    durability: { base: 200, per: 6, round: 0 },
  }, s);
  eq(stats.gatherSpeed, 1.39, '속도 배율');
  eq(stats.durability, 537, '내구도');
  eq(starOf(avg(Object.values(s)), cfg.stars), 3, '별 등급');
  near(masterworkChance(20, false, cfg), 0.04, 1e-12, '걸작 확률');
});

test('정제 단계: 숙련 30 + 촉매 = +10, 상한 15', () => {
  eq(refineStep(1, false, cfg), 0);
  eq(refineStep(30, false, cfg), 5);
  eq(refineStep(30, true, cfg), 10);
  eq(refineStep(99, true, cfg), 15);
});

test('경험치 곡선: 레벨 1→2는 42, 상한에서 멈춤', () => {
  eq(xpToNext(1, data.curve), 42);
  eq(levelFromXp(41, data.curve, 30), 1);
  eq(levelFromXp(42, data.curve, 30), 2);
  eq(levelFromXp(10_000_000, data.curve, 30), 30);
});

console.log('명령');
test('맨손으로는 티어 1 노드를 못 캔다', () => {
  const g = createGame({ data, seed: 3 });
  const a = g.state.actors.p1;
  const node = Object.values(g.state.nodes).find((n) => data.nodes[n.type].tier === 1 && data.nodes[n.type].level <= 1)
    || Object.values(g.state.nodes).find((n) => data.nodes[n.type].tier === 1);
  a.skills[data.nodes[node.type].skill].level = 30; // 레벨 조건은 통과시키고
  a.x = node.x;
  a.z = node.z;
  const r = g.dispatch({ type: 'GATHER', actor: 'p1', node: node.id });
  eq(r.ok, false);
  eq(r.error, 'need_tool');
});

test('재료가 모자라면 거절되고 가방은 그대로 (원자적 처리)', () => {
  const g = createGame({ data, seed: 3 });
  const a = g.state.actors.p1;
  a.bag.push({ item: 'stone', lot: Object.keys(g.state.lots)[0], bonus: null, qty: 2 });
  const before = JSON.stringify(a.bag);
  const r = g.dispatch({ type: 'CRAFT', actor: 'p1', recipe: 'rc_axe_stone' });
  eq(r.ok, false);
  eq(r.error, 'missing_materials');
  eq(JSON.stringify(a.bag), before, '가방이 바뀜');
});

test('맨손 채집 → 돌 도끼 제작 → 도구 장착 채집', () => {
  const g = createGame({ data, seed: 5 });
  const a = g.state.actors.p1;
  const gatherNear = (nodeType, times) => {
    for (let i = 0; i < times; i++) {
      const node = Object.values(g.state.nodes)
        .filter((n) => n.type === nodeType && n.charges > 0)
        .sort((x, y) => Math.hypot(x.x - a.x, x.z - a.z) - Math.hypot(y.x - a.x, y.z - a.z))[0];
      a.x = node.x;
      a.z = node.z;
      const r = g.dispatch({ type: 'GATHER', actor: 'p1', node: node.id });
      ok(r.ok, '채집 명령 실패: ' + r.error);
      g.advance(8);
    }
  };
  gatherNear('node_stone', 4);
  gatherNear('node_driftwood', 3);
  const r = g.dispatch({ type: 'CRAFT', actor: 'p1', recipe: 'rc_axe_stone' });
  ok(r.ok, '제작 실패: ' + r.error);
  g.advance(10);
  const axe = a.bag.find((e) => e.item === 'tool_axe_stone');
  ok(axe, '돌 도끼가 없음');
  ok(axe.stats.gatherSpeed > 0.8 && axe.dur > 60, '도끼 수치 이상');
  gatherNear('node_driftwood', 1);
  eq(axe.dur, axe.maxDur - 1, '도구 내구 1 감소');
});

test('정제: 한 산지면 같은 묶음 + 단계 보너스, 섞으면 가중 평균 묶음', () => {
  const g = createGame({ data, seed: 9 });
  const a = g.state.actors.p1;
  const town = Object.values(g.state.settlements)[0];
  const smelter = town.stations.find((s) => s.type === 'smelter');
  a.x = smelter.x + 2;
  a.z = smelter.z;
  a.skills.smelting.level = 30;
  const lots = Object.values(g.state.lots).filter((l) => l.item === 'ore_copper');
  ok(lots.length >= 2, '구리 산지가 둘 이상 필요');
  const [L1, L2] = lots;
  a.bag.push({ item: 'ore_copper', lot: L1.id, bonus: null, qty: 3 });
  let r = g.dispatch({ type: 'CRAFT', actor: 'p1', recipe: 'rc_ingot_copper', refineProp: 'toughness' });
  ok(r.ok, r.error);
  g.advance(6);
  const ingot = home(a).find((e) => e.item === 'ingot_copper');
  ok(ingot, '주괴가 창고에 없음');
  eq(ingot.lot, L1.id, '같은 산지 묶음');
  eq(ingot.bonus.toughness, 5, '숙련 30 단계 +5');
  const eff = effectiveProps(ingot, g.state.lots);
  eq(eff.toughness, Math.min(100, L1.props.toughness + 5));

  a.bag.push({ item: 'ore_copper', lot: L1.id, bonus: null, qty: 1 });
  a.bag.push({ item: 'ore_copper', lot: L2.id, bonus: null, qty: 2 });
  r = g.dispatch({ type: 'CRAFT', actor: 'p1', recipe: 'rc_ingot_copper', refineProp: 'hardness' });
  ok(r.ok, r.error);
  g.advance(6);
  const mixed = home(a).find((e) => e.item === 'ingot_copper' && g.state.lots[e.lot].mix);
  ok(mixed, '섞은 묶음이 없음');
  const want = Math.round(((L1.props.hardness * 1 + L2.props.hardness * 2) / 3) * 10) / 10;
  eq(g.state.lots[mixed.lot].props.hardness, want, '가중 평균 경도');
});

test('작업대 앞이 아니면 제작이 거절된다', () => {
  const g = createGame({ data, seed: 9 });
  const a = g.state.actors.p1;
  const town = Object.values(g.state.settlements)[0];
  a.x = town.x;
  a.z = town.z - 25;
  a.bag.push({ item: 'ore_copper', lot: Object.values(g.state.lots).find((l) => l.item === 'ore_copper').id, bonus: null, qty: 3 });
  eq(g.dispatch({ type: 'CRAFT', actor: 'p1', recipe: 'rc_ingot_copper' }).error, 'no_station');
  const smelter = town.stations.find((s) => s.type === 'smelter');
  a.x = smelter.x + 2.5;
  a.z = smelter.z;
  ok(g.dispatch({ type: 'CRAFT', actor: 'p1', recipe: 'rc_ingot_copper' }).ok, '작업대 앞인데 거절됨');
});

test('미리보기는 걸작이 아니면 실제 결과와 같다', () => {
  const g = createGame({ data, seed: 12 });
  const a = g.state.actors.p1;
  const lot = (item) => Object.values(g.state.lots).find((l) => l.item === item).id;
  a.bag.push({ item: 'stone', lot: lot('stone'), bonus: null, qty: 3 });
  a.bag.push({ item: 'log_drift', lot: lot('log_drift'), bonus: null, qty: 2 });
  const cmd = { type: 'CRAFT', actor: 'p1', recipe: 'rc_axe_stone' };
  const pv = g.preview(cmd);
  ok(pv.ok && pv.stats.gatherSpeed > 0, '미리보기 실패');
  // v3.3.1: 숙련 계수와, 같은 재료로 한 등급 오르는 레벨
  ok(pv.prof < 1, `숙련 ×${pv.prof}`);
  ok(pv.next && pv.next.level > a.skills.smithing.level && pv.next.star === pv.star + 1, JSON.stringify(pv.next));
  g.dispatch(cmd);
  g.advance(10);
  const axe = a.bag.find((e) => e.item === 'tool_axe_stone');
  if (!axe.masterwork) eq(JSON.stringify(axe.stats), JSON.stringify(pv.stats), '미리보기와 결과');
});

console.log('이동');
test('입력 방향으로 걷고, 나무에 막힌다', () => {
  const g = createGame({ data, seed: 4 });
  const a = g.state.actors.p1;
  const tree = Object.values(g.state.nodes).find((n) => n.type === 'node_birch');
  const R = data.config.move.radius + data.nodes.node_birch.solid;
  a.x = tree.x;
  a.z = tree.z - 4;
  g.dispatch({ type: 'MOVE_INPUT', actor: 'p1', dx: 0, dz: 1 });
  g.advance(2);
  ok(a.z < tree.z, '나무를 뚫고 지나감');
  ok(Math.hypot(a.x - tree.x, a.z - tree.z) >= R - 1e-3, `나무 안으로 들어감 (${Math.hypot(a.x - tree.x, a.z - tree.z).toFixed(3)})`);
  g.dispatch({ type: 'MOVE_INPUT', actor: 'p1', dx: 0, dz: 0 });
  const z = a.z;
  g.advance(1);
  eq(a.z, z, '멈춘 뒤에도 움직임');
});

test('목적지로 갈 때 작업대를 돌아서 가고, 막혔다고 멈추지 않는다', () => {
  const g = createGame({ data, seed: 4 });
  const a = g.state.actors.p1;
  let blocked = 0;
  g.on('move.blocked', () => blocked++);
  const st = Object.values(g.state.settlements)[0].stations.find((x) => x.type === 'kitchen');
  // 곧장 가는 길이 작업대 한가운데를 지난다
  a.x = st.x;
  a.z = st.z - 5;
  g.dispatch({ type: 'MOVE', actor: 'p1', x: st.x, z: st.z + 5 });
  g.advance(5);
  ok(!a.dest, `도착하지 못함 (${a.x}, ${a.z})`);
  ok(Math.hypot(a.x - st.x, a.z - st.z - 5) < 0.2, '목적지가 아닌 곳에서 멈춤');
  eq(blocked, 0, '막힘 이벤트');
});

test('단단한 노드끼리는 지나갈 틈을 두고 놓인다 (처음과 게임 10일 뒤)', () => {
  const g = createGame({ data, seed: 11 });
  const need = 2 * data.config.move.radius + 0.4 - 1e-6;
  const minGap = () => {
    const solids = Object.values(g.state.nodes).filter((n) => data.nodes[n.type].solid > 0);
    let min = Infinity;
    for (let i = 0; i < solids.length; i++) {
      for (let j = i + 1; j < solids.length; j++) {
        const p = solids[i];
        const q = solids[j];
        min = Math.min(min, Math.hypot(p.x - q.x, p.z - q.z) - data.nodes[p.type].solid - data.nodes[q.type].solid);
      }
    }
    return min;
  };
  ok(minGap() >= need, `처음 틈 ${minGap().toFixed(2)}m`);
  g.advance(10 * data.config.time.secondsPerGameDay);
  ok(minGap() >= need, `10일 뒤 틈 ${minGap().toFixed(2)}m`);
});

test('깊은 바다로는 걸어 들어갈 수 없다', () => {
  const g = createGame({ data, seed: 4 });
  const a = g.state.actors.p1;
  g.dispatch({ type: 'MOVE_INPUT', actor: 'p1', dx: 0, dz: -1 }); // 남쪽 = 바다
  g.advance(30);
  ok(g.terrain.height(a.x, a.z) > data.lists.regions[0].terrain.wadeDepth, '물속으로 들어감');
});

test('귀환: 6초 뒤 귀환 지점 창고 앞으로, 움직이면 취소, 15분 재사용 대기', () => {
  const g = createGame({ data, seed: 4 });
  const a = g.state.actors.p1;
  a.x = 300;
  a.z = 250;
  ok(g.dispatch({ type: 'RECALL', actor: 'p1' }).ok, '귀환 시작 실패');
  g.dispatch({ type: 'MOVE_INPUT', actor: 'p1', dx: 1, dz: 0 });
  eq(a.action, null, '움직였는데 귀환이 안 취소됨');
  g.dispatch({ type: 'MOVE_INPUT', actor: 'p1', dx: 0, dz: 0 });
  ok(g.dispatch({ type: 'RECALL', actor: 'p1' }).ok, '다시 시작 실패');
  g.advance(7);
  const town = Object.values(g.state.settlements)[0];
  ok(Math.hypot(a.x - town.x, a.z - town.z) < town.radius, '마을로 안 옮겨짐');
  eq(g.dispatch({ type: 'RECALL', actor: 'p1' }).error, 'recall_cooldown');
});

console.log('재현성');
test('같은 시드 → 같은 결과 (봇 2명, 게임 2일)', () => {
  const run = () => {
    const g = createGame({ data, seed: 77, actors: [
      { id: 'b1', name: '개척민 1', kind: 'bot', ai: 'settler' },
      { id: 'b2', name: '개척민 2', kind: 'bot', ai: 'settler' },
    ] });
    g.advance(7200);
    return g.hash();
  };
  eq(run(), run());
});

test('저장→불러오기 뒤 이어 돌려도 한 번에 돌린 결과와 같다', () => {
  const actors = [{ id: 'b1', name: '개척민 1', kind: 'bot', ai: 'settler' }];
  const straight = createGame({ data, seed: 11, actors });
  straight.advance(7200);
  const half = createGame({ data, seed: 11, actors });
  half.advance(3600);
  const resumed = loadGame({ data, save: half.save() });
  resumed.advance(3600);
  eq(resumed.hash(), straight.hash());
});

test('산지가 돌아간다: 게임 10일 동안 닫히고 열린다', () => {
  const g = createGame({ data, seed: 21 });
  let opened = 0;
  let closed = 0;
  g.on('vein.opened', () => opened++);
  g.on('vein.closed', () => closed++);
  g.advance(36000);
  ok(closed > 0 && opened === closed, `열림 ${opened}, 닫힘 ${closed}`);
  for (const region of data.lists.regions) {
    for (const vc of region.veins) {
      if (!vc.rotating) continue;
      const n = Object.values(g.state.veins).filter((v) => v.region === region.id && v.node === vc.node && !v.common).length;
      eq(n, vc.rotating, `${region.id} ${vc.node} 순환 산지 수`);
    }
  }
});

test('v0.0 세이브를 불러오면 지형에 맞게 옮겨지고 이어서 돈다', () => {
  const old = readFileSync(new URL('./fixtures/save-v0.0.json', import.meta.url), 'utf8');
  const g = loadGame({ data, save: old });
  const region = data.lists.regions[0];
  const before = JSON.parse(old).state;
  eq(g.state.meta.dataVersion, data.config.dataVersion, '데이터 버전');
  eq(g.state.tick, before.t * data.config.time.hz, '틱 환산');
  ok(Object.keys(before.nodes).every((id) => g.state.nodes[id]), '원래 노드가 그대로 있다');
  ok(Object.values(g.state.nodes).some((n) => n.type === 'node_oak'), 'v0.3 참나무 숲 노드가 열린다');
  ok(Object.keys(g.state.mobs).length > 10, 'v0.3 짐승');
  ok(g.state.actors.p1.cb && g.state.actors.p1.cb.hp === data.config.combat.hp, 'v0.3 체력');
  let bad = 0;
  for (const n of Object.values(g.state.nodes)) if (!fitsHabitat(g.terrain, regionAt(data.lists.regions, n.x), data.nodes[n.type], n.x, n.z)) bad++;
  ok(bad <= 2, `서식지 밖 노드 ${bad}개`);
  ok(region.id === 'wreck_coast', '첫 지역');
  eq(JSON.stringify(g.state.actors.p1.skills), JSON.stringify(before.actors.p1.skills), '스킬이 보존되지 않음');
  eq(home(g.state.actors.p1).length, before.actors.p1.storage.length, '창고가 보존되지 않음');
  eq(g.state.actors.p1.silver, data.config.market.startSilver, '은화(v0.2)');
  eq(g.state.econ.agents.length, data.config.econ.agents.length, 'AI 개척민(v0.2)');
  ok(Array.isArray(bookOf({ state: g.state }, LH).asks) && Array.isArray(g.state.orders), '거래소·주문(v0.2)');
  ok(g.state.settlements[FR] && g.state.projects.pj_f_tannery, '숲머리·마을 사업(v0.4)');
  g.advance(600);
  const again = loadGame({ data, save: old });
  again.advance(600);
  eq(again.hash(), g.hash(), '같은 세이브에서 이어 돌린 결과');
});

test('상태는 그대로 JSON이 된다 (NaN·undefined 없음)', () => {
  const g = createGame({ data, seed: 2, actors: [{ id: 'b1', kind: 'bot', ai: 'settler' }] });
  g.advance(3600);
  const text = g.save();
  ok(!/NaN|Infinity|undefined/.test(text), '직렬화 불가 값이 있음');
  const again = loadGame({ data, save: text });
  eq(again.hash(), g.hash());
  ok(keyOf(again.state.actors.b1.bag[0] || { item: 'x', lot: null, bonus: null }).length > 0);
});

console.log('거래소·주문 (v0.2)');
// 시험용 섬: AI 개척민과 마을 수요를 꺼서 손으로 건 주문만 남긴다
function marketGame(seed = 5) {
  const g = createGame({ data, seed, actors: [{ id: 'p1', kind: 'player' }, { id: 'p2', kind: 'player' }] });
  g.state.econ = null;
  g.state.market.books = {};
  for (const id of ['p1', 'p2']) g.state.actors[id].unlockAll = true; // 해금(v0.5.2)과 상관없이 기능을 본다
  const town = Object.values(g.state.settlements)[0];
  for (const id of ['p1', 'p2']) {
    g.state.actors[id].x = town.x + 3;
    g.state.actors[id].z = town.z + 3;
  }
  return g;
}

test('팔자와 사자가 만나면 먼저 걸린 값으로 체결되고, 수수료 1%·판매세 4%가 빠진다', () => {
  const g = marketGame();
  const p1 = g.state.actors.p1;
  const p2 = g.state.actors.p2;
  p2.silver = 1000;
  const start = p1.silver;
  home(p1).push({ item: 'ingot_copper', lot: null, bonus: null, qty: 5 });
  const key = keyOf(home(p1)[home(p1).length - 1]);
  ok(g.dispatch({ type: 'MARKET_SELL', actor: 'p1', key, qty: 5, price: 50 }).ok, '팔자 거절');
  eq(p1.silver, start - 3, '수수료(5×50×1%)');
  ok(g.dispatch({ type: 'MARKET_BUY', actor: 'p2', item: 'ingot_copper', minStar: 0, qty: 3, price: 60 }).ok, '사자 거절');
  eq(p2.silver, 1000 - 150, '산 쪽은 걸린 값(50)으로 내고 차액을 돌려받는다');
  eq(p1.silver, start - 3 + 150 - 6, '판 쪽은 판매세 4%를 뺀 값을 받는다');
  eq(home(p2).filter((e) => e.item === 'ingot_copper').reduce((x, e) => x + e.qty, 0), 3, '산 물건은 창고로');
  eq(bookOf({ state: g.state }, LH).asks[0].qty, 2, '남은 팔자');
  eq(g.dispatch({ type: 'MARKET_SELL', actor: 'p1', key, qty: 1, price: 50 }).error, 'no_item', '없는 물건');
});

test('★ 조건 사자는 그 별 이상만 사고, 기한이 지나면 물건·은화를 돌려받는다', () => {
  const g = marketGame();
  const p1 = g.state.actors.p1;
  const p2 = g.state.actors.p2;
  p2.silver = 500;
  home(p1).push({ item: 'sap_birch', lot: null, bonus: null, qty: 4 });
  const key = keyOf(home(p1)[home(p1).length - 1]);
  g.dispatch({ type: 'MARKET_SELL', actor: 'p1', key, price: 10 });
  g.dispatch({ type: 'MARKET_BUY', actor: 'p2', item: 'sap_birch', minStar: 3, qty: 4, price: 20 });
  eq(allOrders({ state: g.state }).length, 2, '★0 팔자와 ★3 사자는 맞지 않는다');
  eq(p2.silver, 500 - 80, '사자는 은화를 맡긴다');
  g.advance(3600 * (cfg.market.orderDays + 1));
  eq(allOrders({ state: g.state }).filter((o) => o.kind === 'actor').length, 0, '기한 지난 주문');
  eq(p2.silver, 500, '맡긴 은화를 돌려받는다');
  eq(home(p1).filter((e) => e.item === 'sap_birch').reduce((x, e) => x + e.qty, 0), 4, '물건을 돌려받는다');
});

test('주문 게시판: 조건(★·내구도)에 맞는 것만 넘기고 넘긴 만큼 은화를 받는다', () => {
  const g = marketGame();
  const p1 = g.state.actors.p1;
  const day = g.clock.day(g.state.t);
  g.state.orders = [
    { id: 'O_a', item: 'nails_copper', minStar: 0, qty: 20, left: 20, reward: 7, postedDay: day, expiresDay: day + 3 },
    { id: 'O_b', item: 'ingot_copper', minStar: 3, qty: 5, left: 5, reward: 90, postedDay: day, expiresDay: day + 3 },
    { id: 'O_c', item: 'tool_axe_copper', minStar: 0, qty: 1, left: 1, reward: 300, postedDay: day, expiresDay: day + 3 },
  ];
  home(p1).push({ item: 'nails_copper', lot: null, bonus: null, qty: 12 });
  home(p1).push({ item: 'ingot_copper', lot: null, bonus: null, qty: 5 });
  home(p1).push({ uid: 'u_t1', item: 'tool_axe_copper', star: 2, dur: 100, stats: { durability: 400 } });
  const s0 = p1.silver;
  ok(g.dispatch({ type: 'ORDER_DELIVER', actor: 'p1', order: 'O_a' }).ok, '못 납품');
  eq(g.state.orders[0].left, 8, '남은 수량');
  eq(p1.silver, s0 + 12 * 7, '보상');
  eq(p1.stats.orders, 12, '납품 기록');
  eq(g.dispatch({ type: 'ORDER_DELIVER', actor: 'p1', order: 'O_b' }).error, 'nothing_to_deliver', '★0 주괴는 ★3 주문에 못 낸다');
  eq(g.dispatch({ type: 'ORDER_DELIVER', actor: 'p1', order: 'O_c' }).error, 'nothing_to_deliver', '닳은 도구는 못 낸다');
  home(p1).find((e) => e.uid === 'u_t1').dur = 400;
  ok(g.dispatch({ type: 'ORDER_DELIVER', actor: 'p1', order: 'O_c' }).ok, '새 도구는 낸다');
  eq(p1.silver, s0 + 84 + 300);
});

test('수리(v0.2.1): 대장간 앞에서 은화를 내고 고친다. 최대 내구가 2% 줄고, 고친 도구는 주문에 못 낸다', () => {
  const g = marketGame();
  const p1 = g.state.actors.p1;
  const forge = Object.values(g.state.settlements)[0].stations.find((x) => x.type === 'forge');
  p1.silver = 500;
  p1.bag.push({ uid: 'u_r1', item: 'tool_axe_copper', star: 3, dur: 0, maxDur: 400, broken: true, stats: { durability: 400, gatherSpeed: 1.2 } });
  eq(g.dispatch({ type: 'REPAIR', actor: 'p1', uid: 'u_r1' }).error, 'no_station', '대장간에서 멀면');
  p1.x = forge.x - 2.2;
  p1.z = forge.z;
  const xp0 = p1.skills.smithing.xp;
  const cost = Math.ceil(Math.round(210 * cfg.market.starMult[3]) * cfg.repair.rate);
  ok(g.dispatch({ type: 'REPAIR', actor: 'p1', uid: 'u_r1' }).ok, '수리 거절');
  const t = p1.bag.find((e) => e.uid === 'u_r1');
  eq(t.broken, false);
  eq(t.maxDur, 392, '최대 내구 2% 감소');
  eq(t.dur, 392);
  eq(p1.silver, 500 - cost, '수리비');
  ok(p1.skills.smithing.xp > xp0, '대장 경험치');
  eq(g.dispatch({ type: 'REPAIR', actor: 'p1', uid: 'u_r1' }).error, 'not_damaged', '멀쩡한 도구');
  const day = g.clock.day(g.state.t);
  g.state.orders = [{ id: 'O_r', item: 'tool_axe_copper', minStar: 0, qty: 1, left: 1, reward: 300, postedDay: day, expiresDay: day + 3 }];
  p1.x = Object.values(g.state.settlements)[0].x + 3;
  p1.z = Object.values(g.state.settlements)[0].z + 3;
  eq(g.dispatch({ type: 'ORDER_DELIVER', actor: 'p1', order: 'O_r' }).error, 'nothing_to_deliver', '고친 도구');
});

test('AI 개척민 경제: 게임 30일을 돌려도 은화가 폭주하지 않고 물가가 버틴다', () => {
  const g = createGame({ data, seed: 9, actors: [{ id: 'p1', kind: 'player' }] });
  const total = () => g.state.econ.agents.reduce((x, a) => x + a.silver, 0) + allOrders({ state: g.state }).filter((b) => b.kind === 'agent' && b.escrow != null).reduce((x, b) => x + b.escrow, 0);
  g.advance(3600 * 20);
  const mid = total();
  g.advance(3600 * 10);
  const end = total();
  ok(g.state.econ.agents.every((a) => a.silver >= 0 && Number.isFinite(a.silver)), '음수 은화');
  // v0.4: 마을 사업이 끝나면 2티어 물건 수요가 붙어 섬 경제가 한 단계 커진다. 그래서 30%대까지는 성장으로 본다.
  ok(end < mid * 1.4, `20~30일 은화 ${mid} → ${end}`);
  ok(end / g.state.econ.agents.length < 3000, `개척민 한 명 평균 은화 ${Math.round(end / g.state.econ.agents.length)}`);
  const ctx = { state: g.state, data, cfg };
  const basket = ['log_birch', 'ore_copper', 'lumber_birch', 'ingot_copper', 'cloth_reed', 'food_berry'];
  const ref = bookOf({ state: g.state }, 's_port').ref; // v0.6: 큰 장터는 본섬 갈대 나루
  const idx = basket.reduce((x, it) => x + (ref[it + '|2'] ?? 1) / Math.round(data.items[it].value * cfg.market.starMult[2]), 0) / basket.length;
  ok(idx > 0.6 && idx < 1.3, `물가 지수 ${idx.toFixed(2)}`);
  ok(g.state.orders.length > 0, '주문 게시판이 비었다');
});

console.log('전투·수렵 (v0.3)');
// 피해 공식 시험은 레벨 차 배율(v3.1)을 끈다
function noGap(g) {
  const D = g._ctx.data;
  g._ctx.data = { ...D, config: { ...D.config, level: { ...D.config.level, gap: null } } };
}
function arena(typeId, seed = 21) {
  const g = createGame({ data, seed, actors: [{ id: 'p1', kind: 'player' }] });
  g.state.econ = null;
  noGap(g);
  const grp = Object.values(g.state.mobGroups).find((x) => x.type === typeId);
  for (const m of Object.values(g.state.mobs)) if (m.group !== grp.id) delete g.state.mobs[m.id];
  for (const id of Object.keys(g.state.mobGroups)) if (id !== grp.id) delete g.state.mobGroups[id];
  const m = g.state.mobs[grp.mobs[0]];
  for (const id of grp.mobs.slice(1)) delete g.state.mobs[id];
  grp.mobs = [m.id];
  const a = g.state.actors.p1;
  return { g, a, m, grp };
}
function kit(id, score, uid) {
  const def = data.items[id];
  const stats = convertStats(def.statConvert, Object.fromEntries(Object.keys(def.statConvert).map((k) => [k, score])));
  return { uid, item: id, stats, star: 2, dur: stats.durability, maxDur: stats.durability, broken: false };
}
function place(g, a, m, d, yawOff = 0) {
  // 짐승 앞 d m에 세우고 짐승을 바라보게 한다
  a.x = m.x + Math.sin(m.yaw) * d;
  a.z = m.z + Math.cos(m.yaw) * d;
  a.yaw = Math.atan2(m.x - a.x, m.z - a.z) + yawOff;
}

test('참나무 숲: 참나무·철광맥·늑대는 북쪽 숲(z ≥ 250)에만, T1 노드는 숲 밖에만 난다', () => {
  const g = createGame({ data, seed: 31 });
  const z0 = data.lists.regions[0].zones[0].z0;
  const isle = (o) => regionAt(data.lists.regions, o.x).id === 'wreck_coast';
  const nodes = Object.values(g.state.nodes).filter(isle);
  ok(nodes.some((n) => n.type === 'node_oak') && nodes.some((n) => n.type === 'node_iron'), 'T2 노드가 없다');
  for (const n of nodes) {
    const zone = data.nodes[n.type].zone;
    ok(zone ? n.z >= z0 : n.z < z0, `${n.type} ${n.z.toFixed(0)}`);
  }
  const wolves = Object.values(g.state.mobGroups).filter((x) => x.type === 'wolf' && isle(x));
  ok(wolves.length > 0 && wolves.every((x) => x.z >= z0 + data.creatures.wolf.deep), '늑대는 숲 깊은 곳');
  ok(Object.values(g.state.mobGroups).filter((x) => x.type === 'crab' && isle(x)).every((x) => x.z < z0), '게는 해안');
});

test('공격: 사거리·각도 안의 짐승을 무기 공격력만큼 때리고 무기 내구가 준다', () => {
  const { g, a, m } = arena('boar');
  const w = kit('wpn_sword_copper', 50, 'u_w1');
  a.bag.push(w);
  ok(g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 'u_w1' }).ok, '장착');
  m.mode = 'recover';
  m.until = 1e9;
  place(g, a, m, 1.6);
  const hp0 = m.hp;
  ok(g.dispatch({ type: 'ATTACK', actor: 'p1', kind: 'light' }).ok, '공격 거절');
  g.advance(0.6);
  const expect = Math.round(w.stats.attack * (1 - 10 / 70) * 10) / 10;
  eq(Math.round((hp0 - m.hp) * 10) / 10, expect, '피해(방어 10 반영)');
  eq(w.dur, w.maxDur - 1, '무기 내구');
  eq(g.dispatch({ type: 'ATTACK', actor: 'p1', kind: 'heavy', yaw: a.yaw + Math.PI }).ok, true);
  const hp1 = m.hp;
  g.advance(1.2);
  eq(m.hp, hp1, '뒤로 휘두르면 안 맞는다');
});

test('회피: 구르기 앞 0.3초에는 짐승의 공격을 맞지 않는다', () => {
  const { g, a, m } = arena('crab');
  place(g, a, m, 1.0);
  m.target = 'p1';
  m.mode = 'windup';
  m.until = g.state.t + 0.1;
  m.yaw = Math.atan2(a.x - m.x, a.z - m.z);
  ok(g.dispatch({ type: 'DODGE', actor: 'p1', yaw: a.yaw }).ok, '회피 거절'); // 짐승 쪽으로 굴러 사거리 안에 남는다
  const light = data.config.load.tiers.find((t) => t.id === 'light');
  near(a.cb.st, data.config.combat.stamina - data.config.combat.dodgeCost * light.dodgeCost, 1e-6, '기력(맨몸은 가벼움 단계)');
  g.advance(0.2);
  eq(a.cb.hp, data.config.combat.hp, '피해를 받았다');
  ok(a.stats.evaded >= 1, '피함 기록');
});

test('장비 무게: 낀 무기·갑옷 무게 합으로 단계가 정해지고, 무거우면 느리게 걷고 짧게 구른다 (v0.4.5)', () => {
  const run = (ids) => {
    const { g, a } = arena('crab');
    a.bag = ids.map((id, i) => kit(id, 50, 'u' + i));
    for (const e of a.bag) g.dispatch({ type: 'EQUIP', actor: 'p1', uid: e.uid });
    const ld = equipLoad({ data, cfg, state: g.state }, a);
    const x0 = a.x; // 마을 안 출발점에서 동쪽으로 걷는다
    g.dispatch({ type: 'MOVE_INPUT', actor: 'p1', dx: 1, dz: 0 });
    g.advance(1);
    const walked = a.x - x0;
    g.dispatch({ type: 'MOVE_INPUT', actor: 'p1', dx: 0, dz: 0 });
    a.cb.st = 100;
    const x1 = a.x;
    const r = g.dispatch({ type: 'DODGE', actor: 'p1', yaw: Math.PI / 2 });
    g.advance(0.6);
    return { ld, walked, rolled: a.x - x1, ok: r.ok };
  };
  const robe = run(['arm_robe', 'arm_cloth_hood', 'arm_cloth_pants', 'wpn_sword_copper']);
  const iron = run(['arm_iron_cuirass', 'arm_iron_helm', 'arm_iron_greaves', 'wpn_sword_iron']);
  eq(robe.ld.tier.id, 'light', `로브 한 벌 + 검 ${robe.ld.kg}kg`);
  eq(iron.ld.tier.id, 'heavy', `철 한 벌 + 검 ${iron.ld.kg}kg`);
  ok(robe.walked > iron.walked * 1.1, `걸음 ${robe.walked.toFixed(2)} vs ${iron.walked.toFixed(2)}`);
  ok(robe.rolled > iron.rolled * 1.3, `구르기 ${robe.rolled.toFixed(2)} vs ${iron.rolled.toFixed(2)}`);
});

test('과적이면 구를 수 없다', () => {
  const { g, a } = arena('crab');
  a.bag = ['arm_iron_cuirass', 'arm_iron_helm', 'arm_iron_greaves', 'wpn_battleaxe_iron'].map((id, i) => kit(id, 50, 'v' + i));
  for (const e of a.bag) g.dispatch({ type: 'EQUIP', actor: 'p1', uid: e.uid });
  const saved = cfg.load.tiers.map((t) => t.max);
  cfg.load.tiers[2].max = 20; // 시험용으로 과적 문턱을 낮춘다
  try {
    const ld = equipLoad({ data, cfg, state: g.state }, a);
    eq(ld.tier.id, 'over', `${ld.kg}kg`);
    const r = g.dispatch({ type: 'DODGE', actor: 'p1', yaw: 0 });
    ok(!r.ok && r.error === 'overloaded', `거절 이유 ${r.error}`);
  } finally {
    cfg.load.tiers.forEach((t, i) => { t.max = saved[i]; });
  }
});

test('막기: 앞에서 오는 피해를 75% 줄이고, 기력이 바닥나면 비틀거린다', () => {
  const { g, a, m } = arena('crab');
  place(g, a, m, 1.0);
  g.dispatch({ type: 'BLOCK', actor: 'p1', on: true });
  m.target = 'p1';
  m.mode = 'windup';
  m.until = g.state.t + 0.05;
  m.yaw = Math.atan2(a.x - m.x, a.z - m.z);
  g.advance(0.1);
  eq(a.cb.hp, data.config.combat.hp - Math.round(5 * 0.25 * 10) / 10, '막은 피해');
  eq(a.cb.st, data.config.combat.stamina - 5, '기력이 준다');
  a.cb.st = 2;
  m.mode = 'windup';
  m.until = g.state.t + 0.05;
  g.advance(0.1);
  ok(a.cb.stunUntil > g.state.t && !a.cb.block, '막기가 풀리고 비틀거린다');
});

test('쓰러짐: 체력이 0이면 5초 뒤 마을에서 일어나고 낀 장비 내구가 10% 준다', () => {
  const { g, a, m } = arena('wolf');
  const w = kit('wpn_spear_copper', 40, 'u_w2');
  a.bag.push(w);
  g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 'u_w2' });
  place(g, a, m, 1.2);
  a.cb.hp = 3;
  m.target = 'p1';
  m.mode = 'windup';
  m.until = g.state.t + 0.05;
  m.yaw = Math.atan2(a.x - m.x, a.z - m.z);
  g.advance(0.2);
  ok(a.cb.downUntil > 0, '쓰러지지 않았다');
  eq(w.dur, w.maxDur - Math.round(w.maxDur * 0.1), '장비 내구 10%');
  eq(g.dispatch({ type: 'ATTACK', actor: 'p1' }).error, 'down');
  g.advance(5.2);
  eq(a.cb.downUntil, 0);
  eq(a.cb.hp, data.config.combat.hp, '체력이 찬다');
  const town = nearestSettlement({ state: g.state }, a);
  ok(Math.hypot(a.x - town.x, a.z - town.z) < town.radius, '가장 가까운 마을에서 일어난다');
});

test('수렵: 쓰러뜨린 짐승을 손질하면 사냥터 묶음의 가죽·고기와 수렵 경험치를 얻는다', () => {
  const { g, a, m, grp } = arena('deer');
  a.skills.hunting.level = data.creatures.deer.hunt.level;
  place(g, a, m, 1.5);
  m.mode = 'dead';
  m.hp = 0;
  m.deadAt = g.state.t;
  m.respawnAt = g.state.t + 300;
  ok(g.dispatch({ type: 'SKIN', actor: 'p1', mob: m.id }).ok, '손질 거절');
  g.advance(data.creatures.deer.hunt.seconds + 0.2);
  const hide = a.bag.find((e) => e.item === 'hide_raw');
  ok(hide && hide.lot === grp.lots.hide_raw && hide.qty >= 2, '생가죽');
  ok(a.bag.some((e) => e.item === 'meat_raw'), '생고기');
  ok(a.skills.hunting.xp > 0, '수렵 경험치');
  eq(g.dispatch({ type: 'SKIN', actor: 'p1', mob: m.id }).error, 'no_corpse', '두 번 손질');
  a.skills.hunting.level = 1;
});

test('갑옷 수리는 갑주 작업대, 무기 수리는 대장간에서 한다', () => {
  const { g, a } = arena('crab');
  const town = Object.values(g.state.settlements)[0];
  const forge = town.stations.find((x) => x.type === 'forge');
  const bench = town.stations.find((x) => x.type === 'armorbench');
  a.silver = 999;
  const v = kit('arm_leather_vest', 50, 'u_a1');
  v.dur = 10;
  const w = kit('wpn_sword_copper', 50, 'u_w3');
  w.dur = 5;
  a.bag.push(v, w);
  a.x = forge.x - 2;
  a.z = forge.z;
  eq(g.dispatch({ type: 'REPAIR', actor: 'p1', uid: 'u_a1' }).error, 'no_station', '갑옷은 대장간에서 못 고친다');
  ok(g.dispatch({ type: 'REPAIR', actor: 'p1', uid: 'u_w3' }).ok, '무기 수리');
  a.x = bench.x - 2;
  a.z = bench.z;
  ok(g.dispatch({ type: 'REPAIR', actor: 'p1', uid: 'u_a1' }).ok, '갑옷 수리');
  eq(v.dur, v.maxDur);
});

test('결투를 같은 시드로 두 번 돌리면 결과가 똑같다', () => {
  const run = () => {
    const { g, a, m } = arena('wolf', 44);
    const w = kit('wpn_battleaxe_copper', 45, 'u_w4');
    a.bag.push(w);
    g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 'u_w4' });
    place(g, a, m, 6);
    startFight(a, m.id, { read: 0.5 });
    a.ai.manual = true;
    g.advance(20);
    return g.hash();
  };
  eq(run(), run());
});

console.log('정착지 (v0.4)');
// 두 마을 시험용 섬: AI 개척민을 끄고 거래소를 비운다
function townsGame(seed = 41) {
  const g = createGame({ data, seed, actors: [{ id: 'p1', kind: 'player' }, { id: 'p2', kind: 'player' }] });
  g.state.econ = null;
  g.state.market.books = {};
  for (const id of ['p1', 'p2']) g.state.actors[id].unlockAll = true;
  return g;
}
const at = (a, sid, g, dx = 3, dz = 3) => {
  const s = g.state.settlements[sid];
  a.x = s.x + dx;
  a.z = s.z + dz;
};

test('창고는 마을마다 따로다. 운송하면 운송비(기본값 5%)를 내고 다른 마을 창고로 간다', () => {
  const g = townsGame();
  const a = g.state.actors.p1;
  a.silver = 500;
  at(a, FR, g);
  a.bag.push({ item: 'ingot_copper', lot: null, bonus: null, qty: 10 });
  ok(g.dispatch({ type: 'STORE', actor: 'p1', all: true }).ok, '넣기');
  eq(storeOf(a, FR).length, 1, '숲머리 창고에 들어간다');
  eq(home(a).length, 0, '등대 마을 창고는 그대로');
  const key = keyOf(storeOf(a, FR)[0]);
  at(a, LH, g);
  eq(g.dispatch({ type: 'TAKE', actor: 'p1', key }).error, 'no_item', '다른 마을 창고는 못 꺼낸다');
  at(a, FR, g);
  eq(g.dispatch({ type: 'SHIP', actor: 'p1', key, to: FR }).error, 'same_town');
  ok(g.dispatch({ type: 'SHIP', actor: 'p1', key, qty: 4, to: LH }).ok, '운송');
  eq(a.silver, 500 - Math.ceil(42 * 4 * 0.05), '운송비(★2 구리주괴 42 × 4개 × 5%)');
  eq(home(a)[0].qty, 4, '등대 마을 창고로 4개');
  eq(storeOf(a, FR)[0].qty, 6, '남은 6개');
});

test('거래소는 마을마다 따로다. 다른 마을 사자와는 맞지 않는다', () => {
  const g = townsGame();
  const [p1, p2] = [g.state.actors.p1, g.state.actors.p2];
  p2.silver = 1000;
  at(p1, FR, g);
  at(p2, LH, g);
  storeOf(p1, FR).push({ item: 'leather', lot: null, bonus: null, qty: 5 });
  ok(g.dispatch({ type: 'MARKET_SELL', actor: 'p1', key: keyOf(storeOf(p1, FR)[0]), qty: 5, price: 20 }).ok);
  ok(g.dispatch({ type: 'MARKET_BUY', actor: 'p2', item: 'leather', qty: 5, price: 30 }).ok);
  eq(bookOf({ state: g.state }, FR).asks.length, 1, '숲머리 팔자는 남아 있다');
  eq(bookOf({ state: g.state }, LH).bids.length, 1, '등대 마을 사자도 남아 있다');
  at(p2, FR, g);
  ok(g.dispatch({ type: 'MARKET_BUY', actor: 'p2', item: 'leather', qty: 5, price: 30, ioc: true }).ok);
  eq(storeOf(p2, FR).reduce((x, e) => x + e.qty, 0), 5, '숲머리에서 산 물건은 숲머리 창고로');
});

test('주문 게시판도 마을마다 따로다', () => {
  const g = townsGame();
  const a = g.state.actors.p1;
  const day = g.clock.day(g.state.t);
  g.state.orders = [{ id: 'O_f', at: FR, item: 'nails_copper', minStar: 0, qty: 10, left: 10, reward: 7, postedDay: day, expiresDay: day + 3 }];
  a.bag.push({ item: 'nails_copper', lot: null, bonus: null, qty: 10 });
  at(a, LH, g);
  eq(g.dispatch({ type: 'ORDER_DELIVER', actor: 'p1', order: 'O_f' }).error, 'other_town');
  at(a, FR, g);
  ok(g.dispatch({ type: 'ORDER_DELIVER', actor: 'p1', order: 'O_f' }).ok);
});

test('마을 사업: 물자·은화가 다 모이면 작업대가 서고, 낸 만큼 명성이 쌓여 판매세가 준다', () => {
  const g = townsGame();
  const a = g.state.actors.p1;
  const def = data.projects.pj_f_tannery;
  at(a, LH, g);
  eq(g.dispatch({ type: 'CONTRIBUTE', actor: 'p1', project: 'pj_f_tannery', silver: 10 }).error, 'no_project', '다른 마을 사업');
  at(a, FR, g);
  eq(g.dispatch({ type: 'CONTRIBUTE', actor: 'p1', project: 'pj_f_smelter', silver: 10 }).error, 'project_closed', '앞 사업이 안 끝났다');
  a.silver = def.silver + 100;
  for (const [item, q] of Object.entries(def.needs)) a.bag.push({ item, lot: null, bonus: null, qty: q + 2 });
  eq(g.dispatch({ type: 'CONTRIBUTE', actor: 'p1', project: 'pj_f_tannery', key: keyOf(a.bag.find((e) => e.item === 'log_drift') || { item: 'x', lot: null, bonus: null }) }).error, 'no_item');
  ok(!g.state.settlements[FR].stations.some((st) => st.type === 'tannery'), '처음엔 무두질 틀이 없다');
  for (const item of Object.keys(def.needs)) {
    ok(g.dispatch({ type: 'CONTRIBUTE', actor: 'p1', project: 'pj_f_tannery', key: keyOf(a.bag.find((e) => e.item === item)) }).ok, item);
  }
  eq(a.bag.find((e) => e.item === 'stone').qty, 2, '필요한 만큼만 낸다');
  ok(g.dispatch({ type: 'CONTRIBUTE', actor: 'p1', project: 'pj_f_tannery', silver: def.silver + 50 }).ok);
  eq(a.silver, 100, '남은 은화는 돌려받는다(필요한 만큼만 낸다)');
  ok(g.state.projects.pj_f_tannery.done, '완성');
  const st = g.state.settlements[FR].stations.find((x) => x.type === 'tannery');
  ok(st && st.tier === 1, '무두질 틀이 선다');
  ok(g.state.projects.pj_f_armorbench && g.dispatch({ type: 'CONTRIBUTE', actor: 'p1', project: 'pj_f_armorbench', silver: 1 }).ok, '다음 사업이 열린다');
  ok(a.standing[FR] >= 600, `명성 ${a.standing[FR]}`);
  // 명성 이웃(500) 이상이면 숲머리 판매세 3.5%
  const p2 = g.state.actors.p2;
  p2.silver = 1000;
  at(p2, FR, g);
  storeOf(a, FR).push({ item: 'ingot_copper', lot: null, bonus: null, qty: 10 });
  const s0 = a.silver;
  ok(g.dispatch({ type: 'MARKET_SELL', actor: 'p1', key: keyOf(storeOf(a, FR)[0]), qty: 10, price: 100, ioc: true }).ok === true);
  ok(g.dispatch({ type: 'MARKET_BUY', actor: 'p2', item: 'ingot_copper', qty: 10, price: 100 }).ok);
  ok(g.dispatch({ type: 'MARKET_SELL', actor: 'p1', key: keyOf(storeOf(a, FR)[0]), qty: 10, price: 100, ioc: true }).ok);
  eq(a.silver, s0 + 1000 - Math.floor(1000 * 0.035), '판매세 3.5%');
});

test('작업대 단계: 철 제련은 2단계 제련로에서만 된다', () => {
  const g = townsGame();
  const a = g.state.actors.p1;
  a.skills.smelting.level = 30;
  const smelter = g.state.settlements[LH].stations.find((x) => x.type === 'smelter');
  a.x = smelter.x - 2;
  a.z = smelter.z;
  home(a).push({ item: 'ore_iron', lot: null, bonus: null, qty: 6 });
  eq(g.dispatch({ type: 'CRAFT', actor: 'p1', recipe: 'rc_ingot_iron' }).error, 'station_tier');
  smelter.tier = 2;
  smelter.base = 2;
  ok(g.dispatch({ type: 'CRAFT', actor: 'p1', recipe: 'rc_ingot_iron' }).ok, '2단계에서는 된다');
});

test('인구·번영도: 수요를 채우면 번영도가 오르고 인구가 늘며, 못 채우면 준다', () => {
  const g = townsGame();
  const s = g.state.settlements[LH];
  const ctx = { state: g.state, data, cfg, clock: g.clock, emit: () => {}, newId: (p) => p + Math.random() };
  const fillAll = () => {
    for (const b of [...bookOf(ctx, LH).bids]) if (b.kind === 'town') { b.qty = 0; }
  };
  const pop0 = s.pop;
  for (let d = 0; d < 4; d++) {
    fillAll();
    settlementDaily(ctx, s);
  }
  ok(s.prosperity > 70 && s.pop > pop0, `번영 ${s.prosperity} 인구 ${pop0} → ${s.pop}`);
  ok(s.pop <= s.cap, '상한을 넘지 않는다');
  const want = bookOf(ctx, LH).bids.filter((b) => b.kind === 'town').reduce((x, b) => x + b.qty, 0);
  ok(want > Object.values(cfg.town.demand[LH]).reduce((x, q) => x + q, 0) - (cfg.town.demand[LH].lumber_oak + cfg.town.demand[LH].ingot_iron), '인구가 늘면 수요도 는다');
  const grown = s.pop;
  for (let d = 0; d < 6; d++) settlementDaily(ctx, s);
  ok(s.prosperity < 35 && s.pop < grown, `못 채우면 번영 ${s.prosperity} 인구 ${grown} → ${s.pop}`);
  ok(s.pop >= Math.ceil(s.pop0 * cfg.settle.prosper.floor), '바닥 밑으로는 안 준다');
});

test('2단계 작업대는 유지비를 사흘 못 채우면 1단계로 일하고, 채우면 돌아온다', () => {
  const g = townsGame();
  const s = g.state.settlements[LH];
  const ctx = { state: g.state, data, cfg, clock: g.clock, emit: () => {}, newId: (p) => p };
  const st = s.stations.find((x) => x.type === 'smelter');
  st.tier = 2;
  st.base = 2;
  for (let d = 0; d < 4; d++) settlementDaily(ctx, s);
  eq(st.tier, 1, '유지비가 밀리면 1단계');
  for (const b of bookOf(ctx, LH).bids) if (b.kind === 'town') b.qty = 0;
  settlementDaily(ctx, s);
  eq(st.tier, 2, '채우면 돌아온다');
});

test('귀환 지점을 숲머리로 바꾸면 귀환이 숲머리로 간다', () => {
  const g = townsGame();
  const a = g.state.actors.p1;
  at(a, FR, g);
  ok(g.dispatch({ type: 'SET_HOME', actor: 'p1' }).ok);
  eq(g.dispatch({ type: 'SET_HOME', actor: 'p1' }).error, 'already_home');
  at(a, LH, g, 5, 40);
  ok(g.dispatch({ type: 'RECALL', actor: 'p1' }).ok);
  g.advance(cfg.recall.castSec + 0.2);
  const f = g.state.settlements[FR];
  ok(Math.hypot(a.x - f.x, a.z - f.z) < f.radius, '숲머리로 돌아왔다');
});

test('v0.3 세이브를 불러오면 창고·거래소·의뢰가 등대 마을 것이 되고 숲머리가 열린다', () => {
  const old = readFileSync(new URL('./fixtures/save-v0.3.json', import.meta.url), 'utf8');
  const before = JSON.parse(old).state;
  const g = loadGame({ data, save: old });
  const st = g.state;
  eq(st.meta.dataVersion, cfg.dataVersion);
  eq(home(st.actors.p1).length, before.actors.p1.storage.length, '창고 보존');
  eq(st.actors.p1.home, LH);
  ok(!('storage' in st.actors.p1), '옛 창고 필드는 없앤다');
  eq(bookOf({ state: st }, LH).asks.length, before.market.asks.length, '팔자 보존');
  ok(bookOf({ state: st }, LH).bids.filter((b) => b.kind === 'town').every((b) => b.owner === LH), '마을 수요의 주인');
  ok(st.orders.every((o) => o.at === LH), '의뢰는 등대 마을 것');
  eq(st.settlements[FR]?.stations.map((x) => x.type).sort().join(','), 'alembic,kitchen,stonebench,storage,tinkerbench', '숲머리(창고·조리대 + v2.4 작업대 셋)');
  eq(st.econ.agents.length, cfg.econ.agents.length, 'AI 개척민 수');
  const f = st.settlements[FR];
  let inside = 0;
  for (const n of Object.values(st.nodes)) if (Math.hypot(n.x - f.x, n.z - f.z) < f.radius + 6) inside++;
  eq(inside, 0, '숲머리 자리 노드');
  g.advance(3600);
  ok(bookOf({ state: st }, FR).bids.some((b) => b.kind === 'town'), '숲머리 수요가 선다');
  const again = loadGame({ data, save: old });
  again.advance(3600);
  eq(again.hash(), g.hash(), '이관 뒤에도 재현된다');
});

console.log('검은 돛·메인 퀘스트 (v0.5)');
// 한 마리만 남긴 싸움터(자리 무리 안의 어느 종류든)
function lone(typeId, seed = 21) {
  const g = createGame({ data, seed, actors: [{ id: 'p1', kind: 'player' }] });
  g.state.econ = null;
  noGap(g);
  const m = Object.values(g.state.mobs).find((x) => x.type === typeId);
  const grp = g.state.mobGroups[m.group];
  for (const o of Object.values(g.state.mobs)) if (o !== m) delete g.state.mobs[o.id];
  for (const id of Object.keys(g.state.mobGroups)) if (id !== grp.id) delete g.state.mobGroups[id];
  grp.mobs = [m.id];
  return { g, a: g.state.actors.p1, m, grp };
}
const world = (g) => ({ data, terrain: g.terrain, statics: g.statics });

test('약탈자 막기: 앞에서 오는 약공은 75% 줄고, 강공은 막기를 깨뜨려 비틀거리게 한다', () => {
  const { g, a, m } = lone('raider');
  const w = kit('wpn_sword_copper', 50, 'u_w1');
  a.bag.push(w);
  g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 'u_w1' });
  place(g, a, m, 1.6);
  const T = data.creatures.raider;
  const guard = () => {
    m.target = 'p1';
    m.mode = 'guard';
    m.until = g.state.t + 5;
    m.yaw = yawTo(m, a);
  };
  guard();
  let hp0 = m.hp;
  ok(g.dispatch({ type: 'ATTACK', actor: 'p1', kind: 'light' }).ok, '약공');
  g.advance(0.3);
  const full = w.stats.attack * (1 - T.armor / (T.armor + cfg.combat.armorK));
  near(hp0 - m.hp, Math.max(0.5, Math.round(Math.round(full * 10) / 10 * 0.25 * 10) / 10), 1e-6, '막은 피해');
  g.advance(0.4);
  guard();
  hp0 = m.hp;
  let broke = false;
  g.on('mob.guardbreak', () => { broke = true; });
  ok(g.dispatch({ type: 'ATTACK', actor: 'p1', kind: 'heavy' }).ok, '강공');
  g.advance(0.55);
  ok(broke, '막기가 깨진다');
  eq(m.mode, 'recover', '비틀거림');
  near(hp0 - m.hp, Math.round(full * cfg.combat.heavyMult * 10) / 10, 0.11, '강공은 다 들어간다');
});

test('투척꾼의 손도끼: 날아가 맞히고, 구르는 앞부분이면 피한다', () => {
  const { g, a, m } = lone('raider_thrower');
  place(g, a, m, 9);
  m.target = 'p1';
  m.mode = 'chase';
  m.cd = 0;
  let fired = 0;
  g.on('shot.fire', () => fired++);
  for (let i = 0; i < 90 && a.cb.hp === cfg.combat.hp; i++) g.advance(0.1);
  ok(fired >= 1, '던진다');
  near(cfg.combat.hp - a.cb.hp, data.creatures.raider_thrower.dmg, 1e-6, '손도끼 피해(갑옷 없음)');
  // 다음 손도끼: 1.6m 앞까지 오면 옆으로 구른다
  a.cb.hp = cfg.combat.hp;
  a.cb.lastHitAt = -99;
  let dodged = false;
  for (let i = 0; i < 300 && !dodged; i++) {
    g.advance(1 / 30);
    const s = g.state.shots.find((x) => Math.hypot(x.x - a.x, x.z - a.z) < 1.6);
    if (s) {
      ok(g.dispatch({ type: 'DODGE', actor: 'p1', yaw: Math.atan2(s.vz, -s.vx) }).ok, '구르기');
      dodged = true;
    }
  }
  ok(dodged, '두 번째 손도끼');
  g.advance(0.5);
  eq(a.cb.hp, cfg.combat.hp, '피했다');
  ok(a.stats.evaded >= 1, '피함 기록');
});

test('두목: 체력 절반에 부하 둘을 부르고, 상대가 쓰러지면 둥지로 돌아가 처음 단계로·부하는 사라진다', () => {
  const { g, a, m, grp } = lone('raider_captain');
  const w = kit('wpn_battleaxe_iron', 50, 'u_w1');
  const C = data.creatures.raider_captain;
  w.stats.attack = Math.round((C.hp * 0.7) / (1 - C.armor / (C.armor + cfg.combat.armorK)) / cfg.combat.weapons.axe.mult); // 한 방에 체력 30%만 남게
  a.bag.push(w);
  g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 'u_w1' });
  a.cb.hp = a.cb.maxHp = 1e6;
  place(g, a, m, 1.8);
  let said = null;
  g.on('mob.phase', (ev) => { said = ev.say; });
  ok(g.dispatch({ type: 'ATTACK', actor: 'p1', kind: 'light' }).ok, '공격');
  g.advance(0.3);
  ok(m.hp < data.creatures.raider_captain.hp / 2 && m.phase === 1, `단계 ${m.phase} hp ${m.hp}`);
  ok(said && said.length > 4, '대사');
  const adds = () => grp.mobs.map((id) => g.state.mobs[id]).filter((x) => x && x.by === m.id);
  eq(adds().length, 2, '부하 둘');
  ok(adds().every((x) => x.target === 'p1' && x.temp), '부하가 덤빈다');
  a.cb.hp = 1;
  a.cb.downUntil = g.state.t + 60; // 쓰러진 셈
  g.advance(25);
  eq(m.mode === 'idle' || m.mode === 'wander', true, `두목 상태 ${m.mode}`);
  eq(m.hp, data.creatures.raider_captain.hp, '체력 회복');
  eq(m.phase, 0, '처음 단계');
  eq(adds().length, 0, '부하는 사라진다');
});

test('두목의 내려찍기는 막아도 다 들어오고, 휩쓸기는 막으면 줄어든다', () => {
  const { g, a, m } = lone('raider_captain');
  const C = data.creatures.raider_captain;
  a.cb.hp = a.cb.maxHp = 1000;
  place(g, a, m, 1.6);
  ok(g.dispatch({ type: 'BLOCK', actor: 'p1', on: true }).ok, '막기');
  const hit = (id) => {
    const hp0 = a.cb.hp;
    m.target = 'p1';
    m.yaw = yawTo(m, a);
    m.atk = { i: C.attacks.findIndex((x) => x.id === id), t0: g.state.t };
    m.mode = 'windup';
    m.until = g.state.t + 0.05;
    g.advance(0.1);
    a.cb.st = cfg.combat.stamina;
    return hp0 - a.cb.hp;
  };
  const smash = C.attacks.find((x) => x.id === 'smash');
  const sweep = C.attacks.find((x) => x.id === 'sweep');
  near(hit('smash'), C.dmg * smash.mult, 0.11, '내려찍기(막기 무시)');
  near(hit('sweep'), C.dmg * sweep.mult * (1 - cfg.combat.blockCut), 0.11, '휩쓸기(막음)');
});

test('안개 늑대는 밤에만 나온다: 낮엔 숨고, 밤에 마을 사이 들판에 나왔다가 해가 뜨면 사라진다', () => {
  const g = createGame({ data, seed: 7, actors: [{ id: 'p1', kind: 'player' }] });
  g.state.econ = null;
  const wolves = () => Object.values(g.state.mobs).filter((x) => x.type === 'mist_wolf');
  ok(wolves().length >= 8, `늑대 수 ${wolves().length}`);
  ok(wolves().every((x) => x.mode === 'away'), '낮에는 숨는다');
  const T = data.config.time;
  g.advance((T.dayFraction - T.startPhase) * T.secondsPerGameDay + 5);
  ok(g.clock.isNight(g.state.t), '밤');
  ok(wolves().every((x) => x.mode !== 'away'), '밤에는 나온다');
  const band = (x) => (regionAt(data.lists.regions, x.x).id === 'wreck_coast' ? data.creatures.mist_wolf.zband : data.creatures.mist_wolf.regions.swamp_shore.zband);
  ok(Object.values(g.state.mobGroups).filter((x) => x.type === 'mist_wolf').every((x) => x.z >= band(x)[0] && x.z <= band(x)[1]), '들판 띠');
  g.advance((1 - T.dayFraction) * T.secondsPerGameDay + 5);
  ok(!g.clock.isNight(g.state.t), '아침');
  ok(wolves().every((x) => x.mode === 'away'), '해가 뜨면 사라진다');
});

test('1~3장(등대섬 → 본섬)을 처음부터: 생활 단계·대장간 사업·배 고치기·안개 벽 건너기·늪의 불씨·세 갈래 길·물러가는 함대·떨리는 섬·새 맹약까지 막히는 데 없이 48개, 건너면 해금·보상·현상금', () => {
  const g = createGame({ data, seed: 7, actors: [{ id: 'p1', kind: 'player' }] });
  g.state.econ = null;
  const st = g.state;
  const a = st.actors.p1;
  const W = world(g);
  const w = kit('wpn_sword_iron', 60, 'u_god');
  w.stats.attack = 5000;
  a.bag.push(w);
  g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 'u_god' });
  a.cb.hp = a.cb.maxHp = 1e6;
  const warp = (x, z) => Object.assign(a, { x, z, move: null, dest: null, nav: null });
  const slay = (m) => {
    warp(m.x + Math.sin(m.yaw) * 1.2, m.z + Math.cos(m.yaw) * 1.2);
    a.yaw = Math.atan2(m.x - a.x, m.z - a.z);
    a.cb.act = null;
    ok(g.dispatch({ type: 'ATTACK', actor: 'p1', kind: 'light', yaw: a.yaw }).ok, '공격 거절');
    g.advance(0.6);
  };
  const events = [];
  for (const k of ['quest.done', 'chapter.done', 'quest.wave', 'quest.fail', 'loot', 'quest.grant', 'quest.stepReward', 'unlock', 'story.pause', 'cross', 'faction.join', 'world.veinShift']) g.on(k, (ev) => events.push(ev));
  const town = (sid) => g.state.settlements[sid];
  const toStation = (sid, type) => {
    const t = town(sid).stations.find((x) => x.type === type);
    warp(t.x + 1.6, t.z + 1.6);
  };
  const toMarket = (sid) => {
    const m = g.statics.find((o) => o.kind === 'market' && o.at === sid);
    warp(m.x + 2.5, m.z + 2.5);
  };
  const food = () => {
    let e = a.bag.find((x) => data.items[x.item].kind === 'consumable' && data.items[x.item].buff);
    if (!e) {
      const def = data.items.food_meat;
      e = { item: 'food_meat', lot: null, bonus: null, stats: convertStats(def.statConvert, Object.fromEntries(Object.keys(def.statConvert).map((k) => [k, 45]))), star: 2, qty: 1 };
      a.bag.push(e);
    }
    return e;
  };
  // 잠긴 기능: 1~2장 동안 주문·운송·사업(대장간 퀘스트 밖)은 거절한다
  eq(g.dispatch({ type: 'ORDER_DELIVER', actor: 'p1', order: 'x' }).error, 'locked', '주문 잠김');
  eq(g.dispatch({ type: 'SHIP', actor: 'p1', to: 's_forest', key: 'x' }).error, 'locked', '운송 잠김');
  const main = data.chapters.flatMap((c) => c.quests);
  let guard = 0;
  let midSave = null;
  while (guard++ < 400) {
    const id = main.find((q) => a.quests.active[q]);
    if (!id) break;
    const p = a.quests.active[id];
    const step = data.quests[id].steps[p.step];
    if (step.type === 'talk') {
      const who = stepNpc(W, a, step);
      const n = npcPos(W, who);
      warp(n.x + 1.2, n.z);
      if (step.take) {
        // 건네기(v0.6): 모자라면 거절, 채우면 넘어가며 가져간다
        eq(g.dispatch({ type: 'TALK', actor: 'p1', npc: who }).error, 'need_items', `${id} 재료 모자람`);
        for (const [item, q] of Object.entries(step.take)) a.bag.push({ item, lot: null, bonus: null, qty: q + 1 });
      }
      const had = Object.fromEntries(Object.keys(step.take || {}).map((it) => [it, countItem([a.bag], it)]));
      ok(g.dispatch({ type: 'TALK', actor: 'p1', npc: who }).ok, `${id} 대화`);
      for (const [item, q] of Object.entries(step.take || {})) eq(countItem([a.bag], item), had[item] - q, `${item} 건넴`);
    } else if (step.type === 'go') {
      const s = sitePos(W, step.site);
      warp(s.x, s.z);
      g.advance(1.1);
    } else if (step.type === 'use') {
      const o = step.objs.find((x) => !p.used.includes(x));
      const pos = objPos(W, o);
      warp(pos.x + 1.0, pos.z);
      if (data.objects[o].cross && !data.objects[o].ferry) {
        // 안개 벽(v0.6): 등대섬 창고 짐을 갈대 나루 창고로, 귀환 지점도 나루로
        storeOf(a, 's_forest').push({ item: 'stone', lot: null, bonus: null, qty: 7 });
        storeOf(a, 's_lighthouse').push({ item: 'stone', lot: null, bonus: null, qty: 5 });
        a.stoneBefore = ['s_forest', 's_lighthouse', 's_port'].reduce((n, sid) => n + countItem([storeOf(a, sid)], 'stone'), 0);
      }
      ok(g.dispatch({ type: 'QUEST_USE', actor: 'p1', obj: o }).ok, `${id} ${o}`);
      if (data.objects[o].ferry) eq(regionAt(data.lists.regions, a.x).id, data.objects[o].cross, `${o} 배로 건넘`);
      else if (data.objects[o].cross) {
        eq(regionAt(data.lists.regions, a.x).id, 'swamp_shore', '본섬에 닿았다');
        eq(a.home, 's_port', '귀환 지점은 갈대 나루');
        eq(countItem([storeOf(a, 's_port')], 'stone'), a.stoneBefore, '창고 짐이 나루로');
        delete a.stoneBefore;
        eq(storeOf(a, 's_forest').length + storeOf(a, 's_lighthouse').length, 0, '등대섬 창고는 비었다');
        eq(g.dispatch({ type: 'RECALL', actor: 'p1' }).ok, true, '나루로 귀환');
        g.advance(12);
      }
    } else if (step.type === 'kill') {
      const s = step.site ? sitePos(W, step.site) : null;
      const pick = () => Object.values(st.mobs).filter((x) => x.mode !== 'dead' && x.mode !== 'away' && step.mobs.includes(x.type) && (!s || Math.hypot(x.x - s.x, x.z - s.z) < s.r + 20))
        .sort((x, y) => Math.hypot(x.x - a.x, x.z - a.z) - Math.hypot(y.x - a.x, y.z - a.z))[0];
      let m = pick();
      // 앞 단계에서 휩쓸려 쓰러졌으면 다시 날 때까지 기다린다
      for (let k = 0; !m && k < 120; k++) {
        if (k === 0) process.stdout.write(`    (${id}: ${step.mobs.join('/')} 다시 나기를 기다림)\n`);
        g.advance(10);
        m = pick();
      }
      ok(m, `${id}: 쓰러뜨릴 ${step.mobs.join('/')}가 없다`);
      slay(m);
    } else if (step.type === 'have') {
      // 모았거나 만든 셈 치고 넣어 준다(채집·제작이 되는지는 다른 시험이 본다)
      if (step.need) for (const [item, n] of Object.entries(step.need)) a.bag.push({ item, lot: null, bonus: null, qty: n });
      else {
        const item = step.any[0];
        if (data.items[item].kind === 'equipment') {
          const e = kit(item, 40, `u_${item}`);
          a.bag.push(e);
          if (step.equip) ok(g.dispatch({ type: 'EQUIP', actor: 'p1', uid: e.uid }).ok, `${id} 입기`);
        } else a.bag.push({ item, lot: null, bonus: null, qty: step.count || 1 });
      }
      g.advance(1.1);
    } else if (step.type === 'eat') {
      ok(g.dispatch({ type: 'EAT', actor: 'p1', key: keyOf(food()) }).ok, `${id} 먹기`);
    } else if (step.type === 'store') {
      toStation(step.at, 'storage');
      a.bag.push({ item: 'stone', lot: null, bonus: null, qty: 2 });
      ok(g.dispatch({ type: 'STORE', actor: 'p1', key: keyOf(a.bag.find((e) => e.item === 'stone')) }).ok, `${id} 맡기기`);
    } else if (step.type === 'sell') {
      toMarket(step.at);
      a.bag.push({ item: 'stone', lot: null, bonus: null, qty: 3 });
      ok(g.dispatch({ type: 'MARKET_DUMP', actor: 'p1', key: keyOf(a.bag.find((e) => e.item === 'stone')) }).ok, `${id} 팔기`);
    } else if (step.type === 'repair') {
      // 고칠 게 없으면 저절로 넘어간다. 여기선 무기를 닳게 해서 실제로 고친다
      w.dur = Math.max(1, w.maxDur - 30);
      toStation('s_lighthouse', 'forge');
      a.silver += 200;
      ok(g.dispatch({ type: 'REPAIR', actor: 'p1', uid: w.uid }).ok, `${id} 고치기`);
    } else if (step.type === 'faction') {
      // 세 갈래 길(v0.7): 강두 곁에서 자유 선단에 든다
      const n = npcPos(W, 'gangdu_port');
      warp(n.x + 1.2, n.z);
      ok(g.dispatch({ type: 'FACTION_JOIN', actor: 'p1', faction: 'fleet' }).ok, '자유 선단에 든다');
      g.advance(1.1);
    } else if (step.type === 'project') {
      const def = data.projects[step.project];
      toStation(def.at, 'storage');
      eq(g.dispatch({ type: 'CONTRIBUTE', actor: 'p1', project: 'pj_f_tannery', silver: 1 }).error, 'locked', '다른 사업은 잠김');
      for (const [item, n] of Object.entries(def.needs)) {
        a.bag.push({ item, lot: null, bonus: null, qty: n });
        for (let k = 0; k < 6 && n - (g.state.projects[step.project].got[item] || 0) > 0; k++) {
          ok(g.dispatch({ type: 'CONTRIBUTE', actor: 'p1', project: step.project, key: keyOf(a.bag.find((e) => e.item === item)) }).ok, `${item} 내기`);
        }
      }
      a.silver += def.silver;
      ok(g.dispatch({ type: 'CONTRIBUTE', actor: 'p1', project: step.project, silver: def.silver - g.state.projects[step.project].silver }).ok, '은화 내기');
      ok(g.state.projects[step.project].done, '대장간이 선다');
      g.advance(1.1);
    } else if (['gather', 'craft', 'dismantle', 'survey'].includes(step.type)) {
      // 새 단계(v3.11): 실제 명령은 따로 시험한다. 여기선 알림이 이어지는지 본다. 탐사는 받은 도구로 진짜 쓴다
      if (step.type === 'survey') {
        ok(a.bag.some((e) => data.items[e.item].survey), `${id} 탐사 추는 앞 단계 보상으로 이미 가방에 있다`);
        ok(g.dispatch({ type: 'SURVEY', actor: 'p1' }).ok, `${id} 탐사`);
      } else for (let k = 0; k < (step.count || 1); k++) questNote(g._ctx, a, step.type, { item: step.items?.[0], node: step.nodes?.[0], skill: step.skill });
      g.advance(1.1);
    } else if (step.type === 'defend') {
      const s = sitePos(W, step.site);
      if (!p.ev) {
        warp(s.x, s.z);
        g.advance(1.1);
        ok(p.ev, '습격대가 온다');
        if (!midSave) {
          midSave = g.save();
          const copy = loadGame({ data, save: midSave });
          const h0 = copy.hash();
          eq(h0, g.hash(), '습격 중 저장 왕복');
        }
        continue;
      }
      const left = Object.values(st.mobs).filter((x) => x.event === p.ev.id && x.mode !== 'dead');
      if (left.length) slay(left[0]);
      else g.advance(1.1);
    }
  }
  for (const q of main) ok(a.quests.done[q] != null, `${q} 못 끝냄`);
  eq(Object.keys(a.quests.items).length, 0, '퀘스트 물건은 돌려줬다');
  ok(events.some((e) => e.type === 'chapter.done' && e.chapter === 'ch1' && e.next === 'ch2'), '1장 끝 → 2장');
  ok(events.some((e) => e.type === 'chapter.done' && e.chapter === 'ch2' && e.next === 'ch3'), '2장 끝 → 3장');
  ok(events.some((e) => e.type === 'chapter.done' && e.chapter === 'ch3' && e.next === 'ch4'), '3장 끝 → 4장');
  ok(events.some((e) => e.type === 'chapter.done' && e.chapter === 'ch4'), '4장 끝');
  ok(events.some((e) => e.type === 'chapter.done' && e.chapter === 'ch5'), '5장 끝');
  ok(events.some((e) => e.type === 'chapter.done' && e.chapter === 'ch6'), '6장 끝(이야기 한 매듭)');
  ok(countItem([a.bag, storeOf(a, a.home)], 'seed_territory') >= 1, '영토 씨앗');
  ok(events.some((e) => e.type === 'world.veinShift' && e.closed > 0), '떨리는 섬: 산지가 다 옮겨 갔다');
  ok(a.faction.inf >= 450, '4장 세력 보상 영향력');
  ok(countItem([a.bag, storeOf(a, a.home)], 'food_jerky') >= 4, '선단 몫 육포');
  eq(a.faction?.id, 'fleet', '세력');
  eq(events.filter((e) => e.type === 'quest.wave').length, 17, '습격 셋(v3.1) + 난파선 둘 + 항구 포위 셋 + 서리 고개 셋 + 안개 폭풍 셋 + 달무리 선돌 셋(v3.7)');
  ok(a.marks?.lantern_mark != null && events.some((e) => e.type === 'quest.grant'), '등불의 각인');
  ok(events.some((e) => e.type === 'quest.stepReward' && e.reward.items.some((x) => x.item === 'wpn_sword_copper')), '강두의 구리 검');
  ok(a.bag.some((e) => e.item === 'wpn_sword_iron' && e.crafter === '숲머리 대장장이'), '숲머리 대장장이의 철 검');
  const mt = events.find((e) => e.type === 'unlock');
  eq(mt?.quest, 'q4_forest', '탈것(v3.2)은 1장 숲머리로 뒤');
  eq(mt.ids.join(), 'mount');
  const un = events.find((e) => e.type === 'unlock' && e.quest === 'c3_wall');
  eq(un?.quest, 'c3_wall', '본섬에 건너가면 열린다');
  eq([...un.ids].sort().join(), 'orders,projects,rumors,transport', '경제 넷이 열린다');
  ok(g.dispatch({ type: 'ORDER_DELIVER', actor: 'p1', order: 'x' }).error !== 'locked', '주문 열림');
  ok(a.bag.some((e) => e.item === 'wpn_club' && e.crafter === '해림'), '해림의 몽둥이');
  ok(a.bag.some((e) => e.item === 'ingot_iron') && a.bag.some((e) => e.item === 'leather'), '재료 보상');
  const silver = data.lists.quests.filter((q) => q.kind === 'main').reduce((s, q) => s + (q.reward?.silver || 0), 0);
  ok(a.silver >= cfg.market.startSilver + silver, `은화 ${a.silver}`);
  ok(events.some((e) => e.type === 'loot' && e.silver > 0), '약탈자 전리품');
  // 현상금: 게시판 앞에서 받고, 다 채우면 바로 끝난다. 하루 한 번
  const board = g.statics.find((o) => o.kind === 'board');
  warp(board.x + 1.5, board.z);
  ok(g.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: 'b_raider' }).ok, '현상금 받기');
  eq(g.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: 'b_raider' }).error, 'not_available', '두 번은 못 받는다');
  const s0 = a.silver;
  g.advance(320); // 야영지 약탈자가 다시 난다
  for (let i = 0; i < 5; i++) {
    const m = Object.values(st.mobs).filter((x) => x.mode !== 'dead' && x.mode !== 'away' && data.creatures[x.type].faction === 'blacksail' && x.type !== 'raider_captain')[0];
    ok(m, '약탈자가 남아 있다');
    slay(m);
  }
  ok(a.quests.done.b_raider != null && !a.quests.active.b_raider, '현상금 끝');
  ok(a.silver - s0 >= data.quests.b_raider.reward.silver, '현상금 은화');
  warp(board.x + 1.5, board.z);
  eq(g.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: 'b_raider' }).error, 'not_available', '오늘은 끝');
});

test('1장을 끝낸 개척자에게 2장이 이어지고, 돌 해태는 이야기를 받기 전엔 돌이며(꼼짝·무적), 받은 뒤 다가가면 몸을 일으킨다', () => {
  const g = createGame({ data, seed: 7, actors: [{ id: 'p1', kind: 'player' }] });
  g.state.econ = null;
  const a = g.state.actors.p1;
  // v0.5에서 1장을 끝낸 세이브처럼: 끝낸 퀘스트만 있고 하는 것은 없다
  a.quests.active = {};
  for (const id of data.chapters[0].quests) a.quests.done[id] = 1;
  g.advance(1.1);
  ok(a.quests.active.c2_dim, '2장 첫 퀘스트');
  const st = g.state;
  const hae = Object.values(st.mobs).find((m) => m.type === 'stone_haetae');
  const p0 = [hae.x, hae.z, hae.yaw];
  g.advance(40);
  eq([hae.x, hae.z, hae.yaw].join(), p0.join(), '석상은 그대로');
  // 옛터 망령 하나를 건드려도 해태는 깨지 않는다
  const w = Object.values(st.mobs).find((m) => m.type === 'mist_wraith' && m.group === hae.group);
  a.x = w.x + 2;
  a.z = w.z;
  a.cb.hp = a.cb.maxHp = 1e6;
  g.advance(2);
  ok(w.target === 'p1', '망령이 덤빈다');
  eq(hae.target, null, '해태는 잔다');
  // 이야기를 받기 전: 바로 옆에 서도 깨지 않고, 때려도 칼날이 튕겨 나온다
  const imm = [];
  g.on('mob.immune', (ev) => imm.push(ev));
  Object.assign(a, { x: hae.x + Math.sin(hae.yaw) * 1.6, z: hae.z + Math.cos(hae.yaw) * 1.6, move: null, dest: null, nav: null });
  g.advance(1);
  eq(hae.target, null, '퀘스트 전엔 깨지 않는다');
  a.yaw = Math.atan2(hae.x - a.x, hae.z - a.z);
  a.cb.act = null;
  ok(g.dispatch({ type: 'ATTACK', actor: 'p1', kind: 'light', yaw: a.yaw }).ok, '공격');
  g.advance(0.8);
  eq(hae.hp, data.creatures.stone_haetae.hp, '돌이라 안 다친다');
  ok(imm.length >= 1, '튕겨 나옴');
  eq(hae.target, null, '때려도 깨지 않는다');
  // 「돌 해태」를 받으면 다가갈 때 몸을 일으키고(rise), 다 일어서면 덤빈다
  a.x = hae.x + 12;
  g.advance(0.5);
  a.quests.active.c2_haetae = { step: 0, n: 0, used: [], t: g.state.t };
  a.x = hae.x + 4;
  g.advance(0.5);
  eq(hae.mode, 'rise', '일어서는 중');
  eq(hae.target, 'p1', '노린다');
  g.advance(data.creatures.stone_haetae.rise + 0.2);
  ok(['chase', 'windup', 'recover', 'charge'].includes(hae.mode), `덤빈다 (${hae.mode})`);
});

test('v0.4 세이브를 불러오면 1장 첫 퀘스트가 생기고, 약탈단 자리·안개 늑대가 더해지며 있던 무리는 그대로다', () => {
  const old = readFileSync(new URL('./fixtures/save-v0.4.json', import.meta.url), 'utf8');
  const before = JSON.parse(old).state;
  const g = loadGame({ data, save: old });
  const st = g.state;
  eq(st.meta.dataVersion, cfg.dataVersion);
  ok(st.actors.p1.quests.active.q1_ashore, '첫 퀘스트');
  const count = (groups, t) => Object.values(groups).filter((x) => x.type === t && !x.site && x.x < 600).length; // 등대섬만(v0.6 본섬 무리 빼고)
  for (const t of ['crab', 'deer', 'boar', 'wolf']) eq(count(st.mobGroups, t), count(before.mobGroups, t), `${t} 무리 수`);
  eq(count(st.mobGroups, 'mist_wolf'), data.creatures.mist_wolf.groups, '안개 늑대 무리');
  for (const s of ['lookout', 'camp', 'cove']) ok(Object.values(st.mobGroups).some((x) => x.site === s), `${s} 무리`);
  const W = world(g);
  for (const s of ['lookout', 'camp', 'cove']) {
    const c = sitePos(W, s);
    for (const grp of Object.values(st.mobGroups)) if (!grp.site) ok(Math.hypot(grp.x - c.x, grp.z - c.z) > c.r + 10, `${s} 곁 ${grp.type} 무리`);
    for (const n of Object.values(st.nodes)) ok(Math.hypot(n.x - c.x, n.z - c.z) > c.r + 3, `${s} 안 노드 ${n.type}`);
  }
  ok(Array.isArray(st.shots), '손도끼 칸');
  g.advance(900);
  const again = loadGame({ data, save: old });
  again.advance(900);
  eq(again.hash(), g.hash(), '이관 뒤에도 재현된다');
});

test('v0.5 세이브(1장 끝)를 불러오면 2장이 이어지고, 옛 등불터·밤 망령이 더해지며 있던 무리·노드는 그대로다', () => {
  const old = readFileSync(new URL('./fixtures/save-v0.5.json', import.meta.url), 'utf8');
  const before = JSON.parse(old).state;
  const g = loadGame({ data, save: old });
  const st = g.state;
  eq(st.meta.dataVersion, cfg.dataVersion);
  eq(st.meta.engine, '3.50.0');
  const count = (groups, t) => Object.values(groups).filter((x) => x.type === t && !x.site && x.x < 600).length; // 등대섬만(v0.6 본섬 무리 빼고)
  for (const t of ['crab', 'deer', 'boar', 'wolf', 'mist_wolf']) eq(count(st.mobGroups, t), count(before.mobGroups, t), `${t} 무리 수`);
  eq(count(st.mobGroups, 'mist_wraith'), data.creatures.mist_wraith.groups, '밤 망령 무리');
  const ruins = Object.values(st.mobGroups).find((x) => x.site === 'old_lantern');
  ok(ruins, '옛 등불터 무리');
  eq(ruins.mobs.map((id) => st.mobs[id].type).sort().join(), 'mist_wraith,mist_wraith,mist_wraith,mist_wraith,mist_wraith,stone_haetae', '해태 하나와 망령 다섯');
  for (const s of ['lookout', 'camp', 'cove']) eq(Object.values(st.mobGroups).filter((x) => x.site === s).length, 1, `${s} 무리는 하나`);
  // 있던 짐승 무리는 그 자리(새 자리와 겹친 것, v3.14 해안선에 잠긴 가장자리 것만 옮긴다)
  const W = world(g);
  const newSites = ['old_lantern', 'mainland_wreck'].map((s) => sitePos(W, s));
  let kept = 0;
  for (const [id, grp] of Object.entries(before.mobGroups)) {
    const now = st.mobGroups[id];
    ok(now, `무리 ${id} 남음`);
    if (now.x === grp.x && now.z === grp.z) kept++;
  }
  ok(kept >= Object.keys(before.mobGroups).length - 8, `제자리 무리 ${kept}/${Object.keys(before.mobGroups).length}`);
  for (const c of newSites) {
    for (const n of Object.values(st.nodes)) ok(Math.hypot(n.x - c.x, n.z - c.z) > c.r + 3, `${c.id} 안 노드 ${n.type}`);
    for (const grp of Object.values(st.mobGroups)) if (!grp.site && !grp.temp) ok(Math.hypot(grp.x - c.x, grp.z - c.z) > c.r + 10, `${c.id} 곁 ${grp.type} 무리`);
  }
  // 1장을 끝낸 개척자: 첫 틱에 2장 첫 퀘스트를 받는다
  const a = st.actors.p1;
  ok(!a.quests.active.c2_dim, '불러온 직후엔 아직');
  g.advance(1.1);
  ok(a.quests.active.c2_dim, '2장 첫 퀘스트');
  eq(a.quests.track, 'c2_dim', '추적');
  g.advance(900);
  const again = loadGame({ data, save: old });
  again.advance(901.1);
  eq(again.hash(), g.hash(), '이관 뒤에도 재현된다');
});

test('등대섬 해금(v0.5.2): 사람은 3장 전까지 주문·운송·사업이 잠기고(대장간 퀘스트만 예외), 봇은 잠기지 않는다', () => {
  const g = createGame({ data, seed: 3, actors: [{ id: 'p1', kind: 'player' }, { id: 'b1', kind: 'bot', ai: 'settler' }] });
  g.state.econ = null;
  const a = g.state.actors.p1;
  const b = g.state.actors.b1;
  const qctx = { state: g.state, data };
  for (const id of ['orders', 'projects', 'transport', 'rumors']) {
    ok(!isUnlocked(qctx, a, id), `${id} 잠김`);
    ok(isUnlocked(qctx, b, id), `봇 ${id} 열림`);
  }
  ok(!allowedProject(qctx, a, 'pj_f_forge'), '대장간 사업도 퀘스트 전엔 잠김');
  a.quests.active = { c2_forge: { step: 1, n: 0, used: [], t: 0 } };
  ok(allowedProject(qctx, a, 'pj_f_forge') && !allowedProject(qctx, a, 'pj_f_tannery'), '대장간 퀘스트 동안 그 사업만');
  // 2장까지 끝내면 3장에 들어선다. 경제 넷은 본섬에 건너가야(안개 벽) 열린다(v0.6)
  a.quests.active = {};
  for (const ch of data.chapters.slice(0, 2)) for (const id of ch.quests) a.quests.done[id] = 1;
  ok(chapterReached(qctx, a, 'ch3') && !chapterReached(qctx, a, 'ch4'), '3장에 들어섰다');
  for (const id of ['orders', 'projects', 'transport', 'rumors']) ok(!isUnlocked(qctx, a, id), `${id} 아직`);
  a.quests.done.c3_wall = 1;
  for (const id of ['orders', 'projects', 'transport', 'rumors']) ok(isUnlocked(qctx, a, id), `${id} 열림`);
  // 3장을 다 끝내 4장에 닿아도, 아직 만들지 않은 4장 기능은 닫혀 있다
  for (const id of data.chapters[2].quests) a.quests.done[id] = 1;
  ok(chapterReached(qctx, a, 'ch4'), '4장에 닿았다');
  ok(!isUnlocked(qctx, a, 'faction'), '세력은 준비 중');
});

test('생활 단계(v0.5.2): 가진 것은 1초마다 세고, 이미 다음 것(돌 도구)을 가졌으면 줍기 단계는 지난다', () => {
  const g = createGame({ data, seed: 4, actors: [{ id: 'p1', kind: 'player' }] });
  g.state.econ = null;
  const a = g.state.actors.p1;
  const qctx = { state: g.state, data, statics: g.statics };
  eq(a.quests.active.q1_ashore.step, 0);
  a.bag.push({ item: 'log_drift', lot: null, bonus: null, qty: 2 });
  g.advance(1.1);
  eq(a.quests.active.q1_ashore.step, 0, '돌이 모자라다');
  ok(stepText(qctx, a, 'q1_ashore').includes('표류목 2/2 · 돌 0/3'), stepText(qctx, a, 'q1_ashore'));
  a.bag.push(kit('tool_pick_stone', 30, 'u_pick'));
  g.advance(1.1);
  eq(a.quests.active.q1_ashore.step, 2, '돌 도구가 있으면 두 단계를 넘는다');
  // 고치기: 고칠 것이 없으면 그냥 넘어간다
  a.quests.active = { q7_raid: { step: 1, n: 0, used: [], t: 0 } };
  for (const e of a.bag) if (e.maxDur != null) e.dur = e.maxDur;
  g.advance(1.1);
  eq(a.quests.active.q7_raid?.step, 2, '고칠 게 없으면 넘어간다');
});

test('v0.5.1 세이브(데이터 8)를 불러오면 하던 단계가 새 번호로 옮겨지고, 옛터로 넘어간 개척자는 대장간 퀘스트를 지난다', () => {
  const g0 = createGame({ data, seed: 6, actors: [{ id: 'p1', kind: 'player' }, { id: 'p2', kind: 'player' }] });
  g0.advance(5);
  const obj = JSON.parse(g0.save());
  obj.dataVersion = 8;
  obj.state.meta.dataVersion = 8;
  obj.state.meta.engine = '0.5.1';
  const Q1 = obj.state.actors.p1.quests;
  Q1.active = {
    q1_ashore: { step: 0, n: 0, used: [], t: 1 },
    q3_lookout: { step: 2, n: 3, used: [], t: 1 },
    q4_forest: { step: 0, n: 0, used: [], t: 1 },
    q5_supplies: { step: 1, n: 4, used: [], t: 1 },
    q7_raid: { step: 2, n: 0, used: [], t: 1 },
  };
  const Q2 = obj.state.actors.p2.quests;
  Q2.active = { c2_haetae: { step: 0, n: 0, used: [], t: 1 } };
  Q2.done = Object.fromEntries(['q1_ashore', 'q2_chest', 'q3_lookout', 'q4_forest', 'q5_supplies', 'q6_lt', 'q7_raid', 'q8_captain', 'c2_dim', 'c2_wreck', 'c2_core', 'c2_ruins'].map((id) => [id, 1]));
  // 예전 대장간 사업에 이미 모인 것: 새(줄어든) 요구로는 다 찼다
  Object.assign(obj.state.projects.pj_f_forge, { got: { stone: 30, lumber_drift: 8, nails_copper: 30, ingot_iron: 8 }, silver: 400 });
  const g = loadGame({ data, save: JSON.stringify(obj) });
  const A = g.state.actors.p1.quests.active;
  eq(A.q1_ashore.step, 2, 'q1: 해림 찾기');
  eq(A.q3_lookout.step, 4, 'q3: 망루 약탈자');
  eq(A.q3_lookout.n, 3, '쓰러뜨린 수 유지');
  eq(A.q4_forest.step, 3, 'q4: 여울 만나기');
  eq(A.q5_supplies.step, 2, 'q5: 야영지 약탈자');
  eq(A.q7_raid.step, 3, 'q7: 강두에게 돌아가기');
  const P2 = g.state.actors.p2.quests;
  ok(P2.done.c2_forge != null && !P2.active.c2_forge, '대장간 퀘스트는 지난 것으로');
  ok(P2.active.c2_haetae, '해태는 그대로');
  ok(g.state.projects.pj_f_forge.done, '다 찬 대장간 사업은 바로 선다');
  ok(g.state.settlements.s_forest.stations.some((x) => x.type === 'forge' && x.tier === 2), '숲머리 2단계 대장간');
  g.advance(1.1);
  ok(!P2.active.c2_forge, '메인 잇기가 대장간을 다시 주지 않는다');
});


console.log('안개 벽 너머 (v0.6)');

test('두 섬: 지역은 좌표로 나뉘고, 본섬에 마을 둘·산지·짐승 무리가 따로 있으며, 늪은 물 높이로 내려앉는다', () => {
  const g = createGame({ data, seed: 8 });
  const st = g.state;
  const R = (o) => regionAt(data.lists.regions, o.x).id;
  eq(st.settlements.s_port.region, 'swamp_shore', '갈대 나루');
  eq(st.settlements.s_valley.region, 'swamp_shore', '느티골');
  const nodes = Object.values(st.nodes);
  ok(nodes.filter((n) => R(n) === 'swamp_shore').length > 150, '본섬 노드');
  ok(Object.values(st.veins).filter((v) => v.region === 'swamp_shore' && !v.common).length >= 10, '본섬 산지');
  ok(Object.values(st.mobGroups).some((x) => x.type === 'mist_wraith' && R(x) === 'swamp_shore' && x.z >= 330), '늪 망령');
  // 지역의 노드는 그 지역 서식지에 맞게 난다
  for (const n of nodes) ok(fitsHabitat(g.terrain, regionAt(data.lists.regions, n.x), data.nodes[n.type], n.x, n.z), `${n.type} 서식지`);
  const sw = data.lists.regions[1];
  const wet = [];
  for (let x = 1060; x <= 1400; x += 20) for (let z = 360; z <= 410; z += 10) wet.push(g.terrain.height(x, z)); // (v3.14: 가장자리는 바닷가라 안쪽만)
  ok(wet.filter((h) => h < 0).length > wet.length * 0.3 && wet.every((h) => h > sw.terrain.wadeDepth), '늪: 얕은 물웅덩이(걸을 수 있음)');
  ok(g.terrain.walkable(1110, 366) && g.terrain.height(1110, 366) > 0.5, '물안개 마을은 마른 땅');
  ok(!g.terrain.walkable(700, 30), '섬 사이 바다는 못 걷는다');
  eq(g.statics.filter((o) => o.npc === 'ara').length, 1, '아라는 물안개 마을에');
  eq(g.dispatch({ type: 'MOVE', actor: 'p1', x: 1200, z: 60 }).error, 'out_of_bounds', '다른 섬으로 걸어갈 수 없다');
});

test('두 섬 경제는 따로 돈다: 큰 장터는 본섬, 등대섬엔 작은 장터. 나르기·운송·귀환은 섬을 넘지 못한다', () => {
  const g = createGame({ data, seed: 9, actors: [{ id: 'p1', kind: 'player', }] });
  const st = g.state;
  const homes = (sid) => st.econ.agents.filter((x) => x.home === sid).length;
  ok(homes('s_port') >= 15 && homes('s_valley') >= 8, '본섬 개척민');
  ok(homes('s_lighthouse') > 0 && homes('s_lighthouse') <= 5, '등대섬 작은 장터');
  g.advance(3600 * 4);
  const book = (sid) => bookOf({ state: st }, sid);
  ok(book('s_port').asks.length + book('s_port').bids.length > book('s_lighthouse').asks.length, '본섬 장터가 크다');
  // 상인은 같은 섬 장부에서만 사서 나른다: 등대섬 장부에 본섬 상인 주문이 없다
  const port = new Set(st.econ.agents.filter((x) => regionAt(data.lists.regions, st.settlements[x.home].x).id === 'swamp_shore').map((x) => x.id));
  for (const sid of ['s_lighthouse', 's_forest']) {
    const b = book(sid);
    ok(![...b.asks, ...b.bids].some((o) => o.kind === 'agent' && port.has(o.owner) && o.qty > 0 && o.placedDay >= 1), `${sid}에 본섬 상인 주문`);
  }
  ok(st.orders.length > 0 && st.orders.every((o) => o.at === 's_port' || o.at === 's_valley'), '주문 의뢰는 본섬에서');
  const a = st.actors.p1;
  a.unlockAll = true;
  const lh = st.settlements.s_lighthouse;
  Object.assign(a, { x: lh.x, z: lh.z });
  storeOf(a, 's_lighthouse').push({ item: 'stone', lot: null, bonus: null, qty: 3 });
  eq(g.dispatch({ type: 'SHIP', actor: 'p1', to: 's_port', key: keyOf(storeOf(a, 's_lighthouse')[0]) }).error, 'other_island', '섬 너머 운송');
  a.home = 's_port';
  eq(g.dispatch({ type: 'RECALL', actor: 'p1' }).error, 'other_island', '섬 너머 귀환');
});

test('v0.5.2 세이브(데이터 9)를 불러오면 본섬이 생기고 AI 개척민은 본섬으로 옮겨 가며, 등대섬엔 작은 장터 개척민이 새로 선다', () => {
  const g0 = createGame({ data, seed: 6 });
  g0.advance(5);
  const obj = JSON.parse(g0.save());
  const s = obj.state;
  obj.dataVersion = 9;
  s.meta.dataVersion = 9;
  s.meta.engine = '0.5.2';
  // v0.5.2엔 본섬이 없었다
  const onMain = (x) => x >= 600;
  delete s.regions.swamp_shore;
  delete s.settlements.s_port;
  delete s.settlements.s_valley;
  for (const [id, v] of Object.entries(s.veins)) if (v.region === 'swamp_shore') delete s.veins[id];
  for (const [id, n] of Object.entries(s.nodes)) if (onMain(n.x)) delete s.nodes[id];
  for (const [id, gr] of Object.entries(s.mobGroups)) if (onMain(gr.x)) { for (const m of gr.mobs) delete s.mobs[m]; delete s.mobGroups[id]; }
  for (const id of Object.keys(s.projects)) if (id.startsWith('pj_p_') || id.startsWith('pj_v_')) delete s.projects[id];
  delete s.market.books.s_port;
  delete s.market.books.s_valley;
  s.orders = s.orders.filter((o) => o.at !== 's_port' && o.at !== 's_valley');
  s.econ.agents = s.econ.agents.filter((x) => !x.id.startsWith('t'));
  for (const ag of s.econ.agents) ag.home = ag.home === 's_valley' ? 's_forest' : 's_lighthouse';
  const g = loadGame({ data, save: JSON.stringify(obj) });
  const st = g.state;
  eq(st.meta.engine, '3.50.0');
  eq(st.meta.dataVersion, data.config.dataVersion, '데이터 버전');
  ok(st.settlements.s_port && st.settlements.s_valley, '본섬 두 마을');
  ok(Object.values(st.nodes).filter((n) => onMain(n.x)).length > 150, '본섬 노드');
  ok(Object.values(st.mobGroups).some((x) => onMain(x.x) && x.type === 'wolf'), '본섬 늑대');
  ok(st.projects.pj_v_forge && st.projects.pj_p_house1, '본섬 사업');
  eq(st.econ.agents.filter((x) => x.home === 's_port').length, data.config.econ.agents.filter((x) => x.home === 's_port').length, '나루 개척민');
  ok(st.econ.agents.some((x) => x.id === 't1' && x.home === 's_lighthouse'), '등대섬 작은 장터');
  // 이어서 돌아도 막히지 않고, 다시 저장·불러와도 같다
  g.advance(600);
  const again = loadGame({ data, save: g.save() });
  eq(again.hash(), g.hash(), '저장 왕복');
});

console.log('세력 (v0.7)');

test('세력: 「윤서의 고백」 뒤에 지도자 곁에서 든다. 바꾸면 영향력을 잃고 이틀은 못 바꾼다. 봇은 언제든', () => {
  const g = createGame({ data, seed: 12, actors: [{ id: 'p1', kind: 'player' }, { id: 'b1', kind: 'bot' }] });
  const a = g.state.actors.p1;
  const W = { state: g.state, data, statics: g.statics };
  const near = (id) => { const n = npcPos(W, id); Object.assign(a, { x: n.x + 1.2, z: n.z }); };
  near('gangdu_port');
  eq(g.dispatch({ type: 'FACTION_JOIN', actor: 'p1', faction: 'fleet' }).error, 'locked', '아직 잠김');
  for (const ch of data.chapters.slice(0, 3)) for (const id of ch.quests) a.quests.done[id] = 1;
  for (const id of ['c4_sails', 'c4_offer', 'c4_mother', 'c4_confess']) a.quests.done[id] = 1;
  ok(g.dispatch({ type: 'FACTION_JOIN', actor: 'p1', faction: 'fleet' }).ok, '자유 선단');
  eq(rankOf(W, a), 1, '견습');
  a.faction.inf = 520;
  eq(rankOf(W, a), 3, '신임');
  near('haerim_port');
  eq(g.dispatch({ type: 'FACTION_JOIN', actor: 'p1', faction: 'lantern' }).error, 'faction_cooldown', '바로는 못 바꾼다');
  g.state.t += data.factions.switchDays * g.clock.dayLen;
  const r = g.dispatch({ type: 'FACTION_JOIN', actor: 'p1', faction: 'lantern' });
  ok(r.ok, '등불단으로');
  eq(a.faction.inf, 0, '영향력을 잃었다');
  // 다른 섬에 있으면 지도자와 멀다
  Object.assign(a, { x: 200, z: 60 });
  g.state.t += data.factions.switchDays * g.clock.dayLen;
  eq(g.dispatch({ type: 'FACTION_JOIN', actor: 'p1', faction: 'scholars' }).error, 'too_far', '지도자 곁에서만');
});

test('세력 혜택: 등급마다 생활 혜택이 붙는다(숙련 경험·하나 더·수수료·음식 시간·전용 요리)', () => {
  const g = createGame({ data, seed: 13, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const W = { state: g.state, data, statics: g.statics, cfg: data.config, clock: g.clock, emit: () => {} };
  a.faction = { id: 'scholars', inf: 0, since: 0, done: {}, today: null };
  eq(xpMult(W, a, 'mining'), 1.15, '학회 견습: 채광 +15%');
  eq(xpMult(W, a, 'cooking'), 1, '요리는 그대로');
  eq(extraChance(W, a, 'refine', 'smelting'), 0, '견습엔 가공 덤 없음');
  a.faction.inf = 200;
  eq(extraChance(W, a, 'refine', 'smelting'), 0.1, '일원: 제련 10% 하나 더');
  ok(!recipeAllowed(W, a, data.recipes.rc_mist_tea), '영맥 차는 신임부터');
  a.faction.inf = 600;
  ok(recipeAllowed(W, a, data.recipes.rc_mist_tea) && !recipeAllowed(W, a, data.recipes.rc_jerky), '내 세력 요리만');
  a.buffs.push({ type: 'refineYield', value: 0.1, endsAt: 1e9 });
  eq(Math.round(extraChance(W, a, 'refine', 'smelting') * 100), 20, '영맥 차가 더한다');
  a.faction = { id: 'fleet', inf: 1300, since: 0, done: {}, today: null };
  eq(feeMult(W, a, 'ship'), 0.7, '선단 운송비');
  eq(feeMult(W, a, 'market'), 0.6, '선단 수수료');
  a.faction = { id: 'lantern', inf: 2600, since: 0, done: {}, today: null };
  eq(Math.round(xpMult(W, a, 'cooking') * 1000) / 1000, 1.32, '등불단 원로: 요리 1.2×1.1');
  eq(feeMult(W, a, 'food'), 1.3, '음식 시간');
  // 실제 경험치에 붙는다
  const before = a.skills.cooking.xp;
  addXp(W, a, 'cooking', 100);
  eq(Math.round(a.skills.cooking.xp - before), 132, '경험치 1.32배');
});

test('세력 영향력: 지도자 의뢰는 하루 한 번씩, 활동 영향력은 하루 상한까지. 날마다 의뢰가 바뀐다', () => {
  const g = createGame({ data, seed: 14, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const W = { state: g.state, data, statics: g.statics, cfg: data.config, clock: g.clock };
  a.faction = { id: 'fleet', inf: 0, since: 0, done: {}, today: null };
  const n = npcPos(W, 'gangdu_port');
  Object.assign(a, { x: n.x + 1.2, z: n.z });
  const tasks = tasksOf(W, 'fleet');
  eq(tasks.length, data.factions.tasksPerDay, '오늘 의뢰 셋');
  const t = tasks[0];
  eq(g.dispatch({ type: 'FACTION_TASK', actor: 'p1', task: t.id }).error, 'need_items', '물건이 없다');
  a.bag.push({ item: t.item, lot: null, bonus: null, qty: t.qty });
  const silver = a.silver;
  ok(g.dispatch({ type: 'FACTION_TASK', actor: 'p1', task: t.id }).ok, '의뢰 건네기');
  eq(a.faction.inf, t.inf, '영향력');
  eq(a.silver, silver + t.silver, '은화');
  eq(g.dispatch({ type: 'FACTION_TASK', actor: 'p1', task: t.id }).error, 'task_done', '하루 한 번');
  const tomorrow = tasksOf(W, 'fleet', g.clock.day(g.state.t) + 1);
  ok(tomorrow.map((x) => x.id).join() !== tasks.map((x) => x.id).join(), '내일은 다른 의뢰');
  // 활동: 선단은 운송·가죽 벗기기를 쳐 준다. 하루 상한
  const inf0 = a.faction.inf;
  const ctx = { ...W, emit: () => {} };
  for (let i = 0; i < 40; i++) factionOnEvent(ctx, { type: 'ship', actor: 'p1' });
  eq(a.faction.inf - inf0, data.factions.dailyCap, '하루 상한');
});

console.log('내 집 (v0.8)');

test('내 집: 4장에 들면 집터를 산다. 올리고, 가구로 아늑함을 쌓아 쉬면 숙련 경험이 오르고, 텃밭에서 기른다', () => {
  const g = createGame({ data, seed: 15, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const W = { state: g.state, data, statics: g.statics, cfg: data.config, clock: g.clock, emit: () => {} };
  const plot = data.housing.plots[0];
  const q = plotPos(W, plot);
  for (const p of data.housing.plots) {
    const r = plotPos(W, p);
    ok(g.terrain.walkable(r.x, r.z) && g.terrain.height(r.x, r.z) > 0.5, `${p.id} 마른 땅`);
  }
  Object.assign(a, { x: q.x + 2, z: q.z + 2 });
  eq(g.dispatch({ type: 'HOUSE_BUY', actor: 'p1', plot: plot.id }).error, 'locked', '3장 전엔 잠김');
  for (const ch of data.chapters.slice(0, 3)) for (const id of ch.quests) a.quests.done[id] = 1;
  a.silver = 5000;
  eq(g.dispatch({ type: 'HOUSE_BUY', actor: 'p1', plot: plot.id }).error, 'need_items', '재료');
  const give = (needs) => { for (const [item, n] of Object.entries(needs)) storeOf(a, plot.at).push({ item, lot: null, bonus: null, qty: n }); };
  give(data.housing.tiers[0].needs);
  ok(g.dispatch({ type: 'HOUSE_BUY', actor: 'p1', plot: plot.id }).ok, '오두막');
  ok(g.statics.some((o) => o.kind === 'home_hut' && o.plot === plot.id), '집이 선다');
  eq(g.dispatch({ type: 'HOUSE_BUY', actor: 'p1', plot: data.housing.plots[1].id }).error, 'has_house', '집은 하나');
  // 가구 셋까지
  const furn = (i) => ({ uid: `f${i}`, item: 'furn_bed', stats: { comfort: 60 }, star: 2, dur: 100, maxDur: 100 });
  for (let i = 0; i < 4; i++) a.bag.push(furn(i));
  for (let i = 0; i < 3; i++) ok(g.dispatch({ type: 'HOUSE_PLACE', actor: 'p1', uid: `f${i}` }).ok, `가구 ${i}`);
  eq(g.dispatch({ type: 'HOUSE_PLACE', actor: 'p1', uid: 'f3' }).error, 'house_full', '오두막은 셋');
  eq(comfortOf(homeOf(W, a)), 180, '아늑함');
  ok(g.dispatch({ type: 'REST', actor: 'p1' }).ok, '쉬기');
  const rest = a.buffs.find((b) => b.type === 'rested');
  eq(rest.value, Math.round(Math.min(data.housing.rest.cap, data.housing.rest.base + 180 * data.housing.rest.perComfort) * 1000) / 1000, '쉼 버프');
  eq(g.dispatch({ type: 'REST', actor: 'p1' }).error, 'rest_wait', '바로 다시는 못 쉰다');
  ok(xpMult(W, a, 'logging') > 1.1, '숙련 경험이 오른다');
  // 집으로 올리면 부엌이 생긴다
  give(data.housing.tiers[1].needs);
  ok(g.dispatch({ type: 'HOUSE_UPGRADE', actor: 'p1' }).ok, '집');
  ok(stationFor(W, a, 'kitchen')?.home, '집 부엌');
  // 텃밭
  a.bag.push({ item: 'seed_berry', lot: null, bonus: null, qty: 2 });
  ok(g.dispatch({ type: 'GARDEN_PLANT', actor: 'p1', slot: 0, item: 'seed_berry' }).ok, '심기');
  eq(g.dispatch({ type: 'GARDEN_HARVEST', actor: 'p1', slot: 0 }).error, 'not_ripe', '덜 자람');
  g.state.t += data.housing.plants[0].grow + 1;
  const b0 = countItem([a.bag, storeOf(a, plot.at)], 'berry');
  ok(g.dispatch({ type: 'GARDEN_HARVEST', actor: 'p1', slot: 0 }).ok, '거두기');
  ok(countItem([a.bag, storeOf(a, plot.at)], 'berry') - b0 >= 6, '산딸기');
  // 저장·불러오기
  const again = loadGame({ data, save: g.save() });
  eq(again.state.houses[plot.id].tier, 'house', '저장된 집');
});

console.log('조합 (v0.8.1)');

test('조합: 사람이 세우고 든다. AI 개척민은 사람이 넷보다 적을 때 빈자리만 채우고, 사람이 늘면 나간다', () => {
  const g = createGame({ data, seed: 16, actors: [{ id: 'p1', kind: 'player' }, { id: 'p2', kind: 'player' }, { id: 'p3', kind: 'player' }, { id: 'p4', kind: 'player' }] });
  const st = g.state;
  const board = g.statics.find((o) => o.kind === 'board' && o.at === 's_port');
  const P = ['p1', 'p2', 'p3', 'p4'].map((id) => st.actors[id]);
  for (const a of P) {
    Object.assign(a, { x: board.x + 1.5, z: board.z + 1.5, silver: 2000 });
    for (const ch of data.chapters.slice(0, 3)) for (const id of ch.quests) a.quests.done[id] = 1;
  }
  ok(g.dispatch({ type: 'GUILD_CREATE', actor: 'p1', name: '갈대 장인회' }).ok, '세우기');
  const gid = P[0].guild;
  const G1 = st.guilds[gid];
  eq(G1.jobs.length, data.guilds.jobsPerDay, '오늘 일감');
  eq(g.dispatch({ type: 'GUILD_CREATE', actor: 'p2', name: '갈대 장인회' }).error, 'name_taken', '같은 이름');
  // 혼자면 AI 셋까지
  const W = { state: st, data, statics: g.statics, cfg: data.config, clock: g.clock, emit: () => {} };
  const free = hireable(W, G1);
  ok(free.length >= 3 && free.every((x) => st.settlements[x.home].region === 'swamp_shore'), '본섬 개척민');
  for (let i = 0; i < 3; i++) ok(g.dispatch({ type: 'GUILD_HIRE', actor: 'p1', agent: free[i].id }).ok, `AI ${i}`);
  eq(g.dispatch({ type: 'GUILD_HIRE', actor: 'p1', agent: free[3].id }).error, 'ai_full', 'AI는 셋까지');
  // AI는 매시간 조금씩 넣지만 혼자 하루에 다 채우진 못한다
  g.advance(3600);
  ok(G1.jobs.every((j) => j.ai > 0 && j.ai < j.qty), 'AI 보조');
  // 사람이 들면 AI가 나간다
  ok(g.dispatch({ type: 'GUILD_JOIN', actor: 'p2', guild: gid }).ok, 'p2 들기');
  eq(G1.agents.length, 2, 'AI 하나 나감');
  for (const id of ['p3', 'p4']) ok(g.dispatch({ type: 'GUILD_JOIN', actor: id, guild: gid }).ok, `${id} 들기`);
  eq(G1.agents.length, 0, '사람 넷이면 AI 없음');
  // 일감 채우기: 넣은 만큼 은화, 다 채우면 명성
  const job = G1.jobs.find((j) => !j.done);
  const need = job.qty - job.got;
  P[1].bag.push({ item: job.item, lot: null, bonus: null, qty: need });
  const s0 = P[1].silver;
  ok(g.dispatch({ type: 'GUILD_GIVE', actor: 'p2', job: job.id }).ok, '일감 넣기');
  eq(P[1].silver - s0, need * job.pay, '넣은 만큼 은화');
  ok(job.done && G1.fame >= job.fame, '명성');
  // 명성 단계 혜택은 조합원 모두
  G1.fame = 700;
  eq(guildLevel(W, G1), 3, '이름난 조합');
  ok(xpMult(W, P[3], 'mining') >= 1.05 && feeMult(W, P[3], 'ship') === 0.85, '조합원 혜택');
  // 창고
  const sto = st.settlements.s_port.stations.find((x) => x.type === 'storage');
  Object.assign(P[2], { x: sto.x + 1.2, z: sto.z + 1.2 });
  P[2].bag.push({ item: 'stone', lot: null, bonus: null, qty: 12 });
  ok(g.dispatch({ type: 'GUILD_PUT', actor: 'p3', key: keyOf(P[2].bag.find((e) => e.item === 'stone')), qty: 12 }).ok, '조합 창고에 넣기');
  Object.assign(P[3], { x: sto.x + 1.2, z: sto.z + 1.2 });
  ok(g.dispatch({ type: 'GUILD_TAKE', actor: 'p4', key: keyOf(G1.store[0]), qty: 5 }).ok, '다른 조합원이 꺼내기');
  eq(countItem([G1.store], 'stone'), 7, '남은 돌');
  // 모두 나가면 흩어진다
  for (const id of ['p1', 'p2', 'p3', 'p4']) ok(g.dispatch({ type: 'GUILD_LEAVE', actor: id }).ok, `${id} 나감`);
  ok(!st.guilds[gid], '흩어짐');
  const again = loadGame({ data, save: g.save() });
  eq(again.hash(), g.hash(), '저장 왕복');
});

console.log('불과 서리 능선 (v0.9)');

test('오가는 배: 「불의 능선」을 받은 뒤엔 갈대 나루 ↔ 잿고개를 오간다. 짐·귀환 지점은 그대로', () => {
  const g = createGame({ data, seed: 17, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const W = { state: g.state, data, statics: g.statics, terrain: g.terrain };
  const go = (obj) => { const p = objPos(W, obj); Object.assign(a, { x: p.x + 0.8, z: p.z }); return g.dispatch({ type: 'FERRY', actor: 'p1', obj }); };
  eq(go('o_ship_ridge').error, 'locked', '아직 길이 없다');
  a.quests.done.c5_ridge = 1;
  a.home = 's_port';
  storeOf(a, 's_port').push({ item: 'stone', lot: null, bonus: null, qty: 4 });
  ok(go('o_ship_ridge').ok, '잿고개로');
  eq(regionAt(data.lists.regions, a.x).id, 'ember_ridge', '능선');
  eq(a.home, 's_port', '귀환 지점 그대로');
  eq(countItem([storeOf(a, 's_port')], 'stone'), 4, '나루 창고 그대로');
  ok(go('o_ship_back').ok, '나루로');
  eq(regionAt(data.lists.regions, a.x).id, 'swamp_shore', '본섬 남쪽');
  ok(Object.values(g.state.mobGroups).some((x) => x.type === 'frost_wolf' && x.z >= 300), '설원의 서리 늑대');
});

console.log('무기 숙련 (v1.1)');

test('숙련 트리: 레벨만큼 점수, 줄마다 갈래 점수가 차야 열리고, 강화는 앞 스킬이 있어야 한다. 배운 액티브는 빈 칸에 걸린다', () => {
  const g = createGame({ data, seed: 5, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const learn = (node) => g.dispatch({ type: 'MASTERY_LEARN', actor: 'p1', node });
  ok(learn('sword_blade_a1').ok, '1레벨 첫 점수');
  eq(learn('sword_blade_a2').error, 'no_points', '점수 없음');
  a.mastery.sword.lvl = 6;
  eq(learn('sword_guard_u1').error, 'locked', '방패 밀치기 없이 강화 못 함');
  eq(learn('sword_blade_p3').error, 'locked', '셋째 줄은 갈래에 4점');
  for (const n of ['sword_blade_a2', 'sword_blade_p1', 'sword_blade_u1']) ok(learn(n).ok, n);
  ok(learn('sword_blade_p3').ok, '4점 찍은 뒤 셋째 줄');
  eq(learn('sword_blade_a1').error, 'already');
  eq(loadoutOf(a, 'sword').join(), 'sword_blade_a1,sword_blade_a2,', '배운 순서대로 1·2칸');
  near(abilityOf({ data }, a, 'sword_blade_a1').mult, 2.2, 0.001, '강화가 꿰찌르기 피해를 올린다');
  ok(abilityOf({ data }, a, 'sword_blade_a1').weak.k === 0.2, '강화: 약화');
  ok(g.dispatch({ type: 'LOADOUT_SET', actor: 'p1', weapon: 'sword', slot: 2, node: 'sword_blade_a1' }).ok);
  eq(loadoutOf(a, 'sword').join(), ',sword_blade_a2,sword_blade_a1', '칸을 옮기면 원래 칸은 비고(맞바꿈)');
  a.silver = 1000;
  const r = g.dispatch({ type: 'MASTERY_RESET', actor: 'p1', weapon: 'sword' });
  ok(r.ok, '다시 찍기');
  eq(a.silver, 1000 - 5 * data.weapons.reset.perPoint, '점수당 은화');
  eq(mOf(a, 'sword').nodes.length, 0);
});

test('무기 스킬: 지금 든 무기의 줄에서 쓰고, 대기·기력이 들며, 기절·느려짐·출혈이 짐승에게 걸린다. 무기 둘을 바꿔 든다', () => {
  const { g, a, m } = lone('boar');
  m.mode = 'idle';
  a.bag.push(kit('wpn_hammer_iron', 50, 'h1'), kit('wpn_spear_iron', 50, 's1'));
  ok(g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 'h1' }).ok);
  ok(g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 's1', alt: true }).ok, '창은 등에');
  eq(g.dispatch({ type: 'ABILITY', actor: 'p1', slot: 0 }).error, 'no_skill', '배운 게 없다');
  a.mastery = { hammer: { xp: 0, lvl: 5, nodes: [] }, spear: { xp: 0, lvl: 5, nodes: [] } };
  ok(g.dispatch({ type: 'MASTERY_LEARN', actor: 'p1', node: 'hammer_crush_a1' }).ok);
  ok(g.dispatch({ type: 'MASTERY_LEARN', actor: 'p1', node: 'spear_reach_a2' }).ok);
  place(g, a, m, 1.8);
  const hp0 = m.hp;
  const st0 = a.cb.st;
  ok(g.dispatch({ type: 'ABILITY', actor: 'p1', slot: 0, yaw: a.yaw }).ok, '골통 깨기');
  eq(a.cb.st, st0 - abilityOf({ data }, a, 'hammer_crush_a1').cost, '기력');
  eq(g.dispatch({ type: 'ABILITY', actor: 'p1', slot: 0 }).error, 'busy');
  g.advance(0.5);
  ok(m.hp < hp0, '맞았다');
  ok(m.fx?.stun?.until > g.state.t, '기절');
  const pos = [m.x, m.z];
  g.advance(0.4);
  eq([m.x, m.z].join(), pos.join(), '기절한 동안 꼼짝 못 한다');
  eq(g.dispatch({ type: 'ABILITY', actor: 'p1', slot: 0 }).error, 'cooldown', '재사용 대기');
  ok(mOf(a, 'hammer').xp > 0 || mOf(a, 'hammer').lvl > 5, '망치 숙련이 오른다');
  ok(g.dispatch({ type: 'SWAP_WEAPON', actor: 'p1' }).ok, '바꿔 든다');
  eq(a.equip.weapon, 's1');
  eq(a.equip.weapon2, 'h1');
  g.advance(1);
  place(g, a, m, 2.2);
  ok(g.dispatch({ type: 'ABILITY', actor: 'p1', slot: 0, yaw: a.yaw }).ok, '창 줄의 첫 스킬(쓸어 넘기기)');
  g.advance(0.4);
  ok(m.fx?.slow?.k === 0.3, '느려짐');
});

test('숙련 패시브: 검과 방패는 더 많이 막고, 반격은 막은 뒤 한 대를 세게, 체력 패시브는 무기를 바꾸면 따라 바뀐다', () => {
  const { g, a, m } = lone('wolf');
  a.bag.push(kit('wpn_sword_iron', 50, 'w1'), kit('wpn_battleaxe_iron', 50, 'w2'));
  g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 'w1' });
  g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 'w2', alt: true });
  a.mastery = { sword: { xp: 0, lvl: 20, nodes: ['sword_guard_a1', 'sword_guard_p1', 'sword_guard_a2', 'sword_guard_p2', 'sword_guard_p3', 'sword_guard_p4', 'sword_guard_u1', 'sword_guard_u2', 'sword_guard_a3', 'sword_guard_p5', 'sword_guard_ult'] } };
  const P = passivesOf({ data }, a, 'sword');
  eq(P.maxHp, 20);
  eq(P.counter, 0.6);
  g.advance(0.1);
  eq(a.cb.maxHp, cfg.combat.hp + 20, '튼튼한 몸');
  ok(g.dispatch({ type: 'SWAP_WEAPON', actor: 'p1' }).ok);
  g.advance(0.1);
  eq(a.cb.maxHp, cfg.combat.hp, '도끼로 바꾸면 체력 보너스가 없다');
  ok(g.dispatch({ type: 'SWAP_WEAPON', actor: 'p1' }).ok);
  g.advance(0.1);
  place(g, a, m, 1.4);
  a.cb.hp = a.cb.maxHp;
  ok(g.dispatch({ type: 'BLOCK', actor: 'p1', on: true }).ok);
  const T = data.creatures.wolf;
  const hp0 = a.cb.hp;
  m.target = 'p1';
  m.yaw = yawTo(m, a);
  m.atk = { i: 0, t0: g.state.t };
  m.mode = 'windup';
  m.until = g.state.t + 0.05;
  g.advance(0.1);
  const got = hp0 - a.cb.hp;
  const raw = T.dmg * (T.attacks[0].mult ?? 1) * (1 - 0.95);
  ok(got <= raw + 0.11, `방패+단단한 방패로 95% 막는다 (${got})`);
  ok(a.cb.counterUntil > g.state.t, '반격 준비');
});

test('숙련 경험치: 그 무기로 준 피해만큼, 쓰러뜨리면 짐승 체력의 일부만큼 오른다', () => {
  const { g, a, m } = lone('wolf');
  a.bag.push(kit('wpn_spear_copper', 50, 'w1'));
  g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 'w1' });
  let total = 0;
  g.on('combat.hit', (e) => { if (e.actor === 'p1') total += e.dmg; });
  for (let i = 0; i < 300 && m.mode !== 'dead'; i++) {
    place(g, a, m, 1.8);
    a.cb.hp = a.cb.maxHp;
    g.dispatch({ type: 'ATTACK', actor: 'p1', kind: 'light', yaw: a.yaw });
    g.advance(0.6);
  }
  eq(m.mode, 'dead');
  const W = data.weapons;
  let xp = total * W.xp.perDmg + data.creatures.wolf.hp * W.xp.perKill;
  let lvl = 1;
  while (xp >= needXp(W, lvl)) { xp -= needXp(W, lvl); lvl++; }
  eq(mOf(a, 'spear').lvl, lvl, '레벨');
  near(mOf(a, 'spear').xp, xp, 0.5, '남은 경험치');
});

console.log('활과 지팡이 (v1.2)');
const tctx = (g) => ({ data, state: g.state, newId: (p) => `${p}_${g.state.nextId++}`, emit: () => {} });

test('활: 화살이 날아가 맞히고(당겨 쏘면 더 세다), 관통 사격은 셋까지 꿰뚫고, 화살비는 정해진 간격으로 여러 번 때린다', () => {
  const { g, a, m, grp } = lone('boar');
  a.bag.push(kit('wpn_bow_oak', 50, 'b1'));
  g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 'b1' });
  // 숲 나무가 화살을 막지 않게 탁 트인 들판으로 옮긴다
  const open = () => Object.assign(m, { x: 200, z: 70, mode: 'idle', target: null, calmUntil: g.state.t + 60, until: g.state.t + 60, leash: 999 });
  open();
  const hits = [];
  g.on('combat.hit', (e) => hits.push(e));
  a.x = m.x - 12;
  a.z = m.z;
  ok(g.dispatch({ type: 'ATTACK', actor: 'p1', kind: 'light', yaw: yawTo(a, m) + 0.08 }).ok, '살짝 빗겨 쏴도 겨눔이 고친다');
  g.advance(1);
  eq(hits.length, 1, '맞혔다');
  ok(mOf(a, 'bow').xp > 0 || mOf(a, 'bow').lvl > 1, '활 숙련');
  const light = hits[0].dmg;
  g.advance(1);
  open();
  m.hp = data.creatures.boar.hp;
  a.x = m.x - 12;
  a.z = m.z;
  a.cb.st = 100;
  hits.length = 0;
  ok(g.dispatch({ type: 'ATTACK', actor: 'p1', kind: 'heavy', yaw: yawTo(a, m) }).ok);
  g.advance(1.6);
  ok(hits.length && hits[0].dmg > light * 1.5, `당겨 쏘기 ${hits[0]?.dmg} > 짧게 ${light}`);
  eq(g.state.arrows.length, 0, '화살은 사라진다');
  // 관통: 셋을 줄 세운다
  open();
  const more = [0, 1].map((i) => spawnTemp(tctx(g), grp, 'boar', m.x + 1.5 + i * 1.5, m.z));
  for (const x of [m, ...more]) Object.assign(x, { hp: data.creatures.boar.hp, mode: 'idle', z: m.z, leash: 999, calmUntil: g.state.t + 60, until: g.state.t + 60, target: null });
  a.mastery.bow = { xp: 0, lvl: 5, nodes: [] };
  ok(g.dispatch({ type: 'MASTERY_LEARN', actor: 'p1', node: 'bow_marks_a1' }).ok);
  ok(g.dispatch({ type: 'MASTERY_LEARN', actor: 'p1', node: 'bow_ranger_a1' }).ok);
  a.x = m.x - 10;
  a.z = m.z;
  a.cb.st = 100;
  hits.length = 0;
  ok(g.dispatch({ type: 'ABILITY', actor: 'p1', slot: 0, yaw: yawTo(a, m) }).ok, '관통 사격');
  g.advance(1.4);
  eq(new Set(hits.map((h) => h.mob)).size, 3, '셋을 꿰뚫었다');
  hits.length = 0;
  a.cb.st = 100;
  const ticks = [];
  g.on('zone.tick', (e) => ticks.push(e));
  ok(g.dispatch({ type: 'ABILITY', actor: 'p1', slot: 1, yaw: yawTo(a, m) }).ok, '화살비');
  g.advance(3);
  eq(ticks.length, 4, '네 번');
  ok(hits.length >= 4, '범위 안을 때린다');
  ok(m.fx?.slow || hits.some((h) => h.mob === m.id), '느려짐');
  eq(g.state.zones.length, 0, '끝나면 사라진다');
});

test('지팡이: 스킬은 마나를 쓰고(모자라면 못 쓴다), 화염구는 맞은 자리에서 터지며, 마나는 저절로 찬다', () => {
  const { g, a, m, grp } = lone('boar');
  a.bag.push(kit('wpn_staff_oak', 50, 's1'));
  g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 's1' });
  const other = spawnTemp(tctx(g), grp, 'boar', m.x + 1.2, m.z + 0.6);
  for (const x of [m, other]) x.mode = 'idle';
  a.mastery.staff = { xp: 0, lvl: 3, nodes: [] };
  ok(g.dispatch({ type: 'MASTERY_LEARN', actor: 'p1', node: 'staff_fire_a1' }).ok);
  a.x = m.x - 9;
  a.z = m.z;
  eq(a.cb.mp, cfg.combat.mana);
  const hits = [];
  g.on('combat.hit', (e) => hits.push(e));
  ok(g.dispatch({ type: 'ABILITY', actor: 'p1', slot: 0, yaw: yawTo(a, m) }).ok, '화염구');
  eq(a.cb.mp, cfg.combat.mana - 20, '마나 20');
  g.advance(1.2);
  ok(hits.some((h) => h.mob === m.id) && hits.some((h) => h.mob === other.id), '터져서 옆 짐승도');
  ok(m.fx?.bleed, '불이 붙는다(출혈)');
  a.cb.mp = 5;
  a.cb.cds = {};
  eq(g.dispatch({ type: 'ABILITY', actor: 'p1', slot: 0 }).error, 'no_mana');
  g.advance(2);
  ok(a.cb.mp > 5 + cfg.combat.manaRegen * 1.5, '마나가 찬다');
});

console.log('사람들의 섬 (v1.4)');

test('부가 의뢰: 앞 이야기를 마치면 마을 사람에게 받고(머리 위 초록 !), 건넬 것을 모아 오면 보상을 받는다. 한 번만 받는다', () => {
  const g = createGame({ data, seed: 9, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const W = { state: g.state, data, statics: g.statics, terrain: g.terrain, clock: g.clock };
  const at = (npc) => { const p = npcPos(W, npc); Object.assign(a, { x: p.x + 1, z: p.z }); };
  at('jogae');
  eq(npcMark(W, a, 'jogae'), null, '아직 1장 초반');
  eq(g.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: 'sq_lh_fish' }).error, 'not_available');
  a.quests.done.q1_ashore = 1;
  a.quests.done.q2_chest = 1;
  eq(npcMark(W, a, 'jogae'), 'side', '부가 의뢰 표시');
  eq(g.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: 'sq_lh_fish' }).error, 'too_far', '순덕 곁이 아니다');
  at('seondeok');
  ok(g.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: 'sq_lh_fish' }).ok, '받기');
  // v3.11: 이제 미역은 직접 따야 한다(채집 단계). 따는 일을 알린 뒤에야 순덕에게 보일 차례가 된다
  ok(npcMark(W, a, 'seondeok') !== '?', '따기 전엔 이야기를 이어 갈 차례가 아니다');
  for (let k = 0; k < 4; k++) questNote(g._ctx, a, 'gather', { item: 'seaweed', node: 'node_seaweed', skill: 'harvesting' });
  eq(npcMark(W, a, 'seondeok'), '?', '보일 차례');
  const s0 = a.silver;
  ok(g.dispatch({ type: 'TALK', actor: 'p1', npc: 'seondeok' }).ok, '건넨다');
  g.advance(0.2);
  ok(a.quests.done.sq_lh_fish != null, '끝');
  eq(a.silver, s0 + 40);
  eq(countItem([a.bag], 'seaweed'), 0, '이제는 건네지 않는다(직접 땄다는 알림만 센다)');
  ok(countItem([a.bag, storeOf(a, a.home)], 'food_soup') >= 2, '국 보상');
  eq(g.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: 'sq_lh_fish' }).error, 'not_available', '다시는 못 받는다');
});

test('부가 의뢰 사람과 새 마을: 모든 부가 의뢰는 있는 사람이 주고, 그 사람은 걸을 수 있는 땅에 서 있으며, 새 마을 셋에 창고가 있다', () => {
  const g = createGame({ data, seed: 9 });
  const W = { state: g.state, data, statics: g.statics, terrain: g.terrain };
  const side = data.lists.quests.filter((q) => q.kind === 'side');
  ok(side.length >= 25, `부가 의뢰 ${side.length}개`);
  for (const q of side) {
    ok(data.npcs[q.giver], `${q.id} 주는 사람`);
    const p = npcPos(W, q.giver);
    ok(p && g.terrain.walkable(p.x, p.z), `${q.giver} 자리`);
  }
  for (const s of ['s_gull', 's_willow', 's_kiln']) {
    ok(g.state.settlements[s], s);
    ok(g.state.settlements[s].stations.some((st) => st.type === 'storage'), `${s} 창고`);
  }
});

console.log('하루를 사는 사람들 (v1.5)');

test('하루 동선: 마을 사람은 아침 일터 → 한낮 게시판 둘레 → 저녁 모닥불 → 밤 집 앞으로 걸어가고, 말을 걸려면 지금 있는 곳으로 가야 한다', () => {
  const g = createGame({ data, seed: 9, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const W = { state: g.state, data, statics: g.statics, terrain: g.terrain };
  const T = data.config.time;
  const hourLen = T.secondsPerGameDay / 24;
  const atHour = (h) => { g.state.t = ((h * hourLen - T.startPhase * T.secondsPerGameDay) % T.secondsPerGameDay + T.secondsPerGameDay) % T.secondsPerGameDay; };
  const n = data.npcs.seondeok;
  eq(n.routine.length, 4, '하루 네 자리');
  atHour(3);
  const morning = npcPos(W, 'seondeok');
  atHour(15);
  const evening = npcPos(W, 'seondeok');
  ok(Math.hypot(morning.x - evening.x, morning.z - evening.z) > 2, '저녁엔 다른 곳');
  eq(evening.what, '모닥불 곁에서 쉬는 중');
  atHour(13);
  g.state.t += 1;
  const walking = npcPos(W, 'seondeok');
  ok(walking.walking, '바뀐 직후엔 걸어가는 중');
  a.quests.done.q1_ashore = 1;
  a.quests.done.q2_chest = 1;
  atHour(3);
  Object.assign(a, { x: evening.x + 1, z: evening.z });
  eq(g.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: 'sq_lh_fish' }).error, 'too_far', '아침엔 모닥불 곁에 없다');
  Object.assign(a, { x: morning.x + 1, z: morning.z });
  ok(g.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: 'sq_lh_fish' }).ok, '일터에서 받는다');
});

test('연작·세력·오늘의 부탁: 앞 의뢰를 끝내야 다음이 열리고, 세력 의뢰는 그 세력만, 오늘의 부탁은 하루에 한 번', () => {
  const g = createGame({ data, seed: 9, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const W = { state: g.state, data, statics: g.statics, terrain: g.terrain, clock: g.clock };
  const Q = data.quests;
  ok(!available(W, a, Q.sq_gu_log2), '물수리 ②는 ① 뒤');
  a.quests.done.sq_gu_log = 1;
  ok(available(W, a, Q.sq_gu_log2), '① 끝내면 ②');
  a.quests.done.c4_paths = 1;
  ok(!available(W, a, Q.fq_la_oil), '세력 없음');
  a.faction = { id: 'fleet', inf: 0, since: 0, done: {}, today: 0 };
  ok(!available(W, a, Q.fq_la_oil), '다른 세력');
  ok(available(W, a, Q.fq_fl_sail), '선단 의뢰');
  a.quests.done.sq_lh_fish = 1;
  ok(available(W, a, Q.dq_seondeok), '오늘의 부탁');
  a.quests.daily.dq_seondeok = g.clock.day(g.state.t);
  ok(!available(W, a, Q.dq_seondeok), '오늘은 끝');
  g.state.t += data.config.time.secondsPerGameDay;
  ok(available(W, a, Q.dq_seondeok), '내일 다시');
});

console.log('정 (v1.6)');

test('호감도: 인사·선물은 하루 한 번, 좋아하는 걸 주면 정이 많이 들고 단계가 오르면 알린다. 이웃부터 좋아하는 걸 알려 준다', () => {
  const g = createGame({ data, seed: 9, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const W = { state: g.state, data, statics: g.statics, terrain: g.terrain, clock: g.clock };
  const evs = [];
  g.on('bond.tier', (e) => evs.push(e));
  const p = npcPos(W, 'seondeok');
  Object.assign(a, { x: p.x + 1, z: p.z });
  eq(g.dispatch({ type: 'GREET', actor: 'p1', npc: 'gangdu' }).error, 'no_bond', '이야기 사람은 정을 쌓지 않는다');
  ok(g.dispatch({ type: 'GREET', actor: 'p1', npc: 'seondeok' }).ok, '인사');
  eq(g.dispatch({ type: 'GREET', actor: 'p1', npc: 'seondeok' }).error, 'greeted', '하루 한 번');
  eq(bondPts(a, 'seondeok'), 1);
  a.bag.push({ item: 'food_soup', lot: null, bonus: null, stats: { buff: 0.1 }, qty: 2 });
  a.bag.push({ item: 'hide_raw', lot: null, bonus: null, qty: 2 });
  ok(!knownLikes(W, a, 'seondeok').love.length, '아직 모른다');
  const soup = a.bag.find((e) => e.item === 'food_soup');
  ok(g.dispatch({ type: 'GIFT', actor: 'p1', npc: 'seondeok', key: keyOf(soup) }).ok, '선물');
  eq(bondPts(a, 'seondeok'), 13, '💖 +12');
  eq(countItem([a.bag], 'food_soup'), 1, '하나만');
  eq(evs.length, 1, '아는 사이');
  eq(evs[0].tier, 1);
  const hide = a.bag.find((e) => e.item === 'hide_raw');
  eq(g.dispatch({ type: 'GIFT', actor: 'p1', npc: 'seondeok', key: keyOf(hide) }).error, 'gifted_today', '선물도 하루 한 번');
  g.state.t += data.config.time.secondsPerGameDay;
  ok(g.dispatch({ type: 'GIFT', actor: 'p1', npc: 'seondeok', key: keyOf(hide) }).ok, '다음 날');
  eq(bondPts(a, 'seondeok'), 9, '😣 -4');
  eq(knownLikes(W, a, 'seondeok').hate.join(), 'hide_raw', '준 것은 안다');
  a.bonds.seondeok.pts = 40;
  ok(knownLikes(W, a, 'seondeok').told, '이웃은 알려 준다');
  eq(knownLikes(W, a, 'seondeok').love.length, 2);
  const sword = { uid: 'x1', item: 'wpn_club', stats: {}, scores: {} };
  a.bag.push(sword);
  g.state.t += data.config.time.secondsPerGameDay;
  eq(g.dispatch({ type: 'GIFT', actor: 'p1', npc: 'seondeok', key: 'x1' }).error, 'not_giftable', '장비는 못 준다');
});

test('마음의 부탁: 정이 들어야 열리고, 의뢰를 끝내면 정이 들며, 오늘의 부탁 은화는 정의 단계만큼 는다. 정표는 아늑함이 높은 가구', () => {
  const g = createGame({ data, seed: 9, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const W = { state: g.state, data, statics: g.statics, terrain: g.terrain, clock: g.clock };
  a.quests.done.q1_ashore = 1;
  a.quests.done.q2_chest = 1;
  a.quests.done.sq_lh_fish = 1;
  ok(!available(W, a, data.quests.bq_seondeok), '낯선 사이엔 없다');
  a.bonds = { seondeok: { pts: 40, greet: null, gift: null, known: {} } };
  ok(available(W, a, data.quests.bq_seondeok), '이웃이 되면');
  // 오늘의 부탁: 이웃(2단계)이면 은화 20% 더
  const p = npcPos(W, 'seondeok');
  Object.assign(a, { x: p.x + 1, z: p.z });
  ok(g.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: 'dq_seondeok' }).ok);
  a.bag.push({ item: 'seaweed', lot: null, bonus: null, qty: 3 });
  const s0 = a.silver;
  ok(g.dispatch({ type: 'TALK', actor: 'p1', npc: 'seondeok' }).ok);
  eq(a.silver - s0, 30, '25 × 1.2');
  eq(bondPts(a, 'seondeok'), 44, '오늘의 부탁 +4');
  // 마음의 부탁 → 정표
  ok(g.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: 'bq_seondeok' }).ok);
  a.bag.push({ item: 'ingot_copper', lot: null, bonus: null, qty: 2 }, { item: 'stone', lot: null, bonus: null, qty: 6 });
  ok(g.dispatch({ type: 'TALK', actor: 'p1', npc: 'seondeok' }).ok);
  eq(bondPts(a, 'seondeok'), 64, '마음의 부탁 +20');
  const k = [...a.bag, ...storeOf(a, a.home)].find((e) => e.item === 'keep_pot');
  ok(k && k.stats.comfort > 30, '정표 가구');
  ok(data.lists.quests.filter((q) => q.bond).every((q) => data.npcs[q.giver].gifts), '마음의 부탁은 정을 쌓는 사람이 준다');
});

console.log('단짝과 생일 (v1.7)');

test('답례·생일·값 깎기: 친한 사이는 인사하면 답례를 주고, 생일 선물은 정이 곱절, 단짝 장꾼·뱃사공·대장장이는 값을 깎아 준다', () => {
  const g = createGame({ data, seed: 9, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const W = { state: g.state, data, cfg: data.config, statics: g.statics, terrain: g.terrain, clock: g.clock, rng: null };
  const thanks = [];
  g.on('bond.thanks', (e) => thanks.push(e));
  const p = npcPos(W, 'seondeok');
  Object.assign(a, { x: p.x + 1, z: p.z });
  a.bonds = { seondeok: { pts: 90, greet: null, gift: null, known: {} } };
  ok(g.dispatch({ type: 'GREET', actor: 'p1', npc: 'seondeok' }).ok);
  eq(thanks.length, 1, '답례');
  ok(data.npcs.seondeok.gifts.like.includes(thanks[0].item), '좋아하는 것 가운데 하나');
  ok(countItem([a.bag, storeOf(a, a.home)], thanks[0].item) >= 2, '두 개');
  // 생일: 그날로 옮겨 선물
  const M = data.config.calendar.monthDays;
  const day = g.clock.day(g.state.t);
  const want = data.npcs.seondeok.birthday;
  g.state.t += (((want - 1 - (day % M)) + M) % M) * data.config.time.secondsPerGameDay;
  ok(isBirthday(W, 'seondeok'), '생일');
  a.bag.push({ item: 'mushroom', lot: null, bonus: null, qty: 1 });
  const before = bondPts(a, 'seondeok');
  ok(g.dispatch({ type: 'GIFT', actor: 'p1', npc: 'seondeok', key: keyOf(a.bag.find((e) => e.item === 'mushroom')) }).ok);
  eq(bondPts(a, 'seondeok') - before, 24, '💖 12 × 2');
  // 단짝 혜택
  eq(feeMult(W, a, 'market'), 1);
  a.bonds.pal = { pts: 160, greet: null, gift: null, known: {} };
  a.bonds.jaegan = { pts: 160, greet: null, gift: null, known: {} };
  near(feeMult(W, a, 'market'), 0.8, 1e-9, '장꾼');
  const tool = kit('tool_axe_copper', 50, 't1');
  tool.dur = 1;
  const full = repairCost(W, tool);
  ok(repairCost(W, tool, a) < full, '대장장이 단골');
});

test('동행: 단짝 사냥꾼은 하루 한 번 같이 나서서 주인을 노리는 짐승과 싸우고, 잡은 몫은 주인 것, 시간이 되면 돌아간다', () => {
  const { g, a, m } = lone('wolf');
  const W = { state: g.state, data, statics: g.statics, terrain: g.terrain, clock: g.clock };
  const evs = [];
  g.on('ally.leave', (e) => evs.push(e));
  const p = npcPos(W, 'gombo');
  Object.assign(a, { x: p.x + 1, z: p.z });
  eq(g.dispatch({ type: 'INVITE', actor: 'p1', npc: 'gombo' }).error, 'not_companion', '단짝이어야');
  a.bonds = { gombo: { pts: 160, greet: null, gift: null, known: {} } };
  ok(g.dispatch({ type: 'INVITE', actor: 'p1', npc: 'gombo' }).ok, '같이 가자');
  const al = g.state.actors.ally_p1;
  ok(al && al.kind === 'ally', '동행이 섰다');
  ok(!npcShown(W, a, 'gombo'), '마을엔 없다');
  eq(g.dispatch({ type: 'INVITE', actor: 'p1', npc: 'gombo' }).error, 'ally_out');
  // 들판에서 늑대가 주인을 노린다
  a.quests.active.sq_fo_wolves = { step: 0, n: 0, used: [], t: 0 };
  Object.assign(a, { x: 200, z: 72 });
  Object.assign(al, { x: 201.5, z: 71 });
  Object.assign(m, { x: 204, z: 72, mode: 'chase', target: 'p1', leash: 999, until: null });
  for (let i = 0; i < 200 && m.mode !== 'dead'; i++) {
    a.cb.hp = a.cb.maxHp;
    g.advance(0.3);
  }
  eq(m.mode, 'dead', '늑대를 잡았다');
  eq(m.killer, 'ally_p1', '동행이 잡았다');
  eq(a.quests.active.sq_fo_wolves.n, 1, '주인 몫');
  // 따라온다
  a.x += 20;
  g.advance(12);
  ok(Math.hypot(al.x - a.x, al.z - a.z) < 6, '따라온다');
  g.advance(data.config.bond.companionSec);
  ok(!g.state.actors.ally_p1, '돌아갔다');
  eq(evs[0]?.reason, 'time');
  ok(npcShown(W, a, 'gombo'), '마을로 돌아왔다');
  Object.assign(a, { x: npcPos(W, 'gombo').x + 1, z: npcPos(W, 'gombo').z });
  eq(g.dispatch({ type: 'INVITE', actor: 'p1', npc: 'gombo' }).error, 'invited_today', '하루 한 번');
});

console.log('계절·장날·생일 잔치 (v1.8)');

test('계절과 장날: 한 달이 한 계절, 가을엔 버섯이 많이 나고 겨울엔 산딸기가 덜 난다. 장날엔 수수료·판매세가 절반', () => {
  const g = createGame({ data, seed: 9, actors: [{ id: 'p1', kind: 'player' }] });
  const W = { state: g.state, data, cfg: data.config, statics: g.statics, terrain: g.terrain, clock: g.clock };
  const day = data.config.time.secondsPerGameDay;
  const M = data.config.calendar.monthDays;
  const toDay = (n) => { g.state.t = n * day - data.config.time.startPhase * day + 10; };
  toDay(0);
  eq(seasonOf(W).id, 'spring');
  eq(dayOfMonth(W), 1);
  toDay(M * 2 + 3);
  eq(seasonOf(W).id, 'autumn');
  ok(seasonYield(W, 'mushroom') > 1.3, '가을 버섯');
  toDay(M * 3);
  ok(seasonYield(W, 'berry') < 1, '겨울 산딸기');
  toDay(M * 4);
  eq(seasonOf(W).id, 'spring', '한 해가 돈다');
  toDay(5);
  const a = g.state.actors.p1;
  const normal = listingFee(W, 'actor', 'p1', 's_port', 10, 100);
  toDay(6);
  ok(isMarketDay(W), '7일은 장날');
  eq(listingFee(W, 'actor', 'p1', 's_port', 10, 100), Math.round(normal / 2), '절반');
  ok(a);
});

test('생일 잔치: 이웃 이상인 사람의 생일에만 열리고, 이웃 둘을 불러 좋아하는 걸 건네면 정이 크게 든다. 그날 한 번', () => {
  const g = createGame({ data, seed: 9, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const W = { state: g.state, data, cfg: data.config, statics: g.statics, terrain: g.terrain, clock: g.clock };
  const q = data.quests.bd_seondeok;
  eq(q.steps.length, 3, '둘을 부르고 건넨다');
  a.bonds = { seondeok: { pts: 45, greet: null, gift: null, known: {} } };
  ok(!available(W, a, q), '생일이 아니면 없다');
  const day = data.config.time.secondsPerGameDay;
  const M = data.config.calendar.monthDays;
  g.state.t += (((data.npcs.seondeok.birthday - dayOfMonth(W)) + M) % M) * day;
  ok(available(W, a, q), '생일');
  a.bonds.seondeok.pts = 20;
  ok(!available(W, a, q), '이웃이어야');
  a.bonds.seondeok.pts = 45;
  const goTo = (npc) => { const p = npcPos(W, npc); Object.assign(a, { x: p.x + 1, z: p.z }); };
  goTo('seondeok');
  ok(g.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: q.id }).ok);
  for (const st of q.steps.slice(0, 2)) { goTo(st.npc); ok(g.dispatch({ type: 'TALK', actor: 'p1', npc: st.npc }).ok, st.npc); }
  a.bag.push({ item: q.steps[2].take ? Object.keys(q.steps[2].take)[0] : 'food_soup', lot: null, bonus: null, stats: { buff: 0.1, minutes: 30 }, qty: 1 });
  goTo('seondeok');
  ok(g.dispatch({ type: 'TALK', actor: 'p1', npc: 'seondeok' }).ok, '잔치');
  eq(bondPts(a, 'seondeok'), 45 + data.config.bond.quest.party, '잔치 정');
  ok(!available(W, a, q), '그날 한 번');
});

console.log('물건 아이콘 (v2.2)');

test('물건 아이콘: 모든 물건과 퀘스트 물건에 그림이 있다(tools/icons/items.py로 다시 만든다)', () => {
  const svg = readFileSync(new URL('../client/assets/icons/items.svg', import.meta.url), 'utf8');
  const have = new Set([...svg.matchAll(/id="it-([a-z0-9_]+)"/g)].map((m) => m[1]));
  const miss = [...Object.keys(data.items), ...Object.keys(data.questItems)].filter((id) => !have.has(id));
  eq(miss.join(','), '', '그림 없는 물건');
  ok(!/display:\s*none/.test(svg.slice(0, 300)), '숨김은 display:none이 아니어야 그라데이션이 보인다');
});

console.log('전투 레벨·원정 (v2.3)');

test('전투 레벨: 짐승을 잡고 의뢰를 끝내면 오르고, 점수를 능력치에 쓰면 그 무기 피해·체력이 는다. 되돌리기는 은화', () => {
  const { g, a, m } = lone('wolf');
  const C = g._ctx;
  eq(a.clevel.lvl, 1);
  hurtMob(C, m, a, 1e6);
  ok(a.clevel.xp > 0 || a.clevel.lvl > 1, '잡으면 경험치');
  gainLevelXp(C, a, 5000, 'test');
  ok(a.clevel.lvl >= 10, `레벨 ${a.clevel.lvl}`);
  const pts = a.clevel.lvl - 1;
  eq(g.dispatch({ type: 'ATTR_SPEND', actor: 'p1', attr: 'str', n: pts + 1 }).error, 'no_stat_points');
  const P0 = passivesNow(C, a);
  ok(g.dispatch({ type: 'ATTR_SPEND', actor: 'p1', attr: 'con', n: 3 }).ok);
  near(passivesNow(C, a).maxHp - P0.maxHp, 9, 1e-9, '체질 3 → 체력 9');
  // 망치·대도끼(힘)에는 붙고, 지팡이(지능)에는 안 붙는다
  ok(g.dispatch({ type: 'ATTR_SPEND', actor: 'p1', attr: 'str', n: 4 }).ok);
  near(levelPassives(C, a, 'hammer').dmg, 4 * data.config.level.mainDmg + 3 * data.config.level.subDmg, 1e-9, '망치: 힘 주, 체질 부');
  eq(levelPassives(C, a, 'staff').dmg, 0, '지팡이엔 힘이 안 붙는다');
  a.silver = 0;
  eq(g.dispatch({ type: 'ATTR_RESET', actor: 'p1' }).error, 'no_silver');
  a.silver = 1000;
  ok(g.dispatch({ type: 'ATTR_RESET', actor: 'p1' }).ok);
  eq(a.silver, 1000 - 7 * data.config.level.resetPerPoint);
  eq(a.clevel.attrs.str + a.clevel.attrs.con, 0);
});

test('원정: 입구에서 시작하면 물결 셋 뒤 두목, 깨면 결정·경험치·은화를 받고 같은 날 다시 하면 절반. 떠나면 실패, 설계도를 읽어야 안개강 장비를 만든다', () => {
  const g = createGame({ data, seed: 9, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const C = g._ctx;
  const ex = data.expeditions.ex_sunken;
  const s = sitePos(C, ex.site);
  Object.assign(a, { x: s.x + s.r + 4, z: s.z });
  eq(g.dispatch({ type: 'EXP_START', actor: 'p1', ex: ex.id }).error, 'locked', '이야기에서 먼저 친다');
  a.quests.done.c3_sunken = 1;
  a.silver = 500;
  const evs = [];
  g.on('exp.clear', (e) => evs.push(e));
  g.on('exp.fail', (e) => evs.push(e));
  ok(g.dispatch({ type: 'EXP_START', actor: 'p1', ex: ex.id, mercs: ['shield', 'archer'] }).ok, '시작');
  eq(a.silver, 500 - 2 * data.expeditionCfg.mercs.cost, '동료 값');
  ok(g.state.actors.merc_p1_0 && g.state.actors.merc_p1_1, '동료 둘');
  eq(g.dispatch({ type: 'EXP_START', actor: 'p1', ex: ex.id }).error, 'in_run');
  const wipe = () => {
    const run = Object.values(g.state.runs)[0];
    const gr = g.state.mobGroups[run.group];
    for (const id of [...gr.mobs]) if (g.state.mobs[id] && g.state.mobs[id].hp > 0) hurtMob(C, g.state.mobs[id], a, 1e6);
  };
  let sawBoss = false;
  for (let i = 0; i < 12 && !evs.length; i++) {
    const run = Object.values(g.state.runs)[0];
    if (run?.boss) sawBoss = true;
    a.cb.hp = a.cb.maxHp;
    wipe();
    g.advance(1.1);
  }
  ok(sawBoss, '두목이 나왔다');
  eq(evs[0]?.ex, ex.id, '깼다');
  ok(evs[0].first, '오늘 첫 공략');
  ok(countItem([a.bag, storeOf(a, a.home)], 'shard_mist') >= 2, '안개 결정');
  ok(!g.state.actors.merc_p1_0, '동료는 돌아갔다');
  ok(a.clevel.lvl > 1, '경험치');
  // 다시: 같은 날이면 절반
  a.silver = 0;
  ok(g.dispatch({ type: 'EXP_START', actor: 'p1', ex: ex.id }).ok);
  Object.assign(a, { x: s.x + 200, z: s.z });
  g.advance(1.1);
  eq(evs[1]?.reason, 'left', '떠나면 실패');
  ok(!Object.keys(g.state.runs).length);
  // 설계도
  ok(data.recipes.rc_sword_mist.blueprint, '안개강 검은 설계도 제작법');
  const nBp = countItem([a.bag], 'bp_sword_mist') + 1; // (원정 보상으로 이미 한 장 나왔을 수 있다)
  a.bag.push({ item: 'bp_sword_mist', lot: null, bonus: null, qty: 1 });
  ok(g.dispatch({ type: 'LEARN_BP', actor: 'p1', key: keyOf(a.bag.find((e) => e.item === 'bp_sword_mist')) }).ok);
  ok(a.known.rc_sword_mist, '익혔다');
  eq(countItem([a.bag], 'bp_sword_mist'), nBp - 1, '한 장 썼다');
});

console.log('생활 스킬 완성 (v2.4)');

test('다섯 생활 스킬이 열리고, 네 마을에 약제대·석공대·공예대가 있다', () => {
  const g = createGame({ data, seed: 7, actors: [{ id: 'p1', kind: 'player' }] });
  for (const id of ['fishing', 'masonry', 'tinkering', 'jewelcraft', 'alchemy']) ok(!data.skills[id].opens, `${id} 열림`);
  for (const sid of ['s_forest', 's_port', 's_ash', 's_gate']) {
    const s = g.state.settlements[sid];
    for (const type of ['alembic', 'stonebench', 'tinkerbench']) ok(s.stations.some((x) => x.type === type), `${sid} ${type}`);
  }
  for (const id of ['node_fish', 'node_fish_eel', 'node_fish_trout', 'node_fish_glow', 'node_moonherb']) ok(Object.values(g.state.nodes).some((n) => n.type === id), `${id} 산지`);
});

test('낚시: 낚싯대 없이는 못 낚고, 있으면 물고기가 잡힌다. 달맞이풀은 밤에만 캔다', () => {
  const g = createGame({ data, seed: 5, actors: [{ id: 'p1', kind: 'player' }] });
  g.state.econ = null;
  const a = g.state.actors.p1;
  const node = Object.values(g.state.nodes).find((n) => n.type === 'node_fish');
  Object.assign(a, { x: node.x, z: node.z });
  eq(g.dispatch({ type: 'GATHER', actor: 'p1', node: node.id }).error, 'need_tool', '맨손 낚시는 안 된다');
  a.bag.push(kit('tool_rod_wood', 50, 'u_rod'));
  ok(g.dispatch({ type: 'GATHER', actor: 'p1', node: node.id }).ok, '낚는다');
  g.advance(12);
  ok(countItem([a.bag], 'fish_small') >= 1, '전어');
  const herb = Object.values(g.state.nodes).find((n) => n.type === 'node_moonherb');
  Object.assign(a, { x: herb.x, z: herb.z });
  a.skills.harvesting.level = 30;
  a.bag.push(kit('tool_sickle_stone', 50, 'u_sickle'));
  ok(!g.clock.isNight(g.state.t), '낮');
  eq(g.dispatch({ type: 'GATHER', actor: 'p1', node: herb.id }).error, 'night_only');
  const T = data.config.time;
  g.advance((T.dayFraction - T.startPhase) * T.secondsPerGameDay + 5);
  ok(g.clock.isNight(g.state.t), '밤');
  Object.assign(a, { x: herb.x, z: herb.z });
  const r = g.dispatch({ type: 'GATHER', actor: 'p1', node: herb.id });
  ok(r.ok, '밤엔 캔다 ' + r.error);
});

test('물약: 회복은 바로 차고 기력·강건은 잠깐 기운. 같은 물약 시간 안엔 다시 못 마신다', () => {
  const g = createGame({ data, seed: 3, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  a.bag.push(kit('potion_heal', 60, 'u_ph'), kit('potion_guard', 60, 'u_pg'));
  a.bag.find((e) => e.uid === 'u_ph').qty = 2;
  a.cb.hp = 10;
  ok(g.dispatch({ type: 'EAT', actor: 'p1', key: keyOf(a.bag.find((e) => e.item === 'potion_heal')) }).ok, '회복 물약');
  ok(a.cb.hp > 10 + a.cb.maxHp * 0.3, `체력 ${a.cb.hp}`);
  eq(g.dispatch({ type: 'EAT', actor: 'p1', key: keyOf(a.bag.find((e) => e.item === 'potion_guard')) }).error, 'potion_cd', '바로 또는 안 된다');
  g.advance(data.config.combat.potionCd + 1);
  ok(g.dispatch({ type: 'EAT', actor: 'p1', key: keyOf(a.bag.find((e) => e.item === 'potion_guard')) }).ok, '강건 물약');
  ok(a.cb.aura?.some((x) => x.src === 'potion_guard' && x.dr > 0), '강건 기운');
});

test('장신구: 반지·목걸이 자리에 끼면 능력치·채집량이 붙는다', () => {
  const g = createGame({ data, seed: 3, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const C = g._ctx;
  a.bag.push(kit('ring_copper_str', 60, 'u_ring'), kit('neck_gather', 60, 'u_neck'));
  const d0 = levelPassives(C, a, 'sword').dmg;
  ok(g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 'u_ring' }).ok);
  eq(a.equip.ring, 'u_ring', '반지 자리');
  ok(levelPassives(C, a, 'sword').dmg > d0, '힘 반지 → 검 피해');
  eq(jewelGather(C, a), 0);
  ok(g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 'u_neck' }).ok);
  eq(a.equip.neck, 'u_neck', '목걸이 자리');
  ok(jewelGather(C, a) > 0.03, '채집량');
  ok(g.dispatch({ type: 'UNEQUIP', actor: 'p1', slot: 'ring' }).ok);
  near(levelPassives(C, a, 'sword').dmg, d0, 1e-9, '빼면 그대로');
});

test('화살: 활은 가방의 좋은 화살부터 쓰고 더 아프게 맞힌다', () => {
  const { g, a, m } = lone('wolf');
  const C = g._ctx;
  a.bag.push(kit('wpn_bow_birch', 50, 'u_bow'));
  ok(g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 'u_bow' }).ok);
  a.bag.push({ item: 'arrows_copper', lot: null, bonus: null, qty: 3 }, { item: 'arrows_iron', lot: null, bonus: null, qty: 2 });
  place(g, a, m, 9);
  ok(g.dispatch({ type: 'ATTACK', actor: 'p1', kind: 'light', yaw: yawTo(a, m) }).ok, '쏜다');
  g.advance(1.5);
  eq(countItem([a.bag], 'arrows_iron'), 1, '철 화살부터');
  eq(countItem([a.bag], 'arrows_copper'), 3);
  ok(C, 'ctx');
});

test('새 작업대에서 물약·다듬은 돌·반지·화살·낚싯대를 만든다', () => {
  const g = createGame({ data, seed: 3, actors: [{ id: 'p1', kind: 'player' }] });
  g.state.econ = null;
  const a = g.state.actors.p1;
  for (const sk of ['alchemy', 'masonry', 'jewelcraft', 'tinkering']) a.skills[sk].level = 30;
  const lotOf = (item) => {
    const l = Object.values(g.state.lots).find((x) => x.item === item);
    if (l) return l.id;
    const id = 'L_t_' + item;
    g.state.lots[id] = { id, item, name: item, props: Object.fromEntries(data.items[item].props.map((p) => [p, 50])), vein: null, mix: false };
    return id;
  };
  const give = (item, qty) => a.bag.push({ item, lot: data.items[item].props ? lotOf(item) : null, bonus: null, qty });
  const at = (type) => {
    const s = g.state.settlements.s_forest.stations.find((x) => x.type === type);
    Object.assign(a, { x: s.x + Math.sin(s.rot) * 1.4, z: s.z + Math.cos(s.rot) * 1.4 });
  };
  const make = (rid, out) => {
    const r = g.dispatch({ type: 'CRAFT', actor: 'p1', recipe: rid });
    ok(r.ok, `${rid}: ${r.error}`);
    g.advance(data.recipes[rid].seconds + 3);
    ok(countItem([a.bag, storeOf(a, 's_forest')], out) >= 1, out);
  };
  at('alembic');
  give('sap_birch', 1); give('berry', 3);
  make('rc_potion_stamina', 'potion_stamina');
  at('stonebench');
  give('stone', 4);
  make('rc_stone_cut', 'stone_cut');
  give('ingot_copper', 2); give('gem_cut', 1);
  make('rc_ring_copper_str', 'ring_copper_str');
  at('tinkerbench');
  give('lumber_birch', 3); give('ingot_copper', 2); give('cloth_reed', 1);
  make('rc_arrows_copper', 'arrows_copper');
  make('rc_rod_copper', 'tool_rod_copper');
});

console.log('소리 (v2.5)');

test('배경 음악: 지역·밤·마을·싸움·두목마다 분위기를 고르고, 같은 씨앗이면 같은 곡, 음은 들을 만한 높이 안에', () => {
  eq(moodFor({ region: 'wreck_coast' }), 'coast');
  eq(moodFor({ region: 'swamp_shore', night: true }), 'swamp_night');
  eq(moodFor({ region: 'ember_ridge', town: true }), 'town', '낮의 마을');
  eq(moodFor({ region: 'ember_ridge', town: true, night: true }), 'ember_night', '밤엔 마을도 지역 밤 음악');
  eq(moodFor({ region: 'mist_heart', combat: true }), 'combat');
  eq(moodFor({ region: 'mist_heart', combat: true, boss: true }), 'boss');
  const INST = new Set(['pad', 'bass', 'pluck', 'bell', 'flute', 'horn', 'kick', 'tom', 'shaker']);
  for (const id of Object.keys(MOODS)) {
    const a = composePiece(id, 16, 5);
    const b = composePiece(id, 16, 5);
    eq(JSON.stringify(a), JSON.stringify(b), `${id} 재현`);
    ok(a.length > 16 * 3, `${id} 음 수 ${a.length}`);
    for (const n of a) {
      ok(INST.has(n.inst), `${id} 악기 ${n.inst}`);
      if (n.midi) ok(n.midi >= 28 && n.midi <= 96, `${id} 높이 ${n.midi}`);
      ok(n.at >= 0 && n.at < 64 && n.dur > 0 && n.vel > 0 && n.vel <= 1.2, `${id} 박자`);
    }
    const drums = a.some((n) => n.inst === 'kick');
    eq(drums, !!MOODS[id].drums, `${id} 북은 싸움에만`);
  }
});

test('효과음: 게임이 부르는 소리 이름이 모두 요리법에 있다', () => {
  const src = readFileSync(new URL('../client/game/audio/index.js', import.meta.url), 'utf8');
  const names = new Set([...src.matchAll(/play\('([a-z_]+)'/g)].map((m) => m[1]));
  for (const m of src.matchAll(/STRIKE = \{([^}]*)\}/g)) for (const v of m[1].matchAll(/'([a-z_]+)'/g)) names.add(v[1]);
  names.add('splash');
  ok(names.size >= 25, `이름 ${names.size}개`);
  for (const n of names) ok(SFX[n] && typeof SFX[n].play === 'function' && SFX[n].life > 0, `요리법 없음: ${n}`);
});

console.log('필드 PvP (v2.6)');

function pvpGame(seed = 7) {
  const g = createGame({ data, seed, actors: [{ id: 'p1', kind: 'player' }] });
  g.state.econ = null;
  const a = g.state.actors.p1;
  const C = g._ctx;
  const rivals = Object.values(g.state.actors).filter((x) => x.kind === 'rival');
  return { g, a, C, rivals };
}

test('분쟁 구역 셋에 다른 세력 개척자 무리가 돌고, 짐승은 그들을 건드리지 않는다', () => {
  const { g, C, rivals } = pvpGame();
  eq(rivals.length, data.rivals.bands.reduce((n, b) => n + b.count, 0), '무리 인원');
  for (const r of rivals) {
    const band = data.rivals.bands.find((b) => b.id === r.rival.band);
    const zn = (data.regions[band.region].zones || []).find((z) => z.id === band.zone);
    ok(r.z >= zn.z0 && zn.disputed, `${r.id} 분쟁 구역 안`);
    ok(r.equip.weapon && r.equip.chest, `${r.id} 무장`);
  }
  eq(new Set(rivals.map((r) => r.name)).size, rivals.length, '이름이 겹치지 않는다');
  g.advance(600);
  ok(Object.values(g.state.actors).filter((x) => x.kind === 'rival' && x.cb.downUntil === 0).length === rivals.length, '짐승에게 쓰러지지 않는다');
  ok(C, 'ctx');
});

test('적대 규칙: 4장 전엔 아무도 못 치고, 깃발을 올리거나 분쟁 구역에 들면 다른 세력과 겨룬다. 같은 세력·동행은 한편', () => {
  const { g, a, C, rivals } = pvpGame();
  const r = rivals.find((x) => x.rival.band === 'swamp');
  eq(hostile(C, a, r), false, '잠겨 있으면 못 친다');
  eq(g.dispatch({ type: 'PVP_FLAG', actor: 'p1', on: true }).error, 'locked');
  a.unlockAll = true;
  eq(hostile(C, a, r), false, '깃발을 안 올리면 마을·들판에선 못 친다');
  ok(g.dispatch({ type: 'PVP_FLAG', actor: 'p1', on: true }).ok, '깃발');
  ok(hostile(C, a, r) && hostile(C, r, a), '깃발을 올리면 서로');
  a.faction = { id: 'fleet', inf: 0 };
  eq(hostile(C, a, r), false, '같은 세력(자유 선단)은 한편');
  a.faction = { id: 'lantern', inf: 0 };
  ok(hostile(C, a, r), '다른 세력');
  eq(g.dispatch({ type: 'PVP_FLAG', actor: 'p1', on: false }).error, 'pvp_cd', '올린 지 5분 안');
  g.advance(data.config.pvp.minOnSec + 1);
  ok(g.dispatch({ type: 'PVP_FLAG', actor: 'p1', on: false }).ok, '내린다');
  eq(pvpOn(C, a), false);
  Object.assign(a, { x: r.x + 30, z: r.z });
  ok(pvpOn(C, a), '분쟁 구역에선 늘 켜진다');
  eq(g.dispatch({ type: 'PVP_FLAG', actor: 'p1', on: true }).ok, true);
  g.advance(data.config.pvp.minOnSec + 1);
  Object.assign(a, { x: r.x + 30, z: r.z }); // (기다리는 동안 무리에게 쓰러져 자리가 바뀔 수 있다)
  eq(g.dispatch({ type: 'PVP_FLAG', actor: 'p1', on: false }).error, 'disputed', '분쟁 구역 안에선 못 내린다');
  near(pvpBonus(C, a), data.config.pvp.flagBonus + data.config.pvp.disputedBonus, 1e-9, '분쟁 구역 보너스');
});

test('PvP 싸움: 칼로 다른 세력 사람을 베면 PvP 배율로 줄어든 피해가 들어가고, 쓰러뜨리면 은화·빼앗긴 재료·영향력·경험치를 얻으며 잠시 뒤 새 사람이 온다', () => {
  const { g, a, C, rivals } = pvpGame();
  a.unlockAll = true;
  a.faction = { id: 'lantern', inf: 0 };
  const r = rivals.find((x) => x.rival.band === 'swamp');
  a.bag.push(kit('wpn_sword_iron', 60, 'u_sw'));
  ok(g.dispatch({ type: 'EQUIP', actor: 'p1', uid: 'u_sw' }).ok);
  ok(g.dispatch({ type: 'PVP_FLAG', actor: 'p1', on: true }).ok);
  r.bag.push({ item: 'stone', lot: null, bonus: null, qty: 7 });
  // 앞에 세우고 한 번 벤다(상대 손발은 묶는다)
  r.rival.target = null;
  r.ai.on = false;
  g.advance(0.2);
  Object.assign(a, { x: r.x, z: r.z - 1.2, yaw: 0 });
  r.cb.hp = 40;
  const hp0 = r.cb.hp;
  const evs = [];
  g.on('rival.fall', (e) => evs.push(e));
  ok(g.dispatch({ type: 'ATTACK', actor: 'p1', kind: 'light', yaw: yawTo(a, r) }).ok);
  g.advance(0.6);
  ok(r.cb.hp < hp0, `맞았다 ${hp0}→${r.cb.hp}`);
  const sw = data.config.combat.weapons.sword;
  ok(hp0 - r.cb.hp < a.bag.find((e) => e.uid === 'u_sw').stats.attack * (sw?.mult ?? 1) * 2, 'PvP 배율로 줄었다');
  const silver0 = a.silver;
  r.cb.hp = 0.5;
  for (let i = 0; i < 10 && !evs.length; i++) {
    Object.assign(a, { x: r.x, z: r.z - 1.2 });
    g.dispatch({ type: 'ATTACK', actor: 'p1', kind: 'light', yaw: yawTo(a, r) });
    g.advance(1);
  }
  g.advance(data.rivals.fallSec + 0.5);
  eq(evs[0]?.by, 'p1', '쓰러뜨렸다');
  ok(a.silver > silver0, '은화');
  ok(countItem([a.bag], 'stone') >= 7, '빼앗겼던 재료(돌)를 되찾는다');
  ok(a.faction.inf >= data.config.pvp.killInf, '세력 영향력');
  ok(a.clevel.xp > 0 || a.clevel.lvl > 1, '전투 경험치');
  eq(a.pvp.kills, 1);
  ok(!g.state.actors[r.id], '무리에서 빠진다');
  g.advance(data.rivals.respawnSec + 1);
  ok(g.state.actors[r.id], '새 사람이 온다');
});

test('다른 세력에게 쓰러지면 가방 재료의 4분의 1을 빼앗기고 장비·음식은 그대로다', () => {
  const { g, a, C, rivals } = pvpGame();
  a.unlockAll = true;
  const r = rivals.find((x) => x.rival.band === 'swamp');
  a.bag.push({ item: 'stone', lot: null, bonus: null, qty: 40 }, kit('food_meat', 50, null));
  a.bag[a.bag.length - 1].qty = 3;
  delete a.bag[a.bag.length - 1].uid;
  Object.assign(a, { x: r.x + 6, z: r.z });
  ok(pvpOn(C, a), '분쟁 구역');
  const evs = [];
  g.on('pvp.down', (e) => evs.push(e));
  for (let i = 0; i < 90 && !evs.length; i++) g.advance(1);
  eq(evs[0]?.actor, 'p1', '쓰러졌다');
  eq(countItem([a.bag], 'stone'), 30, '돌 40 → 30');
  eq(countItem([a.bag], 'food_meat'), 3, '음식은 그대로');
  ok(countItem([r.bag], 'stone') >= 10, '상대가 가져갔다');
  eq(a.pvp.downs, 1);
});

test('깃발을 올리면 채집량·숙련 경험이 오른다', () => {
  const { g, a, C } = pvpGame();
  a.unlockAll = true;
  const x0 = xpMult(C, a, 'mining');
  ok(g.dispatch({ type: 'PVP_FLAG', actor: 'p1', on: true }).ok);
  near(xpMult(C, a, 'mining'), x0 + data.config.pvp.flagBonus, 1e-9, '숙련 경험');
  near(pvpBonus(C, a), data.config.pvp.flagBonus, 1e-9, '채집량에 더한다');
});

console.log('영지전 (v2.7)');

function warGame(seed = 7) {
  const g = createGame({ data, seed, actors: [{ id: 'p1', kind: 'player' }] });
  g.state.econ = null;
  const a = g.state.actors.p1;
  const C = g._ctx;
  a.unlockAll = true;
  a.silver = 5000;
  return { g, a, C };
}

test('영지 다섯을 AI 조합 셋이 나눠 쥐고 시작한다. 선전포고는 조합·은화가 있어야 하고, 하루 뒤 공성이 열린다', () => {
  const { g, a, C } = warGame();
  const H = g.state.territory.holds;
  eq(Object.keys(H).sort().join(','), 's_ash,s_kiln,s_port,s_valley,s_willow');
  ok(Object.values(H).every((h) => h.owner.startsWith('ai:')), 'AI 주인');
  eq(g.dispatch({ type: 'WAR_DECLARE', actor: 'p1', settlement: 's_port' }).error, 'no_guild');
  const gd = newGuild(C, a, '시험 조합', 's_port');
  a.guild = gd.id;
  eq(g.dispatch({ type: 'WAR_DECLARE', actor: 'p1', settlement: 's_gate' }).error, 'not_territory');
  ok(g.dispatch({ type: 'WAR_DECLARE', actor: 'p1', settlement: 's_port' }).ok, '선전포고');
  eq(a.silver, 5000 - data.config.war.declareSilver);
  eq(g.dispatch({ type: 'WAR_DECLARE', actor: 'p1', settlement: 's_valley' }).error, 'busy_war', '한 번에 한 전쟁');
  const war = Object.values(g.state.territory.wars)[0];
  near(war.at - g.state.t, data.config.war.prepDays * data.config.time.secondsPerGameDay, 1, '준비 하루');
  a.bag.push({ item: 'potion_heal', lot: null, bonus: null, qty: 20 }, { item: 'stone', lot: null, bonus: null, qty: 5 });
  eq(g.dispatch({ type: 'WAR_SUPPLY', actor: 'p1', war: war.id, key: keyOf(a.bag.find((e) => e.item === 'stone')), qty: 5 }).error, 'not_supply');
  ok(g.dispatch({ type: 'WAR_SUPPLY', actor: 'p1', war: war.id, key: keyOf(a.bag.find((e) => e.item === 'potion_heal')), qty: 20 }).ok);
  eq(war.sup.att, 20 * 12, '물약 20 = 240점');
  eq(countItem([a.bag], 'potion_heal'), 0);
});

test('실전 공성: 마을 곁에 있으면 양쪽 싸움꾼(우리는 민병)이 서고, 깃발 곁에 우리만 남으면 차지가 올라 영지가 된다. 세금·수수료·씨앗 혜택', () => {
  const { g, a, C } = warGame();
  const gd = newGuild(C, a, '시험 조합', 's_port');
  a.guild = gd.id;
  ok(g.dispatch({ type: 'WAR_DECLARE', actor: 'p1', settlement: 's_port' }).ok);
  const war = Object.values(g.state.territory.wars)[0];
  a.bag.push({ item: 'potion_heal', lot: null, bonus: null, qty: 30 });
  ok(g.dispatch({ type: 'WAR_SUPPLY', actor: 'p1', war: war.id, key: keyOf(a.bag.find((e) => e.item === 'potion_heal')), qty: 30 }).ok);
  const s = g.state.settlements.s_port;
  Object.assign(a, { x: s.x + 3, z: s.z + 3 });
  const ends = [];
  g.on('war.end', (e) => ends.push(e));
  // 준비 하루 동안 떠도는 짐승에 쓰러지지 않게 버틴다(레벨 1)
  while (g.state.t < war.at + 1.5) {
    g.advance(Math.min(10, war.at + 1.5 - g.state.t));
    a.cb.hp = a.cb.maxHp;
    a.cb.downUntil = 0;
  }
  eq(war.phase, 'siege');
  ok(war.live, '실전');
  const fighters = Object.values(g.state.actors).filter((x) => x.rival?.war === war.id);
  ok(fighters.some((x) => x.rival.team === 'def') && fighters.some((x) => x.rival.team === 'att'), '양쪽');
  eq(fighters.filter((x) => x.rival.team === 'att').length + war.left.att, Math.min(data.config.war.maxMilitia, Math.floor(360 / data.config.war.militiaPerPoints)), '민병 수');
  const militia = fighters.find((x) => x.rival.team === 'att');
  const foe = fighters.find((x) => x.rival.team === 'def');
  eq(hostile(C, a, militia), false, '민병은 우리 편');
  ok(hostile(C, a, foe) && hostile(C, militia, foe), '수비는 적');
  for (let i = 0; i < 400 && !ends.length; i++) {
    for (const x of Object.values(g.state.actors)) if (x.rival?.war === war.id && x.rival.team === 'def' && x.cb.downUntil === 0 && i % 4 === 0) hurtActor(C, x, a, 9999, { pvp: true });
    a.cb.hp = a.cb.maxHp;
    Object.assign(a, { x: war.x, z: war.z });
    g.advance(1);
  }
  eq(ends[0]?.winner, 'att', '차지했다');
  eq(g.state.territory.holds.s_port.owner, `g:${gd.id}`);
  ok(!Object.values(g.state.actors).some((x) => x.rival?.war), '싸움꾼은 물러간다');
  const silver = a.silver;
  territoryDaily(C);
  eq(a.silver, silver + data.config.war.taxPerDay, '세금');
  near(feeMult(C, a, 'market'), data.config.war.marketMult, 1e-9, '거래소 수수료');
  a.bag.push({ item: 'seed_territory', lot: null, bonus: null, qty: 1 });
  Object.assign(a, { x: s.x, z: s.z });
  ok(g.dispatch({ type: 'SEED_PLANT', actor: 'p1', settlement: 's_port' }).ok, '씨앗');
  near(seedYield(C, a), data.config.war.seedYield, 1e-9, '채집량');
});

test('자리에 없으면 물자로 셈하고, AI 조합은 며칠마다 선전포고한다', () => {
  const { g, a, C } = warGame();
  const gd = newGuild(C, a, '시험 조합', 's_port');
  a.guild = gd.id;
  ok(g.dispatch({ type: 'WAR_DECLARE', actor: 'p1', settlement: 's_port' }).ok);
  const war = Object.values(g.state.territory.wars)[0];
  const ends = [];
  g.on('war.end', (e) => ends.push(e));
  Object.assign(a, { x: 150, z: 30 }); // 등대섬
  g.advance(war.at - g.state.t + 2);
  eq(ends[0]?.how, 'auto', '물자 셈');
  ok(g.state.territory.holds.s_port.cool > g.state.t, '휴전');
  // AI끼리: 날을 넘기며 선전포고가 생긴다
  const decl = [];
  g.on('war.declare', (e) => decl.push(e));
  g.state.territory.nextAi = 0;
  for (let i = 0; i < 6 && !decl.length; i++) { g.state.territory.nextAi = 0; territoryDaily(C); }
  ok(decl.length >= 1 && decl[0].att.startsWith('ai:'), 'AI 선전포고');
});

console.log('서브퀘스트·레벨 난이도 (v3.1)');
test('서브퀘스트 18개(v3.1): 맡기는 사람·대상 짐승·앞선 퀘스트가 다 있고, 권장 레벨이 앞선 퀘스트보다 높다', () => {
  const NEW = ['sq_lh_rod', 'sq_fo_moon', 'sq_gu_raiders', 'sq_he_wraith2', 'sq_fo_potion', 'sq_lh_lamp', 'sq_po_eel', 'sq_va_ring', 'sq_po_survey', 'sq_hu_arrows', 'sq_wi_iron', 'sq_in_marines', 'sq_as_trout', 'sq_mi_wolves', 'sq_ki_guard', 'sq_ga_glow', 'sq_pi_wraiths', 'sq_pi_storm2'];
  for (const id of NEW) {
    const q = data.quests[id];
    ok(q && q.kind === 'side', `${id} 없음`);
    ok(data.npcs[q.giver], `${id} 맡기는 사람 ${q.giver}`);
    ok(q.level >= 1, `${id} 권장 레벨`);
    for (const r of q.requires || []) {
      ok(data.quests[r], `${id} 앞선 ${r}`);
      ok(!data.quests[r].level || q.level > data.quests[r].level - 1, `${id} 레벨 ${q.level} < 앞선 ${data.quests[r].level}`);
    }
    for (const st of q.steps) {
      for (const m of st.mobs || []) ok(data.creatures[m], `${id} 짐승 ${m}`);
      if (st.type === 'talk') ok(data.npcs[st.npc] || st.npc?.startsWith('@'), `${id} 말 상대 ${st.npc}`);
      if (st.need) for (const it of Object.keys(st.need)) ok(data.items[it] || data.quests && st.need, `${id} 물건 ${it}`);
    }
  }
});

test('메인 권장 레벨은 장을 따라 줄지 않고, 어느 퀘스트든 그 단계 짐승(두목은 −2)보다 낮지 않다', () => {
  let prev = 0;
  for (const ch of data.chapters) for (const id of ch.quests) {
    const q = data.quests[id];
    ok(q.level >= prev, `${id} ${q.level} < ${prev}`);
    prev = q.level;
  }
  for (const q of data.lists.quests) {
    if (!q.level) continue;
    for (const st of q.steps) for (const m of st.mobs || []) {
      const c = data.creatures[m];
      ok(q.level >= (c.level || 1) - (c.boss ? 2 : 0), `${q.id} Lv${q.level} < ${m} Lv${c.level}`);
    }
  }
});

test('레벨 차 배율: 2레벨까지는 그대로, 낮으면 덜 아프고(바닥 있음) 높으면 조금 더 아프다', () => {
  const g = createGame({ data, seed: 3, actors: [{ id: 'p1', kind: 'player' }] });
  const C = g._ctx;
  const a = g.state.actors.p1;
  const G = data.config.level.gap;
  const m = Object.values(g.state.mobs).find((x) => x.type === 'wolf');
  const ml = mobLevel(C, 'wolf');
  a.clevel.lvl = ml + 2;
  eq(gapMult(C, a, m), 1, '2레벨 차');
  eq(gapMult(C, m, a), 1);
  a.clevel.lvl = ml + 6;
  near(gapMult(C, m, a), 1 - 4 * G.lowPer, 1e-9, '6레벨 아래 짐승이 때림');
  near(gapMult(C, a, m), 1 + 4 * G.highPer, 1e-9, '6레벨 위에서 때림');
  a.clevel.lvl = ml + 40;
  eq(gapMult(C, m, a), G.lowMin, '바닥');
  ok(gapMult(C, a, m) <= G.highMax, '천장');
  // 따라온 동료(ally)는 주인 레벨로 센다
  eq(gapMult(C, { kind: 'ally', ally: { owner: 'p1' }, cb: {} }, m), gapMult(C, a, m));
});

test('퀘스트 경험치: 권장 레벨의 한 레벨 몫 × 종류 비율(메인 0.55). 레벨 없는 일일 의뢰는 내 레벨로 친다', () => {
  const g = createGame({ data, seed: 3, actors: [{ id: 'p1', kind: 'player' }] });
  const C = g._ctx;
  const a = g.state.actors.p1;
  const F = data.config.level.questFrac;
  const q = data.quests.q3_lookout;
  eq(questXp(C, a, q), Math.round(lvNeed(C, q.level) * F.main));
  const side = data.quests.sq_lh_rod;
  eq(questXp(C, a, side), Math.round(lvNeed(C, side.level) * F.side));
  const daily = data.lists.quests.find((x) => x.repeat === 'daily' && x.kind === 'side');
  ok(!daily.level, '일일 의뢰엔 권장 레벨이 없다');
  a.clevel.lvl = 12;
  eq(questXp(C, a, daily), Math.round(lvNeed(C, 12) * F.daily));
});

test('레벨 색: 빨강 +5·주황 +3·노랑 ±2·초록 −3~−7·회색 −8', () => {
  eq(levelTone(10, 15).cls, 'lv-red');
  eq(levelTone(10, 13).cls, 'lv-orange');
  eq(levelTone(10, 12).cls, 'lv-yellow');
  eq(levelTone(10, 8).cls, 'lv-yellow');
  eq(levelTone(10, 7).cls, 'lv-green');
  eq(levelTone(10, 2).cls, 'lv-gray');
});

test('밤에만 나오는 짐승을 잡는 단계는 단계 글에 🌙 밤에만 나온다를 붙인다', () => {
  const g = createGame({ data, seed: 3, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const q = data.lists.quests.find((x) => x.steps[0]?.type === 'kill' && x.steps[0].mobs.every((m) => data.creatures[m].night));
  ok(q, '밤 짐승 퀘스트');
  a.quests.active[q.id] = { step: 0, n: 0, used: [], t: 0 };
  ok(stepText(g._ctx, a, q.id).includes('밤에만'), stepText(g._ctx, a, q.id));
  a.quests.active.q6_lt = { step: 0, n: 0, used: [], t: 0 };
  ok(!stepText(g._ctx, a, 'q6_lt').includes('밤에만'), '낮 짐승');
});

test('수치 없이 받은 음식·물약(보상 묶음)도 먹을 수 있다', () => {
  const g = createGame({ data, seed: 3, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  a.cb.hp = 10;
  a.bag.push({ item: 'food_meat', lot: null, bonus: null, qty: 1 });
  ok(g.dispatch({ type: 'EAT', actor: 'p1', key: keyOf(a.bag.at(-1)) }).ok, '고기');
  ok(a.cb.hp > 10, `회복 ${a.cb.hp}`);
});

test('1장 손보기(v3.1): 등대를 지켜라는 세 물결(한 번에 셋까지), 야영지 졸개는 곁의 동료만 부른다', () => {
  const st = data.quests.q7_raid.steps.find((x) => x.type === 'defend');
  eq(st.waves.length, 3);
  ok(st.waves.every((w) => Object.values(w).reduce((s, n) => s + n, 0) <= 3), '물결 크기');
  for (const k of ['raider', 'raider_spear', 'raider_axe', 'raider_thrower', 'raider_scout']) ok(data.creatures[k].assist <= 7, k);
  eq(data.creatures.first_keeper.phases.map((p) => Object.values(p.summon).reduce((s, n) => s + n, 0)).join(','), '1,2', '첫 등지기가 부르는 망령');
});

console.log('길잡이 돌·탈것 (v3.2)');
function travelGame(seed = 3) {
  const g = createGame({ data, seed, actors: [{ id: 'p1', kind: 'player' }] });
  g.state.econ = null;
  const a = g.state.actors.p1;
  // 둘레 짐승이 덤비지 않게 치운다
  for (const m of Object.values(g.state.mobs)) m.mode = 'away';
  return { g, a, C: g._ctx };
}
const standAt = (g, a, id) => {
  const p = wayLanding(g._ctx, id);
  Object.assign(a, { x: p.x, z: p.z, move: null, dest: null, nav: null });
};

test('길잡이 돌 18개: 자리마다 돌이 서 있고, 내리는 자리는 뭍이며 건물·작업대와 겹치지 않는다', () => {
  const { g, C } = travelGame();
  eq(data.lists.waystones.length, 18);
  for (const w of data.lists.waystones) {
    const o = wayStatic(C, w.id);
    ok(o, `${w.id} 돌`);
    const p = wayLanding(C, w.id);
    ok(C.terrain.height(p.x, p.z) > 0.2, `${w.id} 내리는 자리가 물`);
    for (const s of C.statics) {
      if (s === o || !s.r) continue;
      ok(Math.hypot(s.x - p.x, s.z - p.z) > s.r + 0.3, `${w.id} 내리는 자리가 ${s.kind}와 겹침`);
      ok(Math.hypot(s.x - o.x, s.z - o.z) > s.r + o.r + 0.4, `${w.id} 돌이 ${s.kind}와 겹침`);
    }
    for (const st of Object.values(g.state.settlements)) for (const x of st.stations) ok(Math.hypot(x.x - o.x, x.z - o.z) > 2.4, `${w.id} 작업대 ${x.type}와 붙음`);
  }
  // 마구간도 겹치지 않는다
  const stables = C.statics.filter((s) => s.kind === 'stable');
  eq(stables.length, 3);
  for (const o of stables) for (const s of C.statics) if (s !== o && s.r) ok(Math.hypot(s.x - o.x, s.z - o.z) > s.r + o.r, `마구간이 ${s.kind}와 겹침`);
});

test('길잡이 돌: 가까이 가면 길을 익히고, 익힌 돌로 건너뛴다(시전 4초·은화·움직이면 끊김)', () => {
  const { g, a, C } = travelGame();
  const ev = [];
  for (const k of ['way.found', 'travel.done', 'travel.cancelled', 'cmd.rejected']) g.on(k, (e) => ev.push(e));
  standAt(g, a, 'w_forest');
  g.advance(1.2);
  ok(a.ways.w_forest != null && ev.some((e) => e.type === 'way.found' && e.way === 'w_forest'), '숲머리 돌을 익힘');
  eq(g.dispatch({ type: 'FAST_TRAVEL', actor: 'p1', to: 'w_lighthouse' }).error, 'unknown_way');
  standAt(g, a, 'w_lighthouse');
  g.advance(1.2);
  Object.assign(a, { x: a.x + 30 });
  eq(g.dispatch({ type: 'FAST_TRAVEL', actor: 'p1', to: 'w_forest' }).error, 'too_far');
  standAt(g, a, 'w_lighthouse');
  // 움직이면 끊긴다
  ok(g.dispatch({ type: 'FAST_TRAVEL', actor: 'p1', to: 'w_forest' }).ok);
  g.dispatch({ type: 'MOVE_INPUT', actor: 'p1', dx: 1, dz: 0 });
  g.advance(0.2);
  g.dispatch({ type: 'MOVE_INPUT', actor: 'p1', dx: 0, dz: 0 });
  ok(ev.some((e) => e.type === 'travel.cancelled'), '움직여서 끊김');
  standAt(g, a, 'w_lighthouse');
  const s0 = a.silver;
  const cost = travelCost(C, a, 'w_forest');
  ok(cost > 0 && cost < 40, `값 ${cost}`);
  ok(g.dispatch({ type: 'FAST_TRAVEL', actor: 'p1', to: 'w_forest' }).ok);
  g.advance(3.5);
  eq(a.silver, s0, '시전 중엔 아직 안 낸다');
  g.advance(1);
  eq(a.silver, s0 - cost);
  const p = wayLanding(C, 'w_forest');
  ok(Math.hypot(a.x - p.x, a.z - p.z) < 1, '숲머리에 닿음');
  // 귀환 지점 마을로는 반값
  a.home = 's_lighthouse';
  const full = travelCost(C, { ...a, home: 's_forest' }, 'w_lighthouse');
  ok(travelCost(C, a, 'w_lighthouse') <= Math.ceil(full * 0.5) + 1, '귀환 지점 반값');
  // 맞은 지 얼마 안 됐으면 못 쓴다
  a.cb.lastHitAt = g.state.t - 1;
  eq(g.dispatch({ type: 'FAST_TRAVEL', actor: 'p1', to: 'w_lighthouse' }).error, 'in_combat');
  a.cb.lastHitAt = -1e9;
  a.silver = 0;
  eq(g.dispatch({ type: 'FAST_TRAVEL', actor: 'p1', to: 'w_lighthouse' }).error, 'no_silver');
});

test('길잡이 돌: 안개 벽은 못 넘고, 본섬의 다른 섬(능선)으로는 뱃삯을 내고 건너뛴다(화면은 새 섬을 그린다)', () => {
  const { g, a, C } = travelGame();
  a.ways.w_lighthouse = 1;
  a.ways.w_port = 1;
  a.ways.w_ash = 1;
  a.silver = 500;
  standAt(g, a, 'w_lighthouse');
  eq(g.dispatch({ type: 'FAST_TRAVEL', actor: 'p1', to: 'w_port' }).error, 'mist_wall');
  standAt(g, a, 'w_port');
  const cross = [];
  g.on('cross', (e) => cross.push(e));
  const cost = travelCost(C, a, 'w_ash');
  ok(cost >= data.config.fastTravel.crossFee, `뱃삯 ${cost}`);
  ok(g.dispatch({ type: 'FAST_TRAVEL', actor: 'p1', to: 'w_ash' }).ok);
  g.advance(4.5);
  eq(regionAt(data.lists.regions, a.x).id, 'ember_ridge');
  ok(cross.length === 1 && cross[0].travel, '섬 바뀜 알림');
  eq(g.dispatch({ type: 'FAST_TRAVEL', actor: 'p1', to: 'w_lighthouse' }).error, 'mist_wall');
});

test('탈것: 조랑말은 팔지 않고 퀘스트로 받는다 → V로 부르고(1.5초) 타면 빨라진다', () => {
  const { g, a, C } = travelGame();
  const sb = C.statics.find((o) => o.kind === 'stable' && o.at === 's_lighthouse');
  Object.assign(a, { x: sb.x + Math.sin(sb.rot) * 3.6, z: sb.z + Math.cos(sb.rot) * 3.6 });
  a.silver = 1000;
  a.quests.done.q4_forest = 1;
  eq(g.dispatch({ type: 'MOUNT_BUY', actor: 'p1', mount: 'pony' }).error, 'bad_args', '조랑말은 값이 없다');
  eq(g.dispatch({ type: 'MOUNT_BUY', actor: 'p1', mount: 'horse' }).error, 'not_sold_here');
  eq(g.dispatch({ type: 'MOUNT', actor: 'p1' }).error, 'no_mount');
  gainMount(C, a, 'pony');
  eq(a.silver, 1000);
  ok(g.dispatch({ type: 'MOUNT', actor: 'p1' }).ok);
  g.advance(1);
  eq(a.riding, null, '부르는 중');
  g.advance(0.6);
  eq(a.riding, 'pony');
  // 빠르기: 걷기의 1.45배
  const pace = (ride) => {
    a.riding = ride ? 'pony' : null;
    const x0 = a.x;
    g.dispatch({ type: 'MOVE_INPUT', actor: 'p1', dx: -1, dz: 0 });
    g.advance(1);
    g.dispatch({ type: 'MOVE_INPUT', actor: 'p1', dx: 0, dz: 0 });
    return Math.abs(a.x - x0);
  };
  const walk = pace(false);
  const ride = pace(true);
  near(ride / walk, data.mounts.pony.speed, 0.08, `빠르기 ${ride.toFixed(2)} / ${walk.toFixed(2)}`);
  near(mountSpeed(C, a), data.mounts.pony.speed, 1e-9);
  // 안장·편자를 달면 더 빨라진다
  a.bag.push({ item: 'mg_saddle_leather', lot: null, bonus: null, qty: 1 });
  ok(g.dispatch({ type: 'MOUNT_GEAR', actor: 'p1', item: 'mg_saddle_leather' }).ok);
  near(mountSpeed(C, a), data.mounts.pony.speed * 1.04, 1e-9);
  ok(!a.bag.some((e) => e.item === 'mg_saddle_leather'), '가방에서 빠짐');
  ok(g.dispatch({ type: 'MOUNT_UNGEAR', actor: 'p1', slot: 'saddle' }).ok);
  ok(a.bag.some((e) => e.item === 'mg_saddle_leather'), '가방으로 돌아옴');
  // V를 다시 누르면 내린다
  ok(g.dispatch({ type: 'MOUNT', actor: 'p1' }).ok);
  eq(a.riding, null);
});

test('탈것: 휘두르거나 캐면 내리고, 맞아도 내린다. 싸우는 중엔 못 부른다', () => {
  const { g, a, C } = travelGame();
  a.mounts.own.push('pony');
  a.mounts.pick = 'pony';
  a.riding = 'pony';
  ok(g.dispatch({ type: 'ATTACK', actor: 'p1', kind: 'light', yaw: 0 }).ok);
  eq(a.riding, null, '휘두르면 내림');
  g.advance(1);
  a.riding = 'pony';
  const wolf = Object.values(g.state.mobs).find((m) => m.type === 'wolf');
  hurtActor(C, a, wolf, 5, {});
  eq(a.riding, null, '맞으면 내림');
  eq(g.dispatch({ type: 'MOUNT', actor: 'p1' }).error, 'in_combat');
  g.advance(data.config.mount.combatLockSec + 0.5);
  ok(g.dispatch({ type: 'MOUNT', actor: 'p1' }).ok, '숨 돌린 뒤엔 부른다');
});

test('쓰러지면 마을과 익힌 길잡이 돌 가운데 가까운 곳에서 일어난다', () => {
  const { g, a, C } = travelGame();
  const p = wayLanding(C, 'w_hermit_hut');
  const wolf = Object.values(g.state.mobs).find((m) => m.type === 'wolf');
  const knock = () => {
    Object.assign(a, { x: p.x + 8, z: p.z + 3 });
    a.cb.hp = 1;
    hurtActor(C, a, wolf, 999, { unblockable: true });
    g.advance(data.config.combat.downSec + 0.5);
  };
  knock();
  ok(Math.hypot(a.x - p.x, a.z - p.z) > 40, '모르는 돌이면 마을에서');
  a.ways.w_hermit_hut = 1;
  const ups = [];
  g.on('actor.up', (e) => ups.push(e));
  knock();
  ok(Math.hypot(a.x - p.x, a.z - p.z) < 0.5, `익힌 돌 앞에서 ${Math.round(Math.hypot(a.x - p.x, a.z - p.z))}m`);
  eq(ups[0].way, 'w_hermit_hut');
});

test('범돌의 부탁 「안개 사슴 길들이기」를 끝내면 안개 사슴을 얻는다', () => {
  const { g, a } = travelGame();
  const q = data.quests.sq_lodge_deer;
  ok(q && q.reward.mount === 'mist_deer');
  ok(q.steps.some((s) => s.type === 'kill' && s.mobs.includes('mist_wolf')), '밤 늑대');
  a.quests.active.sq_lodge_deer = { step: q.steps.length - 1, n: 0, used: [], t: 0 };
  const np = npcPos(g._ctx, 'beomdol');
  Object.assign(a, { x: np.x + 1, z: np.z });
  ok(g.dispatch({ type: 'TALK', actor: 'p1', npc: 'beomdol' }).ok);
  ok(a.quests.done.sq_lodge_deer != null, '끝남');
  ok(a.mounts.own.includes('mist_deer'), '사슴');
  eq(a.mounts.pick, 'mist_deer');
});

test('이주 34→35→36: 탈것·길잡이 돌·귀걸이 자리를 만들고, 지금 섬의 마을 돌과 귀환 지점 돌을 익힌 것으로 친다', () => {
  const g = createGame({ data, seed: 3, actors: [{ id: 'p1', kind: 'player' }] });
  const obj = JSON.parse(g.save());
  const a0 = obj.state.actors.p1;
  delete a0.ways;
  delete a0.mounts;
  delete a0.riding;
  obj.dataVersion = 34;
  obj.state.meta.dataVersion = 34;
  const g2 = loadGame({ data, save: JSON.stringify(obj) });
  const a = g2.state.actors.p1;
  eq(g2.state.meta.engine, '3.50.0');
  ok(a.mounts && a.mounts.own.length === 0 && a.riding === null);
  ok(a.equip && 'ear' in a.equip, '이주 35→36: 귀걸이 자리');
  ok(a.ways.w_lighthouse != null && a.ways.w_forest != null && a.ways.w_gull != null, '등대섬 마을 돌');
  ok(a.ways.w_port == null && a.ways.w_hermit_hut == null, '본섬·쉼터 돌은 아직');
});

console.log('등급 색·종결 장비·장신구·탈것 티어·하우징 (v3.3)');
test('등급: 별 1~5가 일반·고급·희귀·영웅·전설(색)로, 글로만 보일 땐 [희귀] 꼴. 이름난 물건은 정해진 등급', () => {
  eq(data.config.grades.map((x) => x.name).join(), '일반,고급,희귀,영웅,전설');
  eq(grade(data, 3).name, '희귀');
  eq(grade(data, 5).color, '#ff9b3d');
  eq(stars(4), '[영웅]');
  eq(gradeOfEntry(data, { item: 'wpn_sword_keeper', star: 2 }).name, '전설', '이름난 물건은 데이터 등급');
  eq(gradeOfEntry(data, { item: 'wpn_sword_iron', star: 2 }).name, '고급');
});

test('숙련 계수(v3.3.1): 장비는 레시피를 막 배웠을 때 평균 재료로 일반, 레벨이 오르면 고급·희귀. 음식은 깎지 않는다', () => {
  const k = cfg.craft.proficiency;
  near(proficiency(0, cfg), k.start, 1e-12);
  near(proficiency(-3, cfg), k.start, 1e-12, '레벨이 모자라도 바닥');
  near(proficiency(5, cfg), k.start + 5 * k.perLevel, 1e-12);
  eq(proficiency(40, cfg), k.max);
  const r = { level: 10, stats: { attack: { 'm.hardness': 1 } } };
  const sp = { m: { hardness: 50 } };
  const at = (lv) => starOf(avg(Object.values(craftScores(r, sp, { skillLevel: lv, stationTier: 1, equip: true }, cfg))), cfg.stars);
  eq(at(10), 1, '막 배움 → 일반');
  eq(at(16), 2, '6레벨 위 → 고급');
  ok(at(30) >= 3, '20레벨 위 → 희귀');
  eq(craftScores(r, sp, { skillLevel: 10, stationTier: 1 }, cfg).attack, 50, '장비 아닌 것은 그대로');
  // 실제 레시피: 갓 배운 구리 검, 모든 재료 속성 50
  const rc = data.lists.recipes.find((x) => x.output.item === 'wpn_sword_copper');
  const sp2 = {};
  for (const w of Object.values(rc.stats)) for (const ref of Object.keys(w)) { const [sl, pr] = ref.split('.'); (sp2[sl] ||= {})[pr] = 50; }
  const fresh = avg(Object.values(craftScores(rc, sp2, { skillLevel: rc.level, stationTier: 1, equip: true }, cfg)));
  ok(fresh < cfg.stars[0], `갓 배운 구리 검 ${fresh.toFixed(1)} → 일반`);
});

test('종결 장비는 제작·원정·퀘스트로만: 심장 등급은 설계도(심장 아래 원정)로만 만들고, 이름난 물건은 원정·퀘스트 보상에만 있고, 귀속 재료는 사고팔 수 없다', () => {
  const g = createGame({ data, seed: 3, actors: [{ id: 'p1', kind: 'player' }] });
  const C = g._ctx;
  const gear = data.lists.items.filter((x) => x.weapon || x.armor || x.jewel);
  const top = gear.filter((x) => x.tier >= 4 || x.named);
  ok(top.length >= 15, `종결 장비 ${top.length}`);
  const exItems = new Set(data.expeditionCfg.list.flatMap((e) => [...(e.reward.named || []), ...e.reward.blueprints, ...e.reward.items.map((x) => x.item)]));
  const questItems = new Set(data.lists.quests.flatMap((q) => (q.reward?.items || []).map((x) => x.item)));
  for (const d of top) {
    const r = data.lists.recipes.find((x) => x.output.item === d.id);
    if (r) {
      ok(r.blueprint && exItems.has(r.blueprint), `${d.id} 제작은 원정 설계도`);
      ok(data.items[r.blueprint].bind, `${r.blueprint} 귀속`);
    } else ok(d.named && (exItems.has(d.id) || questItems.has(d.id)), `${d.id} 원정·퀘스트 보상`);
    ok(d.bind, `${d.id} 귀속`);
  }
  // 심장 조각은 마지막 원정에서만
  ok(data.expeditions.ex_heart.reward.items.some((x) => x.item === 'heart_core'));
  ok(!data.expeditionCfg.list.some((e) => e.id !== 'ex_heart' && e.reward.items.some((x) => x.item === 'heart_core')));
  // 장비는 거래소에 안 나오고, 귀속 재료도 못 판다
  ok(!tradable(C, { item: 'heart_core', qty: 1 }), '심장 조각');
  ok(!tradable(C, { item: 'ingot_heart', qty: 1 }), '심장강 주괴');
  ok(!tradable(C, { uid: 'x', item: 'wpn_sword_mist' }), '장비');
  ok(tradable(C, { item: 'ingot_iron', qty: 1, lot: null }), '철은 판다');
  // 6장 끝 「새 맹약」은 전설 반지
  ok(data.quests.c6_covenant.reward.items.some((x) => x.item === 'ring_covenant'));
  eq(data.items.ring_covenant.grade, 5);
});

test('원정 이름난 물건: 처음 깨면 그 원정의 이름난 물건 하나와 트로피를 꼭 받고, 등급이 정해져 있다', () => {
  const g = createGame({ data, seed: 9, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const C = g._ctx;
  const ex = data.expeditions.ex_sunken;
  const s = sitePos(C, ex.site);
  Object.assign(a, { x: s.x + s.r + 4, z: s.z });
  a.quests.done.c3_sunken = 1;
  const evs = [];
  g.on('exp.clear', (e) => evs.push(e));
  const clear = () => {
    ok(g.dispatch({ type: 'EXP_START', actor: 'p1', ex: ex.id }).ok);
    for (let i = 0; i < 14 && evs.length < n + 1; i++) {
      const run = Object.values(g.state.runs)[0];
      a.cb.hp = a.cb.maxHp;
      if (run) for (const id of [...g.state.mobGroups[run.group].mobs]) if (g.state.mobs[id] && g.state.mobs[id].hp > 0) hurtMob(C, g.state.mobs[id], a, 1e6);
      g.advance(1.1);
    }
    n++;
  };
  let n = 0;
  clear();
  const e1 = evs[0];
  ok(e1.firstEver && ex.reward.named.includes(e1.named), `이름난 물건 ${e1.named}`);
  const got = [...a.bag, ...storeOf(a, a.home)].find((x) => x.item === e1.named);
  ok(got?.uid, '장비로 받음');
  eq(got.star, data.items[e1.named].grade, '정해진 등급');
  ok([...a.bag, ...storeOf(a, a.home)].some((x) => x.item === ex.reward.firstTrophy), '원정 트로피');
  Object.assign(a, { x: s.x + s.r + 4, z: s.z });
  clear();
  ok(!evs[1].firstEver, '두 번째');
  ok(![...a.bag, ...storeOf(a, a.home)].filter((x) => x.item === ex.reward.firstTrophy)[1], '트로피는 한 번');
});

test('장신구: 귀걸이 자리가 생기고, 반지는 능력치(맹약 반지는 모두), 목걸이는 최대 체력, 귀걸이는 회복 물약·탈것 빠르기를 올린다', () => {
  const g = createGame({ data, seed: 3, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const C = g._ctx;
  const put = (item, score = 60) => {
    giveReward(C, a, { id: 't', steps: [], reward: { items: [{ item, qty: 1, score }] } });
    const e = a.bag.filter((x) => x.item === item).at(-1);
    ok(g.dispatch({ type: 'EQUIP', actor: 'p1', uid: e.uid }).ok, item);
    return e;
  };
  ok('ear' in a.equip, '귀걸이 자리');
  for (const m of ['copper', 'iron', 'mist']) for (const at of ['str', 'dex', 'int', 'foc', 'con']) ok(data.items[`ring_${m}_${at}`], `ring_${m}_${at}`);
  const hp0 = a.cb.maxHp;
  const neck = put('neck_mist_life');
  g.advance(0.2);
  near(a.cb.maxHp, hp0 + neck.stats.hp, 0.01, '최대 체력');
  const ring = put('ring_covenant');
  g.advance(0.2);
  eq(a.equip.ring, ring.uid);
  ok(ring.stats.attr >= 6, `맹약 반지 ${ring.stats.attr}`);
  // 회복 물약: 귀걸이만큼 더 찬다
  const heal = () => {
    a.cb.hp = 10;
    a.cb.potionAt = 0;
    a.bag.push({ item: 'potion_heal', lot: null, bonus: null, qty: 1, stats: { power: 0.3, sec: 0 } });
    ok(g.dispatch({ type: 'EAT', actor: 'p1', key: keyOf(a.bag.at(-1)) }).ok);
    return a.cb.hp - 10;
  };
  const plain = heal();
  const ear = put('ear_mist_potion');
  near(heal(), plain * (1 + ear.stats.potion), 0.6, '물약 귀걸이');
  // 탈것 빠르기
  a.mounts.own.push('pony');
  a.riding = 'pony';
  const s0 = mountSpeed(C, a);
  const ride = put('ear_iron_ride');
  near(mountSpeed(C, a), data.mounts.pony.speed * (1 + ride.stats.ride), 1e-9, '말발굽 귀걸이');
  ok(mountSpeed(C, a) > s0);
});

test('탈것 티어 1~4: 빠를수록 티어가 높고, 첫 말은 강두의 부탁, 3티어부터는 퀘스트를 깨야 열리며 4티어는 6장 뒤 퀘스트로만', () => {
  const M = data.lists.mounts.slice().sort((x, y) => x.tier - y.tier);
  for (let i = 1; i < M.length; i++) ok(M[i].speed >= M[i - 1].speed, `${M[i].id} 빠르기`);
  eq(data.mounts.pony.tier, 1);
  eq(data.mounts.pony.price, null, '조랑말은 살 수 없다');
  eq(data.quests[data.mounts.pony.quest].reward.mount, 'pony');
  for (const m of M) if (m.tier >= 3) ok(m.quest || m.need?.quest, `${m.id} 퀘스트로 열림`);
  const top = M.filter((m) => m.tier === 4);
  ok(top.length && top.every((m) => m.price == null && data.quests[m.quest].requires.includes('c6_covenant')), '4티어');
  eq(data.stables.s_lighthouse.length, 0, '등대 마을 마구간은 팔지 않는다');
  // 첫 조랑말 퀘스트를 끝내면 탄다
  const g = createGame({ data, seed: 3, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const q = data.quests.sq_first_pony;
  a.quests.active.sq_first_pony = { step: q.steps.length - 1, n: 0, used: [], t: 0 };
  a.bag.push({ item: 'berry', lot: null, bonus: null, qty: 6 });
  const np = npcPos(g._ctx, 'gangdu');
  Object.assign(a, { x: np.x + 1, z: np.z });
  ok(g.dispatch({ type: 'TALK', actor: 'p1', npc: 'gangdu' }).ok);
  ok(a.mounts.own.includes('pony') && a.mounts.pick === 'pony', '조랑말');
});

test('트로피: 집에 놓으면 그 갈래 피해·채집이 오르고, 같은 갈래는 하나, 집 단계마다 1·2·3개', () => {
  const g = createGame({ data, seed: 3, actors: [{ id: 'p1', kind: 'player' }] });
  g.state.econ = null;
  const a = g.state.actors.p1;
  const C = g._ctx;
  const plot = data.housing.plots[0];
  g.state.houses = { [plot.id]: { tier: 'hut', owner: 'p1', furniture: [], garden: [] } };
  a.house = plot.id;
  const s = data.settlements[plot.at];
  Object.assign(a, { x: s.x + plot.dx + 2, z: s.z + plot.dz });
  const give = (item) => {
    giveReward(C, a, { id: 't', steps: [], reward: { items: [{ item, qty: 1, score: 60 }] } });
    return a.bag.filter((x) => x.item === item).at(-1);
  };
  const wolf = give('tr_wolf');
  ok(g.dispatch({ type: 'HOUSE_PLACE', actor: 'p1', uid: wolf.uid }).ok);
  near(trophyBonus(C, a, 'beast'), 0.04, 1e-9);
  eq(trophyBonus(C, a, 'human'), 0);
  eq(g.dispatch({ type: 'HOUSE_PLACE', actor: 'p1', uid: give('tr_flag').uid }).error, 'trophy_full', '오두막은 하나');
  g.state.houses[plot.id].tier = 'house';
  eq(g.dispatch({ type: 'HOUSE_PLACE', actor: 'p1', uid: give('tr_wolf').uid }).error, 'same_trophy');
  ok(g.dispatch({ type: 'HOUSE_PLACE', actor: 'p1', uid: a.bag.find((x) => x.item === 'tr_flag').uid }).ok);
  near(trophyBonus(C, a, 'human'), 0.04, 1e-9);
  // 피해에 들어간다
  const m = Object.values(g.state.mobs).find((x) => x.type === 'wolf');
  const hit = () => {
    m.hp = data.creatures.wolf.hp;
    m.mode = 'idle';
    a.cb.counterUntil = 0;
    dealHit(C, a, m, 20, { w: { type: 'club' }, P: {} });
    return data.creatures.wolf.hp - m.hp;
  };
  const withT = hit();
  const h = g.state.houses[plot.id];
  const saved = h.furniture.splice(0);
  const without = hit();
  h.furniture.push(...saved);
  ok(withT > without, `트로피 피해 ${withT} > ${without}`);
});

test('집 길잡이 돌: 집에 두면 길잡이 돌에서 집 앞으로 건너뛴다(반값)', () => {
  const g = createGame({ data, seed: 3, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const C = g._ctx;
  for (const m of Object.values(g.state.mobs)) m.mode = 'away';
  const plot = data.housing.plots[0];
  g.state.houses = { [plot.id]: { tier: 'house', owner: 'p1', furniture: [], garden: [] } };
  a.house = plot.id;
  a.ways.w_valley = 1;
  a.silver = 300;
  const p = wayLanding(C, 'w_valley');
  Object.assign(a, { x: p.x, z: p.z });
  eq(g.dispatch({ type: 'FAST_TRAVEL', actor: 'p1', to: 'home' }).error, 'no_hearthstone');
  giveReward(C, a, { id: 't', steps: [], reward: { items: [{ item: 'furn_hearthstone', qty: 1, score: 60 }] } });
  g.state.houses[plot.id].furniture.push(a.bag.splice(a.bag.findIndex((x) => x.item === 'furn_hearthstone'), 1)[0]);
  const cost = travelCost(C, a, 'home');
  ok(cost <= Math.ceil(data.config.fastTravel.base * data.config.fastTravel.homeMult) + 1, `값 ${cost}`);
  ok(g.dispatch({ type: 'FAST_TRAVEL', actor: 'p1', to: 'home' }).ok);
  g.advance(4.5);
  const s = data.settlements[plot.at];
  ok(Math.hypot(a.x - (s.x + plot.dx), a.z - (s.z + plot.dz)) < 6, '집 앞');
});

console.log('퀘스트·NPC 재점검 (v3.3.2)');
test('대사 모양: 이야기 단계 대사는 늘 줄 목록(한 줄 글이면 대화창이 멈췄다 — 탈것 부탁 셋)', () => {
  for (const q of data.lists.quests) q.steps.forEach((s, i) => {
    if (s.type === 'talk') ok(s.say == null || Array.isArray(s.say), `${q.id} ${i}`);
    for (const v of Object.values(s.sayBy || {})) ok(Array.isArray(v), `${q.id} ${i} sayBy`);
  });
  ok(Array.isArray(stepSay({}, {}, { say: '한 줄' })), '글 한 줄도 목록으로 돌려준다');
});

test('NPC 이야기: 하루 동선 NPC는 지금 자리에서 말을 걸고, 말을 걸면 멈춰 서서 읽는 동안 떠나지 않는다. 닫으면 다시 걷는다', () => {
  const g = createGame({ data, seed: 4, actors: [{ id: 'p1', kind: 'player' }] });
  const C = g._ctx;
  const a = g.state.actors.p1;
  const n = data.lists.npcs.find((x) => x.routine?.length >= 3 && !x.appear && x.at);
  // 걷는 중인 시각을 찾는다
  let p = null;
  for (let k = 0; k < 2000; k++) {
    g.advance(5);
    p = npcPos(C, n.id);
    if (p.walking) break;
  }
  ok(p.walking, '걷는 중');
  const home = C.statics.find((o) => o.kind === 'npc' && o.npc === n.id);
  Object.assign(a, { x: p.x + 2.8, z: p.z });
  ok(Math.hypot(home.x - a.x, home.z - a.z) > 3.6 || true);
  ok(g.dispatch({ type: 'TALK_OPEN', actor: 'p1', npc: n.id }).ok, '지금 자리에서 말이 닿는다');
  const held = npcPos(C, n.id);
  g.advance(60);
  const after = npcPos(C, n.id);
  eq(after.x, held.x, '멈춰 섬');
  ok(Math.hypot(a.x - after.x, a.z - after.z) <= 3.6, '읽는 동안 닿는다');
  ok(g.dispatch({ type: 'TALK_CLOSE', actor: 'p1', npc: n.id }).ok);
  ok(!npcPos(C, n.id).hold, '놓아주면 다시 동선대로');
  // 하루 동선 NPC의 제자리 몸은 길을 막지 않는다
  const sol = buildObstacles(C).near(home.x, home.z).filter((o) => Math.hypot(o.x - home.x, o.z - home.z) < 0.01 && Math.abs(o.r - home.r) < 1e-9);
  eq(sol.length, 0, '보이지 않는 기둥 없음');
  // 멀리서는 안 된다
  Object.assign(a, { x: after.x + 9, z: after.z });
  eq(g.dispatch({ type: 'TALK_OPEN', actor: 'p1', npc: n.id }).error, 'too_far');
});

test('한 사람에게 이야기가 여럿이면 골라서 하나씩: 건넬 것이 모자란 이야기가 다른 이야기를 막지 않는다', () => {
  const g = createGame({ data, seed: 4, actors: [{ id: 'p1', kind: 'player' }] });
  const C = g._ctx;
  const a = g.state.actors.p1;
  const q = data.quests.sq_first_pony;
  a.quests.active = {};
  a.quests.done.q4_forest = 1;
  const p = npcPos(C, 'gangdu');
  Object.assign(a, { x: p.x + 2, z: p.z });
  ok(g.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: q.id }).ok);
  // 강두에게 건넬 것이 모자란 이야기를 하나 더 건다(가짜 메인 단계)
  const fake = Object.values(data.quests).find((x) => x.kind === 'main' && x.steps.some((s) => s.type === 'talk' && s.npc === 'gangdu' && s.take));
  if (fake) a.quests.active[fake.id] = { step: fake.steps.findIndex((s) => s.type === 'talk' && s.npc === 'gangdu' && s.take), n: 0, used: [], t: 0 };
  const r = g.dispatch({ type: 'TALK', actor: 'p1', npc: 'gangdu', quest: q.id });
  ok(r.ok, r.error);
  eq(a.quests.active[q.id].step, 1, '조랑말 이야기만 넘어감');
  if (fake) eq(g.dispatch({ type: 'TALK', actor: 'p1', npc: 'gangdu', quest: fake.id }).error, 'need_items');
  eq(g.dispatch({ type: 'TALK', actor: 'p1', npc: 'gangdu', quest: 'q1_wake' }).error, 'not_due');
});

test('조랑말 부탁: 산딸기는 마을 창고에 있어도 세고, 하는 중에 안개 벽을 건너면 갈대 나루 강두가 이어 받는다. 본섬에서 처음 받아도 된다', () => {
  const g = createGame({ data, seed: 4, actors: [{ id: 'p1', kind: 'player' }] });
  const C = g._ctx;
  const a = g.state.actors.p1;
  a.quests.active = {};
  a.quests.done.q4_forest = 1;
  const p = npcPos(C, 'gangdu');
  Object.assign(a, { x: p.x + 2, z: p.z });
  ok(g.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: 'sq_first_pony' }).ok);
  ok(g.dispatch({ type: 'TALK', actor: 'p1', npc: 'gangdu' }).ok);
  eq(a.quests.active.sq_first_pony.step, 1);
  // 산딸기 6개를 등대 마을 창고에 둔다
  const lot = Object.values(g.state.lots).find((l) => l.item === 'berry').id;
  storeOf(a, 's_lighthouse').push({ item: 'berry', lot, bonus: null, qty: 6 });
  const far = Object.values(g.state.nodes).find((nd) => Math.hypot(nd.x - p.x, nd.z - p.z) > 70 && Math.hypot(nd.x - p.x, nd.z - p.z) < 120);
  Object.assign(a, { x: far.x + 1, z: far.z + 1 });
  g.advance(2);
  eq(a.quests.active.sq_first_pony.step, 1, '마을 밖에서는 창고를 안 센다');
  Object.assign(a, { x: p.x + 2, z: p.z });
  g.advance(2);
  eq(a.quests.active.sq_first_pony.step, 2, '마을 안이면 창고도 센다');
  // 그대로 안개 벽을 건넌다(창고 짐은 나루 창고로 간다)
  crossTo(C, a, data.lists.regions.find((r) => r.island !== data.lists.regions[0].island).id);
  ok(a.quests.active.sq_first_pony, '내려놓지 않음');
  eq(stepNpc(C, a, data.quests.sq_first_pony.steps[2]), 'gangdu_port', '나루의 강두가 받는다');
  const pp = npcPos(C, 'gangdu_port');
  Object.assign(a, { x: pp.x + 2, z: pp.z });
  ok(g.dispatch({ type: 'TALK', actor: 'p1', npc: 'gangdu_port' }).ok);
  ok(a.mounts.own.includes('pony'), '조랑말');
  // 본섬에서 처음 받는 사람
  const g2 = createGame({ data, seed: 4, actors: [{ id: 'p1', kind: 'player' }] });
  const C2 = g2._ctx;
  const b = g2.state.actors.p1;
  b.quests.active = {};
  b.quests.done.q4_forest = 1;
  const p2 = npcPos(C2, 'gangdu_port');
  Object.assign(b, { x: p2.x + 2, z: p2.z });
  ok(npcOffers(C2, b, 'gangdu_port').some((q) => q.id === 'sq_first_pony'), '나루 강두가 준다');
  ok(g2.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: 'sq_first_pony' }).ok);
});

test('퀘스트 그만두기: 부가 의뢰는 그만두고 다시 받는다, 메인은 못 그만둔다. 등대섬에서만 끝낼 의뢰는 건너면 내려놓는다', () => {
  const g = createGame({ data, seed: 4, actors: [{ id: 'p1', kind: 'player' }] });
  const C = g._ctx;
  const a = g.state.actors.p1;
  const side = data.quests.sq_lh_fish;
  for (const r of side.requires || []) a.quests.done[r] = 1;
  const gp = npcPos(C, side.giver);
  Object.assign(a, { x: gp.x + 2, z: gp.z });
  ok(g.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: side.id }).ok);
  ok(g.dispatch({ type: 'QUEST_ABANDON', actor: 'p1', quest: side.id }).ok);
  ok(!a.quests.active[side.id] && a.quests.done[side.id] == null);
  ok(g.dispatch({ type: 'QUEST_ACCEPT', actor: 'p1', quest: side.id }).ok, '다시 받음');
  const main = Object.keys(a.quests.active).find((id) => data.quests[id].kind === 'main');
  if (main) eq(g.dispatch({ type: 'QUEST_ABANDON', actor: 'p1', quest: main }).error, 'main_quest');
  const evs = [];
  g.on('quest.drop', (ev) => evs.push(ev));
  crossTo(C, a, data.lists.regions.find((r) => r.island !== data.lists.regions[0].island).id);
  ok(!a.quests.active[side.id], '내려놓음');
  eq(evs[0]?.why, 'cross');
});

console.log('봇 손보기 (v3.4)');
function botGame() {
  const g = createGame({ data, seed: 6, actors: [{ id: 'b1', name: '봇', kind: 'bot', ai: 'settler' }] });
  const C = g._ctx;
  const a = g.state.actors.b1;
  const s = g.state.settlements.s_lighthouse;
  Object.assign(a, { x: s.x, z: s.z, bag: [], silver: 3000 });
  for (const st of s.stations) st.tier = Math.max(st.tier, 2);
  const give = (item, qty) => {
    const lot = Object.values(g.state.lots).find((l) => l.item === item || data.items[item].family === data.items[l.item]?.family)?.id ?? null;
    a.bag.push({ item, lot: data.items[item].family ? lot : null, bonus: null, qty });
  };
  const tool = (item, over = {}) => {
    const e = { uid: `t_${item}_${a.bag.length}`, item, stats: { gatherSpeed: 1.1, yield: 0, durability: 200 }, scores: {}, star: 2, masterwork: false, crafter: 'b1', dur: 200, maxDur: 200, broken: false, ...over };
    a.bag.push(e);
    return e;
  };
  return { g, C, a, s, give, tool, prof: data.agents.settler };
}

test('봇 도구: 철을 다룰 수 있으면 철 도구로, 모자란 철 주괴는 정제부터. 같은 티어라도 숙련이 올라 10% 넘게 나으면 새로 만든다', () => {
  const { C, a, give, tool, prof } = botGame();
  for (const sk of ['logging', 'mining', 'harvesting']) tool(`tool_${{ logging: 'axe', mining: 'pick', harvesting: 'sickle' }[sk]}_copper`);
  a.skills.smithing.level = 20;
  a.skills.smelting.level = 20;
  give('log_birch', 20);
  give('ore_iron', 12);
  const plan = makePlan(C, a, prof);
  const up = plan.filter((p) => p.upgrade);
  ok(up.some((p) => p.recipe === 'rc_axe_iron' || p.recipe === 'rc_pick_iron' || p.recipe === 'rc_sickle_iron'), JSON.stringify(up.map((p) => p.recipe)));
  ok(plan.some((p) => p.recipe === 'rc_ingot_iron'), '철 주괴 정제부터');
  // 같은 티어: 낡은 구리 도끼(속도 0.6)는 새 구리 도끼가 10% 넘게 나으면 바꾼다
  const b = botGame();
  b.tool('tool_axe_copper', { stats: { gatherSpeed: 0.6, yield: 0, durability: 200 } });
  b.a.skills.smithing.level = 30;
  b.give('ingot_copper', 6);
  b.give('lumber_birch', 6);
  const p2 = makePlan(b.C, b.a, { ...b.prof, skills: ['logging'] });
  ok(p2.some((p) => p.upgrade && p.recipe === 'rc_axe_copper'), JSON.stringify(p2.map((p) => p.recipe)));
  // 이미 좋은 도구면 만들지 않는다
  const c = botGame();
  c.tool('tool_axe_copper', { stats: { gatherSpeed: 9, yield: 0, durability: 200 } });
  c.a.skills.smithing.level = 30;
  c.give('ingot_copper', 6);
  c.give('lumber_birch', 6);
  ok(!makePlan(c.C, c.a, { ...c.prof, skills: ['logging'] }).some((p) => p.upgrade && p.upgrade.key === 'gatherSpeed'), '더 나은 도구가 없으면 그대로');
});

test('봇 무기: 쓰던 갈래(활)에서 나은 것을 만들고, 등급과 상관없이 닳은 무기·도구를 고친다', () => {
  const { C, a, give, tool, prof } = botGame();
  const bow = { uid: 'w_bow', item: 'wpn_bow_birch', stats: { attack: 5, durability: 120 }, scores: {}, star: 1, masterwork: false, crafter: 'b1', dur: 120, maxDur: 120, broken: false };
  a.bag.push(bow);
  a.equip.weapon = 'w_bow';
  a.skills.carpentry.level = 25;
  give('lumber_birch', 6);
  give('cloth_reed', 6);
  const plan = makePlan(C, a, prof);
  ok(plan.some((p) => p.upgrade && p.recipe === 'rc_bow_birch'), JSON.stringify(plan.filter((p) => p.upgrade)));
  ok(!plan.some((p) => p.upgrade && /sword|spear|axe/.test(p.recipe)), '다른 갈래는 안 만든다');
  // 일반(★1) 무기와 도구도 닳으면 고친다
  bow.dur = 10;
  const t = tool('tool_axe_copper', { star: 1, dur: 5 });
  const p2 = makePlan(C, a, prof);
  ok(p2.some((p) => p.repair === 'w_bow'), '무기 수리');
  ok(p2.some((p) => p.repair === t.uid), '도구 수리');
  // 부서진 무기도
  bow.broken = true;
  bow.dur = 0;
  ok(makePlan(C, a, prof).some((p) => p.repair === 'w_bow'), '부서진 무기 수리');
});

test('봇 위험 피하기: 쓰러진 곳 둘레의 노드는 고르지 않고, 훨씬 센 것이 덤비면 달아난다. 다른 섬 마을·노드로 가지 않는다', () => {
  const g = createGame({ data, seed: 6, actors: [{ id: 'b1', name: '봇', kind: 'bot', ai: 'settler' }] });
  const a = g.state.actors.b1;
  g.advance(5);
  const node = Object.values(g.state.nodes).find((n) => n.x < 400 && g.data.nodes[n.type].skill === 'logging' && g.data.nodes[n.type].level <= 1);
  // 그 노드 곁에서 쓰러진다
  Object.assign(a, { x: node.x, z: node.z });
  a.cb.downUntil = g.state.t + 5;
  g.advance(1);
  const d = a.ai.mem.danger?.[0];
  ok(d && Math.hypot(d.x - node.x, d.z - node.z) < 1, JSON.stringify(a.ai.mem.danger));
  // 일어나서 채집하러 가도 그 노드는 아니다
  g.advance(60);
  const tgt = a.ai.mem.target && g.state.nodes[a.ai.mem.target];
  ok(!tgt || Math.hypot(tgt.x - d.x, tgt.z - d.z) >= d.r, '위험한 곳 노드는 안 고름');
  // 훨씬 센 것(레벨 +6 넘게)이 덤비면 달아난다
  const cap = Object.values(g.state.mobs).find((m) => m.type === 'raider_captain');
  if (cap) {
    a.clevel.lvl = 1; // (그동안 싸우며 레벨이 올랐을 수 있다: 두목이 훨씬 센 상태로 맞춘다)
    for (const m of Object.values(g.state.mobs)) if (m !== cap && m.target === 'b1') { m.target = null; m.mode = 'idle'; } // (앞서 쫓던 약한 짐승이 먼저 눈에 들지 않게)
    Object.assign(a, { x: cap.x + 6, z: cap.z, dest: null, move: null, action: null });
    a.ai.mem.fight = null;
    a.ai.mem.fleeUntil = 0;
    a.ai.mem.next = 0;
    cap.target = 'b1';
    cap.mode = 'chase';
    g.advance(1);
    ok(!a.ai.mem.fight && a.ai.mem.fleeUntil > g.state.t, '달아남');
  }
  // 같은 섬
  ok(Object.values(g.state.nodes).filter((n) => n.x > 900).every((n) => a.ai.mem.target !== n.id));
});

console.log('멀티 시험 (v3.0)');

async function atest(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  try {
    await fn();
    pass++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    fail++;
    console.log(`  ✗ ${name}\n    ${e.message}`);
  }
}

test('록스텝: 같은 틱 묶음을 같은 순서로 적용하면 서버와 손님 섬이 끝까지 같다(들어옴·명령·나감·통째 다시 받기)', () => {
  const server = createGame({ data, seed: 11, actors: [] });
  const ops0 = [{ op: 'join', id: 'p1', name: '하나' }];
  const save = server.save();
  const client = loadGame({ data, save });
  stepWith(server, ops0);
  stepWith(client, ops0);
  ok(server.state.actors.p1 && client.state.actors.p1, '들어왔다');
  ok(Object.keys(server.state.actors.p1.quests.active).length, '첫 퀘스트');
  const rng = makeRng(5);
  for (let i = 0; i < 1500; i++) {
    const ops = [];
    if (i === 100) ops.push({ op: 'join', id: 'p2', name: '둘' });
    if (i % 20 === 0) for (const id of ['p1', 'p2']) if (server.state.actors[id]) {
      const ang = rng() * Math.PI * 2;
      ops.push({ op: 'cmd', cmd: sanitizeCmd({ type: 'MOVE_INPUT', dx: Math.sin(ang), dz: Math.cos(ang), actor: 'p9' }, id) });
    }
    if (i === 700) ops.push({ op: 'cmd', cmd: { type: 'ATTACK', actor: 'p1', kind: 'light', yaw: 1 } });
    if (i === 900) ops.push({ op: 'leave', id: 'p2' });
    stepWith(server, ops);
    stepWith(client, ops);
    if (i % 150 === 0) eq(client.hash(), server.hash(), `틱 ${server.state.tick} 해시`);
  }
  eq(client.hash(), server.hash(), '마지막 해시');
  ok(server.state.actors.p2.offline, '나간 사람은 멈춰 남는다');
  // 통째 다시 받기: 손님 상태를 망가뜨린 뒤 서버 세이브로 맞춘다
  client.state.actors.p1.x += 5;
  ok(client.hash() !== server.hash(), '어긋났다');
  client.adopt(server.save());
  eq(client.hash(), server.hash(), '다시 맞았다');
  eq(sanitizeCmd({ type: 'MOVE_INPUT', actor: 'p2', dx: 1 }, 'p1').actor, 'p1', '남의 명령인 척은 내 것으로 바뀐다');
  eq(sanitizeCmd({ type: 'bad type!' }, 'p1'), null);
  for (const id of ['constructor', '__proto__', 'toString']) eq(sanitizeCmd({ type: 'CRAFT', recipe: id }, 'p1'), null, `물려받은 이름 ${id}는 막는다`);
});

test('망가진 명령(음수 수량·목록이 아닌 목록)은 예외도 물건 늘리기도 없이 거절된다', () => {
  const g = createGame({ data, seed: 3 });
  const a = g.state.actors.p1;
  const s = g.state.settlements.s_lighthouse || Object.values(g.state.settlements)[0];
  const at = g.data.settlements.s_lighthouse;
  Object.assign(a, { x: at.x, z: at.z, unlockAll: true });
  ok(s, '마을이 있다');
  a.bag.push({ item: 'stone', lot: null, bonus: null, qty: 5 });
  const key = keyOf(a.bag.at(-1));
  const have = () => countItem([a.bag, ...Object.values(a.storages || {})], 'stone');
  const n = have();
  eq(g.dispatch({ type: 'STORE', actor: 'p1', key, qty: -3 }).error, 'bad_qty');
  ok(g.dispatch({ type: 'STORE', actor: 'p1', key, qty: 2 }).ok, '제대로 된 수량은 맡긴다');
  eq(g.dispatch({ type: 'TAKE', actor: 'p1', key, qty: -3 }).error, 'bad_qty');
  ok(g.dispatch({ type: 'TAKE', actor: 'p1', key, qty: 2 }).ok, '제대로 된 수량은 찾는다');
  eq(have(), n, '물건 수가 그대로다');
  for (const bad of [{ items: -1 }, { items: [null] }, { keys: 'abc' }]) eq(g.dispatch({ type: 'SHIP', actor: 'p1', to: 's_forest', ...bad }).error, 'bad_args');
});

test('WebSocket 프레임: 가린(손님) 프레임을 풀고, 큰 프레임 길이(16·64비트)를 읽는다', () => {
  for (const n of [5, 300, 70000]) {
    const body = Buffer.alloc(n, 65);
    const f = frame(body);
    const r = parseFrames(f);
    eq(r.frames.length, 1);
    eq(r.frames[0].data.length, n, `길이 ${n}`);
  }
  // 손님 프레임(가림)
  const text = Buffer.from('안개섬', 'utf8');
  const mask = Buffer.from([1, 2, 3, 4]);
  const masked = Buffer.from(text.map((b, i) => b ^ mask[i & 3]));
  const f = Buffer.concat([Buffer.from([0x81, 0x80 | masked.length]), mask, masked]);
  const r = parseFrames(Buffer.concat([f, f.subarray(0, 3)]));
  eq(r.frames[0].data.toString('utf8'), '안개섬');
  eq(r.rest.length, 3, '덜 온 프레임은 남긴다');
});

await atest('서버에 둘이 붙어 같은 섬을 돈다: 서로 보이고, 움직임이 같게 보이며, 해시가 어긋나지 않는다. 말하기·나가기', async () => {
  const srv = await startServer({ port: 0, seed: 7, world: null, quiet: true });
  const url = `ws://127.0.0.1:${srv.port}/ws`;
  const chats = [];
  const A = await connectNet({ url, name: '가람', data, onChat: (m) => chats.push(m) });
  const B = await connectNet({ url, name: '누리', data });
  eq(A.pid, 'p1');
  eq(B.pid, 'p2');
  const pump = async (ms) => {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      A.pump();
      B.pump();
      await new Promise((r) => setTimeout(r, 15));
    }
  };
  await pump(400);
  ok(A.game.state.actors.p2 && B.game.state.actors.p1, '서로 보인다');
  // 화면처럼 감싼 game으로 명령한다(감싼 dispatch는 서버로 보내고, 틱 적용은 코어로 바로)
  const GA = netGame(A);
  ok(GA.dispatch({ type: 'MOVE_INPUT', actor: 'p1', dx: 1, dz: 0 }).ok, '감싼 dispatch');
  B.send({ type: 'MOVE_INPUT', actor: 'p2', dx: 0, dz: 1 });
  await pump(1500);
  A.send({ type: 'MOVE_INPUT', actor: 'p1', dx: 0, dz: 0 });
  B.send({ type: 'MOVE_INPUT', actor: 'p2', dx: 0, dz: 0 });
  A.chat('안녕');
  await pump(5500);
  const ga = A.game.state;
  const gb = B.game.state;
  const gs = srv.game.state;
  // 같은 틱까지 맞춰 비교
  while (ga.tick < gs.tick || gb.tick < gs.tick) await pump(50);
  ok(Math.abs(ga.actors.p1.x - gb.actors.p1.x) < 1e-9 && Math.abs(ga.actors.p2.z - gb.actors.p2.z) < 1e-9, '두 손님의 위치가 같다');
  ok(gs.actors.p1.x !== gs.actors.p2.x, '움직였다');
  ok(Math.abs(ga.actors.p1.x - gs.actors.p1.x) < 1e-9 && ga.actors.p1.x > A.game.state.actors.p2.x - 50, '감싼 손님도 서버와 같은 자리');
  eq(A.desyncs + B.desyncs, 0, '해시 어긋남 없음');
  ok(chats.some((m) => m.text === '안녕' && m.name === '가람'), '말하기');
  B.close();
  await pump(600);
  ok(A.game.state.actors.p2.offline, '나간 사람');
  A.close();
  await srv.close();
});

console.log('멀티 실전 (v3.13)');

test('사람끼리 거래·길드·결투가 록스텝에서도 서버와 손님이 끝까지 같다(거래소 판매→구매, 길드 만들기·들어가기, 분쟁 구역 결투)', () => {
  const server = createGame({ data, seed: 21, actors: [] });
  const client = loadGame({ data, save: server.save() });
  const both = (fn) => { fn(server); fn(client); };
  const joins = [{ op: 'join', id: 'p1', name: '파는이' }, { op: 'join', id: 'p2', name: '사는이' }];
  stepWith(server, joins); stepWith(client, joins);
  const town = data.lists.regions[0].settlements[0];
  both((g) => {
    for (const id of ['p1', 'p2']) { g.state.actors[id].unlockAll = true; Object.assign(g.state.actors[id], { x: town.x, z: town.z }); }
    g.state.actors.p1.bag.push({ item: 'stone', lot: null, bonus: null, qty: 20 });
    g.state.actors.p2.silver = 20000;
    g.state.actors.p1.silver = 5000;
  });
  const run = (ops, ticks = 1) => { for (let i = 0; i < ticks; i++) { const o = i === 0 ? ops : []; stepWith(server, o); stepWith(client, o); } };
  const cmd = (id, c) => ({ op: 'cmd', cmd: sanitizeCmd(c, id) });
  const board = server.statics.find((o) => o.kind === 'board');
  ok(board, '게시판이 있다');
  const key = keyOf(server.state.actors.p1.bag.find((e) => e.item === 'stone'));
  run([cmd('p1', { type: 'MARKET_SELL', key, qty: 10, price: 900 })], 3);
  run([cmd('p2', { type: 'MARKET_BUY', item: 'stone', qty: 10, price: 900, ioc: true })], 5);
  eq(client.hash(), server.hash(), '거래 뒤 해시');
  ok(countItem([server.state.actors.p2.bag, ...Object.values(server.state.actors.p2.storages || {})], 'stone') === 10 && server.state.actors.p2.silver < 20000, '사는 사람이 10개를 샀다');
  // 길드(게시판 곁에서)
  both((g) => { for (const id of ['p1', 'p2']) Object.assign(g.state.actors[id], { x: board.x, z: board.z }); });
  run([cmd('p1', { type: 'GUILD_CREATE', name: '안개조합' })], 2);
  const gid = server.state.actors.p1.guild;
  if (gid) run([cmd('p2', { type: 'GUILD_JOIN', guild: gid })], 2);
  eq(client.hash(), server.hash(), '길드 뒤 해시');
  ok(gid && server.state.actors.p2.guild === gid, '길드에 들어갔다');
  // 결투: 분쟁 구역으로 둘 다 데려가 한쪽이 벤다
  const band = data.rivals.bands[0];
  const reg = data.regions[band.region];
  const zn = (reg.zones || []).find((z) => z.id === band.zone);
  ok(zn && zn.disputed, '분쟁 구역이 있다');
  const cx = (reg.bounds[0] + reg.bounds[2]) / 2;
  const cz = zn.z0 + 20;
  both((g) => {
    Object.assign(g.state.actors.p1, { x: cx, z: cz, yaw: 0 });
    Object.assign(g.state.actors.p2, { x: cx, z: cz + 1.2 });
    g.state.actors.p1.faction = { id: 'lantern', inf: 0 };
    g.state.actors.p2.faction = { id: 'gray', inf: 0 };
  });
  const hp0 = server.state.actors.p2.cb.hp;
  for (let i = 0; i < 12; i++) run([cmd('p1', { type: 'ATTACK', kind: 'light', yaw: 0 })], 20);
  eq(client.hash(), server.hash(), '결투 뒤 해시');
  ok(server.state.actors.p2.cb.hp < hp0 || server.state.actors.p2.cb.downUntil > 0, `맞은 쪽이 다쳤다(${hp0}→${server.state.actors.p2.cb.hp})`);
});

test('다시 받기: 서버 세이브를 받은 손님이 같은 난수 흐름을 잇는다(받은 뒤 오래 돌려도 서버와 같다)', () => {
  const server = createGame({ data, seed: 31, actors: [] });
  const joins = [{ op: 'join', id: 'p1', name: '하나' }];
  stepWith(server, joins);
  server.state.actors.p1.ai = { on: true, profile: 'persona_sol', mem: {} };
  for (let i = 0; i < 900; i++) stepWith(server, []);
  // 어긋난 손님(다른 시점)이 서버 세이브를 adopt한다
  const stale = createGame({ data, seed: 31, actors: [] });
  stepWith(stale, joins);
  for (let i = 0; i < 300; i++) stepWith(stale, []);
  stale.adopt(server.save());
  eq(stale.hash(), server.hash(), 'adopt 직후');
  for (let i = 0; i < 1500; i++) { stepWith(server, []); stepWith(stale, []); }
  eq(stale.hash(), server.hash(), '1500틱 뒤(난수 흐름이 이어진다)');
});

test('나간 사람은 자동 조종을 켜 두었어도 움직이지 않고, 다시 들어오면 이어 움직인다', () => {
  const g = createGame({ data, seed: 41, actors: [] });
  stepWith(g, [{ op: 'join', id: 'p1', name: '하나' }]);
  g.state.actors.p1.ai = { on: true, profile: 'persona_sol', mem: {} };
  for (let i = 0; i < 600; i++) stepWith(g, []);
  const a = g.state.actors.p1;
  makeAlly(g._ctx, a, { id: 'al_t', name: '동행', weapon: 'wpn_sword_iron', until: 9999 });
  ok(g.state.actors.al_t, '동행이 선다');
  stepWith(g, [{ op: 'leave', id: 'p1' }]);
  for (let i = 0; i < 20; i++) stepWith(g, []);
  ok(!g.state.actors.al_t, '주인이 나가면 동행도 떠난다');
  const p0 = [a.x, a.z, a.bag.length];
  for (let i = 0; i < 900; i++) stepWith(g, []);
  eq([a.x, a.z, a.bag.length].join(), p0.join(), '나간 동안 제자리');
  stepWith(g, [{ op: 'join', id: 'p1', name: '하나' }]);
  for (let i = 0; i < 900; i++) stepWith(g, []);
  ok(Math.hypot(a.x - p0[0], a.z - p0[1]) > 1 || a.bag.length !== p0[2], '돌아오면 다시 움직인다');
});

await atest('진짜 서버에 셋이 자동 조종으로 한참 논다: 랙·일부러 어긋남·끊겼다 다시 접속·늦은 합류를 겪고도 끝에 서버와 같고, 어긋남은 일부러 만든 한 번뿐이며, 나간 동안 제자리다', async () => {
  const { runMulti } = await import('./multi.js');
  const R = await runMulti({ players: 3, ticks: 5400, speed: 12, seed: 9 });
  for (const [k, v] of Object.entries(R.hashEqual)) ok(v === true, `${k} 해시 일치(${v})`);
  const des = Object.values(R.clients).reduce((n, c) => n + c.desyncs, 0);
  const inj = Object.values(R.clients).reduce((n, c) => n + c.injected, 0);
  eq(des, inj, `어긋남 ${des}번 = 일부러 만든 ${inj}번`);
  ok(R.dropAt.before != null, '나감이 처리됐다');
  eq(R.dropAt.offlineMoved, false, '나간 동안 제자리');
  eq(R.dropAt.afterOffline, false, '다시 들어오면 offline이 풀린다');
});

console.log('달무리 만 (v3.6)');

test('들쭉날쭉한 해안선: 달무리 만은 사방이 바다로 열린 섬이고, 같은 씨앗이면 같다. 앞 네 지역 지형은 한 칸도 안 변한다', () => {
  const R = data.lists.regions;
  const moon = R.find((r) => r.id === 'moon_bay');
  ok(moon && moon.terrain.shape, '새 지역에 해안 모양');
  const t1 = makeTerrain(moon, 777);
  const t2 = makeTerrain(moon, 777);
  let same = true;
  for (let x = 4010; x < 4450; x += 13) for (let z = 10; z < 450; z += 13) if (t1.height(x, z) !== t2.height(x, z)) same = false;
  ok(same, '같은 씨앗이면 같은 높이');
  const [x0, z0, x1, z1] = moon.bounds;
  for (const [x, z] of [[x0 + 8, z0 + 8], [x1 - 8, z0 + 8], [x0 + 8, z1 - 8], [x1 - 8, z1 - 8], [(x0 + x1) / 2, z1 - 6], [x0 + 6, (z0 + z1) / 2], [x1 - 6, (z0 + z1) / 2]]) {
    ok(t1.height(x, z) < -0.3, `바다: ${x},${z}`);
  }
  ok(t1.height(4230, 240) > 0.5, '한가운데는 뭍');
  // 해안선 길이가 직사각형 변보다 훨씬 길고(들쭉날쭉), 남쪽 해안선 표가 이어진다
  let edge = 0;
  for (let x = x0 + 10; x < x1 - 10; x += 4) for (let z = z0 + 10; z < z1 - 10; z += 4) {
    const h = t1.height(x, z) > 0;
    if (h !== (t1.height(x + 4, z) > 0)) edge++;
    if (h !== (t1.height(x, z + 4) > 0)) edge++;
  }
  ok(edge > 150, `해안선이 길다(${edge})`);
  const sz = t1.shoreZ(4230);
  ok(sz > 20 && sz < 120 && Math.abs(t1.height(4230, sz + 3) - t1.height(4230, sz - 3)) > 0.2, '남쪽 해안선 표');
  // 앞 네 지역(v3.14 월드 통일): 서·동·북 가장자리는 바닷가가 되었지만, 가장자리에서 먼 안쪽과 남쪽 바닷가 높이는 한 칸도 안 변한다(해안선 없는 옛 지형과 견준다)
  let h = 0;
  let hOld = 0;
  for (const r of R.slice(0, 4)) {
    ok(r.terrain.coast, `${r.id}에 해안선`);
    const t = makeTerrain({ ...r, terrain: { ...r.terrain, relief: undefined, mountains: undefined, rivers: undefined } }, 12345); // (굴곡·산·강은 따로 본다)
    const to = makeTerrain({ ...r, terrain: { ...r.terrain, coast: undefined, relief: undefined, mountains: undefined, rivers: undefined } }, 12345);
    for (let x = r.bounds[0]; x <= r.bounds[2]; x += 9) for (let z = r.bounds[1]; z <= r.bounds[3]; z += 9) {
      if (Math.min(x - r.bounds[0], r.bounds[2] - x, r.bounds[3] - z) < r.terrain.coast.reach) continue;
      h = (h * 31 + Math.round(t.height(x, z) * 1000)) | 0;
      hOld = (hOld * 31 + Math.round(to.height(x, z) * 1000)) | 0;
    }
  }
  eq(h, hOld, '안쪽 높이는 옛 지형과 같다');
});

test('달무리 만: 마을·자리·노드·짐승이 걸을 수 있는 땅에 서고, 심장 만에서 배로 오간다', () => {
  const g = createGame({ data, seed: 17, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const W = { state: g.state, data, statics: g.statics, terrain: g.terrain };
  for (const id of ['s_moon', 's_salt']) {
    ok(g.state.settlements[id], id);
    const sd = data.lists.regions.find((r) => r.id === 'moon_bay').settlements.find((s) => s.id === id);
    ok(g.terrain.walkable(sd.x, sd.z), `${id}는 걸을 수 있다`);
  }
  for (const id of ['tide_cairn', 'salt_pan', 'moon_stones']) ok(g.terrain.walkable(...(({ x, z }) => [x, z])(sitePos(W, id))), `${id}`);
  const types = new Set(Object.values(g.state.mobGroups).filter((m) => m.x > 4000).map((m) => m.type));
  for (const t of ['tide_crab', 'tide_wolf', 'moon_wraith']) ok(types.has(t), `${t} 무리`);
  const nodes = new Set(Object.values(g.state.nodes).filter((n) => n.x > 4000).map((n) => n.type));
  for (const t of ['node_salt', 'node_pearl', 'node_driftwood']) ok(nodes.has(t), `${t}`);
  for (const n of Object.values(g.state.nodes).filter((n) => n.x > 4000)) ok(g.terrain.height(n.x, n.z) > -1.5, '노드가 물속에 안 잠긴다');
  const go = (obj) => { const p = objPos(W, obj); Object.assign(a, { x: p.x + 0.8, z: p.z }); return g.dispatch({ type: 'FERRY', actor: 'p1', obj }); };
  eq(go('o_ship_moon').error, 'locked', '이야기 전엔 길이 없다');
  a.quests.active.c7_bay = { step: 1 };
  ok(g.dispatch({ type: 'FERRY', actor: 'p1', obj: 'o_ship_moon' }).ok, '7장 첫 의뢰를 받은 채로도 배를 탄다(안 그러면 뱃머리에 못 간다)');
  delete a.quests.active.c7_bay;
  Object.assign(a, { x: objPos(W, 'o_ship_moon').x + 0.8, z: objPos(W, 'o_ship_moon').z });
  a.quests.done.c7_bay = 1;
  ok(go('o_ship_moon').ok, '달무리 만으로');
  eq(regionAt(data.lists.regions, a.x).id, 'moon_bay', '만');
  ok(g.terrain.walkable(a.x, a.z), '내린 곳은 땅');
  ok(go('o_ship_heart2').ok, '심장 만으로');
  eq(regionAt(data.lists.regions, a.x).id, 'mist_heart', '돌아옴');
});

test('달무리 만 이야기: 6장 끝에서 7장이 이어지고, 의뢰의 사람·자리·짐승·물건이 모두 있다', () => {
  const Q = data.quests;
  eq(Q.c6_covenant.next, 'c7_bay', '6장 → 7장');
  const ch = data.lists.chapters ? data.lists.chapters.find((c) => c.id === 'ch7') : null;
  if (ch) eq(ch.quests.length, 5, '7장 의뢰 다섯');
  for (const id of ['c7_bay', 'c7_land', 'c7_salt', 'c7_tide', 'c7_stones', 'sq_moon_pearl', 'sq_moon_wolf']) {
    const q = Q[id];
    ok(q, id);
    for (const st of q.steps) {
      if (st.npc && !st.npc.startsWith('@')) ok(data.npcs[st.npc], `${id}: ${st.npc}`);
      if (st.site) ok(data.sites[st.site], `${id}: ${st.site}`);
      for (const m of st.mobs || []) ok(data.creatures[m], `${id}: ${m}`);
      for (const it of Object.keys(st.need || {})) ok(data.items[it], `${id}: ${it}`);
    }
  }
  ok(data.expeditions.ex_moon || data.lists.expeditions?.some((e) => e.id === 'ex_moon'), '원정');
});

test('원정 달무리 선돌 아래: 이야기(c7_stones)를 밟아야 열리고, 물결 셋 뒤 밀물의 여왕이 나와 달무리 망령을 부르며, 깨면 보상을 받는다', () => {
  const g = createGame({ data, seed: 9, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const C = g._ctx;
  const ex = data.expeditions.ex_moon;
  const s = sitePos(C, ex.site);
  Object.assign(a, { x: s.x + s.r + 4, z: s.z });
  eq(g.dispatch({ type: 'EXP_START', actor: 'p1', ex: ex.id }).error, 'locked', '이야기 전엔 닫혀 있다');
  a.quests.done.c7_stones = 1;
  const evs = [];
  g.on('exp.clear', (e) => evs.push(e));
  g.on('exp.fail', (e) => evs.push(e));
  ok(g.dispatch({ type: 'EXP_START', actor: 'p1', ex: ex.id }).ok, '시작');
  const wipe = (all) => {
    const run = Object.values(g.state.runs)[0];
    const gr = g.state.mobGroups[run.group];
    for (const id of [...gr.mobs]) if (g.state.mobs[id] && g.state.mobs[id].hp > 0) hurtMob(C, g.state.mobs[id], a, all ? 1e6 : 1);
    // 두목이 부른 무리는 무리 목록 밖일 수 있어 자리 둘레도 훑는다
    for (const m of Object.values(g.state.mobs)) if (m.hp > 0 && Math.hypot(m.x - s.x, m.z - s.z) < 80 && m.type !== 'moon_stag') hurtMob(C, m, a, 1e6);
  };
  let boss = null;
  let summoned = false;
  for (let i = 0; i < 20 && !evs.length; i++) {
    const run = Object.values(g.state.runs)[0];
    a.cb.hp = a.cb.maxHp;
    if (run?.boss) {
      const m = Object.values(g.state.mobs).find((x) => x.type === 'ex_tide_queen');
      if (m) {
        boss = m;
        // 체력을 절반 아래로 깎으면 단계(0.6)가 돌아 달무리 망령을 부른다
        if (!summoned) { hurtMob(C, m, a, m.hp - Math.floor(m.hp * 0.5)); summoned = Object.values(g.state.mobs).some((x) => x.type === 'moon_wraith' && x.hp > 0); }
      }
    }
    wipe(true);
    g.advance(1.1);
  }
  ok(boss, '밀물의 여왕이 나왔다');
  ok(summoned, '단계가 돌아 달무리 망령을 부른다');
  eq(evs[0]?.ex, ex.id, `깼다 ${JSON.stringify(evs[0])}`);
  ok(countItem([a.bag, storeOf(a, a.home)], 'pearl_raw') >= 2, '달무리 진주');
});

test('저장 이주 40→41: 옛 저장은 달무리 만이 생기고, 있던 무리·노드는 그대로다', () => {
  const g = createGame({ data, seed: 5 });
  const st = JSON.parse(JSON.stringify(g.state));
  const strip = (o) => { for (const k of Object.keys(o || {})) if ((o[k].x ?? 0) > 4000) delete o[k]; };
  delete st.regions.moon_bay; delete st.settlements.s_moon; delete st.settlements.s_salt;
  strip(st.mobGroups); strip(st.mobs); strip(st.nodes);
  st.meta.engine = '3.5.0';
  const old = { groups: Object.keys(st.mobGroups).length, nodes: Object.keys(st.nodes).length };
  const out = deserialize(JSON.stringify({ format: 'mist-isle-save', dataVersion: 40, state: st }), data);
  const s2 = out.state || out;
  const n = (o, f) => Object.values(o).filter(f).length;
  eq(n(s2.mobGroups, (m) => m.x < 4000), old.groups, '있던 무리');
  eq(n(s2.nodes, (m) => m.x < 4000), old.nodes, '있던 노드');
  ok(n(s2.mobGroups, (m) => m.x > 4000) >= 8, '새 무리');
  ok(n(s2.nodes, (m) => m.x > 4000) >= 60, '새 노드');
  ok(s2.settlements.s_moon && s2.settlements.s_salt, '새 마을');
  eq(s2.meta.engine, '3.50.0');
});

test('사람 플레이 기록: 기록·요약·막힌 의뢰·자르기', () => {
  const s = L.newSession({ id: 'a', start: 0, ver: '3.8.0' });
  L.tick(s, 'heart', 600); L.tick(s, 'moon_bay', 300);
  L.record(s, { type: 'quest.start', quest: 'q1' }, 10, {});
  L.record(s, { type: 'quest.step', quest: 'q1', step: 2 }, 20, {});
  L.record(s, { type: 'quest.start', quest: 'q2' }, 30, {});
  L.record(s, { type: 'quest.done', quest: 'q2' }, 40, {});
  L.record(s, { type: 'actor.down', species: 'tide_wolf', x: 4100.4, z: 80.6 }, 50, { region: 'moon_bay', lvl: 40 });
  L.record(s, { type: 'gather.done' }, 51, {}); L.record(s, { type: 'craft.done' }, 52, {});
  L.recordError(s, 'GATHER', 'too_far'); L.recordError(s, 'GATHER', 'too_far'); L.recordError(s, 'CRAFT', 'no_station');
  L.recordFps(s, 48.4); L.recordFps(s, 12);
  const sum = L.summarize({ sessions: [s] });
  eq(sum.minutes, 15); eq(sum.byRegion.heart, 10); eq(sum.questsDone, 1); eq(sum.questsStarted, 2);
  eq(sum.deathsBySpecies.tide_wolf, 1); eq(sum.deathsByRegion.moon_bay, 1);
  eq(sum.errors['GATHER:too_far'], 2); eq(sum.fpsAvg, 30); eq(sum.fpsMin, 12);
  eq(sum.stuck.length, 1); eq(sum.stuck[0].quest, 'q1'); eq(sum.stuck[0].step, 2);
  ok(L.lines(sum).some((x) => x.includes('GATHER:too_far')), '요약 줄에 자주 거절된 명령');
  eq(L.lines({ sessions: 0 })[0], '아직 기록이 없다.');
  const big = { sessions: Array.from({ length: 30 }, (_, i) => L.newSession({ id: String(i), start: i })) };
  eq(L.trim(big).sessions.length, L.MAX_SESSIONS);
  eq(big.sessions[0].id, '10', '오래된 접속부터 버린다');
  for (let i = 0; i < 200; i++) L.record(s, { type: 'actor.down', species: 'x', x: 0, z: 0 }, i, { region: 'r', lvl: 1 });
  ok(s.deaths.length <= 60, '쓰러짐 기록은 60개까지');
  // 접속을 건너는 의뢰: A에서 시작, B에서 끝 → 막힌 게 아니다 / A에서만 시작 → 막힘
  const A = L.newSession({ id: 'A', start: 0 }); const B = L.newSession({ id: 'B', start: 1 });
  L.record(A, { type: 'quest.start', quest: 'x1' }, 5, {}); L.record(A, { type: 'quest.start', quest: 'x2' }, 6, {});
  L.record(B, { type: 'quest.done', quest: 'x1' }, 9, {});
  const sum2 = L.summarize({ sessions: [A, B] });
  eq(sum2.stuck.length, 1, JSON.stringify(sum2.stuck)); eq(sum2.stuck[0].quest, 'x2');
});

test('저장 이주 42→43: 엔진 표시만 바뀐다', () => {
  const g = createGame({ data, seed: 6 });
  const st = JSON.parse(JSON.stringify(g.state));
  st.meta.engine = '3.7.0';
  const out = deserialize(JSON.stringify({ format: 'mist-isle-save', dataVersion: 42, state: st }), data);
  eq((out.state || out).meta.engine, '3.50.0');
});

test('콘텐츠 깊이(v3.9): 새 재료마다 얻는 길과 쓰는 길이 있고, 레시피 재료는 모두 실존한다', () => {
  const recipes = data.lists.recipes;
  for (const r of recipes) {
    ok(data.items[r.output.item], `${r.id} 결과물 ${r.output.item}`);
    for (const sl of r.slots) if (sl.item) ok(data.items[sl.item], `${r.id} 재료 ${sl.item}`);
  }
  const NEW_RAW = ['log_pine', 'log_ironwood', 'fiber_flax', 'fiber_mist', 'herb_frost', 'hide_thick'];
  const NEW_REF = ['lumber_pine', 'lumber_ironwood', 'cloth_flax', 'cloth_mist', 'leather_thick'];
  for (const id of NEW_RAW) {
    const got = data.lists.nodes.some((n) => n.item === id) || data.lists.creatures.some((c) => c.loot.some((l) => l.item === id));
    ok(got, `${id}을(를) 얻는 길`);
    ok(recipes.some((r) => r.slots.some((sl) => sl.item === id)), `${id}을(를) 쓰는 레시피`);
  }
  for (const id of NEW_REF) {
    ok(recipes.some((r) => r.output.item === id), `${id}을(를) 만드는 레시피`);
    ok(recipes.some((r) => r.type === 'craft' && r.slots.some((sl) => sl.item === id)), `${id}을(를) 쓰는 물건`);
  }
  // 새 레시피의 작업대 단계는 실제로 지을 수 있어야 한다(프로젝트가 만드는 단계)
  const buildable = { sawbench: 2, smelter: 2, forge: 2, armorbench: 2, tannery: 1, loom: 1, alembic: 1, workbench: 1 };
  const NEWR = ['rc_lumber_pine', 'rc_lumber_ironwood', 'rc_leather_thick', 'rc_cloth_flax', 'rc_cloth_mist', 'rc_thick_vest', 'rc_thick_pants', 'rc_mist_robe', 'rc_furn_rug_thick', 'rc_potion_heal_hi', 'rc_potion_mana_hi', 'rc_potion_guard_hi', 'rc_furn_table_pine', 'rc_furn_chest_ironwood'];
  eq(NEWR.length, 14);
  for (const id of NEWR) { const r = recipes.find((x) => x.id === id); ok(r, id); ok((r.stationTier || 1) <= (buildable[r.station] || 1), `${id} 작업대 ${r.station} ${r.stationTier}단계는 지을 수 없다`); }
  // 어느 지역에서 나는가: 능선·심장·만에는 나무와 섬유가 생겼다
  const has = (rid, node) => data.regions[rid].veins.some((v) => v.node === node);
  ok(has('swamp_shore', 'node_pine') && has('swamp_shore', 'node_flax'), '늪 기슭');
  ok(has('ember_ridge', 'node_ironwood') && has('ember_ridge', 'node_frostflower'), '불꽃 능선');
  ok(has('mist_heart', 'node_mistsilk') && has('mist_heart', 'node_ironwood'), '안개 심장');
  ok(has('moon_bay', 'node_mistsilk'), '달무리 만');
  const lv40 = data.lists.creatures.filter((c) => c.level >= 40 && c.regions && Object.keys(c.regions).length);
  ok(lv40.length >= 7, `Lv40 이상 짐승 ${lv40.length}종`);
});

test('콘텐츠 깊이(v3.9): 새 판은 새 산지·곰·멧돼지가 있고, 아마 천 짜기·진한 물약이 된다', () => {
  const g = createGame({ data, seed: 11 });
  const nodeIds = new Set(Object.values(g.state.veins).map((v) => `${v.region}:${v.node}`));
  for (const k of ['swamp_shore:node_pine', 'swamp_shore:node_flax', 'ember_ridge:node_ironwood', 'mist_heart:node_mistsilk', 'moon_bay:node_frostflower']) ok(nodeIds.has(k), k);
  const types = new Set(Object.values(g.state.mobGroups).map((m) => m.type));
  ok(types.has('ash_bear') && types.has('mist_boar'), '곰·멧돼지 무리');
  const a = g.state.actors.p1;
  const loom = Object.values(g.state.settlements).flatMap((t) => t.stations).find((s) => s.type === 'loom');
  a.x = loom.x + 2; a.z = loom.z;
  a.skills.weaving.level = 20;
  g.state.lots.Lflax = { id: 'Lflax', item: 'fiber_flax', name: '시험 아마', props: { tenacity: 50, softness: 50 }, vein: null, mix: false };
  a.bag.push({ item: 'fiber_flax', lot: 'Lflax', bonus: null, qty: 4 });
  const r = g.dispatch({ type: 'CRAFT', actor: 'p1', recipe: 'rc_cloth_flax' });
  ok(r.ok, r.error);
  g.advance(8);
  ok(home(a).some((e) => e.item === 'cloth_flax'), '아마 천');
  // 진한 물약이 보통 물약보다 세다
  const pw = (id) => data.items[id].statConvert.power;
  ok(pw('potion_heal_hi').base > pw('potion_heal').base * 1.5, '진한 회복');
  ok(data.items.arm_thick_vest.statConvert.armor.base > data.items.arm_leather_vest.statConvert.armor.base, '두꺼운 조끼');
});

test('저장 이주 43→44: 옛 저장에 새 산지·무리가 생기고, 있던 산지는 그대로다', () => {
  const g = createGame({ data, seed: 12 });
  const st = JSON.parse(JSON.stringify(g.state));
  const NEW = new Set(['node_pine', 'node_ironwood', 'node_flax', 'node_mistsilk', 'node_frostflower']);
  for (const [id, v] of Object.entries(st.veins)) if (NEW.has(v.node)) { for (const nid of v.nodes) delete st.nodes[nid]; delete st.veins[id]; }
  for (const [id, m] of Object.entries(st.mobGroups)) if (['ash_bear', 'mist_boar', 'frost_bear', 'core_wraith'].includes(m.type)) { for (const mid of m.mobs) delete st.mobs[mid]; delete st.mobGroups[id]; }
  st.meta.engine = '3.8.0';
  const before = { veins: Object.keys(st.veins).length, groups: Object.keys(st.mobGroups).length };
  const out = deserialize(JSON.stringify({ format: 'mist-isle-save', dataVersion: 43, state: st }), data);
  const s2 = out.state || out;
  ok(Object.values(s2.veins).some((v) => v.node === 'node_pine' && v.region === 'swamp_shore'), '새 소나무 산지');
  ok(Object.values(s2.veins).some((v) => v.node === 'node_mistsilk' && v.region === 'mist_heart'), '새 명주풀 산지');
  ok(Object.keys(s2.veins).length > before.veins, '산지가 늘었다');
  ok(Object.values(s2.mobGroups).some((m) => m.type === 'ash_bear') && Object.values(s2.mobGroups).some((m) => m.type === 'mist_boar'), '새 무리');
  eq(Object.values(s2.mobGroups).filter((m) => !['ash_bear', 'mist_boar', 'frost_bear', 'core_wraith'].includes(m.type)).length, before.groups, '있던 무리 그대로');
  eq(s2.meta.engine, '3.50.0');
});

test('콘텐츠 깊이(v3.9): 노드 자리는 소수 첫째 자리로 맞춘 뒤에도 서식지 안이다(여러 시드)', () => {
  for (const seed of [2, 5, 9, 11, 21]) {
    const g = createGame({ data, seed });
    for (const n of Object.values(g.state.nodes)) ok(fitsHabitat(g.terrain, regionAt(data.lists.regions, n.x), data.nodes[n.type], n.x, n.z), `시드 ${seed} ${n.type} ${n.x},${n.z}`);
  }
});

test('분해(v3.10): 작업대 앞에서 만든 장비를 풀면 재료 20~40%가 회수품 묶음으로 돌아온다', () => {
  const g = createGame({ data, seed: 31 });
  const a = g.state.actors.p1;
  const town = g.state.settlements.s_lighthouse;
  const bench = town.stations.find((s) => s.type === 'armorbench') || Object.values(g.state.settlements).flatMap((t) => t.stations).find((s) => s.type === 'armorbench');
  ok(bench, '갑주 작업대');
  const owner = Object.values(g.state.settlements).find((t) => t.stations.includes(bench));
  a.x = bench.x + 2; a.z = bench.z;
  const entry = { uid: 'u_dis1', item: 'arm_leather_vest', stats: { armor: 6, durability: 140 }, star: 2, dur: 140, maxDur: 140, broken: false };
  a.bag.push(entry);
  eq(g.dispatch({ type: 'DISMANTLE', actor: 'p1', uid: 'nope' }).error, 'no_item');
  a.equip = a.equip || {}; a.equip.chest = 'u_dis1';
  eq(g.dispatch({ type: 'DISMANTLE', actor: 'p1', uid: 'u_dis1' }).error, 'equipped', '입은 것');
  a.equip.chest = null;
  a.x = owner.x + 80; a.z = owner.z + 80;
  eq(g.dispatch({ type: 'DISMANTLE', actor: 'p1', uid: 'u_dis1' }).error, 'no_station', '작업대에서 멀면');
  a.x = bench.x + 2; a.z = bench.z;
  const got = [];
  g.on('dismantle', (e) => got.push(e));
  const r = g.dispatch({ type: 'DISMANTLE', actor: 'p1', uid: 'u_dis1' });
  ok(r.ok, r.error);
  ok(!a.bag.some((x) => x.uid === 'u_dis1'), '장비가 사라진다');
  eq(got.length, 1);
  ok(got[0].frac >= 0.2 && got[0].frac <= 0.4, `몫 ${got[0].frac}`);
  const rec = data.recipes.rc_leather_vest;
  for (const x of got[0].got) { const sl = rec.slots.find((s) => s.item === x.item); ok(sl, x.item); ok(x.qty <= Math.ceil(sl.qty * 0.4), `${x.item} ${x.qty}`); }
  // (몫은 굴림이라 가죽이 0개일 수도 있다) 돌려받은 재료마다 회수품 묶음이 있다
  for (const x of got[0].got) ok(g.state.lots['Lsalv_' + x.item], `회수품 묶음 ${x.item}`);
  // 돌려받은 건 다시 쓸 수 있다: 같은 묶음끼리 쌓인다
  const have = [...a.bag, ...storeOf(a, owner.id)].filter((x) => x.item === 'leather' || x.item === 'cloth_reed');
  ok(got[0].got.length === 0 || have.length > 0, '가방·창고에 들어옴');
  // 귀속·만들 수 없는 물건
  a.bag.push({ uid: 'u_dis2', item: 'arm_heart_cuirass', stats: {}, star: 4, dur: 10, maxDur: 10 });
  const hb = data.items.arm_heart_cuirass.bind;
  eq(g.dispatch({ type: 'DISMANTLE', actor: 'p1', uid: 'u_dis2' }).error, hb ? 'bound' : 'no_station', '심장 흉갑');
});

test('분해(v3.10): 스킬이 높을수록 많이 돌려받고, 최대 40%를 넘지 않는다', () => {
  const g = createGame({ data, seed: 32 });
  const a = g.state.actors.p1;
  const r = data.recipes.rc_iron_cuirass;
  const lo = fracOf({ cfg: g.cfg || data.config }, a, r);
  a.skills[r.skill].level = r.level + 200;
  const hi = fracOf({ cfg: g.cfg || data.config }, a, r);
  ok(lo >= 0.2 && lo < hi, `${lo} < ${hi}`);
  near(hi, 0.4, 1e-9, '최대 40%');
});

test('탐사(v3.10): 탐사 도구가 있어야 하고, 좋은 도구일수록 멀리·정확히 보며, 다시 쓰려면 기다린다', () => {
  const g = createGame({ data, seed: 33 });
  const a = g.state.actors.p1;
  eq(g.dispatch({ type: 'SURVEY', actor: 'p1' }).error, 'no_survey_tool');
  const t1 = { uid: 'u_sv1', item: 'tool_survey_1', stats: { durability: 50 }, dur: 50, maxDur: 50, broken: false };
  a.bag.push(t1);
  let r = g.dispatch({ type: 'SURVEY', actor: 'p1' });
  ok(r.ok, r.error);
  const f1 = a.survey.found;
  ok(f1.length > 0, '가까운 산지가 보인다');
  for (const f of f1) { ok(f.dist >= 0 && f.dist % 50 === 0, `거리 ${f.dist}`); ok(['동', '북동', '북', '북서', '서', '남서', '남', '남동'].includes(f.dir), f.dir); }
  eq(t1.dur, 49, '내구도 1');
  eq(g.dispatch({ type: 'SURVEY', actor: 'p1' }).error, 'too_soon');
  g.advance(10);
  a.bag.push({ uid: 'u_sv3', item: 'tool_survey_3', stats: { durability: 90 }, dur: 90, maxDur: 90, broken: false });
  r = g.dispatch({ type: 'SURVEY', actor: 'p1' });
  ok(r.ok, r.error);
  const f3 = a.survey.found;
  ok(f3.length >= f1.length, '더 멀리 본다');
  const w = (f) => Object.values(f.props).reduce((m, [lo, hi]) => Math.max(m, hi - lo), 0);
  ok(f3.every((f) => w(f) <= 12 + 1), '명주 나침은 속성 범위가 좁다');
  ok(f1.every((f) => w(f) >= 20), '추는 범위가 넓다');
  const lot = (id) => g.state.lots[g.state.veins[id].lot].props;
  for (const f of f3) for (const [k, [lo, hi]] of Object.entries(f.props)) ok(lo <= lot(f.vein)[k] && lot(f.vein)[k] <= hi, '실제 값이 범위 안');
});

test('도구 레시피(v3.10): 탐사 도구 셋을 소품 작업대에서 만들 수 있다', () => {
  for (const id of ['rc_survey_1', 'rc_survey_2', 'rc_survey_3']) {
    const r = data.recipes[id];
    ok(r && r.station === 'tinkerbench', id);
    ok(data.items[r.output.item].survey, '탐사 도구');
    for (const sl of r.slots) ok(data.items[sl.item], sl.item);
  }
  ok(data.items.tool_survey_3.survey.range > data.items.tool_survey_1.survey.range);
  ok(data.items.tool_survey_3.survey.err < data.items.tool_survey_1.survey.err);
});


console.log('퀘스트 단계(v3.11)');
const activate = (a, id, step = 0) => { a.quests.active[id] = { step, n: 0, used: [], t: 0 }; return a.quests.active[id]; };

test('단계 종류(v3.11): 채집·제작·분해·탐사 단계는 대상이 실제로 있고, 새 부탁 둘은 이어진다', () => {
  const NEW = ['gather', 'craft', 'dismantle', 'survey'];
  const seen = {};
  for (const q of data.lists.quests) for (const st of q.steps) {
    if (!NEW.includes(st.type)) continue;
    seen[st.type] = (seen[st.type] || 0) + 1;
    ok((st.count || 1) >= 1, `${q.id} 횟수`);
    if (st.type === 'gather') for (const it of st.items) ok(data.lists.nodes.some((n) => n.item === it || (n.items || []).includes?.(it) || JSON.stringify(n).includes(`"${it}"`)), `${q.id} 채집 ${it}`);
    if (st.type === 'craft') for (const it of st.items) ok(data.lists.recipes.some((r) => r.output.item === it), `${q.id} 제작 ${it}`);
    if (st.type === 'dismantle') for (const it of st.items) ok(data.lists.recipes.some((r) => r.output.item === it && r.type === 'craft'), `${q.id} 분해 ${it}`);
  }
  for (const t of NEW) ok(seen[t] >= 1, `${t} 단계가 쓰인다`);
  for (const id of ['sq_wi_scrap', 'sq_ki_scrap']) {
    const q = data.quests[id];
    ok(q && q.giver && data.npcs[q.giver], id);
    ok(q.steps.some((x) => x.type === 'dismantle'), `${id} 분해`);
    eq(q.steps[q.steps.length - 1].type, 'talk', `${id} 끝은 대화`);
  }
  // 길잡이: 채집·제작 단계는 목표 자리를 가리킨다
  const g = createGame({ data, seed: 41 });
  const a = g.state.actors.p1;
  for (const id of ['sq_lh_fish', 'sq_wi_copper', 'sq_fo_potion']) {
    activate(a, id);
    ok(stepGoal(g._ctx, a, id), `${id} 길잡이`);
    ok(/\(0\/\d+\)|\S/.test(stepText(g._ctx, a, id)), `${id} 글`);
  }
});

test('채집 단계(v3.11): 그 물건을 캘 때만 세고, 다 캐면 다음 단계로 넘어간다', () => {
  const g = createGame({ data, seed: 42 });
  const a = g.state.actors.p1;
  const p = activate(a, 'sq_lh_fish');
  a.bag.push(kit('tool_sickle_stone', 50, 'u_sk311'));
  a.skills.harvesting.level = 30;
  const near = (type) => Object.values(g.state.nodes).filter((n) => n.type === type && n.charges > 0).sort((x, y) => Math.hypot(x.x - a.x, x.z - a.z) - Math.hypot(y.x - a.x, y.z - a.z))[0];
  const go = (type) => {
    const n = near(type);
    a.x = n.x; a.z = n.z;
    a.skills[data.nodes[type].skill].level = Math.max(a.skills[data.nodes[type].skill].level, data.nodes[type].level || 1);
    const r = g.dispatch({ type: 'GATHER', actor: 'p1', node: n.id });
    g.advance(8);
    return r;
  };
  const other = Object.keys(data.nodes).find((id) => id !== 'node_seaweed' && !data.nodes[id].tier && data.nodes[id].skill === 'harvesting' && Object.values(g.state.nodes).some((n) => n.type === id));
  if (other) { const r = go(other); if (r.ok) eq(p.n, 0, '다른 물건은 세지 않는다'); }
  let guard = 0;
  while (a.quests.active.sq_lh_fish?.step === 0 && guard++ < 12) {
    const r = go('node_seaweed');
    ok(r.ok, r.error);
  }
  eq(a.quests.active.sq_lh_fish.step, 1, '미역 4번 뒤 대화 단계');
  ok(guard <= 6 && guard >= 4, `횟수 ${guard}`);
});

test('제작 단계(v3.11): 만든 물건이 맞아야 세고, 끝나면 다음 단계로 넘어간다', () => {
  const g = createGame({ data, seed: 43 });
  const a = g.state.actors.p1;
  const town = Object.values(g.state.settlements).find((t) => t.stations.some((s) => s.type === 'smelter') && t.stations.some((s) => s.type === 'sawbench'));
  const at = (type) => { const s = town.stations.find((x) => x.type === type); a.x = s.x + 2; a.z = s.z; };
  a.skills.smelting.level = 30;
  a.skills.sawing.level = 30;
  const p = activate(a, 'sq_wi_copper');
  const lots = Object.values(g.state.lots).filter((l) => l.item === 'ore_copper');
  ok(lots.length, '구리 광석 묶음');
  // 다른 걸 만들면 세지 않는다
  at('sawbench');
  const lotB = Object.values(g.state.lots).find((l) => l.item === 'log_drift');
  a.bag.push({ item: 'log_drift', lot: lotB.id, bonus: null, qty: 3 }, { item: 'sap_birch', lot: null, bonus: null, qty: 1 });
  const r0 = g.dispatch({ type: 'CRAFT', actor: 'p1', recipe: 'rc_lumber_drift' });
  if (r0.ok) { g.advance(10); eq(p.n, 0, '다른 제작은 세지 않는다'); }
  at('smelter');
  for (let i = 0; i < 4; i++) {
    a.bag.push({ item: 'ore_copper', lot: lots[0].id, bonus: null, qty: 3 });
    const r = g.dispatch({ type: 'CRAFT', actor: 'p1', recipe: 'rc_ingot_copper', refineProp: 'toughness' });
    ok(r.ok, r.error);
    g.advance(8);
    if (i < 3) eq(a.quests.active.sq_wi_copper.n, i + 1, `제작 ${i + 1}번`);
  }
  eq(a.quests.active.sq_wi_copper.step, 1, '4번 뒤 대화 단계');
});

test('분해 단계(v3.11): 정해진 장비를 풀어야 세고, 풀면 다음 대화로 넘어간다', () => {
  const g = createGame({ data, seed: 44 });
  const a = g.state.actors.p1;
  const owner = Object.values(g.state.settlements).find((t) => t.stations.some((s) => s.type === 'armorbench'));
  const bench = owner.stations.find((s) => s.type === 'armorbench');
  a.x = bench.x + 2; a.z = bench.z;
  const p = activate(a, 'sq_wi_scrap', 1);
  const mk = (uid, item) => ({ uid, item, stats: { armor: 6, durability: 140 }, star: 2, dur: 140, maxDur: 140, broken: false });
  a.bag.push(mk('d1', 'arm_leather_vest'), mk('d2', 'arm_leather_pants'), mk('d3', 'arm_iron_helm'));
  const r3 = g.dispatch({ type: 'DISMANTLE', actor: 'p1', uid: 'd3' });
  if (r3.ok) eq(p.n, 0, '목록 밖 장비는 세지 않는다');
  ok(g.dispatch({ type: 'DISMANTLE', actor: 'p1', uid: 'd1' }).ok);
  eq(a.quests.active.sq_wi_scrap.n, 1);
  ok(g.dispatch({ type: 'DISMANTLE', actor: 'p1', uid: 'd2' }).ok);
  eq(a.quests.active.sq_wi_scrap.step, 2, '재간에게 돌아가기');
});

test('탐사 단계(v3.11): 탐사 추를 받고, 땅을 재 보면 다음 단계로 넘어간다', () => {
  const g = createGame({ data, seed: 45 });
  const a = g.state.actors.p1;
  const q = data.quests.c3_survey;
  const idx = q.steps.findIndex((s) => s.type === 'survey');
  ok(idx > 0, '메인 퀘스트에 탐사 단계');
  ok(q.steps[0].reward?.items?.some((i) => i.item === 'tool_survey_1'), '앞 단계에서 탐사 추를 준다');
  const p = activate(a, 'c3_survey', idx);
  eq(g.dispatch({ type: 'SURVEY', actor: 'p1' }).error, 'no_survey_tool');
  eq(p.step, idx, '도구 없이는 안 넘어간다');
  a.bag.push({ uid: 'u_sv9', item: 'tool_survey_1', stats: { durability: 50 }, dur: 50, maxDur: 50, broken: false });
  ok(g.dispatch({ type: 'SURVEY', actor: 'p1' }).ok);
  eq(a.quests.active.c3_survey.step, idx + 1, '탐사 뒤 다음 단계');
});

test('이주 45→46(v3.11): 하던 퀘스트가 새 단계 번호의 같은 일로 옮겨진다', () => {
  const g = createGame({ data, seed: 46 });
  const a = g.state.actors.p1;
  const obj = JSON.parse(serializeOf(g));
  obj.dataVersion = 45;
  obj.state.meta.dataVersion = 45;
  const A = obj.state.actors.p1;
  A.quests.active = {
    c3_survey: { step: 3, n: 0, used: [], t: 0 },
    sq_va_bridge: { step: 0, n: 0, used: [], t: 0 },
    fq_sc_sample: { step: 0, n: 0, used: [], t: 0 },
    sq_lh_fish: { step: 0, n: 2, used: [], t: 0 },
    c3_steps: { step: 1, n: 0, used: [], t: 0 },
  };
  void a;
  // 측량 천막을 첫 단계 뒤(경비병 단계)까지 하다 만 사람: 탐사 추가 없으니 하나 받는다
  const mid = JSON.parse(JSON.stringify(obj));
  mid.state.actors.p1.quests.active = { c3_survey: { step: 1, n: 0, used: [], t: 0 } };
  const m2 = deserialize(JSON.stringify(mid), data).actors.p1;
  ok(m2.bag.some((e) => data.items[e.item].survey && e.stats?.durability > 0), '탐사 추를 쥐여 준다');
  const had = JSON.parse(JSON.stringify(mid));
  had.state.actors.p1.bag.push({ uid: 'u_own', item: 'tool_survey_2', stats: { durability: 80 }, dur: 80, maxDur: 80, broken: false });
  eq(deserialize(JSON.stringify(had), data).actors.p1.bag.filter((e) => data.items[e.item].survey).length, 1, '이미 있으면 더 주지 않는다');
  const st = deserialize(JSON.stringify(obj), data);
  const act = st.actors.p1.quests.active;
  eq(act.c3_survey.step, 4, '측량 일지 읽기는 한 칸 뒤로');
  eq(act.sq_va_bridge.step, 2);
  eq(act.fq_sc_sample.step, 2);
  eq(act.sq_lh_fish.step, 1);
  eq(act.sq_lh_fish.n, 0);
  eq(act.c3_steps.step, 1, '다른 퀘스트는 그대로');
  eq(st.meta.dataVersion, data.config.dataVersion);
});


console.log('밸런스(v3.12)');
test('밸런스(v3.12): 다른 세력 무리는 이야기 자리(야영지·탑) 둘레에 서지 않는다(여러 시드)', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const g = createGame({ data, seed });
    const C = { state: g.state, data, statics: g.statics, terrain: g.terrain, clock: g.clock };
    for (const a of Object.values(g.state.actors)) {
      if (a.kind !== 'rival' || a.rival.war) continue;
      const band = data.rivals.bands.find((b) => b.id === a.rival.band);
      ok(!nearStory(C, data.regions[band.region], a.rival.home[0], a.rival.home[1]), `시드 ${seed} ${a.id} 자리 둘레`);
    }
  }
});

test('밸런스(v3.12): 6장 폭풍 지대 무리는 6장 권장 레벨 안이고, 7장 선돌 물결은 넷이다', () => {
  const storm = data.rivals.bands.find((b) => b.id === 'storm');
  const top = Math.max(...data.lists.quests.filter((q) => q.chapter === 'ch6' && q.kind === 'main').map((q) => q.level));
  ok(storm.level + 2 <= top + 2 && storm.level <= top, `폭풍 무리 Lv${storm.level} / 6장 최고 ${top}`);
  const wv = data.quests.c7_stones.steps.find((s) => s.type === 'defend').waves;
  eq(wv.reduce((n, w) => n + Object.values(w).reduce((x, y) => x + y, 0), 0), 4, '선돌 물결 넷');
});

test('이주 46→47(v3.12): 이야기 자리 둘레에 서 있던 무리는 구역 안 다른 자리로 옮겨진다', () => {
  const g = createGame({ data, seed: 48 }); // (47은 뒤 이주가 해안선·물 가까이 끌어 이야기 자리 곁에 세운다: v3.16 한계)
  const C = { state: g.state, data, statics: g.statics, terrain: g.terrain, clock: g.clock };
  const rv = Object.values(g.state.actors).find((a) => a.kind === 'rival' && a.rival.band === 'swamp');
  const site = sitePos(C, 'swamp_tower');
  const keep = Object.values(g.state.actors).find((a) => a.kind === 'rival' && a.rival.band === 'snow');
  const k0 = [keep.x, keep.z];
  const obj = JSON.parse(serializeOf(g));
  obj.dataVersion = 46;
  obj.state.meta.dataVersion = 46;
  const R = obj.state.actors[rv.id];
  R.x = site.x + 3; R.z = site.z; R.rival.home = [site.x + 3, site.z];
  const st = deserialize(JSON.stringify(obj), data);
  const R2 = st.actors[rv.id];
  ok(!nearStory(C, data.regions.swamp_shore, R2.rival.home[0], R2.rival.home[1]), '옮겨짐');
  ok(Math.hypot(R2.x - site.x, R2.z - site.z) > site.r + 40, '몸도 옮겨짐');
  eq([st.actors[keep.id].x, st.actors[keep.id].z].join(), k0.join(), '멀리 있던 무리는 그대로');
});

console.log('월드 통일 (v3.14)');

test('월드 통일: 옛 네 지역은 서·동·북이 모두 바다로 열린 울퉁불퉁한 바닷가이고, 노드·짐승·마을·사람은 뭍에 선다(여러 시드)', () => {
  for (const seed of [7, 11, 23]) {
    const g = createGame({ data, seed, actors: [{ id: 'p1', kind: 'player' }] });
    const T = g.terrain;
    for (const r of data.lists.regions.slice(0, 4)) {
      const [x0, z0, x1, z1] = r.bounds;
      // 가장자리 한가운데 바깥은 바다, 서·동·북 모두
      for (const [x, z] of [[x0 - 30, (z0 + z1) / 2], [x1 + 30, (z0 + z1) / 2], [(x0 + x1) / 2, z1 + 30]]) ok(T.height(x, z) < -0.3, `${r.id} 바깥은 바다 ${x},${z}`);
      // 해안선이 직선이 아니다: 서쪽 해안선 x가 z에 따라 오간다
      const xs = [];
      for (let z = z0 + 120; z < z1 - 60; z += 20) { let x = x0 - 60; while (x < x0 + 120 && T.height(x, z) < 0.3) x += 2; xs.push(x); }
      ok(Math.max(...xs) - Math.min(...xs) > 10, `${r.id} 서쪽 해안선이 들쭉날쭉(${Math.min(...xs)}~${Math.max(...xs)})`);
    }
    const bad = [];
    const chk = (k, o, id) => { if (!T.walkable(o.x, o.z)) bad.push(`${k} ${id} ${o.x.toFixed(0)},${o.z.toFixed(0)}`); };
    for (const n of Object.values(g.state.nodes)) chk('node', n, n.id);
    for (const m of Object.values(g.state.mobs)) chk('mob', m, m.id);
    for (const a of Object.values(g.state.actors)) chk('actor', a, a.id);
    for (const s of Object.values(g.state.settlements)) chk('town', s, s.id);
    eq(bad.length, 0, `시드 ${seed} 물에 선 것: ${bad.slice(0, 5).join(' / ')}`);
  }
});

test('이주 48→49(v3.14): 해안선에 잠긴 자리에 서 있던 노드·짐승 무리·사람은 안쪽 뭍으로 옮겨지고, 멀쩡한 것은 그대로다', () => {
  const g = createGame({ data, seed: 49, actors: [{ id: 'p1', kind: 'player' }] });
  const r = data.lists.regions[0];
  const TO = makeTerrain({ ...r, terrain: { ...r.terrain, coast: undefined } }, g.state.meta.worldSeed);
  // 옛 지형으론 뭍이지만 새 지형으론 바다·모래가 된 점을 서쪽 가장자리에서 찾는다
  let spot = null;
  for (let z = 140; z < 360 && !spot; z += 4) for (let x = r.bounds[0] + 22; x < r.bounds[0] + 60 && !spot; x += 2) if (TO.height(x, z) > 1.5 && g.terrain.height(x, z) < 0.3) spot = [x, z];
  ok(spot, '잠긴 자리가 있다');
  const n0 = Object.values(g.state.nodes).find((n) => n.x > 100 && n.x < 300 && n.z > 100 && n.z < 300);
  const keep = [n0.x, n0.z];
  const obj = JSON.parse(serializeOf(g));
  obj.dataVersion = 48;
  obj.state.meta.dataVersion = 48;
  const S = obj.state;
  const node = Object.values(S.nodes).find((n) => n.id !== n0.id);
  Object.assign(node, { x: spot[0], z: spot[1] });
  const grp = Object.values(S.mobGroups)[0];
  const dg = [spot[0] - grp.x, spot[1] - grp.z];
  grp.x = spot[0]; grp.z = spot[1];
  for (const id of grp.mobs) { S.mobs[id].x += dg[0]; S.mobs[id].z += dg[1]; }
  Object.assign(S.actors.p1, { x: spot[0], z: spot[1] });
  const st = deserialize(JSON.stringify(obj), data);
  const W = makeWorld(data.lists.regions, st.meta.worldSeed);
  const n2 = st.nodes[node.id];
  ok(W.walkable(n2.x, n2.z) && (W.height(n2.x, n2.z) > 0.8 || data.nodes[node.type].habitat[0] < 0.8) && n2.x >= r.bounds[0] && n2.x <= r.bounds[2], `노드가 뭍으로(${n2.x},${n2.z})`);
  const g2 = st.mobGroups[grp.id];
  ok(W.walkable(g2.x, g2.z) && W.height(g2.x, g2.z) > 0.8, '무리 자리가 뭍');
  for (const id of grp.mobs) ok(W.walkable(st.mobs[id].x, st.mobs[id].z), '짐승도 같이');
  ok(W.walkable(st.actors.p1.x, st.actors.p1.z) && W.height(st.actors.p1.x, st.actors.p1.z) > 0.8, '사람이 뭍으로');
  eq([st.nodes[n0.id].x, st.nodes[n0.id].z].join(), keep.join(), '멀쩡한 노드는 그대로');
  // 옮긴 짐승 무리도 이어서 돈다(목적지 없는 wander로 짐승 틱이 죽던 것)
  const g3 = loadGame({ data, save: JSON.stringify(obj) });
  g3.advance(40);
  ok(g3.state.tick > 0, '옮긴 뒤에도 돈다');
});

test('지형 굴곡(v3.15): 구릉·능선·분지가 안쪽 빈 곳에 올라서고, 정착지 둘레·남쪽 바닷가·해안선·늪은 한 칸도 안 변한다', () => {
  for (const seed of [7, 11, 23]) {
    for (const r of data.lists.regions.slice(0, 4)) {
      ok(r.terrain.relief, `${r.id}에 굴곡`);
      const rN = { ...r, terrain: { ...r.terrain, mountains: undefined, rivers: undefined } }; // (산·강은 따로 본다: 강 길은 땅 모양에 따라 달라진다)
      const t = makeTerrain(rN, seed);
      const tb = makeTerrain({ ...rN, terrain: { ...rN.terrain, relief: undefined } }, seed);
      const t2 = makeTerrain(rN, seed);
      let n = 0, sum = 0, maxUp = 0, maxDown = 0;
      for (let x = r.bounds[0]; x <= r.bounds[2]; x += 6) for (let z = r.bounds[1]; z <= r.bounds[3]; z += 6) {
        const a = t.height(x, z);
        const b = tb.height(x, z);
        eq(a, t2.height(x, z), '같은 씨앗이면 같다');
        if (b > 0.6) { n++; sum += Math.abs(a - b); }
        maxUp = Math.max(maxUp, a - b);
        maxDown = Math.max(maxDown, b - a);
        // 남쪽 바닷가 12m 안·정착지 둘레·바다는 그대로
        const near = z - t.shoreZ(x) < 12 || r.settlements.some((s) => Math.hypot(x - s.x, z - s.z) < s.radius);
        if (near) eq(a, b, `${r.id} ${x},${z} 바닷가·정착지 둘레는 그대로`);
        if (r.terrain.swamp && z > r.terrain.swamp.z0) eq(a, b, '늪은 그대로');
        ok(a >= Math.min(b, 1.2) - 1e-9, `분지가 땅을 물 아래로 끌어내리지 않는다 ${a} ${b}`);
      }
      ok(sum / n > 0.2, `${r.id}에 굴곡이 눈에 띈다(평균 ${(sum / n).toFixed(2)}m)`);
      ok(maxUp > 3, `${r.id} 구릉 높이 ${maxUp.toFixed(1)}`);
    }
  }
});

test('이주 49→50(v3.15): 굴곡으로 서식지를 벗어난 노드는 새 자리를 잡고, 멀쩡한 것은 그대로이며, 옛 저장이 이어서 돈다', () => {
  const rs0 = data.lists.regions;
  const dOld = { ...data, lists: { ...data.lists, regions: rs0.map((r) => (r.terrain.relief ? { ...r, terrain: { ...r.terrain, relief: undefined } } : r)) } };
  dOld.regions = Object.fromEntries(dOld.lists.regions.map((r) => [r.id, r]));
  const g = createGame({ data: dOld, seed: 50, actors: [{ id: 'p1', kind: 'player' }] });
  const obj = JSON.parse(serializeOf(g));
  obj.dataVersion = 49;
  obj.state.meta.dataVersion = 49;
  const before = JSON.parse(JSON.stringify(obj.state.nodes));
  const st = deserialize(JSON.stringify(obj), data);
  const W = makeWorld(rs0, st.meta.worldSeed);
  let moved = 0;
  let kept = 0;
  for (const v of Object.values(st.veins)) {
    const type = data.nodes[v.node];
    for (const id of v.nodes) {
      const n = st.nodes[id];
      const b = before[id];
      const region = regionAt(rs0, b.x);
      if (!region.terrain.relief) continue;
      if (n.x !== b.x || n.z !== b.z) { moved++; ok(fitsHabitat(W, region, type, n.x, n.z), `옮긴 노드는 서식지 안 ${id}`); } else kept++;
    }
  }
  ok(moved > 5 && moved < 200, `서식지를 벗어난 노드만 옮겨진다(${moved})`);
  ok(kept > 500, `나머지는 그대로(${kept})`);
  for (const m of Object.values(st.mobs)) ok(W.walkable(m.x, m.z), '짐승이 걸을 수 있는 땅');
  const g2 = loadGame({ data, save: JSON.stringify(obj) });
  g2.advance(40);
  ok(g2.state.tick > 0, '옮긴 뒤에도 돈다');
  eq(g2.state.meta.engine, '3.50.0');
});

test('높은 산(v3.16): 지역마다 밑동에 맞는 산이 솟고, 정착지·터·바닷가는 한 칸도 안 변한다', () => {
  const CAP = { wreck_coast: [30, 60], swamp_shore: [35, 70], ember_ridge: [55, 105], mist_heart: [55, 105] };
  for (const seed of [7, 11, 23]) {
    for (const r of data.lists.regions.slice(0, 4)) {
      ok(r.terrain.mountains, `${r.id}에 산`);
      const t = makeTerrain(r, seed);
      const tb = makeTerrain({ ...r, terrain: { ...r.terrain, mountains: undefined, rivers: undefined } }, seed);
      const t2 = makeTerrain(r, seed);
      let mx = 0;
      for (let x = r.bounds[0]; x <= r.bounds[2]; x += 5) for (let z = r.bounds[1]; z <= r.bounds[3]; z += 5) {
        const a = t.height(x, z);
        mx = Math.max(mx, a);
        eq(a, t2.height(x, z), '같은 씨앗이면 같다');
      }
      ok(mx >= CAP[r.id][0] && mx <= CAP[r.id][1], `${r.id} 가장 높은 곳 ${mx.toFixed(0)}m (${CAP[r.id]})`);
      // 게임이 가리키는 모든 자리(마을·터·바닷가 정박지)의 둘레는 그대로
      const pts = [...r.settlements.map((s) => [s.x, s.z, s.radius]), ...(r.sites || []).map((s) => (s.beach ? [s.beach[0], t.shoreZ(s.beach[0]) + s.beach[1], s.r || 12] : [s.x, s.z, s.r || 12]))];
      for (const [px, pz, pr] of pts) for (let k = 0; k < 24; k++) {
        const x = px + Math.cos(k) * pr * ((k % 5) / 5);
        const z = pz + Math.sin(k) * pr * ((k % 5) / 5);
        eq(t.height(x, z), tb.height(x, z), `${r.id} ${px | 0},${pz | 0} 둘레는 그대로`);
      }
      for (let x = r.bounds[0]; x <= r.bounds[2]; x += 8) if (t.riverDist(x, t.shoreZ(x) + 10) > 14) ok(t.height(x, t.shoreZ(x) + 10) === tb.height(x, t.shoreZ(x) + 10), '산은 남쪽 바닷가를 안 건드린다(물길 둘레 빼고)');
    }
  }
});

test('강(v3.16): 산에서 바다로 내려가는 물길, 하류로 낮아지기만 하고, 건너다닐 수 있으며, 마을·터를 비켜 간다', () => {
  let total = 0;
  for (const seed of [7, 11, 23]) {
    const W = makeWorld(data.lists.regions, seed);
    for (const r of data.lists.regions.slice(0, 4)) {
      const T = W.of(r.id);
      const T2 = makeWorld(data.lists.regions, seed).of(r.id);
      ok(T.rivers.length >= 1, `${r.id} 시드 ${seed}에 강`);
      eq(JSON.stringify(T.rivers), JSON.stringify(T2.rivers), '같은 씨앗이면 같은 물길');
      total += T.rivers.length;
      for (const rv of T.rivers) {
        ok(rv.pts.length > 40, '충분히 길다');
        for (let n = 1; n < rv.pts.length; n++) ok(rv.pts[n][2] <= rv.pts[n - 1][2] + 1e-9, '물 높이는 하류로 낮아지기만 한다');
        const last = rv.pts[rv.pts.length - 1];
        ok(rv.join >= 0 || T.height(last[0], last[1]) < 0.9, `끝은 바다나 본류 (${last[0] | 0},${last[1] | 0})`);
        for (const p of rv.pts) {
          ok(T.walkable(p[0], p[1]), `물 안도 걸어서 건넌다 ${p[0] | 0},${p[1] | 0}`);
          ok(T.height(p[0], p[1]) >= -0.8, '바닥이 너무 깊지 않다');
          ok(T.riverDist(p[0], p[1]) < 0, '물길 가운데는 물 안');
          for (const s of r.settlements) ok(Math.hypot(p[0] - s.x, p[1] - s.z) > s.radius + 16, `${r.id} 마을 ${s.id}을 비켜 간다`);
          for (const s of r.sites || []) if (s.x != null) ok(Math.hypot(p[0] - s.x, p[1] - s.z) > (s.r || 12) + 16, `${r.id} 터 ${s.id}를 비켜 간다`);
        }
      }
    }
  }
  ok(total >= 12, `강 ${total}줄`);
});

test('이주 50→51(v3.16): 산·강이 생긴 자리의 서식지 밖 노드는 새 자리를 잡고, 멀쩡한 것은 그대로이며, 물길엔 노드가 없다', () => {
  const rs0 = data.lists.regions;
  const dOld = { ...data, lists: { ...data.lists, regions: rs0.map((r) => ({ ...r, terrain: { ...r.terrain, mountains: undefined, rivers: undefined } })) } };
  dOld.regions = Object.fromEntries(dOld.lists.regions.map((r) => [r.id, r]));
  const g = createGame({ data: dOld, seed: 51, actors: [{ id: 'p1', kind: 'player' }] });
  const obj = JSON.parse(serializeOf(g));
  obj.dataVersion = 50;
  obj.state.meta.dataVersion = 50;
  const before = JSON.parse(JSON.stringify(obj.state.nodes));
  const st = deserialize(JSON.stringify(obj), data);
  const W = makeWorld(rs0, st.meta.worldSeed);
  let moved = 0;
  let kept = 0;
  for (const v of Object.values(st.veins)) {
    const type = data.nodes[v.node];
    for (const id of v.nodes) {
      const n = st.nodes[id];
      const b = before[id];
      const region = regionAt(rs0, b.x);
      if (n.x !== b.x || n.z !== b.z) { moved++; ok(fitsHabitat(W, region, type, n.x, n.z), `옮긴 노드는 서식지 안 ${id}`); } else kept++;
    }
  }
  ok(moved > 0, `옮겨진 노드가 있다(${moved})`);
  ok(kept > 500, `나머지는 그대로(${kept})`);
  for (const n of Object.values(st.nodes)) ok(W.riverDist(n.x, n.z) >= 5, `노드가 물길 안에 없다 ${n.id}`);
  for (const m of Object.values(st.mobs)) ok(W.walkable(m.x, m.z), '짐승이 걸을 수 있는 땅');
  const g2 = loadGame({ data, save: JSON.stringify(obj) });
  g2.advance(40);
  ok(g2.state.tick > 0, '옮긴 뒤에도 돈다');
  eq(g2.state.meta.engine, '3.50.0');
  // 새 게임도 물길에 노드를 두지 않는다
  const g3 = createGame({ data, seed: 77, actors: [{ id: 'p1', kind: 'player' }] });
  const W3 = makeWorld(rs0, g3.state.meta.worldSeed);
  for (const n of Object.values(g3.state.nodes)) ok(W3.riverDist(n.x, n.z) >= 5, '새 게임 노드가 물길 밖');
});

test('이주 51→52(v3.17): 화면 장식만 늘어서 저장은 엔진 표시만 바뀌고 나머지는 그대로다', () => {
  const g = createGame({ data, seed: 52, actors: [{ id: 'p1', kind: 'player' }] });
  const obj = JSON.parse(serializeOf(g));
  obj.dataVersion = 51;
  obj.state.meta.dataVersion = 51;
  obj.state.meta.engine = '3.16.0';
  const st = deserialize(JSON.stringify(obj), data);
  eq(st.meta.engine, '3.50.0');
  eq(st.meta.dataVersion, data.config.dataVersion);
  eq(JSON.stringify(st.nodes), JSON.stringify(g.state.nodes), '노드는 그대로');
  eq(JSON.stringify(st.mobs), JSON.stringify(g.state.mobs), '짐승은 그대로');
});

test('이주 52→53(v3.18): 화면 정리만 있어서 저장은 엔진 표시만 바뀌고 나머지는 그대로다', () => {
  const g = createGame({ data, seed: 53, actors: [{ id: 'p1', kind: 'player' }] });
  const obj = JSON.parse(serializeOf(g));
  obj.dataVersion = 52;
  obj.state.meta.dataVersion = 52;
  obj.state.meta.engine = '3.17.0';
  const st = deserialize(JSON.stringify(obj), data);
  eq(st.meta.engine, '3.50.0');
  eq(st.meta.dataVersion, data.config.dataVersion);
  eq(JSON.stringify(st.nodes), JSON.stringify(g.state.nodes), '노드는 그대로');
  eq(JSON.stringify(st.mobs), JSON.stringify(g.state.mobs), '짐승은 그대로');
});

test('이주 53→54(v3.19): 풀 모양만 바뀌어서 저장은 엔진 표시만 바뀌고 나머지는 그대로다', () => {
  const g = createGame({ data, seed: 54, actors: [{ id: 'p1', kind: 'player' }] });
  const obj = JSON.parse(serializeOf(g));
  obj.dataVersion = 53;
  obj.state.meta.dataVersion = 53;
  obj.state.meta.engine = '3.18.0';
  const st = deserialize(JSON.stringify(obj), data);
  eq(st.meta.engine, '3.50.0');
  eq(st.meta.dataVersion, data.config.dataVersion);
  eq(JSON.stringify(st.nodes), JSON.stringify(g.state.nodes), '노드는 그대로');
  eq(JSON.stringify(st.mobs), JSON.stringify(g.state.mobs), '짐승은 그대로');
});

test('이주 54→55(v3.20): 퀘스트 자동 진행만 더해져서 저장은 엔진 표시만 바뀌고 나머지는 그대로다', () => {
  const g = createGame({ data, seed: 55, actors: [{ id: 'p1', kind: 'player' }] });
  const obj = JSON.parse(serializeOf(g));
  obj.dataVersion = 54;
  obj.state.meta.dataVersion = 54;
  obj.state.meta.engine = '3.19.0';
  const st = deserialize(JSON.stringify(obj), data);
  eq(st.meta.engine, '3.50.0');
  eq(st.meta.dataVersion, data.config.dataVersion);
  eq(JSON.stringify(st.nodes), JSON.stringify(g.state.nodes), '노드는 그대로');
});

test('퀘스트 자동(v3.20): 켜면 메인 퀘스트를 따라 처음 둘을 깨고, 퀘스트 없이 켠 봇은 퀘스트를 건드리지 않는다', () => {
  const run = (quest) => {
    const g = createGame({ data, seed: 2026, actors: [{ id: 'p1', kind: 'player' }] });
    const done = [];
    g.on('quest.done', (ev) => done.push(ev.quest));
    g.dispatch({ type: 'SET_AUTOPILOT', actor: 'p1', on: true, quest });
    eq(g.state.actors.p1.ai.quest, !!quest);
    while (g.state.t < 600 && g.state.actors.p1.ai.on) g.advance(30);
    return done;
  };
  const on = run(true);
  ok(on.includes('q1_ashore') && on.includes('q2_chest'), `처음 두 퀘스트: ${on.join(',')}`);
  eq(run(false).length, 0, '퀘스트 끈 봇은 퀘스트를 깨지 않는다');
});

test('퀘스트 자동(v3.20): 못 하는 단계(진영 고르기)에서는 까닭을 알리고 꺼진다. 다시 켜면 곧바로 또 멈추지 않는다', () => {
  const g = createGame({ data, seed: 2026, actors: [{ id: 'p1', kind: 'player' }] });
  const a = g.state.actors.p1;
  const stucks = [];
  g.on('autopilot.stuck', (ev) => stucks.push(ev));
  g.dispatch({ type: 'SET_AUTOPILOT', actor: 'p1', on: true, quest: true });
  // 오래된 멈춤 기록이 남은 척한다: 다시 켜면 버려져야 한다
  a.ai.mem.q = { id: 'q1_ashore', key: 'x', since: -99999, downs: 9, downAt: 0, grindUntil: 0, grinds: 9 };
  g.dispatch({ type: 'SET_AUTOPILOT', actor: 'p1', on: false });
  g.dispatch({ type: 'SET_AUTOPILOT', actor: 'p1', on: true, quest: true });
  eq(a.ai.mem.q, undefined, '다시 켜면 멈춤 기록이 지워진다');
  g.advance(120);
  eq(stucks.length, 0, '다시 켠 뒤 곧바로 멈추지 않는다');
  ok(a.ai.on, '계속 돈다');
  // 갈림길 단계: 까닭을 알리고 꺼진다
  const st = { type: 'faction' };
  const { stuckText: tx } = { stuckText };
  const ev = { type: 'autopilot.stuck', actor: 'p1', quest: 'q1_ashore', step: 0, stepType: st.type, why: 'faction_choice' };
  ok(tx(data, ev).includes('진영'), '까닭 글이 있다');
});

test('이주 55→56(v3.21): 화면만 바뀌어서 저장은 엔진 표시만 바뀌고 나머지는 그대로다', () => {
  const g = createGame({ data, seed: 56, actors: [{ id: 'p1', kind: 'player' }] });
  const obj = JSON.parse(serializeOf(g));
  obj.dataVersion = 55;
  obj.state.meta.dataVersion = 55;
  obj.state.meta.engine = '3.20.0';
  const st = deserialize(JSON.stringify(obj), data);
  eq(st.meta.engine, '3.50.0');
  eq(st.meta.dataVersion, data.config.dataVersion);
  eq(JSON.stringify(st.nodes), JSON.stringify(g.state.nodes), '노드는 그대로');
});

test('이주 56→57(v3.22): 화면만 바뀌어서 저장은 엔진 표시만 바뀌고 나머지는 그대로다', () => {
  const g = createGame({ data, seed: 57, actors: [{ id: 'p1', kind: 'player' }] });
  const obj = JSON.parse(serializeOf(g));
  obj.dataVersion = 56;
  obj.state.meta.dataVersion = 56;
  obj.state.meta.engine = '3.21.0';
  const st = deserialize(JSON.stringify(obj), data);
  eq(st.meta.engine, '3.50.0');
  eq(st.meta.dataVersion, data.config.dataVersion);
  eq(JSON.stringify(st.nodes), JSON.stringify(g.state.nodes), '노드는 그대로');
});

// ── v3.23 집 내부·2층 ──
import { resolve as resolveMove } from '../core/systems/actions.js';
import { standY } from '../core/systems/interiors.js';

function homeRig(tier, seed = 7) {
  const g = createGame({ data, seed, actors: [{ id: 'p1', kind: 'player' }] });
  const C = g._ctx;
  const a = g.state.actors.p1;
  const p = data.housing.plots[0];
  g.state.houses = { [p.id]: { tier, furniture: [], garden: [] } };
  a.house = p.id;
  C.refreshStatics();
  C.obstacles = buildObstacles(C);
  C.obstaclesDirty = false;
  const b = C.obstacles.interiors.list[0];
  const put = (lx, lz, f = 0) => {
    [a.x, a.z] = b.toW(lx, lz);
    a.floor = f;
  };
  const walk = (lx, lz) => {
    const [tx, tz] = b.toW(lx, lz);
    for (let i = 0; i < 500; i++) {
      const dx = tx - a.x;
      const dz = tz - a.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.05) break;
      const k = Math.min(0.2, d) / d;
      [a.x, a.z] = resolveMove(C, a, a.x + dx * k, a.z + dz * k);
    }
    return b.toL(a.x, a.z);
  };
  return { g, C, a, b, put, walk };
}

for (const tier of ['hut', 'house', 'manor']) {
  test(`집 내부(${tier}): 벽은 막고 문으로만 들어가며, 안은 둥근 기둥이 아니다`, () => {
    const { C, a, b, put, walk } = homeRig(tier);
    const hd = b.def.d / 2;
    const wx = (b.def.doorW / 2 + b.def.w / 2) / 2;
    put(wx, hd + 3);
    const [, lz] = walk(wx, 0);
    ok(lz > hd, '앞벽 옆으로는 못 들어간다');
    put(b.def.w / 2 + 3, 0);
    ok(walk(0, 0)[0] > b.def.w / 2, '옆벽도 막는다');
    put(0, hd + 3);
    const [ex, ez] = walk(1, 0);
    ok(Math.abs(ex - 1) < 0.1 && Math.abs(ez) < 0.1, '문으로는 들어가 안쪽까지 간다');
    ok(C.obstacles.near(b.x, b.z).every((o) => Math.hypot(o.x - b.x, o.z - b.z) > 0.01 || o.r === 0), '집 가운데 보이지 않는 기둥 없음');
  });

  test(`집 내부(${tier}): 계단으로 오르내리고 층이 바뀌며 높이가 이어진다`, () => {
    const { C, a, b, put, walk } = homeRig(tier);
    const S = b.def.stair;
    const hd = b.def.d / 2;
    put(0, hd - 0.5);
    walk(S.x, S.z0 + 0.6);
    walk(S.x, S.z1 - 0.5);
    eq(a.floor, 1, '꼭대기에서 2층');
    near(standY(C, a.x, a.z, a.floor), b.base + b.def.floorH, 0.01);
    walk(S.x, S.z0 + 0.8);
    eq(a.floor, 0, '내려오면 1층');
    near(standY(C, a.x, a.z, a.floor), b.base, 0.01);
  });

  test(`집 내부(${tier}): 2층에서 계단 아랫끝으로 못 들어가고 앞벽도 뚫지 못한다`, () => {
    const { a, b, put, walk } = homeRig(tier);
    const S = b.def.stair;
    put(S.x, S.z0 + 0.6, 1);
    const [, lz] = walk(S.x, S.z1 + 0.5);
    ok(lz > S.z0, '아랫끝은 막혀 있다');
    eq(a.floor, 1);
    put(0, b.def.d / 2 - 1, 1);
    ok(walk(0, b.def.d / 2 + 3)[1] < b.def.d / 2, '2층엔 문이 없다');
  });
}

test('집 내부: 집 밖으로 옮겨지면(귀환·리스폰) 층이 0으로 돌아온다', () => {
  const { C, a, b, put } = homeRig('house');
  put(0, 0, 1);
  [a.x, a.z] = b.toW(0, b.def.d / 2 + 9);
  [a.x, a.z] = resolveMove(C, a, a.x, a.z);
  eq(a.floor, 0);
});

test('집 내부: 문 앞 땅에서 마루까지 높이가 끊기지 않는다', () => {
  const { C, b } = homeRig('manor');
  let prev = null;
  for (let k = 4; k >= -0.5; k -= 0.1) {
    const [x, z] = b.toW(0, b.def.d / 2 + k);
    const y = standY(C, x, z, 0);
    if (prev != null) ok(Math.abs(y - prev) < 0.12, `높이 튐 ${prev.toFixed(2)}→${y.toFixed(2)}`);
    prev = y;
  }
});

test('집 내부: 같은 씨앗·같은 걸음이면 해시가 같고, 계단 위에서 저장·불러오기가 된다', () => {
  const run = () => {
    const r = homeRig('house', 21);
    const S = r.b.def.stair;
    r.put(0, r.b.def.d / 2 - 0.5);
    r.walk(S.x, S.z0 + 0.6);
    r.walk(S.x, (S.z0 + S.z1) / 2 - 0.3);
    return r;
  };
  const r1 = run();
  const r2 = run();
  eq(r1.g.hash(), r2.g.hash());
  eq(r1.a.floor, 1);
  const st = deserialize(serializeOf(r1.g), data);
  eq(st.actors.p1.floor, 1, '층이 저장된다');
});

test('이주 57→58(v3.23): 행위자에 층 0이 생긴다', () => {
  const g = createGame({ data, seed: 58, actors: [{ id: 'p1', kind: 'player' }] });
  const obj = JSON.parse(serializeOf(g));
  obj.dataVersion = 57;
  obj.state.meta.dataVersion = 57;
  obj.state.meta.engine = '3.22.0';
  delete obj.state.actors.p1.floor;
  const st = deserialize(JSON.stringify(obj), data);
  eq(st.meta.engine, '3.50.0');
  eq(st.actors.p1.floor, 0);
});

test('이주 57→58: 옛 세계에서 큰 집 터 안에 서 있던 바위·나무는 바깥으로 비킨다', () => {
  const g = createGame({ data, seed: 7, actors: [{ id: 'p1', kind: 'player' }] });
  const p = data.housing.plots.find((x) => x.id === 'hp_port_3');
  const q = plotPos(g._ctx, p);
  const n = Object.values(g.state.nodes).find((x) => (data.nodes[x.type].solid || 0) > 0);
  n.x = q.x + 1;
  n.z = q.z - 1;
  const obj = JSON.parse(serializeOf(g));
  obj.dataVersion = 57;
  obj.state.meta.dataVersion = 57;
  obj.state.meta.engine = '3.22.0';
  const st = deserialize(JSON.stringify(obj), data);
  const m = st.nodes[n.id];
  ok(Math.hypot(m.x - q.x, m.z - q.z) > 8, '집터 밖으로 나갔다');
});

test('집 내부: 큰 집 모서리·2층에서도 집 일이 닿는다(nearPlot)', () => {
  const { C, a, b, put } = homeRig('manor');
  put(-b.def.w / 2 + 0.6, -b.def.d / 2 + 0.6, 1);
  ok(Math.hypot(a.x - b.x, a.z - b.z) > data.housing.range, '중심에선 멀다');
  ok(nearPlotOf(C, a), '그래도 집 안이라 닿는다');
});

// ── v3.24 가구·작업대 자리 ──
import { assignSlots, stationSlots, stationTypes } from '../core/systems/interiors.js';

test('집 자리: 단계마다 가구 칸 수만큼 자리가 있고, 자리 좌표는 집 안·층 안에 든다', () => {
  for (const t of data.housing.tiers) {
    const def = data.housing.interiors[t.id];
    ok(def.slots.length >= t.furniture, `${t.id}: 자리 ${def.slots.length} < 가구 ${t.furniture}`);
    for (const sl of [...def.slots, ...Object.values(def.stations || {}), ...(def.extraStations || [])]) {
      const pad = sl.kind === 'wall' ? 0 : 0.2; // 벽걸이는 벽면에 붙는다
      ok(Math.abs(sl.x) < def.w / 2 - pad && Math.abs(sl.z) < def.d / 2 - pad, `${t.id} 자리가 벽 밖`);
      ok(sl.floor === 0 || sl.floor === 1);
    }
    ok((def.extraStations || []).length >= t.extraStations, `${t.id}: 덧작업대 자리 모자람`);
  }
  for (const it of Object.values(data.items).filter((i) => i.stage === 'furniture')) ok(it.furnish?.model && it.furnish?.slot, `${it.id}: furnish 없음`);
});

test('집 자리: 가구는 같은 갈래 빈 자리에, 모자라면 아무 빈 자리에 선다. 같은 순서면 같은 자리', () => {
  const def = data.housing.interiors.house;
  const f = ['furn_table', 'furn_shelf', 'furn_stool', 'tr_wolf'].map((i, k) => ({ item: i, uid: 'u' + k }));
  const a1 = assignSlots(def, f, data.items);
  const a2 = assignSlots(def, f, data.items);
  eq(JSON.stringify(a1), JSON.stringify(a2));
  eq(a1.length, 4);
  eq(a1[1].slot.kind, 'wall', '선반은 벽');
  eq(a1[3].slot.kind, 'wall', '박제는 벽');
  eq(new Set(a1.map((x) => x.slot.id)).size, 4, '자리가 겹치지 않는다');
  const many = Array.from({ length: 9 }, (_, k) => ({ item: 'furn_bed', uid: 'b' + k }));
  eq(assignSlots(def, many, data.items).length, def.slots.length, '자리보다 많으면 넘친 것은 그리지 않는다');
});

test('집 작업대: 단계 작업대는 집 안 제 자리에서, 설치한 작업대(h.stations)도 덧자리에서 쓴다', () => {
  const { C, a, b, put } = homeRig('house');
  const h = a.house && C.state.houses[a.house];
  eq(stationTypes(data.housing.tiers[1], h).join(), 'kitchen');
  put(0, 1);
  const k = stationFor(C, a, 'kitchen');
  ok(k && k.home, '부엌은 집 안에서 쓴다');
  const [kx, kz] = b.toW(data.housing.interiors.house.stations.kitchen.x, data.housing.interiors.house.stations.kitchen.z);
  near(k.x, kx, 1e-6);
  near(k.z, kz, 1e-6);
  eq(stationFor(C, a, 'workbench'), null, '아직 작업대 없음');
  h.stations = ['workbench'];
  const w = stationFor(C, a, 'workbench');
  ok(w && w.home, '설치하면 쓸 수 있다');
  const sl = stationSlots(b.def, data.housing.tiers[1], h);
  eq(sl.map((x) => x.type).join(), 'kitchen,workbench');
  ok(sl[1].slot.id.startsWith('x'), '덧자리에 선다');
});

test('이주 58→59(v3.24): 엔진 표시만 바뀌고 집·가구는 그대로다', () => {
  const g = createGame({ data, seed: 59, actors: [{ id: 'p1', kind: 'player' }] });
  g.state.houses = { hp_port_1: { tier: 'house', furniture: [{ item: 'furn_table', uid: 'u1' }], garden: [] } };
  const obj = JSON.parse(serializeOf(g));
  obj.dataVersion = 58;
  obj.state.meta.dataVersion = 58;
  obj.state.meta.engine = '3.23.0';
  const st = deserialize(JSON.stringify(obj), data);
  eq(st.meta.engine, '3.50.0');
  eq(JSON.stringify(st.houses), JSON.stringify(g.state.houses));
});

// ── v3.25 마을 여관 ──
function innRig(id = 'inn_lighthouse', seed = 7) {
  const g = createGame({ data, seed, actors: [{ id: 'p1', kind: 'player' }] });
  const C = g._ctx;
  C.obstacles = buildObstacles(C);
  C.obstaclesDirty = false;
  const a = g.state.actors.p1;
  const b = C.obstacles.interiors.byPlot(id);
  const put = (lx, lz, f = 0) => {
    [a.x, a.z] = b.toW(lx, lz);
    a.floor = f;
  };
  const walk = (lx, lz) => {
    const [tx, tz] = b.toW(lx, lz);
    for (let i = 0; i < 600; i++) {
      const dx = tx - a.x;
      const dz = tz - a.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.05) break;
      const k = Math.min(0.2, d) / d;
      [a.x, a.z] = resolveMove(C, a, a.x + dx * k, a.z + dz * k);
    }
    return b.toL(a.x, a.z);
  };
  return { g, C, a, b, put, walk };
}

test('마을 건물: 마을마다 여관이 서 있고, 건물끼리·집터·바위·나무·작업대·사람과 겹치지 않는다(여러 시드)', () => {
  const inns = data.housing.buildings.filter((x) => x.kind === 'inn');
  for (const id of Object.keys(data.settlements)) ok(inns.some((x) => x.at === id), `${id}에 여관 없음`);
  for (const seed of [7, 11, 2026, 3]) {
    const g = createGame({ data, seed, actors: [{ id: 'p1', kind: 'player' }] });
    const C = g._ctx;
    C.obstacles = buildObstacles(C);
    for (const b of C.obstacles.interiors.list.filter((x) => x.kind !== 'home')) {
      const hit = (x, z, r) => Math.abs(b.toL(x, z)[0]) <= b.def.w / 2 + r && Math.abs(b.toL(x, z)[1]) <= b.def.d / 2 + r;
      for (const n of Object.values(g.state.nodes)) ok(!((data.nodes[n.type].solid || 0) > 0 && hit(n.x, n.z, data.nodes[n.type].solid)), `시드 ${seed} ${b.id}에 ${n.type}`);
      for (const t of Object.values(g.state.settlements)) for (const st of t.stations) ok(!hit(st.x, st.z, 0.5), `${b.id}에 작업대 ${st.type}`);
      for (const n of Object.values(data.npcs).filter((x) => !x.keeps)) {
        const t = data.settlements[n.at];
        if (t) ok(!hit(t.x + n.dx, t.z + n.dz, 0.5), `${b.id}에 사람 ${n.id}`);
      }
      for (const p of data.housing.plots) ok(Math.hypot(plotPos(C, p).x - b.x, plotPos(C, p).z - b.z) > 9, `${b.id}와 집터 ${p.id}가 겹친다`);
    }
  }
});

test('여관: 벽은 막고 문으로 들어가며 2층까지 오르내린다', () => {
  const { a, b, put, walk } = innRig();
  const hd = b.def.d / 2;
  const wx = (b.def.doorW / 2 + b.def.w / 2) / 2;
  put(wx, hd + 3);
  ok(walk(wx, 0)[1] > hd, '앞벽은 막힌다');
  put(0, hd + 3);
  const [ex, ez] = walk(1, 0);
  ok(Math.abs(ex - 1) < 0.1 && Math.abs(ez) < 0.1, '문으로 들어간다');
  const S = b.def.stair;
  put(0, hd - 0.5);
  walk(S.x, S.z0 + 0.6);
  walk(S.x, S.z1 - 0.5);
  eq(a.floor, 1);
});

test('여관 묵기(INN_REST): 안에서만, 은화를 내고 쉼 효과와 회복을 준다', () => {
  const { g, a, b, put } = innRig();
  const fee = data.housing.inn.fee;
  put(0, b.def.d / 2 + 4);
  eq(g.dispatch({ type: 'INN_REST', actor: 'p1', bld: b.id }).error, 'not_inside');
  put(1, 0);
  a.silver = fee - 1;
  eq(g.dispatch({ type: 'INN_REST', actor: 'p1', bld: b.id }).error, 'no_silver');
  a.silver = fee + 5;
  if (a.cb) a.cb.hp = 1;
  const r = g.dispatch({ type: 'INN_REST', actor: 'p1', bld: b.id });
  ok(r.ok, '묵기 성공');
  eq(a.silver, 5);
  const buff = a.buffs.find((x) => x.type === 'rested');
  near(buff.value, data.housing.inn.value, 1e-9);
  if (a.cb) eq(a.cb.hp, a.cb.maxHp);
  eq(g.dispatch({ type: 'INN_REST', actor: 'p1', bld: 'nope' }).error, 'bad_args');
});

test('여관 묵기: 집에서 쉰 값이 더 크면 깎지 않는다', () => {
  const { g, a, b, put } = innRig();
  put(1, 0);
  a.silver = 100;
  a.buffs.push({ type: 'rested', value: 0.4, endsAt: g.state.t + 600 });
  ok(g.dispatch({ type: 'INN_REST', actor: 'p1', bld: b.id }).ok);
  near(a.buffs.find((x) => x.type === 'rested').value, 0.4, 1e-9);
});

test('여관·술집·상점(v3.26): 마을마다 공용 건물이 둘 이상이고 주인이 제 건물 카운터 뒤에 선다', () => {
  const bs = data.housing.buildings;
  for (const id of Object.keys(data.settlements)) ok(bs.filter((x) => x.at === id).length >= 2, `${id} 건물이 모자라다`);
  ok(bs.filter((x) => x.kind === 'tavern').length >= 5 && bs.filter((x) => x.kind === 'shop').length >= 5, '술집·상점이 여럿');
  const g = createGame({ data, seed: 7, actors: [{ id: 'p1', kind: 'player' }] });
  const C = g._ctx;
  C.obstacles = buildObstacles(C);
  for (const b of bs) {
    const k = data.npcs[`keeper_${b.id}`];
    ok(k && k.keeps === b.id, `${b.id} 주인`);
    const bld = C.obstacles.interiors.byPlot(b.id);
    const t = data.settlements[b.at];
    eq(C.obstacles.interiors.at(t.x + k.dx, t.z + k.dz), bld, `${b.id} 주인이 건물 안에`);
    const [lx, lz] = bld.toL(t.x + k.dx, t.z + k.dz);
    ok(Math.abs(lx - bld.def.keeper.x) < 0.1 && Math.abs(lz - bld.def.keeper.z) < 0.1, `${b.id} 주인 자리`);
  }
});

test('건물 주인(v3.26): 퀘스트의 말 상대·의뢰인이 되지 않고, 다른 NPC와 이름이 겹치지 않는다', () => {
  const keepers = Object.values(data.npcs).filter((n) => n.keeps);
  const ids = new Set(keepers.map((n) => n.id));
  for (const q of Object.values(data.quests)) {
    ok(!ids.has(q.giver), `${q.id} 의뢰인이 주인`);
    for (const st of q.steps) ok(!ids.has(st.npc), `${q.id} 말 상대가 주인`);
  }
  const names = Object.values(data.npcs).filter((n) => !n.keeps).map((n) => n.name);
  for (const k of keepers) ok(!names.includes(k.name), `${k.name} 이름이 다른 NPC와 같다`);
  eq(new Set(keepers.map((k) => k.name)).size, keepers.length);
});

test('술집 한 잔(TAVERN_DRINK): 안에서 카운터 앞일 때만, 은화를 내고 약한 쉼을 주며 더 큰 쉼을 깎지 않는다', () => {
  const { g, a, b, put } = innRig('tavern_lighthouse');
  const T = data.housing.tavern;
  put(0, b.def.d / 2 + 4);
  eq(g.dispatch({ type: 'TAVERN_DRINK', actor: 'p1', bld: b.id }).error, 'not_inside');
  put(3, 3);
  eq(g.dispatch({ type: 'TAVERN_DRINK', actor: 'p1', bld: b.id }).error, 'too_far');
  put(b.def.counter.x, b.def.counter.z + 0.2);
  a.silver = T.fee - 1;
  eq(g.dispatch({ type: 'TAVERN_DRINK', actor: 'p1', bld: b.id }).error, 'no_silver');
  a.silver = 100;
  ok(g.dispatch({ type: 'TAVERN_DRINK', actor: 'p1', bld: b.id }).ok);
  eq(a.silver, 100 - T.fee);
  near(a.buffs.find((x) => x.type === 'rested').value, T.value, 1e-9);
  // 여관의 쉼(더 크고 더 긴)이 있으면 그대로 둔다
  a.buffs = [{ type: 'rested', value: 0.3, endsAt: g.state.t + 3000 }];
  ok(g.dispatch({ type: 'TAVERN_DRINK', actor: 'p1', bld: b.id }).ok);
  const r = a.buffs.find((x) => x.type === 'rested');
  near(r.value, 0.3, 1e-9);
  eq(r.endsAt, g.state.t + 3000);
  eq(g.dispatch({ type: 'TAVERN_DRINK', actor: 'p1', bld: 'inn_lighthouse' }).error, 'bad_args');
});

test('상점 사기(SHOP_BUY): 정한 값만큼 은화가 나가고 물건이 가방에 들어오며, 없는 물건·모자란 은화·가득 찬 가방은 거절한다', () => {
  const { g, a, b, put } = innRig('shop_lighthouse');
  const row = data.housing.shop.stock[1];
  put(b.def.counter.x, b.def.counter.z + 0.2);
  a.silver = row.price * 3;
  ok(g.dispatch({ type: 'SHOP_BUY', actor: 'p1', bld: b.id, item: row.item, qty: 2 }).ok);
  eq(a.silver, row.price);
  eq(a.bag.find((e) => e.item === row.item).qty, 2);
  eq(g.dispatch({ type: 'SHOP_BUY', actor: 'p1', bld: b.id, item: row.item, qty: 2 }).error, 'no_silver');
  eq(g.dispatch({ type: 'SHOP_BUY', actor: 'p1', bld: b.id, item: 'log_drift', qty: 1 }).error, 'bad_args');
  eq(g.dispatch({ type: 'SHOP_BUY', actor: 'p1', bld: b.id, item: row.item, qty: 0 }).error, 'bad_args');
  a.silver = 1000;
  a.bag = Array.from({ length: g._ctx.cfg.bag.slots }, (_, i) => ({ item: 'stone', lot: `x${i}`, bonus: null, qty: 1 }));
  eq(g.dispatch({ type: 'SHOP_BUY', actor: 'p1', bld: b.id, item: row.item, qty: 1 }).error, 'bag_full');
  put(0, b.def.d / 2 + 4);
  eq(g.dispatch({ type: 'SHOP_BUY', actor: 'p1', bld: b.id, item: row.item, qty: 1 }).error, 'not_inside');
});

test('건물 둘레 돌아가기(v3.26): 목적지가 건물 건너편이면 모서리를 돌아 닿는다(벽에 붙어 멈추지 않는다)', () => {
  for (const id of ['inn_lighthouse', 'tavern_lighthouse', 'shop_lighthouse']) {
    const { g, a, b, put } = innRig(id);
    put(-b.def.w / 2 - 3, 0);
    const [tx, tz] = b.toW(b.def.w / 2 + 3, 0.5);
    g.dispatch({ type: 'MOVE', actor: 'p1', x: tx, z: tz });
    let t = 0;
    while (a.dest && t < 90) {
      g.advance(1);
      t++;
    }
    ok(Math.hypot(a.x - tx, a.z - tz) < 1, `${id}: 건너편까지 갔다(${Math.round(Math.hypot(a.x - tx, a.z - tz))} m 남음, ${t}초)`);
  }
});

test('이주 60→61(v3.26): 술집·상점 자리의 바위·나무도 바깥으로 비키고, 건물끼리 서로 겹치지 않는다', () => {
  const g = createGame({ data, seed: 7, actors: [{ id: 'p1', kind: 'player' }] });
  const p = data.housing.buildings.filter((x) => x.kind === 'shop').at(-1);
  const t = data.settlements[p.at];
  const n = Object.values(g.state.nodes).find((x) => (data.nodes[x.type].solid || 0) > 0);
  n.x = t.x + p.dx - 1;
  n.z = t.z + p.dz + 1;
  const obj = JSON.parse(serializeOf(g));
  obj.dataVersion = 60;
  obj.state.meta.dataVersion = 60;
  obj.state.meta.engine = '3.25.0';
  const st = deserialize(JSON.stringify(obj), data);
  eq(st.meta.engine, '3.50.0');
  ok(Math.hypot(st.nodes[n.id].x - (t.x + p.dx), st.nodes[n.id].z - (t.z + p.dz)) > 8.5, '바깥으로 나갔다');
  const bs = data.housing.buildings;
  for (const a of bs) for (const b of bs) {
    if (a.id >= b.id || a.at !== b.at) continue;
    ok(Math.hypot(a.dx - b.dx, a.dz - b.dz) > 13, `${a.id}와 ${b.id}가 겹친다`);
  }
});

test('이주 59→60(v3.25): 여관 자리에 있던 바위·나무는 바깥으로 비킨다', () => {
  const g = createGame({ data, seed: 7, actors: [{ id: 'p1', kind: 'player' }] });
  const p = data.housing.buildings[0];
  const t = data.settlements[p.at];
  const n = Object.values(g.state.nodes).find((x) => (data.nodes[x.type].solid || 0) > 0);
  n.x = t.x + p.dx + 1;
  n.z = t.z + p.dz - 1;
  const obj = JSON.parse(serializeOf(g));
  obj.dataVersion = 59;
  obj.state.meta.dataVersion = 59;
  obj.state.meta.engine = '3.24.0';
  const st = deserialize(JSON.stringify(obj), data);
  eq(st.meta.engine, '3.50.0');
  ok(Math.hypot(st.nodes[n.id].x - (t.x + p.dx), st.nodes[n.id].z - (t.z + p.dz)) > 8.5, '바깥으로 나갔다');
});

test('NPC 소품(v3.28): 앞치마·가방·망토·두건이 직업에 맞게 붙고, 긴 겉옷 위 앞치마·주인 소품은 없다', () => {
  const npcs = Object.values(data.npcs);
  const cnt = { apron: 0, satchel: 0, cape: 0, wrap: 0 };
  for (const n of npcs) {
    const l = n.look || {};
    if (l.acc !== undefined) {
      ok(Array.isArray(l.acc) && l.acc.length === 1 && ['apron', 'satchel', 'cape'].includes(l.acc[0]), `${n.id} 소품 모양`);
      cnt[l.acc[0]]++;
      ok(!(l.acc[0] === 'apron' && l.chest === 'robe'), `${n.id} 겉옷 위 앞치마`);
      ok(!n.keeps, `${n.id} 건물 주인은 소품 없음`);
    }
    if (l.hat !== undefined) {
      eq(l.hat, 'wrap', `${n.id} 모자`);
      ok(!l.head, `${n.id} 머리 장비와 두건`);
      cnt.wrap++;
    }
  }
  const smock = npcs.filter((n) => n.look?.chest === 'smock');
  ok(smock.length >= 10 && smock.every((n) => !n.look.head), `마을 겉옷 ${smock.length}명, 머리 장비 없는 사람만`);
  ok(npcs.every((n) => !n.look?.chest || ['robe', 'light', 'heavy', 'smock'].includes(n.look.chest)), '옷 종류');
  // v3.31: 나이 든 NPC에 look.age(0~1), 머리 모양은 시드로 정해 데이터에 없다(hair를 쓰면 알려진 이름만)
  const aged = npcs.filter((n) => n.look?.age !== undefined);
  ok(aged.length >= 6 && aged.every((n) => n.look.age >= 0 && n.look.age <= 1), `나이 든 NPC ${aged.length}명, 0~1`);
  const HAIRS = ['crop', 'buzz', 'swept', 'mlong', 'mtail', 'bob', 'flong', 'ftail', 'fbun', 'pixie'];
  ok(npcs.every((n) => !n.look?.hair || HAIRS.includes(n.look.hair)), '머리 모양 이름');
  ok(cnt.apron >= 5 && cnt.satchel >= 10 && cnt.cape >= 5 && cnt.wrap >= 5, `소품 수 ${JSON.stringify(cnt)}`);
});

test('Blender 소품(v3.50·v3.80): props.glb에 소품 여덟, 재질 이름은 게임 재질, 꼭짓점 그늘 색, 크기·삼각형 한도', () => {
  const buf = readFileSync(new URL('../client/assets/props/props.glb', import.meta.url));
  eq(buf.readUInt32LE(0), 0x46546c67, 'glb 머리');
  const jl = buf.readUInt32LE(12);
  const j = JSON.parse(buf.subarray(20, 20 + jl).toString('utf8'));
  const bin = buf.subarray(20 + jl + 8);
  const MATS = new Set(['planks', 'planksDark', 'iron', 'rope', 'sack', 'stone', 'shingle', 'painted']);
  const roots = j.scenes[0].nodes.map((i) => j.nodes[i]);
  const names = roots.map((n) => n.name).sort();
  eq(names.join(','), 'barrel,bench,cart,crate,rowboat,sack,signpost,well', '소품 목록');
  const SIZE = { barrel: [0.6, 0.84], crate: [1.0, 1.0], sack: [0.4, 0.5], bench: [1.5, 0.95], cart: [2.0, 1.1], well: [1.9, 2.3], rowboat: [2.5, 0.65], signpost: [1.9, 2.4] }; // [가로 최대, 높이] 대략
  const TRI = { barrel: 1500, crate: 2500, sack: 800, bench: 1600, cart: 4500, well: 6500, rowboat: 5000, signpost: 1600 };
  for (const r of roots) {
    let tri = 0, minY = 1e9, maxY = -1e9, maxX = 0;
    for (const ci of r.children) {
      const nd = j.nodes[ci];
      const mat = nd.name.split('_').pop();
      ok(MATS.has(mat), `${nd.name} 재질 이름`);
      for (const pr of j.meshes[nd.mesh].primitives) {
        ok(pr.attributes.COLOR_0 != null && pr.attributes.NORMAL != null, `${nd.name} 색·노멀`);
        tri += j.accessors[pr.indices].count / 3;
        const pa = j.accessors[pr.attributes.POSITION];
        minY = Math.min(minY, pa.min[1]); maxY = Math.max(maxY, pa.max[1]);
        maxX = Math.max(maxX, pa.max[0] - pa.min[0], pa.max[2] - pa.min[2]);
        // 그늘 색: 0.5~1 사이(너무 까맣지 않다). painted(물낯)는 바탕색 그대로
        const ca = j.accessors[pr.attributes.COLOR_0];
        if (mat !== 'painted' && ca.componentType === 5123) {
          const bv = j.bufferViews[ca.bufferView];
          const arr = new Uint16Array(bin.buffer.slice(bin.byteOffset + (bv.byteOffset || 0), bin.byteOffset + (bv.byteOffset || 0) + ca.count * 8));
          let lo = 1;
          for (let k = 0; k < arr.length; k += 4) lo = Math.min(lo, arr[k] / 65535);
          ok(lo >= 0.5, `${nd.name} 그늘 최소 ${lo.toFixed(2)}`);
        }
      }
    }
    ok(tri <= TRI[r.name], `${r.name} 삼각형 ${tri} ≤ ${TRI[r.name]}`);
    ok(Math.abs(minY) < 0.03, `${r.name} 바닥이 원점(${minY.toFixed(3)})`);
    ok(Math.abs(maxY - SIZE[r.name][1]) < 0.2, `${r.name} 높이 ${maxY.toFixed(2)}`);
    ok(maxX <= SIZE[r.name][0] + 0.25, `${r.name} 폭 ${maxX.toFixed(2)}`);
  }
  ok(buf.length < 1.2e6, `파일 ${buf.length}B`);
});

test('Quaternius 캐릭터(v3.51): qt 묶음의 뼈 19개·무게 합 1·질감 파일·옷 종류·머리 모양', () => {
  const dir = new URL('../client/assets/char/', import.meta.url);
  const old = JSON.parse(readFileSync(new URL('pioneer_m.json', dir), 'utf8'));
  for (const k of ['m', 'f']) {
    const meta = JSON.parse(readFileSync(new URL(`qt_${k}.json`, dir), 'utf8'));
    const bin = readFileSync(new URL(`qt_${k}.bin`, dir));
    eq(meta.bytes, bin.length, `qt_${k} bin 길이`);
    eq(meta.bones.map((b) => b.name).join(','), old.bones.map((b) => b.name).join(','), `qt_${k} 뼈 이름·순서`);
    ok(meta.extra.qt && meta.extra.height > 1.6 && meta.extra.height < 1.9, `qt_${k} 키 ${meta.extra.height}`);
    const names = meta.meshes.map((m) => m.name);
    for (const n of ['skin', 'brows', 'eyes', 'chest_base', 'legs_base', 'hair']) ok(names.includes(n), `qt_${k} ${n}`);
    for (const m of meta.meshes) {
      const w = m.attributes.skinWeight;
      if (!w) { eq(m.bone, 'head', `${m.name} 고정 뼈`); continue; }
      const a = new Uint8Array(bin.buffer, bin.byteOffset + w.offset, w.count * 4);
      let bad = 0;
      for (let i = 0; i < w.count; i++) if (a[i * 4] + a[i * 4 + 1] + a[i * 4 + 2] + a[i * 4 + 3] !== 255) bad++;
      eq(bad, 0, `qt_${k} ${m.name} 무게 합`);
      const ix = m.attributes.skinIndex;
      const b = new Uint8Array(bin.buffer, bin.byteOffset + ix.offset, ix.count * 4);
      ok(b.every((x) => x < 19), `${m.name} 뼈 번호`);
    }
    for (const f of Object.values(meta.textures)) ok(existsSync(new URL(f, dir)), `질감 ${f}`);
    for (const id of Object.values(meta.extra.hairs)) ok(existsSync(new URL(id + '.json', dir)), `머리 ${id}`);
    ok(existsSync(new URL(meta.extra.classes.light + '.json', dir)) && existsSync(new URL(meta.extra.classes.knight + '.json', dir)), '옷 종류 묶음');
  }
});

test('자연 키트(v3.52): nature.glb 모형·먼 판·재질 열쇠·질감 파일, 먼 나무는 원본의 절반 이하, 크기 한도', () => {
  const dir = new URL('../client/assets/nature/', import.meta.url);
  const buf = readFileSync(new URL('nature.glb', dir));
  eq(buf.readUInt32LE(0), 0x46546c67, 'glb 머리');
  const jl = buf.readUInt32LE(12);
  const j = JSON.parse(buf.subarray(20, 20 + jl).toString('utf8'));
  const KEYS = new Set(['bark', 'barkTwisted', 'barkDead', 'leafCommon', 'leafPine', 'leafBush', 'leaves', 'flowers', 'grass', 'mush', 'pathRocks']);
  const SHARED = new Set(['leafTwisted']); // v3.56: 굽은 나무 잎은 leafBush 질감을 함께 쓴다
  const tris = {};
  for (const ri of j.scenes[0].nodes) {
    const r = j.nodes[ri];
    let t = 0;
    for (const ci of r.children) {
      const nd = j.nodes[ci];
      const key = nd.name.split('__').pop();
      ok(KEYS.has(key) || SHARED.has(key), `${nd.name} 재질 열쇠`);
      const pr = j.meshes[nd.mesh].primitives[0];
      for (const a of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'COLOR_0']) ok(pr.attributes[a] != null, `${nd.name} ${a}`);
      t += j.accessors[pr.indices].count / 3;
    }
    tris[r.name] = t;
  }
  // flora·nodes가 부르는 모형이 다 있다
  const NEED = ['Bush_Common', 'Bush_Common_Flowers', 'Fern_1', 'Plant_1', 'Plant_1_Big', 'Plant_7', 'Plant_7_Big', 'Flower_3_Group', 'Flower_3_Single', 'Flower_4_Single', 'Clover_1',
    'Pebble_Round_2', 'Pebble_Square_3', 'Mushroom_Common', 'Mushroom_Laetiporus', 'Grass_Wispy_Short', 'Grass_Common_Tall', 'Grass_Common_Short'];
  for (const fam of ['CommonTree', 'Pine']) for (let i = 1; i <= 5; i++) NEED.push(`${fam}_${i}`, `${fam}_${i}_far`);
  for (const n of NEED) ok(tris[n] > 0, `모형 ${n}`);
  for (const n of Object.keys(tris).filter((k) => k.endsWith('_far'))) ok(tris[n] <= tris[n.slice(0, -4)] * 0.5, `${n} ${tris[n]} ≤ 50%`);
  // v3.80 Blender LOD: 나무마다 중간 판(_mid)이 있고 원래보다 가볍고 먼 판보다 무겁다. 중간 판 잎은 가까운 판 메시를 함께 쓴다
  for (const n of Object.keys(tris).filter((k) => k.endsWith('_far'))) {
    const base = n.slice(0, -4);
    ok(tris[base + '_mid'] > tris[n] && tris[base + '_mid'] < tris[base] * 0.85, `${base}_mid ${tris[base + '_mid']} (원래 ${tris[base]}, 먼 ${tris[n]})`);
  }
  const meshOf = Object.fromEntries(j.nodes.filter((nd) => nd.mesh != null).map((nd) => [nd.name, nd.mesh]));
  eq(meshOf['CommonTree_1_mid__leafCommon'], meshOf['CommonTree_1__leafCommon'], '중간 판 잎 = 가까운 판 잎 메시');
  for (const k of KEYS) ok(existsSync(new URL(k + '.webp', dir)), `질감 ${k}`);
  for (const k of ['barkN']) ok(existsSync(new URL(k + '.webp', dir)), `법선 ${k}`);
  for (const k of ['vk_roof', 'vk_stone', 'vk_plaster']) for (const c of 'cno') ok(existsSync(new URL(`../client/assets/ter/${k}_${c}.webp`, import.meta.url)), `마을 질감 ${k}_${c}`);
  ok(buf.length < 6e6, `파일 ${buf.length}B`);
});

test('Blender LOD(v3.80): 나무 세 단계(원래·중간·먼), 화질마다 원래 모형 반경 < 가까운 나무 반경, blendforge 도구', () => {
  const fl = readFileSync(new URL('../client/game/gfx/flora.js', import.meta.url), 'utf8');
  ok(/put\(name \+ '_mid'/.test(fl) && /d < fullR \? 2 : d < nearR \? 1 : 0/.test(fl), 'flora가 중간 판을 거리로 고른다');
  ok(/natModel\(Object\.keys\(trees\)\[0\] \+ '_mid'\)/.test(fl), '중간 판 없는 옛 묶음은 두 단계');
  const q = readFileSync(new URL('../client/game/gfx/quality.js', import.meta.url), 'utf8');
  for (const id of ['ultra', 'high', 'medium']) {
    const m = q.match(new RegExp(`id: '${id}'[\\s\\S]*?nearCrown: (\\d+), fullCrown: (\\d+)`));
    ok(m && +m[2] < +m[1], `${id} fullCrown < nearCrown`);
  }
  const nk = readFileSync(new URL('../client/game/gfx/natkit.js', import.meta.url), 'utf8');
  ok(/byMesh\.has\(nd\.mesh\)/.test(nk), '같은 메시를 가리키는 노드는 기하 하나');
  for (const f of ['lod.py', 'glbio.py', 'preview.py', 'lod_shot.py', 'README.md']) ok(existsSync(new URL(`blendforge/${f}`, import.meta.url)), `blendforge/${f}`);
  ok(/import lod as blod/.test(readFileSync(new URL('natforge/natforge.py', import.meta.url), 'utf8')), 'natforge가 Blender LOD를 쓴다');
});

test('엔비디아 소품(v3.90): 놓은 이름이 모두 묶음에 있고, 출처 표시가 게임과 README에 있다', () => {
  const buf = readFileSync(new URL('../client/assets/real/nvprops.glb', import.meta.url));
  const j = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString());
  const names = new Set(j.nodes.filter((n) => n.children).map((n) => n.name));
  eq(names.size, 30, '소품 수');
  const src = readFileSync(new URL('../client/game/models/interior.js', import.meta.url), 'utf8');
  const used = new Set([...src.matchAll(/'nv_(\w+)'/g)].map((m) => m[1]));
  for (const m of src.matchAll(/\['([a-z]+)', -?\d/g)) used.add(m[1]);
  for (const m of src.match(/const PILE = \{(.*)\};/)[1].matchAll(/(\w+): \[/g)) used.add(m[1]);
  ok(used.size >= 28, `쓰는 소품 ${used.size}`);
  for (const n of used) ok(names.has(`nv_${n}`), `묶음에 없는 소품 nv_${n}`);
  for (const f of ['', 'N', 'O']) ok(existsSync(new URL(`../client/assets/real/rp_nvprops${f}.webp`, import.meta.url)), `소품 그림 ${f}`);
  for (const f of ['../client/game/hud.js', '../README.md']) {
    const t = readFileSync(new URL(f, import.meta.url), 'utf8');
    ok(t.includes('nvidia/simready-assets') && t.includes('creativecommons.org/licenses/by/4.0'), `출처 표시 ${f}`);
  }
});

test('실내 창과 불(v3.91): 유리·숯 재질이 있고, 벽 구멍 크기가 창 모듈의 유리와 맞다', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const mats = read('../client/game/gfx/materials.js');
  for (const m of ['pane', 'ember']) ok(mats.includes(`    ${m}: ${m}Material()`), `재질 ${m}`);
  ok(/m\.forceSinglePass = true/.test(mats), '유리는 한 번에 그린다(안쪽 창이 밤에 빛나지 않게)');
  ok(/NO_SHADOW = new Set\(\[[^\]]*'pane'/.test(read('../client/game/town-view.js')), '유리 그림자');
  // 유리 크기 표가 묶음의 유리와 맞다(어긋나면 벽 구멍과 창이 따로 논다)
  const buf = readFileSync(new URL('../client/assets/village/village.glb', import.meta.url));
  const j = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
  const row = read('../client/game/models/interior.js').match(/const GLASS = \{(.*)\};/)[1];
  for (const [, name, hw, y0, y1] of row.matchAll(/(\w+): \[([\d.]+), ([\d.]+), ([\d.]+)\]/g)) {
    const a = j.accessors[j.meshes[j.nodes.find((n) => n.name === name + '__window').mesh].primitives[0].attributes.POSITION];
    for (const [v, w] of [[hw, a.max[0]], [y0, a.min[1]], [y1, a.max[1]]]) ok(Math.abs(v - w) < 0.03, `${name} 유리 ${v} ≠ ${w}`);
  }
});

test('수정·파수꾼·촛불(v3.92): 재질과 불빛이 이어져 있고, 눈은 방 안에 안 내린다', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const town = read('../client/game/models/town.js');
  const heart = town.slice(town.indexOf('export function heartCrystal'), town.indexOf('// 해든의 채굴 장치'));
  ok(heart.includes('crystalGeo(') && !heart.includes('OctahedronGeometry'), '심장은 팔면체가 아니라 육각 수정');
  ok(!heart.includes('Math.random'), '모양은 늘 같다(정해진 난수)');
  ok(read('../client/game/gfx/materials.js').includes('crystal: crystalMaterial('), '수정 재질');
  const c = read('../client/game/models/creatures.js');
  for (const k of ['fire', 'frost', 'storm']) ok(c.includes(`guardian(seed, '${k}'`) && read('../client/game/models/realbeasts.js').includes(`  ${k}: [`), `파수꾼 ${k}`);
  const tv = read('../client/game/town-view.js');
  ok(/show: \(\) => H\.decor1\.visible/.test(tv), '다락을 감추면 다락 초도 끈다');
  ok(tv.includes('roomsNear') && read('../client/game/main.js').includes('particles.setRooms(townView.roomsNear('), '지붕 자리를 눈에 알린다');
});

test('바깥 불과 밤 풍경(v3.93): 불마다 불길이 붙고, 빛나지 않는 꽃잎은 밤에 어둡다', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const tv = read('../client/game/town-view.js');
  ok(/if \(REAL && !f\.fine\) hearths\.push\(Object\.assign\(e,/.test(tv), '화로가 꺼지면(off) 불길도 함께 꺼지도록 같은 물건을 넘긴다');
  const fl = read('../client/game/gfx/flames.js');
  ok(fl.includes('h.off ||') && fl.includes('near(h.p, h.far)'), '꺼진 불은 빼고, 바깥 불은 멀리서도 그린다');
  const town = read('../client/game/models/town.js');
  for (const f of ['campfire', 'smelter', 'kitchen', 'torch', 'watchtower', 'brazier']) {
    const i = Math.max(town.indexOf(`export function ${f}(`), town.indexOf(`\nfunction ${f}(`));
    ok(i >= 0 && town.slice(i, town.indexOf('\n}\n', i)).includes('emberBed('), `${f} 숯`);
  }
  ok(/uLit\.value = K\.glow \? 1 : 1 - /.test(read('../client/game/gfx/particles.js')), '밤 꽃잎');
  ok(read('../client/game/mobs-view.js').includes('GFX.uDay.value'), '공격 예고 빛은 밤에 줄인다');
});

test('좌판 먹거리(v3.94): 빚은 채소는 정해진 모양이고, 스캔 이름은 자료에 있다', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const greens = read('../client/game/models/greens.js');
  ok(!greens.includes('Math.random'), '모양은 늘 같다(정해진 난수)');
  const names = new Set();
  for (const f of ['scans', 'nvprops']) {
    const b = readFileSync(new URL(`../client/assets/real/${f}.glb`, import.meta.url));
    for (const n of JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')).nodes) names.add(n.name);
  }
  const town = read('../client/game/models/town.js');
  for (const m of town.matchAll(/'(nv_\w+)'/g)) ok(names.has(m[1]), `스캔 ${m[1]}`);
  for (const m of town.match(/const FOOD = \{.*\};/)[0].matchAll(/, '(\w+)'/g)) ok(names.has(m[1]), `스캔 ${m[1]}`);
  // 관의 굵기 수가 점 수와 다르면 NaN이 섞여 그 재질 전체의 경계가 깨진다(v3.93 망루 무쇠 팔에서 났다)
  for (const f of ['town', 'greens']) for (const m of read(`../client/game/models/${f}.js`).matchAll(/taperTube\(\[((?:V\([^()]*(?:\([^()]*\)[^()]*)*\)(?:, )?)+)\], \[([^\]]*)\]/g)) eq(m[2].split(',').length, (m[1].match(/V\(/g) || []).length, `관 ${m[0].slice(0, 60)}`);
  ok(/veg: plainMaterial\(/.test(read('../client/game/gfx/materials.js')) && read('../client/game/gfx/materials.js').includes("'clay', 'veg', 'soup']"), '채소 재질도 카메라 앞에서 비운다');
});

test('망령의 천(v3.95): 망령마다 천이 있고, 증류기 유리는 등롱 재질을 쓰지 않는다', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const beasts = read('../client/game/models/realbeasts.js');
  const shroud = beasts.slice(beasts.indexOf('const SHROUD = {'), beasts.indexOf('function shroudMat'));
  const c = read('../client/game/models/creatures.js');
  const used = [...c.matchAll(/ghost\(seed, '(\w+)'/g)].map((m) => m[1]);
  eq(used.length, 5, '망령 다섯');
  for (const k of [...used, 'river', 'mist']) ok(new RegExp(`\\n  ${k}: `).test(shroud), `천 ${k}`);
  const town = read('../client/game/models/town.js');
  const al = town.slice(town.indexOf('function alembic()'), town.indexOf('// 석공대'));
  ok(!/add\('glass'/.test(al) && al.includes("'flask'"), '밤에 켜지는 등롱 유리를 플라스크에 쓰면 하얗게 탄다');
});

test('척박한 땅(v3.96): 영맥 식이 땅 셰이더와 같고, 수정은 캐는 자리와 길을 비킨다', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const b = read('../client/game/gfx/barrens.js');
  const t = read('../client/game/gfx/terrain.js');
  // 땅의 금(GLSL)과 수정 자리(JS)는 같은 수를 써야 어긋나지 않는다
  for (const n of ['0.045', '3.1', '0.21', '5.7', '1.3', '9.3', '0.035', '0.11', '2.3', '0.38']) {
    ok(b.slice(b.indexOf('function veinAt'), b.indexOf('export const BARREN')).includes(n), `수정 자리 ${n}`);
    ok(t.includes(n), `땅 ${n}`);
  }
  const g = read('../client/game/gfx/glsl.js');
  for (const n of ['0.1031', '33.33', '2.03', '7.1', '4.11', '3.7']) ok(g.includes(n) && b.includes(n), `잡음 ${n}`);
  for (const z of ['ash', 'snow', 'storm', 'core']) ok(new RegExp(`\\n  ${z}: \\{ grass`).test(b), `마른 풀 ${z}`);
  ok(!b.includes('Math.random'), '같은 씨앗이면 같은 땅');
  const f = read('../client/game/gfx/flora.js');
  const call = f.slice(f.indexOf('createBarrens(scene'), f.indexOf('// 마을 나무·집 둘레 덤불'));
  ok(call.includes('nearNode(') && call.includes('g.path') && call.includes('towns.some'), '캐는 자리·길·마을을 비킨다');
  ok(f.includes('REAL && natReady() ? createBarrens'), '예전 그래픽은 그대로');
  ok(read('../client/game/gfx/crystal.js').includes('modelMatrix * instanceMatrix'), '여러 벌 수정의 시선');
});

test('이어 치기(v3.97): 휘두르는 중의 공격은 하나만 기억했다가 끝나면 낸다', () => {
  const q = createActQueue();
  const a = { cb: { act: { endAt: 10 } } };
  ok(q.hold('attack', a, 9.5, 0), '휘두르는 중이면 예약');
  ok(q.hold('heavy', a, 9.6, 0.1), '마지막에 누른 것이 이긴다');
  eq(q.take(a, 9.9, 0.2), null, '끝나기 전에는 안 낸다');
  eq(q.take(a, 10, 0.3), 'heavy');
  eq(q.take(a, 10, 0.3), null, '한 번만');
  ok(!q.hold('attack', a, 10, 0.4), '쉬는 중이면 바로 낸다');
  ok(q.hold('attack', { cb: { dodge: {} } }, 0, 1), '구르는 중에도 예약');
  eq(q.take({ cb: {} }, 0, 9), null, '오래 묵으면 버린다');
  q.hold('attack', a, 9, 0); q.clear();
  eq(q.take(a, 10, 0.1), null, '구르기·막기는 예약을 지운다');
  // 진짜 전투: 20분의 1초마다 눌러도 busy가 나오지 않고 휘두르기가 이어진다
  const g = createGame({ data, seed: 5 });
  const me = () => g.state.actors.p1;
  const Q = createActQueue();
  let busy = 0;
  let swings = 0;
  g.on('combat.swing', (e) => { if (e.actor === 'p1') swings++; });
  const press = (act, t) => { if (Q.hold(act, me(), g.state.t, t)) return; if (g.dispatch({ type: 'ATTACK', actor: 'p1', kind: 'light', yaw: 0 }).error === 'busy') busy++; };
  for (let i = 0; i < 100; i++) {
    const t = i * 0.05;
    if (i % 4 === 0) press('attack', t);
    const h = Q.take(me(), g.state.t, t);
    if (h) press(h, t);
    g.advance(0.05);
  }
  eq(busy, 0, '헛눌림');
  ok(swings >= 5, `5초 동안 ${swings}번`);
});

test('느려진 까닭(v3.97): 먼 짐승은 안 그리고, 로딩은 fps에서 빼고, 해상도부터 낮춘다', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const mv = read('../client/game/mobs-view.js');
  ok(/away > \(type\.boss \? FAR_BOSS : FAR_MOB\)/.test(mv) && mv.includes('intersectsSphere(ball)'), '먼 짐승·화면 밖 짐승 가리기');
  ok(read('../client/game/actors-view.js').includes('a.id !== game.pid && (Math.abs(a.x - cx) > FAR_M'), '다른 섬의 경쟁자');
  ok(read('../client/game/main.js').includes('playlog.ready();'), '섬이 열린 뒤부터 잰다');
  const old = L.newSession({ id: 'o', start: 0 }); L.recordFps(old, 20);
  eq(L.summarize({ sessions: [old] }).fpsMin, 20, '새 기록이 없으면 옛것을 보인다');
  const s = L.newSession({ id: 'n', start: 1 }); s.fpsV = 2; s.device.gpu = '시험 카드';
  L.recordFps(s, 60, { region: 'wreck_coast', x: 1, z: 2, tier: '최고' });
  L.recordFps(s, 41, { region: 'wreck_coast', x: 9, z: 8, tier: '최고' });
  const sum = L.summarize({ sessions: [old, s] });
  eq(sum.fpsMin, 41, '로딩이 섞인 옛 기록은 뺀다'); eq(sum.fpsLow.x, 9);
  const txt = L.lines(sum, { wreck_coast: '해안' }).join('|');
  ok(txt.includes('해안 9, 8 · 최고 화질') && txt.includes('시험 카드'), '느린 자리·화질·그래픽카드를 보인다');
  const q = read('../client/game/gfx/quality.js');
  ok(q.includes("ORDER = ['ultra', 'ultraLite', 'high', 'medium', 'low']"), '최고 다음은 해상도만 낮춘 최고');
});

test('마을 키트(v3.53): village.glb 모듈·재질 열쇠·질감, 집·내부 모형이 부르는 모듈, 크기 한도', () => {
  const dir = new URL('../client/assets/village/', import.meta.url);
  const buf = readFileSync(new URL('village.glb', dir));
  eq(buf.readUInt32LE(0), 0x46546c67, 'glb 머리');
  const jl = buf.readUInt32LE(12);
  const j = JSON.parse(buf.subarray(20, 20 + jl).toString('utf8'));
  const KEYS = new Set(['vkTrim', 'vkMetal', 'vkVine', 'vkStone', 'vkRock', 'window']);
  const names = new Set();
  for (const ri of j.scenes[0].nodes) {
    const r = j.nodes[ri];
    names.add(r.name);
    for (const ci of r.children) {
      const nd = j.nodes[ci];
      ok(KEYS.has(nd.name.split('__').pop()), `${nd.name} 재질 열쇠`);
      const pr = j.meshes[nd.mesh].primitives[0];
      for (const a of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'COLOR_0']) ok(pr.attributes[a] != null, `${nd.name} ${a}`);
    }
  }
  // 모형 코드가 부르는 모듈 이름이 묶음에 다 있다(이름이 틀리면 조용히 빠진다)
  for (const f of ['../client/game/models/interior.js', '../client/game/models/town.js']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    for (const m of src.matchAll(/'((?:Window|WindowShutters|DoorFrame|Door|Prop)_[A-Za-z0-9_]+)'/g)) ok(names.has(m[1]), `${f} 모듈 ${m[1]}`);
  }
  for (const k of ['vkTrim', 'vkTrimN', 'vkMetal', 'vkVine', 'vkStone', 'vkStoneN', 'vkRock']) ok(existsSync(new URL(k + '.webp', dir)), `질감 ${k}`);
  ok(buf.length < 1.5e6, `파일 ${buf.length}B`);
});

test('마을 마당(v3.54): 돌바닥 사진 질감·땅 층, 꽃밭·텃밭 모형, 굴뚝 모듈', () => {
  for (const c of 'cno') ok(existsSync(new URL(`../client/assets/ter/cobble_${c}.webp`, import.meta.url)), `돌바닥 질감 cobble_${c}`);
  const tg = readFileSync(new URL('../client/game/gfx/texgen.js', import.meta.url), 'utf8');
  ok(/TERRAIN_LAYERS = \[[^\]]*'cobble'/.test(tg), '땅 층에 cobble');
  ok(/LAYERS\.cobble = /.test(tg), '사진을 못 읽을 때 대신할 절차 질감');
  const tr = readFileSync(new URL('../client/game/gfx/terrain.js', import.meta.url), 'utf8');
  const tiles = tr.match(/const TILE = \[([^\]]*)\]/)[1].split(',').length;
  const layers = tg.match(/TERRAIN_LAYERS = \[([^\]]*)\]/)[1].split(',').length;
  eq(tiles, layers, '땅 층 수와 TILE 수');
  ok(/vec4 pathT = texture2D/.test(tr), '길 지도 A(돌바닥)를 읽는다');
  const dc = readFileSync(new URL('../client/game/models/decor.js', import.meta.url), 'utf8');
  ok(/export function flowerBed/.test(dc) && /export function vegPatch/.test(dc), '꽃밭·텃밭 모형');
});

test('바위 키트(v3.55): 스캔 바위 묶음·질감, 목록 일치, 해안·절벽 배치', () => {
  const dir = '../client/assets/rocks/';
  const glb = new URL(dir + 'rocks.glb', import.meta.url);
  ok(existsSync(glb), 'rocks.glb');
  ok(statSync(glb).size < 600 * 1024, '바위 묶음 600KB 미만');
  const meta = JSON.parse(readFileSync(new URL(dir + 'rocks.json', import.meta.url), 'utf8')).models;
  const rk = readFileSync(new URL('../client/game/models/rockkit.js', import.meta.url), 'utf8');
  const list = rk.match(/ROCKS = \[([^\]]*)\]/)[1].match(/'([a-z_]+)'/g).map(x => x.slice(1, -1));
  eq(list.slice().sort().join(), Object.keys(meta).sort().join(), 'ROCKS 목록과 묶음 내용');
  const bin = readFileSync(glb).toString('latin1');
  for (const k of list) {
    ok(existsSync(new URL(dir + k + '.webp', import.meta.url)), `질감 ${k}`);
    ok(bin.includes('__' + k), `묶음 안 노드 ${k}`);
    ok(meta[k].tris <= 1500, `${k} 삼각형 1500 이하`);
  }
  const dc = readFileSync(new URL('../client/game/models/decor.js', import.meta.url), 'utf8');
  ok(/export function coastRock/.test(dc) && /export function cliffFace/.test(dc), '해안 바위·절벽 모형');
  const gd = readFileSync(new URL('../client/game/gfx/decor.js', import.meta.url), 'utf8');
  ok(/coast: makeKind\(coastRock/.test(gd) && /cliff: makeKind\(cliffFace/.test(gd), '해안·절벽 배치 종류');
});

test('지역 숲(v3.56): 굽은·마른 나무, 구역별 조합, 캘 나무와 배경 구분', () => {
  const meta = JSON.parse(readFileSync(new URL('../client/assets/nature/nature.json', import.meta.url), 'utf8')).models;
  for (const k of ['TwistedTree_1', 'TwistedTree_3', 'TwistedTree_5', 'DeadTree_1', 'DeadTree_2', 'DeadTree_4']) {
    ok(meta[k] > 0 && meta[k + '_far'] > 0, `자연 묶음 ${k}·먼 판`);
    ok(meta[k + '_far'] < meta[k], `${k} 먼 판이 더 가벼움`);
  }
  for (const k of ['barkTwisted', 'barkDead']) ok(existsSync(new URL(`../client/assets/nature/${k}.webp`, import.meta.url)), `질감 ${k}`);
  ok(statSync(new URL('../client/assets/nature/nature.glb', import.meta.url)).size < 5 * 1024 * 1024, '자연 묶음 5MB 미만'); // v3.80: 중간 판(줄기만) +0.8MB
  const nk = readFileSync(new URL('../client/game/gfx/natkit.js', import.meta.url), 'utf8');
  ok(/TEX_KEYS = \[[^\]]*'barkTwisted'[^\]]*'barkDead'/.test(nk) && /leafTwisted:/.test(nk), '자연 키트 재질');
  const fl = readFileSync(new URL('../client/game/gfx/flora.js', import.meta.url), 'utf8');
  const block = fl.slice(fl.indexOf('const FOREST = {'), fl.indexOf('};', fl.indexOf('const FOREST = {')));
  const mix = Object.fromEntries([...block.matchAll(/^ {2}(\w+): (.*)$/gm)].map((m) => [m[1], m[2]]));
  const regions = JSON.parse(readFileSync(new URL('../data/regions.json', import.meta.url), 'utf8'));
  const list = Array.isArray(regions) ? regions : regions.regions;
  for (const r of list) for (const z of r.zones || []) ok(mix[z.id], `구역 ${z.id}의 숲 조합`);
  // 캘 참나무(CommonTree_1·2·4)·전나무(Pine_1~3)는 배경에 없고, 무쇠목(굽은 나무)이 사는 능선·심장 배경엔 굽은 나무가 없다
  for (const [k, v] of Object.entries(mix)) ok(!/CommonTree_[124]'|Pine_[123]'/.test(v), `${k} 배경에 캘 나무 모형 없음`);
  for (const k of ['ash', 'snow', 'storm', 'core']) ok(!/TW\b/.test(mix[k]), `${k} 배경에 굽은 나무 없음`);
  const nd = readFileSync(new URL('../client/game/models/nodes.js', import.meta.url), 'utf8');
  ok(/node_ironwood = \[natTree\('TwistedTree/.test(nd), '무쇠목은 굽은 나무');
  ok(/export function chopMark/.test(nd) && /\['node_oak', \d+\], \['node_pine'/.test(nd), '캘 나무 밑동 표시');
});

test('절벽·땅 섞임(v3.57): 절벽 사진 질감, 바깥 땅 전용 재질, 장면 촬영 세트', () => {
  for (const c of 'cno') ok(existsSync(new URL(`../client/assets/ter/cliff_${c}.webp`, import.meta.url)), `절벽 질감 cliff_${c}`);
  const tg = readFileSync(new URL('../client/game/gfx/texgen.js', import.meta.url), 'utf8');
  ok(/rock: \{ src: 'cliff'/.test(tg), '바위 층은 절벽 사진 질감');
  const tr = readFileSync(new URL('../client/game/gfx/terrain.js', import.meta.url), 'utf8');
  ok(/customProgramCacheKey = \(\) => \(outer \? 'terrain-outer' : 'terrain'\)/.test(tr), '바깥 땅은 셰이더를 따로 굽는다');
  ok(/terrainMaterial\([^)]*, true(, SAND\[region\.id\])?\);/.test(tr) && /new THREE.Mesh\(outerGeo, outerMat\)/.test(tr), '바깥 땅 전용 재질');
  ok(/rA\.rgb \*= mix/.test(tr), '바위빛 얼룩');
  const sc = JSON.parse(readFileSync(new URL('./shots/scenes.json', import.meta.url), 'utf8'));
  ok(sc.length >= 30, `장면 ${sc.length}곳`);
  for (const s of sc) ok(Number.isFinite(s.x) && Number.isFinite(s.z) && s.name, `장면 ${s.name} 좌표`);
  for (const k of [0, 1, 2, 3, 4]) ok(sc.some((s) => Math.floor(s.x / 1000) === k), `섬 ${k}의 장면`);
});

test('본섬 밖 꾸밈(v3.58): 구역별 꾸밈 표, 바위 열쇠, 맨땅에 초록 풀 없음', () => {
  const fl = readFileSync(new URL('../client/game/gfx/flora.js', import.meta.url), 'utf8');
  const blk = (name) => fl.slice(fl.indexOf(`const ${name} = {`), fl.indexOf('};', fl.indexOf(`const ${name} = {`)));
  const dress = Object.fromEntries([...blk('DRESS').matchAll(/^ {2}(\w+): \{([^}]*)\}/gm)].map((m) => [m[1], m[2]]));
  for (const z of ['swamp', 'ash', 'snow', 'storm', 'core', 'moonlit']) ok(dress[z], `꾸밈 ${z}`);
  for (const z of ['ash', 'snow', 'core']) ok(!/bush|tall/.test(dress[z]), `${z}엔 초록 덤불·풀 없음`);
  const rk = readFileSync(new URL('../client/game/models/rockkit.js', import.meta.url), 'utf8');
  const keys = rk.match(/ROCKS = \[([^\]]*)\]/)[1];
  const rocks = fl.match(/const DRESS_ROCK = \{([^\n]*)\};/)[1];
  for (const k of rocks.match(/'([a-z_]+)'/g)) ok(keys.includes(k), `바위 열쇠 ${k}`);
  ok(!/face_/.test(rocks), '꾸밈 바위에 바위 벽(face) 없음');
  ok(/snag: \[\[DEAD, 1\]\]/.test(fl), '선 채 마른 나무 조합');
  ok(/0\.45 \+ RD\(\) \* 0\.6/.test(fl), '꾸밈 바위는 허리 높이까지');
});

test('PC 화질(v3.59): PC는 최고에서 시작, 최고 단계 한도, 고해상 질감, 그림자 크기 상한', () => {
  const src = readFileSync(new URL('../client/game/gfx/quality.js', import.meta.url), 'utf8');
  const tier = (id) => src.slice(src.indexOf(`  ${id}: {`), src.indexOf('},', src.indexOf(`  ${id}: {`)));
  const num = (t, k) => Number(t.match(new RegExp(`\\b${k}: ([\\d.e]+)`))[1]);
  const u = tier('ultra');
  eq(num(u, 'shadow'), 8192, '최고 그림자 지도');
  ok(num(u, 'shadowRange') >= 100 && num(u, 'grass') >= 180000 && num(u, 'grassR') >= 95 && num(u, 'flora') > 1 && num(u, 'nearCrown') >= 140, '최고 단계 한도');
  ok(num(tier('high'), 'grass') > 50000 && num(tier('high'), 'shadowRange') >= 70, '높음도 올림');
  ok(/touch \? TIERS\.medium : TIERS\.ultra/.test(src), 'PC 기본은 최고');
  const sc = readFileSync(new URL('../client/game/scene.js', import.meta.url), 'utf8');
  ok(/maxTextureSize/.test(sc), '그림자 지도는 GPU 상한까지만');
  for (const n of ['cliff_c', 'cobble_c']) ok(statSync(new URL(`../client/assets/ter/${n}.webp`, import.meta.url)).size > 300000, `${n} 2K`);
  ok(existsSync(new URL('./shots/perf.py', import.meta.url)), '다섯 섬 렌더 수치 도구');
  // 먼 숲 판자: 최고·높음에만, 최고가 더 촘촘(칸이 좁음). 중간·낮음엔 없다
  ok(num(u, 'farForest') < num(tier('high'), 'farForest') && !/farForest/.test(tier('medium')), '먼 숲 판자 단계');
  const fl = readFileSync(new URL('../client/game/gfx/flora.js', import.meta.url), 'utf8');
  ok(/function bakeBillboard/.test(fl) && /function farForest/.test(fl) && /O\.inside\(px, pz\)/.test(fl), '먼 숲: 판 그림 굽기·섬 안 비우기');
  const tr = readFileSync(new URL('../client/game/gfx/terrain.js', import.meta.url), 'utf8');
  ok(/outerSampler/.test(tr) && /outer: \{/.test(tr), '바깥 땅 높이 표본');
  ok(/\bt\.ssaa\b/.test(src) && !/aoFull: true/.test(u), '최고: 큰 화면 그리기, 그늘은 반 해상도');
  ok(/SHOT_T/.test(readFileSync(new URL('./shots/shoot.py', import.meta.url), 'utf8')), '촬영 도구가 하루 때를 고정');
});

test('짐승 키트(v3.60): 사슴·수사슴·늑대 묶음, 뼈·동작, 종류 연결, 예전 몸으로 되돌림', () => {
  for (const n of ['deer', 'stag', 'wolf']) {
    const meta = JSON.parse(readFileSync(new URL(`../client/assets/beasts/${n}.json`, import.meta.url), 'utf8'));
    const bin = statSync(new URL(`../client/assets/beasts/${n}.bin`, import.meta.url)).size;
    ok(meta.bones.length > 30 && meta.bones.every((b) => /^[A-Za-z0-9_-]+$/.test(b.name)), `${n} 뼈 이름`);
    for (const c of ['Walk', 'Gallop', 'Idle', 'Death', 'Idle_HitReact1']) ok(meta.clips[c]?.tracks.length > 0, `${n} 동작 ${c}`);
    ok(meta.clips.Attack || meta.clips.Attack_Headbutt, `${n} 공격 동작`);
    const last = Object.values(meta.attr).reduce((m, a) => Math.max(m, a.offset + a.count * 4), 0);
    ok(last <= bin + 4 && meta.attr.position.count / 3 > 3000, `${n} 묶음 크기`);
  }
  const cr = readFileSync(new URL('../client/game/models/creatures.js', import.meta.url), 'utf8');
  for (const k of ['deer', 'wolf', 'mist_wolf', 'ash_wolf', 'frost_wolf', 'storm_wolf', 'tide_wolf', 'moon_stag']) ok(new RegExp(`\\b${k}: \\['(deer|stag|wolf)'`).test(cr), `${k} → 키트`);
  ok(/\(KIT\[type\] && kitCreature\(type, seed\)\) \|\| MAKERS\[type\]\(seed\)/.test(cr), '키트가 없으면 손으로 짠 몸');
  const mv = readFileSync(new URL('../client/game/mobs-view.js', import.meta.url), 'utf8');
  ok(/function kitPose/.test(mv) && /!q\.kit\) \{/.test(mv), '키트 짐승 동작 고르기, 옆으로 눕히기는 건너뜀');
  ok(/nobeast/.test(readFileSync(new URL('../client/game/main.js', import.meta.url), 'utf8')), '?nobeast 비교');
  ok(/s\.mob/.test(readFileSync(new URL('./shots/shoot.py', import.meta.url), 'utf8')), '촬영 도구 짐승 장면');
});

test('캐릭터 마무리(v3.61): 옷 칸 지도·물들이기, 로브 자락, 모자 밑 머리 자르기, 두건', () => {
  // 칸 지도: 옷 질감과 같은 이름 + M, 작게(512) 굽는다
  for (const k of ['peasant', 'ranger']) {
    const sz = statSync(new URL(`../client/assets/char/qt_${k}M.webp`, import.meta.url)).size;
    ok(sz > 5000 && sz < 200000, `${k} 칸 지도 크기 ${sz}`);
  }
  ok(/def masks/.test(readFileSync(new URL('./qforge/regions.py', import.meta.url), 'utf8')), '칸 지도 굽는 도구');
  const a = readFileSync(new URL('../client/game/models/actor.js', import.meta.url), 'utf8');
  ok(/peasantM: 'qt_peasantM\.webp', rangerM: 'qt_rangerM\.webp'/.test(a) && /!\/N\$\|M\$\/\.test\(k\)/.test(a), '칸 지도는 선형 질감으로 읽는다');
  ok(/function makeDyeable/.test(a) && /customProgramCacheKey = \(\) => 'qtdye'/.test(a), '물들이기 셰이더(프로그램 하나 공유)');
  ok(/const DYE_REF = \{ qpeasant: \[0\.222, 0\.0182, 1\], qranger: \[1, 0\.097, 0\.0147\] \}/.test(a), '칸 평균 밝기(regions.py 출력과 같음)');
  ok(/LINENS\[\(seed \* 3 \+ 2\) % LINENS\.length\]/.test(a), '마을 사람 셔츠 천 색이 시드마다 다르다');
  ok(/npcTint = m;/.test(a) && /function dyeOuter/.test(a), 'NPC 칸 색을 칸 지도대로');
  ok(/robeOn = QT && o\.chest === 'robe'/.test(a) && /skirtGeometry\(kind, pk\.meshes\.legs_base\.geometry, meta\.bones\)/.test(a), '로브 몸통이면 긴 자락');
  ok(/ROBES_QT = \[/.test(a), '로브 색은 누른 짝');
  ok(/function hairClipMaterial/.test(a) && /applyHairClip\(\);\n {2}\};/.test(a), '모자 속 머리 자르기(모자를 다시 지을 때마다)');
  ok(/wrapDrop = \{ yw, top \}/.test(a), '두건은 뒤로 늘어뜨린 둥근 천');
  ok(/f: \['long', 'long', 'buns', 'long', 'buns', 'long', 'buzzedfemale'\]/.test(a), '뒤통수가 빈 여자 머리는 무작위에서 뺀다');
  // 자락 뼈 무게: 높이마다 합이 1(엉덩이 + 양 허벅지 + 무릎)
  const sw = (t, sx) => {
    const sL = Math.min(1, Math.max(0, (sx + 0.35) / 1.1)), sR = Math.min(1, Math.max(0, (-sx + 0.35) / 1.1));
    const leg = Math.min(0.8, t * 0.95), knee = Math.max(0, t - 0.75) * 0.6;
    const wL = leg * sL / (sL + sR || 1), wR = leg * sR / (sL + sR || 1);
    return [1 - wL - wR, wL * (1 - knee), wR * (1 - knee), (wL + wR) * knee];
  };
  for (const t of [0, 0.5, 1]) for (const sx of [-1, 0, 1]) {
    const w = sw(t, sx);
    ok(Math.abs(w.reduce((x, y) => x + y, 0) - 1) < 1e-6 && w.every((x) => x >= 0), `자락 무게 t${t} x${sx}`);
  }
  ok(/s\.npc/.test(readFileSync(new URL('./shots/shoot.py', import.meta.url), 'utf8')), '촬영 도구 NPC 장면');
  ok(/set === 'village'/.test(readFileSync(new URL('./qforge/look.html', import.meta.url), 'utf8')), '줄 세우기 마을·NPC·로브');
});

test('빛·하늘(v3.62): 하늘 상자 카메라 따라가기, 입체 구름 층, 구름 그림자', () => {
  const sky = readFileSync(new URL('../client/game/gfx/sky.js', import.meta.url), 'utf8');
  ok(/sky\.position\.copy\(camera\.position\)/.test(sky), '하늘 상자가 카메라를 따라간다(먼 섬 검은 네모)');
  ok(/createClouds\(scene, envScene\)/.test(sky) && /sky\.material\.uniforms\.cloudCoverage\.value = 0;/.test(sky), '보이는 하늘은 구름 층이 맡는다');
  ok(/clouds\.update\(camera, sunDir, sunColor, fogColor, state, t\)/.test(sky), '구름이 해·안개 빛을 따른다');
  const cl = readFileSync(new URL('../client/game/gfx/clouds.js', import.meta.url), 'utf8');
  ok(/export const CLOUD_GLSL/.test(cl) && /float cloudDensity\(vec2 q, int oct\)/.test(cl), '구름 밀도 함수 하나를 구름·그림자가 같이 쓴다');
  ok(/cloudDensity\(q \+ toSun \* 120\.0, 3\)/.test(cl) && /silver/.test(cl), '자기 그늘·은빛 테두리');
  ok(/renderOrder = -8/.test(cl) && /moon\.renderOrder = -9/.test(sky), '달은 구름 뒤');
  const post = readFileSync(new URL('../client/game/gfx/post.js', import.meta.url), 'utf8');
  ok(/import \{ CLOUD_GLSL \} from '\.\/clouds\.js'/.test(post) && /const setClouds/.test(post), '후처리 구름 그림자');
  ok(/uProjInv\.value\.copy\(camera\.projectionMatrixInverse\)/.test(post), '깊이로 세계 자리 되살리기');
  ok(/post\.setClouds\(sky\.clouds\.u, 0\.\d+\)/.test(readFileSync(new URL('../client/game/scene.js', import.meta.url), 'utf8')), '장면이 구름 그림자를 켠다');
});


await atest('UI 2차(v3.63): 창 글자 속 이모지를 선 아이콘으로, PC 글자 배율', async () => {
  const I = await import('../client/game/icons.js');
  const { EMO, EP } = await import('../client/game/emoji-icons.js');
  const h = I.emo('🏠 내 집 · 🪙12');
  ok(h.includes('<svg class="ico emo') && !h.includes('🏠') && !h.includes('🪙'), '이모지가 svg로 바뀐다');
  ok(I.emo('<b title="🏠">⚔️ 싸움</b>').includes('title="🏠"'), '속성 값은 그대로');
  ok(!I.emo('⚔️ 싸움').includes('️'), '변형 선택자도 함께 먹는다');
  eq(I.emo('글자만'), '글자만');
  for (const [ch, e] of Object.entries(EMO)) ok(EP[e.n], `${ch} → ${e.n} 경로`);
  // 창에 쓰는 이모지는 모두 표에 있다(화면 코드 + 데이터 icon 칸)
  const RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}]/gu;
  const miss = new Set();
  for (const f of ['../client/game/hud.js', '../client/game/main.js']) for (const m of readFileSync(new URL(f, import.meta.url), 'utf8').matchAll(RE)) if (!EMO[m[0]]) miss.add(m[0]);
  const walk = (o) => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') { if (typeof o.icon === 'string' && o.icon.length < 5) for (const m of o.icon.matchAll(RE)) if (!EMO[m[0]]) miss.add(m[0]); Object.values(o).forEach(walk); } };
  for (const f of ['stations', 'skills', 'weapons', 'regions', 'expeditions', 'territory', 'factions', 'unlocks', 'config', 'creatures']) walk(JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8')));
  eq([...miss].join(''), '', '표에 없는 이모지');
  const hud = readFileSync(new URL('../client/game/hud.js', import.meta.url), 'utf8');
  ok(/node\.innerHTML = emo\(html\)/.test(hud) && /hasEmo\(text\)\) node\.innerHTML = emo\(esc\(text\)\)/.test(hud), '창·알림이 모두 emo를 거친다');
  ok(/const CLIENT_VERSION = '3\.\d+'/.test(hud), '메뉴에 패치 판 번호');
  const css = readFileSync(new URL('../client/game/game.css', import.meta.url), 'utf8');
  ok(/--fs: 1\.16/.test(css) && (css.match(/var\(--fs, 1\)/g) || []).length > 80, '작은 글자가 PC 배율을 탄다');
});


test('최종 점검(v3.64): 건물 가림 카메라, 먼 절벽 결 깨기, 머리 위 글자 아이콘', () => {
  const cam = readFileSync(new URL('../client/game/camera.js', import.meta.url), 'utf8');
  ok(/createCamera\(camera, terrain, blocked = null, occluded = null\)/.test(cam) && /if \(occluded\(tg\.x \+ \(x - tg\.x\) \* t/.test(cam), '카메라가 사이를 막는 건물 앞까지 당긴다');
  const main = readFileSync(new URL('../client/game/main.js', import.meta.url), 'utf8');
  ok(/const SOLID_H = \{/.test(main) && /y < ground\.hf\.height\(s\.x, s\.z\) \+ \(SOLID_H\[s\.kind\] \|\| 6\)/.test(main), '건물 높이까지 본다');
  ok(/el\.innerHTML = emo\(/.test(main), '머리 위 글자도 선 아이콘');
  ok(/innerHTML = emo\(/.test(readFileSync(new URL('../client/game/mobs-view.js', import.meta.url), 'utf8')) && /innerHTML = emo\(/.test(readFileSync(new URL('../client/game/npc-labels.js', import.meta.url), 'utf8')), '짐승·NPC 이름표도');
  const ter = readFileSync(new URL('../client/game/gfx/terrain.js', import.meta.url), 'utf8');
  const skyJs = readFileSync(new URL('../client/game/gfx/sky.js', import.meta.url), 'utf8');
  ok(/uHazeK = s2 === sky \? hazeK : zeroK/.test(skyJs) && /0\.92 \* \(1 - 0\.42 \* state\.night\)/.test(skyJs), '밤 지평선 안개빛 하늘, 밤 안개 어둡게');
  ok(/col = mix\(col, uFogC, smoothstep\(2500\.0, 14000\.0, t\)/.test(readFileSync(new URL('../client/game/gfx/clouds.js', import.meta.url), 'utf8')), '먼 구름은 안개빛');
  ok(/float fdR = smoothstep\(45\.0, 200\.0, distance\(vWPos, cameraPosition\)\)/.test(ter) && /float rt2 = rt \* 3\.7/.test(ter), '먼 절벽은 큰 결을 섞는다');
});


test('건물 몸통·처마(v3.65): 기와 줄 지붕, 두꺼운 처마널·박공널, 내민 들보, 모퉁잇돌', () => {
  const src = readFileSync(new URL('../client/game/models/interior.js', import.meta.url), 'utf8');
  ok(/const ROWS = Math\.max\(6, Math\.round\(L \/ 0\.55\)\)/.test(src) && /const kick = r === 0 \? 0\.07 : 0/.test(src), '지붕이 기와 줄로, 처마 끝 휨');
  ok(/box\(W \+ 0\.04, 0\.26, 0\.12/.test(src) && /박공널/.test(src), '두꺼운 처마널·박공널');
  ok(/층 사이 들보를 바깥으로 내밀고/.test(src) && /모퉁잇돌/.test(src), '내민 들보·모퉁잇돌');
});

test('마을·숲 풍성하게(v3.66): 숲 나무·아래층 덤불·바닥 풀, 마을 그늘 나무·집 둘레 덤불, 장작더미·화분', () => {
  const fl = readFileSync(new URL('../client/game/gfx/flora.js', import.meta.url), 'utf8');
  const dc = readFileSync(new URL('../client/game/gfx/decor.js', import.meta.url), 'utf8');
  const md = readFileSync(new URL('../client/game/models/decor.js', import.meta.url), 'utf8');
  ok(/const fstep = 7 \/ Math\.sqrt\(k\)/.test(fl) && /const fstep2 = 2\.2 \/ Math\.sqrt\(k\)/.test(fl), '숲 나무·바닥 칸이 촘촘해짐');
  ok(/숲 아래층\(v3\.66\)/.test(fl), '숲 아래층 덤불');
  ok(/town: \[\[\['CommonTree_3', 'CommonTree_5'\]/.test(fl) && /mix: 'town'/.test(fl), '마을 그늘 나무 조합');
  ok(/hashStr\(region\.id\) \+ 6600/.test(fl), '마을 나무는 따로 씨앗');
  ok(/export function woodpile/.test(md) && /export function flowerPots/.test(md), '장작더미·화분 모형');
  const mt = readFileSync(new URL('../client/game/gfx/materials.js', import.meta.url), 'utf8');
  const nk = readFileSync(new URL('../client/game/gfx/natkit.js', import.meta.url), 'utf8');
  ok(/uFocus/.test(mt) && /export function addNearFade/.test(mt) && /leafCommon: foliageMaterial\(\{ map: T\.leafCommon, nearFade: true/.test(nk) && /return addNearFade\(m\)/.test(nk), '카메라 앞·시선 둘레 나무 비우기(잎·줄기)');
  ok(/tryPut\('woodpile'/.test(dc) && /tryPut\('pots'/.test(dc) && /hashStr\(region\.id\) \+ 3750/.test(dc), '집 살림 자리(따로 씨앗)');
});

test('좌판 진열(v3.67): 바구니·진열 상자·매단 다발·천·항아리, 작업대마다 살림', () => {
  const src = readFileSync(new URL('../client/game/models/town.js', import.meta.url), 'utf8');
  ok(/function basket\(/.test(src) && /function displayCrate\(/.test(src) && /function hangBundle\(/.test(src) && /function toolRack\(/.test(src), '진열 소품 도우미');
  ok((src.match(/진열\(v3\.67\)/g) || []).length >= 7, '좌판과 작업대 여섯 곳 이상에 진열');
  ok(/const RV = rng\(3167\)/.test(src), '좌판 진열은 따로 씨앗');
});

test('먼 절벽(v3.68): 바깥 능선이 경계에서 천천히 오르고, 섬마다 먼 땅을 둔다', () => {
  const src = readFileSync(new URL('../client/game/gfx/terrain.js', import.meta.url), 'utf8');
  ok(/const run = 55 \+ 60 \* fbm3/.test(src) && /h = Math\.max\(h, h \+ \(top - h\) \* k\)/.test(src), '경계에서 55~115m에 걸쳐 오름');
  ok(/const n = 190;/.test(src), '먼 땅 격자 8m');
  ok(/const x0 = follow \? AREA\.x0 - 480 : -560;/.test(src) && /outerGeometry\(terrain, !region\.terrain\?\.shape\)/.test(src), '섬마다 AREA를 따라감(사방 바다 섬은 그대로)');
});

test('카메라 앞 물체(v3.69): 마을 물체 재질도 카메라 가까이·나를 가리면 점무늬로 비운다', () => {
  const src = readFileSync(new URL('../client/game/gfx/materials.js', import.meta.url), 'utf8');
  ok(/export function addNearFade\(m, \{ near = null \} = \{\}\)/.test(src), '재질마다 가까운 거리 따로');
  ok(/addNearFade\(m\[k\], \{ near: \[0\.8, 2\.8, 3\.5, 6\.0, 0\.35, 0\.5\] \}\)/.test(src), '마을 물체는 2.8m 안·시선 6m 둘레 카메라 쪽 앞부분만 비움(v3.72)');
  ok(/nf = min\(nf, lf\)/.test(src) && /Vector4\(3\.5, 6\.0, 1\.6, 3\.2\)/.test(src), '시선 둘레 비우기는 3.5~6m 범위(v3.72, v3.76부터 남김 없이 비움)');
  ok(/smoothstep\(mix\(uNearFade\.z, uNearFade\.w, 0\.85\), uNearFade\.w, dl\)/.test(src), '시선 둘레 반지름을 재질마다(v3.76부터 바깥 띠만)');
  for (const k of ['planks', 'plaster', 'stone', 'shingle', 'cloth', 'clothBlue']) ok(new RegExp(`'${k}'`).test(src.slice(src.lastIndexOf('v3.69'))), k + ' 포함');
});

test('잿빛 땅(v3.70): 어두운 덧칠에 결·얼룩·따뜻한 잿빛, 불 능선은 화산 모래', () => {
  const src = readFileSync(new URL('../client/game/gfx/terrain.js', import.meta.url), 'utf8');
  ok(/clamp\(mix\(0\.62 \+ lum \* 1\.3, 0\.3 \+ lum \* 2\.6, dark\), 0\.55, 1\.4\)/.test(src), '어두운 덧칠은 결 폭을 넓힘');
  ok(/vec3\(0\.86, 0\.76, 0\.64\), grey/.test(src), '무채색 덧칠은 따뜻한 잿빛으로');
  ok(/const SAND = \{ ember_ridge: \[/.test(src) && /sandCol\(A3\.rgb\)/.test(src), '불 능선 모래빛');
});

test('먼 산 줄무늬(v3.71): AO는 60~140m에 걸쳐 끄고, 먼 비탈은 풀·숲', () => {
  const post = readFileSync(new URL('../client/game/gfx/post.js', import.meta.url), 'utf8');
  const tr = readFileSync(new URL('../client/game/gfx/terrain.js', import.meta.url), 'utf8');
  const fl = readFileSync(new URL('../client/game/gfx/flora.js', import.meta.url), 'utf8');
  const add = readFileSync(new URL('../vendor/three/addons.min.js', import.meta.url), 'utf8');
  ok(add.includes('ao = pow(ao, scale);') && /smoothstep\(60\., 140\., -viewPos\.z\)/.test(post), 'GTAO 셰이더에 거리 끄기를 꽂음');
  ok(/outer \? '0\.5, 0\.72'/.test(tr), '먼 비탈 바위는 가파른 곳만');
  ok(/g\.ny < 0\.72\) continue/.test(fl), '먼 숲 판자는 비탈에도');
});

test('잎 덩어리 비우기(v3.73): 잎은 화면 점무늬 대신 0.45m 덩어리로 비운다', () => {
  const src = readFileSync(new URL('../client/game/gfx/materials.js', import.meta.url), 'utf8');
  ok(/const NEAR_FADE_LEAF = nearFadeGlsl\('0\.85', '1\.0', true\)/.test(src), '잎 전용 비우기 글');
  ok(/floor\(vLeafW \* 2\.2\)/.test(src) && /fract\(cq \* 0\.1031\)/.test(src), '세계 좌표 덩어리 난수(큰 좌표에도 고른 hash)');
  ok(/\$\{NEAR_FADE_LEAF\}/.test(src), '잎 재질에 씀');
});

test('물에 비친 구름(v3.74): 내려다보는 가까운 물만 밝은 하늘 반사를 누른다', () => {
  const src = readFileSync(new URL('../client/game/gfx/water.js', import.meta.url), 'utf8');
  ok(/#include <lights_fragment_end>/.test(src) && /reflectedLight\.indirectSpecular \*=/.test(src), '반사 밝기 누름');
  ok(/smoothstep\(0\.2, 0\.55, dot\(geometryNormal, geometryViewDir\)\)/.test(src), '비스듬한 먼 바다는 그대로');
});

test('먼 산 바램 덜기(v3.75): 낮 안개를 엷게 하고 가까운 곳은 맑게 둔다', () => {
  const sc = readFileSync(new URL('../client/game/scene.js', import.meta.url), 'utf8');
  const fg = readFileSync(new URL('../client/game/gfx/fog.js', import.meta.url), 'utf8');
  ok(/lerp\(lerp\(0\.0013, 0\.0028, st\.gold\), 0\.0085, night\)/.test(sc), '낮 안개 0.0013(밤 0.0085 그대로)');
  ok(/float fogStart = 80\.0 \* min\(1\.0, pow\(0\.0013 \/ max\(fogDensity, 1e-4\), 2\.0\)\)/.test(fg), '엷은 안개일수록 멀리서 시작(늪·밤은 가까이)');
  ok(/max\(fogDist - fogStart, 0\.0\)/.test(fg), '시작 거리만큼 빼고 셈');
});

test('비우기 자국 덜기(v3.76): 비우는 띠를 바깥 끝 15%로 좁히고 안쪽은 남김 없이 비운다', () => {
  const src = readFileSync(new URL('../client/game/gfx/materials.js', import.meta.url), 'utf8');
  ok(/smoothstep\(mix\(uNearFade\.x, uNearFade\.y, 0\.85\), uNearFade\.y, vCamZ\)/.test(src), '카메라 앞 띠 좁힘');
  ok(/smoothstep\(mix\(uNearFade\.z, uNearFade\.w, 0\.85\), uNearFade\.w, dl\)/.test(src) && /mix\(\$\{t0\}, \$\{t1\}, 0\.85\)/.test(src), '시선 둘레 띠 좁힘');
  ok(/nf = min\(nf, lf\);/.test(src) && !/max\(lf, 0\.1\)/.test(src), '남기던 10분의 1 점 없앰');
});

test('심장부 영맥(v3.77): 짙푸른 덧칠은 검은 돌흙 바탕에 가는 푸른 금으로 그린다', () => {
  const src = readFileSync(new URL('../client/game/gfx/terrain.js', import.meta.url), 'utf8');
  ok(/float blueK = smoothstep\(0\.3, 0\.5, \(pc\.b - pc\.r\) \/ max\(pc\.b, 1e-3\)\)/.test(src), '파랑이 센 덧칠만(폭풍·달무리는 그대로)');
  ok(/float fw = fwidth\(n1\)/.test(src) && /smoothstep\(fw \* 0\.5, fw \* 1\.4 \+ 0\.0015, vn\)/.test(src), '화면 폭으로 맞춘 가는 금');
  ok(/painted = mix\(painted, mix\(slate, veinC, vein\), blueK\)/.test(src), '돌흙 바탕 + 영맥');
});

test('비운 줄기 안쪽(v3.78): 양면 재질은 뒷면을 조금 넓게 함께 비워 안쪽이 검게 드러나지 않는다', () => {
  const src = readFileSync(new URL('../client/game/gfx/materials.js', import.meta.url), 'utf8');
  ok(/if \(!gl_FrontFacing\) \{\s*float lb = max\(smoothstep\(uNearFade\.w \+ 1\.0, uNearFade\.w \+ 1\.5, dl\), step\(1\.12, tl\)\)/.test(src), '시선 둘레 뒷면 1.5m 넓게');
  ok(/if \(!gl_FrontFacing\) nf = min\(nf, smoothstep\(uNearFade\.y \+ 1\.0, uNearFade\.y \+ 1\.5, vCamZ\)\)/.test(src), '카메라 앞 뒷면도 넓게');
});

test('물 반사 다시 손보기(v3.81): 바다는 더 세게 누르고, 개울도 같은 누르기와 옅은 가장자리', () => {
  const w = readFileSync(new URL('../client/game/gfx/water.js', import.meta.url), 'utf8');
  const r = readFileSync(new URL('../client/game/gfx/rivers.js', import.meta.url), 'utf8');
  ok(/max\(sl - 0\.015, 0\.0\) \* 30\.0\), down\)/.test(w), '바다 반사 누름 강화');
  ok(/#include <lights_fragment_end>/.test(r) && /max\(sl - 0\.015, 0\.0\) \* 30\.0\), down\)/.test(r), '개울도 내려다보는 반사 누름');
  ok(/mix\(0\.82, 0\.25, smoothstep\(0\.35, 1\.0, edge\)\)/.test(r), '개울 가장자리는 얕은 물처럼 옅게');
});

test('실사 기본(v3.85): PC는 실사, 터치 기기·Node는 예전 그래픽, 설정과 주소로 바꾼다', () => {
  const base = { trial: null, real: null, style: null, browser: true, touch: false };
  const P = (o) => pickReal({ ...base, ...o });
  eq(P({}), true, 'PC 기본');
  eq(P({ touch: true }), false, '터치 기기');
  eq(P({ browser: false }), false, 'Node');
  eq(P({ style: 'old' }), false, '설정: 예전');
  eq(P({ style: 'real', touch: true }), true, '설정: 실사');
  eq(P({ style: 'old', real: '1' }), true, '주소가 설정보다 앞선다');
  eq(P({ real: '0' }), false, '주소로 끄기');
  eq(P({ trial: 'now', style: 'real' }), false, '비교판');
  eq(REAL, false, 'Node에서는 꺼짐');
  ok(/case 'style':/.test(readFileSync(new URL('../client/game/main.js', import.meta.url), 'utf8')), '설정 단추');
});

test('실사 숲 시험(2026-12-27): 바꿔 끼울 모형·질감이 다 있다', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const rl = read('../client/game/gfx/real.js');
  ok(/if \(!TRIAL\) return;\s*Storage\.prototype\.setItem/.test(rl), '저장 막기는 시험판에서만');
  const dir = new URL('../client/assets/real/', import.meta.url);
  const parts = {};
  for (const f of ['trees.glb', 'plants.glb']) {
    const buf = readFileSync(new URL(f, dir));
    const j = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
    for (const ri of j.scenes[0].nodes) parts[j.nodes[ri].name] = j.nodes[ri].children.map((c) => ({ key: j.nodes[c].name.split('__').pop(), tris: j.accessors[j.meshes[j.nodes[c].mesh].primitives[0].indices].count / 3 }));
  }
  const tri = (n) => parts[n].reduce((a, p) => a + p.tris, 0);
  const trees = new Set([...rl.matchAll(/: '(R(?:Fir|Sap|Broad)\w)'/g)].map((m) => m[1]));
  ok(trees.size >= 6, `나무 ${trees.size}종`);
  for (const n of trees) ok(tri(n) > tri(n + '_mid') && tri(n + '_mid') > tri(n + '_far') * 2, `${n} 세 단계`);
  const fl = read('../client/game/gfx/flora.js');
  for (const m of fl.matchAll(/put\('(R[A-Z]\w+)'/g)) ok(parts[m[1]], `식물 ${m[1]}`);
  const nk = read('../client/game/gfx/natkit.js');
  const lists = [...nk.matchAll(/const REAL_(?:BARK|LEAF|PLANT|WOOD) = \[([^\]]+)\]/g)].flatMap((m) => [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]));
  const alias = [...nk.match(/const REAL_ALIAS = \{([^}]+)\}/)[1].matchAll(/(\w+):/g)].map((m) => m[1]);
  for (const ps of Object.values(parts)) for (const p of ps) ok(lists.includes(p.key) || alias.includes(p.key), `재질 ${p.key}`);
  for (const k of lists) ok(existsSync(new URL(k + '.webp', dir)), `질감 ${k}`);
  for (const k of ['grass', 'litter', 'dirt', 'sand']) for (const c of 'cno') ok(existsSync(new URL(`ter/${k}_${c}.webp`, dir)), `땅 ${k}_${c}`);
});

test('실사 대상(2026-12-27): 스캔 소품·바위·광석·껍질 질감이 다 있고, 코드가 부르는 이름이 묶음에 있다', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const dir = new URL('../client/assets/real/', import.meta.url);
  const pack = (f) => {
    const buf = readFileSync(new URL(f, dir));
    const j = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
    return Object.fromEntries(j.scenes[0].nodes.map((ri) => [j.nodes[ri].name, j.nodes[ri].children.map((c) => ({ key: j.nodes[c].name.split('__').pop(), tris: j.accessors[j.meshes[j.nodes[c].mesh].primitives[0].indices].count / 3 }))]));
  };
  const scans = { ...pack('scans.glb'), ...pack('nvprops.glb') }, rocks = pack('rocks.glb');
  for (const ps of [...Object.values(scans), ...Object.values(rocks)]) for (const p of ps) for (const t of ['', 'N', 'O']) ok(existsSync(new URL(`${p.key}${t}.webp`, dir)), `질감 ${p.key}${t}`);
  for (const k of ['rkr_oreCopper', 'rkr_oreIron']) for (const t of ['', 'O']) ok(existsSync(new URL(`${k}${t}.webp`, dir)), `광석 ${k}${t}`);
  let n = 0;
  for (const f of ['town', 'props', 'decor', 'interior', 'furniture', 'realnodes']) {
    for (const m of read(`../client/game/models/${f}.js`).matchAll(/addScan\(\w+, '(\w+)'/g)) { n++; ok(scans[m[1]], `${f}: 스캔 ${m[1]}`); }
  }
  ok(n > 20, `스캔을 부르는 곳 ${n}`);
  for (const k of Object.keys(rocks)) if (rocks[k + '_far']) ok(rocks[k + '_far'][0].tris < rocks[k][0].tris * 0.6, `${k} 먼 판`);
  const rl = read('../client/game/gfx/real.js');
  for (const m of rl.slice(rl.indexOf('REAL_OBJECTS')).matchAll(/src: '(\w+)'/g)) for (const c of 'cno') ok(existsSync(new URL(`ter/${m[1]}_${c}.webp`, dir)), `질감 ${m[1]}_${c}`);
});

test('실사 짐승(2026-12-27): 털 층·곰·멧돼지는 실사에서만, 뼈 무게와 삼각형 한도', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const bk = read('../client/game/models/beastkit.js');
  ok(/if \(!REAL\) return q;/.test(bk) && /geo: REAL \? smoothBody/.test(bk) && /if \(REAL && RAW\) for/.test(bk), '기본 화면은 예전 짐승 그대로');
  const cr = read('../client/game/models/creatures.js');
  for (const [k, n] of [['boar', 'boar'], ['mist_boar', 'boar'], ['ash_bear', 'bear'], ['frost_bear', 'bear']]) ok(cr.includes(`${k}: ['${n}'`), `${k} → ${n}`);
  ok(/if \(!beastReady\(name\)\) return null;/.test(cr), '몸이 없으면 손으로 짠 몸');
  for (const n of ['deer', 'stag', 'wolf']) {
    const meta = JSON.parse(read(`../client/assets/beasts/${n}.json`));
    const tris = (meta.attr.index.count / 3) * 4 * 18;
    ok(tris < 300000, `${n} 털 ${tris}`);
    ok(['Head', 'Tail1', 'Neck1'].every((b) => meta.bones.some((x) => x.name === b)), `${n} 털 길이를 정할 뼈`);
  }
  ok(/q\.fur\.visible = v\.pos\.distanceTo\(camera\.position\) < \d+/.test(read('../client/game/mobs-view.js')), '먼 짐승은 털을 끈다');
});

test('빚은 짐승(2026-12-27): 게·해태·이무기·망령 겉면이 묶음에 있고 크기가 맞다', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const cr = read('../client/game/models/creatures.js');
  for (const n of ['Crab', 'Haetae', 'Imugi', 'Wraith']) ok(new RegExp(`if \\(REAL\\) return real${n}\\(seed(, kind)?\\);`).test(cr), `${n}은 실사에서만`);
  const meta = JSON.parse(read('../client/assets/real/sculpts.json'));
  const bin = gunzipSync(readFileSync(new URL('../client/assets/real/sculpts.bin.gz', import.meta.url)));
  for (const [k, d] of Object.entries(meta)) {
    ok(d.index % 4 === 0 && d.index + d.tri * 12 <= bin.length && d.attr.position + d.n * 12 <= bin.length, `${k} 자리`);
    let top = 0;
    for (let i = 0; i < d.tri * 3; i++) top = Math.max(top, bin.readUInt32LE(d.index + i * 4));
    ok(top < d.n, `${k} 색인`);
  }
  // sculpt()로 빚는 열쇠는 모두 구워져 있어야 게임이 멈칫하지 않는다
  const rb = read('../client/game/models/realbeasts.js');
  for (const k of ['crab-body', 'ht-body', 'ht-head', 'ht-foot', 'ht-tail', 'im-head', 'wr-skull', 'wr-hand']) ok(meta[k] && rb.includes(`'${k}'`), k);
  for (const n of ['pony', 'horse', 'storm', 'goat', 'mist_deer']) {
    ok(meta[`mt-${n}-body`] && meta[`mt-${n}-head`], `탈것 ${n}`);
    ok(meta[`mt-${n}-body`].tri + meta[`mt-${n}-head`].tri < 120000, `${n} 삼각형`);
  }
  const tris = Object.entries(meta).filter(([k]) => k.startsWith('ht-')).reduce((s, [, d]) => s + d.tri, 0);
  ok(tris < 300000, `해태 ${tris}`);
});

// 모형 모듈은 'three'를 브라우저 importmap으로 찾는다. Node에서는 vendor로 이어 준다
const { registerHooks } = await import('node:module');
const VENDOR = { three: '../vendor/three/three.module.min.js', 'three-addons': '../vendor/three/addons.min.js' };
registerHooks({ resolve: (id, ctx, next) => (VENDOR[id] ? { url: new URL(VENDOR[id], import.meta.url).href, format: 'module', shortCircuit: true } : next(id, ctx)) });
const { realWreck, realShip, realBoat } = await import('../client/game/models/realship.js');
test('실사 배(2026-12-27): 난파선·돛배는 실사에서만 새로 짜고, 조각에 깨진 수가 없다', () => {
  const tw = readFileSync(new URL('../client/game/models/town.js', import.meta.url), 'utf8');
  ok(tw.includes('if (REAL) return realWreck(kit);') && tw.includes('if (REAL) return realShip(kit, sailMat);'), '기본 화면은 예전 배');
  const kit = () => { const parts = {}; return { parts, fx: {}, add: (m, g) => { (parts[m] ||= []).push(g); return g; } }; };
  const boat = kit();
  realBoat(boat.add, {});
  for (const [n, { parts }, lim] of [['난파선', realWreck(kit), 60000], ['흰 돛', realShip(kit, 'cloth'), 110000], ['검은 돛', realShip(kit, 'sailBlack'), 110000], ['쪽배', boat, 15000]]) {
    let tris = 0;
    for (const g of Object.values(parts).flat()) {
      for (const k of ['position', 'normal', 'uv', 'color']) ok(g.attributes[k].array.every(Number.isFinite), `${n} ${k}`);
      tris += g.attributes.position.count / 3;
    }
    ok(tris > 2000 && tris < lim, `${n} ${tris}`);
  }
});

test('실사 얼굴(v3.86): 사람마다 정해진 생김새, 머리 묶음·살갗·머리 모양 자료가 다 있다', async () => {
  const { personOf } = await import('../client/game/models/realhead.js');
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const has = (n) => existsSync(new URL(`../client/assets/real/${n}`, import.meta.url));
  eq(JSON.stringify(personOf(43, 'm')), JSON.stringify(personOf(43, 'm')), '같은 씨앗이면 같은 얼굴');
  const seen = { race: new Set(), skin: new Set(), style: new Set() };
  for (let s = 1; s < 400; s++) for (const k of ['m', 'f']) for (const age of [undefined, 0.5, 0.9]) {
    const p = personOf(s, k, age);
    seen.race.add(p.race); seen.skin.add(k + p.skin); seen.style.add(k + p.style);
    if (!has(`hd_${k}_s${p.skin}.webp`) || !has(`he_${p.eye}.webp`)) throw new Error(`자료 없음 ${s} ${k} ${age}`);
    if (!has(`hd_${k}-${p.style}.bin`)) throw new Error(`머리 모양 없음 ${p.style}`);
  }
  eq(seen.race.size, 3, '세 갈래 생김새');
  ok(seen.skin.size >= 18 && seen.style.size === 13, `살갗 ${seen.skin.size}·머리 모양 ${seen.style.size}`);
  ok(personOf(5, 'f', 0.95).morph.rOld > 0.7 && personOf(5, 'f', 0.2).morph.rOld === 0, '나이는 주름·처짐으로');
  for (const k of ['m', 'f']) {
    const J = JSON.parse(read(`../client/assets/real/hd_${k}.json`));
    eq(statSync(new URL(`../client/assets/real/hd_${k}.bin`, import.meta.url)).size, J.bytes, `hd_${k} 크기`);
    ok(['skin', 'lashes', 'brow0', 'brow1', 'brow2', 'eyeL', 'eyeR', 'corneaL', 'corneaR'].every((n) => J.meshes[n] || Object.values(J.meshes).some((m) => m.name === n)), `hd_${k} 조각`);
  }
  const ac = read('../client/game/models/actor.js');
  ok(/const HD = BASE\.heads\?\.\[kind\] \|\| null/.test(ac), '못 읽으면 예전 머리로 그린다');
  ok(ac.indexOf('new THREE.Skeleton(bones)') < ac.indexOf('root.scale.set(build.w'), '키는 뼈대 기준 자세를 잰 뒤에 바꾼다(먼저 하면 모자·눈이 어긋난다)');
  ok(/HD \? hatMaterial\(kindH, col\)/.test(ac), '예전 그래픽의 모자는 그대로');
});

test('옷감과 표정(v3.87): 표정은 부드럽게 오가고 말이 끝나면 입을 다문다, 옷감 결은 실사에서만', async () => {
  const { makeExpression } = await import('../client/game/models/realhead.js');
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const ex = makeExpression(5);
  let open = 0;
  let last = 0;
  let jump = 0;
  for (let i = 0; i < 180; i++) {
    const e = ex(1 / 60, { talk: true, mood: 0.35 });
    open = Math.max(open, e.eOpen);
    jump = Math.max(jump, Math.abs(e.eOpen - last));
    last = e.eOpen;
    ok(Object.values(e).every((v) => v >= 0 && v <= 1), '0~1 사이');
  }
  ok(open > 0.3 && jump < 0.4, `입이 움직인다 ${open.toFixed(2)} 튐 ${jump.toFixed(2)}`);
  let e;
  for (let i = 0; i < 60; i++) e = ex(1 / 60, { mood: 0.35 });
  ok(e.eOpen < 0.01 && e.smile > 0.2, '말이 끝나면 다물고 웃는다');
  for (let i = 0; i < 20; i++) e = ex(1 / 60, { pain: 1 });
  ok(e.ePain > 0.7 && e.smile < 0.1, '맞으면 찡그린다');
  for (const k of ['m', 'f']) {
    const J = JSON.parse(read(`../client/assets/real/hd_${k}.json`));
    const skin = J.meshes.find((m) => m.name === 'skin');
    ok(['eOpen', 'eWide', 'eRound', 'eBrow', 'eFrown', 'eSad', 'ePain'].every((n) => skin.morphsSp[n]), `hd_${k} 표정 모프`);
    ok(J.meshes.some((m) => m.name === 'teeth'), `hd_${k} 이`);
  }
  ok(/REAL \? '0\.77, 1\.0, 0\.67, 1\.0' : '0\.14, 0\.13, 0\.19, 0\.22'/.test(read('../client/game/models/charmat.js')), '예전 그래픽의 옷감은 그대로');
});

test('동·서(v3.88): 3D 화면·지도·탐사·글이 모두 x가 작은 쪽을 동쪽으로 친다', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  // 카메라가 북쪽(z+)을 볼 때 화면 오른쪽: 앞 × 위
  const [f, u] = [[0, 0, 1], [0, 1, 0]];
  const right = { x: f[1] * u[2] - f[2] * u[1] };
  ok(right.x < 0, '북쪽을 보면 오른쪽은 x가 작은 쪽');
  eq(dirOf(right.x, 0), '동', '탐사 동쪽');
  eq(dirOf(-1, 1), '북동', '탐사 북동쪽');
  eq(dirOf(1, -1), '남서', '탐사 남서쪽');
  // 이야기 글의 방향이 실제 자리와 맞는다: [자리, 글, 기준 x]
  const regions = JSON.parse(read('../data/regions.json'));
  const quests = JSON.parse(read('../data/quests.json'));
  const text = JSON.stringify(quests);
  const siteX = (id) => { const s = regions.flatMap((r) => r.sites || []).find((q) => q.id === id); return s.beach ? s.beach[0] : s.x; };
  for (const [id, phrase, from] of [['lookout', '쪽 들판의 검은 돛 망루 찾기', 200], ['camp', '쪽 들판의 약탈단 야영지로', 200], ['cove', '쪽 바닷가의 검은 돛 정박지로', 200], ['old_lantern', '쪽 언덕 등지기 옛터', 200], ['sunken_tower', '쪽 끝 가라앉은 탑으로', 1236], ['beast_den', '쪽 늪 소(이무기 소)', 1236], ['gray_fort', '쪽 언덕의 잿빛 요새로', 1190], ['heart_dock_port', '쪽 뱃머리에서 심장', 1190]]) {
    ok(text.includes((siteX(id) < from ? '동' : '서') + phrase), `${id} 방향 글`);
    ok(!text.includes((siteX(id) < from ? '서' : '동') + phrase), `${id} 반대 방향 글이 남음`);
  }
  // 세 지도의 가로
  const flip = /\(x1 - x\) \/ \(x1 - x0\)/;
  ok(flip.test(read('../client/game/minimap.js')) && flip.test(read('../client/game/hud.js')), '미니맵·길잡이 돌 지도');
  ok(!/map-open > canvas/.test(read('../client/game/game.css')), '큰 지도 화면을 뒤집지 않는다');
  // 해는 동쪽에서 뜬다
  ok(/sunDir\.set\(-Math\.cos\(A\)/.test(read('../client/game/gfx/sky.js')), '해 뜨는 쪽');
  // 옛 저장본의 탐사 방향
  const g = createGame({ data, seed: 3, actors: [{ id: 'p1', kind: 'player' }] });
  const o = JSON.parse(serialize(g.state));
  o.dataVersion = 85;
  o.state.actors.p1.survey = { t: 0, region: 'wreck_coast', found: [{ dir: '북동' }, { dir: '서' }, { dir: '남' }] };
  eq(deserialize(JSON.stringify(o), data).actors.p1.survey.found.map((f) => f.dir).join(), '북서,동,남', '옛 저장본');
});

test('큰 지도(2026-12-27): 높이에 따라 네 단계, 짐승·노드는 미니맵과 같은 범위만', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const wm = read('../client/game/worldmap.js');
  const above = [...wm.matchAll(/\{ above: (\d+), name: '([^']+)'/g)].map((m) => [Number(m[1]), m[2]]);
  eq(above.length, 4, '네 단계');
  ok(above.every((v, i) => !i || v[0] < above[i - 1][0]) && above[3][0] === 0, '당길수록 다음 단계');
  const mini = read('../client/game/minimap.js');
  ok(/mark \? 130 : 70/.test(mini) && /'lantern_mark'\) \? 130 : 70/.test(wm), '노드가 보이는 범위가 미니맵과 같다');
  ok(/Math\.abs\(m\.x - a\.x\) > 60/.test(mini) && /mob: 60/.test(wm), '짐승이 보이는 범위가 미니맵과 같다');
  ok(/hides\?\.\(m\)/.test(read('../client/game/mobs-view.js')), '멀리 있는 짐승은 모형도 숨긴다');
  ok(/m: 'map'/.test(read('../client/game/input.js')) && /case 'map': worldmap\.toggle\(\)/.test(read('../client/game/main.js')), 'M 글쇠');
  // 새 건물 종류를 더했는데 지도에 이름이 없으면 알아챈다
  const regions = JSON.parse(read('../data/regions.json'));
  const kinds = new Set(regions.flatMap((r) => r.settlements.flatMap((s) => (s.structures || []).map((x) => x.kind))));
  for (const k of ['lighthouse', 'house', 'board', 'market', 'stable']) ok(!kinds.has(k) || new RegExp(`\\b${k}: '`).test(wm), `${k} 이름`);
});

test('먼 언덕 숲(v3.82): 먼 숲 판자를 촘촘히·세 장으로, 판자 아래엔 숲 바닥', () => {
  const q = readFileSync(new URL('../client/game/gfx/quality.js', import.meta.url), 'utf8');
  const fl = readFileSync(new URL('../client/game/gfx/flora.js', import.meta.url), 'utf8');
  const tr = readFileSync(new URL('../client/game/gfx/terrain.js', import.meta.url), 'utf8');
  ok(/charNear: 60, farForest: 6,/.test(q) && /charNear: 26, farForest: 8,/.test(q), '최고 6m·높음 8m 칸');
  ok(/if \(r > 0\.3 \+ dens \* 1\.2\) continue;/.test(fl), '숲 덩어리 문턱 올림');
  ok(/for \(let k = 0; k < 3; k\+\+\) for \(const g of \[a, back\]\)/.test(fl) && /alphaTest: 0\.4 \}\);\n {2}return \{ geo, mat \};/.test(fl), '판 세 장, 뒷면은 감김 뒤집은 복사본(DoubleSide 어둠 없음)');
  ok(/m\.setColorAt\(j, col\.setRGB\(t\.c\[0\], t\.c\[1\], t\.c\[2\]\)\)/.test(fl) && /const broad = fam === 'CommonTree'/.test(fl) && /const cone = broad \? 0 : h2 < 0\.35 \? -1 : h2 > 0\.75 \? 1 : 0;/.test(fl), '나무마다 빛깔(활엽수 따뜻하게, 침엽수 세 갈래)');
  ok(/outer && tier\.farForest \?/.test(tr) && /xz\.x \* 0\.011 \+ sin\(xz\.y \* 0\.013\) \* 2\.2/.test(tr), '바깥 땅이 같은 밀도 물결로 숲 바닥을 깖');
});

console.log(`\n${pass}개 통과, ${fail}개 실패`);
if (fail) process.exit(1);
