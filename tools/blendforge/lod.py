# blendforge.lod — Blender(bpy) 줄이기로 먼 거리용 모형(LOD)을 만든다 (v3.80)
# natforge가 부르는 함수: decimate(at, idx, ratio) → (at, idx)
#   at = {'POSITION','NORMAL','TEXCOORD_0','COLOR_0'} numpy 배열(꼭짓점마다), idx = uint32 삼각형 색인.
# 하는 일: 같은 자리 꼭짓점을 이어 붙이고(uv 솔기는 모서리 쪽 uv로 남긴다) → Decimate(Collapse)로 줄이고
#   → 매끈한 법선을 다시 잰다(sharp_deg를 주면 그보다 꺾인 모서리는 각지게) → (자리, uv, 법선)이 같은 모서리끼리 꼭짓점으로 다시 나눈다.
# 예전 natforge의 격자 묶기(0.3m 칸)는 가는 가지가 끊기고 줄기에 계단이 졌다. Collapse는 모양 오차가 가장 작은 모서리부터 접는다.
import math
import numpy as np
import bpy, bmesh

def _clear():
    for m in list(bpy.data.meshes): bpy.data.meshes.remove(m)

def decimate(at, idx, ratio, weld=1e-4, sharp_deg=180.0):
    pos = at['POSITION'].astype(np.float64)
    n = len(pos)
    tri = idx.reshape(-1, 3)
    # 1) 같은 자리 꼭짓점 묶기(glTF는 uv 솔기에서 점을 나눠 둔다 → 그대로 두면 솔기가 끊긴 가장자리로 남아 덜 줄어든다)
    q = np.round(pos / weld).astype(np.int64)
    _, rep, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    wt = inv[tri]
    ok = (wt[:, 0] != wt[:, 1]) & (wt[:, 1] != wt[:, 2]) & (wt[:, 0] != wt[:, 2])
    wt, src = wt[ok], tri[ok]
    _clear()
    me = bpy.data.meshes.new('lod')
    me.vertices.add(len(rep))
    me.vertices.foreach_set('co', pos[rep].astype(np.float32).ravel())
    me.loops.add(len(wt) * 3)
    me.loops.foreach_set('vertex_index', wt.ravel().astype(np.int32))
    me.polygons.add(len(wt))
    me.polygons.foreach_set('loop_start', np.arange(0, len(wt) * 3, 3, dtype=np.int32))
    uvl = me.uv_layers.new(name='UV')
    uvl.data.foreach_set('uv', at['TEXCOORD_0'][src.ravel()].astype(np.float32).ravel())
    col = at.get('COLOR_0')
    if col is None: col = np.ones((n, 4), np.float32)
    if col.shape[1] == 3: col = np.concatenate([col, np.ones((n, 1), np.float32)], 1)
    # 색(줄기 그늘)은 꼭짓점마다 평균 — 모서리마다 두면 꼭짓점이 쪼개져 파일이 커진다
    cw = np.zeros((len(rep), 4)); np.add.at(cw, inv, col); cw /= np.bincount(inv, minlength=len(rep))[:, None]
    ca = me.color_attributes.new('C', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', cw.astype(np.float32).ravel())
    me.update(calc_edges=True)
    me.validate()
    ob = bpy.data.objects.new('lod', me)
    bpy.context.scene.collection.objects.link(ob)
    before = len(me.polygons)
    if ratio < 1:
        md = ob.modifiers.new('dec', 'DECIMATE')
        md.decimate_type = 'COLLAPSE'
        md.ratio = ratio
        md.use_collapse_triangulate = True
        dg = bpy.context.evaluated_depsgraph_get()
        me2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    else:
        me2 = me.copy()
    bpy.data.objects.remove(ob)
    bm = bmesh.new(); bm.from_mesh(me2); bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.to_mesh(me2); bm.free()
    me2.shade_smooth()
    if sharp_deg < 180: me2.set_sharp_from_angle(angle=math.radians(sharp_deg))
    me2.update()
    # 2) 모서리마다 (자리, uv, 법선, 색)을 꺼내 같은 것끼리 꼭짓점으로
    L = len(me2.loops)
    vi = np.empty(L, np.int32); me2.loops.foreach_get('vertex_index', vi)
    co = np.empty(len(me2.vertices) * 3, np.float32); me2.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    uv = np.empty(L * 2, np.float32); me2.uv_layers['UV'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    nr = np.empty(L * 3, np.float32); me2.corner_normals.foreach_get('vector', nr); nr = nr.reshape(-1, 3)
    cv = np.empty(len(me2.vertices) * 4, np.float32); me2.color_attributes['C'].data.foreach_get('color', cv); cc = cv.reshape(-1, 4)[vi]
    key = np.concatenate([vi[:, None].astype(np.float64), np.round(uv * 4096), np.round(nr * 64), np.round(cc[:, :3] * 64)], 1)
    _, first, linv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    linv = linv.ravel()
    out = {'POSITION': co[vi[first]], 'NORMAL': nr[first], 'TEXCOORD_0': uv[first], 'COLOR_0': cc[first]}
    out_idx = linv.astype(np.uint32)  # 삼각형으로 나눴으니 모서리 순서 = 삼각형 순서
    bpy.data.meshes.remove(me2); _clear()
    return out, out_idx, before

def drop_cards(at, idx, keep, grow, seed, comps):
    """잎 카드(떨어진 조각) 가운데 keep 몫만 남기고 남은 카드를 grow배 키운다(덮이는 넓이를 맞춘다)."""
    rng = np.random.default_rng(seed)
    n = len(at['POSITION'])
    root = comps(idx, n)
    tri_root = root[idx.reshape(-1, 3)[:, 0]]
    ids = np.unique(tri_root)
    kp = ids[rng.random(len(ids)) < keep]
    pos = at['POSITION'].copy()
    for r in kp:
        vs = np.where(root == r)[0]
        c = pos[vs].mean(0)
        pos[vs] = c + (pos[vs] - c) * grow
    tri = idx.reshape(-1, 3)[np.isin(tri_root, kp)]
    used = np.unique(tri)
    remap = np.full(n, -1, np.int64); remap[used] = np.arange(len(used))
    at2 = {k: v[used] for k, v in at.items()}
    at2['POSITION'] = pos[used]
    return at2, remap[tri].ravel().astype(np.uint32)
