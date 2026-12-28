"""엔비디아 SimReady 소품(CC BY 4.0) → client/assets/real/{nvprops.glb, rp_nvprops.webp·N·O}.

  python3 tools/realforge/nvprops.py [fetch|bake]     (둘 다 하려면 인자 없이)
원본: https://huggingface.co/datasets/nvidia/simready-assets (NVIDIA, CC BY 4.0). 출처 표시는 게임 설정 창과 README에 있다.
USD를 읽어 meshoptimizer로 줄이고, 모형 서른 개의 그림을 4096 한 장에 모은다. 재질이 하나라 건물마다 그리기가 한 번만 는다.
필요: pip install usd-core numpy Pillow, REAL_NODE(기본 /tmp/lab)에 meshoptimizer.
로그인 없이 받으므로 허깅페이스가 429를 주면 쉬었다 다시 받는다.
"""
import glob, os, subprocess, sys, time, json, urllib.parse
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

SRC = os.environ.get('NV_SRC', '/tmp/lab/nv')
HF = 'https://huggingface.co'
SET = 'nvidia/simready-assets'
ATLAS, CELL = 4096, 256
# 이름: (원본, 삼각형 목표, 그림 칸 크기). 크기는 원본의 실제 치수(m)를 그대로 쓴다
PROPS = {
    'nv_bottle': ('container_bottle_clay_a01', 900, 512),
    'nv_pan': ('cookware_pan_aged_b01', 1100, 512),
    'nv_potclay': ('cookware_pot_clay_a01', 1000, 512),
    'nv_potcopper': ('cookware_pot_copper_c01', 2200, 1024),
    'nv_candle': ('decor_candle_e01', 700, 512),
    'nv_oregano': ('decor_plant_oregano_bunch_dried_a01', 4500, 512),
    'nv_rosemary': ('decor_plant_rosemary_bunch_dried_a01', 5000, 512),
    'nv_bowl': ('dishware_bowl_decor_old_a01', 700, 512),
    'nv_cbowl': ('dishware_bowl_copper_large_a01', 1800, 512),
    'nv_pitcher': ('dishware_milkPitcher_ceramic_old_a01', 1200, 512),
    'nv_plate': ('dishware_teaset_plate_ceramic_old_a01', 600, 512),
    'nv_mug': ('dishware_teaset_mug_ceramic_old_a01', 900, 512),
    'nv_cheese': ('food_dairy_cheese_i01', 500, 512),
    'nv_sausage': ('food_sausage_cured_a01', 1400, 512),
    'nv_trout': ('food_fish_rainbowTrout_a01', 1500, 1024),
    'nv_rye': ('food_prepared_bread_darkRye_a01', 1200, 512),
    'nv_loaf': ('food_prepared_bread_farmerSourdough_a01', 1500, 1024),
    'nv_batard': ('food_prepared_bread_sourdoughBatard_a01', 1100, 512),
    'nv_carrot': ('food_produce_freshCarrot_a01', 500, 512),
    'nv_garlic': ('food_produce_garlic_bulb_a01', 500, 512),
    'nv_mushroom': ('food_produce_mushroom_a01', 600, 512),
    'nv_squash': ('food_produce_squash_a01', 900, 512),
    'nv_apple': ('food_produce_apple_redDelicous_a01', 400, 512),
    'nv_bench': ('furniture_bench_woodenSmall_a01', 1200, 1024),
    'nv_stool': ('furniture_stool_woodenOld_b01', 4000, 1024),
    'nv_jug': ('kitchenware_jug_c01', 1100, 512),
    'nv_crate': ('storage_crate_wooden_a01', 2200, 1024),
    'nv_board': ('utensil_cuttingBoard_wooden_a01', 500, 512),
    'nv_ladle': ('utensil_ladle_wooden_a01', 600, 512),
    'nv_rack': ('utensil_set_wooden_a01', 2600, 1024),
}


def get(url, out):
    for k in range(8):
        r = subprocess.run(['curl', '-sSL', '-o', out, '-w', '%{http_code}', url], capture_output=True, text=True).stdout
        if r == '200':
            return
        if os.path.exists(out):
            os.remove(out)
        time.sleep(15 if r == '429' else 2 * (k + 1))
    raise SystemExit(f'못 받음 {url} ({r})')


def fetch():
    os.makedirs(SRC, exist_ok=True)
    for name, (a, _, _) in PROPS.items():
        if os.path.exists(f'{SRC}/{a}/.done'):
            continue
        os.makedirs(f'{SRC}/{a}', exist_ok=True)
        get(f'{HF}/api/datasets/{SET}/tree/main/{a}?recursive=true', f'{SRC}/{a}/tree.json')
        for f in json.load(open(f'{SRC}/{a}/tree.json')):
            p = f['path']
            if f['type'] != 'file' or p.endswith('.mdl') or any(s in p for s in ('source_assets', '.thumbs', 'runnables', '/.simready', '/.metadata/')) and not p.endswith('LICENSE.txt'):
                continue
            os.makedirs(os.path.dirname(f'{SRC}/{p}'), exist_ok=True)
            get(f'{HF}/datasets/{SET}/resolve/main/' + urllib.parse.quote(p), f'{SRC}/{p}')
        assert json.load(open(f'{SRC}/{a}/com.nvidia.simready.packaging.json'))['license'] == 'CC-BY-4.0', a
        open(f'{SRC}/{a}/.done', 'w').close()
        print('받음', a, flush=True)


