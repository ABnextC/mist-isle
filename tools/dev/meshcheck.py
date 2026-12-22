# /// script
# dependencies = ["trimesh", "numpy"]
# ///
"""glb 모양 점검(2026-12-22 도입): 넓이 없는 삼각형과 겹친 삼각형을 메시마다 센다.

사용: npm run meshcheck [-- 파일…]     (uv가 trimesh를 알아서 받는다)
glbcheck는 파일이 표준에 맞는지를, 이것은 모델 자체가 잘못 지어졌는지를 본다. 보고만 하고 실패로 치지 않는다.
zero: 두 꼭짓점이 같은 자리(그려지지 않는 삼각형), dup: 같은 자리에 겹친 삼각형(널 두께가 사라진 경우 등)."""
import glob
import sys

import numpy as np
import trimesh

files = sys.argv[1:] or sorted(glob.glob('client/assets/**/*.glb', recursive=True))
for path in files:
    total = bad = 0
    lines = []
    for name, m in trimesh.load(path, process=False).geometry.items():
        tri = np.round(m.vertices, 6)[m.faces]
        a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]
        zero_mask = (a == b).all(1) | (b == c).all(1) | (a == c).all(1)
        solid = [tuple(sorted(map(tuple, t))) for t in tri[~zero_mask].tolist()]
        zero, dup = int(zero_mask.sum()), len(solid) - len(set(solid))
        total += len(tri)
        bad += zero + dup
        if zero or dup:
            lines.append(f'  {name}: 삼각형 {len(tri)} 가운데 zero {zero}, dup {dup}')
    print(f'{path}: 삼각형 {total}, 문제 {bad} ({bad / max(total, 1):.1%})')
    print('\n'.join(lines), end='\n' if lines else '')
