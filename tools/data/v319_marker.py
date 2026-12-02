# v3.19 풀 모양: 규칙은 그대로이고 풀밭 겉모습만 바뀌었다. 저장 이주(엔진 표시만)에 맞춰 데이터 판만 올린다. 다시 돌려도 같음.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
p = os.path.join(D, 'config.json')
cf = json.load(open(p))
cf['dataVersion'] = max(cf.get('dataVersion', 0), 54)
json.dump(cf, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')
print('dataVersion', cf['dataVersion'])
