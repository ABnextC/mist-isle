#!/usr/bin/env python3
"""Poly Haven(CC0) 직물·가죽 1k 맵 → 캐릭터용 RGBA 질감.
R 높이(저주파 제거), G 명도 변화(평균 1.0이 0.5), B 거칠기, A 틈 그늘(ao).
사용: pack_fabrics.py <polyhaven 저장소 폴더들이 있는 곳> <출력 폴더>
"""
import sys, os, glob
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

SRC, OUT = sys.argv[1], sys.argv[2]
PICK = {
    'linen': ('rough_linen', 1024),
    'wool': ('poly_wool_herringbone', 1024),
    'leather': ('brown_leather', 1024),
    'canvas': ('hessian_380', 1024),
}

def find(name, kind):
    f = glob.glob(f'{SRC}/*/{name}/1k/{name}_{kind}_1k.jpg')
    if not f:
        raise SystemExit(f'없음: {name} {kind}')
    return f[0]

def load(name, kind, gray=True):
    im = Image.open(find(name, kind))
    a = np.asarray(im.convert('L' if gray else 'RGB'), np.float32) / 255
    return a

def hp(a, s):
    return a - gaussian_filter(a, s, mode='wrap')

for key, (name, size) in PICK.items():
    disp = load(name, 'disp')
    try:
        diff = load(name, 'diff')
    except SystemExit:
        diff = load(name, 'albedo')
    rough = load(name, 'rough')
    ao = load(name, 'ao')
    h = hp(disp, 20)
    h = 0.5 + h / (6 * h.std() + 1e-6)
    lum = diff / (gaussian_filter(diff, 40, mode='wrap') + 1e-4)
    lum = np.clip((lum - 0.5), 0, 1)
    lum = 0.5 + (lum - 0.5) * 1.0
    aoo = np.clip(ao / (gaussian_filter(ao, 40, mode='wrap') + 1e-4), 0, 1.2) / 1.2
    out = np.stack([h, lum, rough, aoo], -1)
    out = (np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)
    im = Image.fromarray(out, 'RGBA')
    if size != im.width:
        im = im.resize((size, size), Image.LANCZOS)
    p = f'{OUT}/fab_{key}.webp'
    im.save(p, quality=74, method=6, alpha_quality=80)
    print(key, name, os.path.getsize(p) // 1024, 'KB', 'rough', round(float(rough.mean()), 2), 'h.std', round(float(h.std()), 3))
