# v3.26 마을 술집·상점·건물 주인: 데이터만 바꾼다. 다시 돌려도 같은 결과(이미 있으면 덮어쓴다).
import json, math, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
def load(n): return json.load(open(os.path.join(D, n)))
def save(n, d, **kw):
    p = os.path.join(D, n); json.dump(d, open(p, 'w'), ensure_ascii=False, **kw); open(p, 'a').write('\n')

PUBS = json.loads(r'''[{"id": "tavern_lighthouse", "kind": "tavern", "layout": "tavern", "name": "등대 마을 술집", "at": "s_lighthouse", "dx": 0, "dz": -24, "rot": 0}, {"id": "shop_lighthouse", "kind": "shop", "layout": "shop", "name": "등대 마을 상점", "at": "s_lighthouse", "dx": 19.9, "dz": -16.7, "rot": -0.87}, {"id": "tavern_forest", "kind": "tavern", "layout": "tavern", "name": "숲머리 술집", "at": "s_forest", "dx": -21.7, "dz": 3.8, "rot": 1.74}, {"id": "shop_gull", "kind": "shop", "layout": "shop", "name": "갈매기 포구 상점", "at": "s_gull", "dx": 21.9, "dz": -26, "rot": -0.7}, {"id": "tavern_port", "kind": "tavern", "layout": "tavern", "name": "갈대 나루 술집", "at": "s_port", "dx": 24.2, "dz": -14, "rot": -1.05}, {"id": "tavern_valley", "kind": "tavern", "layout": "tavern", "name": "느티골 술집", "at": "s_valley", "dx": 17.7, "dz": -3.1, "rot": -1.4}, {"id": "shop_valley", "kind": "shop", "layout": "shop", "name": "느티골 상점", "at": "s_valley", "dx": -3.5, "dz": -19.7, "rot": 0.18}, {"id": "tavern_willow", "kind": "tavern", "layout": "tavern", "name": "버들 여울 술집", "at": "s_willow", "dx": 27.7, "dz": -16, "rot": -1.05}, {"id": "shop_willow", "kind": "shop", "layout": "shop", "name": "버들 여울 상점", "at": "s_willow", "dx": -5.9, "dz": -33.5, "rot": 0.17}, {"id": "tavern_ash", "kind": "tavern", "layout": "tavern", "name": "잿고개 술집", "at": "s_ash", "dx": 11, "dz": 19.1, "rot": -2.62}, {"id": "shop_ash", "kind": "shop", "layout": "shop", "name": "잿고개 상점", "at": "s_ash", "dx": -24, "dz": 0, "rot": 1.57}, {"id": "shop_kiln", "kind": "shop", "layout": "shop", "name": "숯가마 마을 상점", "at": "s_kiln", "dx": 27.6, "dz": -23.1, "rot": -0.87}, {"id": "tavern_gate", "kind": "tavern", "layout": "tavern", "name": "심장 문 야영지 술집", "at": "s_gate", "dx": 22, "dz": 0, "rot": -1.57}, {"id": "shop_gate", "kind": "shop", "layout": "shop", "name": "심장 문 야영지 상점", "at": "s_gate", "dx": 23, "dz": -19.3, "rot": -0.87}, {"id": "tavern_moon", "kind": "tavern", "layout": "tavern", "name": "달무리 포구 술집", "at": "s_moon", "dx": -19.7, "dz": 3.5, "rot": 1.75}, {"id": "shop_moon", "kind": "shop", "layout": "shop", "name": "달무리 포구 상점", "at": "s_moon", "dx": 27.7, "dz": -16, "rot": -1.05}, {"id": "tavern_salt", "kind": "tavern", "layout": "tavern", "name": "소금마을 술집", "at": "s_salt", "dx": -31.5, "dz": 5.6, "rot": 1.75}, {"id": "shop_salt", "kind": "shop", "layout": "shop", "name": "소금마을 상점", "at": "s_salt", "dx": -29.4, "dz": -17, "rot": 1.05}]''')

H = load('housing.json')
inn = H['interiors']['inn']
inn['counter'] = {'x': -2.6, 'z': 0.3}
inn['keeper'] = {'x': -2.6, 'z': -1.95}
for k, c, kp in (('tavern', {'x': -0.4, 'z': -1.0}, {'x': -0.4, 'z': -2.95}), ('shop', {'x': -0.2, 'z': -0.8}, {'x': -0.2, 'z': -2.6})):
    d = json.loads(json.dumps(inn)); d['counter'] = c; d['keeper'] = kp
    H['interiors'][k] = d
