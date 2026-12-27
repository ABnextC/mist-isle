#!/usr/bin/env python3
"""빚은 짐승(client/game/models/realbeasts.js)의 겉면을 미리 구워 client/assets/real/sculpts.json·sculpts.bin.gz에 담는다.

사용: 저장소 뿌리를 정적 서버로 띄운 뒤  python3 tools/realforge/bake.py http://127.0.0.1:8790
playwright(파이썬)가 있어야 한다. 약 30초 걸린다.
"""
import base64
import gzip
import json
import os
import pathlib
import sys

from playwright.sync_api import sync_playwright

OUT = pathlib.Path(__file__).resolve().parents[2] / 'client/assets/real'
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8790'
JS = """async () => {
  const { makeCreature } = await import('/client/game/models/creatures.js');
  const { makeMount } = await import('/client/game/models/mounts.js');
  const { packSculpts } = await import('/client/game/models/realbeasts.js');
  for (const t of ['crab', 'stone_haetae', 'imugi', 'mist_wraith']) makeCreature(t, 3);
  for (const t of ['pony', 'horse', 'storm', 'goat', 'mist_deer']) makeMount(t, 3);
  const { meta, bin } = packSculpts();
  let s = '';
  for (let i = 0; i < bin.length; i += 32768) s += String.fromCharCode(...bin.subarray(i, i + 32768));
  return [JSON.stringify(meta), btoa(s)];
}"""

with sync_playwright() as p:
    exe = os.environ.get('CHROMIUM')
    b = p.chromium.launch(args=['--no-sandbox'], **({'executable_path': exe} if exe else {}))
    pg = b.new_page()
    pg.goto(BASE + '/tools/realforge/beasts.html?real=1&bake', timeout=60000)
    meta, data = pg.evaluate(JS)
    b.close()
(OUT / 'sculpts.json').write_text(meta)
(OUT / 'sculpts.bin.gz').write_bytes(gzip.compress(base64.b64decode(data), 9, mtime=0))
print({k: v['tri'] for k, v in json.loads(meta).items()}, len(data) * 3 // 4 // 1024, 'KB')
