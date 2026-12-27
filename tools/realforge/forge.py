"""실사 스캔 나무(Poly Haven, CC0)를 게임용 세 단계로 줄인다. 실사 숲 시험(?real=1)용.

  python3 tools/realforge/forge.py [이름…]      (자료: REAL_SRC, three·meshoptimizer: REAL_NODE의 node_modules)

- 잎: 스캔의 잎 조각(이어진 섬)마다 UV→자리 맞춤으로 판 한 장(삼각형 2개)을 놓는다. 잎 윤곽은 알파가 그린다.
- 잎 덩어리: 잎 조각을 K개로 묶고, 본보기 덩어리를 앞·옆 두 방향에서 찍어(bake.html) 엇갈린 판 두 장으로 놓는다.
- 줄기: meshoptimizer로 줄인다.
"""
import json, os, subprocess, sys, asyncio, base64
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from phgltf import load, SRC
import glbw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'client', 'assets', 'real')
TMP = os.environ.get('REAL_TMP', '/tmp/realforge')
NODE = os.environ.get('REAL_NODE', '/tmp/lab')
os.makedirs(OUT, exist_ok=True)
os.makedirs(TMP, exist_ok=True)

# h: 줄인 모형의 키(게임 자리 목록이 옛 모형 키에 맞춰져 있다). leafq: 가까운 판을 잎 한 장씩으로 만들 비율(0이면 덩어리 판)
TREES = {
    'RFirA': dict(src='fir_tree_01', mesh=0, sp='fir', h=11.0, leafq=0, k=(1500, 520, 150), trunk=(9000, 2600, 500), limb=(7000, 2500, 0), size=1.0),
    'RFirB': dict(src='fir_tree_01', mesh=1, sp='fir', h=8.6, leafq=0, k=(1100, 400, 120), trunk=(8000, 2300, 420), limb=(4500, 1800, 0), size=1.0),
    'RSapA': dict(src='fir_sapling_medium', mesh=0, sp='sap', h=8.7, leafq=0, k=(1300, 460, 130), trunk=(7000, 2400, 420), limb=(0, 0, 0), size=1.0),
    'RSapB': dict(src='fir_sapling_medium', mesh=1, sp='sap', h=7.7, leafq=0, k=(1000, 380, 110), trunk=(3700, 1800, 380), limb=(0, 0, 0), size=1.0),
    'RSapC': dict(src='fir_sapling_medium', mesh=2, sp='sap', h=6.4, leafq=0, k=(900, 340, 100), trunk=(3700, 1800, 360), limb=(0, 0, 0), size=1.0),
    'RFirC': dict(src='fir_tree_01', mesh=2, sp='fir', h=9.4, leafq=0, k=(520, 260, 90), trunk=(6000, 2000, 420), limb=(4500, 1800, 200), size=1.0),
    'RBroadA': dict(src='island_tree_01', mesh=0, sp='isle', h=8.6, leafq=0.62, leafs=1.2, k=(0, 1500, 320), trunk=(7000, 2200, 420), limb=(16000, 3500, 400), size=1.0),
    'RBroadB': dict(src='jacaranda_tree', mesh=0, sp='jaca', h=9.4, leafq=0.4, leafs=1.3, k=(0, 2200, 420), trunk=(9000, 2600, 500), limb=(14000, 3500, 400), size=1.0),
    'RBroadC': dict(src='island_tree_02', mesh=0, sp='isl2', h=8.0, leafq=0.8, leafs=1.15, k=(0, 1300, 290), trunk=(6000, 2000, 400), limb=(14000, 3300, 400), size=1.0),
}
RNG = np.random.default_rng(7)


def islands(idx, nv):
    t = idx.reshape(-1, 3)
    n = len(t)
    _, lab = connected_components(coo_matrix((np.ones(2 * n, np.int8), (np.r_[t[:, 0], t[:, 1]], np.r_[t[:, 1], t[:, 2]])), (nv, nv)), False)
    tl = lab[t[:, 0]]
    u, inv = np.unique(tl, return_inverse=True)
    return t, inv, len(u)


