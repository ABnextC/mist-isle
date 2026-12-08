"""CC0 지형 텍스처(ambientCG) → 런타임용 3장 묶음.
c = 색(RGB), n = 노멀(GL, RGB), o = (R=AO, G=거칠기, B=높이).
원본: github.com/zuujis-cc0/ambientcg-materials-* 미러(1K-JPG). 사용법: python3 tools/texpack.py"""
import os, sys
from PIL import Image
SRC = '/home/claude/zuujis-cc0'
OUT = os.path.join(os.path.dirname(__file__), '..', 'client', 'assets', 'ter')
SETS = {  # 지형 층 이름: (미러 저장소, 자료 이름)
    'grass': ('ambientcg-materials-grass', 'Grass001'),
    'litter': ('ambientcg-materials-ground-3', 'Ground048'),
    'dirt': ('ambientcg-materials-ground-3', 'Ground046'),
    'sand': ('ambientcg-materials-ground-3', 'Ground061'),
    'rock': ('ambientcg-materials-rock-2', 'Rock030'),
    'gravel': ('ambientcg-materials-ground-3', 'Ground062S'),
}
SIZE = int(sys.argv[1]) if len(sys.argv) > 1 else 1024
os.makedirs(OUT, exist_ok=True)
tot = 0
for layer, (repo, name) in SETS.items():
    d = f'{SRC}/{repo}/{name}/1K-JPG/{name}_1K-JPG_'
    def ld(k, mode='RGB'):
        im = Image.open(d + k + '.jpg').convert(mode)
        return im if im.size == (SIZE, SIZE) else im.resize((SIZE, SIZE), Image.LANCZOS)
    col, nrm = ld('Color'), ld('NormalGL')
    ao, ro, di = ld('AmbientOcclusion', 'L'), ld('Roughness', 'L'), ld('Displacement', 'L')
    orm = Image.merge('RGB', (ao, ro, di))
    for k, im, q, sz in (('c', col, 80, SIZE), ('n', nrm, 82, SIZE * 3 // 4), ('o', orm, 76, SIZE // 2)):
        p = f'{OUT}/{layer}_{k}.webp'
        if im.size[0] != sz:
            im = im.resize((sz, sz), Image.LANCZOS)
        im.save(p, quality=q, method=6)
        tot += os.path.getsize(p)
    print(layer, name, 'mean colour', tuple(int(v) for v in col.resize((1, 1)).getpixel((0, 0))))
print('total KB', tot // 1024)
