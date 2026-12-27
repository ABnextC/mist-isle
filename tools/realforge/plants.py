"""숲 바닥 식물·덤불·떨어진 가지(Poly Haven, CC0) → client/assets/real/plants.glb + 질감, 땅 질감 → client/assets/real/ter/.

  python3 tools/realforge/plants.py [plants|ground]
모형 크기: 게임이 곱하는 배율(flora.js put의 sc)을 미리 나눠 둔다.
"""
import os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from phgltf import load, SRC
from forge import simplify, compact, save_alpha, OUT
import glbw

R = np.random.default_rng(11)
# 게임 이름: (원본, 원본 안 조각 번호들, 조각 수, 퍼짐 m, 확대, 게임 배율, 삼각형 목표, 재질 열쇠)
PLANTS = {
    'Fern_1': ('fern_02', [0, 1], 1, 0, 1.25, 0.2, 1500, 'leafRfern'),
    'Fern_1_far': ('fern_02', [0], 1, 0, 1.25, 0.2, 260, 'leafRfern'),
    'Plant_1': ('nettle_plant', [4, 5, 0, 1], 6, 0.24, 2.3, 0.85, 1600, 'leafRnettle'),
    'Plant_1_Big': ('fern_02', [1, 3], 2, 0.45, 1.0, 0.4, 1500, 'leafRfern'),
    'Plant_7_Big': ('weed_plant_02', [0, 1, 3], 3, 0.22, 1.7, 1.1, 1500, 'leafRweed'),
    'Plant_7': ('shrub_sorrel_01', [1, 2, 4, 5, 6], 9, 0.26, 2.2, 1.2, 1300, 'leafRsorrel'),
    'Clover_1': ('shrub_sorrel_01', [1, 2, 4, 5], 8, 0.2, 2.0, 0.5, 1100, 'leafRsorrel'),
    'Flower_3_Group': ('celandine_01', [2, 3], 2, 0.16, 1.5, 0.34, 2600, 'leafRcel'),
    'Flower_3_Single': ('celandine_01', [0, 1, 4], 2, 0.12, 1.4, 0.4, 1000, 'leafRcel'),
    'Flower_4_Single': ('dandelion_01', [2, 3], 1, 0, 1.6, 0.32, 1300, 'leafRdand'),
    'Grass_Wispy_Short': ('grass_medium_01', [3, 4, 5], 5, 0.16, 1.7, 1.3, 1300, 'leafRgrass'),
    'Grass_Common_Tall': ('grass_medium_01', [3, 4, 5], 6, 0.2, 2.1, 1.0, 1500, 'leafRgrass'),
    'Grass_Common_Short': ('grass_medium_01', [1, 2, 8], 3, 0.18, 1.5, 0.9, 1300, 'leafRgrass'),
    'RMoon': ('flower_heliophila', [2, 1], 3, 0.16, 2.3, 1, 3600, 'leafRmoon'),
    'RBranch': ('dry_branches_medium_01', [0, 1, 2], 3, 0.3, 1.1, 1, 900, 'barkRdry'),
    'RLog': ('dead_tree_trunk', [0], 1, 0, 1.5, 1, 2600, 'barkRlog'),
    'RStump': ('tree_stump_01', [0], 1, 0, 0.75, 1, 2200, 'barkRstump'),
    'RDebris': ('bark_debris_01', [0, 1, 2, 3], 5, 0.35, 0.8, 1, 700, 'barkRdeb'),
}


