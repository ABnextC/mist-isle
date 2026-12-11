# Poly Haven 질감(CC0) → 게임 사진 재질 묶음(ter/<이름>_c|n|o.webp) (v3.54)
# 사용: python3 -I tools/natforge/phtex.py <받은 폴더> <게임 이름> [채도] [밝기] [색 크기]
# 받은 폴더에는 diff.jpg·nor_gl.jpg·rough.jpg·ao.jpg·disp.jpg(1k)가 있어야 한다.
#   받기: https://api.polyhaven.com/files/<id> 의 Diffuse·nor_gl·Rough·AO·Displacement 1k jpg
# c = 색, n = 노멀(GL), o = (R=AO, G=거칠기, B=높이)
import os, sys
import numpy as np
from PIL import Image, ImageEnhance
SRC, NAME = sys.argv[1], sys.argv[2]
SAT = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
VAL = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
CS = int(sys.argv[5]) if len(sys.argv) > 5 else 768  # 색 질감 크기(v3.59 PC: 2048, 노멀은 절반, 섞기 지도는 1/4)
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'client', 'assets', 'ter')
col = ImageEnhance.Color(Image.open(f'{SRC}/diff.jpg').convert('RGB')).enhance(SAT)
col = Image.fromarray(np.clip(np.asarray(col).astype(np.float32) * VAL, 0, 255).astype(np.uint8))
nrm = Image.open(f'{SRC}/nor_gl.jpg').convert('RGB')
g = lambda k: np.asarray(Image.open(f'{SRC}/{k}.jpg').convert('L')).astype(np.float32)
h = g('disp')
h = np.clip((h - h.mean()) / (h.std() + 1e-3) * 48 + 128, 0, 255)  # 높이 섞기용: 고르게 펴 준다
o = Image.fromarray(np.stack([g('ao'), g('rough'), h], -1).astype(np.uint8))
for k, im, q, sz in (('c', col, 82, CS), ('n', nrm, 84, max(512, CS // 2)), ('o', o, 78, max(256, CS // 4))):
    im.resize((sz, sz), Image.LANCZOS).save(f'{OUT}/{NAME}_{k}.webp', quality=q, method=6)
print(NAME, 'ok')
