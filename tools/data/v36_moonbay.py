# v3.6 달무리 만: 불규칙한 해안선을 가진 새 지역. 다시 돌려도 같은 결과(이미 있으면 건너뜀).
import copy, json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')


def load(n):
    return json.load(open(os.path.join(D, n + '.json')))


def save(n, v):
    p = os.path.join(D, n + '.json')
    json.dump(v, open(p, 'w'), ensure_ascii=False, indent=2)
    open(p, 'a').write('\n')


def K(kind, dx, dz, r=0, rot=0):
    return {'kind': kind, 'dx': dx, 'dz': dz, 'r': r, 'rot': rot}


# ── 지역 ──
R = load('regions')
if not any(r['id'] == 'moon_bay' for r in R):
    ember = next(r for r in R if r['id'] == 'ember_ridge')
    R.append({
        'id': 'moon_bay', 'name': '달무리 만', 'island': '안개섬 본섬', 'tier': 5,
        'bounds': [4000, 0, 4460, 460], 'spawn': [4230, 3],
        'terrain': {'shore': 26, 'shoreWobble': 10, 'seaFloor': -9, 'beach': 1.4, 'inland': 9, 'hills': 9, 'ridge': 0,
                    'townHeight': 2, 'wadeDepth': -1.1, 'edge': 6,
                    'shape': {'cx': 4230, 'cz': 240, 'rx': 175, 'rz': 172, 'p': 2.2, 'wob': 0.34, 'scale': 62, 'seed': 7}},
        'settlements': [
            {'id': 's_moon', 'name': '달무리 포구', 'x': 4230, 'z': 110, 'radius': 17, 'flat': 'local', 'pop': 9, 'cap': 14,
             'stations': [{'type': 'storage', 'dx': -1, 'dz': -8, 'rot': 0}, {'type': 'kitchen', 'dx': 8, 'dz': -5, 'rot': -2.4},
                          {'type': 'loom', 'dx': -9, 'dz': 3, 'rot': 1.5}, {'type': 'forge', 'dx': 9, 'dz': 7, 'rot': -2.2}],
             'structures': [K('board', 3, -3, 0.5), K('campfire', 0, 2, 0.7), K('house', -13, -8, 3.2, 0.8), K('house', 12, -10, 3.2, -0.6),
                            K('cabin', 0, 14, 2.6, 3.14), K('tent', 14, 10, 1.9, -2), K('crates', -12, 11, 0.8, 0.3),
                            K('waystone', 3.1, 7.4, 0.7, 0) | {'way': 'w_moon'}]},
            {'id': 's_salt', 'name': '소금마을', 'x': 4150, 'z': 232, 'radius': 15, 'flat': 'local', 'pop': 7, 'cap': 11,
             'stations': [{'type': 'storage', 'dx': -1, 'dz': -8, 'rot': 0}, {'type': 'kitchen', 'dx': 7, 'dz': -5, 'rot': -2.4},
                          {'type': 'smelter', 'dx': -9, 'dz': 2, 'rot': 1.5}],
             'structures': [K('board', 3, -3, 0.5), K('campfire', 0, 2, 0.7), K('cabin', -12, -9, 2.6, 0.8), K('cabin', 0, 13, 2.6, 3.14),
                            K('tent', 13, -9, 1.9, -0.8), K('crates', 12, 11, 0.8, 0.2),
                            K('waystone', 3.1, 7.4, 0.7, 0) | {'way': 'w_salt'}]},
        ],
        'decor': [],
        'places': ['달무리 여울', '소금 갯벌', '조개 모래톱', '젖은 바위', '밀물 길', '썰물 길', '흰 갈매기 터', '이끼 낀 방파제',
                   '달빛 언덕', '돌고래 바위', '긴 모래톱', '바람 든 절벽'],
        'propDist': {'mean': 55, 'sd': 15, 'luckyChance': 0.06, 'luckyBonus': [20, 35], 'common': [32, 42]},
        'veins': [
            {'node': 'node_driftwood', 'common': 16, 'cluster': [4, 10], 'start': 25, 'rotating': 0},
            {'node': 'node_stone', 'common': 18, 'cluster': [4, 10], 'start': 30, 'rotating': 0},
            {'node': 'node_reed', 'common': 12, 'cluster': [5, 10], 'start': 35, 'rotating': 1, 'nodes': [8, 12], 'radius': [20, 35], 'life': [5, 9]},
            {'node': 'node_berry', 'common': 10, 'cluster': [4, 9], 'start': 40, 'rotating': 1, 'nodes': [6, 10], 'radius': [15, 30], 'life': [5, 9]},
            {'node': 'node_salt', 'common': 12, 'cluster': [4, 8], 'rotating': 1, 'nodes': [6, 10], 'radius': [15, 30], 'life': [5, 9]},
            {'node': 'node_pearl', 'common': 8, 'cluster': [3, 6], 'rotating': 0},
            {'node': 'node_fish_glow', 'common': 8, 'cluster': [3, 6], 'rotating': 0},
            {'node': 'node_moonherb', 'common': 8, 'cluster': [3, 6], 'rotating': 0},
        ],
        'zones': [
            {'id': 'moonlit', 'name': '달무리 고원', 'tier': 5, 'z0': 300, 'fade': 22, 'icon': '🌙', 'paint': [0.5, 0.56, 0.66, 0.6], 'bare': 0.35,
             'trees': 0.25, 'fog': 1.25, 'enter': '달무리가 낮에도 걸려 있다. 조수에 밀려온 것들이 고원을 떠돈다'},
        ],
        'sites': [
            {'id': 'moon_dock', 'name': '달무리 뱃머리', 'beach': [4230, 0.8], 'r': 5,
             'structures': [{'kind': 'ship_white', 'dx': 0, 'dz': -7.5, 'r': 3.4, 'rot': 1.5}],
             'objects': [{'id': 'o_ship_heart2', 'kind': 'door', 'dx': 0, 'dz': -2.2, 'rot': 0, 'name': '심장 만 가는 배',
                          'verb': '배 타기', 'cross': 'mist_heart', 'ferry': 'c7_bay'}]},
            {'id': 'tide_cairn', 'name': '밀물 돌무지', 'x': 4310, 'z': 180, 'r': 12, 'flat': 'local',
             'members': [{'type': 'tide_crab', 'dx': 0, 'dz': -5, 'yaw': 3.1}, {'type': 'tide_crab', 'dx': -8, 'dz': 3, 'yaw': 2.4},
                         {'type': 'tide_crab', 'dx': 8, 'dz': 4, 'yaw': 3.9}]},
            {'id': 'salt_pan', 'name': '소금 가마터', 'x': 4120, 'z': 330, 'r': 11, 'flat': 'local'},
            {'id': 'moon_stones', 'name': '달무리 선돌', 'x': 4260, 'z': 392, 'r': 14, 'flat': 'local',
             'members': [{'type': 'moon_stag', 'dx': 0, 'dz': -5, 'yaw': 3.1}, {'type': 'moon_wraith', 'dx': -9, 'dz': -8, 'yaw': 2.6},
                         {'type': 'moon_wraith', 'dx': 9, 'dz': -8, 'yaw': 3.6}],
             'objects': [{'id': 'o_moon_lamp', 'kind': 'brazier', 'dx': 0, 'dz': -1.5, 'rot': 0, 'name': '달무리 등잔', 'verb': '불씨 올리기'}]},
        ],
    })
    # 마지막 뱃머리: 심장 만에서 달무리 만으로
    heart = next(r for r in R if r['id'] == 'mist_heart')
    dock = next(s for s in heart['sites'] if s['id'] == 'heart_dock')
    dock.setdefault('objects', []).append({'id': 'o_ship_moon', 'kind': 'door', 'dx': 4, 'dz': -2.2, 'rot': 0, 'name': '달무리 만 가는 배',
                                           'verb': '배 타기', 'cross': 'moon_bay', 'ferry': 'c7_bay'})
    save('regions', R)

