// glb 표준 점검(2026-12-15 도입): Khronos glTF Validator로 client/assets 아래 glb를 검사한다.
// 사용: npm run glbcheck [-- 파일…] [--strict]
// 보고만 한다. --strict를 주면 오류가 있을 때 실패(종료 코드 1)로 친다.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import validator from 'gltf-validator';

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const named = args.filter((a) => !a.startsWith('--'));

function findGlb(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) findGlb(p, out);
    else if (name.endsWith('.glb')) out.push(p);
  }
  return out;
}

const files = named.length ? named : findGlb('client/assets');
let errors = 0;
for (const f of files) {
  const t = Date.now();
  const r = await validator.validateBytes(new Uint8Array(readFileSync(f)), { maxIssues: 500 });
  const is = r.issues;
  errors += is.numErrors;
  console.log(`${relative('.', f)}: 오류 ${is.numErrors}, 경고 ${is.numWarnings}, 정보 ${is.numInfos} (${Date.now() - t}ms)`);
  const byCode = {};
  for (const m of is.messages) {
    if (m.severity > 1) continue; // 0 오류, 1 경고만 묶어 보인다
    const k = m.code;
    byCode[k] ??= { n: 0, first: m };
    byCode[k].n++;
  }
  for (const [code, { n, first }] of Object.entries(byCode)) {
    console.log(`  ${code} ×${n}  예: ${first.pointer} — ${first.message}`);
  }
}
if (strict && errors) process.exit(1);
