# 실사 사람 머리 굽기: MakeHuman(CC0) 기본 메시·표적·사진 살갗·눈썹·속눈썹·눈·머리 모양을 게임 머리로 옮긴다.
# 게임 몸(client/assets/char/pioneer_m|f)의 피부 메시는 MakeHuman 메시에서 왔으므로, 그림판(uv)을 견줘 꼭짓점 짝을 찾는다.
# 짝이 있으니 머리 모양만 예쁘게 다듬지 않은 실제 사람 평균으로 바꾸고, 손·목·동작 무게는 그대로 쓴다.
#   받기: npm pack ara3d-data@1.4.0 → 푼 package/assets 경로를 ARA 환경 변수로 준다(자료는 CC0, 그 안의 LICENSE.txt)
#   실행: ARA=/경로/package/assets python3 tools/realforge/heads.py [m] [f] [tex]
import gzip, json, os, struct, sys
from concurrent.futures import ProcessPoolExecutor
import cv2
import numpy as np
import scipy.sparse as sp
import scipy.sparse.csgraph as cg
from scipy.spatial import cKDTree
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'charforge'))
from atlas import rasterize, bake_attr, dilate
from facemorph import FACE
from pack import Packer

ARA = os.environ.get('ARA', '/tmp/npm/ara/package/assets') + '/'
CHAR = os.path.join(HERE, '../../client/assets/char/')
OUT = os.path.join(HERE, '../../client/assets/real/')
TEX = 1536
KINDS = {'f32': '<f4', 'u8': 'u1', 'u8n': 'u1', 'u16': '<u2', 'u32': '<u4', 'i16n': '<i2', 'u16n': '<u2', 'i8n': 'i1'}
TYPED = {'Uint32Array': '<u4', 'Float32Array': '<f4', 'Uint8Array': 'u1', 'Uint16Array': '<u2'}
HAIR = {'m': {'short': 'short02', 'side': 'short04', 'wild': 'short01', 'curly': 'culturalibre_hair_02', 'mlong': 'long01', 'mtail': 'ponytail01'},
        'f': {'bob': 'toigo_blunt_bob', 'bobcut': 'toigo_inverted_bob', 'flong': 'long01', 'ftail': 'ponytail01', 'fbun': 'elvs_reverse_french_braid_bun', 'braid': 'braid01', 'pixie': 'short02'}}
BROWS = {'m': ['eyebrow009', 'eyebrow003', 'eyebrow001'], 'f': ['eyebrow001', 'eyebrow003', 'eyebrow006']}
SKINS = {'m': ['young_caucasian_male', 'young_caucasian_male2', 'middleage_caucasian_male', 'old_caucasian_male', 'young_asian_male', 'middleage_asian_male', 'old_asian_male', 'young_african_male', 'middleage_african_male', 'old_african_male'],
         'f': ['young_caucasian_female', 'young_caucasian_female2', 'middleage_caucasian_female', 'old_caucasian_female', 'young_asian_female', 'middleage_asian_female', 'old_asian_female', 'young_african_female', 'middleage_african_female', 'old_african_female']}


def pack(f):
    b = gzip.decompress(open(ARA + f, 'rb').read())
    n = struct.unpack('<I', b[4:8])[0]
    h = json.loads(b[8:8 + n])
    return h['meta'], {a['name']: np.frombuffer(b, TYPED[a['type']], a['length'], 8 + n + a['offset']) for a in h['arrays']}


def comps(tris, n):
    A = sp.coo_matrix((np.ones(len(tris) * 2), (np.r_[tris[:, 0], tris[:, 1]], np.r_[tris[:, 1], tris[:, 2]])), shape=(n, n))
    return cg.connected_components(A, directed=False)[1]


def fan(q):
    return np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])


BM, B = pack('base.pack')
V0 = B['positions'].reshape(-1, 3).astype(float)
VT = B['uvs'].reshape(-1, 2).astype(float)
FV, FT = B['faceVerts'].reshape(-1, 4), B['faceUVs'].reshape(-1, 4)
VT2V = np.full(len(VT), -1)
VT2V[FT.ravel()] = FV.ravel()
TM, TA = pack('targets.pack')