# ── 열매: 소금·진주 ──
N = load('nodes')
if not any(x['id'] == 'node_salt' for x in N):
    cu = copy.deepcopy(next(x for x in N if x['id'] == 'node_copper'))
    cu.update({'id': 'node_salt', 'name': '소금 결정 더미', 'label': '소금', 'level': 24, 'tier': 3, 'item': 'salt_crystal', 'xp': 34,
               'respawnSec': 540, 'byproducts': [{'item': 'gem_rough', 'chance': 0.04}], 'habitat': [3, 40]})
    N.append(cu)
    gl = copy.deepcopy(next(x for x in N if x['id'] == 'node_fish_glow'))
    gl.update({'id': 'node_pearl', 'name': '진주조개 밭', 'label': '진주조개', 'level': 30, 'tier': 3, 'item': 'pearl_raw', 'xp': 42,
               'respawnSec': 600, 'byproducts': [{'item': 'gem_rough', 'chance': 0.05}],
               'habitat': [-0.7, -0.18]})  # 끝에서 0.05 안쪽: 자리를 소수 첫째 자리로 맞출 때 밖으로 밀리지 않게
    N.append(gl)
    save('nodes', N)

I = load('items')
if not any(x['id'] == 'salt_crystal' for x in I):
    I.append({'id': 'salt_crystal', 'name': '소금 결정', 'family': 'metal', 'stage': 'raw', 'tier': 3, 'value': 34, 'icon': '🧂', 'note': '달무리 만 소금마을 갯벌에서 난다'})
    I.append({'id': 'pearl_raw', 'name': '달무리 진주', 'stage': 'misc', 'tier': 3, 'value': 90, 'icon': '🦪', 'note': '진주조개 밭에서 건진다'})
    save('items', I)

