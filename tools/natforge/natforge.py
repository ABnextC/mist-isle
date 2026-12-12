# natforge — Quaternius Stylized Nature MegaKit(CC0 무료판)을 게임 자연 묶음으로 (v3.52)
# 사용: python3 -I tools/natforge/natforge.py '<팩>/glTF' client/assets/nature
# 고른 모형만 한 glb(nature.glb)에 담고, 질감은 색을 차분하게 눌러 webp로 줄인다.
# glb 구조: 맨 위 노드 = 모형 하나, 그 아래 노드 이름 끝(…__leafCommon) = 게임 재질 열쇠.
# 꼭짓점: 위치 f32, 법선 i8 정규화, uv f32, 색 u8 정규화(줄기 그늘·풀 밑동 어둠), 색인 u16/u32.
import json, sys, os, struct
import numpy as np
from PIL import Image, ImageEnhance

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)

# 모형 → 쓸지 여부. 재질 이름 → 게임 재질 열쇠
MODELS = (
    [f'CommonTree_{i}' for i in range(1, 6)] + [f'Pine_{i}' for i in range(1, 6)] +
    ['TwistedTree_1', 'TwistedTree_3', 'TwistedTree_5', 'DeadTree_1', 'DeadTree_2', 'DeadTree_4'] +  # 지역별 숲(v3.56)
    ['Bush_Common', 'Bush_Common_Flowers', 'Fern_1', 'Plant_1', 'Plant_1_Big', 'Plant_7', 'Plant_7_Big',
     'Clover_1', 'Flower_3_Group', 'Flower_3_Single', 'Flower_4_Single', 'Mushroom_Common', 'Mushroom_Laetiporus', 'Pebble_Round_2', 'Pebble_Square_3'] +
    ['Grass_Common_Short', 'Grass_Common_Tall', 'Grass_Wispy_Short']
)
MAT = {
    'Bark_NormalTree': 'bark', 'Bark_DeadTree': 'barkDead', 'Bark_TwistedTree': 'barkTwisted',
    'Leaves_NormalTree': 'leafCommon', 'Leaves_Pine': 'leafPine', 'Leaves_TwistedTree': 'leafBush',
    'Leaves': 'leaves', 'Flowers': 'flowers', 'Grass': 'grass', 'Mushrooms': 'mush',
    'Rocks': 'rocks', 'PathRocks': 'pathRocks',
}
# 질감: 열쇠 → (원본, 크기, 색 조정). sat=채도 배율, val=밝기 배율, warm=(r,g,b) 곱
GREEN = dict(sat=0.62, val=0.78, mul=(0.92, 1.0, 0.86))
# 파란·빨간·보라 잎까지 모두 풀빛으로(밝기만 남긴다). 가을빛은 게임 계절 셰이더가 다시 칠한다
LEAFG = dict(sat=1, val=1, mul=(1, 1, 1), green=(0.30, 0.42, 0.16))
TEX = {  # v3.59 PC 화질: 질감 크기 두 배
    'bark': ('Bark_NormalTree.png', 2048, dict(sat=0.55, val=0.72, mul=(1.0, 0.95, 0.9))),
    'barkN': ('Bark_NormalTree_Normal.png', 1024, None),
    # 지역별 숲(v3.56): 굽은 나무(늪·만·무쇠목)와 마른 나무(늪·잿빛 능선·심장)
    'barkTwisted': ('Bark_TwistedTree.png', 1024, dict(sat=0.55, val=0.72, mul=(1.0, 0.95, 0.9))),
    'barkDead': ('Bark_DeadTree.png', 1024, dict(sat=0.5, val=0.7, mul=(1.0, 0.96, 0.92))),
    'leafCommon': ('Leaves_NormalTree_C.png', 1024, GREEN),
    'leafPine': ('Leaf_Pine_C.png', 1024, dict(sat=0.6, val=0.85, mul=(0.95, 1.0, 0.92))),
    'leafBush': ('Leaves_TwistedTree_C.png', 1024, LEAFG),
    'leaves': ('Leaves.png', 2048, LEAFG),
    'flowers': ('Flowers.png', 1024, dict(sat=0.8, val=0.9, mul=(1, 1, 1))),
    'grass': ('Grass.png', 256, None),
    'mush': ('Mushrooms.png', 512, dict(sat=0.75, val=0.9, mul=(1, 1, 1))),
    'pathRocks': ('PathRocks_Diffuse.png', 512, dict(sat=0.5, val=0.9, mul=(1, 0.98, 0.95))),
}
# 원본 잎 질감은 파란·빨간 잎이 섞인 아틀라스라 초록 잎만 눌러야 한다(GREEN은 전체에 같게 건다. 가을빛은 셰이더 계절색이 맡는다)

