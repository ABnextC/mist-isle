# Quaternius Medieval Village MegaKit(CC0 무료판) 질감 → 게임 사진 재질 묶음(ter/vk_*_c|n|o.webp) (v3.52)
# 사용: python3 -I tools/natforge/vtexpack.py '<팩>/Textures'
# c = 색, n = 노멀(GL, 팩의 Normals Godot-Unity), o = (R=AO, G=거칠기, B=높이). 높이는 색 밝기의 큰 결로 어림한다.
import os, sys
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance
SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'client', 'assets', 'ter')
# 게임 이름: (원본 이름, 채도 배율, 밝기 배율)
SETS = {
    'vk_roof': ('T_RoundTiles', 0.7, 0.85),
    'vk_stone': ('T_UnevenBrick', 0.8, 0.95),
    'vk_plaster': ('T_Plaster', 0.85, 1.0),
}
for name, (src, sat, val) in SETS.items():
    col = Image.open(f'{SRC}/{src}_BaseColor.png').convert('RGB')
    col = ImageEnhance.Color(col).enhance(sat)
    col = Image.fromarray(np.clip(np.asarray(col).astype(np.float32) * val, 0, 255).astype(np.uint8))
    nrm = Image.open(f'{SRC}/Normals Godot-Unity/{src}_Normal.png').convert('RGB')
    L = np.asarray(col.convert('L').filter(ImageFilter.GaussianBlur(3))).astype(np.float32)
    big = np.asarray(col.convert('L').filter(ImageFilter.GaussianBlur(40))).astype(np.float32)
    h = np.clip((L - big) * 2.2 + 128, 0, 255)
    if os.path.exists(f'{SRC}/{src}_ORM.png'):
        orm = np.asarray(Image.open(f'{SRC}/{src}_ORM.png').convert('RGB')).astype(np.float32)
        ao, ro = orm[..., 0], orm[..., 1]
    else:
        ao = np.clip(200 + (h - 128) * 0.8, 0, 255)
        ro = np.asarray(Image.open(f'{SRC}/{src}_Roughness.png').convert('L')).astype(np.float32) if os.path.exists(f'{SRC}/{src}_Roughness.png') else np.full(h.shape, 210.0)
    o = Image.fromarray(np.stack([ao, ro, h], -1).astype(np.uint8))
    for k, im, q, sz in (('c', col, 82, 768), ('n', nrm, 84, 512), ('o', o, 78, 256)):
        im.resize((sz, sz), Image.LANCZOS).save(f'{OUT}/{name}_{k}.webp', quality=q, method=6)
    print(name)