# ── 짐승 ──
C = load('creatures')
ids = {x['id'] for x in C}
if 'tide_crab' not in ids:
    def clone(src, new, **kw):
        o = copy.deepcopy(next(x for x in C if x['id'] == src))
        o.update(kw)
        o['id'] = new
        o['regions'] = kw.get('regions', {})
        C.append(o)
        return o
    clone('storm_wolf', 'tide_wolf', name='조수 늑대', model='mist_wolf', level=43, hp=330, dmg=29, regions={'moon_bay': {'groups': 4, 'zone': 'moonlit', 'zband': [305, 440], 'habitat': [2, 60]}})
    clone('storm_wraith', 'moon_wraith', name='달무리 망령', level=44, hp=285, dmg=30, regions={'moon_bay': {'groups': 3, 'zone': 'moonlit', 'zband': [310, 440], 'habitat': [2, 60]}})
    cr = clone('ash_wolf', 'tide_crab', name='조수 집게', icon='🦀', model='crab', level=42, hp=285, dmg=28, regions={'moon_bay': {'groups': 4, 'zone': None, 'habitat': [1.5, 24]}})
    clone('storm_wolf', 'moon_stag', name='달무리 사슴', icon='🦌', model='deer', level=45, hp=390, dmg=31, regions={})
    qn = clone('ex_keeper', 'ex_tide_queen', name='밀물의 여왕', icon='🌊', model='yeogang_wraith', level=50, hp=3600, regions={})
    qn['phases'] = [{'at': 0.6, 'summon': {'moon_wraith': 2}, 'haste': 1.1, 'note': '밀물의 여왕이(가) 조수에 홀린 무리를 부른다.'},
                    {'at': 0.3, 'haste': 1.25, 'note': '밀물의 여왕의 눈빛이 짙어진다.'}]
    for x in C:
        if x['id'] in ('moon_stag',):
            x['regions'] = {}
    save('creatures', C)

# ── 원정 ──
E = load('expeditions')
if not any(x['id'] == 'ex_moon' for x in E['list']):
    E['list'].append({'id': 'ex_moon', 'name': '달무리 선돌 아래', 'icon': '🌙', 'site': 'moon_stones', 'requires': 'c7_stones', 'level': 50, 'minutes': 14,
                      'desc': '밀물이 들면 선돌 밑에서 물이 올라온다. 조수에 홀린 것들과 밀물의 여왕이 그곳을 지킨다.',
                      'waves': [{'tide_crab': 3}, {'tide_wolf': 2, 'moon_wraith': 2}, {'tide_wolf': 3, 'moon_wraith': 2}],
                      'boss': 'ex_tide_queen',
                      'reward': {'silver': [460, 600], 'xp': 6200, 'items': [{'item': 'shard_mist', 'qty': [5, 7]}, {'item': 'gem_rough', 'qty': [3, 4]}, {'item': 'pearl_raw', 'qty': [2, 3]}],
                                 'blueprints': ['bp_sword_mist', 'bp_spear_mist'], 'named': []}})
    save('expeditions', E)

# ── 나루터 표지 ──
T = load('travel')
have = {w['id'] for w in T['waystones']}
for w in [{'id': 'w_moon', 'name': '달무리 포구', 'region': 'moon_bay', 'at': 's_moon'}, {'id': 'w_salt', 'name': '소금마을', 'region': 'moon_bay', 'at': 's_salt'}]:
    if w['id'] not in have:
        T['waystones'].append(w)
save('travel', T)