def target(name):
    o, n, k = TM['targets'][name]
    s = slice(o, o + n)
    # 번호와 변위 모두 앞 값과의 차이로 적혀 있다
    d = np.stack([(TA[a + 'lo'][s].astype(np.uint16) | (TA[a + 'hi'][s].astype(np.uint16) << 8)).astype(np.int16) for a in 'xyz'], 1)
    d = np.cumsum(d, 0, dtype=np.int16)
    out = np.zeros_like(V0)
    out[np.cumsum(TA['idx'][s].astype(int))] = d * k
    return out


def match_islands(uv, tris):
    """게임 피부 점마다 MakeHuman uv 번호. 섬은 크기와 자리만 달라졌으므로(돌리지 않음) 삼각형 하나로 셈해 가장 잘 맞는 곳을 고른다"""
    lab = comps(tris, len(uv))
    tt = fan(FT)
    ed = lambda p, t: np.concatenate([p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]], 1)
    E = np.concatenate([ed(VT, np.roll(tt, -r, 1)) for r in range(3)])
    T3 = np.concatenate([np.roll(tt, -r, 1) for r in range(3)])
    El = np.linalg.norm(E, axis=1)
    En = E / np.maximum(El[:, None], 1e-12)
    tree = cKDTree(VT[np.unique(FT)])
    ids = np.unique(FT)
    out = np.full(len(uv), -1)
    for k in np.unique(lab):
        q = np.where(lab == k)[0]
        mine = tris[lab[tris[:, 0]] == k]
        a = ed(uv, mine)
        area = np.abs(a[:, 0] * a[:, 3] - a[:, 1] * a[:, 2])
        best = (9, None, None)
        for ti in np.argsort(-area)[:6]:
            e = a[ti]
            le = np.linalg.norm(e)
            for j in np.argsort(np.abs(En - e / le).sum(1))[:12]:
                s = El[j] / le
                t = VT[T3[j, 0]] - s * uv[mine[ti, 0]]
                for _ in range(4):
                    d, w = tree.query(uv[q] * s + t)
                    y = VT[ids[w]]
                    am, ym = uv[q].mean(0), y.mean(0)
                    s = ((uv[q] - am) * (y - ym)).sum() / ((uv[q] - am) ** 2).sum()
                    t = ym - s * am
                d, w = tree.query(uv[q] * s + t)
                err = np.quantile(d, 0.98)
                if err < best[0]:
                    best = (err, ids[w], s)
            if best[0] < 1e-4:
                break
        ok = best[0] < 2e-4
        print(f'  섬 {k}: 점 {len(q)} 오차 {best[0]:.6f} {"" if ok else "못 맞춤"}')
        if ok:
            out[q] = best[1]
    return out, lab


def normals(P, tris):
    n = np.zeros_like(P)
    f = np.cross(P[tris[:, 1]] - P[tris[:, 0]], P[tris[:, 2]] - P[tris[:, 0]])
    for i in range(3):
        np.add.at(n, tris[:, i], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def fit_similar(a, b, w):
    """a → b 닮음변환(크기·회전·자리)"""
    w = w / w.sum()
    am, bm = (a * w[:, None]).sum(0), (b * w[:, None]).sum(0)
    A, C = a - am, b - bm
    U, S, Vt = np.linalg.svd((C * w[:, None]).T @ A)
    D = np.diag([1, 1, np.sign(np.linalg.det(U @ Vt))])
    R = U @ D @ Vt
    s = np.trace(np.diag(S) @ D) / ((A ** 2).sum(1) * w).sum()
    return s, R, bm - s * R @ am


class Proxy:
    """몸 표면의 세 점에 매달린 조각(머리카락·눈썹·속눈썹·눈). 몸 모양이 바뀌면 따라 움직인다"""
    def __init__(self, f):
        self.meta, x = pack(f)
        self.r, self.w, self.o = x['refs'].reshape(-1, 3), x['weights'].reshape(-1, 3), x['offsets'].reshape(-1, 3)
        fv, ft = x['faceVerts'].reshape(-1, 4), x['faceUVs'].reshape(-1, 4)
        uv = x['uvs'].reshape(-1, 2)
        a = np.stack([fan(fv).ravel(), fan(ft).ravel()], 1)
        u, inv = np.unique(a, axis=0, return_inverse=True)
        self.v, self.uv, self.tris = u[:, 0], uv[u[:, 1]], inv.reshape(-1, 3)
        t = self.tris
        self.tris = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]

    def at(self, V):
        sc = np.array([abs(V[a, i] - V[b, i]) / d for i, (a, b, d) in enumerate(self.meta['scale'])])
        return ((V[self.r] * self.w[..., None]).sum(1) + self.o * sc)

    def smooth_normals(self, P):
        t = self.v[self.tris]
        return normals(P, t)[self.v]


