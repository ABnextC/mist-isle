#!/usr/bin/env python3
"""체형 비율 측정(몸 모양 조정 확인용). 단위는 MakeHuman 데시미터. 사용: python3 measure.py [m|f ...]"""
import sys
import numpy as np
import human

def stats(p):
    V = human.build(p)
    J = human.joints(V)
    bot, top = V[:, 1].min(), V[:, 1].max()
    H = top - bot
    jy = lambda n: J[n][1] - bot
    chin_y = J['neck03____tail'][1] - bot if 'neck03____tail' in J else jy('head____head')
    sh = np.linalg.norm(J['upperarm01.L____head'] - J['upperarm01.R____head'])
    hip = np.linalg.norm(J['upperleg01.L____head'] - J['upperleg01.R____head'])
    crotch = jy('upperleg01.L____head')
    def width(yfrac, xlim):
        m = np.abs(V[:, 1] - (bot + yfrac * H)) < 0.1
        x = V[m][:, 0]
        x = x[np.abs(x) < xlim]
        return x.max() - x.min()
    return dict(H_m=round(H / 10, 3), heads=round(H / (top - bot - jy('neck02____head') + 0) if False else H / (top - J['neck02____head'][1]), 2),
                leg=round(crotch / H, 3), shoulder=round(sh / H, 3), hipj=round(hip / H, 3),
                waist=round(width(0.62, 2.2) / H, 3), chest_w=round(width(0.72, 2.6) / H, 3),
                head_w=round(width(0.94, 1.2) / H, 3), neck_w=round(width(0.855, 0.9) / H, 3))

if __name__ == '__main__':
    import presets
    for tag, p in (('M', presets.MALE), ('F', presets.FEMALE)):
        print(tag, stats(p))
