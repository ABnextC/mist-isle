# 짐승 묶음 만들기(v3.60): Quaternius Ultimate Animated Animal Pack(CC0) glTF → 게임 묶음(JSON+BIN).
# 사용: python3 tools/beastforge/beastforge.py <glTF 폴더> client/assets/beasts
# - 재질 색은 꼭짓점 색으로 굽는다(짐승 하나 = 재질 하나라 맞을 때 번쩍임·색 입히기가 쉽다). 색은 조금 눌러 반실사 땅과 맞춘다.
# - 뼈에 붙은 딱딱한 조각(수사슴 뿔)은 그 뼈에 무게 1로 붙여 한 메시로 합친다.
# - 쓸 동작만 남긴다. 회전은 그대로(LINEAR), 시간·값은 float32.
import sys, os, json, base64, struct, math

KEEP = {
    'Deer': ['Walk', 'Gallop', 'Idle', 'Idle_2', 'Eating', 'Death', 'Attack_Headbutt', 'Idle_HitReact1'],
    'Stag': ['Walk', 'Gallop', 'Idle', 'Idle_2', 'Eating', 'Death', 'Attack_Headbutt', 'Idle_HitReact1'],
    'Wolf': ['Walk', 'Gallop', 'Idle', 'Idle_2', 'Eating', 'Death', 'Attack', 'Idle_HitReact1'],
}
MUTE = 0.18  # 채도 낮추기(0~1)
COMP = {5120: 'b', 5121: 'B', 5122: 'h', 5123: 'H', 5125: 'I', 5126: 'f'}
NUM = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
NORM = {5121: 255.0, 5123: 65535.0}

def safe(n):
    return ''.join(c if c.isalnum() or c in '_-' else '_' for c in n)

def load(path):
    j = json.load(open(path))
    bufs = []
    for b in j['buffers']:
        u = b['uri']
        bufs.append(base64.b64decode(u.split(',', 1)[1]) if u.startswith('data:') else open(os.path.join(os.path.dirname(path), u), 'rb').read())
    def acc(i):
        a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
        n = NUM[a['type']]; c = COMP[a['componentType']]; sz = struct.calcsize(c)
        stride = bv.get('byteStride', n * sz); off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        data = bufs[bv['buffer']]; out = []
        for k in range(a['count']):
            v = struct.unpack_from('<' + c * n, data, off + k * stride)
            if a.get('normalized'): v = tuple(x / NORM[a['componentType']] for x in v)
            out.append(v)
        return out
    return j, acc

# 4x4 (열 우선) 행렬 도구
def mat_trs(t=(0, 0, 0), r=(0, 0, 0, 1), s=(1, 1, 1)):
    x, y, z, w = r
    m = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
         2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
         2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
         t[0], t[1], t[2], 1]
    for c in range(3):
        for rr in range(3): m[c * 4 + rr] *= s[c]
    return m
def mul(a, b):
    return [sum(a[k * 4 + r] * b[c * 4 + k] for k in range(4)) for c in range(4) for r in range(4)]
def inv(m):
    # 아핀 역행렬
    a = [[m[c * 4 + r] for c in range(3)] for r in range(3)]
    det = (a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]))
    b = [[0] * 3 for _ in range(3)]
    for r in range(3):
        for c in range(3):
            rr = [i for i in range(3) if i != c]; cc = [i for i in range(3) if i != r]
            minor = a[rr[0]][cc[0]] * a[rr[1]][cc[1]] - a[rr[0]][cc[1]] * a[rr[1]][cc[0]]
            b[r][c] = ((-1) ** (r + c)) * minor / det
    t = [m[12], m[13], m[14]]
    out = [0] * 16
    for c in range(3):
        for r in range(3): out[c * 4 + r] = b[r][c]
    for r in range(3): out[12 + r] = -sum(b[r][k] * t[k] for k in range(3))
    out[15] = 1
    return out
def xform(m, p, w=1):
    return tuple(m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r] * w for r in range(3))

