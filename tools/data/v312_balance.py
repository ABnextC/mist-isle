# v3.12 밸런스: 데이터 판만 올린다(이주 46→47). 조정 값이 늘면 여기에 더한다. 다시 돌려도 같음.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
def load(n): return json.load(open(os.path.join(D, n + '.json')))
def save(n, v):
    p = os.path.join(D, n + '.json'); json.dump(v, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')
cf = load('config'); cf['dataVersion'] = max(cf.get('dataVersion', 0), 47); save('config', cf)
print('dataVersion', cf['dataVersion'])

# 7장 「달무리 선돌」: 선돌 지킴이(사슴 하나·망령 둘)가 이미 서 있는데 물결이 일곱 마리라 입문자는 레벨이 두 칸 위여도 넘기지 못했다
# (campaign 콩이 10번 이상 쓰러짐). 물결을 넷으로 줄인다: 조수 늑대 / 달무리 망령 / 조수 늑대+조수 집게
Q = load('quests'); lst = Q if isinstance(Q, list) else Q['quests']
for q in lst:
    if q['id'] == 'c7_stones':
        for st in q['steps']:
            if st['type'] == 'defend':
                st['waves'] = [{'tide_wolf': 1}, {'moon_wraith': 1}, {'tide_wolf': 1, 'tide_crab': 1}]
save('quests', Q)

# 6장 안개 폭풍 지대: 입구(z 140~)에 선 등불단 결사대(Lv42×4)가 6장 권장(34~40)보다 세서, 이야기 길목에서 입문자는 아홉 번, 전투광도 일곱 번 쓰러졌다.
# 레벨 39·셋으로 낮춘다. 분쟁 구역(PvP)은 그대로다
Rv = load('rivals')
for b in Rv['bands']:
    if b['id'] == 'storm':
        b['level'] = 39
        b['count'] = 3
save('rivals', Rv)