# ── 이야기 ──
Q = load('quests')
if not any(c['id'] == 'ch7' for c in Q['chapters']):
    Q['chapters'].append({'id': 'ch7', 'name': '7장 · 달무리 만', 'island': '안개섬 본섬',
                          'quests': ['c7_bay', 'c7_land', 'c7_salt', 'c7_tide', 'c7_stones'],
                          'after': '맺음 — 달무리 만의 밀물은 가라앉았다. 새 땅이 열렸으니 남은 건 개척뿐이다.'})
    ch6 = next(c for c in Q['chapters'] if c['id'] == 'ch6')
    ch6['after'] = '7장 「달무리 만」으로 이어진다. 안개가 걷힌 수평선 너머에서 둥근 달무리 같은 빛이 떠오른다. 영지전은 다음에 열린다.'
    cov = next(x for x in Q['quests'] if x['id'] == 'c6_covenant')
    cov['next'] = 'c7_bay'

    def talk(npc, text, say, reply='알겠습니다'):
        return {'type': 'talk', 'npc': npc, 'text': text, 'say': say, 'reply': reply}

    Q['quests'] += [
        {'id': 'c7_bay', 'chapter': 'ch7', 'kind': 'main', 'name': '달무리 만 가는 배', 'summary': '안개가 걷히자 심장 만 너머로 새 뱃길이 보인다.',
         'intro': ['(안개가 걷힌 수평선 위로 둥근 달무리 같은 빛이 떠 있다.)'],
         'steps': [talk('@leader', '내 세력 지도자와 이야기하기', ['안개 너머에 만이 하나 더 보인다. 달무리 만이라더군.', '심장 만 뱃머리에 배를 대 뒀다. 가서 살펴봐라.'], '다녀오겠습니다'),
                   {'type': 'go', 'site': 'moon_dock', 'text': '배를 타고 달무리 뱃머리에 내리기'}],
         'reward': {'silver': 700, 'items': [{'item': 'gem_rough', 'qty': 2}]}, 'next': 'c7_land', 'level': 40},
        {'id': 'c7_land', 'chapter': 'ch7', 'kind': 'main', 'name': '둥근 섬의 포구', 'summary': '달무리 포구의 포구지기를 만난다.',
         'steps': [talk('maru', '포구지기 마루 찾아가기', ['배 소리가 났더니 정말 사람이군요.', '여긴 밀물이 하루에 두 번 선돌까지 올라와요. 소금마을 새리가 일손을 구하고 있어요.'], '들러 볼게요')],
         'reward': {'silver': 500}, 'next': 'c7_salt', 'level': 40},
        {'id': 'c7_salt', 'chapter': 'ch7', 'kind': 'main', 'name': '소금 가마의 일손', 'summary': '소금마을에 소금 결정을 모아다 준다.',
         'steps': [{'type': 'have', 'need': {'salt_crystal': 6}, 'text': '갯벌에서 소금 결정 6개 모으기', 'goal': {'node': ['node_salt'], 'nodeFor': ['salt_crystal']}},
                   talk('saeri', '소금마을 새리에게 건네기', ['이 정도면 이번 달 가마는 돌겠어요.', '고마워요. 조개 밭에서 진주도 건지던데, 밀물이 들기 전에 서두르세요.'], '그럴게요')],
         'reward': {'silver': 640, 'items': [{'item': 'shard_mist', 'qty': 1}]}, 'next': 'c7_tide', 'level': 41},
        {'id': 'c7_tide', 'chapter': 'ch7', 'kind': 'main', 'name': '밀물의 집게', 'summary': '조수에 홀린 집게들이 밀물 돌무지에 몰려든다.',
         'steps': [{'type': 'kill', 'mobs': ['tide_crab'], 'count': 12, 'text': '조수 집게 12마리 물리치기'},
                   talk('maru', '마루에게 알리기', ['돌무지가 조용해졌군요.', '이제 선돌까지 길이 열렸어요. 달무리 선돌 밑을 살펴봐 주세요.'], '다녀오겠습니다')],
         'reward': {'silver': 720}, 'next': 'c7_stones', 'level': 42},
        {'id': 'c7_stones', 'chapter': 'ch7', 'kind': 'main', 'name': '달무리 선돌', 'summary': '선돌 위 등잔에 불씨를 올린다. 그 밑으로 원정이 열린다.',
         'steps': [{'type': 'defend', 'site': 'moon_stones', 'text': '달무리 선돌에서 밀려드는 조수 무리 막기',
                    'waves': [{'tide_wolf': 2}, {'tide_wolf': 1, 'moon_wraith': 1}, {'moon_wraith': 2, 'tide_crab': 1}]},
                   {'type': 'use', 'objs': ['o_moon_lamp'], 'count': 1, 'text': '달무리 선돌의 등잔에 불씨 올리기'},
                   talk('maru', '마루에게 돌아가 알리기', ['불빛이 만 전체에 비쳤어요.', '선돌 밑 깊은 곳이 열렸을 거예요. 단단히 채비하고 가세요.'], '알겠습니다')],
         'reward': {'silver': 900, 'items': [{'item': 'pearl_raw', 'qty': 2}]}, 'next': None, 'level': 44},
        {'id': 'sq_moon_pearl', 'kind': 'side', 'giver': 'saeri', 'requires': ['c7_land'], 'name': '진주조개 밭', 'summary': '새리가 소금 가마 장식으로 쓸 진주를 부탁한다.',
         'steps': [{'type': 'have', 'need': {'pearl_raw': 2}, 'text': '얕은 물에서 달무리 진주 2개 건지기', 'goal': {'node': ['node_pearl'], 'nodeFor': ['pearl_raw']}},
                   talk('saeri', '새리에게 건네기', ['진주 빛이 곱네요. 가마 문에 달아 둘게요.'], '잘 쓰세요')],
         'reward': {'silver': 520}, 'level': 41},
        {'id': 'sq_moon_wolf', 'kind': 'side', 'giver': 'maru', 'requires': ['c7_land'], 'name': '조수 늑대 쫓기', 'summary': '마루가 포구 어귀를 어슬렁대는 조수 늑대가 걱정이다.',
         'steps': [{'type': 'kill', 'mobs': ['tide_wolf'], 'count': 5, 'text': '조수 늑대 5마리 쫓아내기'},
                   talk('maru', '마루에게 알리기', ['덕분에 그물을 다시 널 수 있겠어요.'], '다행이네요')],
         'reward': {'silver': 560, 'items': [{'item': 'shard_mist', 'qty': 1}]}, 'level': 43},
    ]
    save('quests', Q)

