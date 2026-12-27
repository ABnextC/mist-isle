"""광석 바위 질감: 바위 스캔(namaqualand_boulder_04)의 색 위에 구리 녹청·쇠 녹과 금속 줄기를 물체 공간 무늬로 구워 넣는다.

  python3 tools/realforge/ore.py     (scans.py rocks를 먼저 돌려야 한다)
uv 점마다 물체 자리를 구해 3차원 무늬를 읽으므로 uv 솔기에서 줄기가 끊기지 않는다. 셰이더에서 계산하지 않아 가볍다.
"""
import json, os, struct, sys
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, distance_transform_edt
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import OUT

S = 1024
KEY = 'rkr_namaqualand_boulder_04'


def mesh(name):
    b = open(f'{OUT}/rocks.glb', 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    B = b[28 + n:]

    def acc(i):
        a = j['accessors'][i]
        v = j['bufferViews'][a['bufferView']]
        t = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a['componentType']]
        k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
        assert not v.get('byteStride') or v['byteStride'] == k * np.dtype(t).itemsize, '섞어 담은 버퍼는 못 읽는다'
        x = np.frombuffer(B, t, a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, k)
        return x / np.float32(np.iinfo(t).max) if a.get('normalized') else x  # uv는 정수로 줄여 담겨 있다
    root = next(x for x in j['nodes'] if x.get('name') == name)
    p = j['meshes'][j['nodes'][root['children'][0]]['mesh']]['primitives'][0]
    return acc(p['attributes']['POSITION']), acc(p['attributes']['TEXCOORD_0']), acc(p['indices']).reshape(-1, 3)


def raster(P, U, T):
    out = np.zeros((S, S, 3), np.float32)
    hit = np.zeros((S, S), bool)
    for t in T:
        uv = U[t] * S
        x0, y0 = np.maximum(np.floor(uv.min(0)).astype(int), 0)
        x1, y1 = np.minimum(np.ceil(uv.max(0)).astype(int) + 1, S)
        if x1 <= x0 or y1 <= y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
        a, b, c = uv
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-9:
            continue
        w0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / d
        w1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / d
        m = (w0 > -.02) & (w1 > -.02) & (w0 + w1 < 1.02)
        q = w0[..., None] * P[t[0]] + w1[..., None] * P[t[1]] + (1 - w0 - w1)[..., None] * P[t[2]]
        out[y0:y1, x0:x1][m] = q[m]
        hit[y0:y1, x0:x1] |= m
    i = distance_transform_edt(~hit, return_distances=False, return_indices=True)
    return out[tuple(i)]


def noise(p, f, seed, octv=5):
    g = np.random.default_rng(seed).random((32, 32, 32)).astype(np.float32)
    v, a, s = 0, 1, 0
    for _ in range(octv):
        v = v + a * map_coordinates(g, np.moveaxis(p * f + 7.3, -1, 0), order=1, mode='grid-wrap')
        s += a
        a *= .55
        f *= 2.03
    return v / s


def smooth(a, b, x):
    t = ((x - a) / (b - a)).clip(0, 1)
    return t * t * (3 - 2 * t)


def main():
    P, U, T = mesh('boulder_b')
    pos = raster(P, U, T)
    base = np.asarray(Image.open(f'{OUT}/{KEY}.webp').convert('RGB').resize((S, S), 3), np.float32) / 255
    orm = np.asarray(Image.open(f'{OUT}/{KEY}O.webp').convert('RGB').resize((S, S), 3), np.float32) / 255
    warp = pos + (np.stack([noise(pos, 1.7, k, 3) for k in (1, 2, 3)], -1) - .5) * 0.9
    lum = base.mean(-1, keepdims=True)
    for name, seed, dark, stain, ore in [
        ('rkr_oreCopper', 11, 0.85, ((.10, .30, .25), (.36, .62, .52)), ((.50, .22, .10), (.93, .56, .34))),
        ('rkr_oreIron', 21, 0.62, ((.20, .08, .04), (.52, .25, .12)), ((.20, .20, .22), (.60, .60, .63))),
    ]:
        bed = noise(warp, 1.5, seed, 3)
        bed += .5 - np.median(bed)
        grain = noise(pos, 14, seed + 1, 4)
        thin = 1 - smooth(.0, .018, np.abs(bed - .5))
        halo = 1 - smooth(.01, .075, np.abs(bed - .5))
        mix = lambda ab: np.array(ab[0]) + (np.array(ab[1]) - np.array(ab[0])) * smooth(.3, .7, grain)[..., None]
        k = (halo * smooth(.36, .56, grain) * .9)[..., None]
        c = base * dark * (1 - k) + mix(stain) * (.55 + .9 * lum) * k
        g = (thin * smooth(.34, .48, grain))[..., None]
        c = c * (1 - g) + mix(ore) * g
        o = orm.copy()
        o[..., 1] = o[..., 1] * (1 - g[..., 0]) + .34 * g[..., 0]
        o[..., 2] = .92 * g[..., 0]
        Image.fromarray((c.clip(0, 1) * 255).astype(np.uint8)).save(f'{OUT}/{name}.webp', quality=86)
        Image.fromarray((o.clip(0, 1) * 255).astype(np.uint8)).save(f'{OUT}/{name}O.webp', quality=82)
        print(name, 'vein', round(float((g > .5).mean()), 3), 'stain', round(float((k > .5).mean()), 3))


if __name__ == '__main__':
    main()