def load(a):
    """USD 한 개 → {재질 이름: (자리, 법선, uv, 색인, 그림)}. 자리는 m, y가 위"""
    from pxr import Usd, UsdGeom, UsdShade
    d = f'{SRC}/{a}/simready_usd'
    st = Usd.Stage.Open(sorted(glob.glob(d + '/sm_*.usd*'))[0])
    mpu, zup, xc = UsdGeom.GetStageMetersPerUnit(st), UsdGeom.GetStageUpAxis(st) == 'Z', UsdGeom.XformCache()

    def look(mat):
        t = {}
        for p in Usd.PrimRange(mat.GetPrim(), Usd.TraverseInstanceProxies()) if mat else []:
            for at in p.GetAttributes():
                v, k = at.Get(), at.GetBaseName()
                if type(v).__name__ == 'AssetPath' and v.path.lower().endswith('.png'):
                    f = f'{d}/Textures/{os.path.basename(v.path)}'
                    if os.path.exists(f):
                        t[k] = f
                elif v is not None and k in ('diffuse_color_constant', 'diffuse_tint', 'reflection_roughness_constant', 'metallic_constant'):
                    t[k] = v
        return t
    out = {}
    for p in Usd.PrimRange(st.GetPseudoRoot(), Usd.TraverseInstanceProxies()):
        if not p.IsA(UsdGeom.Mesh):
            continue
        m = UsdGeom.Mesh(p)
        if m.ComputePurpose() == 'guide' or m.ComputeVisibility() == 'invisible':
            continue
        P, c, ix = (np.array(g().Get()) for g in (m.GetPointsAttr, m.GetFaceVertexCountsAttr, m.GetFaceVertexIndicesAttr))
        M = np.array(xc.GetLocalToWorldTransform(p))
        P = (P @ M[:3, :3] + M[3, :3]) * mpu
        if zup:
            P = P[:, [0, 2, 1]] * [1, 1, -1]
        pv = UsdGeom.PrimvarsAPI(p).GetPrimvar('st')
        uv = np.array(pv.ComputeFlattened(), np.float64)
        if len(uv) != len(ix):
            uv = uv[ix]
        s0 = np.r_[0, np.cumsum(c)[:-1]]
        T, F = [], []
        for k in np.unique(c):
            f = np.where(c == k)[0]
            for j in range(1, k - 1):
                T.append(np.stack([s0[f], s0[f] + j, s0[f] + j + 1], 1))
                F.append(f)
        T, F = np.concatenate(T), np.concatenate(F)
        if m.GetOrientationAttr().Get() == 'leftHanded':
            T = T[:, ::-1]
        # 법선: 자리마다 평균하되 꺾인 모서리는 살린다
        a3 = P[ix[T]]
        fn = np.cross(a3[:, 1] - a3[:, 0], a3[:, 2] - a3[:, 0])
        _, w = np.unique(np.round(P, 6), axis=0, return_inverse=True)
        w = w.ravel()
        N = np.zeros((w.max() + 1, 3))
        for j in range(3):
            np.add.at(N, w[ix[T[:, j]]], fn)
        nn = N[w[ix[T]]].reshape(-1, 3)
        fl = np.repeat(fn / (np.linalg.norm(fn, axis=1, keepdims=True) + 1e-20), 3, 0)
        nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-20
        nn = np.where((nn * fl).sum(1, keepdims=True) < 0.6, fl, nn)
        subs = [(np.isin(F, np.array(g.GetIndicesAttr().Get())), UsdShade.MaterialBindingAPI(g.GetPrim())) for g in UsdGeom.Subset.GetAllGeomSubsets(m)]
        for sel, b in subs or [(np.ones(len(F), bool), UsdShade.MaterialBindingAPI(p))]:
            mat = b.ComputeBoundMaterial()[0]
            t = T[sel].ravel()
            if not len(t):
                continue
            key = mat.GetPrim().GetName() if mat else 'none'
            e = out.setdefault(key, [[], [], [], look(mat)])
            e[0].append(P[ix[t]]); e[1].append(nn.reshape(-1, 3, 3)[sel].reshape(-1, 3)); e[2].append(uv[t])
    res = {}
    for k, (P, N, U, t) in out.items():
        P, N, U = map(np.concatenate, (P, N, U))
        U = U * [1, -1] + [0, 1]
        # 칸 밖으로 나간 uv는 삼각형째 정수만큼 옮긴다
        tri = U.reshape(-1, 3, 2)
        tri = tri - np.floor(tri.mean(1, keepdims=True))
        over = max(0, -tri.min(), tri.max() - 1)
        U = tri.reshape(-1, 2)
        k8 = np.round(np.concatenate([P * 2e5, N * 50, U * 8192], 1)).astype(np.int64)
        _, first, inv = np.unique(k8, axis=0, return_index=True, return_inverse=True)
        res[k] = (P[first], N[first], U[first], inv.ravel(), t, over)
    return res