def load(name):
    g = json.load(open(f'{SRC}/{name}.gltf'))
    bins = {}
    def acc(i):
        a = g['accessors'][i]; bv = g['bufferViews'][a['bufferView']]; b = g['buffers'][bv['buffer']]
        if b['uri'] not in bins: bins[b['uri']] = open(f"{SRC}/{b['uri']}", 'rb').read()
        dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}[a['componentType']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        arr = np.frombuffer(bins[b['uri']], dtype=dt, count=a['count'] * n, offset=off).reshape(a['count'], n)
        if a.get('normalized') or (dt == np.uint16 and n == 4 and a['type'] == 'VEC4' and 'COLOR' in str(i)):
            pass
        return arr, a
    prims = []
    node = g['nodes'][0]
    assert node.get('mesh') == 0 and 'rotation' not in node and 'scale' not in node, name
    for p in g['meshes'][0]['primitives']:
        mname = g['materials'][p['material']]['name']
        at = {}
        for k, v in p['attributes'].items():
            arr, a = acc(v)
            if arr.dtype == np.uint16 and k.startswith('COLOR'): arr = arr.astype(np.float32) / 65535
            elif arr.dtype == np.uint8 and k.startswith('COLOR'): arr = arr.astype(np.float32) / 255
            at[k] = arr.astype(np.float32) if arr.dtype != np.float32 else arr
        idx, _ = acc(p['indices'])
        prims.append((MAT[mname], at, idx.ravel().astype(np.uint32)))
    return prims

# glb 쓰기
bin_ = bytearray(); views = []; accs = []; nodes = []; meshes = []; roots = []
def push(arr, comp, typ, target=None, normalized=False, minmax=False):
    while len(bin_) % 4: bin_.append(0)
    off = len(bin_); data = arr.tobytes(); bin_.extend(data)
    v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(data)}
    if target: v['target'] = target
    views.append(v)
    a = {'bufferView': len(views) - 1, 'componentType': comp, 'count': int(arr.shape[0]), 'type': typ}
    if normalized: a['normalized'] = True
    if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
    accs.append(a)
    return len(accs) - 1

def comps(idx, n):
    par = np.arange(n)
    def f(x):
        r = x
        while par[r] != r: r = par[r]
        while par[x] != r: par[x], x = r, par[x]
        return r
    for a, b, c in idx.reshape(-1, 3):
        ra, rb, rc = f(a), f(b), f(c)
        par[rb] = ra; par[rc] = ra
    root = np.array([f(i) for i in range(n)])
    return root

def far_version(prims, seed, cell=0.3, near=False):
    # 먼 나무: 줄기는 큰 덩이(몸통) 몇 개만, 잎 카드는 둘에 하나만 남기고 남은 카드를 키운다
    rng = np.random.default_rng(seed)
    out = []
    for key, at, idx in prims:
        n = len(at['POSITION']); root = comps(idx, n)
        tri_root = root[idx.reshape(-1, 3)[:, 0]]
        ids, cnt = np.unique(tri_root, return_counts=True)
        if key.startswith('bark'):
            # 꼭짓점 묶기(격자 0.3m): 같은 칸의 점을 하나로, 찌그러진 삼각형은 버린다
            pos = at['POSITION']
            q = np.floor(pos / cell).astype(np.int64)
            _, rep, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
            inv = inv.ravel()
            t = inv[idx.reshape(-1, 3)]
            ok = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])
            t = np.unique(np.sort(t[ok], 1), axis=0) if False else t[ok]
            at3 = {k: v[rep] for k, v in at.items()}
            at3['POSITION'] = np.stack([np.bincount(inv, pos[:, j]) / np.bincount(inv) for j in range(3)], 1).astype(np.float32)
            out.append((key, at3, t.ravel().astype(np.uint32)))
            continue
        elif near:
            out.append((key, at, idx))
            continue
        else:
            keep = set(ids[rng.random(len(ids)) < 0.5].tolist())
            pos = at['POSITION'].copy()
            for r in keep:
                vs = np.where(root == r)[0]
                c = pos[vs].mean(0)
                pos[vs] = c + (pos[vs] - c) * 1.35
            at2 = dict(at); at2['POSITION'] = pos
        tri = idx.reshape(-1, 3)[np.isin(tri_root, list(keep))]
        used = np.unique(tri)
        remap = np.full(n, -1, np.int64); remap[used] = np.arange(len(used))
        at3 = {k: v[used] for k, v in at2.items()}
        out.append((key, at3, remap[tri].ravel().astype(np.uint32)))
    return out

