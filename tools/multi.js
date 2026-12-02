// 멀티 실전 시험(v3.13): 진짜 서버 + 손님 여럿이 자동 조종(SET_AUTOPILOT)으로 한참 논다.
// 도중에 들락날락·랙·다시 접속·늦은 합류·일부러 어긋남을 겪게 하고, 끝에 서버와 손님 해시가 같은지 본다.
// 사용: node tools/multi.js [--players 4] [--ticks 60000] [--speed 12] [--seed 7] [--json]
import { loadData } from './load-data.js';
import { startServer } from '../server/index.js';
import { connectNet } from '../client/game/net.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const JSON_OUT = process.argv.includes('--json');
const N = arg('players', 4);
const TICKS = arg('ticks', 60000);
const SPEED = arg('speed', 12);
const SEED = arg('seed', 7);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function runMulti({ players = N, ticks = TICKS, speed = SPEED, seed = SEED, log = () => {} } = {}) {
  const data = loadData();
  const srv = await startServer({ port: 0, seed, quiet: true, speed });
  const url = `ws://127.0.0.1:${srv.port}/ws`;
  const profiles = Object.values(data.agents).filter((p) => p.persona).map((p) => p.id || Object.keys(data.agents).find((k) => data.agents[k] === p));
  const T0 = srv.game.state.tick;
  const R = { players, ticks, speed, seed, events: [], clients: {}, problems: [] };
  const bytes = { tick: 0, snapshot: 0, welcome: 0, other: 0 };
  const stat = {}; // pid → { resyncs, reasons }
  const clients = new Map(); // key → { net, name, lag, id }

  async function join(key, name, id = null) {
    const st = stat[key] || (stat[key] = { resyncs: 0, why: [], joins: 0, injected: 0 });
    st.joins++;
    const net = await connectNet({
      url, name, id, data,
      onStatus: (s) => { if (s.kind === 'resync') { st.resyncs++; st.why.push(s.why); } },
    });
    net.ws.addEventListener('message', (ev) => {
      const s = typeof ev.data === 'string' ? ev.data : String(ev.data);
      const k = s.startsWith('{"t":"tick"') ? 'tick' : s.startsWith('{"t":"snapshot"') ? 'snapshot' : s.startsWith('{"t":"welcome"') ? 'welcome' : 'other';
      bytes[k] += s.length;
    });
    clients.set(key, { net, name, id: net.pid, lag: false });
    return net;
  }

  for (let i = 0; i < players; i++) {
    const net = await join(`c${i + 1}`, `시험${i + 1}`);
    net.send({ type: 'SET_AUTOPILOT', actor: net.pid, on: true, profile: profiles[i % profiles.length] });
  }
  const ev = (what, extra = {}) => { const e = { tick: srv.game.state.tick - T0, what, ...extra }; R.events.push(e); log(`  [${e.tick}] ${what}`); };
  const at = (frac) => T0 + Math.floor(ticks * frac);
  const done = new Set();
  const once = (k, tickAt, fn) => { if (!done.has(k) && srv.game.state.tick >= tickAt) { done.add(k); return fn(); } };

  const wall0 = performance.now();
  let lastPrint = 0;
  while (srv.game.state.tick < T0 + ticks) {
    for (const c of clients.values()) if (!c.lag) c.net.pump();
    // 사건들
    if (players >= 2) {
      await once('lag', at(0.2), () => { clients.get('c2').lag = true; ev('c2 랙 시작(틱 못 받아 쌓음)'); });
      await once('lagend', at(0.3), () => { clients.get('c2').lag = false; ev('c2 랙 끝(몰아서 따라잡기)'); });
      await once('inject', at(0.35), () => {
        const c = clients.get('c1');
        const me = c.net.game.state.actors[c.net.pid];
        me.x += 1.5;
        stat.c1.injected++;
        ev('c1 상태를 일부러 어긋나게 함(해시 점검이 잡고 다시 받아야 함)');
      });
    }
    if (players >= 3) {
      await once('drop', at(0.45), () => {
        const c = clients.get('c3');
        R.dropAt = { id: c.net.pid, before: null, offlineMoved: false };
        c.net.close();
        clients.delete('c3');
        ev(`c3 끊김(${c.net.pid})`);
      });
      await once('back', at(0.45) + 900, async () => {
        const net = await join('c3', '시험3', R.dropAt.id);
        R.dropAt.back = net.pid;
        const a = srv.game.state.actors[net.pid];
        R.dropAt.afterOffline = a.offline;
        ev(`c3 다시 접속(${net.pid})`);
      });
    }
    await once('late', at(0.6), async () => {
      const net = await join('c9', '늦손님');
      net.send({ type: 'SET_AUTOPILOT', actor: net.pid, on: true, profile: profiles[0] });
      ev(`늦손님 합류(${net.pid})`);
    });
    await once('chat', at(0.7), () => { const c = clients.get('c1'); c.net.chat('안녕 다들'); ev('말하기'); });
    // 나간 사람(offline)의 움직임 감시
    // (서버가 나감을 처리해 offline이 된 첫 순간부터 기준을 잡는다 — 그 전엔 아직 온라인이라 움직일 수 있다)
    if (R.dropAt && !R.dropAt.back) {
      const a = srv.game.state.actors[R.dropAt.id];
      if (a.offline) {
        const now = JSON.stringify({ x: a.x, z: a.z, bag: a.bag.length });
        if (R.dropAt.before == null) R.dropAt.before = now;
        else if (now !== R.dropAt.before) R.dropAt.offlineMoved = true;
      }
    }
    if (Date.now() - lastPrint > 5000) { lastPrint = Date.now(); log(`  틱 ${srv.game.state.tick - T0}/${ticks}`); }
    await sleep(6);
  }
  const wallMs = performance.now() - wall0;
  // 멈추고 모두가 서버 틱까지 따라잡게 한다
  srv.pause(true);
  await sleep(200);
  const target = srv.game.state.tick;
  const until = Date.now() + 30000;
  while (Date.now() < until) {
    let all = true;
    for (const c of clients.values()) { c.net.pump(); if (c.net.game.state.tick < target || c.net.resyncing) all = false; }
    if (all) break;
    await sleep(20);
  }
  const sh = srv.game.hash();
  R.finalTick = target - T0;
  R.hashEqual = {};
  for (const [k, c] of clients) {
    R.hashEqual[k] = c.net.game.state.tick === target ? c.net.game.hash() === sh : `틱 ${c.net.game.state.tick}≠${target}`;
    R.clients[k] = { pid: c.net.pid, desyncs: c.net.desyncs, ...stat[k] };
  }
  // 플레이어 진행(자동 조종이 실제로 일했나)
  R.progress = {};
  for (const a of Object.values(srv.game.state.actors)) {
    if (a.kind !== 'player') continue;
    R.progress[a.id] = { name: a.name, offline: !!a.offline, silver: a.silver, level: a.clevel?.lvl, autopilot: !!a.ai?.on, x: Math.round(a.x), z: Math.round(a.z) };
  }
  const st = srv.stats();
  R.server = { wallSec: Math.round(wallMs / 1000), ticksPerSec: Math.round(ticks / (wallMs / 1000)), msPerTick: Math.round((st.tickMs / Math.max(1, st.tickN)) * 100) / 100 };
  R.bytes = { ...bytes, tickPerClientPerSec: Math.round(bytes.tick / Math.max(1, clients.size) / (ticks / 30)) };
  R.saveBytes = srv.game.save().length;
  for (const c of clients.values()) c.net.close();
  await srv.close();
  return R;
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop());
if (isMain) {
  const R = await runMulti({ log: JSON_OUT ? () => {} : console.log });
  if (JSON_OUT) console.log(JSON.stringify(R, null, 1));
  else {
    console.log(`\n멀티 실전 시험: ${R.players}명(+늦손님) · ${R.ticks}틱(게임 ${(R.ticks / 30 / 3600).toFixed(2)}일) · 서버 ${R.speed}배속`);
    console.log(`서버: ${R.server.wallSec}초 걸림 · 초당 ${R.server.ticksPerSec}틱 · 틱당 ${R.server.msPerTick}ms(한 틱 계산+보내기)`);
    console.log(`해시 일치: ${JSON.stringify(R.hashEqual)}`);
    console.log(`손님: ${JSON.stringify(R.clients)}`);
    console.log(`진행: ${JSON.stringify(R.progress)}`);
    console.log(`보낸 양(글자): ${JSON.stringify(R.bytes)} · 세이브 ${R.saveBytes}`);
    if (R.dropAt) console.log(`끊긴 c3: ${JSON.stringify(R.dropAt)}`);
  }
}
