# 머리 모양(v3.31): 한 몸에 여러 머리 모양을 만든다. hair.py의 뿌리 뽑기·카드 붙이기를 바탕으로
# 덩이(clump)로 묶은 가닥, 머리+목+윗몸 충돌, 묶음머리(꼬리·쪽)를 더했다.
# 모양마다 뿌리 장(field)이 빗질 방향·길이·들림을 정하고, 가닥은 중력과 충돌로 자란다.
import numpy as np
from scipy.spatial import cKDTree
from stage_skin import smoothstep, head_frame
from meshutil import vertex_normals
from noise import value3
from hair import scalp_roots
from stage_skin import scalp_mask

class Collider:
    """머리·목 + 윗몸(어깨·가슴). 윗몸은 옷 두께만큼 더 띄운다"""
    def __init__(self, ctx, B, torso=True):
        P, T = ctx.P, ctx.T
        N = vertex_normals(P, T)
        hw = ctx.w('head', 'neck')
        sel_h = np.unique(T[(hw[T] > 0.4).all(1)])
        pts, nrm, mar = [P[sel_h]], [N[sel_h]], [np.zeros(len(sel_h))]
        if torso:
            tw = ctx.w('chest', 'spine', 'clavL', 'clavR', 'shL', 'shR')
            sel_t = np.unique(T[(tw[T] > 0.5).all(1)])
            sel_t = sel_t[P[sel_t, 1] > 1.1]
            pts.append(P[sel_t]); nrm.append(N[sel_t]); mar.append(np.full(len(sel_t), 0.018))
        self.pts = np.concatenate(pts)
        self.nrm = np.concatenate(nrm)
        self.mar = np.concatenate(mar)
        self.tree = cKDTree(self.pts)
        self.F = head_frame(B)
        self.c = self.F['head'] + np.array([0, 0.085, -0.005])
        hv = sel_h[ctx.w('head')[sel_h] > 0.6]
        self.top = P[hv][:, 1].max()

    def push(self, p, off):
        d, j = self.tree.query(p, k=4)
        q = self.pts[j]
        n = self.nrm[j].mean(1)
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        s = ((p - q.mean(1)) * n).sum(1)
        need = off + self.mar[j].mean(1) - s
        m = need > 0
        p = p.copy()
        p[m] += n[m] * need[m, None]
        return p

def _unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

def clumps(roots, n_clump, rng):
    """뿌리를 덩이로 묶는다: 같은 덩이는 길이·방향 흔들림을 나눠 가져 결이 뭉친다"""
    c = roots[rng.choice(len(roots), n_clump, replace=False)]
    cid = cKDTree(c).query(roots)[1]
    return cid, rng.random(n_clump), rng.normal(0, 1, (n_clump, 3))

# ─────────────── 모양 장(field): 뿌리 위치 → 빗질 방향 want, 길이 L, 들림 lift ───────────────

def f_short(roots, rn, H, kind, part_x=0.028):
    """짧은 머리: crop(단정), buzz(아주 짧게), swept(옆으로 넘김)"""
    d = roots - H.c
    x, y, z = d[:, 0], d[:, 1], d[:, 2]
    n1 = np.ones(len(roots))
    top = smoothstep(0.02, 0.07, y)
    backw = smoothstep(0.0, -0.06, z)
    fr = smoothstep(0.0, 0.06, z) * smoothstep(0.02, 0.07, y)
    side = np.sign(x - part_x + 1e-6)
    if kind == 'buzz':
        want = np.stack([0.1 * np.sign(x), -0.4 * n1, 0.3 * n1], 1)
        L = 0.011 + 0.006 * top
        lift = 0.5 * n1
        return want, L, lift
    fwd = np.stack([-0.45 * n1, -0.15 * n1, 1.0 * n1], 1)
    down = np.stack([0.15 * np.sign(x), -1.0 * n1, -0.35 * n1], 1)
    want = fwd * (top * (1 - backw))[:, None] + down * (1 - top * (1 - backw))[:, None]
    if kind == 'crop':
        bang = np.stack([-0.55 * n1, -0.8 * n1, 0.45 * n1], 1)
        want = want * (1 - fr[:, None]) + bang * fr[:, None]
        L = 0.02 + 0.032 * top + 0.046 * fr
        lift = 0.12 + 0.22 * top * (1 - fr) - 0.05 * fr
        L = L * (1 - 0.55 * smoothstep(-0.05, -0.12, y))  # 목덜미 쪽은 짧게(땋은 줄처럼 흘러내리지 않게)
    else:  # swept: 가르마에서 한쪽으로 길게 넘긴다
        sw = np.stack([side * 1.0, -0.55 * n1, 0.25 * n1], 1)
        want = want * (1 - top[:, None] * 0.75) + sw * (top[:, None] * 0.75)
        bang = np.stack([-1.0 * n1, -0.7 * n1, 0.35 * n1], 1)
        want = want * (1 - fr[:, None]) + bang * fr[:, None]
        L = 0.024 + 0.06 * top * (1 - 0.3 * backw) + 0.032 * fr
        lift = 0.2 + 0.25 * top * (1 - fr) - 0.1 * fr
        L = L * (1 - 0.55 * smoothstep(-0.05, -0.12, y))
    return want, L, lift

