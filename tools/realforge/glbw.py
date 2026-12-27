"""natkit.js가 읽는 꼴의 glb 쓰기: 맨 위 노드 = 모형, 아래 노드 `모형__재질열쇠`. 자리 float, 법선 byte, uv ushort(0~1 안)·float, 색 ubyte."""
import json, struct
import numpy as np


def write(path, models):
    J = dict(asset=dict(version='2.0', generator='mist-isle realforge'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], buffers=[{}], extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'])
    blob = bytearray()

    def acc(a, ct, ty, norm=False, target=34962, mm=False):
        while len(blob) % 4:
            blob.append(0)
        J['bufferViews'].append(dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, target=target))
        blob.extend(a.tobytes())
        d = dict(bufferView=len(J['bufferViews']) - 1, componentType=ct, count=len(a), type=ty)
        if norm:
            d['normalized'] = True
        if mm:
            d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
        J['accessors'].append(d)
        return len(J['accessors']) - 1
    for name, parts in models.items():
        ch = []
        for key, (p, n, u, c, i) in parts.items():
            if not len(i):
                continue
            p = np.asarray(p, np.float32)
            n = np.asarray(n, np.float64)
            n4 = np.zeros((len(p), 4), np.int8)
            n4[:, :3] = np.round(n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9) * 127)
            c4 = np.full((len(p), 4), 255, np.uint8)
            c4[:, :3] = np.clip(np.asarray(c) * 255, 0, 255)
            at = dict(POSITION=acc(p, 5126, 'VEC3', mm=True), NORMAL=acc(n4, 5120, 'VEC4', True), COLOR_0=acc(c4, 5121, 'VEC4', True))
            u = np.asarray(u, np.float64)
            at['TEXCOORD_0'] = acc(np.round(u * 65535).astype(np.uint16), 5123, 'VEC2', True) if u.min() >= 0 and u.max() <= 1 else acc(u.astype(np.float32), 5126, 'VEC2')
            ix = acc(np.asarray(i, np.uint32), 5125, 'SCALAR', target=34963) if len(p) > 65535 else acc(np.asarray(i, np.uint16), 5123, 'SCALAR', target=34963)
            J['meshes'].append(dict(name=f'{name}__{key}', primitives=[dict(attributes=at, indices=ix)]))
            J['nodes'].append(dict(name=f'{name}__{key}', mesh=len(J['meshes']) - 1))
            ch.append(len(J['nodes']) - 1)
        J['nodes'].append(dict(name=name, children=ch))
        J['scenes'][0]['nodes'].append(len(J['nodes']) - 1)
    while len(blob) % 4:
        blob.append(0)
    J['buffers'][0]['byteLength'] = len(blob)
    s = json.dumps(J, separators=(',', ':')).encode()
    s += b' ' * (-len(s) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(s) + len(blob)) + struct.pack('<II', len(s), 0x4E4F534A) + s + struct.pack('<II', len(blob), 0x004E4942) + blob)
