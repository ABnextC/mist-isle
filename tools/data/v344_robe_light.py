# v3.44 모자 맞춤·눈·경갑 곡선·로브 색: 데이터는 그대로, dataVersion만 맞춘다(에셋·셰이더 전용). 다시 돌려도 같은 결과.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
cp = os.path.join(D, 'config.json')
cf = json.load(open(cp))
cf['dataVersion'] = max(cf.get('dataVersion', 0), 79)
json.dump(cf, open(cp, 'w'), ensure_ascii=False, indent=2); open(cp, 'a').write('\n')
print('dataVersion', cf['dataVersion'])
