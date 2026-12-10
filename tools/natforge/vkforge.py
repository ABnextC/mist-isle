# vkforge — Medieval Village MegaKit(CC0 무료판) 모듈을 게임 묶음으로 (v3.53)
# 사용: python3 -I tools/natforge/vkforge.py '<팩>' client/assets/village
# 창틀·덧문·문틀·굴뚝·버팀대·덩굴·울타리 등을 한 glb(village.glb)에. 노드 이름 끝 __열쇠 = 게임 재질.
# 유리는 게임 'window' 재질(밤에 불빛)을 쓴다. 질감은 나무 장식·덩굴·쇠 장식·막돌만.
import json, sys, os, struct
import numpy as np
from PIL import Image, ImageEnhance

PACK, OUT = sys.argv[1], sys.argv[2]
SRC = f'{PACK}/glTF'
TEXD = f'{PACK}/Textures'
os.makedirs(OUT, exist_ok=True)
MODELS = ['Window_Wide_Flat1', 'Window_Thin_Round1', 'Window_Wide_Round1', 'Window_Thin_Flat1',
          'WindowShutters_Wide_Flat_Open', 'WindowShutters_Thin_Round_Open', 'WindowShutters_Thin_Flat_Open', 'WindowShutters_Wide_Flat_Closed',
          'DoorFrame_Flat_WoodDark', 'DoorFrame_Round_WoodDark', 'Door_4_Flat', 'Door_8_Round',
          'Prop_Chimney2', 'Prop_Support', 'Roof_Support2', 'Prop_Vine1', 'Prop_Vine2', 'Prop_Vine4', 'Prop_Vine5', 'Prop_Vine6',
          'Balcony_Cross_Straight', 'Prop_WoodenFence_Single', 'Prop_WoodenFence_Extension1', 'Prop_ExteriorBorder_Straight1',
          'Prop_ExteriorBorder_Corner', 'Prop_Wagon', 'Prop_Crate']
MAT = {'MI_WoodTrim': 'vkTrim', 'MI_WoodTrim_Wear': 'vkTrim', 'MI_WindowGlass': 'window', 'MI_MetalOrnaments': 'vkMetal',
       'MI_Vine': 'vkVine', 'MI_UnevenBrick': 'vkStone', 'MI_RockTrim': 'vkRock', 'MI_Plaster': 'vkPlaster', 'MI_Brick': 'vkStone'}
TEX = {  # 열쇠: (원본, 크기, 채도, 밝기)
    'vkTrim': ('T_WoodTrim_BaseColor.png', 1024, 0.7, 0.85), 'vkTrimN': ('Normals Godot-Unity/T_WoodTrim_Normal.png', 512, None, None),
    'vkMetal': ('T_MetalOrnaments_BaseColor.png', 256, 0.6, 0.9),
    'vkVine': ('T_VineLeaf_png.png', 256, 1.0, 1.0),
    'vkStone': ('T_UnevenBrick_BaseColor.png', 512, 0.8, 0.95), 'vkStoneN': ('Normals Godot-Unity/T_UnevenBrick_Normal.png', 256, None, None),
    'vkRock': ('T_RockTrim_BaseColor.png', 512, 0.7, 0.95),
}

