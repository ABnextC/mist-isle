# v3.9 콘텐츠 깊이: 재료 사다리(소나무·무쇠목·아마·안개 명주풀·서리꽃·두꺼운 가죽), 레시피, Lv40대 짐승. 다시 돌려도 같음.
import copy, json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
def load(n): return json.load(open(os.path.join(D, n + '.json')))
def save(n, v):
    p = os.path.join(D, n + '.json'); json.dump(v, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')

# ── 물건 ──
I = load('items')
have = {x['id'] for x in I}
def item(**o):
    if o['id'] not in have:
        I.append(o); have.add(o['id'])
item(id='log_pine', name='소나무 원목', family='wood', stage='raw', tier=2, value=12, icon='🪵', note='능선 아래 소나무 숲에서 난다')
item(id='lumber_pine', name='소나무 목재', family='wood', stage='refined', tier=2, value=44, icon='🪵')
item(id='log_ironwood', name='무쇠목 원목', family='wood', stage='raw', tier=3, value=40, icon='🪵', note='쇠처럼 단단한 나무. 안개가 짙은 곳에서 큰다')
item(id='lumber_ironwood', name='무쇠목 목재', family='wood', stage='refined', tier=3, value=150, icon='🪵')
item(id='fiber_flax', name='아마 섬유', family='fiber', stage='raw', tier=1, value=7, icon='🌾')
item(id='cloth_flax', name='아마 천', family='fiber', stage='refined', tier=1, value=34, icon='🧶')
item(id='fiber_mist', name='안개 명주풀 섬유', family='fiber', stage='raw', tier=3, value=30, icon='🌾', note='안개를 머금어 가늘고 질기다')
item(id='cloth_mist', name='안개 명주', family='fiber', stage='refined', tier=3, value=140, icon='🧶')
item(id='herb_frost', name='서리꽃', family='herb', stage='raw', tier=3, value=36, icon='❄️', note='찬 바람이 이는 곳에서 핀다')
item(id='hide_thick', name='두꺼운 생가죽', family='leather', stage='raw', tier=2, value=24, icon='🟫', note='큰 짐승에서만 얻는다')
item(id='leather_thick', name='두꺼운 가죽', family='leather', stage='refined', tier=2, value=70, icon='🟤')
byid = {x['id']: x for x in I}
def derived(src, new, name, scale, **kw):
    if new in have: return
    o = copy.deepcopy(byid[src]); o['id'] = new; o['name'] = name
    for k, v in o.get('statConvert', {}).items():
        v['base'] = round(v['base'] * scale, 4); v['per'] = round(v['per'] * scale, 5)
    o.update(kw); I.append(o); have.add(new); byid[new] = o
derived('potion_heal', 'potion_heal_hi', '진한 회복 물약', 1.7, tier=3, value=120)
derived('potion_mana', 'potion_mana_hi', '진한 마나 물약', 1.7, tier=3, value=120)
derived('potion_guard', 'potion_guard_hi', '진한 강건 물약', 1.5, tier=4, value=190)
derived('arm_leather_vest', 'arm_thick_vest', '두꺼운 가죽 조끼', 1.55, tier=2, value=420)
derived('arm_leather_pants', 'arm_thick_pants', '두꺼운 가죽 바지', 1.55, tier=2, value=320)
derived('arm_robe', 'arm_mist_robe', '안개 명주 로브', 2.6, tier=3, value=1400)
derived('furn_bearskin', 'furn_rug_thick', '두꺼운 가죽 깔개', 1.3, tier=3, value=760)
derived('furn_bookcase', 'furn_table_pine', '소나무 식탁', 0.8, tier=2, value=220, icon='🪑')
derived('furn_bookcase', 'furn_chest_ironwood', '무쇠목 장롱', 1.9, tier=3, value=900, icon='🗄️')
save('items', I)

# ── 노드 ──
N = load('nodes')
nid = {n['id'] for n in N}
oak = next(n for n in N if n['id'] == 'node_oak'); reed = next(n for n in N if n['id'] == 'node_reed'); herb = next(n for n in N if n['id'] == 'node_moonherb')
def node(base, **o):
    if o['id'] in nid: return
    n = copy.deepcopy(base); n.pop('zone', None); n.pop('night', None); n.update(o); N.append(n); nid.add(o['id'])
node(oak, id='node_pine', name='소나무', label='소나무', level=12, tier=2, item='log_pine', xp=18, respawnSec=480, habitat=[2.5, 45], byproducts=[{'item': 'sap_birch', 'chance': 0.06}])
node(oak, id='node_ironwood', name='무쇠목', label='무쇠목', level=30, tier=3, item='log_ironwood', xp=40, respawnSec=720, habitat=[2.5, 45], seconds=7, work=1.6, byproducts=[])
node(reed, id='node_flax', name='아마밭', label='아마', level=8, tier=1, item='fiber_flax', xp=12, respawnSec=300, habitat=[1.5, 14], seconds=3)
node(reed, id='node_mistsilk', name='안개 명주풀', label='명주풀', level=26, tier=3, item='fiber_mist', xp=34, respawnSec=540, habitat=[1.2, 24], seconds=4)
node(herb, id='node_frostflower', name='서리꽃 무리', label='서리꽃', level=28, tier=3, item='herb_frost', xp=36, respawnSec=600, habitat=[2, 40])
save('nodes', N)

# ── 지역 산지 ──
R = load('regions')
def vein(node, common=None, rot=1):
    v = {'node': node, 'cluster': [4, 9], 'rotating': rot, 'nodes': [6, 10], 'radius': [15, 30], 'life': [5, 9]}
    if common: v['common'] = common
    else: v['common'] = 0
    return v
ADD = {
    'swamp_shore': [vein('node_pine', 10, 1), vein('node_flax', 10, 1)],
    'ember_ridge': [vein('node_pine', 8, 1), vein('node_ironwood', 0, 2), vein('node_flax', 8, 1), vein('node_frostflower', 0, 2)],
    'mist_heart': [vein('node_ironwood', 0, 2), vein('node_mistsilk', 8, 1), vein('node_frostflower', 0, 2)],
    'moon_bay': [vein('node_mistsilk', 8, 1), vein('node_frostflower', 0, 1)],
}
for r in R:
    for v in ADD.get(r['id'], []):
        if not any(x['node'] == v['node'] for x in r['veins']):
            if not v['common']: v.pop('common')
            r['veins'].append(v)
save('regions', R)

# ── 레시피 ──
RC = load('recipes')
rid = {r['id'] for r in RC}
def S(key, item, qty): return {'key': key, 'item': item, 'qty': qty}
def rc(**o):
    if o['id'] not in rid: RC.append(o); rid.add(o['id'])
rc(id='rc_lumber_pine', type='refine', name='소나무 켜기', skill='sawing', level=10, station='sawbench', slots=[S('main', 'log_pine', 3)], output={'item': 'lumber_pine', 'qty': 1}, seconds=5, xp=20)
rc(id='rc_lumber_ironwood', type='refine', name='무쇠목 켜기', skill='sawing', level=30, station='sawbench', stationTier=2, slots=[S('main', 'log_ironwood', 3)], output={'item': 'lumber_ironwood', 'qty': 1}, seconds=8, xp=48)
rc(id='rc_leather_thick', type='refine', name='두꺼운 가죽 무두질', skill='tanning', level=14, station='tannery', slots=[S('main', 'hide_thick', 2)], catalyst='sap_birch', output={'item': 'leather_thick', 'qty': 1}, seconds=7, xp=30)
rc(id='rc_cloth_flax', type='refine', name='아마 천 짜기', skill='weaving', level=8, station='loom', slots=[S('main', 'fiber_flax', 4)], output={'item': 'cloth_flax', 'qty': 1}, seconds=5, xp=20)
rc(id='rc_cloth_mist', type='refine', name='안개 명주 짜기', skill='weaving', level=28, station='loom', slots=[S('main', 'fiber_mist', 4)], output={'item': 'cloth_mist', 'qty': 1}, seconds=8, xp=46)
ARM = {'armor': {'shell.thickness': 0.8, 'shell.suppleness': 0.2}, 'durability': {'shell.suppleness': 0.5, 'lining.tenacity': 0.5}}
rc(id='rc_thick_vest', type='craft', name='두꺼운 가죽 조끼', skill='armoring', level=16, station='armorbench', slots=[S('shell', 'leather_thick', 4), S('lining', 'cloth_flax', 2)], stats=ARM, output={'item': 'arm_thick_vest', 'qty': 1}, seconds=12, xp=96)
rc(id='rc_thick_pants', type='craft', name='두꺼운 가죽 바지', skill='armoring', level=15, station='armorbench', slots=[S('shell', 'leather_thick', 3), S('lining', 'cloth_flax', 1)], stats=ARM, output={'item': 'arm_thick_pants', 'qty': 1}, seconds=10, xp=80)
rc(id='rc_mist_robe', type='craft', name='안개 명주 로브', skill='weaving', level=30, station='loom', slots=[S('cloth', 'cloth_mist', 5), S('trim', 'leather_thick', 1)],
   stats={'armor': {'cloth.tenacity': 0.6, 'cloth.softness': 0.2, 'trim.thickness': 0.2}, 'durability': {'cloth.tenacity': 0.7, 'trim.suppleness': 0.3}}, output={'item': 'arm_mist_robe', 'qty': 1}, seconds=16, xp=190)
rc(id='rc_furn_rug_thick', type='craft', name='두꺼운 가죽 깔개', skill='tanning', level=26, station='tannery', stationTier=1, slots=[S('hide', 'leather_thick', 8)], stats={'comfort': {'hide.suppleness': 0.6, 'hide.thickness': 0.4}, 'durability': {'hide.suppleness': 1}}, output={'item': 'furn_rug_thick', 'qty': 1}, seconds=16, xp=170)
rc(id='rc_potion_heal_hi', type='craft', name='진한 회복 물약', skill='alchemy', level=30, station='alembic', stationTier=1, slots=[S('base', 'sap_birch', 1), S('herb', 'herb_frost', 2), S('body', 'mushroom', 2)], stats={'power': {'herb.potency': 1.0}}, output={'item': 'potion_heal_hi', 'qty': 1}, seconds=10, xp=88)
rc(id='rc_potion_mana_hi', type='craft', name='진한 마나 물약', skill='alchemy', level=34, station='alembic', stationTier=1, slots=[S('base', 'sap_birch', 1), S('herb', 'herb_frost', 2), S('dust', 'gem_rough', 1)], stats={'power': {'herb.potency': 1.0}}, output={'item': 'potion_mana_hi', 'qty': 1}, seconds=10, xp=96)
rc(id='rc_potion_guard_hi', type='craft', name='진한 강건 물약', skill='alchemy', level=38, station='alembic', stationTier=1, slots=[S('herb', 'herb_frost', 2), S('body', 'fish_glow', 1), S('grit', 'stone_cut', 1)], stats={'power': {'herb.potency': 0.5, 'body.nutrition': 0.5}, 'sec': {'herb.duration': 1.0}}, output={'item': 'potion_guard_hi', 'qty': 1}, seconds=12, xp=112)
WOODSTAT = {'comfort': {'board.strength': 0.6, 'board.flex': 0.4}, 'durability': {'board.strength': 1}}
rc(id='rc_furn_table_pine', type='craft', name='소나무 식탁', skill='carpentry', level=12, station='workbench', stationTier=1, slots=[S('board', 'lumber_pine', 5), S('nail', 'nails_copper', 6)], stats=WOODSTAT, output={'item': 'furn_table_pine', 'qty': 1}, seconds=12, xp=90)
rc(id='rc_furn_chest_ironwood', type='craft', name='무쇠목 장롱', skill='carpentry', level=32, station='workbench', stationTier=1, slots=[S('board', 'lumber_ironwood', 6), S('band', 'ingot_iron', 2)], stats=WOODSTAT, output={'item': 'furn_chest_ironwood', 'qty': 1}, seconds=18, xp=210)
save('recipes', RC)

# ── 짐승: Lv40대 둘 더, 큰 짐승은 두꺼운 생가죽 ──
C = load('creatures'); cid = {x['id'] for x in C}
def clone(src, new, **kw):
    o = copy.deepcopy(next(x for x in C if x['id'] == src)); o.update(kw); o['id'] = new; C.append(o)
if 'ash_bear' not in cid:
    clone('ash_wolf', 'ash_bear', name='잿등 곰', icon='🐻', model='ash_bear', level=40, hp=380, dmg=31, armor=16, size=[1, 2], speed=5.0,
          loot=[{'item': 'hide_thick', 'qty': 3}, {'item': 'meat_raw', 'qty': 2}], regions={'ember_ridge': {'groups': 3, 'zone': 'ash', 'zband': [150, 290], 'habitat': [2, 60]}})
    clone('storm_wolf', 'mist_boar', name='안개 멧돼지', icon='🐗', model='mist_boar', level=42, hp=360, dmg=30, armor=16, size=[2, 3], speed=5.4,
          loot=[{'item': 'hide_thick', 'qty': 3}, {'item': 'meat_raw', 'qty': 2}], regions={'mist_heart': {'groups': 3, 'zone': 'storm', 'zband': [150, 320], 'habitat': [1, 60]}})
if 'frost_bear' not in cid:
    clone('ash_wolf', 'frost_bear', name='서리 곰', icon='🐻', model='frost_bear', level=41, hp=400, dmg=32, armor=17, size=[1, 2], speed=5.0,
          loot=[{'item': 'hide_thick', 'qty': 3}, {'item': 'meat_raw', 'qty': 2}], regions={'ember_ridge': {'groups': 2, 'zone': 'snow', 'zband': [320, 440], 'habitat': [2, 60]}})
    clone('storm_wraith', 'core_wraith', name='심장부 망령', level=44, hp=300, dmg=31, regions={'mist_heart': {'groups': 3, 'zone': 'core', 'zband': [340, 440], 'habitat': [1, 60]}})
for x in C:
    if x['id'] == 'frost_bear': x['hunt'] = {'level': 38, 'xp': 64, 'seconds': 3.5}
    if x['id'] == 'core_wraith': x['hunt'] = {'level': 40, 'xp': 70, 'seconds': 3}
    if x['id'] == 'ash_bear': x['hunt'] = {'level': 36, 'xp': 60, 'seconds': 3.5}
    if x['id'] == 'mist_boar': x['hunt'] = {'level': 38, 'xp': 66, 'seconds': 3.5}
    if x['id'] in ('storm_wolf', 'tide_wolf', 'moon_stag'):
        x['loot'] = [({'item': 'hide_thick', 'qty': 2} if l['item'] == 'hide_raw' else l) for l in x['loot']]
save('creatures', C)

cf = load('config'); cf['dataVersion'] = max(cf.get('dataVersion', 0), 44); save('config', cf)
print('dataVersion', cf['dataVersion'])
