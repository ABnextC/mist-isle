# blendforge.glbio — 게임 묶음 glb(natforge·propforge 꼴)를 numpy 배열로 읽는다
import json, struct
import numpy as np

DT = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8, 5120: np.int8, 5122: np.int16}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

def read(path):
    d = open(path, 'rb').read()
    jl = struct.unpack('<I', d[12:16])[0]
    g = json.loads(d[20:20 + jl])
    b0 = 20 + jl + 8
    def acc(i):
        a = g['accessors'][i]; bv = g['bufferViews'][a['bufferView']]
        dt = DT[a['componentType']]; n = NC[a['type']]
        arr = np.frombuffer(d, dtype=dt, count=a['count'] * n, offset=b0 + bv.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(a['count'], n)
        if a.get('normalized'):
            arr = arr.astype(np.float32) / {np.int8: 127, np.uint8: 255, np.uint16: 65535, np.int16: 32767}[dt]
        return arr.astype(np.float32) if arr.dtype.kind == 'f' or a.get('normalized') else arr
    models = {}
    for n in g['nodes']:
        if 'children' not in n: continue
        parts = []
        for c in n['children']:
            ch = g['nodes'][c]
            p = g['meshes'][ch['mesh']]['primitives'][0]
            at = {k: acc(v) for k, v in p['attributes'].items()}
            if at['NORMAL'].shape[1] == 4: at['NORMAL'] = at['NORMAL'][:, :3]
            parts.append((ch['name'].split('__')[-1], at, acc(p['indices']).ravel().astype(np.uint32)))
        models[n['name']] = parts
    return models