EXPR = {
    'eOpen': {'mouth-open': 0.75}, 'eWide': {'mouth-retraction': 0.7, 'mouth-part-later': 0.3}, 'eRound': {'mouth-pursing': 0.8, 'mouth-protusion': 0.3},
    'eBrow': {'eyebrows-left-up': 1, 'eyebrows-right-up': 1, 'eye-left-opened-up': 0.3, 'eye-right-opened-up': 0.3},
    'eFrown': {'eyebrows-left-down': 1, 'eyebrows-right-down': 1, 'nose-compression': 0.5},
    'eSad': {'eyebrows-left-inner-up': 1, 'eyebrows-right-inner-up': 1, 'mouth-depression': 0.6},
    'ePain': {'mouth-upward-retraction': 0.8, 'mouth-depression-retraction': 0.5, 'nose-left-elevation': 0.6, 'nose-right-elevation': 0.6},
}


def head_shape(k):
    """실제 사람 평균(다듬지 않음)과 나이·생김새 모프. 돌려주는 값은 MakeHuman 자리(1 = 10cm)"""
    s = 'male' if k == 'm' else 'female'
    uni = {a: target(f'macrodetails/universal-{s}-{a}-averagemuscle-averageweight') for a in ('young', 'old')}
    rc = {(r, a): target(f'macrodetails/{r}-{s}-{a}') for r in ('caucasian', 'asian', 'african') for a in ('young', 'old')}
    base = V0 + uni['young'] + rc['caucasian', 'young']
    # 아주 조금만: 젊은 평균 얼굴은 볼살이 많다
    base = base + target('head/head-fat-decr') * (0.25 if k == 'm' else 0.1)
    M = {}
    for name, u in (('blinkL', 'eye-left-closure'), ('blinkR', 'eye-right-closure'), ('smile', 'mouth-corner-puller')):
        M[name] = target(f'expression/units/caucasian/{u}')
    # 표정과 말할 때 입 모양(v3.87)
    for name, us in EXPR.items():
        M[name] = sum(target(f'expression/units/caucasian/{u}') * w for u, w in us.items())
    for name, (up, dn, amp) in FACE.items():
        M[name] = (sum(target(n) * w for n, w in up) - sum(target(n) * w for n, w in dn)) * amp * 0.5
    M['rOld'] = uni['old'] + rc['caucasian', 'old'] - uni['young'] - rc['caucasian', 'young']
    M['rAsian'] = rc['asian', 'young'] - rc['caucasian', 'young']
    M['rAfrican'] = rc['african', 'young'] - rc['caucasian', 'young']
    # 이 두 바탕 모양은 입이 조금 벌어져 있다. 입 둘레만 차이를 줄여 다문 입을 지킨다
    m = V0[np.abs(target('mouth/mouth-lowerlip-volume-incr')).max(1) > 0.01].mean(0)
    near = np.exp(-(((V0 - m) * [0.8, 1.6, 0.8]) ** 2).sum(1) / (2 * 0.22 ** 2))[:, None]
    for n in ('rAsian', 'rAfrican'):
        c = (M[n] * near).sum(0) / near.sum()
        M[n] = M[n] * (1 - near) + c * near + (M[n] - c) * near * 0.25
    return base, M


def read_char(name):
    g = json.load(open(CHAR + name + '.json'))
    b = open(CHAR + name + '.bin', 'rb').read()
    def v(a):
        x = np.frombuffer(b, KINDS[a['type']], a['count'] * a['size'], a['offset'])
        return x.reshape(a['count'], a['size']) if a['size'] > 1 else x
    return g, v


