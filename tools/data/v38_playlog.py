# v3.8: 사람 플레이 기록(클라이언트 전용). 데이터는 그대로, 저장 버전만 올린다. 다시 돌려도 같음.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
p = os.path.join(D, 'config.json')
c = json.load(open(p))
c['dataVersion'] = max(c.get('dataVersion', 0), 43)
json.dump(c, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')
print('dataVersion', c['dataVersion'])
