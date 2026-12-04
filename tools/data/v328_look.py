# v3.28 NPC 소품: 직업(title)에 따라 look.acc(앞치마·가방·망토)와 look.hat(두건)을 단다. 다시 돌려도 같은 결과.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
p = os.path.join(D, 'npcs.json')
raw = open(p).read()
indent = len(raw.split('\n')[1]) - len(raw.split('\n')[1].lstrip())
data = json.loads(raw)
rows = data if isinstance(data, list) else list(data.values())

APRON = {'잡화 상인', '술집 주인', '주막 주모', '생선 장수', '대장장이', '야영지 요리사', '목수', '장꾼', '물들이는 이', '양봉가', '소금 가마 주인', '숯가마 주인', '그물 짓는 이', '여관 주인'}
SATCHEL = {'본토 학자', '학회 조수', '약초꾼', '숯가마 약사', '순례자', '달맞이 순례자', '등불단 수련생', '떠돌이 악사', '사냥꾼', '늙은 사냥꾼', '낚시꾼'}
CAPE = {'경비대장', '잿빛 함대 제독', '느티골 촌장', '여울 어른', '포구지기', '숲의 은자', '선단 갑판장', '광부 우두머리'}
WRAP = {'견습 선원', '어부', '뱃사공', '물러난 뱃사람', '낚시꾼', '잿고개 광부', '나무꾼'}

n_acc = n_wrap = 0
for n in rows:
    look = n.setdefault('look', {})
    t = n.get('title')
    acc = [k for k, S in (('apron', APRON), ('satchel', SATCHEL), ('cape', CAPE)) if t in S]
    if acc and acc[0] == 'apron' and look.get('chest') == 'robe':
        acc = [] if n.get('keeps') else ['satchel']  # 긴 겉옷 위에는 앞치마를 안 단다(옷을 뚫는다)
    if acc:
        look['acc'] = acc[:1]
        n_acc += 1
    else:
        look.pop('acc', None)
    if t in WRAP and not look.get('head'):
        look['hat'] = 'wrap'
        n_wrap += 1
    else:
        look.pop('hat', None)
json.dump(data, open(p, 'w'), ensure_ascii=False, indent=indent)
open(p, 'a').write('\n')
cp = os.path.join(D, 'config.json')
cf = json.load(open(cp))
cf['dataVersion'] = max(cf.get('dataVersion', 0), 63)
json.dump(cf, open(cp, 'w'), ensure_ascii=False, indent=2); open(cp, 'a').write('\n')
print('acc', n_acc, 'wrap', n_wrap, 'dataVersion', cf['dataVersion'])