def plants():
    src, models, todo = {}, {}, []
    for name, (s, picks, n, spread, grow, sc, tris, key) in PLANTS.items():
        if s not in src:
            src[s] = load(s)
        P, N, U, I, m = [], [], [], [], 0
        for i in range(n):
            q = src[s][picks[i % len(picks)]]
            a, r = R.random() * 6.283, spread * np.sqrt(R.random()) if n > 1 else 0
            c, sn = np.cos(a), np.sin(a)
            Q = np.array([[c, 0, sn], [0, 1, 0], [-sn, 0, c]])
            b = R.random() * 6.283
            P.append((q['pos'] @ Q.T) * grow * (0.8 + 0.4 * R.random()) + np.array([np.cos(b) * r, 0, np.sin(b) * r]) * grow)
            N.append(q['nor'] @ Q.T); U.append(q['uv']); I.append(q['idx'].astype(np.int64) + m)
            m += len(q['pos'])
        todo.append((name, key, sc, np.concatenate(P), np.concatenate(N), np.concatenate(U), np.concatenate(I), tris))
    res = simplify([(p, u, i, t) for _, _, _, p, _, u, i, t in todo])
    for (name, key, sc, p, nn, u, _, _), ix in zip(todo, res):
        p, nn, u, ix = compact(p, nn, u, ix)
        y = p[:, 1] / max(p[:, 1].max(), 0.05)
        if key.startswith('leaf'):
            nn = nn * np.sign(nn[:, 1:2] + 1e-6) * 0.5 + np.array([0, 0.7, 0])
            c = 0.5 + 0.5 * np.clip(y * 1.5, 0, 1)
        else:
            c = np.full(len(p), 0.92)
        models[name] = {key: [p / sc, nn, u - np.floor(u.min(0)) if u.min() < 0 else u, np.repeat(c[:, None], 3, 1), ix]}
        print(name, len(ix) // 3, 'h', round(p[:, 1].max(), 2), 'w', round(np.ptp(p[:, 0]), 2))
    glbw.write(os.path.join(OUT, 'plants.glb'), models)
    for s, key in {v[0]: v[7] for v in PLANTS.values()}.items():
        d = Image.open(f'{SRC}/{s}/' + src[s][0]['map']).convert('RGB')
        f = f'{SRC}/{s}/Alpha.png'
        if key.startswith('leaf') and os.path.exists(f):
            a = Image.open(f).convert('L').resize(d.size)
            save_alpha(np.dstack([np.asarray(d), np.asarray(a)]), f'{OUT}/{key}.webp', 82)
        else:
            d.save(f'{OUT}/{key}.webp', quality=80)
    tree_tex()


def tree_tex():
    """나무 줄기·잎 질감(2K 원본 → 1K 줄기, 2K 잎)"""
    T = f'{SRC}/fir_tree_01/textures/fir_tree_01_'
    f = f'{SRC}/fir_sapling_medium/textures/fir_sapling_medium_branches'
    Image.open(f + '_diff_1k.jpg').convert('RGB').save(f'{OUT}/barksap.webp', quality=80)
    Image.open(f + '_nor_gl_1k.jpg').convert('RGB').save(f'{OUT}/barksapN.webp', quality=82)
    jobs = {'barkfirA': T + 'trunk_a', 'barkLfir': T + 'bark',
            'barkisle': f'{SRC}/island_tree_01/textures/island_tree_01', 'barkLisle': f'{SRC}/island_tree_01/textures/island_tree_01_branches',
            'barkjaca': f'{SRC}/jacaranda_tree/textures/jacaranda_tree_trunk', 'barkisl2': f'{SRC}/island_tree_02/textures/island_tree_02'}
    for k, f in jobs.items():
        big = 2048 if not k.startswith('barkL') else 1024
        Image.open(f + '_diff_2k.jpg').convert('RGB').resize((big, big)).save(f'{OUT}/{k}.webp', quality=80)
        Image.open(f + '_nor_gl_2k.jpg').convert('RGB').resize((1024, 1024)).save(f'{OUT}/{k}N.webp', quality=82)
    for k, s in dict(isle='island_tree_01', isl2='island_tree_02', jaca='jacaranda_tree').items():
        d = Image.open(f'{SRC}/{s}/textures/{s}_leaves_diff_2k.jpg').convert('RGB')
        a = Image.open(f'{SRC}/{s}/leaves_alpha.png').convert('L').resize(d.size)
        d, a = d.resize((1024, 1024), 3), a.resize((1024, 1024), 3)
        save_alpha(np.dstack([np.asarray(d), np.asarray(a)]), f'{OUT}/leaf{k}.webp', 85)


def ground():
    os.makedirs(f'{OUT}/ter', exist_ok=True)
    for name, s in dict(grass='forrest_ground_01', litter='forest_leaves_04', dirt='forest_ground_04', sand='dense_sand').items():
        g = lambda k, m='L': Image.open(f'{SRC}/{s}/{k}.jpg').convert(m)
        g('Diffuse', 'RGB').save(f'{OUT}/ter/{name}_c.webp', quality=86)
        g('nor_gl', 'RGB').save(f'{OUT}/ter/{name}_n.webp', quality=84)
        h = np.asarray(g('Displacement'), np.float32)
        lo, hi = np.percentile(h, [1, 99])
        h = ((h - lo) / (hi - lo + 1e-6)).clip(0, 1) * 255
        Image.merge('RGB', [g('AO'), g('Rough'), Image.fromarray(h.astype(np.uint8))]).save(f'{OUT}/ter/{name}_o.webp', quality=80)
        print(name, np.asarray(g('Diffuse', 'RGB')).mean((0, 1)).round())


if __name__ == '__main__':
    w = sys.argv[1:] or ['plants', 'ground']
    if 'plants' in w:
        plants()
    if 'ground' in w:
        ground()