FAR = [m for m in MODELS if 'Tree' in m or m.startswith('Pine')]
# v3.80: 나무 LOD는 Blender(bpy) 줄이기로 만든다(tools/blendforge/lod.py). --grid면 예전 격자 묶기(bpy 없을 때).
#   _mid(중간 거리): 줄기 35%, 잎 그대로. _far(먼 거리): 줄기 10%, 잎 카드 절반(전나무는 62%)을 남겨 키운다.
#   굽은·마른 나무 가까운 판도 격자 대신 Collapse로 줄인다(굽은 70%, 마른 60%).
USE_BLENDER = '--grid' not in sys.argv
if USE_BLENDER:
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'blendforge'))
    import lod as blod
LOD_BARK = {'mid': 0.35, 'far': 0.10}
NEAR_BARK = {'TwistedTree': 0.70, 'DeadTree': 0.60}

def blender_version(name, prims, level):
    out = []
    fam = name.split('_')[0]
    for key, at, idx in prims:
        if key.startswith('bark'):
            r = LOD_BARK.get(level, NEAR_BARK.get(fam, 1.0))
            if r < 1:
                at, idx, _ = blod.decimate(at, idx, r)
        elif level == 'mid':
            at = 'SHARE'  # 잎은 가까운 판과 같다 → 같은 메시를 가리킨다(파일·GPU 메모리 절약)
        elif level == 'far':
            pine = fam == 'Pine'
            at, idx = blod.drop_cards(at, idx, 0.62 if pine else 0.5, 1.3 if pine else 1.35, len(name) + 4, comps)
        out.append((key, at, idx))
    return out

stats = {}
MESH_OF, TRIS_OF = {}, {}
NAMES = MODELS + [m + '_far' for m in FAR] + ([m + '_mid' for m in FAR] if USE_BLENDER else [])
for name in NAMES:
    if USE_BLENDER:
        base = name.rsplit('_', 1)[0] if name.endswith(('_far', '_mid')) else name
        level = name.rsplit('_', 1)[1] if base != name else 'near'
        prims = blender_version(name, load(base), level)
    else:
        prims = far_version(load(name[:-4]), len(name), cell=0.5 if name.startswith(('TwistedTree', 'DeadTree')) else 0.3) if name.endswith('_far') else load(name)
        # 굽은·마른 나무(v3.56)는 줄기 면이 많아 가까운 판도 꼭짓점을 12cm 격자로 묶는다
        if not name.endswith('_far') and name.startswith(('TwistedTree', 'DeadTree')): prims = far_version(prims, 0, cell=0.12, near=True)
    # 굽은 나무 잎은 덤불과 같은 질감이지만 더 짙은 재질(leafTwisted)로 그린다
    if name.startswith('TwistedTree'): prims = [('leafTwisted' if k == 'leafBush' else k, a, i) for k, a, i in prims]
    kids = []
    tris = 0
    base = name.rsplit('_', 1)[0] if name.endswith(('_far', '_mid')) else name
    for key, at, idx in prims:
        if isinstance(at, str):  # 'SHARE': 가까운 판 메시를 그대로 가리킨다
            nodes.append({'name': f'{name}__{key}', 'mesh': MESH_OF[(base, key)]})
            kids.append(len(nodes) - 1)
            tris += TRIS_OF[(base, key)]
            continue
        pos = at['POSITION']; nor = at['NORMAL']; uv = at['TEXCOORD_0']
        col = at.get('COLOR_0')
        if col is None: col = np.ones((len(pos), 4), np.float32)
        nq = np.clip(np.round(nor * 127), -127, 127).astype(np.int8)
        nq = np.concatenate([nq, np.zeros((len(nq), 1), np.int8)], 1)
        cq = np.clip(np.round(col[:, :3] * 255), 0, 255).astype(np.uint8)
        cq = np.concatenate([cq, np.full((len(cq), 1), 255, np.uint8)], 1)
        big = len(pos) > 65535
        attrs = {
            'POSITION': push(pos.astype(np.float32), 5126, 'VEC3', 34962, minmax=True),
            'NORMAL': push(nq, 5120, 'VEC4', 34962, normalized=True),
            'TEXCOORD_0': push(uv.astype(np.float32), 5126, 'VEC2', 34962),
            'COLOR_0': push(cq, 5121, 'VEC4', 34962, normalized=True),
        }
        ia = push(idx.astype(np.uint32 if big else np.uint16).reshape(-1, 1), 5125 if big else 5123, 'SCALAR', 34963)
        meshes.append({'primitives': [{'attributes': attrs, 'indices': ia}]})
        nodes.append({'name': f'{name}__{key}', 'mesh': len(meshes) - 1})
        MESH_OF[(name, key)] = len(meshes) - 1; TRIS_OF[(name, key)] = len(idx) // 3
        kids.append(len(nodes) - 1)
        tris += len(idx) // 3
    nodes.append({'name': name, 'children': kids})
    roots.append(len(nodes) - 1)
    stats[name] = tris

