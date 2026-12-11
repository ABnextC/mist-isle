# rockforge — Poly Haven 바위 스캔(CC0)을 게임 묶음으로 (v3.55)
# 사용: python3 -I tools/rockforge/rockforge.py <받은 폴더(모형마다 하위 폴더)> client/assets/rocks
#   받기: https://api.polyhaven.com/files/<id> 의 gltf 1k(.gltf·.bin·diff 질감)
# 스캔은 수만~수십만 삼각형이라: 위치로 이어 붙이고 → 줄이고(pyfqmr) → 새 uv를 펴고(xatlas) →
# 원본 면 위 가장 가까운 점의 uv로 색을 다시 굽는다(trimesh closest_point, 무게중심 보간). 법선 지도는 굽지 않는다(인스턴스 회전과 안 맞음).
# 모형은 바닥 y=0, 가로 반지름 1로 맞춘다(실제 크기는 rocks.json size에). 노드 이름 끝 __열쇠 = 질감 이름.
import json, os, struct, sys
import numpy as np
import pyfqmr, xatlas
from PIL import Image, ImageEnhance, ImageFilter
import trimesh

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
TEX = 1024  # v3.59 PC 화질: 512 → 1024
# 게임 이름: (원본 id, 노드 이름(없으면 첫 메시), 목표 삼각형, 채도, 밝기)
SPECS = {
    'boulder_a': ('boulder_01', None, 1000, 0.75, 1.0),
    'boulder_b': ('namaqualand_boulder_04', None, 1000, 0.55, 1.0),
    'rock_a': ('rock_07', None, 400, 0.8, 1.0),
    'rock_b': ('rock_09', None, 500, 0.8, 1.0),
    'stone_a': ('stone_01', None, 500, 0.8, 1.0),
    'moss_a': ('rock_moss_set_01', 'rock_moss_set_01_rock01', 700, 0.85, 1.0),
    'moss_b': ('rock_moss_set_01', 'rock_moss_set_01_rock05', 700, 0.85, 1.0),
    'moss_c': ('rock_moss_set_01', 'rock_moss_set_01_rock03', 600, 0.85, 1.0),
    'face_a': ('rock_face_01', None, 1300, 0.7, 1.0),
    'face_b': ('rock_face_02', None, 1200, 0.7, 1.0),
    'coast_a': ('coast_rocks_05', None, 1200, 0.7, 0.95),
    # 잔돌용 가벼운 판(몽돌·곁돌: 많이 깔린다)
    'peb_a': ('rock_07', None, 120, 0.8, 1.0),
    'peb_b': ('rock_moss_set_01', 'rock_moss_set_01_rock03', 120, 0.85, 1.0),
    'peb_c': ('stone_01', None, 120, 0.8, 1.0),
}

