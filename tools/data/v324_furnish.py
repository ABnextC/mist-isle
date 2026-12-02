# v3.24 가구 모양 자리: 가구 물건마다 furnish {model, slot}을 붙인다(화면이 집 안에 놓을 때 읽는다). 다시 돌려도 같음.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
MAP = {
  'crate_wood': ('crate', 'floor'), 'furn_stool': ('stool', 'floor'), 'furn_table': ('table', 'floor'), 'furn_bed': ('bed', 'floor'),
  'furn_lamp': ('lamp', 'floor'), 'furn_rug': ('rug', 'floor'), 'furn_shelf': ('shelf', 'wall'), 'furn_stone_lamp': ('lamp', 'floor'),
  'furn_hearth': ('brazier', 'floor'), 'furn_hearthstone': ('stone', 'floor'), 'furn_screen': ('screen', 'floor'), 'furn_scroll': ('scroll', 'wall'),
  'furn_plant': ('plant', 'floor'), 'furn_bookcase': ('shelf', 'wall'), 'furn_chime': ('chime', 'wall'), 'furn_bearskin': ('rug', 'floor'),
  'furn_armorstand': ('stand', 'floor'), 'furn_tank': ('tank', 'floor'), 'furn_rug_thick': ('rug', 'floor'), 'furn_table_pine': ('table', 'floor'),
  'furn_chest_ironwood': ('chest', 'floor'),
}
p = os.path.join(D, 'items.json')
items = json.load(open(p))
n = 0
for it in items:
    if it.get('stage') != 'furniture':
        continue
    if it['id'] in MAP:
        m, s = MAP[it['id']]
    elif it.get('trophy'):
        m, s = 'trophy', 'wall'  # 박제·걸이: 벽에 건다
    elif it['id'].startswith('keep_'):
        m, s = 'keepsake', 'floor'  # 기념 소품: 받침 위 작은 물건
    else:
        m, s = 'crate', 'floor'
    it['furnish'] = {'model': m, 'slot': s}
    n += 1
json.dump(items, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')
print('furnish', n)
