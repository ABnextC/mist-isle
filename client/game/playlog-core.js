// 사람 플레이 기록(v3.8) — 화면 코드(DOM)에 기대지 않는 순수 부분.
// 기록은 기기 안(localStorage)에만 남고 어디로도 보내지 않는다. 내보내기는 사용자가 단추를 눌러야 한다.
// 모양: { v: 1, sessions: [session...] }  (최근 MAX_SESSIONS개만 둔다)
export const MAX_SESSIONS = 20;
const MAX_DEATHS = 60;
const MAX_FPS = 120;
const MAX_STEPS = 80;

export function newSession(meta) {
  return {
    id: meta.id,
    start: meta.start, // 에포크 ms
    ver: meta.ver,
    device: meta.device || {},
    secs: 0, // 화면이 보인 시간(초)
    byRegion: {}, // 지역별 초
    deaths: [], // { t, region, species, by, x, z, lvl }
    errors: {}, // "명령:오류코드" → 횟수
    quests: [], // { t, id, ev: start|step|done|fail, step? }
    levels: [], // { t, lvl }
    crafts: 0,
    gathers: 0,
    crossings: [], // { t, to }
    exps: [], // { t, ex, ev }
    fps: [], // 30초마다 평균 프레임
    end: null, // 마지막 모습: { region, x, z, quest, step, lvl }
  };
}

const cap = (arr, n) => { if (arr.length > n) arr.splice(0, arr.length - n); };

// 이벤트 하나를 세션에 적는다. t는 세션 시작 뒤 초.
export function record(s, ev, t, ctx) {
  const { type } = ev;
  if (type === 'actor.down') {
    s.deaths.push({ t, region: ctx.region, species: ev.species || (ev.by ? 'player' : null), x: Math.round(ev.x), z: Math.round(ev.z), lvl: ctx.lvl });
    cap(s.deaths, MAX_DEATHS);
  } else if (type === 'quest.start') s.quests.push({ t, id: ev.quest, ev: 'start' });
  else if (type === 'quest.step') { s.quests.push({ t, id: ev.quest, ev: 'step', step: ev.step }); cap(s.quests, MAX_STEPS); }
  else if (type === 'quest.done') s.quests.push({ t, id: ev.quest, ev: 'done' });
  else if (type === 'quest.fail') s.quests.push({ t, id: ev.quest, ev: 'fail' });
  else if (type === 'level.up') s.levels.push({ t, lvl: ev.lvl ?? ctx.lvl });
  else if (type === 'craft.done') s.crafts++;
  else if (type === 'gather.done') s.gathers++;
  else if (type === 'cross') s.crossings.push({ t, to: ev.to ?? ctx.region });
  else if (type === 'exp.clear' || type === 'exp.fail' || type === 'exp.start') s.exps.push({ t, ex: ev.ex, ev: type.slice(4) });
}

export function recordError(s, cmdType, error) {
  const k = `${cmdType}:${error}`;
  s.errors[k] = (s.errors[k] || 0) + 1;
}

// at: { region, x, z, tier } — 가장 느렸던 30초가 어디였고 화질이 무엇이었는지
export function recordFps(s, fps, at = null) {
  if (at && (!s.fpsLow || fps < s.fpsLow.fps)) s.fpsLow = { fps: Math.round(fps), ...at };
  s.fps.push(Math.round(fps));
  cap(s.fps, MAX_FPS);
}

export function tick(s, region, sec) {
  s.secs += sec;
  s.byRegion[region] = (s.byRegion[region] || 0) + sec;
}

export function trim(log) {
  cap(log.sessions, MAX_SESSIONS);
  return log;
}

const top = (obj, n) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, n);