def forge(src, name, out):
    j, acc = load(src)
    N = j['nodes']; skin = j['skins'][0]; joints = skin['joints']
    jidx = {n: i for i, n in enumerate(joints)}
    parent = {c: i for i, nd in enumerate(N) for c in nd.get('children', [])}
    ibm = acc(skin['inverseBindMatrices'])
    pos, nor, col, jo, we, idx = [], [], [], [], [], []
    def color(mi):
        f = j['materials'][mi].get('pbrMetallicRoughness', {}).get('baseColorFactor', [1, 1, 1, 1])[:3]
        l = 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]
        return [x + (l - x) * MUTE for x in f]
    for ni, nd in enumerate(N):
        if 'mesh' not in nd: continue
        mesh = j['meshes'][nd['mesh']]
        rigid = None
        if 'skin' not in nd:
            # 뼈에 붙은 조각: 붙은 뼈의 bind 자세 월드 행렬 × 제 자리
            b = parent[ni]
            bw = inv(list(ibm[jidx[b]]))
            rigid = (jidx[b], mul(bw, mat_trs(nd.get('translation', (0, 0, 0)), nd.get('rotation', (0, 0, 0, 1)), nd.get('scale', (1, 1, 1)))))
        for p in mesh['primitives']:
            A = p['attributes']; base = len(pos)
            P = acc(A['POSITION']); Nn = acc(A['NORMAL']); c = color(p['material'])
            vc = acc(A['COLOR_0']) if 'COLOR_0' in A else None
            for k in range(len(P)):
                if rigid:
                    pos.append(xform(rigid[1], P[k])); n = xform(rigid[1], Nn[k], 0); L = math.sqrt(sum(x * x for x in n)) or 1
                    nor.append(tuple(x / L for x in n)); jo.append((rigid[0], 0, 0, 0)); we.append((1, 0, 0, 0))
                else:
                    pos.append(P[k]); nor.append(Nn[k])
                if vc: col.append(tuple(c[i] * vc[k][i] for i in range(3)))
                else: col.append(tuple(c))
            if not rigid:
                jo += acc(A['JOINTS_0']); we += acc(A['WEIGHTS_0'])
            idx += [base + i[0] for i in acc(p['indices'])]
    bones = []
    for i, n in enumerate(joints):
        nd = N[n]; pj = parent.get(n)
        bones.append({'name': safe(nd['name']), 'parent': jidx.get(pj, -1), 't': nd.get('translation', [0, 0, 0]), 'r': nd.get('rotation', [0, 0, 0, 1]), 's': nd.get('scale', [1, 1, 1])})
    bin_ = bytearray(); meta = {'name': name, 'bones': bones, 'clips': {}}
    def put(key, fmt, rows):
        off = len(bin_); flat = [x for r in rows for x in r]
        bin_.extend(struct.pack('<' + fmt * len(flat), *flat))
        while len(bin_) % 4: bin_.append(0)
        return {'offset': off, 'count': len(flat), 'type': {'f': 'f32', 'H': 'u16', 'B': 'u8', 'I': 'u32'}[fmt]}
    meta['attr'] = {
        'position': put('p', 'f', pos), 'normal': put('n', 'f', nor), 'color': put('c', 'f', col),
        'skinIndex': put('j', 'H', jo), 'skinWeight': put('w', 'f', we),
        'index': put('i', 'H' if len(pos) < 65536 else 'I', [(i,) for i in idx]),
        'ibm': put('m', 'f', ibm),
    }
    ys = [p[1] for p in pos]; zs = [p[2] for p in pos]
    meta['bounds'] = {'h': max(ys) - min(ys), 'z0': min(zs), 'z1': max(zs)}
    for a in j['animations']:
        if a['name'] not in KEEP[name]: continue
        tracks = []; dur = 0
        for ch in a['channels']:
            n = ch['target']['node']
            if n not in jidx: continue
            s = a['samplers'][ch['sampler']]
            tt = acc(s['input']); vv = acc(s['output'])
            dur = max(dur, tt[-1][0])
            tracks.append({'bone': jidx[n], 'path': ch['target']['path'], 'times': put('t', 'f', tt), 'values': put('v', 'f', vv)})
        meta['clips'][a['name']] = {'dur': dur, 'tracks': tracks}
    os.makedirs(out, exist_ok=True)
    stem = os.path.join(out, name.lower())
    open(stem + '.bin', 'wb').write(bin_)
    json.dump(meta, open(stem + '.json', 'w'), separators=(',', ':'))
    print(name, 'verts', len(pos), 'tris', len(idx) // 3, 'bones', len(bones), 'clips', list(meta['clips']), 'bin', len(bin_) // 1024, 'KB', 'h', round(meta['bounds']['h'], 2))

if __name__ == '__main__':
    src, out = sys.argv[1], sys.argv[2]
    for name in KEEP:
        forge(os.path.join(src, name + '.gltf'), name, out)
