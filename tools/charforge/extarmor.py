# 외부 갑옷(glTF, 뼈 없음)을 우리 캐릭터 뼈대에 입히는 묶음으로 변환한다. 크기·자리는 몸에 맞추고, 뼈 가중치는 가장 가까운 몸 꼭짓점에서 옮긴다.
import sys, json, os, numpy as np
from PIL import Image
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(__file__))
from stage_body import make_body
from garment import Ctx
from presets import MALE, FEMALE
from meshutil import vertex_normals
from pack import Packer
import forge

SRC = '/home/claude/mist-isle/_arm'
OUT = '/home/claude/mist-isle/client/assets/char'

def load_suit(mesh_ids=(3,)):
    g = json.load(open(f'{SRC}/scene.gltf'))
    bin_ = open(f'{SRC}/scene.bin', 'rb').read()
    def acc(i):
        a = g['accessors'][i]; bv = g['bufferViews'][a['bufferView']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
        dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[a['componentType']]
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(bin_, dt, a['count'] * n, off).reshape(-1, n) if n > 1 else np.frombuffer(bin_, dt, a['count'], off)
    P, U, T = [], [], []
    base = 0
    for mi in mesh_ids:
        for p in g['meshes'][mi]['primitives']:
            pos = acc(p['attributes']['POSITION']).astype(float)
            P.append(pos); U.append(acc(p['attributes']['TEXCOORD_0']).astype(float))
            T.append(acc(p['indices']).astype(np.int64).reshape(-1, 3) + base); base += len(pos)
    return np.concatenate(P), np.concatenate(U), np.concatenate(T)

def fit(pos, B, ctx, scale_mul=1.0):
    # glTF 루트 행렬: (x, y, z) -> (x, z, -y), 그다음 앞(+x)을 +z로 돌린다
    p = np.stack([pos[:, 0], pos[:, 2], -pos[:, 1]], 1)
    p = np.stack([-p[:, 2], p[:, 1], p[:, 0]], 1)
    body_h = ctx.P[:, 1].max() - ctx.P[:, 1].min()
    suit_h = p[:, 1].max() - p[:, 1].min()
    s = body_h / suit_h * scale_mul
    p = p * s
    p[:, 1] += ctx.P[:, 1].min() - p[:, 1].min()
    # 가슴 높이 띠로 가운데 맞추기
    def band(Q, lo, hi):
        y0 = Q[:, 1].min(); h = Q[:, 1].max() - y0
        m = (Q[:, 1] > y0 + lo * h) & (Q[:, 1] < y0 + hi * h)
        return Q[m]
    bb, sb = band(ctx.P, 0.62, 0.7), band(p, 0.62, 0.7)
    p[:, 0] += np.median(bb[:, 0]) - np.median(sb[:, 0])
    p[:, 2] += np.median(bb[:, 2]) - np.median(sb[:, 2])
    # T자 팔을 몸의 A자(아래로 약 80도) 자세로 내린다: 어깨 축에서 소매·장갑이 따라오게 어깨→팔 방향으로 부드럽게 돌림
    sh = ctx.bpos['shL']; hd = ctx.bpos['handL']
    th = np.arctan2(sh[1] - hd[1], hd[0] - sh[0])  # 수평에서 아래로 내려간 각
    # 갑옷 팔의 실제 방향(수평에서 내려간 각)과 어깨 자리를 팔 꼭짓점에서 재서, 몸의 A자 각도까지 돌린다
    for sgn in (1, -1):
        xs = np.arange(0.30, 0.60, 0.04)
        ym = []
        for x0 in xs:
            m = (sgn * p[:, 0] > x0) & (sgn * p[:, 0] < x0 + 0.04) & (p[:, 1] > 0.8)
            ym.append(np.median(p[m, 1]) if m.sum() > 20 else np.nan)
        ym = np.array(ym); ok = ~np.isnan(ym)
        k, c0 = np.polyfit(xs[ok] + 0.02, ym[ok], 1)
        ang_s = np.arctan(-k)           # 갑옷 팔이 수평에서 내려간 각
        ang_b = np.arctan2(sh[1] - hd[1], hd[0] - sh[0])  # 몸 팔이 내려간 각
        piv = np.array([sgn * sh[0], k * sh[0] + c0])
        print('side', sgn, 'suit arm angle(deg)', np.degrees(ang_s), 'body', np.degrees(ang_b), 'pivot', piv)
        ax = sgn * p[:, 0]
        dline = np.abs(p[:, 1] - (k * ax + c0))
        vwin = np.clip(1.0 - (dline - 0.12) / 0.06, 0, 1)
        t = np.clip((ax - sh[0] + 0.03) / 0.12, 0, 1)
        t = t * t * (3 - 2 * t) * vwin
        sel = (ax > 0) & (t > 0)
        a = -(ang_b - ang_s) * t[sel]
        ux = (ax[sel] - sh[0])
        ry = p[sel, 1] - piv[1]
        nx = ux * np.cos(a) - ry * np.sin(a)
        ny = ux * np.sin(a) + ry * np.cos(a)
        p[sel, 0] = sgn * (sh[0] + nx)
        p[sel, 1] = piv[1] + ny
    return p, s

def weights(p, ctx, k=6):
    tree = cKDTree(ctx.P[ctx.body])
    d, i = tree.query(p, k=k)
    w = 1.0 / (d + 1e-3) ** 2
    w /= w.sum(1, keepdims=True)
    W = np.einsum('nk,nkb->nb', w, ctx.GW[ctx.body][i])
    return W, d[:, 0]

SMOOTH_ITERS = 24

def rigidify(W, p, tris, max_diag=0.45):
    """떨어진 판금 조각(연결된 덩어리)은 조각 안 가중치를 평균해 한 덩어리로 움직이게 한다. 사슬·앞치마처럼 큰 덩어리는 그대로."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    n = len(p)
    a, b, c = tris[:, 0], tris[:, 1], tris[:, 2]
    g = coo_matrix((np.ones(len(a) * 3), (np.concatenate([a, b, c]), np.concatenate([b, c, a]))), shape=(n, n))
    nc, lab = connected_components(g, directed=False)
    out = W.copy(); rig = 0; big = 0
    soft = np.zeros(n, bool)
    for ci in range(nc):
        m = lab == ci
        diag = np.linalg.norm(p[m].max(0) - p[m].min(0))
        if diag < max_diag:
            out[m] = W[m].mean(0); rig += 1
        else:
            soft |= m; big += 1
    # 큰 덩어리(사슬 옷·앞치마)는 이웃 꼭짓점끼리 가중치를 여러 번 섞어 겨드랑이에서 찢어지지 않게 한다
    A = g.tocsr(); A.data[:] = 1.0
    deg = np.asarray(A.sum(1)).ravel(); deg[deg == 0] = 1
    for _ in range(SMOOTH_ITERS):
        nb = (A @ out) / deg[:, None]
        out[soft] = 0.5 * out[soft] + 0.5 * nb[soft]
    print('덩어리', nc, '고정', rig, '큰 덩어리', big)
    return out

def top4(W):
    idx = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, idx, 1)
    w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    return idx, w

def tex(name, size, out, mode='RGB', q=82):
    im = Image.open(f'{SRC}/textures/{name}.png').convert(mode).resize((size, size), Image.LANCZOS)
    im.save(f'{OUT}/{out}', quality=q, method=6)

if __name__ == '__main__':
    female = len(sys.argv) > 1 and sys.argv[1] == 'f'
    mul = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
    B = make_body(FEMALE if female else MALE, sole=forge.SOLE)
    ctx = Ctx(B)
    pos, uv, tris = load_suit()
    p, s = fit(pos, B, ctx, mul)
    W, dmin = weights(p, ctx)
    W = rigidify(W, p, tris)
    print('scale', s, 'suit bbox', p.min(0), p.max(0), 'body bbox', ctx.P.min(0), ctx.P.max(0), 'dist med/max', np.median(dmin), dmin.max())
    for n in ('shL', 'elL', 'handL', 'shR', 'handR', 'head', 'hips'):
        print(n, ctx.bpos[n])
    ci, cw = top4(W)
    nrm = vertex_normals(p, tris)
    pk = Packer()
    pk.meta['bones'] = [{'name': b[0], 'parent': ctx.names.index(b[1]) if b[1] else -1, 'pos': [float(x) for x in b[2]]} for b in B['bones']]
    pk.mesh('knight', 'ext', {'position': (p, 'f32'), 'normal': (nrm, 'i16n'), 'uv': (uv, 'f32'), 'skinIndex': (ci, 'u8'), 'skinWeight': (cw, 'u8n')}, tris)
    pk.meta['textures'] = {'base': 'knight_base.webp', 'normal': 'knight_normal.webp', 'mr': 'knight_mr.webp'}
    name = 'pioneer_f' if female else 'pioneer_m'
    pk.write(f'{OUT}/{name}-knight'); json.dump(pk.meta, open(f'{OUT}/{name}-knight.json', 'w'))
    tex('ArmourMain_baseColor', 2048, 'knight_base.webp', 'RGB', 84)
    tex('ArmourMain_normal', 2048, 'knight_normal.webp', 'RGB', 80)
    tex('ArmourCapeBack_metallicRoughness', 1024, 'knight_mr.webp', 'RGB', 80)
    print({k: os.path.getsize(f'{OUT}/{k}') for k in os.listdir(OUT) if 'knight' in k})
