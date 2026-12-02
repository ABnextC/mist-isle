# v3.13 멀티 실전 시험: 데이터는 그대로, 데이터 판만 올린다(이주 47→48). 서버와 손님의 판이 다르면 못 붙으므로
# 다시 받기 난수 고침이 든 새 화면만 붙게 하는 효과도 있다. 다시 돌려도 같음.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
p = os.path.join(D, 'config.json'); cf = json.load(open(p))
cf['dataVersion'] = max(cf.get('dataVersion', 0), 48)
json.dump(cf, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')
print('dataVersion', cf['dataVersion'])
