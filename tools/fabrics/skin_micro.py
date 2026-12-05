#!/usr/bin/env python3
"""피부 미세 질감(타일): 피부 결(다각형 홈)·모공·잔 요철. R 높이, G 모공(어둡게), B 칸별 무작위.
사용: skin_micro.py <출력 폴더>   (직접 만든 절차적 질감, 외부 자료 없음)"""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

N = 512
rng = np.random.default_rng(20260206)

def worley(n_cells, jitter=0.9):
    pts = (np.stack(np.meshgrid(np.arange(n_cells), np.arange(n_cells), indexing='ij'), -1) + 0.5 + (rng.random((n_cells, n_cells, 2)) - 0.5) * jitter) / n_cells
    ids = rng.random((n_cells, n_cells))
    ys, xs = np.mgrid[0:N, 0:N]
    uv = np.stack([ys, xs], -1) / N
    d1 = np.full((N, N), 9.0); d2 = np.full((N, N), 9.0); cid = np.zeros((N, N))
    ci = (uv * n_cells).astype(int)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            cy = (ci[..., 0] + dy) % n_cells; cx = (ci[..., 1] + dx) % n_cells
            c = pts[cy, cx] + np.stack([(ci[..., 0] + dy - cy) // n_cells, (ci[..., 1] + dx - cx) // n_cells], -1) * 1.0
            d = np.linalg.norm(uv - c, axis=-1)
            nm = d < d1
            d2 = np.where(nm, d1, np.minimum(d2, d))
            cid = np.where(nm, ids[cy, cx], cid)
            d1 = np.where(nm, d, d1)
    return d1 * n_cells, d2 * n_cells, cid

def fbm(res, oct_=4):
    out = np.zeros((N, N))
    for o in range(oct_):
        r = res * 2 ** o
        g = rng.random((r, r))
        big = np.kron(g, np.ones((N // r, N // r)))
        out += gaussian_filter(big, N / r * 0.7, mode='wrap') / (2 ** o)
    return (out - out.mean()) / (out.std() + 1e-6)

d1, d2, cid = worley(26)
edge = np.clip((d2 - d1) / 0.20, 0, 1)            # 0 = 칸 경계
groove = (1 - edge) ** 1.5
groove *= 0.5 + 0.8 * rng.random()  if False else 1.0
d1b, d2b, cidb = worley(52)
edge2 = np.clip((d2b - d1b) / 0.22, 0, 1)
groove2 = (1 - edge2) ** 2
pore_c, _, pid = worley(34, 1.0)
pore = np.exp(-(pore_c / 0.11) ** 2) * (pid > 0.38)
h = 0.62 - 0.30 * groove * (0.55 + 0.45 * cid) - 0.12 * groove2 - 0.34 * pore + 0.05 * fbm(8, 3) * 0.3
h = gaussian_filter(h, 0.7, mode='wrap')
pm = gaussian_filter(pore, 0.8, mode='wrap')
pm = pm / (pm.max() + 1e-6)
out = np.stack([np.clip(h, 0, 1), pm, cid, np.ones_like(h)], -1)
out = (np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)
Image.fromarray(out, 'RGBA').save(f'{sys.argv[1]}/skin_micro.webp', quality=92, method=6)
print('skin_micro', h.min(), h.max(), pm.mean())
