# v3.30 마을 겉옷: 머리 장비 없는 로브 입은 NPC 중 시드가 짝수인 사람을 무릎 위 겉옷(smock)으로 바꾼다. 다시 돌려도 같은 결과.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
p = os.path.join(D, 'npcs.json')
raw = open(p).read()
lines = raw.split('\n')
indent = len(lines[1]) - len(lines[1].lstrip())
data = json.loads(raw)
n = 0
for x in data:
    l = x['look']
    if l.get('chest') in ('robe', 'smock') and not l.get('head'):
        l['chest'] = 'smock' if l.get('seed', 0) % 2 == 0 else 'robe'
        n += l['chest'] == 'smock'
json.dump(data, open(p, 'w'), ensure_ascii=False, indent=indent)
open(p, 'a').write('\n')
cp = os.path.join(D, 'config.json')
cf = json.load(open(cp))
cf['dataVersion'] = max(cf.get('dataVersion', 0), 65)
json.dump(cf, open(cp, 'w'), ensure_ascii=False, indent=2); open(cp, 'a').write('\n')
print('smock', n, 'dataVersion', cf['dataVersion'])