def build(k):
    name = f'pioneer_{k}'
    g, view = read_char(name)
    s = next(m for m in g['meshes'] if m['name'] == 'skin')
    at = s['attributes']
    P = view(at['position']).astype(float)
    uv = view(at['uv']) / 65535.0
    I = view(s['index']).reshape(-1, 3).astype(int)
    si, sw = view(at['skinIndex']), view(at['skinWeight']) / 255.0
    names = [b['name'] for b in g['bones']]
    print(name)
    vt, lab = match_islands(uv, I)
    bv = np.where(vt >= 0, VT2V[vt], -1)
    hw = (sw * (si == names.index('head'))).sum(1)
    base, M = head_shape(k)
    ok = bv >= 0
    core = ok & (hw > 0.6)
    # 나이·생김새 표적은 키도 바꿔 머리가 통째로 옮겨 간다. 머리 크기와 자리는 빼고 생김새 차이만 남긴다
    face = np.unique(bv[core])
    for n in ('rOld', 'rAsian', 'rAfrican'):
        s1, R1, t1 = fit_similar((base + M[n])[face], base[face], np.ones(len(face)))
        M[n] = s1 * (base + M[n]) @ R1.T + t1 - base
    sc, R, t = fit_similar(base[bv[core]], P[core], np.ones(core.sum()))
    toG = lambda X: sc * X @ R.T + t
    toD = lambda D: sc * D @ R.T
    print(f'  머리 맞춤: 크기 {sc:.4f}, 평균 차이 {np.linalg.norm(toG(base[bv[core]]) - P[core], axis=1).mean() * 1000:.1f}mm')
    # 그림판에서 한 점에 겹친 다른 꼭짓점이 있다(눈꺼풀 등). 몸에서 더 가까운 쪽을 고른다
    ids = np.unique(FT)
    tree = cKDTree(VT[ids])
    G = toG(base)
    for i in np.where(ok & (hw > 0.3))[0]:
        c = ids[tree.query_ball_point(VT[vt[i]], 2e-5)]
        if len(c) > 1:
            vt[i] = c[np.argmin(np.linalg.norm(G[VT2V[c]] - P[i], axis=1))]
            bv[i] = VT2V[vt[i]]
    f = np.clip((hw - 0.08) / 0.7, 0, 1)
    f = f * f * (3 - 2 * f) * ok
    # 같은 자리(그림판 이음매)는 같은 값으로
    key = np.where(ok, bv, len(V0) + np.arange(len(P)))
    mx = np.zeros(len(V0) + len(P)); cnt = np.zeros_like(mx)
    np.add.at(mx, key, f); np.add.at(cnt, key, 1)
    f = (mx / np.maximum(cnt, 1))[key]
    new = P * (1 - f[:, None]) + toG(base[np.maximum(bv, 0)]) * f[:, None]
    _, weld = np.unique(np.round(new, 6), axis=0, return_inverse=True)
    weld = weld.ravel()
    wp = np.zeros((weld.max() + 1, 3)); wp[weld] = new
    N = normals(wp, weld[I])[weld]
    pk = Packer()
    BASEM = ('blinkL', 'blinkR', 'smile')
    mor = {n: toD(d[np.maximum(bv, 0)]) * f[:, None] for n, d in M.items()}
    pk.mesh('skin', 'skin', {'position': (new, 'f32'), 'normal': (N, 'i16n'), 'uv': (uv, 'u16n'), 'skinIndex': (si, 'u8'), 'skinWeight': (sw, 'u8n')}, I,
            morphs={n: mor[n] for n in BASEM}, sparse={n: d for n, d in mor.items() if n not in BASEM}, extra={'groups': s['groups']})
    head = names.index('head')
    hp = np.array(g['bones'][head]['pos'])

    def piece(mesh, prox, rigid, thr=0.0002, keep=None, bone=None):
        X = prox.at(base)
        p = toG(X)[prox.v]
        n = prox.smooth_normals(toG(X))
        attrs = {'position': (p - (hp if rigid else 0), 'f32'), 'normal': (n, 'i16n'), 'uv': (prox.uv, 'f32')}
        if not rigid:
            attrs['skinIndex'] = (np.tile([head, 0, 0, 0], (len(p), 1)), 'u8')
            attrs['skinWeight'] = (np.tile([1.0, 0, 0, 0], (len(p), 1)), 'u8n')
        spm = {}
        assert np.isfinite(p).all()
        for n2, d in M.items():
            if mesh == 'hair' and n2 in EXPR:
                continue
            q = toD(prox.at(base + d) - X)[prox.v]
            if (keep and n2 in keep) or np.abs(q).max() > thr:
                spm[n2] = q
        pk.mesh(mesh, mesh, attrs, prox.tris, morphs={x: spm.pop(x) for x in BASEM if x in spm}, sparse=spm, bone=bone)
        return X
    piece('lashes', Proxy('proxies/eyelashes_eyelashes02.pack' if k == 'f' else 'proxies/eyelashes_eyelashes01.pack'), False, keep=BASEM)
    for i, b in enumerate(BROWS[k]):
        piece(f'brow{i}', Proxy(f'proxies/eyebrows_{b}.pack'), False)
    piece('teeth', Proxy('proxies/teeth_teeth_base.pack'), False)
    # 눈: 흰자·홍채(안쪽으로 오목)와 투명한 각막을 나눈다
    ey = Proxy('proxies/eyes_high-poly.pack')
    X = toG(ey.at(base))
    Nn = ey.smooth_normals(X)
    ctr = {}
    for side, sg in (('L', 1), ('R', -1)):
        q = X[ey.v][:, 0] * sg > 0
        whites = q & ~((ey.uv[:, 0] > 0.85) & (ey.uv[:, 1] < 0.15))
        A = X[ey.v][whites]
        # 뒤쪽 점으로 공 맞추기(앞은 홍채가 오목하다)
        z = np.quantile(A[:, 2], 0.6)
        A = A[A[:, 2] < z]
        sol = np.linalg.lstsq(np.c_[2 * A, np.ones(len(A))], (A ** 2).sum(1), rcond=None)[0]
        c = sol[:3]
        ctr[side] = c
        print(f'  눈 {side}: 가운데 {c.round(4)} 반지름 {np.sqrt(sol[3] + (c ** 2).sum()) * 1000:.1f}mm')
        for nm, m in (('eye', whites), ('cornea', q & ~whites)):
            ix = np.where(m)[0]
            re = np.full(len(m), -1); re[ix] = np.arange(len(ix))
            tr = ey.tris[m[ey.tris].all(1)]
            pk.mesh(nm + side, nm, {'position': (X[ey.v][ix] - c, 'f32'), 'normal': (Nn[ix], 'i16n'), 'uv': (ey.uv[ix], 'f32')}, re[tr], bone='head', extra={'pivot': [round(float(x), 5) for x in c]})
    fe = {}
    for n2, d in M.items():
        if n2 in BASEM:
            continue
        Y = toG(ey.at(base + d))
        rec = {}
        for side, sg in (('L', 1), ('R', -1)):
            q = X[:, 0] * sg > 0
            a, b = X[q] - ctr[side], Y[q] - X[q]
            am, bm = a.mean(0), b.mean(0)
            sz = ((a - am) * (b - bm)).sum() / ((a - am) ** 2).sum()
            rec[side] = [round(float(x), 6) for x in bm - sz * am] + [round(float(sz), 6)]
        if max(abs(x) for r in rec.values() for x in r) > 1e-5:
            fe[n2] = rec
    pk.meta['extra'] = {'faceEye': fe, 'skins': SKINS[k], 'hairs': list(HAIR[k]), 'eyeY': float(ctr['L'][1] - hp[1])}
    pk.write(OUT + f'hd_{k}')
    main = pk.size
    for st, src in HAIR[k].items():
        pk = Packer()
        X = piece('hair', Proxy(f'proxies/hair_{src}.pack'), True, thr=0.0006, bone='head')
        pk.meta['extra'] = {'tex': src}
        pk.write(OUT + f'hd_{k}-{st}')
        main += pk.size
    print(f'  묶음 {main / 1e6:.2f}MB')
    np.savez(f'/tmp/hd_{k}.npz', uv=uv, I=I, vt=vt, P=new, N=N, bv=bv, eyes=np.array([ctr['L'], ctr['R']]))


