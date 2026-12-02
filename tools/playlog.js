#!/usr/bin/env node
// 사람 플레이 기록(설정 → 플레이 기록 → 내려받기)을 읽어 한눈에 보여 준다.
// 쓰는 법: node tools/playlog.js 파일.json [--json]
import fs from 'node:fs';
import { summarize, lines } from '../client/game/playlog-core.js';

const file = process.argv[2];
if (!file) { console.error('쓰는 법: node tools/playlog.js 기록파일.json [--json]'); process.exit(2); }
const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
const log = raw.log || raw;
const sum = summarize(log);
if (process.argv.includes('--json')) { console.log(JSON.stringify(sum, null, 1)); process.exit(0); }
console.log(lines(sum).join('\n'));
console.log('\n지역별 머문 분:', JSON.stringify(sum.byRegion));
console.log('쓰러진 지역:', JSON.stringify(sum.deathsByRegion));
if (sum.stuck.length) {
  console.log('\n끝내지 못하고 접은 의뢰:');
  for (const s of sum.stuck) console.log(`  ${s.quest} (단계 ${s.step}) — 접속 ${s.session}, ${s.atSec}초에 시작/진행, ${s.endSec}초에 종료`);
}
if (sum.lastEnd) console.log('\n마지막 모습:', JSON.stringify(sum.lastEnd));
