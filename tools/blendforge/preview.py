# blendforge.preview — 게임 묶음 glb의 모형을 Blender Cycles(CPU)로 나란히 찍는다(작업 확인용 미리보기)
# 환경 변수 PREV_EL·PREV_AZ(도): 카메라를 위·옆으로 돌린다(기본 정면).
# 사용: python3 tools/blendforge/preview.py <glb> <질감 폴더> <out.png> 이름,이름,… [가로 픽셀] [--tris]
#   질감은 '<열쇠>.webp'(natforge 꼴). 없으면 회색. 잎(leaf*·leaves·grass)은 알파로 자른다.
import sys, os, math
import numpy as np
import bpy
sys.path.insert(0, os.path.dirname(__file__))
import glbio

BASE = {'planks': (0.42, 0.3, 0.19), 'planksDark': (0.25, 0.17, 0.11), 'iron': (0.2, 0.2, 0.21), 'rope': (0.5, 0.42, 0.28),
        'sack': (0.55, 0.47, 0.34), 'stone': (0.42, 0.41, 0.39), 'shingle': (0.3, 0.24, 0.18), 'painted': (1, 1, 1), 'barkDark': (0.22, 0.16, 0.11)}

def build(name, parts, texdir, x0):
    obs = []
    for key, at, idx in parts:
        me = bpy.data.meshes.new(f'{name}_{key}')
        p = at['POSITION']
        me.vertices.add(len(p)); me.vertices.foreach_set('co', p[:, [0, 2, 1]].ravel() * np.array([1, -1, 1] * len(p), np.float32))
        t = idx.reshape(-1, 3)
        me.loops.add(t.size); me.loops.foreach_set('vertex_index', t.ravel().astype(np.int32))
        me.polygons.add(len(t)); me.polygons.foreach_set('loop_start', np.arange(0, t.size, 3, dtype=np.int32))
        if 'TEXCOORD_0' in at:
            uv = at['TEXCOORD_0'][t.ravel()].copy(); uv[:, 1] = 1 - uv[:, 1]
            me.uv_layers.new(name='UV').data.foreach_set('uv', uv.ravel())
        me.update(calc_edges=True)
        n = at['NORMAL'][t.ravel()][:, [0, 2, 1]] * np.array([1, -1, 1], np.float32)
        me.normals_split_custom_set([tuple(v) for v in n])
        ob = bpy.data.objects.new(me.name, me); ob.location.x = x0
        bpy.context.scene.collection.objects.link(ob)
        mat = bpy.data.materials.new(key); mat.use_nodes = True
        nt = mat.node_tree; bsdf = nt.nodes['Principled BSDF']; bsdf.inputs['Roughness'].default_value = 0.85
        f = os.path.join(texdir, key + '.webp') if texdir else ''
        if key == 'leafTwisted': f = os.path.join(texdir, 'leafBush.webp')
        if f and os.path.exists(f):
            im = nt.nodes.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(f)
            nt.links.new(im.outputs['Color'], bsdf.inputs['Base Color'])
            if key.startswith(('leaf', 'grass', 'flowers')):
                nt.links.new(im.outputs['Alpha'], bsdf.inputs['Alpha'])
        else:
            # 질감 없는 소품(propforge): 재질 바탕색 × 구운 그늘(꼭짓점 색)
            base = BASE.get(key.split('_')[-1], (0.5, 0.48, 0.45))
            if 'COLOR_0' in at:
                c = at['COLOR_0'][t.ravel()]
                if c.shape[1] == 3: c = np.concatenate([c, np.ones((len(c), 1), np.float32)], 1)
                ca = me.color_attributes.new('C', 'FLOAT_COLOR', 'CORNER'); ca.data.foreach_set('color', c.astype(np.float32).ravel())
                vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'C'
                mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1
                mx.inputs['A'].default_value = (*base, 1)
                nt.links.new(vc.outputs['Color'], mx.inputs['B']); nt.links.new(mx.outputs['Result'], bsdf.inputs['Base Color'])
            else:
                bsdf.inputs['Base Color'].default_value = (*base, 1)
        me.materials.append(mat)
        obs.append(ob)
    return obs

def main():
    glb, texdir, out, names = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4].split(',')
    W = int(sys.argv[5]) if len(sys.argv) > 5 and sys.argv[5].isdigit() else 1600
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    M = glbio.read(glb)
    x = 0; ext = []
    for nm in names:
        parts = M[nm]
        P = np.concatenate([a['POSITION'] for _, a, _ in parts])
        w = max(np.ptp(P[:, 0]), np.ptp(P[:, 2]), 1.0)
        build(nm, parts, texdir, x + w / 2 - (P[:, 0].min() + P[:, 0].max()) / 2)
        ext.append((x, w, P[:, 1].max(), sum(len(i) // 3 for _, _, i in parts)))
        x += w * 1.15
    H = max(e[2] for e in ext)
    total = x - ext[-1][1] * 0.15
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(total, H * len(names) * 0)
    co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    cx = total / 2
    el, az = math.radians(float(os.environ.get('PREV_EL', 0))), math.radians(float(os.environ.get('PREV_AZ', 0)))
    co.location = (cx - 200 * math.cos(el) * math.sin(az), -200 * math.cos(el) * math.cos(az), H / 2 + 200 * math.sin(el))
    co.rotation_euler = (math.pi / 2 - el, 0, -az)
    asp = max(total, 1) / max(H, 1)
    cam.ortho_scale = max(total, H * asp) * 1.04
    sc.render.resolution_x = W; sc.render.resolution_y = max(64, int(W / asp))
    sun = bpy.data.lights.new('s', 'SUN'); sun.energy = 3.5
    so = bpy.data.objects.new('s', sun); so.rotation_euler = (math.radians(50), 0, math.radians(30)); sc.collection.objects.link(so)
    sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
    sc.world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.62, 0.7, 1)
    sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.8
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 24
    sc.cycles.use_denoising = False
    sc.render.filepath = out
    bpy.ops.render.render(write_still=True)
    for nm, e in zip(names, ext): print(f'{nm}: {e[3]} tris')

main()