gl = {'asset': {'version': '2.0', 'generator': 'natforge'}, 'scene': 0, 'scenes': [{'nodes': roots}],
      'nodes': nodes, 'meshes': meshes, 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(bin_)}]}
js = json.dumps(gl, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
while len(bin_) % 4: bin_.append(0)
with open(f'{OUT}/nature.glb', 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)))
    f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
    f.write(struct.pack('<II', len(bin_), 0x004E4942)); f.write(bin_)

def grade(im, g):
    rgb = im.convert('RGB'); a = im.getchannel('A') if 'A' in im.getbands() else None
    if g and g.get('green'):
        arr = np.asarray(rgb).astype(np.float32) / 255
        L = arr @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        al = np.asarray(a) > 40 if a is not None else np.ones(L.shape, bool)
        L = L / max(np.median(L[al]), 1e-3)  # 잎마다 밝기 차이는 남기고 평균은 맞춘다
        L = 0.55 + (L - 1) * 0.6 + 0.45
        out = np.clip(L[..., None] * np.array(g['green'], np.float32) * 1.25, 0, 1)
        rgb = Image.fromarray((out * 255).astype(np.uint8))
    elif g:
        rgb = ImageEnhance.Color(rgb).enhance(g['sat'])
        arr = np.asarray(rgb).astype(np.float32) * g['val'] * np.array(g['mul'], np.float32)
        rgb = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    if a is not None:
        # 투명한 곳의 색을 잎 색으로 번지게(밉맵 가장자리가 분홍·검정으로 물들지 않게)
        arr = np.asarray(rgb).astype(np.float32); al = np.asarray(a) > 40
        if al.any():
            mean = arr[al].mean(0)
            arr[~al] = mean
        rgb = Image.fromarray(arr.astype(np.uint8)); rgb.putalpha(a)
    return rgb

for key, (src, size, g) in TEX.items():
    im = Image.open(f'{SRC}/{src}')
    im = grade(im, g) if not key.endswith('N') else im.convert('RGB')
    im = im.resize((size, size), Image.LANCZOS)
    im.save(f'{OUT}/{key}.webp', quality=88 if not key.endswith('N') else 92, method=6)

meta = {'models': stats, 'source': 'Quaternius Stylized Nature MegaKit [Standard] (CC0)'}
json.dump(meta, open(f'{OUT}/nature.json', 'w'), ensure_ascii=False, indent=1)
print('glb', len(bin_) // 1024, 'KB', 'tris', sum(stats.values()))
for k, v in stats.items(): print(f'  {k} {v}')
