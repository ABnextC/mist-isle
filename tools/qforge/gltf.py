# 작은 glTF 2.0 읽개(numpy): 노드 변환·스킨·프리미티브 속성. Quaternius 캐릭터 변환(qforge)용.
import json, os, struct
import numpy as np

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def quat_mat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def node_local(n):
    if 'matrix' in n:
        return np.array(n['matrix'], dtype=np.float64).reshape(4, 4).T
    M = np.eye(4)
    R = quat_mat(n.get('rotation', [0, 0, 0, 1]))
    S = np.diag(n.get('scale', [1, 1, 1]))
    M[:3, :3] = R @ S
    M[:3, 3] = n.get('translation', [0, 0, 0])
    return M


class Gltf:
    def __init__(self, path):
        self.path = path
        self.dir = os.path.dirname(path)
        if path.endswith('.glb'):
            raw = open(path, 'rb').read()
            ln = struct.unpack('<I', raw[12:16])[0]
            self.g = json.loads(raw[20:20 + ln])
            o = 20 + ln
            bl = struct.unpack('<I', raw[o:o + 4])[0]
            self.bufs = [raw[o + 8:o + 8 + bl]]
        else:
            self.g = json.load(open(path))
            self.bufs = [open(os.path.join(self.dir, b['uri']), 'rb').read() for b in self.g['buffers']]
        g = self.g
        self.parent = {}
        for i, n in enumerate(g['nodes']):
            for c in n.get('children', []):
                self.parent[c] = i
        self.world = [None] * len(g['nodes'])
        for i in range(len(g['nodes'])):
            self._w(i)
        self.names = [n.get('name', str(i)) for i, n in enumerate(g['nodes'])]

    def _w(self, i):
        if self.world[i] is not None:
            return self.world[i]
        L = node_local(self.g['nodes'][i])
        p = self.parent.get(i)
        self.world[i] = L if p is None else self._w(p) @ L
        return self.world[i]

    def acc(self, i):
        a = self.g['accessors'][i]
        bv = self.g['bufferViews'][a['bufferView']]
        dt = np.dtype(CT[a['componentType']])
        n = NC[a['type']]
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        stride = bv.get('byteStride', 0)
        buf = self.bufs[bv['buffer']]
        if stride and stride != dt.itemsize * n:
            arr = np.ndarray((a['count'], n), dtype=dt, buffer=buf, offset=off, strides=(stride, dt.itemsize))
        else:
            arr = np.frombuffer(buf, dtype=dt, count=a['count'] * n, offset=off).reshape(a['count'], n)
        arr = arr.astype(np.float64) if dt != np.float32 or True else arr
        if a.get('normalized'):
            arr = arr / float(np.iinfo(dt).max)
        return arr

    def mesh_nodes(self):
        return [(i, n) for i, n in enumerate(self.g['nodes']) if 'mesh' in n]

    def skin_joints(self, si=0):
        s = self.g['skins'][si]
        ibm = self.acc(s['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
        return s['joints'], ibm

    def prim_world(self, node_i, prim):
        """정지 자세(노드 TRS)로 스킨을 입힌 세계 좌표 꼭짓점·법선과 (관절 이름, 무게)."""
        n = self.g['nodes'][node_i]
        A = prim['attributes']
        P = self.acc(A['POSITION'])
        N = self.acc(A['NORMAL']) if 'NORMAL' in A else np.zeros_like(P)
        out = {'uv': self.acc(A['TEXCOORD_0']) if 'TEXCOORD_0' in A else None}
        if 'skin' in n and 'JOINTS_0' in A:
            joints, ibm = self.skin_joints(n['skin'])
            J = self.acc(A['JOINTS_0']).astype(int)
            W = self.acc(A['WEIGHTS_0'])
            W = W / np.maximum(W.sum(1, keepdims=True), 1e-9)
            Ms = np.stack([self.world[j] @ ibm[k] for k, j in enumerate(joints)])
            Ph = np.c_[P, np.ones(len(P))]
            Pw = np.zeros((len(P), 3)); Nw = np.zeros((len(P), 3))
            for c in range(4):
                Mc = Ms[J[:, c]]
                Pw += W[:, c:c + 1] * np.einsum('nij,nj->ni', Mc, Ph)[:, :3]
                Nw += W[:, c:c + 1] * np.einsum('nij,nj->ni', Mc[:, :3, :3], N)
            out['J'] = np.array([self.names[j] for j in joints])[J]
            out['W'] = W
        else:
            M = self.world[node_i]
            Pw = (np.c_[P, np.ones(len(P))] @ M.T)[:, :3]
            Nw = N @ M[:3, :3].T
            out['J'] = None; out['W'] = None
        Nw /= np.maximum(np.linalg.norm(Nw, axis=1, keepdims=True), 1e-9)
        out['P'] = Pw; out['N'] = Nw
        out['index'] = self.acc(prim['indices']).astype(np.int64).ravel()
        return out

    def joint_world(self, name):
        return self.world[self.names.index(name)]
