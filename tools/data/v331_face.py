# v3.31 얼굴·머리: 나이 든 NPC에 look.age(0~1)를 준다(주름·희끗한 머리). 머리 모양·얼굴은 시드로 정해져 데이터가 필요 없다.
# 다시 돌려도 같은 결과.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
p = os.path.join(D, 'npcs.json')
raw = open(p).read()
lines = raw.split('\n')
indent = len(lines[1]) - len(lines[1].lstrip())
data = json.loads(raw)
OLD = {'늙은 사냥꾼': 0.9, '물러난 뱃사람': 0.85, '숲의 은자': 0.9, '여울 어른': 0.85, '느티골 촌장': 0.72, '잿빛 함대 제독': 0.7, '물안개 무녀': 0.6}
n = 0
for x in data:
    a = OLD.get(x.get('title'))
    if a is not None:
        x['look']['age'] = a
        n += 1
json.dump(data, open(p, 'w'), ensure_ascii=False, indent=indent)
open(p, 'a').write('\n')
cp = os.path.join(D, 'config.json')
cf = json.load(open(cp))
cf['dataVersion'] = max(cf.get('dataVersion', 0), 66)
json.dump(cf, open(cp, 'w'), ensure_ascii=False, indent=2); open(cp, 'a').write('\n')
print('age', n, 'dataVersion', cf['dataVersion'])
