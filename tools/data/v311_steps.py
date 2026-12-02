# v3.11 퀘스트 단계 다양화: 채집·제작·분해·탐사 단계를 넣고, 몇몇 부탁을 그 단계로 바꾼다. 다시 돌려도 같음.
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'data')
def load(n): return json.load(open(os.path.join(D, n + '.json')))
def save(n, v):
    p = os.path.join(D, n + '.json'); json.dump(v, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\n')

cf = load('config'); cf['dataVersion'] = max(cf.get('dataVersion', 0), 46); save('config', cf)
Q = load('quests'); lst = Q if isinstance(Q, list) else Q['quests']
by = {q['id']: q for q in lst}
def steps(i): return by[i]['steps']
def dropTake(st): st.pop('take', None); return st

def gather(i, item, node, n, text, tail):
    s = steps(i)
    if s[0]['type'] == 'gather': return
    talk = dropTake(s[0]); talk['text'] = tail
    s[:] = [{'type': 'gather', 'items': [item], 'count': n, 'text': text, 'goal': {'node': [node]}}, talk]
gather('sq_lh_fish', 'seaweed', 'node_seaweed', 4, '바닷가 바위에서 미역 4번 따기', '순덕에게 미역 가져다주기')
gather('sq_fo_mush', 'mushroom', 'node_mushroom', 5, '숲에서 버섯 5번 따기', '솔이에게 버섯 바구니 보이기')
gather('sq_lh_drift', 'log_drift', 'node_driftwood', 6, '해변에서 표류목 6번 줍기', '막동에게 땔감 가져다주기')
gather('sq_ki_oak', 'log_oak', 'node_oak', 4, '참나무 4번 베기', '무쇠에게 참나무 통나무 보이기')
gather('sq_wi_dye', 'berry', 'node_berry', 10, '산딸기 10번 따기', '미루에게 산딸기 가져다주기')

def craft(i, specs, tail_text):
    s = steps(i)
    if s[0]['type'] == 'craft': return
    talk = dropTake(s[-1]); talk['text'] = tail_text
    new = [{'type': 'craft', 'items': [it], 'count': n, 'text': t, 'goal': {'station': st}} for it, n, t, st in specs]
    s[:] = new + [talk]
craft('sq_wi_copper', [('ingot_copper', 4, '제련로에서 구리 주괴 4번 뽑기', 'smelter')], '재간에게 구리 주괴 보이기')
craft('fq_fl_sail', [('cloth_reed', 4, '베틀에서 갈대 천 4번 짜기', 'loom')], '억쇠에게 갈대 천 보이기')
craft('sq_ga_food', [('food_meat', 2, '부엌에서 구운 고기 2번 굽기', 'kitchen')], '보름에게 구운 고기 보이기')
craft('sq_in_soup', [('food_soup', 2, '부엌에서 국 2번 끓이기', 'kitchen')], '금순에게 국 보이기')
craft('sq_va_bridge', [('lumber_birch', 4, '제재대에서 자작 목재 4번 켜기', 'sawbench'), ('nails_copper', 1, '대장간에서 구리 못 한 벌 만들기', 'forge')], '한솔에게 널빤지와 못 보이기')

# 약제대: 있던 물건 가지기 → 직접 달이기
s = steps('sq_fo_potion')
if s[0]['type'] == 'have':
    s[0] = {'type': 'craft', 'items': ['potion_stamina'], 'count': 1, 'text': '숲머리 약제대에서 기력 물약 달이기 — 수액 1 + 산딸기 3', 'goal': {'station': 'alembic', 'at': 's_forest'}}
    dropTake(s[1])

# 탐사: 측량 천막(메인), 영맥 표본(학회)
s = steps('c3_survey')
if not any(x['type'] == 'survey' for x in s):
    s[0]['reward'] = {'items': [{'item': 'tool_survey_1', 'qty': 1}]}
    s.insert(3, {'type': 'survey', 'count': 1, 'text': '기계가 재던 늪 산지를 탐사 추로 직접 재 보기 (☰ 탐사 → 살펴보기)'})
s = steps('fq_sc_sample')
if not any(x['type'] == 'survey' for x in s):
    last = s[0]
    s[:] = [
        {'type': 'talk', 'npc': 'scribe', 'text': '글보에게 탐사 추 받기', 'say': ['표본을 모으기 전에 어디에 영맥이 도는지 알아야 해요.', '이 탐사 추를 들고 땅을 재 보세요. ☰ 메뉴에서 탐사를 열면 돼요.'], 'reply': '받겠습니다', 'reward': {'items': [{'item': 'tool_survey_1', 'qty': 1}]}},
        {'type': 'survey', 'count': 1, 'text': '탐사 추로 영맥이 도는 산지 재 보기'},
        last,
    ]

# 분해: 새 부탁 둘
def have_scrap(i): return i in by
NEWQ = [
    {'id': 'sq_wi_scrap', 'kind': 'side', 'giver': 'jaegan', 'requires': ['sq_wi_copper'], 'name': '낡은 장비 풀기',
     'summary': '재간이 쓸모 없어진 구리 무기와 가죽 갑옷을 풀어 쇠와 가죽을 되찾아 보자고 한다.',
     'intro': ['버려 둔 낡은 장비가 쌓였어. 그냥 버리긴 아깝지.', '대장간이나 갑주 작업대에서 풀면 쓴 재료가 조금 돌아와. 얼마나 돌아오는지는 솜씨 나름이야.', '장비 두 점만 풀어 봐. 어떻게 되는지 같이 보자.'],
     'steps': [
         {'type': 'have', 'any': ['wpn_sword_copper', 'wpn_spear_copper', 'wpn_club', 'arm_leather_hood', 'arm_leather_pants', 'arm_leather_vest'], 'count': 2, 'text': '풀어 버릴 구리 무기나 가죽 장비 두 점 마련하기', 'goal': {'station': 'forge'}},
         {'type': 'dismantle', 'items': ['wpn_sword_copper', 'wpn_spear_copper', 'wpn_club', 'arm_leather_hood', 'arm_leather_pants', 'arm_leather_vest'], 'count': 2, 'text': '작업대 앞에서 장비 두 점 풀기 (제작 창 → 분해)', 'goal': {'station': 'forge'}},
         {'type': 'talk', 'npc': 'jaegan', 'text': '재간에게 풀어 낸 재료 보이기', 'say': ['돌아온 게 적어도 실망하지 마. 솜씨가 늘수록 더 건져.', '수고했어. 이건 품삯이야.'], 'reply': '고맙습니다'}],
     'reward': {'silver': 130, 'items': [{'item': 'nails_copper', 'qty': 10}]}, 'level': 18},
    {'id': 'sq_ki_scrap', 'kind': 'side', 'giver': 'musoe', 'requires': ['sq_ki_oak'], 'name': '쇠붙이 되살리기',
     'summary': '무쇠가 못 쓰게 된 철 장비를 풀어 철을 되살리자고 한다.',
     'intro': ['능선 전투에서 망가진 칼과 투구가 산더미야.', '철은 귀하니까 그냥 쌓아 둘 수 없지. 풀어서 다시 불에 넣자.', '철 장비 두 점만 풀어 줘. 돌려받는 몫은 얼마 안 되지만 그게 철이야.'],
     'steps': [
         {'type': 'have', 'any': ['wpn_sword_iron', 'wpn_spear_iron', 'wpn_battleaxe_iron', 'wpn_hammer_iron', 'arm_iron_helm', 'arm_iron_greaves'], 'count': 2, 'text': '풀어 버릴 철 무기나 철 갑옷 두 점 마련하기', 'goal': {'station': 'forge'}},
         {'type': 'dismantle', 'items': ['wpn_sword_iron', 'wpn_spear_iron', 'wpn_battleaxe_iron', 'wpn_hammer_iron', 'arm_iron_helm', 'arm_iron_greaves'], 'count': 2, 'text': '작업대 앞에서 철 장비 두 점 풀기 (제작 창 → 분해)', 'goal': {'station': 'forge'}},
         {'type': 'talk', 'npc': 'musoe', 'text': '무쇠에게 풀어 낸 철 보이기', 'say': ['으음, 이 정도면 쓸 만하다.', '불에 다시 넣으면 새 칼날이 돼. 수고했어.'], 'reply': '그럼 이만'}],
     'reward': {'silver': 280, 'items': [{'item': 'ingot_iron', 'qty': 2}]}, 'level': 29},
]
for q in NEWQ:
    if q['id'] not in by: lst.append(q)
save('quests', Q)
print('dataVersion', cf['dataVersion'], 'quests', len(lst))
