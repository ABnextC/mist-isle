# 머리 모양만 빠르게 만들어 본다(AO 없음): python3 hairlab.py m crop swept …  → client/assets/char/pioneer_m-hair-<모양>
import sys, os, time
import numpy as np
from stage_body import make_body
from garment import Ctx
from presets import MALE, FEMALE
from pack import Packer
from hair2 import Collider, STYLES, roots_for, make_style

OUT = os.environ.get('CHAR_OUT', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'client', 'assets', 'char'))

def pack_hair(path, HC, headPos):
    pk = Packer()
    pk.mesh('hair', 'hair', {'position': (HC['pos'] - headPos, 'f32'), 'normal': (HC['nrm'], 'i16n'), 'uv': (HC['uv'], 'u16n'),
                             'color': (HC['col'], 'u8n'), 'aTan': (HC['tan'], 'i16n')}, HC['tris'], bone='head',
            extra={'origin': [float(x) for x in headPos]})
    pk.meta['extra'] = {'hairStyle': True}
    pk.write(path)
    return pk.size

if __name__ == '__main__':
    sex = sys.argv[1]
    styles = sys.argv[2:] or [k for k, v in STYLES.items() if v['sex'] == sex]
    B = make_body(MALE if sex == 'm' else FEMALE, sole=0.02)
    ctx = Ctx(B)
    H = Collider(ctx, B, torso=True)
    headPos = np.array([b for b in B['bones'] if b[0] == 'head'][0][2])
    for st in styles:
        t = time.time()
        roots, rn = roots_for(ctx, B, st, seed=1 if sex == 'm' else 2)
        HC = make_style(H, roots, rn, st, seed=1 if sex == 'm' else 2)
        sz = pack_hair(f'{OUT}/pioneer_{sex}-hair-{st}', HC, headPos)
        print(st, len(roots), 'roots', len(HC['tris']), 'tris', sz // 1024, 'KB', round(time.time() - t, 1), 's', flush=True)