def f_pixie(roots, rn, H, part_x=0.03):
    """여자 짧은 머리: 앞머리는 한쪽으로 비스듬히, 옆은 귀 위, 뒤는 목덜미 위"""
    d = roots - H.c
    x, y, z = d[:, 0], d[:, 1], d[:, 2]
    n1 = np.ones(len(roots))
    top = smoothstep(0.02, 0.07, y)
    fr = smoothstep(0.02, 0.07, z) * smoothstep(0.0, 0.05, y)
    want = np.stack([np.sign(x) * 0.5 * n1, -1.0 * n1, -0.2 * n1], 1)
    bang = np.stack([-0.9 * n1, -0.7 * n1, 0.35 * n1], 1)
    want = want * (1 - fr[:, None]) + bang * fr[:, None]
    topw = np.stack([-0.35 * n1, -0.4 * n1, 0.6 * n1], 1)
    want = want * (1 - 0.6 * top[:, None]) + topw * (0.6 * top[:, None])
    L = 0.03 + 0.03 * top + 0.036 * fr
    lift = 0.25 + 0.2 * top - 0.1 * fr
    return want, L, lift

def f_long(roots, rn, H, length, part_x=0.02, fringe=False, inw=0.0):
    """길게 풀어 내린 머리: 가르마에서 갈라져 양옆·뒤로 흐른다. length는 뿌리 높이에서 잰 끝 높이(머리 중심 아래 m)"""
    d = roots - H.c
    x, y, z = d[:, 0], d[:, 1], d[:, 2]
    n1 = np.ones(len(roots))
    fr = smoothstep(0.035, 0.075, z) * smoothstep(0.0, 0.05, y)
    part = np.stack([np.where(x > part_x, 1.0, -1.0) * 0.9, -0.5 * n1, -0.35 * n1], 1)
    if fringe:
        bang = np.stack([-0.5 * n1, -1.0 * n1, 0.3 * n1], 1)
    else:
        bang = np.stack([np.where(x > part_x, 1.0, -1.0) * 1.0, -0.7 * n1, -0.15 * n1], 1)
    want = part * (1 - fr[:, None]) + bang * fr[:, None]
    back = smoothstep(0.0, -0.07, z)
    want = want * (1 - back[:, None] * 0.6) + np.array([0, -1.0, -0.5]) * back[:, None] * 0.6
    L = np.clip(y + length, 0.1, length + 0.1) * 1.05
    if fringe:
        Lb = np.clip(y - (H.F['eL'][1] - H.c[1] + 0.018), 0.02, 0.1) * 1.25 + 0.02
        L = L * (1 - fr) + Lb * fr
    else:
        L = L * (1 - fr * 0.25)
    lift = (0.2 + 0.3 * smoothstep(0.04, 0.1, y)) * (1 - 0.7 * fr)
    return want, L, lift

def f_bob(roots, rn, H, part_x=0.028):
    d = roots - H.c
    x, y, z = d[:, 0], d[:, 1], d[:, 2]
    n1 = np.ones(len(roots))
    fr = smoothstep(0.035, 0.075, z) * smoothstep(0.0, 0.05, y)
    part = np.stack([np.where(x > part_x, 1.0, -1.0), -0.35 * n1, -0.25 * n1], 1)
    bang = np.stack([-0.55 * n1, -1.0 * n1, 0.3 * n1], 1)
    want = part * (1 - fr[:, None]) + bang * fr[:, None]
    back = smoothstep(0.0, -0.07, z)
    want = want * (1 - back[:, None] * 0.6) + np.array([0, -1.0, -0.4]) * back[:, None] * 0.6
    chin_y = H.F['mouth'][1] - 0.035 - H.c[1]
    L = np.clip(y - chin_y, 0.05, 0.25) * 1.12 + 0.03
    brow_y = H.F['eL'][1] + 0.018 - H.c[1]
    Lb = np.clip(y - brow_y, 0.02, 0.1) * 1.25 + 0.012 + 0.025 * np.clip((part_x - x) / 0.06, 0, 1)
    L = L * (1 - fr) + Lb * fr
    lift = (0.12 + 0.2 * smoothstep(0.04, 0.1, y)) * (1 - 0.8 * fr)
    return want, L, lift