# ── 사람 ──
P = load('npcs')
have = {n['id'] for n in P}
def look(body, seed, chest, legs, **tint):
    return {'body': body, 'seed': seed, 'chest': chest, 'legs': legs, 'tint': tint}
for n in [
    {'id': 'maru', 'name': '마루', 'title': '포구지기', 'at': 's_moon', 'dx': 5, 'dz': -6, 'yaw': 0.4,
     'look': look('m', 361, 'light', 'light', shirt='#d8d0b8', vest='#3e6a8a', trousers='#2e3238'),
     'chat': ['밀물 때는 돌무지 길이 잠겨요. 서두르지 마세요.', '이 만은 달이 뜨면 제일 예뻐요.']},
    {'id': 'saeri', 'name': '새리', 'title': '소금 가마 주인', 'at': 's_salt', 'dx': -5, 'dz': -3, 'yaw': 1.0,
     'look': look('f', 362, 'light', 'light', shirt='#e6e0d2', vest='#7a6a4a', trousers='#3a3632'),
     'chat': ['소금은 마르는 동안이 제일 길어요.', '진주는 덤이에요. 소금이 본업이고요.']},
    {'id': 'dolbe', 'name': '돌베', 'title': '뱃사공', 'site': 'moon_dock', 'dx': 3.5, 'dz': 2, 'yaw': 3.0,
     'look': look('m', 363, 'heavy', 'heavy', shirt='#c8c0a8', trousers='#3a3632', sash='#c8a050'),
     'chat': ['심장 만까지는 한나절이면 돼요. 안개가 걷힌 뒤론 편하죠.']},
    {'id': 'haon', 'name': '하온', 'title': '달맞이 순례자', 'site': 'salt_pan', 'dx': 2, 'dz': 2, 'yaw': -1.2,
     'look': look('f', 364, 'robe', 'light', robe='#2e4a6e', sash='#d8d0b8', trousers='#2a2e38'),
     'chat': ['밤마다 선돌 그림자가 길어져요. 그걸 재는 중이에요.']},
]:
    if n['id'] not in have:
        P.append(n)
save('npcs', P)

# ── 판 번호 ──
c = load('config')
c['dataVersion'] = max(c.get('dataVersion', 0), 41)
save('config', c)
print('dataVersion', c['dataVersion'])