def bake():
    import glbw
    from forge import OUT, TMP, simplify, compact
    os.makedirs(TMP, exist_ok=True)
    todo = []
    for name, (a, want, size) in PROPS.items():
        r = load(a)
        allp = np.concatenate([v[0] for v in r.values()])
        lo, hi = allp.min(0), allp.max(0)
        c = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
        tot = sum(len(v[3]) for v in r.values()) / 3
        area = {k: np.linalg.norm(np.cross(v[0][v[3][1::3]] - v[0][v[3][::3]], v[0][v[3][2::3]] - v[0][v[3][::3]]), axis=1).sum() for k, v in r.items()}
        main = max(area, key=area.get)  # 넓은 재질만 제 크기, 심지·끈 같은 곁 재질은 작은 칸
        for k, (p, n, u, i, t, over) in r.items():
            textured = 'diffuse_texture' in t
            todo.append([name, p - c, n, u, i, max(60, want * len(i) / 3 / tot), t, size if textured and k == main else CELL])
            print(f'{name:14s} {k:34s} {len(i) // 3:7d} 크기 {np.round(hi - lo, 3)} uv넘침 {over:.2f}', '' if textured else {a: str(b) for a, b in t.items()})
    cells = sorted(range(len(todo)), key=lambda q: -todo[q][7])
    grid = np.zeros((ATLAS // CELL,) * 2, bool)
    img = [Image.new('RGB', (ATLAS, ATLAS), c) for c in ((90, 80, 70), (128, 128, 255), (255, 200, 0))]
    at = {}
    for q in cells:
        s, t = todo[q][7], todo[q][6]
        w = s // CELL
        y, x = next((y, x) for y in range(0, len(grid), w) for x in range(0, len(grid), w) if not grid[y:y + w, x:x + w].any())
        grid[y:y + w, x:x + w] = True
        at[q] = (x * CELL, y * CELL, s)
        g = lambda k: Image.open(t[k]).convert('RGB').resize((s, s), 3)
        tint = np.array(t.get('diffuse_tint', (1, 1, 1)))
        if 'diffuse_texture' in t:
            c = g('diffuse_texture')
            if tint.min() < 0.99:
                c = Image.fromarray((np.asarray(c) * tint ** (1 / 2.2)).clip(0, 255).astype(np.uint8))
        else:
            c = Image.new('RGB', (s, s), tuple(int(255 * v ** (1 / 2.2)) for v in t.get('diffuse_color_constant', (0.5, 0.5, 0.5))))
        img[0].paste(c, at[q][:2])
        if 'normalmap_texture' in t:
            img[1].paste(g('normalmap_texture'), at[q][:2])
        orm = g('ORM_texture') if 'ORM_texture' in t else Image.new('RGB', (s, s), (255, int(255 * t.get('reflection_roughness_constant', 0.6)), int(255 * t.get('metallic_constant', 0))))
        img[2].paste(orm, at[q][:2])
    print('칸', int(grid.sum()), '/', grid.size)
    res = simplify([(p, u, i, w) for _, p, _, u, i, w, _, _ in todo])
    models = {}
    for q, ix in enumerate(res):
        name, p, n, u, *_ = todo[q]
        p, n, u, ix = compact(p, n, u, ix)
        x, y, s = at[q]
        u = (u.clip(0.002, 0.998) * s + [x, y]) / ATLAS
        e = models.setdefault(name, {}).get('rp_nvprops')
        if e:
            ix = np.concatenate([e[4], ix + len(e[0])])
            p, n, u = (np.concatenate([a, b]) for a, b in zip(e[:3], (p, n, u)))
        models[name]['rp_nvprops'] = [p, n, u, np.ones((len(p), 3)), ix]
    img[0].save(f'{OUT}/rp_nvprops.webp', quality=86)
    img[1].resize((2048, 2048), 3).save(f'{OUT}/rp_nvpropsN.webp', quality=86)
    img[2].resize((2048, 2048), 3).save(f'{OUT}/rp_nvpropsO.webp', quality=80)
    glbw.write(f'{OUT}/nvprops.glb', models)
    for n, m in models.items():
        print(n, len(m['rp_nvprops'][4]) // 3, end='  ')
    print()
    for f in ('nvprops.glb', 'rp_nvprops.webp', 'rp_nvpropsN.webp', 'rp_nvpropsO.webp'):
        print(f, os.path.getsize(f'{OUT}/{f}') // 1024, 'KB')


if __name__ == '__main__':
    w = sys.argv[1:] or ['fetch', 'bake']
    if 'fetch' in w:
        fetch()
    if 'bake' in w:
        bake()