def seg_mean(v, lab, k):
    c = np.bincount(lab, minlength=k).astype(np.float64)
    return np.stack([np.bincount(lab, v[:, i], k) / np.maximum(c, 1) for i in range(v.shape[1])], 1), c


def leaf_quads(q, frac, grow, crown):
    """잎 조각마다 UV→자리 아핀 맞춤 → UV 네모 네 귀를 자리로. 안쪽보다 바깥 잎을 더 남긴다."""
    t, lab, k = islands(q['idx'], len(q['pos']))
    vi = t.reshape(-1)
    vl = np.repeat(lab, 3)
    P, U = q['pos'][vi].astype(np.float64), q['uv'][vi].astype(np.float64)
    mp, _ = seg_mean(P, vl, k)
    mu, _ = seg_mean(U, vl, k)
    dU, dP = U - mu[vl], P - mp[vl]
    A = np.stack([np.bincount(vl, dU[:, a] * dU[:, b], k) for a in (0, 1) for b in (0, 1)], 1).reshape(k, 2, 2)
    B = np.stack([np.bincount(vl, dU[:, a] * dP[:, b], k) for a in (0, 1) for b in range(3)], 1).reshape(k, 2, 3)
    A += np.eye(2) * 1e-10
    M = np.linalg.solve(A, B)
    lo = np.full((k, 2), 9.0)
    hi = np.full((k, 2), -9.0)
    np.minimum.at(lo, vl, U)
    np.maximum.at(hi, vl, U)
    keep = RNG.random(k) < frac * np.clip(0.55 + 0.75 * crown(mp), 0, 1.4)
    ok = keep & (np.ptp(np.stack([lo, hi]), 0).max(1) < 0.6)
    ii = np.where(ok)[0]
    cs = np.array([[0, 0], [1, 0], [1, 1], [0, 1]], np.float64)
    uv = lo[ii][:, None] + (hi - lo)[ii][:, None] * cs
    pos = mp[ii][:, None] + np.einsum('nij,njk->nik', uv - mu[ii][:, None], M[ii]) * grow
    n = np.cross(pos[:, 1] - pos[:, 0], pos[:, 3] - pos[:, 0])
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    return pos, uv, np.repeat(n[:, None], 4, 1)


def quads_idx(n):
    b = np.arange(n)[:, None] * 4
    return (b + np.array([[0, 1, 2, 0, 2, 3]])).reshape(-1)


def kmeans(x, k, it=8):
    s = x[RNG.choice(len(x), min(len(x), 60000), replace=False)]
    c = s[RNG.choice(len(s), k, replace=False)]
    for _ in range(it):
        l = cKDTree(c).query(s)[1]
        m, n = seg_mean(s, l, k)
        c = np.where(n[:, None] > 0, m, c)
    return cKDTree(c).query(x)[1], c


def frames(x, lab, k, axis):
    """덩어리마다 틀: u = 줄기에서 바깥쪽(긴 축 쪽으로 기울임), n = 가장 얇은 축, v = 나머지. 크기는 92번째 백분위"""
    c, cnt = seg_mean(x, lab, k)
    F = np.zeros((k, 3, 3))
    E = np.zeros((k, 3))
    order = np.argsort(lab, kind='stable')
    st = np.r_[0, np.cumsum(np.bincount(lab, minlength=k))]
    for i in range(k):
        p = x[order[st[i]:st[i + 1]]]
        if len(p) < 4:
            continue
        d = p - c[i]
        w, V = np.linalg.eigh(d.T @ d / len(p))
        out = c[i] - axis(c[i][1])
        out[1] = 0.12 * np.linalg.norm(out)
        out /= np.linalg.norm(out) + 1e-9
        n = V[:, 0]
        if n[1] < 0:
            n = -n
        L = V[:, 2] * np.sign(V[:, 2] @ out + 1e-9)
        u = L * 0.7 + out
        u -= n * (u @ n)
        u /= np.linalg.norm(u) + 1e-9
        v = np.cross(n, u)
        F[i] = u, v, n
        E[i] = np.percentile(np.abs(d @ F[i].T), 99, axis=0) + 0.02
    return c, F, E, cnt, order, st