def tex_one(a):
    k, src, i = a
    z = np.load(f'/tmp/hd_{k}.npz')
    uv, I, vt = z['uv'], z['I'], z['vt']
    img = cv2.imread(ARA + f'textures/skin_{src}.jpg').astype(np.float32)
    H = img.shape[0]
    tid, yy, xx, t, bary = rasterize(uv, I, TEX)
    good = (vt[I[t]] >= 0).all(1)
    q = bake_attr(VT[np.maximum(vt, 0)], I, t, bary).astype(np.float32)
    mp = np.zeros((TEX, TEX, 2), np.float32)
    mp[yy, xx] = np.stack([q[:, 0] * H - 0.5, (1 - q[:, 1]) * H - 0.5], 1)
    col = cv2.remap(img, mp, None, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)[yy, xx]
    if (~good).any():
        col[~good] = np.median(col[good], 0)
    out = np.zeros((TEX, TEX, 4), np.float32)
    mask = np.zeros((TEX, TEX), bool)
    mask[yy, xx] = True
    out[yy, xx, :3] = col
    ao = cv2.imread(CHAR + f'pioneer_{k}-skinA.webp', cv2.IMREAD_UNCHANGED)[..., 3].astype(np.float32)
    out = dilate(out, mask, 12)
    out[..., 3] = cv2.resize(ao, (TEX, TEX), interpolation=cv2.INTER_CUBIC)
    cv2.imwrite(OUT + f'hd_{k}_s{i}.webp', np.clip(out, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 88])
    return src


