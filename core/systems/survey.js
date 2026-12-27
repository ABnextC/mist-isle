// 탐사(v3.10, 설계 6.5): 탐사 도구로 주변 산지의 방향·거리·속성 범위를 보고, 마을 게시판에서 산지 소문을 읽는다.
// 정확한 자리는 알려 주지 않는다. 좋은 도구일수록 멀리 보고, 값이 정확하다.
import { regionAt } from '../terrain.js';
import { questNote } from './quests.js';

const DIRS = ['동', '북동', '북', '북서', '서', '남서', '남', '남동'];
// z가 커지는 쪽이 북(지도 위), x가 작아지는 쪽이 동(3D 화면에서 북쪽을 볼 때 오른쪽)
export function dirOf(dx, dz) {
  const ang = Math.atan2(dz, -dx);
  return DIRS[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8];
}
const stepRound = (v, s) => Math.round(v / s) * s;

export function toolOf(ctx, a) {
  let best = null;
  for (const e of a.bag) {
    const d = ctx.data.items[e.item];
    if (!d.survey || e.broken) continue;
    if (!best || d.survey.range > ctx.data.items[best.item].survey.range) best = e;
  }
  return best;
}

export function surveyError(ctx, a) {
  const e = toolOf(ctx, a);
  if (!e) return 'no_survey_tool';
  if (ctx.state.t - (a.surveyAt ?? -1e9) < ctx.cfg.survey.cooldown) return 'too_soon';
  return { e };
}

export function survey(ctx, a, p) {
  const { e } = p;
  const S = ctx.data.items[e.item].survey;
  const region = regionAt(ctx.data.lists.regions, a.x).id;
  const day = ctx.clock.day(ctx.state.t);
  const found = [];
  for (const v of Object.values(ctx.state.veins)) {
    if (v.region !== region || v.common || !v.center) continue;
    const dx = v.center[0] - a.x;
    const dz = v.center[1] - a.z;
    const d = Math.hypot(dx, dz);
    if (d - v.radius > S.range) continue;
    const lot = ctx.state.lots[v.lot];
    const props = {};
    for (const [k, val] of Object.entries(lot.props)) props[k] = [Math.max(0, Math.round(val - S.err)), Math.min(100, Math.round(val + S.err))];
    found.push({ vein: v.id, name: v.name, item: v.item, label: ctx.data.nodes[v.node].label, dir: dirOf(dx, dz), dist: Math.max(0, stepRound(d - v.radius, S.step)), left: v.closesOnDay == null ? null : Math.max(0, v.closesOnDay - day), props });
  }
  found.sort((x, y) => x.dist - y.dist);
  a.surveyAt = ctx.state.t;
  a.survey = { t: ctx.state.t, region, tool: e.item, found: found.slice(0, 8) };
  if (e.maxDur != null) {
    e.dur = Math.max(0, e.dur - ctx.cfg.survey.durCost);
    if (e.dur <= 0) e.broken = true;
  }
  ctx.emit('survey.done', { actor: a.id, count: a.survey.found.length, tool: e.item });
  questNote(ctx, a, 'survey', {});
}
