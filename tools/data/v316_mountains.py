# v3.16 높은 산: 옛 네 지역에 큰 산을 올린다(terrain.mountains).
# count 산 수(최대), tries 자리 뽑기 횟수, rMin·rMax 밑동 반지름(m), ampMin·ampMax 높이(m, 잔 굴곡으로 ±10%),
# shore 남쪽 바닷가·edge 가장자리에서 띄우는 폭, keep 마을·터에서 더 띄우는 폭. 다시 돌려도 같음.
# 지역마다 비어 있는 넓이가 달라(첫 섬 반지름 약 45 m, 갈대 늪 약 55 m, 능선·안개 약 80 m) 높이도 밑동에 맞춰 나눈다.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
def load(n): return json.load(open(os.path.join(D, n + '.json')))
def save(n, v):
    p = os.path.join(D, n + '.json'); json.dump(v, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')
cf = load('config'); cf['dataVersion'] = max(cf.get('dataVersion', 0), 51); save('config', cf)
print('dataVersion', cf['dataVersion'])
M = {
    'wreck_coast': dict(count=1, rMin=40, rMax=46, ampMin=24, ampMax=30),
    'swamp_shore': dict(count=1, rMin=50, rMax=56, ampMin=32, ampMax=40),
    'ember_ridge': dict(count=2, rMin=70, rMax=82, ampMin=50, ampMax=68),
    'mist_heart': dict(count=2, rMin=76, rMax=92, ampMin=54, ampMax=72),
}
# 강: cell 길찾기 칸(m), count 물길 수, tries 원천 뽑기, minH·maxH 원천 높이 범위(산꼭대기가 아니라 기슭·골짜기에서 시작), sep 원천끼리 거리, minLen 최소 길이,
# climb 오르막 비용, wiggle 옆 일렁임(m), sink 물이 땅보다 낮은 정도, depth 물 깊이, wMin·wMax·grow 폭(m)·하류로 넓어지는 비율,
# bank 둑 경사 폭, keep 마을·터 비켜 서는 폭, edge 가장자리 비켜 서는 폭
RIV = {
    'wreck_coast': dict(count=2, minH=12, maxH=30), 'swamp_shore': dict(count=2, minH=12, maxH=34),
    'ember_ridge': dict(count=3, minH=22, maxH=52), 'mist_heart': dict(count=3, minH=22, maxH=52),
}
R = load('regions'); lst = R if isinstance(R, list) else R['regions']
for r in lst:
    if r['id'] in M:
        r['terrain']['mountains'] = dict(M[r['id']], tries=3000, shore=36, edge=36, keep=14)
        r['terrain']['rivers'] = dict(RIV[r['id']], cell=8, tries=4000, sep=70, minLen=90, climb=9, wiggle=3, sink=0.6, depth=0.9, wMin=3, wMax=7, grow=0.02, bank=7, keep=30, edge=50)
        print('mountains+rivers', r['id'])
save('regions', R)