# ─────────────── 가닥 기르기 ───────────────

def grow(H, roots, rn, fld, female, seed=0, steps=8, grav_k=1.0, inward=0.0, vol_k=1.0, jitter=0.18, clump_n=70, wave=0.0, wave_f=1.3, edge=None, lvar=0.2):
    want, L, lift = fld
    if edge is not None:
        L = L * (0.5 + 0.5 * edge)  # v3.38: 머리선 가장자리는 짧고 가늘게(솜털처럼 이어지게)
    rng = np.random.default_rng(seed)
    n = len(roots)
    cid, cl_len, cl_dir = clumps(roots, clump_n, rng)
    jit = np.stack([value3(roots, 30, seed + k) - 0.5 for k in range(3)], 1) * jitter * 2.0 + cl_dir[cid] * 0.08 * jitter * 4 + rng.normal(0, 0.02, (n, 3))
    Lr = L * (1 - lvar / 2 + lvar * cl_len[cid]) * (0.96 + 0.08 * rng.random(n))
    layer = rng.random(n)
    off0 = 0.0015 + 0.004 * layer
    vol = ((0.006 + 0.012 * layer) if female else (0.003 + 0.009 * layer)) * (0.6 + 0.8 * lift) * vol_k
    dirs = _unit(rn * (lift[:, None] * (0.6 + 0.6 * layer[:, None])) + want + jit * 0.6)
    p = roots + rn * off0[:, None]
    P, D = [p.copy()], [dirs.copy()]
    d = dirs.copy()
    g = np.array([0, -1.0, 0])
    wph = (rng.random(clump_n) * 6.2832)[cid]
    wam = wave * (0.5 + 1.0 * cl_len[cid])
    for s in range(1, steps + 1):
        t = s / steps
        step = (Lr / steps)[:, None]
        grav = (0.3 + 1.4 * (Lr / 0.12)) * (0.4 + t) * grav_k
        d = d + want * (0.35 * (1 - t)) + g * (grav[:, None] * 0.12)
        if wave:
            perp = _unit(np.cross(d, np.array([0, 0, 1.0])) + 1e-6)
            d = d + perp * (wam * np.cos(wph + t * wave_f * 6.2832) * t * (1 - 0.5 * t))[:, None]
        if inward and t > 0.7:
            inw = H.c - p
            inw[:, 1] = 0
            d = d + _unit(inw) * inward * (t - 0.7) / 0.3
        d = _unit(d)
        p = p + d * step
        off = off0 + vol * smoothstep(0.0, 0.35, t)
        p = H.push(p, off)
        P.append(p.copy())
        D.append(d.copy())
    return _finish(P, layer, Lr) + (None,)

def _finish(P, layer, Lr):
    P = np.stack(P, 1)
    Dd = np.gradient(P, axis=1)
    Dd = _unit(Dd)
    return P, Dd, layer, Lr