def load(id, node):
    d = f'{SRC}/{id}'
    g = json.load(open(f'{d}/{id}.gltf'))
    bufs = {}
    def acc(i):
        a = g['accessors'][i]; bv = g['bufferViews'][a['bufferView']]; b = g['buffers'][bv['buffer']]
        if b['uri'] not in bufs: bufs[b['uri']] = open(f"{d}/{b['uri']}", 'rb').read()
        dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[a['componentType']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        return np.frombuffer(bufs[b['uri']], dt, a['count'] * n, bv.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
    nd = next(n for n in g['nodes'] if 'mesh' in n and (node is None or n.get('name') == node))
    assert 'rotation' not in nd, id
    p = g['meshes'][nd['mesh']]['primitives'][0]
    P = acc(p['attributes']['POSITION']).astype(np.float64) * np.array(nd.get('scale', [1, 1, 1])) + np.array(nd.get('translation', [0, 0, 0]))
    UV = acc(p['attributes']['TEXCOORD_0']).astype(np.float64)
    F = acc(p['indices']).reshape(-1, 3).astype(np.int64)
    mat = g['materials'][p['material']]
    img = g['images'][g['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]['uri']
    return P, UV, F, Image.open(f'{d}/{img}').convert('RGB')

def bake(Pl, Fl, UVl, Ph, Fh, UVh, diff):
    """새 uv의 각 화소 → 줄인 면 위 점 → 원본 면 위 가장 가까운 점 → 그 점의 원본 uv → 원본 색"""
    hm = trimesh.Trimesh(Ph, Fh, process=False)
    D = np.asarray(diff).astype(np.float32)
    H, W = D.shape[:2]
    out = np.zeros((TEX, TEX, 3), np.float32)
    mask = np.zeros((TEX, TEX), bool)
    pts, pix = [], []
    for t in Fl:
        uv = UVl[t] * TEX
        x0, y0 = np.floor(uv.min(0)).astype(int); x1, y1 = np.ceil(uv.max(0)).astype(int)
        xs, ys = np.meshgrid(np.arange(max(0, x0), min(TEX, x1 + 1)), np.arange(max(0, y0), min(TEX, y1 + 1)))
        q = np.stack([xs.ravel() + 0.5, ys.ravel() + 0.5], 1)
        a, b, c = uv
        m = np.array([[b[0] - a[0], c[0] - a[0]], [b[1] - a[1], c[1] - a[1]]])
        if abs(np.linalg.det(m)) < 1e-12: continue
        l = np.linalg.solve(m, (q - a).T).T
        w = np.stack([1 - l[:, 0] - l[:, 1], l[:, 0], l[:, 1]], 1)
        ok = (w > -0.03).all(1)
        if not ok.any(): continue
        pts.append(w[ok] @ Pl[t]); pix.append(q[ok].astype(int))
    pts = np.concatenate(pts); pix = np.concatenate(pix)
    cp, _, tid = trimesh.proximity.closest_point(hm, pts)
    bc = trimesh.triangles.points_to_barycentric(hm.triangles[tid], cp)
    uvs = (UVh[Fh[tid]] * bc[:, :, None]).sum(1)
    u = np.clip(uvs[:, 0] * W, 0, W - 1).astype(int); v = np.clip(uvs[:, 1] * H, 0, H - 1).astype(int)  # glTF uv: 위가 0
    py = np.clip(pix[:, 1], 0, TEX - 1); px = np.clip(pix[:, 0], 0, TEX - 1)
    out[py, px] = D[v, u]; mask[py, px] = True
    # 틈 메우기(밉맵에서 검은 테가 안 생기게)
    img = Image.fromarray(out.astype(np.uint8)); mk = Image.fromarray((mask * 255).astype(np.uint8))
    for _ in range(8):
        grown = img.filter(ImageFilter.MaxFilter(3)); gm = mk.filter(ImageFilter.MaxFilter(3))
        img = Image.composite(img, grown, mk); mk = gm
    return img, int(mask.sum())

bin_ = bytearray(); views = []; accs = []; nodes = []; meshes = []; roots = []; meta = {}
def push(arr, comp, typ, target=None, normalized=False, minmax=False):
    while len(bin_) % 4: bin_.append(0)
    off = len(bin_); data = arr.tobytes(); bin_.extend(data)
    views.append({'buffer': 0, 'byteOffset': off, 'byteLength': len(data), **({'target': target} if target else {})})
    a = {'bufferView': len(views) - 1, 'componentType': comp, 'count': int(arr.shape[0]), 'type': typ}
    if normalized: a['normalized'] = True
    if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
    accs.append(a); return len(accs) - 1

for name, (id, node, target, sat, val) in SPECS.items():
    P, UV, F, diff = load(id, node)
    # 놓기: 가로 가운데·바닥 0, 가로 반지름 1
    lo, hi = P.min(0), P.max(0)
    c = (lo + hi) / 2
    r = max(hi[0] - lo[0], hi[2] - lo[2]) / 2
    Pn = (P - np.array([c[0], lo[1], c[2]])) / r
    # 위치로 이어 붙이기
    key = np.round(Pn * 1e5)
    u, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
    Pw = np.zeros((len(u), 3)); Pw[inv] = Pn
    Fw = inv[F]
    Fw = Fw[(Fw[:, 0] != Fw[:, 1]) & (Fw[:, 1] != Fw[:, 2]) & (Fw[:, 0] != Fw[:, 2])]
    s = pyfqmr.Simplify(); s.setMesh(Pw, Fw.astype(np.int32))
    s.simplify_mesh(target_count=target, aggressiveness=7, preserve_border=False, verbose=False)
    Vl, Fl, _ = s.getMesh()
    vmap, Fx, UVx = xatlas.parametrize(Vl.astype(np.float32), Fl.astype(np.uint32))
    Vx = Vl[vmap]
    col = ImageEnhance.Color(diff).enhance(sat)
    tex, cover = bake(Vx, Fx.astype(np.int64), UVx.astype(np.float64), Pn, F, UV, col)
    assert cover > TEX * TEX * 0.3, f'{name} 굽기 빈칸 {cover}'
    if val != 1.0: tex = Image.fromarray(np.clip(np.asarray(tex).astype(np.float32) * val, 0, 255).astype(np.uint8))
    tex.save(f'{OUT}/{name}.webp', quality=84, method=6)
    # 법선: 줄인 면에서 부드럽게
    fn = np.cross(Vx[Fx[:, 1]] - Vx[Fx[:, 0]], Vx[Fx[:, 2]] - Vx[Fx[:, 0]])
    vn = np.zeros_like(Vx)
    # 같은 자리 꼭짓점(uv 이음매로 갈라진 것)도 법선을 나눠 갖게 원래 위치 번호로 모은다
    acc_n = np.zeros_like(Vl)
    for k in range(3): np.add.at(acc_n, vmap[Fx[:, k]], fn)
    vn = acc_n[vmap]; vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-9
    pos = Vx.astype(np.float32)
    nq = np.concatenate([np.clip(np.round(vn * 127), -127, 127).astype(np.int8), np.zeros((len(vn), 1), np.int8)], 1)
    cq = np.full((len(pos), 4), 255, np.uint8)
    uvq = UVx.astype(np.float32).copy(); uvq[:, 1] = uvq[:, 1]  # flipY=false로 읽는다: 위가 0
    attrs = {'POSITION': push(pos, 5126, 'VEC3', 34962, minmax=True), 'NORMAL': push(nq, 5120, 'VEC4', 34962, True),
             'TEXCOORD_0': push(uvq, 5126, 'VEC2', 34962), 'COLOR_0': push(cq, 5121, 'VEC4', 34962, True)}
    big = len(pos) > 65535
    ia = push(Fx.astype(np.uint32 if big else np.uint16).reshape(-1, 1), 5125 if big else 5123, 'SCALAR', 34963)
    meshes.append({'primitives': [{'attributes': attrs, 'indices': ia}]})
    nodes.append({'name': f'{name}__{name}', 'mesh': len(meshes) - 1})
    nodes.append({'name': name, 'children': [len(nodes) - 1]}); roots.append(len(nodes) - 1)
    meta[name] = {'src': id, 'tris': int(len(Fx)), 'size': [round(float(r), 3), round(float((hi[1] - lo[1]) / r), 3)]}
    print(name, id, len(F), '->', len(Fx), flush=True)

gl = {'asset': {'version': '2.0', 'generator': 'rockforge'}, 'scene': 0, 'scenes': [{'nodes': roots}], 'nodes': nodes,
      'meshes': meshes, 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(bin_)}]}
js = json.dumps(gl, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
while len(bin_) % 4: bin_.append(0)
with open(f'{OUT}/rocks.glb', 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(bin_)))
    f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
    f.write(struct.pack('<II', len(bin_), 0x004E4942)); f.write(bin_)
json.dump({'models': meta, 'source': 'Poly Haven (CC0) — polyhaven.com'}, open(f'{OUT}/rocks.json', 'w'), indent=1)
print('glb', len(bin_) // 1024, 'KB')
