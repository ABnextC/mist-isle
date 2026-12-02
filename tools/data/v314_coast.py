# v3.14 월드 통일: 옛 네 지역(등대섬·늪 기슭·잿빛 능선·안개의 심장)의 서·동·북 가장자리를 달무리 만처럼 울퉁불퉁한 바닷가로.
# terrain.coast: in(해안선이 가장자리에서 안쪽으로 가장 들어오는 m), out(바깥으로 가장 나가는 m), scale(잡음 크기), round(모서리 둥글리기), fade(해안에서 안쪽으로 모래→옛 높이로 이어 붙이는 폭), reach(가장자리에서 이보다 먼 곳은 옛 높이 그대로)
# 다시 돌려도 같음.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
def load(n): return json.load(open(os.path.join(D, n + '.json')))
def save(n, v):
    p = os.path.join(D, n + '.json'); json.dump(v, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')
cf = load('config'); cf['dataVersion'] = max(cf.get('dataVersion', 0), 49); save('config', cf)
print('dataVersion', cf['dataVersion'])
R = load('regions'); lst = R if isinstance(R, list) else R['regions']
for r in lst:
    if r['id'] in ('wreck_coast', 'swamp_shore', 'ember_ridge', 'mist_heart'):
        r['terrain']['coast'] = {'in': 36, 'out': 40, 'scale': 70, 'round': 40, 'fade': 44, 'reach': 140}
        print('coast', r['id'])
save('regions', R)