def grow_gather(H, roots, rn, tie, tail_dir, tail_len, seed=0, steps_a=6, steps_b=7, ring=0.014, sway=0.35, bun=False, vol=0.0):
    """묶음머리: 뿌리에서 묶는 점으로 머리 면을 따라 모였다가, 꼬리는 늘어지고 쪽은 감긴다"""
    rng = np.random.default_rng(seed)
    n = len(roots)
    layer = rng.random(n)
    ax = _unit(tail_dir[None])[0]
    a1 = _unit(np.cross(ax, [0, 1.0, 0.0]) if abs(ax[1]) < 0.9 else np.cross(ax, [1.0, 0, 0]))
    a2 = np.cross(ax, a1)
    ang = rng.random(n) * 6.2832
    rad = ring * np.sqrt(rng.random(n))
    tie_i = tie + (np.cos(ang)[:, None] * a1 + np.sin(ang)[:, None] * a2) * rad[:, None]
    P = []
    for k in range(steps_a + 1):
        t = k / steps_a
        s = t * t * (3 - 2 * t)
        p = roots + rn * (0.0015 + 0.004 * layer)[:, None]
        p = p * (1 - s)[:, None] + tie_i * s[:, None] if np.ndim(s) else p * (1 - s) + tie_i * s
        off = 0.0025 + 0.004 * layer + 0.008 * layer * np.sin(np.pi * t) * (1 - 0.6 * t) + vol * np.sin(np.pi * min(1.0, t * 1.3)) * (0.5 + 0.5 * layer)
        p = H.push(p, off)
        P.append(p)
    pe = P[-1]
    centers = None
    if bun:
        # 쪽: 묶는 점 뒤·위의 공 위를 지나는 자오선 호(위도 −1.0~1.0). 가닥마다 경도가 다르다
        Rb = 0.034
        C = tie + np.array([0.0, 0.024, 0.0]) + ax * 0.02
        ph = rng.random(n) * 6.2832
        R = Rb * (0.9 + 0.2 * layer)
        for k in range(1, steps_b + 1):
            la = -1.0 + 2.0 * k / steps_b
            q = C + R[:, None] * (np.cos(la) * (np.cos(ph)[:, None] * a1 + np.sin(ph)[:, None] * a2) + np.sin(la) * np.array([0, 1.0, 0]))
            P.append(q)
        centers = np.repeat(C[None], n, 0)
    else:
        Lt = tail_len * (0.88 + 0.24 * rng.random(n)) * (0.9 + 0.2 * np.abs(rad) / ring)
        d = _unit(ax + (rng.normal(0, 1, (n, 3)) * 0.18) * sway)
        p = pe.copy()
        for k in range(1, steps_b + 1):
            t = k / steps_b
            d = _unit(d + np.array([0, -1.0, 0]) * (0.2 + 0.9 * t) * 0.5 + (rng.normal(0, 1, (n, 3)) * 0.015))
            p = p + d * (Lt / steps_b)[:, None]
            p = H.push(p, 0.004)
            P.append(p.copy())
    out = _finish(P, layer, np.full(n, tail_len))
    return out + (centers,)

# ─────────────── 카드 ───────────────

def cards(H, P, D, layer, seed=0, cols=8, w_base=0.036, taper=0.5, centers=None, wscale=None):
    rng = np.random.default_rng(seed + 1)
    n, m, _ = P.shape
    pos, nrm, uv, tan, col, tris = [], [], [], [], [], []
    base = 0
    for i in range(n):
        Lpath = np.linalg.norm(np.diff(P[i], axis=0), axis=1).sum()
        w0 = (w_base - 0.012 * layer[i]) * (0.85 + 0.3 * rng.random()) * float(np.clip(0.35 + Lpath / 0.07, 0.4, 1.0)) * (1.0 if wscale is None else float(wscale[i]))
        col_i = rng.integers(0, cols)
        u0 = col_i / cols
        twist = rng.normal(0, 0.2)
        bright = 0.95 + 0.1 * rng.random()
        for k in range(m):
            t = k / (m - 1)
            p, d = P[i, k], D[i, k]
            out = p - (H.c if centers is None else centers[i])
            out /= np.linalg.norm(out)
            ref = out if abs(np.dot(d, out)) < 0.85 else (np.array([1.0, 0, 0]) if abs(d[0]) < 0.8 else np.array([0, 0, 1.0]))
            wv = np.cross(d, ref)
            wv /= max(np.linalg.norm(wv), 1e-9)
            ang = twist * t
            nv = np.cross(wv, d)
            wv = wv * np.cos(ang) + nv * np.sin(ang)
            w = w0 * (1 - taper * t ** 1.5) * 0.5
            cn = np.cross(wv, d)
            if np.dot(cn, out) < 0:
                cn = -cn
            nn = cn * 0.12 + out * 0.88
            nn /= np.linalg.norm(nn)
            for sgn in (-1, 1):
                pos.append(p + wv * w * sgn)
                nrm.append(nn)
                uv.append((u0 + (0.5 + 0.5 * sgn) / cols * 0.98 + 0.01 / cols, 1 - t))
                tan.append(d)
                ao = (0.62 + 0.38 * layer[i]) * (0.72 + 0.28 * smoothstep(0.0, 0.3, t))
                col.append((bright, bright, bright, ao))
        for k in range(m - 1):
            a = base + k * 2
            tris += [(a, a + 1, a + 3), (a, a + 3, a + 2)]
        base += m * 2
    return dict(pos=np.array(pos), nrm=np.array(nrm), uv=np.array(uv), tan=np.array(tan),
                col=np.clip(np.array(col), 0, 1.25) / 1.25, tris=np.array(tris))