def load(name):
    g = json.load(open(f'{SRC}/{name}.gltf'))
    bins = {}
    def acc(i):
        a = g['accessors'][i]; bv = g['bufferViews'][a['bufferView']]; b = g['buffers'][bv['buffer']]
        if b['uri'] not in bins: bins[b['uri']] = open(f"{SRC}/{b['uri']}", 'rb').read()
        dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}[a['componentType']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(bins[b['uri']], dtype=dt, count=a['count'] * n, offset=off).reshape(a['count'], n)
    nd = g['nodes'][0]
    assert 'rotation' not in nd and 'scale' not in nd, name
    T = np.array(nd.get('translation', [0, 0, 0]), np.float32)
    out = []
    for p in g['meshes'][0]['primitives']:
        m = g['materials'][p['material']]
        key = MAT[m['name']]
        at = {k: acc(p['attributes'][k]).astype(np.float32) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0')}
        at['POSITION'] = at['POSITION'] + T
        col = np.ones((len(at['POSITION']), 3), np.float32)
        f = m.get('pbrMetallicRoughness', {}).get('baseColorFactor')
        if key == 'vkVine': col[:] = (0.40, 0.52, 0.27)  # 덩굴 색 곱(질감은 흰 잎). 원색(0.1,0.35,0)은 너무 쨍해 눌렀다
        out.append((key, at, col, acc(p['indices']).ravel().astype(np.uint32)))
    return out

bin_ = bytearray(); views = []; accs = []; nodes = []; meshes = []; roots = []
def push(arr, comp, typ, target=None, normalized=False, minmax=False):
    while len(bin_) % 4: bin_.append(0)
    off = len(bin_); data = arr.tobytes(); bin_.extend(data)
    views.append({'buffer': 0, 'byteOffset': off, 'byteLength': len(data), **({'target': target} if target else {})})
    a = {'bufferView': len(views) - 1, 'componentType': comp, 'count': int(arr.shape[0]), 'type': typ}
    if normalized: a['normalized'] = True
    if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
    accs.append(a); return len(accs) - 1
stats = {}
for name in MODELS:
    kids = []; tris = 0
    for key, at, col, idx in load(name):
        nq = np.concatenate([np.clip(np.round(at['NORMAL'] * 127), -127, 127).astype(np.int8), np.zeros((len(idx) and len(at['NORMAL']), 1), np.int8)], 1)
        cq = np.concatenate([np.clip(np.round(col * 255), 0, 255).astype(np.uint8), np.full((len(col), 1), 255, np.uint8)], 1)
        big = len(at['POSITION']) > 65535
        attrs = {'POSITION': push(at['POSITION'], 5126, 'VEC3', 34962, minmax=True), 'NORMAL': push(nq, 5120, 'VEC4', 34962, True),
                 'TEXCOORD_0': push(at['TEXCOORD_0'], 5126, 'VEC2', 34962), 'COLOR_0': push(cq, 5121, 'VEC4', 34962, True)}
        ia = push(idx.astype(np.uint32 if big else np.uint16).reshape(-1, 1), 5125 if big else 5123, 'SCALAR', 34963)
        meshes.append({'primitives': [{'attributes': attrs, 'indices': ia}]})
        nodes.append({'name': f'{name}__{key}', 'mesh': len(meshes) - 1}); kids.append(len(nodes) - 1)
        tris += len(idx) // 3
    nodes.append({'name': name, 'children': kids}); roots.append(len(nodes) - 1); stats[name] = tris
gl = {'asset': {'version': '2.0', 'generator': 'vkforge'}, 'scene': 0, 'scenes': [{'nodes': roots}], 'nodes': nodes,
      'meshes': meshes, 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(bin_)}]}
js = json.dumps(gl, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
while len(bin_) % 4: bin_.append(0)
with open(f'{OUT}/village.glb', 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(bin_)))
    f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
    f.write(struct.pack('<II', len(bin_), 0x004E4942)); f.write(bin_)
for key, (src, size, sat, val) in TEX.items():
    im = Image.open(f'{TEXD}/{src}' if os.path.exists(f'{TEXD}/{src}') else f'{SRC}/{src}')
    if sat is not None:
        a = im.getchannel('A') if 'A' in im.getbands() else None
        rgb = ImageEnhance.Color(im.convert('RGB')).enhance(sat)
        rgb = Image.fromarray(np.clip(np.asarray(rgb).astype(np.float32) * val, 0, 255).astype(np.uint8))
        if a is not None: rgb.putalpha(a)
        im = rgb
    else: im = im.convert('RGB')
    im.resize((size, size), Image.LANCZOS).save(f'{OUT}/{key}.webp', quality=86, method=6)
json.dump({'models': stats, 'source': 'Quaternius Medieval Village MegaKit [Standard] (CC0)'}, open(f'{OUT}/village.json', 'w'), indent=1)
print('glb', len(bin_) // 1024, 'KB tris', sum(stats.values()))
