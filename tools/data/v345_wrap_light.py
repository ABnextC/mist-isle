# v3.45 두건 크기·경갑 어깨·바지: 데이터는 그대로, dataVersion만 맞춘다(에셋·셰이더 전용). 다시 돌려도 같은 결과.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
cp = os.path.join(D, 'config.json')
cf = json.load(open(cp))
cf['dataVersion'] = max(cf.get('dataVersion', 0), 80)
json.dump(cf, open(cp, 'w'), ensure_ascii=False, indent=2); open(cp, 'a').write('\n')
print('dataVersion', cf['dataVersion'])