# ─────────────── 모양 목록 ───────────────
# 이름: (성별, 뿌리 수, 만드는 함수 이름·인자)
STYLES = {
    # 남
    'crop':  dict(sex='m', n=1500, steps=6, fld=('short', 'crop'), w=0.02, taper=0.6),
    'buzz':  dict(sex='m', n=1400, steps=3, fld=('short', 'buzz'), w=0.018, taper=0.4, soft=True),
    'swept': dict(sex='m', n=1700, steps=8, fld=('short', 'swept'), w=0.02, taper=0.6, soft=True, wave=0.4, vol_k=1.5),
    'mlong': dict(sex='m', n=1500, steps=11, fld=('long', 0.3, True), w=0.026, taper=0.35, torso=True, grav=1.3, inward=0.3, soft=True, wave=1.0, lvar=0.45),
    'mtail': dict(sex='m', n=1300, gather=dict(tie=(0.0, -0.012, -0.108), tail=(0.0, -0.3, -1.0), tl=0.2, ring=0.016), w=0.026, taper=0.35, soft=True, vol=0.005),
    # 여
    'bob':   dict(sex='f', n=1500, steps=9, fld=('bob',), w=0.026, taper=0.25, inward=0.15, grav=1.8, soft=True, wave=0.6, vol_k=1.6, lvar=0.3),
    'flong': dict(sex='f', n=1700, steps=12, fld=('long', 0.46, False), w=0.026, taper=0.3, torso=True, grav=1.3, inward=0.3, soft=True, wave=1.1, vol_k=1.5, lvar=0.45),
    'ftail': dict(sex='f', n=1400, gather=dict(tie=(0.0, 0.03, -0.103), tail=(0.0, -0.25, -1.0), tl=0.27, ring=0.017), w=0.026, taper=0.3, soft=True, vol=0.005),
    'fbun':  dict(sex='f', n=1200, gather=dict(tie=(0.0, 0.03, -0.098), tail=(0.0, 0.0, -1.0), tl=0.0, ring=0.012, bun=True), w=0.024, taper=0.2, soft=True, vol=0.003),
    'pixie': dict(sex='f', n=1400, steps=6, fld=('pixie',), w=0.02, taper=0.6, soft=True, wave=0.2, vol_k=1.4),
}

def roots_for(ctx, B, style, seed=0):
    S = STYLES[style]
    female = S['sex'] == 'f'
    md = 0.0048 * (760 / S['n']) ** 0.5 * 0.85
    return scalp_roots(ctx, B, S['n'], female, seed=seed, min_dist=md)

def make_style(H, roots, rn, style, seed=0):
    S = STYLES[style]
    female = S['sex'] == 'f'
    edge = wsc = None
    if S.get('soft'):
        e = smoothstep(0.42, 0.9, scalp_mask(roots, rn, H.F, female))
        edge, wsc = e, 0.55 + 0.45 * e
    if 'gather' in S:
        g = S['gather']
        P, D, layer, Lr, cen = grow_gather(H, roots, rn, H.c + np.array(g['tie']), np.array(g['tail']), g['tl'], seed=seed,
                                      ring=g['ring'], bun=g.get('bun', False), vol=S.get('vol', 0.0))
    else:
        kind = S['fld']
        if kind[0] == 'short':
            fld = f_short(roots, rn, H, kind[1])
        elif kind[0] == 'long':
            fld = f_long(roots, rn, H, kind[1], fringe=kind[2] if len(kind) > 2 else False)
        elif kind[0] == 'pixie':
            fld = f_pixie(roots, rn, H)
        else:
            fld = f_bob(roots, rn, H)
        P, D, layer, Lr, cen = grow(H, roots, rn, fld, female, seed=seed, steps=S['steps'], grav_k=S.get('grav', 1.0), inward=S.get('inward', 0.0),
                              wave=S.get('wave', 0.0), lvar=S.get('lvar', 0.2), vol_k=S.get('vol_k', 1.0), edge=edge)
    return cards(H, P, D, layer, seed=seed, w_base=S['w'], taper=S['taper'], centers=cen, wscale=wsc)
