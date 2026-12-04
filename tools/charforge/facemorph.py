# 얼굴 변주 모프(v3.31): MakeHuman 얼굴 표적을 한 축(−1~+1)씩 묶어 모프 표적으로 내보낸다.
# 늘리는 쪽·줄이는 쪽 표적을 각각 켠 모양의 차이의 절반이 한 모프의 변위다(영향 ±1 = 두 쪽을 각각 amp만큼).
# 이름 앞의 f는 face. 게임(actors-view)이 시드로 축마다 값을 정한다.
def lr(path, name, w=1.0):
    """왼·오 쌍 표적 이름 둘"""
    return [(f'{path}/l-{name}', w), (f'{path}/r-{name}', w)]

# 이름: (늘림 쪽 표적들, 줄임 쪽 표적들, 진폭)
FACE = {
    'fFaceLen':  ([('chin/chin-height-incr', 1)], [('chin/chin-height-decr', 1)], 0.9),
    'fJaw':      ([('chin/chin-width-incr', 1)], [('chin/chin-width-decr', 1)], 1.0),
    'fChin':     ([('chin/chin-prominent-incr', 1)], [('chin/chin-prominent-decr', 1)], 1.0),
    'fCheekFull': (lr('cheek', 'cheek-volume-incr') + [('head/head-fat-incr', 0.35)], lr('cheek', 'cheek-volume-decr') + [('head/head-fat-decr', 0.35)], 1.0),
    'fCheekBone': (lr('cheek', 'cheek-bones-incr'), lr('cheek', 'cheek-bones-decr'), 1.0),
    'fNoseW':    ([('nose/nose-scale-horiz-incr', 1), ('nose/nose-nostrils-width-incr', 0.5)], [('nose/nose-scale-horiz-decr', 1), ('nose/nose-nostrils-width-decr', 0.5)], 1.0),
    'fNoseL':    ([('nose/nose-scale-vert-incr', 1)], [('nose/nose-scale-vert-decr', 1)], 1.0),
    'fNoseProj': ([('nose/nose-scale-depth-incr', 1)], [('nose/nose-scale-depth-decr', 1)], 1.0),
    'fNoseTip':  ([('nose/nose-point-up', 1)], [('nose/nose-point-down', 1)], 1.0),
    'fNoseBridge': ([('nose/nose-hump-incr', 1)], [('nose/nose-hump-decr', 1), ('nose/nose-curve-concave', 0.5)], 1.0),
    'fMouthW':   ([('mouth/mouth-scale-horiz-incr', 1)], [('mouth/mouth-scale-horiz-decr', 1)], 1.0),
    'fLips':     ([('mouth/mouth-upperlip-volume-incr', 1), ('mouth/mouth-lowerlip-volume-incr', 1)], [('mouth/mouth-upperlip-volume-decr', 1), ('mouth/mouth-lowerlip-volume-decr', 1)], 1.3),
    'fMouthY':   ([('mouth/mouth-trans-up', 1)], [('mouth/mouth-trans-down', 1)], 1.0),
    'fMouthTilt': ([('mouth/mouth-angles-up', 1)], [('mouth/mouth-angles-down', 1)], 1.0),
    'fBrow':     ([('eyebrows/eyebrows-trans-up', 1)], [('eyebrows/eyebrows-trans-down', 1)], 1.0),
    'fBrowAngle': ([('eyebrows/eyebrows-angle-up', 1)], [('eyebrows/eyebrows-angle-down', 1)], 1.0),
    'fForehead': ([('forehead/forehead-scale-vert-incr', 1)], [('forehead/forehead-scale-vert-decr', 1)], 0.3),
    'fEyeSize':  (lr('eyes', 'eye-scale-incr'), lr('eyes', 'eye-scale-decr'), 2.0),
    'fEyeSpace': (lr('eyes', 'eye-trans-out'), lr('eyes', 'eye-trans-in'), 1.5),
    'fEyeTilt':  (lr('eyes', 'eye-corner2-up'), lr('eyes', 'eye-corner2-down'), 2.0),
    'fEyeOpen':  (lr('eyes', 'eye-height2-incr') + lr('eyes', 'eye-height1-incr', 0.6), lr('eyes', 'eye-height2-decr') + lr('eyes', 'eye-height1-decr', 0.6), 2.0),
    'fEar':      (lr('ears', 'ear-scale-incr') + lr('ears', 'ear-wing-incr', 0.7), lr('ears', 'ear-scale-decr') + lr('ears', 'ear-wing-decr', 0.7), 1.0),
    'fAge':      ([('head/head-age-incr', 1)] + lr('eyes', 'eye-bag-incr', 0.6) + [('mouth/mouth-laugh-lines-in', 0.6)], [('head/head-age-decr', 1)], 1.5),
    'fHeadW':    ([('head/head-scale-horiz-incr', 0.7)], [('head/head-scale-horiz-decr', 0.7)], 0.4),
    'fHeadShape': ([('head/head-round', 0.8)], [('head/head-rectangular', 0.8)], 0.6),
}
