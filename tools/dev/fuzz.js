// 명령 무작위 시험(2026-12-29): 손님이 보낼 수 있는 아무 명령이나 서버와 같은 길(sanitizeCmd → dispatch → step)로 넣는다.
//   npm run fuzz [-- 초=40] [씨앗=1]
// 잡는 것: ① 명령이 거절되지 않고 예외를 냄(실서버라면 섬 전체가 멈춘다) ② 가진 것이 깨짐(음수·소수 수량, 음수 은화, 숫자 아님).
// 걸리면 fast-check가 명령 묶음을 가장 짧게 줄여 보여 준다. 같은 씨앗이면 같은 순서로 시험한다. 결함이 있으면 종료 코드 1.
import * as fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { loadData } from '../load-data.js';
import { createGame, loadGame } from '../../core/game.js';
import { sanitizeCmd } from '../../core/net.js';
import { npcPos, objPos } from '../../core/world.js';
import { ATTRS, levelOf } from '../../core/systems/level.js';
import { plotPos } from '../../core/systems/housing.js';
import { keyOf } from '../../core/inventory.js';

const [sec = 40, seed0 = 1] = process.argv.slice(2).map(Number);
const data = loadData();
const src = readFileSync(new URL('../../core/commands.js', import.meta.url), 'utf8');
const TYPES = src.match(/const HANDLERS = \{([\s\S]*?)\n\};/)[1].match(/[A-Z_]{2,}/g);
// 명령마다 실제로 읽는 인자 이름만 뽑는다(없으면 전체에서)
const ALLKEYS = [...new Set([...src.matchAll(/\bc\.([a-zA-Z]+)/g)].map((m) => m[1]))];
const KEYS = Object.fromEntries(TYPES.map((t) => {
  const body = (src.match(new RegExp(`\\nconst ${t} = \\{([\\s\\S]*?)\\n\\};`)) || [])[1] || '';
  return [t, [...new Set([...body.matchAll(/\bc\.([a-zA-Z]+)/g)].map((m) => m[1]))]];
}));

const gear = (d) => d.tool || d.weapon || d.armor || d.jewel;
// 바탕 판: 은화와 물건을 넉넉히 준다
const base = createGame({ data, seed: 7 });
const PID = 'p1';
{
  const a = base.state.actors[PID];
  a.silver = 50000;
  a.unlockAll = true; // 이야기로 잠긴 기능까지 다 본다
  const stack = Object.keys(data.items).filter((id) => !gear(data.items[id]));
  for (let i = 0; i < 14; i++) a.bag.push({ item: stack[Math.floor(i * stack.length / 14)], lot: null, bonus: null, qty: 20 });
  for (const w of Object.keys(data.weapons.types)) (a.mastery ??= {})[w] = { xp: 0, lvl: 20, nodes: [] };
  levelOf(a).lvl = 30;
}
const SAVE = base.save();
const bag = base.state.actors[PID].bag;
// 절반은 거래·창고·조합 일을 볼 수 있는 게시판 앞, 절반은 아무 데나
const boards = base.statics.filter((o) => o.kind === 'board').map((o) => [o.x, o.z]);
const spots = base.statics.map((o) => [o.x, o.z]);

const kid = (o) => (o && typeof o === 'object' ? Object.keys(o) : []);
const POOL = {
  key: bag.map(keyOf), uid: bag.map((e) => e.uid).filter(Boolean), item: kid(data.items), npc: kid(data.npcs), quest: kid(data.quests),
  recipe: kid(data.recipes), project: kid(data.projects), settlement: kid(data.settlements), obj: kid(data.objects), node: [...kid(base.state.nodes).slice(0, 80), ...kid(data.weaponNodes)],
  ex: kid(data.expeditions), mount: kid(data.mounts), weapon: kid(data.weapons.types), mob: kid(base.state.mobs).slice(0, 200), agent: kid(data.agents),
  plot: data.housing.plots.map((p) => p.id), faction: data.factions.list.map((f) => f.id), attr: ATTRS, to: [...kid(data.waystones), ...kid(data.settlements)], name: ['새벽 조합'],
};
const NUM = new Set(['qty', 'n', 'price', 'silver', 'x', 'z', 'dx', 'dz', 'yaw', 'slot', 'mercs', 'minStar']);
const anyId = [...new Set(Object.values(POOL).flatMap((v) => v.slice(0, 25)))];
// 이상한 값: 객체 원형에 있는 이름(표에서 찾으면 함수가 나온다), 형이 다른 값, 끝값
const ODD = ['constructor', '__proto__', 'toString', '', null, true, [], {}, -1, 0, 0.5, 1e15, '1'];
const number = fc.oneof(fc.integer({ min: 1, max: 40 }), fc.constantFrom(0, -1, -20, 0.5, 1e15));
const value = (k) => fc.oneof(
  { weight: 8, arbitrary: NUM.has(k) ? number : fc.constantFrom(...(POOL[k]?.length ? POOL[k] : anyId)) },
  { weight: 2, arbitrary: fc.constantFrom(...ODD) },
);
const cmdOf = fc.constantFrom(...TYPES).chain((type) => {
  const ks = KEYS[type].length ? KEYS[type] : ALLKEYS;
  return fc.record(Object.fromEntries(ks.map((k) => [k, value(k)])), { requiredKeys: [] }).map((args) => ({ type, ...args }));
});
const plan = fc.record({ spot: fc.oneof(fc.constantFrom(...boards), fc.constantFrom(...spots)), cmds: fc.array(cmdOf, { minLength: 1, maxLength: 60, size: 'max' }) });