H['tavern'] = {'fee': 12, 'minutes': 20, 'value': 0.06}
H['shop'] = {'stock': [
    {'item': 'food_berry', 'price': 14}, {'item': 'food_soup', 'price': 30}, {'item': 'food_meat', 'price': 28},
    {'item': 'food_jerky', 'price': 44}, {'item': 'food_tea', 'price': 48}]}
keep = [b for b in H['buildings'] if b['kind'] == 'inn']
H['buildings'] = keep + PUBS
save('housing.json', H, indent=2)

NAMES = {
 'inn': ['달래', '보리', '고은', '마당쇠', '순이', '한결', '솔잎댁', '두레', '풍년', '나리', '바닷댁'],
 'tavern': ['덕배', '탁주댁', '구수', '막걸리 영감', '술샘', '오동', '누룽지', '주모 연', '대폿집 만', '두견', '자근'],
 'shop': ['방물 영감', '장돌', '잡화댁', '값쇠', '보따리', '말골', '꾸러미', '푼돈', '저울댁', '덤쇠', '에누리'],
}
TITLE = {'inn': '여관 주인', 'tavern': '술집 주인', 'shop': '잡화 상인'}
CHAT = {
 'inn': [['먼 길 오셨소. 방은 위층에 있으니 편히 쉬었다 가시게.', '안개 낀 밤엔 따뜻한 이불이 제일이지.', '하룻밤 은화 마흔이오. 값은 한 번 치르면 아침까지 든든하다오.'],
         ['어서 오시오. 아궁이는 밤새 꺼뜨리지 않는다오.', '쉬어야 칼도 곡괭이도 잘 든다우.', '다친 데가 있으면 이불 속에서 푹 쉬시구려.']],
 'tavern': [['한잔 걸치고 가시오. 오늘 들은 소문이 몇 있지.', '숲 쪽 길은 해 지면 늑대가 돈다더군.', '빈 잔은 못 본 척 못 하오. 한 잔만 더 하시구려.'],
            ['소문은 술이 돌아야 나오는 법이지.', '일이 풀리지 않으면 술이 아니라 사람을 찾으시오.', '여기선 누구나 이웃이오. 앉으시구려.']],
 'shop': [['필요한 건 다 있소. 없는 건 며칠 기다리면 들어오지.', '길 떠나기 전엔 든든한 먹거리가 먼저요.', '깎아 달라는 말은 안 받겠소. 값은 정직하게 매겼으니.'],
          ['이 섬에선 뭐든 들고 다니는 게 장땡이지.', '국이든 육포든, 배가 차야 손이 놀지.', '내일은 내일 장사하는 거고, 오늘은 오늘 사시오.']],
}
LTHR = ['#5a3a22', '#4a3a28', '#6a4a2a', '#52402c']
LINEN = ['#6a6a5a', '#5a6a3a', '#7a6a4a', '#5a5a6a']
ROBE = ['#6a4a3a', '#3e5a4a', '#5a4a6a', '#7a5a2e']
SCARF = ['#8a3a2a', '#3e6a8a', '#8a6a2a', '#3e7a5a']
N = load('npcs.json')
N = [n for n in N if not n.get('keeps')]
idx = {'inn': 0, 'tavern': 0, 'shop': 0}
seed = 300
for b in H['buildings']:
    k = b['kind']; i = idx[k]; idx[k] += 1
    d = H['interiors'][b['layout']]['keeper']
    c, s = math.cos(b['rot']), math.sin(b['rot'])
    dx = round(b['dx'] + d['x'] * c + d['z'] * s, 2)
    dz = round(b['dz'] - d['x'] * s + d['z'] * c, 2)
    seed += 3
    N.append({'id': 'keeper_' + b['id'], 'name': NAMES[k][i % len(NAMES[k])], 'title': TITLE[k], 'at': b['at'],
              'dx': dx, 'dz': dz, 'yaw': round(b['rot'], 2), 'keeps': b['id'],
              'look': {'body': 'f' if (i + (k == 'tavern')) % 2 == 0 else 'm', 'seed': seed, 'chest': 'robe',
                       'tint': {'robe': ROBE[(i + len(k)) % 4], 'sash': '#d8d0b8', 'shirt': '#e6e0d2', 'trousers': '#34343c', 'scarf': SCARF[(i + 2) % 4]}},
              'chat': CHAT[k][i % 2]})
save('npcs.json', N, indent=1)

p = os.path.join(D, 'config.json'); cf = json.load(open(p)); cf['dataVersion'] = max(cf.get('dataVersion', 0), 61)
json.dump(cf, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')
print('buildings', len(H['buildings']), 'npcs', len(N), 'dataVersion', cf['dataVersion'])
