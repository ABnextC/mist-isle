# 창 글자 속 이모지 → 선 아이콘(v3.63): python3 tools/icons/emoji_icons.py <lucide-static 폴더>
# lucide-static(ISC, npm pack lucide-static)의 icons/*.svg에서 아래 표에 쓴 것만 뽑아 client/game/emoji-icons.js를 쓴다.
# 색이 뜻인 동그라미·네모(세력 표시 등)는 그 색으로 채운다. 표에 없는 이모지는 화면에서 그대로 남는다.
import os, re, sys, json
SRC = sys.argv[1]
M = {}
exec(open(os.path.join(os.path.dirname(__file__), 'emoji_map.py'), encoding='utf8').read())
# 색: 이모지가 가진 뜻(돈=금빛, 하트=붉음 등). 값은 CSS 색 변수 또는 색
TONE = {
 'coins':'#e9c27d','gem':'#9fd3e6','heart':'#e06a6a','heart-pulse':'#e57fa0','flame':'#f08a4b','flame-kindling':'#f0b24b','sprout':'#8fc76a','leaf':'#8fc76a','trees':'#7fae5e','tree-pine':'#7fae5e','logs':'#b48a5a','slice':'#d8c8a8','pickaxe':'#c9b49a','ruler-dimension-line':'#c9b49a',
 'droplet':'#6fb0e0','waves':'#6fb0e0','snowflake':'#a9d8f0','star':'#f0cf6a','sparkles':'#f0cf6a','sparkle':'#f0cf6a','skull':'#d8d0c0','triangle-alert':'#f0b24b','ban':'#e06a6a',
 'circle-check':'#8fc76a','check':'#8fc76a','lock':'#b9b2a4','lock-open':'#e9c27d','trophy':'#e9c27d','zap':'#f0cf6a','moon':'#c9c4f0','sun':'#f0cf6a','sunrise':'#f0b24b','wheat':'#e0c070',
 'fish':'#7fc0d8','fish-symbol':'#7fc0d8','beer':'#e0b050','cake':'#f0a0b0','gift':'#e9a0c0','cloud-fog':'#b8c4cc','mountain':'#b9b2a4','mountain-snow':'#e07a50','anchor':'#7fa8d8','book':'#7fa8e0',
 'scroll-text':'#e0c79a','layers':'#b08560','flag':'#e06a6a','castle':'#c9b48a','compass':'#e9c27d','paw-print':'#c9a27a','swords':'#d8c8a8','shield':'#a8c0d8','bow-arrow':'#c9a27a','hammer':'#c9b49a','axe':'#c9b49a',
}
COLOR = {'🔴':'#d9534f','🟥':'#d9534f','🔵':'#4f8fd9','🟦':'#4f8fd9','🟢':'#5cb85c','🟩':'#5cb85c','🟡':'#e8c24a','🟨':'#e8c24a','🟣':'#9b6fd0','🟪':'#9b6fd0','🟠':'#e8904a','⚪':'#e8e4dc','⬜':'#e8e4dc','⚫':'#333','⬛':'#333'}
paths = {}
for name in sorted(set(M.values())):
    s = open(os.path.join(SRC, 'icons', name + '.svg'), encoding='utf8').read()
    body = s[s.index('>', s.index('<svg')) + 1:s.rindex('</svg>')]
    body = re.sub(r'\s+', ' ', body).strip()
    paths[name] = body
emo = {}
for ch, name in M.items():
    e = {'n': name}
    if ch in COLOR: e['f'] = COLOR[ch]
    elif name in TONE: e['c'] = TONE[name]
    emo[ch] = e
out = ['// 자동 생성(tools/icons/emoji_icons.py) — 고치지 말 것. Lucide(ISC) 아이콘 ' + str(len(paths)) + '개.',
       'export const EP = ' + json.dumps(paths, ensure_ascii=False, indent=0) + ';',
       'export const EMO = ' + json.dumps(emo, ensure_ascii=False, indent=0) + ';', '']
open('client/game/emoji-icons.js', 'w', encoding='utf8').write('\n'.join(out))
print(len(paths), 'icons,', len(emo), 'emoji')