function broken(a) {
  if (!Number.isFinite(a.silver) || a.silver < 0) return '은화';
  for (const list of [a.bag, ...Object.values(a.storages || {})]) for (const e of list) if (!e.uid && !(Number.isInteger(e.qty) && e.qty > 0)) return '수량';
  for (const k of ['x', 'z', 'hp', 'focus']) if (a[k] !== undefined && a[k] !== null && !Number.isFinite(a[k])) return k;
  return null;
}
// 명령이 겨눈 사람·자원·물건 곁으로 옮기고 하던 일을 비운다(거리·바쁨 거절에 다 걸리면 속까지 못 본다)
function approach(g, a, cmd) {
  const { npc, node, obj, mob, plot, faction } = cmd;
  let to = null;
  if (typeof npc === 'string' && Object.hasOwn(data.npcs, npc)) to = npcPos(g._ctx, npc);
  else if (typeof obj === 'string' && Object.hasOwn(data.objects, obj)) to = objPos(g._ctx, obj);
  else if (typeof node === 'string' && Object.hasOwn(g.state.nodes, node)) to = [g.state.nodes[node].x, g.state.nodes[node].z];
  else if (typeof mob === 'string' && Object.hasOwn(g.state.mobs, mob)) to = [g.state.mobs[mob].x, g.state.mobs[mob].z];
  else if (POOL.plot.includes(plot)) to = plotPos(g._ctx, data.housing.plots.find((p) => p.id === plot));
  else if (POOL.faction.includes(faction)) to = npcPos(g._ctx, data.factions.list.find((f) => f.id === faction).leader);
  if (to) [a.x, a.z] = Array.isArray(to) ? to : [to.x, to.z];
  a.action = a.dest = a.move = a.nav = null;
}
const where = (e) => ((e.stack || '').match(/(?:core|data)\/[\w/-]+\.js:\d+/) || [''])[0];
const count = { cmds: 0, ok: {}, no: {} };

// 한 묶음을 돌리고 결함 이름(없으면 null)을 돌려준다
function run({ spot, cmds }) {
  const g = loadGame({ data, save: SAVE });
  const a = g.state.actors[PID];
  [a.x, a.z] = spot;
  for (const raw of cmds) {
    const cmd = sanitizeCmd(raw, PID);
    if (!cmd) continue;
    count.cmds++;
    approach(g, a, cmd);
    let r;
    try { r = g.dispatch(cmd); } catch (e) { return `${cmd.type} 예외: ${e.message.replace(/'[^']*'/g, "'…'")} (${where(e)})`; }
    if (r.ok) count.ok[cmd.type] = (count.ok[cmd.type] || 0) + 1;
    else if (process.env.WHY) { const k = `${cmd.type} ${r.error}`; count.no[k] = (count.no[k] || 0) + 1; }
    const b = r.ok && broken(a);
    if (b) return `${cmd.type} 뒤 ${b} 깨짐`;
    // 오래 걸리는 일이 다음 명령을 막지 않게 조금 나아가고 멈춘다
    if (r.ok) try { g.step(2); } catch (e) { return `${cmd.type} 뒤 틱 예외: ${e.message} (${where(e)})`; }
  }
  return null;
}

const found = new Map();
const end = Date.now() + sec * 1000;
let seed = seed0;
while (Date.now() < end) {
  let last = null; // 줄이는 동안 마지막으로 걸린 묶음 = 가장 짧은 것
  try {
    await fc.assert(fc.property(fc.limitShrink(plan, 150), (p) => {
      const f = Date.now() < end || last ? run(p) : null;
      if (f && !found.has(f) && (!last || last[0] === f)) { last = [f, p]; throw new Error(f); }
    }), { seed, numRuns: 20 });
    seed++;
  } catch (e) {
    if (!last) throw e;
    found.set(...last); // 이미 찾은 것은 접어 두고 같은 씨앗을 마저 본다
  }
}
if (process.env.WHY) for (const [k, n] of Object.entries(count.no).sort()) if (!count.ok[k.split(' ')[0]]) console.log(k, n);
console.log(`명령 ${count.cmds}개, 받아들여진 종류 ${Object.keys(count.ok).length}/${TYPES.length}, 결함 ${found.size}가지 (씨앗 ${seed0}~${seed}, ${sec}초)`);
for (const [f, p] of found) console.log(`✗ ${f}\n    자리 ${p.spot.join(',')} · ${JSON.stringify(p.cmds).slice(0, 400)}`);
process.exit(found.size ? 1 : 0);
