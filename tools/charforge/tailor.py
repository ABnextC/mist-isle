# 옷 다듬기(v3.87): 옷이 맨몸 굴곡(젖꼭지·배꼽 눌림)을 그대로 본떠 음영이 지는 것을 펴고(자리는 안 옮기고 법선과 그늘 색만 고르게 한다. 옮기면 속옷이 뚫고 나온다), 허리띠 아래로 삐져나온 셔츠 자락을 없앤다.
#   python3 tools/charforge/tailor.py  → client/assets/char/pioneer_*.bin 을 그 자리에서 고친다. 묶음을 새로 구운 뒤 한 번 돌린다.
import json, glob, os
import numpy as np
T = {'f32': np.float32, 'u8': np.uint8, 'u8n': np.uint8, 'u16': np.uint16, 'u16n': np.uint16, 'i16n': np.int16, 'i8n': np.int8, 'u32': np.uint32}
CLOTH = {0, 1, 2, 11, 13, 14, 15}  # 천·가죽 갑옷 칸(charmat.js SLOT)
BELT = {4, 12}
D = os.path.join(os.path.dirname(__file__), '../../client/assets/char/')

def view(buf, a):  # bytearray라 고쳐 쓰면 바로 buf에 담긴다
    return np.frombuffer(buf, T[a['type']], a['count'] * a['size'], a['offset']).reshape(a['count'], a['size'])

for f in sorted(glob.glob(D + 'pioneer_?.json') + glob.glob(D + 'pioneer_?-*.json')):
    J = json.load(open(f)); path = f[:-5] + '.bin'
    buf = bytearray(open(path, 'rb').read()); done = []
    H = 1.0 if '_m' in f else 0.955
    for m in J['meshes']:
        if not m['name'].startswith('chest') or 'aMat' not in m['attributes'] or m['name'].endswith('.hand'): continue
        A = {k: view(buf, a) for k, a in m['attributes'].items()}
        I = view(buf, m['index']).reshape(-1, 3)
        P = A['position'].astype(float); N = A['normal'].astype(float); C = A['color'].astype(float)
        slot = A['aMat'][:, 0]; edge = A['aEdge'][:, 0] / 65535 * 0.25
        # 같은 자리 점 묶기(칸이 다르면 따로)
        key = np.concatenate([np.round(P * 5000).astype(int), slot[:, None].astype(int)], 1)
        _, w = np.unique(key, axis=0, return_inverse=True); w = w.ravel(); n = w.max() + 1
        E = np.concatenate([w[I[:, [0, 1]]], w[I[:, [1, 2]]], w[I[:, [2, 0]]]]); E = np.unique(np.concatenate([E, E[:, ::-1]]), axis=0); E = E[E[:, 0] != E[:, 1]]
        deg = np.maximum(np.bincount(E[:, 0], minlength=n), 1)[:, None]
        cnt = np.bincount(w, minlength=n)[:, None]
        g = lambda X: np.stack([np.bincount(w, X[:, i], n) for i in range(X.shape[1])], 1) / cnt
        X = np.concatenate([g(P), g(N), g(C)], 1)
        ok = np.isin(slot, list(CLOTH)) & (np.abs(P[:, 0]) < 0.2)
        s = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1)
        W = ok * s(0.88 * H, 0.95 * H, P[:, 1]) * (1 - s(1.38 * H, 1.45 * H, P[:, 1])) * s(0.02, 0.05, P[:, 2]) * s(0.004, 0.025, edge)
        W = (np.bincount(w, W, n) / cnt[:, 0])[:, None]
        X = X[:, 3:]
        for it in range(40):
            L = np.stack([np.bincount(E[:, 0], X[E[:, 1], i], n) for i in range(X.shape[1])], 1) / deg - X
            X += L * W * 0.5
        nn = X[w, :3]; nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
        sel = W[w, 0] > 0
        A['normal'][sel] = np.round(nn[sel] * 32767)
        A['color'][sel] = np.clip(np.round(X[w, 3:][sel]), 0, 255)
        # 허리띠 가운데보다 아래로 내려온 셔츠 삼각형은 한 점으로 접어 없앤다
        bn = [b['name'] for b in J.get('bones', [])]; dom = A['skinIndex'][np.arange(len(P)), A['skinWeight'].argmax(1)]
        torso = (np.abs(P[:, 0]) < 0.16) & np.isin(dom, [i for i, x in enumerate(bn) if x in ('hips', 'spine', 'chest')])
        cut = 0; b = np.isin(slot, list(BELT)) & (np.abs(P[:, 0]) < 0.22)
        if m['name'] == 'chest_base' and b.any():
            y = np.median(P[b, 1]); bad = (np.isin(slot[I], [0, 15]) & (P[I][:, :, 1] < y - 0.012) & torso[I]).all(1)
            cut = int(bad.sum()); I2 = I.copy(); I2[bad] = I2[bad][:, :1]
            view(buf, m['index']).reshape(-1, 3)[:] = I2
        done.append((m['name'], int(sel.sum()), cut))
    if done:
        open(path, 'wb').write(buf); print(os.path.basename(path), done)
