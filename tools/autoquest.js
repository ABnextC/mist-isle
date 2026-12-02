// 퀘스트 자동 진행 측정(v3.20): 새 게임에서 자동 조종(퀘스트 켬)을 진짜로 돌려 메인 퀘스트를 얼마나 깨는지 잰다.
//   node tools/autoquest.js [--seed 2026] [--days 12] [--json]
// campaign.js와 다르다: 걷기·채집·대화·싸움을 모두 코어 명령으로 실제 실행한다(셈만 하지 않는다).
// 멈추면 'autopilot.stuck'의 까닭을 그대로 보인다.

import { loadData } from './load-data.js';
import { createGame } from '../core/game.js';

const args = (() => {
  const o = { seed: 2026, days: 12, json: false };
  const v = process.argv.slice(2);
  for (let i = 0; i < v.length; i++) {
    if (v[i] === '--json') o.json = true;
    else if (v[i].startsWith('--')) o[v[i].slice(2)] = Number(v[++i]);
  }
  return o;
})();

export function runAutoquest(data, { seed, days }) {
  const game = createGame({ data, seed, actors: [{ id: 'p1', name: '자동', kind: 'player' }] });
  const a = game.state.actors.p1;
  const out = { seed, done: [], stuck: null, downs: 0, rejects: {}, chapterAt: {} };
  const T = data.config.time.secondsPerGameDay;
  game.on('quest.done', (ev) => {
    if (ev.actor !== 'p1' || data.quests[ev.quest].kind !== 'main') return;
    out.done.push({ q: ev.quest, day: Math.round((game.state.t / T) * 100) / 100 });
  });
  game.on('autopilot.stuck', (ev) => { out.stuck = { ...ev, day: Math.round((game.state.t / T) * 100) / 100 }; });
  game.on('actor.down', (ev) => { if (ev.actor === 'p1') out.downs++; });
  game.on('cmd.rejected', (ev) => { if (ev.actor === 'p1') out.rejects[`${ev.cmd}:${ev.reason}`] = (out.rejects[`${ev.cmd}:${ev.reason}`] || 0) + 1; });
  game.dispatch({ type: 'SET_AUTOPILOT', actor: 'p1', on: true, quest: true });
  const end = days * T;
  while (game.state.t < end && a.ai.on) game.advance(60);
  out.days = Math.round((game.state.t / T) * 100) / 100;
  out.level = a.clevel?.lvl ?? 1;
  out.mainDone = out.done.length;
  out.mainTotal = data.chapters.reduce((s, c) => s + c.quests.length, 0);
  out.stillOn = !!a.ai.on;
  return out;
}

if (process.argv[1] && process.argv[1].endsWith('autoquest.js')) {
  const data = loadData();
  const r = runAutoquest(data, args);
  if (args.json) console.log(JSON.stringify(r, null, 1));
  else {
    console.log(`시드 ${r.seed} · 게임 ${r.days}일 · 메인 ${r.mainDone}/${r.mainTotal} · 레벨 ${r.level} · 쓰러짐 ${r.downs}`);
    console.log('깬 퀘스트:', r.done.map((d) => `${d.q}(${d.day}일)`).join(' '));
    if (r.stuck) console.log('멈춤:', JSON.stringify(r.stuck));
    else console.log(r.stillOn ? '(기간 안에 안 멈춤)' : '(멈춤 이벤트 없이 꺼짐)');
    console.log('거절된 명령:', JSON.stringify(r.rejects));
  }
}