def simplify(jobs):
    js = []
    for i, (pos, uv, idx, want) in enumerate(jobs):
        f = f'{TMP}/s{i}'
        pos.astype(np.float32).tofile(f + 'p')
        uv.astype(np.float32).tofile(f + 'u')
        idx.astype(np.uint32).tofile(f + 'i')
        js.append(dict(pos=f + 'p', uv=f + 'u', idx=f + 'i', ratio=min(1, want * 3 / max(1, len(idx))), out=f + 'o'))
    json.dump(js, open(f'{TMP}/jobs.json', 'w'))
    subprocess.run(['cp', os.path.join(HERE, 'simplify.mjs'), f'{NODE}/simplify.mjs'], check=True)
    subprocess.run(['node', f'{NODE}/simplify.mjs', f'{TMP}/jobs.json'], check=True)
    return [np.fromfile(j['out'], np.uint32).astype(np.int64) for j in js]


def compact(pos, nor, uv, idx):
    u, inv = np.unique(idx, return_inverse=True)
    return pos[u], nor[u], uv[u], inv


def main(names):
    models, bakes = {}, {}
    src_cache = {}
    for name in names:
        T = TREES[name]
        if T['src'] not in src_cache:
            src_cache.clear()
            src_cache[T['src']] = load(T['src'])
        parts = src_cache[T['src']]
        meshes = list(dict.fromkeys(q['mesh'] for q in parts))
        parts = [q for q in parts if q['mesh'] == meshes[T['mesh']]]
        leaf = next(q for q in parts if 'twig' in q['mat'] or 'leaves' in q['mat'])
        limb = next(q for q in parts if q['mat'].endswith('_bark') or 'branches' in q['mat'] and 'dead' not in q['mat'])
        dead = [q for q in parts if 'dead' in q['mat']]
        trunk = next((q for q in parts if q is not leaf and q is not limb and 'dead' not in q['mat']), limb)  # 어린 전나무는 줄기·가지가 한 덩이
        needle = T['sp'] in ('fir', 'sap')
        H = leaf['pos'][:, 1].max()
        s = T['h'] / H
        tp = trunk['pos']

        def axis(y, tp=tp):
            m = np.abs(tp[:, 1] - min(y, tp[:, 1].max() * 0.97)) < H * 0.05
            a = tp[m].mean(0) if m.any() else tp.mean(0)
            return np.array([a[0], y, a[2]])
        t, lab, k = islands(leaf['idx'], len(leaf['pos']))
        cen, _ = seg_mean(leaf['pos'][t].mean(1), lab, k)
        # 수관 바깥 정도(0 안쪽 ~ 1 겉): 높이 칸·방위 칸마다 반지름 95번째 백분위와 견준다
        yy = np.linspace(cen[:, 1].min(), cen[:, 1].max(), 14)
        ax = np.array([axis(y) for y in yy])
        def pol(p):
            a = np.stack([np.interp(p[:, 1], yy, ax[:, j]) for j in (0, 2)], 1)
            d = p[:, [0, 2]] - a
            return np.hypot(*d.T), ((np.arctan2(d[:, 1], d[:, 0]) / (2 * np.pi)) % 1 * 10).astype(int) % 10, np.clip(np.digitize(p[:, 1], yy) - 1, 0, 12)
        r, an, hb = pol(cen)
        G = np.zeros((13, 10))
        for i in range(13):
            for j in range(10):
                m = (hb == i) & (an == j)
                G[i, j] = np.percentile(r[m], 95) if m.sum() > 5 else 0
        G = np.maximum(G, G.max(1, keepdims=True) * 0.4 + 0.05)
        top = cen[:, 1].max()
        def crown(p):
            r, an, hb = pol(p)
            return np.clip(np.maximum(r / G[hb, an], 1 - (top - p[:, 1]) / (H * 0.12)), 0, 1.1)
        cc = np.array([0, np.average(cen[:, 1]), 0]) + axis(np.average(cen[:, 1])) * [1, 0, 1]
        def shade(pos, nor):
            # 법선은 수관 바깥쪽으로 기울이고, 안쪽 잎은 어둡게(꼭짓점 색)
            o = pos - cc
            o[..., 1] *= 0.6
            o /= np.linalg.norm(o, axis=-1, keepdims=True) + 1e-9
            flip = np.sign((nor * o).sum(-1, keepdims=True) + 1e-6)
            n = o * 0.62 + nor * flip * 0.38 + np.array([0, 0.18, 0])
            n /= np.linalg.norm(n, axis=-1, keepdims=True)
            c = crown(pos.reshape(-1, 3)).reshape(pos.shape[:-1])
            return n, (0.5 if needle else 0.38) + (0.5 if needle else 0.62) * np.clip(c, 0, 1) ** 1.5
        lt, ll, lk = islands(limb['idx'], len(limb['pos']))
        lcen, _ = seg_mean(limb['pos'][lt].mean(1), ll, lk)
        tcen = limb['pos'][lt].mean(1)
        ext = np.zeros(lk)
        for a in range(3):
            lo, hi = np.full(lk, 1e9), np.full(lk, -1e9)
            np.minimum.at(lo, ll, tcen[:, a]); np.maximum.at(hi, ll, tcen[:, a])
            ext = np.maximum(ext, hi - lo)
        lods = [dict(), dict(), dict()]
        jobs = []
        for li in range(3):
            jobs.append((trunk['pos'], trunk['uv'], trunk['idx'], T['trunk'][li]))
            w = T['limb'][li]
            # 굵고 긴 가지부터 남긴다
            o = np.argsort(-ext)
            c = np.cumsum(np.bincount(ll, minlength=lk)[o])
            nk = max(1, np.searchsorted(c, max(w, 1) * (3 if li == 0 else 5)))
            keep = np.zeros(lk, bool)
            keep[o[:nk]] = True
            jobs.append((limb['pos'], limb['uv'], lt[keep[ll]].reshape(-1), max(w, 1)))
        res = simplify(jobs)
        for li in range(3):
            for key, q, ix in (('bark' + T['sp'] + ('ABC'[T['mesh']] if T['sp'] == 'fir' else ''), trunk, res[li * 2]), ('barkL' + T['sp'], limb, res[li * 2 + 1])):
                if key.startswith('barkL') and (not T['limb'][li] or limb is trunk):
                    continue
                p, n, u, i = compact(q['pos'].astype(np.float64), q['nor'], q['uv'], ix)
                if key.startswith('barkL'):
                    c = 0.45 + 0.4 * np.clip(crown(p), 0, 1)
                else:
                    c = 1 - 0.35 * np.clip((p[:, 1] - H * 0.3) / (H * 0.4), 0, 1)
                lods[li][key] = [p * s, n, u, np.repeat(c[:, None], 3, 1), i]
        if dead and limb is not trunk:
            q = dead[0]
            for li in (0, 1):
                p, n, u, i = compact(q['pos'].astype(np.float64), q['nor'], q['uv'], q['idx'])
                a = lods[li]['barkL' + T['sp']]
                m = len(a[0])
                lods[li]['barkL' + T['sp']] = [np.r_[a[0], p * s], np.r_[a[1], n], np.r_[a[2], u], np.r_[a[3], np.full((len(p), 3), 0.7)], np.r_[a[4], i + m]]
        if T['leafq']:
            p, u, n = leaf_quads(leaf, T['leafq'], T['leafs'], crown)
            n, c = shade(p, n)
            c = c * (0.86 + 0.28 * RNG.random((len(p), 1)))
            lods[0]['leaf' + T['sp']] = [p.reshape(-1, 3) * s, n.reshape(-1, 3), u.reshape(-1, 2), np.repeat(c.reshape(-1, 1), 3, 1), quads_idx(len(p))]
        for li in range(3):
            K = T['k'][li]
            if not K:
                continue
            lab2, _ = kmeans(cen, K)
            c, F, E, cnt, order, st = frames(cen, lab2, K, axis)
            # 본보기: 잎이 많은 덩어리 가운데 크기가 중간인 것(묶음마다 결정적으로)
            sp = T['sp']
            slot = li if needle else li - 1
            ntile = [4, 2, 2][slot] if needle else 4
            bk = (sp, slot)
            if bk not in bakes:
                good = np.argsort(np.abs(np.log(E[:, 0] / np.median(E[:, 0]))) + np.abs(np.log(np.maximum(cnt, 1) / np.percentile(cnt, 70))))[:ntile * 6]
                pick = good[::6][:ntile]
                tw = cKDTree(c).query(tcen)
                B = []
                for g in pick:
                    ls = order[st[g]:st[g + 1]]
                    # 판이 네모로 보이지 않게 타원 밖 잎은 빼고, 자카란다처럼 빽빽한 잎은 솎아 하늘이 비치게 한다
                    e = ((cen[ls] - c[g]) @ F[g].T) / E[g]
                    ls = ls[((e ** 2).sum(1) < 0.95) & (RNG.random(len(ls)) < (0.3 if sp == 'jaca' else 1))]
                    m = np.zeros(k, bool); m[ls] = True
                    lt_ = t[m[lab]].reshape(-1)
                    bt_ = lt[(tw[1] == g) & (ext[ll] < H * 0.25)].reshape(-1)
                    B.append(dict(E=E[g] * 1.04, leaf=((leaf['pos'][lt_] - c[g]) @ F[g].T, leaf['uv'][lt_]), twig=((limb['pos'][bt_] - c[g]) @ F[g].T, limb['uv'][bt_])))
                bakes[bk] = dict(tiles=B, leaf=(T['src'], leaf['map']), twig=(T['src'], limb['map']))
            B = bakes[bk]
            pick = RNG.integers(0, len(B['tiles']), K)
            gd = cnt > 3
            P, U, N = [], [], []
            for i in np.where(gd)[0]:
                b = pick[i]
                u, v, n = F[i]
                a = E[i] * T['size'] * (1.14 if li else 1.08)
                flip = RNG.random() < 0.5
                for view, (w, m) in enumerate(((v * a[1], n), (n * max(a[2], a[1] * 0.3), v))):
                    P.append(c[i] + np.array([-u * a[0] - w, u * a[0] - w, u * a[0] + w, -u * a[0] + w]))
                    q = np.array([[0, 1], [1, 1], [1, 0], [0, 0]], float)
                    if flip:
                        q = q[[3, 2, 1, 0]]
                    U.append((b, view, q))
                    N.append(np.repeat(m[None], 4, 0))
            P, N = np.array(P), np.array(N)
            n, cc_ = shade(P, N)
            cc_ = cc_ * (0.86 + 0.28 * RNG.random((len(P), 1)))
            lods[li]['leafC' + sp] = [P.reshape(-1, 3) * s, n.reshape(-1, 3), (bk, U), np.repeat(cc_.reshape(-1, 1), 3, 1), quads_idx(len(P))]
        for li, suf in enumerate(('', '_mid', '_far')):
            models[name + suf] = lods[li]
            print(name + suf, {k: len(v[4]) // 3 for k, v in lods[li].items()}, 'sum', sum(len(v[4]) for v in lods[li].values()) // 3, flush=True)
    if 'RBroadC' in names:
        models['RBush'] = bush(models['RBroadC_mid'])
    rects = asyncio.run(bake(bakes))
    for m in models.values():
        for k, v in m.items():
            if isinstance(v[2], tuple):
                bk, U = v[2]
                uv = np.zeros((len(U), 4, 2))
                for i, (b, view, q) in enumerate(U):
                    x, y, w = rects[bk][b * 2 + view]
                    uv[i] = np.array([x, y]) + q * w
                v[2] = uv.reshape(-1, 2)
    # 어른 전나무는 A만 쓴다(B·C는 본보기 잎을 고르는 데만 거친다)
    models = {k: v for k, v in models.items() if not k.startswith(('RFirB', 'RFirC'))}
    glbw.write(os.path.join(OUT, 'trees.glb'), models)
    print('trees.glb', os.path.getsize(os.path.join(OUT, 'trees.glb')) // 1024, 'KB')


def bush(m):
    """덤불: 활엽수 중간 판의 수관만 키 1.5m로 눌러 땅에 앉힌다"""
    lf, lb = m['leafCisl2'], m['barkLisl2']
    lo, hi = lf[0][:, 1].min(), lf[0][:, 1].max()
    f = 1.75 / (hi - lo)
    out = {}
    for k, v in (('leafCisl2', lf), ('barkLisl2', lb)):
        p = v[0] * f
        p[:, 1] -= lo * f + 0.22
        p[:, [0, 2]] *= 0.82
        out[k] = [p, v[1], v[2], v[3], v[4]]
    n = len(out['leafCisl2'][4]) // 12
    keep = RNG.random(n) < 0.6
    out['leafCisl2'][4] = out['leafCisl2'][4].reshape(n, 12)[keep].reshape(-1)
    return out


async def bake(bakes):
    """본보기 덩어리를 앞·옆에서 찍어 묶음 그림(종마다 한 장)을 만든다"""
    from playwright.async_api import async_playwright
    subprocess.run(['cp', os.path.join(HERE, 'bake.html'), f'{NODE}/bake.html'], check=True)
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8771', '-d', NODE], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    # 자리: 전나무 2048(가까운 4본보기 512, 중간 2·먼 2는 512), 활엽수 1024(256 칸 16개)
    rects, atlas = {}, {}
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(args=['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], executable_path='/opt/pw-browsers/chromium')
            pg = await b.new_page()
            pg.on('pageerror', lambda e: print('E', e))
            await asyncio.sleep(1)
            await pg.goto('http://127.0.0.1:8771/bake.html')
            await pg.wait_for_function('window.ready')
            used = {}
            for (sp, slot), B in sorted(bakes.items()):
                size, cell = 2048, 512
                at = atlas.setdefault(sp, np.zeros((size, size, 4), np.uint8))
                rects[(sp, slot)] = []
                for t in B['tiles']:
                    for view in (0, 1):
                        i = used.get(sp, 0)
                        used[sp] = i + 1
                        x, y = i % (size // cell) * cell, i // (size // cell) * cell
                        enc = lambda a: base64.b64encode(np.asarray(a, np.float32).tobytes()).decode()
                        d = await pg.evaluate('(j)=>bake(j)', dict(E=list(map(float, t['E'])), view=view, size=cell, lp=enc(t['leaf'][0]), lu=enc(t['leaf'][1]), tp=enc(t['twig'][0]), tu=enc(t['twig'][1]),
                                              leaf='/a/%s/%s' % B['leaf'], twig='/a/%s/%s' % B['twig'], alpha='/a/%s/%s' % (B['leaf'][0], dict(fir='twig_alpha.png', sap='twigs_alpha.png').get(sp, 'leaves_alpha.png'))))
                        im = np.frombuffer(base64.b64decode(d), np.uint8).reshape(cell, cell, 4)
                        at[y:y + cell, x:x + cell] = im
                        pad = 1.5 / size
                        rects[(sp, slot)].append((x / size + pad, y / size + pad, cell / size - 2 * pad))
            await b.close()
    finally:
        srv.kill()
    for sp, at in atlas.items():
        save_alpha(at, os.path.join(OUT, f'leafC{sp}.webp'))
    return rects


def save_alpha(a, path, q=84):
    """투명한 곳을 이웃 잎빛으로 채워 밉맵 가장자리가 검게 번지지 않게 한다"""
    rgb = a[..., :3].astype(np.float32)
    w = (a[..., 3:4] > 128).astype(np.float32)
    acc, ww = rgb * w, w.copy()
    fill = rgb.copy()
    done = w[..., 0] > 0
    for _ in range(9):
        h, l = acc.shape[:2]
        acc = acc.reshape(h // 2, 2, l // 2, 2, 3).sum((1, 3)); ww = ww.reshape(h // 2, 2, l // 2, 2, 1).sum((1, 3))
        r = a.shape[0] // acc.shape[0]
        up = np.repeat(np.repeat(acc / np.maximum(ww, 1e-6), r, 0), r, 1)
        m = np.repeat(np.repeat(ww[..., 0] > 0, r, 0), r, 1) & ~done
        fill[m] = up[m]
        done |= m
        if done.all() or min(acc.shape[:2]) < 2:
            break
    Image.fromarray(np.dstack([fill.clip(0, 255).astype(np.uint8), a[..., 3]]), 'RGBA').save(path, quality=q, method=5, exact=True)


if __name__ == '__main__':
    main(sys.argv[1:] or list(TREES))