def small(a):
    """머리카락·눈썹·속눈썹·눈 그림. 머리카락과 눈썹은 밝기만 남겨(물들이기용) 색을 뺀다"""
    src, dst, size, gray = a
    im = cv2.imread(ARA + 'textures/' + src, cv2.IMREAD_UNCHANGED).astype(np.float32)
    if im.shape[2] == 3:
        im = np.concatenate([im, np.full(im.shape[:2] + (1,), 255, np.float32)], 2)
    im = cv2.resize(im, (size, size), interpolation=cv2.INTER_AREA)
    if gray:
        A = im[..., 3] / 255
        L = im[..., :3] @ np.array([0.114, 0.587, 0.299], np.float32)
        m = A > 0.5
        mean = L[m].mean()
        sd = L[m].std() + 1e-3
        L = np.clip(128 + (L - mean) * min(52 / sd, 6), 6, 250)
        # 투명한 곳에 이웃 빛을 번지게 해 가장자리 검은 테를 막는다
        b = cv2.GaussianBlur(L * A, (0, 0), 6) / np.maximum(cv2.GaussianBlur(A, (0, 0), 6), 1e-3)
        L = np.where(A > 0.3, L, np.clip(b, 6, 250))
        im[..., :3] = L[..., None]
    cv2.imwrite(OUT + dst, np.clip(im, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 86])
    return dst


if __name__ == '__main__':
    todo = [a for a in sys.argv[1:] if a in 'mf'] or ['m', 'f']
    with ProcessPoolExecutor(2) as ex:
        list(ex.map(build, todo))
    if 'tex' in sys.argv or len(sys.argv) == 1:
        jobs = [(k, s, i) for k in todo for i, s in enumerate(SKINS[k])]
        hs = sorted({h for k in todo for h in HAIR[k].values()})
        sm = [(f'hair_{h}.png', f'hh_{h}.webp', 1024, True) for h in hs] + [(f'eyebrows_{b}.png', f'hb_{b}.webp', 512, True) for b in sorted({b for k in todo for b in BROWS[k]})]
        sm += [(f'eyelashes_eyelashes0{i}.png', f'hl_{i}.webp', 512, False) for i in (1, 2)] + [(f'eyes_{c}.png', f'he_{c}.webp', 1024, False) for c in ('brown', 'darkbrown', 'brownlight', 'blue', 'green', 'grey')]
        with ProcessPoolExecutor(4) as ex:
            print(len(list(ex.map(tex_one, jobs))), '살갗', len(list(ex.map(small, sm))), '작은 그림')
