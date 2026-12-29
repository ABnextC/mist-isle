// 사람 플레이 기록(v3.8) — 브라우저 쪽 연결. 순수 계산은 playlog-core.js에 있다.
// 어디서 쓰러지고, 어떤 명령이 거절되고, 어떤 의뢰에서 멈췄는지를 이 기기 안에 남긴다. 서버로 보내지 않는다.
import { newSession, record, recordError, recordFps, tick, trim, summarize, lines } from './playlog-core.js';

const KEY = 'mist-isle:playlog';
const EVENTS = ['actor.down', 'quest.start', 'quest.step', 'quest.done', 'quest.fail', 'level.up', 'craft.done', 'gather.done', 'cross', 'exp.start', 'exp.clear', 'exp.fail'];

function load() {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (j && j.v === 1 && Array.isArray(j.sessions)) return j;
  } catch { /* 깨진 기록은 버린다 */ }
  return { v: 1, sessions: [] };
}

export function createPlaylog({ game, data, pid, ver, device, regionAt }) {
  const log = load();
  const t0 = Date.now();
  const s = newSession({ id: t0.toString(36), start: t0, ver, device });
  log.sessions.push(s);
  const me = () => game.state.actors[pid];
  const region = () => { const a = me(); return a ? regionAt(data.lists.regions, a.x).id : '?'; };
  const secNow = () => Math.round(s.secs);
  const ctx = () => ({ region: region(), lvl: me()?.clevel?.lvl ?? 1 });

  const save = () => {
    const a = me();
    if (a) {
      const active = Object.entries(a.quests?.active || {});
      const q = active.find(([id]) => data.quests[id]?.kind === 'main') || active[0];
      s.end = { region: region(), x: Math.round(a.x), z: Math.round(a.z), quest: q ? q[0] : null, step: q ? q[1].step : null, lvl: a.clevel?.lvl ?? 1 };
    }
    try { localStorage.setItem(KEY, JSON.stringify(trim(log))); } catch { /* 저장 불가 */ }
  };

  // 접속 전에 이미 진행 중이던 의뢰도 열린 의뢰로 잡는다
  for (const [id, q] of Object.entries(me()?.quests?.active || {})) s.quests.push({ t: 0, id, ev: 'step', step: q.step ?? 0 });

  for (const type of EVENTS) {
    game.on(type, (ev) => { if (ev.actor === pid) record(s, { ...ev, type }, secNow(), ctx()); });
  }
  // 거절된 명령을 센다(어디서 헷갈리는지의 가장 정직한 신호)
  const raw = game.dispatch?.bind(game);
  if (raw) {
    game.dispatch = (cmd) => {
      const r = raw(cmd);
      if (r && r.ok === false && cmd?.actor === pid && cmd.type !== 'MOVE_INPUT' && cmd.type !== 'MOVE') recordError(s, cmd.type, r.error);
      return r;
    };
  }

  // 화면이 보이는 동안만 시간을 센다
  setInterval(() => { if (document.visibilityState === 'visible') tick(s, region(), 5); }, 5000);
  // 30초마다 평균 프레임
  let frames = 0;
  let last = performance.now();
  let screen = null; // () => { gpu, tier }
  let hid = false; // 30초 안에 화면을 가린 적이 있으면 그 구간은 버린다
  const loop = () => { frames++; requestAnimationFrame(loop); };
  // 섬이 다 열린 뒤부터 잰다(v3.97). 그 전에는 셰이더를 준비하느라 멈춘 로딩 시간이 첫 30초에 섞여 실제보다 느리게 적혔다
  let started = false;
  const ready = () => {
    if (started) return;
    started = true;
    s.fpsV = 2;
    last = performance.now();
    requestAnimationFrame(loop);
    setInterval(() => {
      const now = performance.now();
      const a = me();
      const sc = screen?.() || {};
      if (sc.gpu) s.device.gpu = sc.gpu;
      if (!hid && document.visibilityState === 'visible') recordFps(s, (frames * 1000) / Math.max(1, now - last), a ? { region: region(), x: Math.round(a.x), z: Math.round(a.z), tier: sc.tier } : null);
      hid = document.visibilityState !== 'visible';
      frames = 0;
      last = now;
    }, 30000);
  };
  setInterval(save, 15000);
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { hid = true; save(); } });
  save();

  const names = () => {
    const o = {};
    for (const r of data.lists.regions) o[r.id] = r.name;
    for (const [id, c] of Object.entries(data.creatures)) o[id] = c.name;
    return o;
  };
  return {
    ready,
    setScreen(f) { screen = f; },
    summary: () => summarize(log),
    lines: () => lines(summarize(log), names()),
    json() {
      save();
      return JSON.stringify({ app: 'mist-isle', ver, exportedAt: new Date().toISOString(), summary: summarize(log), log }, null, 1);
    },
    // 폰의 앱 안 브라우저는 파일 내려받기가 막힐 수 있어 복사 길도 둔다
    async copy() {
      const text = this.json();
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch { /* 아래 대체 방법 */ }
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:0;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      let okc = false;
      try { okc = document.execCommand('copy'); } catch { okc = false; }
      ta.remove();
      return okc;
    },
    // 사용자가 단추를 누르면 파일로 내려받는다
    export() {
      const blob = new Blob([this.json()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `mist-isle-playlog-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    },
    clear() {
      log.sessions.length = 0;
      log.sessions.push(s);
      Object.assign(s, newSession({ id: s.id, start: s.start, ver, device }));
      save();
    },
  };
}
