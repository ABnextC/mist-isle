"""옷 질감 영역 지도(v3.61): 물들일 칸을 미리 나눠 작은 webp로 굽는다.
R = 밝은 천(농부 셔츠), G = 주 천(농부: 짙은 조끼·바지 / 레인저: 밝은 초록 겉옷), B = 둘째 천(레인저: 짙은 초록 바지·두건).
가죽·쇠붙이는 0으로 남겨 질감 색 그대로 둔다. 질감의 얼룩 무늬에 지도가 흔들리지 않게 흐린 그림으로 가른다.
사용: python3 -I tools/qforge/regions.py client/assets/char
"""
import sys, os
import numpy as np
from PIL import Image, ImageFilter

def lin(a): return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
def ss(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)

def masks(path, kind, size=512):
    im = Image.open(path).convert('RGB').resize((size, size), Image.LANCZOS)
    im = im.filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(2.5))
    c = lin(np.asarray(im) / 255.0)
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    mx = c.max(-1); mn = c.min(-1)
    sat = (mx - mn) / np.maximum(mx, 1e-4)
    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    green = ss(0.02, 0.1, (g - np.maximum(r, b)) / np.maximum(mx, 1e-4))
    # 밝은 천은 얼룩이 심해 더 흐린 그림의 밝기로 가른다
    big = lin(np.asarray(Image.open(path).convert('RGB').resize((size, size), Image.LANCZOS).filter(ImageFilter.GaussianBlur(7))) / 255.0)
    blum = 0.2126 * big[..., 0] + 0.7152 * big[..., 1] + 0.0722 * big[..., 2]
    light = ss(0.06, 0.09, blum) * (1 - ss(0.62, 0.78, sat)) * (1 - green)
    lea = ss(0.03, 0.07, lum) * ss(0.45, 0.65, sat) * (1 - green) * (1 - light)
    if kind == 'peasant':
        R, G, B = light, (1 - light) * (1 - lea) * (1 - green), np.zeros_like(lum)
    else:
        gb = ss(0.025, 0.05, lum)  # 밝은 초록 겉옷 / 짙은 초록 바지
        R, G, B = np.zeros_like(lum), green * gb, green * (1 - gb)  # 레인저의 밝은 칸은 쇠붙이라 둔다
    out = np.stack([R, G, B], -1)
    stats = {k: round(float((lum * m).sum() / max(m.sum(), 1)), 4) for k, m in (('R', R), ('G', G), ('B', B))}
    return Image.fromarray((out * 255 + 0.5).astype(np.uint8)), stats

if __name__ == '__main__':
    d = sys.argv[1]
    for kind in ('peasant', 'ranger'):
        img, st = masks(os.path.join(d, f'qt_{kind}.webp'), kind)
        img.save(os.path.join(d, f'qt_{kind}M.webp'), quality=90)
        print(kind, '평균 밝기(선형)', st)
