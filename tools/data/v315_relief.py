# v3.15 지형 굴곡: 옛 네 지역에 구릉·능선·분지를 흩어 놓는다(terrain.relief).
# count 덩이 수(최대), tries 자리 뽑기 횟수, rMin·rMax 크기(m), amp 높이(m), shore 남쪽 바닷가에서 띄우는 폭, edge 동·서·북 가장자리에서 띄우는 폭, keep 마을·터에서 더 띄우는 폭.
# 다시 돌려도 같음.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
def load(n): return json.load(open(os.path.join(D, n + '.json')))
def save(n, v):
    p = os.path.join(D, n + '.json'); json.dump(v, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')
cf = load('config'); cf['dataVersion'] = max(cf.get('dataVersion', 0), 50); save('config', cf)
print('dataVersion', cf['dataVersion'])
AMP = {'wreck_coast': 8, 'swamp_shore': 5, 'ember_ridge': 10, 'mist_heart': 10}
R = load('regions'); lst = R if isinstance(R, list) else R['regions']
for r in lst:
    if r['id'] in AMP:
        r['terrain']['relief'] = {'count': 24, 'tries': 1500, 'rMin': 26, 'rMax': 72, 'amp': AMP[r['id']], 'shore': 40, 'edge': 40, 'keep': 2}
        print('relief', r['id'])
save('regions', R)
