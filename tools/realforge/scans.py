"""바위·마을 소품 스캔(Poly Haven, CC0)과 건물 벽·지붕 질감 → client/assets/real/{scans.glb,rocks.glb,ter/}.

  python3 tools/realforge/scans.py [scans|rocks|ter]
원본 uv를 그대로 두고 meshoptimizer로 삼각형만 줄여, 원본의 색·법선·거칠기 그림을 그대로 쓴다.
소품은 바닥 가운데가 원점이고, fit에 적은 크기(m)로 맞춘다(예전 소품과 바꿔 끼울 때 자리가 맞게).
"""
import os, re, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from phgltf import load, SRC
from forge import simplify, compact, OUT
import glbw

# 이름: (원본, 조각 번호(None=모두), 삼각형 목표, fit=(축, 크기) 또는 배율, 돌리기(y축, 도))
SCANS = {
    'barrel': ('wine_barrel_01', None, 2600, ('y', 0.86), 0),
    'crate': ('wooden_military_crate', [0, 1, 2], 2600, 'cube', 0),
    'box': ('wooden_crate_01', None, 2200, ('x', 0.83), 0),
    'chest': ('treasure_chest', None, 6000, ('x', 0.98), 0),
    'basket': ('wicker_basket_01', None, 2600, ('x', 0.4), 0),
    'basket_tall': ('wicker_basket_02', [0], 2200, ('y', 0.42), 0),
    'bucket': ('wooden_bucket_01', None, 1600, ('y', 0.42), 0),
    'tub': ('wooden_bucket_02', None, 2000, ('y', 0.42), 0),
    'lantern': ('wooden_lantern_01', [0, 2, 4], 2600, ('y', 0.42), 0),
    'picnic': ('wooden_picnic_table', None, 3000, ('z', 2.6), 0),
    'table': ('WoodenTable_01', None, 952, ('x', 1.8), 0),
    'stool': ('wooden_stool_01', None, 1800, ('y', 0.46), 0),
    'bench': ('painted_wooden_bench', None, 630, ('x', 1.5), 0),
    'firepit': ('stone_fire_pit', None, 3000, ('x', 1.55), 0),
    'ladder': ('wooden_ladder', [1], 1600, ('y', 1.7), 0),
    'hammer': ('cross_pein_hammer', None, 900, ('y', 0.36), 0),
    'axe': ('wooden_axe', None, 1200, ('y', 0.66), 0),
    'axe2': ('wooden_axe_02', None, 1200, ('y', 0.72), 0),
    'pick': ('picke_dirty_01', None, 1500, ('y', 1.0), 0),
    'spade': ('rusted_spade_01', None, 1500, ('y', 1.1), 0),
    'saw': ('handsaw_wood', None, 900, ('z', 0.6), 0),
    'shield': ('kite_shield', None, 2600, ('y', 1.1), 0),
    'pot_brass': ('brass_pot_01', None, 1400, ('y', 0.29), 0),
    'pot_clay': ('ceramic_pot', None, 1300, ('y', 0.37), 0),
    'spinwheel': ('spinning_wheel_01', None, 9000, ('y', 1.1), 0),
    'bowl': ('wooden_bowl_01', None, 900, ('x', 0.31), 0),
    'onion': ('yellow_onion', None, 150, ('y', 0.1), 0),
    'pear': ('food_pears_asian_01', [0], 150, ('y', 0.1), 0),
    'potato': ('sweet_potato', None, 120, ('y', 0.13), 0),
    'chair': ('painted_wooden_chair_02', None, 1500, ('y', 0.9), 0),
    'shelf': ('wooden_bookshelf_worn', None, 2200, ('x', 1.4), 0),
    'books': ('book_encyclopedia_set_01', None, 2400, ('x', 0.5), 0),
    'bed': ('GothicBed_01', None, 7000, ('z', 2.1), 0),
    'planter': ('planter_box_01', None, 1200, ('x', 0.92), 0),
    'flowerpot': ('planter_pot_clay', None, 700, ('y', 0.26), 0),
    'candle': ('wooden_candlestick', None, 1000, ('y', 0.26), 0),
    'broom': ('wooden_broom', None, 900, ('y', 1.35), 0),
    'desk': ('wooden_table_02', None, 700, ('x', 1.4), 0),
    'stump_a': ('tree_stump_01', None, 3000, ('x', 1.5), 0),
    'stump_b': ('tree_stump_02', None, 3000, ('x', 1.5), 0),
    'drift_a': ('dead_tree_trunk_02', None, 4200, ('x', 2.7), 0),
    'drift_b': ('dead_quiver_trunk', None, 2200, ('y', 1.8), 0),
    'apple': ('food_apple_01', None, 140, ('x', 0.085), 0),
}
ROCKS = {
    'boulder_a': ('boulder_01', 0, 5000), 'boulder_b': ('namaqualand_boulder_04', 0, 5000), 'rock_a': ('rock_07', 0, 900), 'rock_b': ('rock_09', 0, 1600),
    'stone_a': ('stone_01', 0, 1400), 'moss_a': ('rock_moss_set_01', 0, 4200), 'moss_b': ('rock_moss_set_01', 4, 4200), 'moss_c': ('rock_moss_set_01', 2, 1000),
    'face_a': ('rock_face_01', 0, 6000), 'face_b': ('rock_face_02', 0, 6000), 'coast_a': ('coast_rocks_05', 0, 6000),
    'peb_a': ('rock_07', 0, 260), 'peb_b': ('rock_moss_set_01', 3, 260), 'peb_c': ('stone_01', 0, 260),
    # 숲의 큰 바위(예전 절차 바위 자리)
    'crag_a': ('rock_moss_set_01', 0, 5000), 'crag_b': ('rock_moss_set_01', 1, 5000), 'crag_c': ('rock_moss_set_01', 5, 5000), 'crag_d': ('namaqualand_boulder_04', 0, 5000),
}
# 먼 바위(이름_far): 큰 바위는 멀리서 가벼운 판으로 바꿔 그린다
for _k, _v in list(ROCKS.items()):
    if _v[2] >= 1000:
        ROCKS[_k + '_far'] = (_v[0], _v[1], max(260, _v[2] // 10))
TER = dict(planks='weathered_brown_planks', vk_plaster='white_plaster_rough_01', vk_stone='stone_wall', vk_roof='clay_roof_tiles_03', shingle='roof_slates_02',
           barkDark='bark_willow_02', rock='rock_boulder_dry', hessian='hessian_230', linen='rough_linen', leather='brown_leather', straw='thatch_roof_angled')


def turn(q):
    """노드 회전(쿼터니언)·이동까지 적용한 자리와 법선"""
    p, n = q['pos'].astype(np.float64), q['nor'].astype(np.float64)
    if q['rot']:
        x, y, z, w = q['rot']
        R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                      [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        p, n = p @ R.T, n @ R.T
    return p + np.array(q['tr'] or [0, 0, 0]), n


def maps(src, q, name, big):
    """색·법선·(AO,거칠기,금속) 세 장"""
    d = f'{SRC}/{src}/'
    s = 2048 if big else 1024
    c = Image.open(d + q['map']).convert('RGB').resize((s, s), 3)
    al = [f for f in os.listdir(d) if f.lower().endswith('alpha.png')]
    c.save(f'{OUT}/{name}.webp', quality=84)
    nm = Image.open(d + q['nmap']).convert('RGB') if q['nmap'] else Image.new('RGB', (64, 64), (128, 128, 255))
    nm.resize((1024, 1024), 3).save(f'{OUT}/{name}N.webp', quality=84)
    arm = re.sub('_diff_', '_arm_', q['map'])
    if os.path.exists(d + arm):
        o = Image.open(d + arm).convert('RGB')
    else:  # 거칠기만 있는 원본: 그늘 1, 금속 0으로 채운다
        f = d + re.sub('_diff_', '_rough_', q['map'])
        r = Image.open(f).convert('L') if os.path.exists(f) else Image.new('L', (1024, 1024), 215)
        o = Image.merge('RGB', [Image.new('L', r.size, 255), r, Image.new('L', r.size, 0)])
    o.resize((1024, 1024), 3).save(f'{OUT}/{name}O.webp', quality=78)
    return bool(al)


def build(spec, out, prefix, rock):
    src, todo = {}, []
    for name, v in spec.items():
        s = v[0]
        if s not in src:
            src[s] = load(s)
        qs = src[s] if v[1] is None else [src[s][i] for i in ([v[1]] if isinstance(v[1], int) else v[1])]
        qs = [q for q in qs if 'glass' not in q['mat'].lower()]
        by = {}
        for q in qs:
            p, n = turn(q) if not rock else (q['pos'].astype(np.float64), q['nor'].astype(np.float64))
            by.setdefault(q['map'], []).append((p, n, q['uv'].astype(np.float64), q['idx'], q))
        allp = np.concatenate([a[0] for l in by.values() for a in l])
        lo, hi = allp.min(0), allp.max(0)
        c = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
        tot = sum(len(a[3]) for l in by.values() for a in l) / 3
        for m, l in by.items():
            o, P, N, U, I = 0, [], [], [], []
            for p, n, u, i, q in l:
                P.append(p); N.append(n); U.append(u); I.append(i + o); o += len(p)
            I = np.concatenate(I)
            todo.append((name, m, l[0][4], np.concatenate(P) - c, np.concatenate(N), np.concatenate(U), I, v[2] * len(I) / 3 / tot, hi - lo))
    res = simplify([(p, u, i, t) for _, _, _, p, _, u, i, t, _ in todo])
    models, tex = {}, {}
    for (name, m, q, p, n, u, _, _, ext), ix in zip(todo, res):
        v = spec[name]
        p, n, u, ix = compact(p, n, u, ix)
        if rock:
            f = np.full(3, 2 / max(ext[0], ext[2]))
        elif v[3] == 'cube':
            f = 1.0 / ext
        else:
            f = np.full(3, v[3][1] / ext['xyz'.index(v[3][0])])
        p = p * f
        n = n / f
        base = re.sub(r'_diff_\w+$', '', os.path.splitext(os.path.basename(m))[0])
        key = f'{prefix}{base}'
        tex.setdefault(key, (v[0], q))
        models.setdefault(name, {})[key] = [p, n, u, np.ones((len(p), 3)), ix]
    for k, (s, q) in tex.items():
        maps(s, q, k, rock)
    glbw.write(os.path.join(OUT, out), models)
    for n, m in models.items():
        print(n, {k: len(v[4]) // 3 for k, v in m.items()})
    print(out, os.path.getsize(os.path.join(OUT, out)) // 1024, 'KB', sorted(tex))


def ter():
    for name, s in TER.items():
        g = lambda k, m='L': Image.open(f'{SRC}/{s}/{k}.jpg').convert(m)
        d = g('Diffuse', 'RGB')
        if name == 'linen':
            d = d.convert('L').convert('RGB')  # 게임에서 여러 색으로 물들인다
        d.save(f'{OUT}/ter/{name}_c.webp', quality=84)
        g('nor_gl', 'RGB').save(f'{OUT}/ter/{name}_n.webp', quality=82)
        h = np.asarray(g('Displacement'), np.float32)
        lo, hi = np.percentile(h, [1, 99])
        ao = g('AO') if os.path.exists(f'{SRC}/{s}/AO.jpg') else Image.new('L', d.size, 255)
        Image.merge('RGB', [ao, g('Rough'), Image.fromarray((((h - lo) / (hi - lo + 1e-6)).clip(0, 1) * 255).astype(np.uint8))]).save(f'{OUT}/ter/{name}_o.webp', quality=78)
        print(name, s, np.asarray(d).mean((0, 1)).round())


if __name__ == '__main__':
    w = sys.argv[1:] or ['scans', 'rocks', 'ter']
    if 'scans' in w:
        build(SCANS, 'scans.glb', 'rp_', False)
    if 'rocks' in w:
        build(ROCKS, 'rocks.glb', 'rkr_', True)
    if 'ter' in w:
        ter()
