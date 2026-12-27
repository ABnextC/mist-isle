// 표준 입력 대신 파일로: node simplify.mjs in.json — [{pos,uv,idx,ratio,out}] 파일 경로 묶음을 meshoptimizer로 줄인다.
import fs from 'node:fs';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import { MeshoptSimplifier as S } from 'meshoptimizer';
await S.ready;
const rd = (f, C) => { const b = fs.readFileSync(f); return new C(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
for (const j of JSON.parse(fs.readFileSync(process.argv[2]))) {
  const pos = rd(j.pos, Float32Array), uv = rd(j.uv, Float32Array), idx = rd(j.idx, Uint32Array);
  const want = Math.max(3, Math.floor((idx.length * j.ratio) / 3) * 3);
  // 조각 지우기(Prune)는 목표에 못 닿거나 통째로 지워질 때가 있어 결과를 보고 고른다
  let [ni] = S.simplifyWithAttributes(idx, pos, 3, uv, 2, [0.1, 0.1], null, want, 1, []);
  if (ni.length > want * 1.3) {
    const [p] = S.simplifyWithAttributes(idx, pos, 3, uv, 2, [0.02, 0.02], null, want, 1, ['Prune', 'Permissive']);
    if (p.length > want * 0.4) ni = p;
    else [ni] = S.simplifySloppy(idx, pos, 3, null, want, 1);
  }
  fs.writeFileSync(j.out, Buffer.from(ni.buffer, ni.byteOffset, ni.byteLength));
}