// 여러 세션을 한눈에: 어디서 죽고, 무엇이 거절되고, 어디서 멈췄는지
export function summarize(log) {
  const S = log.sessions || [];
  const out = { sessions: S.length, minutes: 0, byRegion: {}, deathsBySpecies: {}, deathsByRegion: {}, errors: {}, questsDone: 0, questsStarted: 0, crafts: 0, gathers: 0, fpsAvg: null, fpsMin: null, fpsLow: null, gpu: null, stuck: [], lastEnd: null };
  const open = new Map(); // 접속을 건너 이어지는 열린 의뢰(시작·단계 뒤 끝났다는 기록이 없는 것)
  let fpsN = 0;
  let fpsSum = 0;
  const clean = S.some((s) => s.fpsV === 2 && s.fps.length); // 로딩이 섞인 옛 기록은 새 기록이 생기면 뺀다
  for (const s of S) {
    out.minutes += s.secs / 60;
    for (const [r, v] of Object.entries(s.byRegion)) out.byRegion[r] = (out.byRegion[r] || 0) + v / 60;
    for (const d of s.deaths) {
      out.deathsBySpecies[d.species || '?'] = (out.deathsBySpecies[d.species || '?'] || 0) + 1;
      out.deathsByRegion[d.region] = (out.deathsByRegion[d.region] || 0) + 1;
    }
    for (const [k, v] of Object.entries(s.errors)) out.errors[k] = (out.errors[k] || 0) + v;
    for (const q of s.quests) { if (q.ev === 'done') out.questsDone++; if (q.ev === 'start') out.questsStarted++; }
    out.crafts += s.crafts;
    out.gathers += s.gathers;
    if (s.device?.gpu) out.gpu = s.device.gpu;
    if (s.fpsLow && (!out.fpsLow || s.fpsLow.fps < out.fpsLow.fps)) out.fpsLow = s.fpsLow;
    if (!clean || s.fpsV === 2) for (const f of s.fps) { fpsSum += f; fpsN++; out.fpsMin = out.fpsMin == null ? f : Math.min(out.fpsMin, f); }
    for (const q of s.quests) {
      if (q.ev === 'start' || q.ev === 'step') open.set(q.id, { ...q, session: s.id, endSec: Math.round(s.secs) });
      if (q.ev === 'done' || q.ev === 'fail') open.delete(q.id);
    }
    if (s.end) out.lastEnd = s.end;
  }
  for (const [id, q] of open) out.stuck.push({ quest: id, step: q.step ?? 0, session: q.session, atSec: q.t, endSec: q.endSec });
  if (fpsN) out.fpsAvg = Math.round(fpsSum / fpsN);
  out.minutes = Math.round(out.minutes);
  for (const k of Object.keys(out.byRegion)) out.byRegion[k] = Math.round(out.byRegion[k]);
  return out;
}

// 사람이 읽는 몇 줄(설정 창 표시용)
export function lines(sum, names = {}) {
  if (!sum.sessions) return ['아직 기록이 없다.'];
  const nm = (k) => names[k] || k;
  const L = [`접속 ${sum.sessions}번 · ${sum.minutes}분 · 의뢰 ${sum.questsDone}개 끝냄 · 채집 ${sum.gathers}회 · 제작 ${sum.crafts}회`];
  const d = top(sum.deathsBySpecies, 3).map(([k, v]) => `${nm(k)} ${v}`);
  L.push(`쓰러짐: ${Object.values(sum.deathsBySpecies).reduce((a, b) => a + b, 0)}번${d.length ? ` (${d.join(', ')})` : ''}`);
  const e = top(sum.errors, 3).map(([k, v]) => `${k} ${v}`);
  if (e.length) L.push(`자주 거절된 명령: ${e.join(', ')}`);
  if (sum.fpsAvg != null) {
    const w = sum.fpsLow;
    L.push(`화면 평균 ${sum.fpsAvg}fps (가장 낮은 30초 ${sum.fpsMin}${w ? ` · ${nm(w.region)} ${w.x}, ${w.z} · ${w.tier || '?'} 화질` : ''})`);
  }
  if (sum.gpu) L.push(`그래픽카드: ${sum.gpu}`);
  return L;
}
