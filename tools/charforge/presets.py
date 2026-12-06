# v3.41: 머리를 줄이고(예전 +10~12%), 어깨·허리 선, 긴 다리·목, 광대·턱선을 다듬었다. 근거는 연구에서 공통으로 꼽는 미형 비율
# (평균에 가까운 비율, 여자는 작고 갸름한 얼굴, 남자는 턱선·눈썹, 남자 역삼각 몸통·여자 잘록한 허리).
def both(name, w):
    # l-/r- 짝이 있는 표적은 양쪽에 같이 준다
    g, n = name.split('/')
    return {f'{g}/l-{n}': w, f'{g}/r-{n}': w}

# 기본 체형 두 가지(남·여). 얼굴은 정감 가게: 눈 조금 크게, 코끝 작게, 입꼬리 살짝 올림.
RACE = {'african': 0.04, 'asian': 0.62, 'caucasian': 0.34}

MALE = dict(units={'mouth-compression': 0.7}, gender=1.0, age=0.47, muscle=0.6, weight=0.47, height=0.55, proportions=0.8, **RACE, mods={
    'eyes/l-eye-scale-incr': 0.6, 'eyes/r-eye-scale-incr': 0.6, 'eyes/l-eye-height2-incr': 0.4, 'eyes/r-eye-height2-incr': 0.4,
    'nose/nose-scale-horiz-decr': 0.12, 'nose/nose-point-width-decr': 0.25, 'nose/nose-scale-vert-decr': 0.1,
    'mouth/mouth-angles-up': 0.35, 'mouth/mouth-scale-horiz-decr': 0.08,
    'chin/chin-width-decr': 0.08,
    'head/head-fat-decr': 0.22, 'head/head-scale-vert-decr': 0.03, 'head/head-scale-horiz-decr': 0.03,
    'neck/neck-scale-horiz-decr': 0.2, 'neck/neck-scale-vert-incr': 0.1,
    'torso/torso-vshape-incr': 0.45, 'torso/torso-scale-horiz-incr': 0.1, 'hip/hip-scale-horiz-decr': 0.12,
    'armslegs/lowerlegs-height-incr': 0.3, 'chin/chin-bones-incr': 0.2, 'chin/chin-prominent-incr': 0.12,
    **both('armslegs/hand-scale-incr', 0.12),
    # v3.42: 광대 돌출 제거(볼이 각져 보임), 이마 낮춤, 달걀형 얼굴, 코끝·입 위치, 눈썹을 눈 가까이
    'forehead/forehead-scale-vert-decr': 0.35, 'head/head-oval': 0.3, 'nose/nose-point-up': 0.1,
    'mouth/mouth-upperlip-height-decr': 0.12, 'eyebrows/eyebrows-trans-down': 0.2,
    'chin/chin-height-decr': 0.25, 'mouth/mouth-trans-up': 0.2, 'mouth/mouth-upperlip-volume-incr': 0.25, 'mouth/mouth-lowerlip-volume-incr': 0.3, 'mouth/mouth-lowerlip-height-decr': 0.2, **both('eyes/eye-height1-incr', 0.3), **both('eyes/eye-height3-incr', 0.2),
    **both('eyes/eye-trans-in', 0.1), **both('ears/ear-scale-decr', 0.1),
})

FEMALE = dict(units={'mouth-compression': 0.45}, gender=0.0, age=0.45, muscle=0.5, weight=0.45, height=0.6, proportions=0.85, breast_size=0.48, breast_firmness=0.75, **RACE, mods={
    'eyes/l-eye-scale-incr': 0.6, 'eyes/r-eye-scale-incr': 0.6,
    'nose/nose-scale-horiz-decr': 0.18, 'nose/nose-point-width-decr': 0.3, 'nose/nose-scale-vert-decr': 0.12,
    'mouth/mouth-angles-up': 0.35, 'mouth/mouth-upperlip-volume-incr': 0.15, 'mouth/mouth-lowerlip-volume-incr': 0.2,
    'chin/chin-width-decr': 0.3, 'cheek/l-cheek-volume-incr': 0.1, 'cheek/r-cheek-volume-incr': 0.1,
    'head/head-fat-decr': 0.3, 'head/head-scale-vert-decr': 0.05, 'head/head-scale-horiz-decr': 0.06,
    'neck/neck-scale-horiz-decr': 0.25, 'neck/neck-scale-vert-incr': 0.2,
    'torso/torso-vshape-decr': 0.15, 'torso/torso-scale-horiz-decr': 0.06, 'hip/hip-scale-horiz-incr': 0.15, 'stomach/stomach-tone-incr': 0.3,
    'armslegs/lowerlegs-height-incr': 0.4, 'chin/chin-bones-decr': 0.15, 'chin/chin-height-decr': 0.3,
    **both('armslegs/hand-scale-incr', 0.05),
    'forehead/forehead-scale-vert-decr': 0.4, 'head/head-oval': 0.4, 'nose/nose-point-up': 0.2, 'chin/chin-triangle': 0.12,
    'mouth/mouth-upperlip-height-decr': 0.18, 'mouth/mouth-trans-up': 0.2, **both('eyes/eye-height1-incr', 0.3), **both('eyes/eye-height3-incr', 0.2), 'eyebrows/eyebrows-trans-down': 0.25, 'eyebrows/eyebrows-angle-up': 0.1,
    **both('eyes/eye-trans-in', 0.12), **both('ears/ear-scale-decr', 0.15),
})
