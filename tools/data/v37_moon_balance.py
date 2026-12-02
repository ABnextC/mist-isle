# v3.7: 7장을 어렵게(짐승 레벨 올림, 집게 12마리, 선돌 방어) — campaign 페르소나 진단 결과. 다시 돌려도 같음.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
def load(n): return json.load(open(os.path.join(D, n + '.json')))
def save(n, v):
    p = os.path.join(D, n + '.json'); json.dump(v, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')

C = load('creatures')
for x in C:
    t = {'tide_wolf': (43, 330, 29), 'moon_wraith': (44, 285, 30), 'tide_crab': (42, 285, 28), 'moon_stag': (45, 390, 31), 'ex_tide_queen': (50, 3600, None)}.get(x['id'])
    if t:
        x['level'], x['hp'] = t[0], t[1]
        if t[2]: x['dmg'] = t[2]
save('creatures', C)
E = load('expeditions')
for e in E['list']:
    if e['id'] == 'ex_moon': e['level'] = 50
save('expeditions', E)
Q = load('quests')
for x in Q['quests']:
    if x['id'] == 'sq_moon_wolf': x['level'] = 43  # 조수 늑대(Lv 43)보다 낮지 않게
    if x['id'] == 'c7_tide':
        for s in x['steps']:
            if s['type'] == 'kill': s['count'], s['text'] = 12, '조수 집게 12마리 물리치기'
    if x['id'] == 'c7_stones' and any(s['type'] == 'defend' for s in x['steps']):
        for s in x['steps']:
            if s['type'] == 'defend': s['waves'] = [{'tide_wolf': 2}, {'tide_wolf': 1, 'moon_wraith': 1}, {'moon_wraith': 2, 'tide_crab': 1}]
    if x['id'] == 'c7_stones' and not any(s['type'] == 'defend' for s in x['steps']):
        x['steps'].insert(0, {'type': 'defend', 'site': 'moon_stones', 'text': '달무리 선돌에서 밀려드는 조수 무리 막기',
                              'waves': [{'tide_wolf': 2}, {'tide_wolf': 1, 'moon_wraith': 1}, {'moon_wraith': 2, 'tide_crab': 1}]})
save('quests', Q)
c = load('config'); c['dataVersion'] = max(c.get('dataVersion', 0), 42); save('config', c)
print('dataVersion', c['dataVersion'])
