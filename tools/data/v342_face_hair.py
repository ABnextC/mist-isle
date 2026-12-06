# v3.42 머리·이목구비·얼굴 형태: 데이터는 그대로, dataVersion만 맞춘다(체형은 몸 묶음(에셋) 전용). 다시 돌려도 같은 결과.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
cp = os.path.join(D, 'config.json')
cf = json.load(open(cp))
cf['dataVersion'] = max(cf.get('dataVersion', 0), 77)
json.dump(cf, open(cp, 'w'), ensure_ascii=False, indent=2); open(cp, 'a').write('\n')
print('dataVersion', cf['dataVersion'])
