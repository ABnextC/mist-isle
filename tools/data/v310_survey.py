# v3.10 분해·탐사: 설정, 탐사 도구 셋과 레시피. 다시 돌려도 같음.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
def load(n): return json.load(open(os.path.join(D, n + '.json')))
def save(n, v):
    p = os.path.join(D, n + '.json'); json.dump(v, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')

cf = load('config')
cf.setdefault('dismantle', {'min': 0.2, 'max': 0.4, 'perLevel': 0.004, 'xp': 0.15})
cf.setdefault('salvage', {'prop': [30, 40]})
cf.setdefault('survey', {'cooldown': 8, 'durCost': 1, 'good': 60, 'fine': 72})
cf['dataVersion'] = max(cf.get('dataVersion', 0), 45)
save('config', cf)

I = load('items'); have = {x['id'] for x in I}
TOOLS = [
    ('tool_survey_1', '탐사 추', 1, 120, 24, 50, 110, '🧭'),
    ('tool_survey_2', '철 탐사봉', 2, 220, 14, 25, 320, '🧭'),
    ('tool_survey_3', '명주 탐사 나침', 3, 360, 6, 10, 900, '🧭'),
]
for id_, name, tier, rng_, err, step, value, icon in TOOLS:
    if id_ in have: continue
    I.append({'id': id_, 'name': name, 'kind': 'equipment', 'stage': 'tool', 'tier': tier, 'value': value, 'icon': icon,
              'survey': {'range': rng_, 'err': err, 'step': step},
              'statConvert': {'durability': {'base': 40 + 30 * tier, 'per': 1.2 * tier, 'round': 0}}, 'weight': 0.4})
save('items', I)

R = load('recipes'); rid = {r['id'] for r in R}
def S(k, i, q): return {'key': k, 'item': i, 'qty': q}
DUR = {'durability': {'shaft.strength': 0.5, 'head.toughness': 0.5}}
NEW = [
    dict(id='rc_survey_1', type='craft', name='탐사 추', skill='tinkering', level=8, station='tinkerbench', stationTier=1, slots=[S('shaft', 'lumber_birch', 2), S('head', 'ingot_copper', 1), S('cord', 'cloth_reed', 1)], stats=DUR, output={'item': 'tool_survey_1', 'qty': 1}, seconds=8, xp=40),
    dict(id='rc_survey_2', type='craft', name='철 탐사봉', skill='tinkering', level=22, station='tinkerbench', stationTier=1, slots=[S('shaft', 'lumber_oak', 2), S('head', 'ingot_iron', 1), S('cord', 'cloth_flax', 1)], stats=DUR, output={'item': 'tool_survey_2', 'qty': 1}, seconds=10, xp=90),
    dict(id='rc_survey_3', type='craft', name='명주 탐사 나침', skill='tinkering', level=34, station='tinkerbench', stationTier=1, slots=[S('shaft', 'lumber_ironwood', 2), S('head', 'ingot_mist', 1), S('cord', 'cloth_mist', 1)], stats=DUR, output={'item': 'tool_survey_3', 'qty': 1}, seconds=14, xp=170),
]
for r in NEW:
    if r['id'] not in rid: R.append(r)
save('recipes', R)
print('dataVersion', cf['dataVersion'])
