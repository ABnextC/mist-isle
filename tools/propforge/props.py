# 마을 소품을 Blender(bpy)로 짓는다(v3.50). 실행: python3 tools/propforge/props.py
# 결과: client/assets/props/props.glb — 소품마다 맨 위 노드 하나(이름=소품), 그 아래 재질별 조각.
# 재질 이름은 게임 재질(gfx/materials.js)과 같다: planks·planksDark·iron·rope·sack·stone·shingle·painted.
# 질감은 게임 재질이 물체 공간 상자 투영으로 입히므로 UV는 안 쓴다. 대신 Cycles로 그늘(AO)을 꼭짓점 색에 구워 넣는다.
# 좌표: Blender는 Z가 위, 앞은 -Y. glTF로 내보내면 Y가 위, 앞은 +Z(게임 모형과 같다).
import bpy, bmesh, math, os, random
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'client', 'assets', 'props', 'props.glb')
bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene
COL = SC.collection

# 재질별 바탕 색(꼭짓점 색 = 바탕 × 그늘). 게임 재질 쪽 색·질감이 곱해진다
TINT = {'planks': (1, 1, 1), 'planksDark': (1, 1, 1), 'iron': (1, 1, 1), 'rope': (1, 1, 1), 'sack': (1, 1, 1),
        'stone': (1, 1, 1), 'shingle': (1, 1, 1), 'painted': (0.04, 0.06, 0.065)}
AO_MIN = {'painted': 1.0}  # 물낯은 그늘을 안 굽는다
AO_FLOOR = {'rowboat': 0.8}  # v3.80: 배 안은 오목해 그늘이 너무 짙게 구워진다 → 바닥값을 올린다


# ───────── 조각 도우미(bmesh) ─────────
class Prop:
    def __init__(self, name):
        self.name = name
        self.bm = {}  # 재질 → bmesh

    def b(self, mat):
        if mat not in self.bm: self.bm[mat] = bmesh.new()
        return self.bm[mat]

    def add_geo(self, mat, verts, faces, M=Matrix()):
        bm = self.b(mat)
        vs = [bm.verts.new(M @ Vector(v)) for v in verts]
        for f in faces:
            try: bm.faces.new([vs[i] for i in f])
            except ValueError: pass

    def box(self, mat, size, M=Matrix(), seg=(1, 1, 1), bevel=0.0, jitter=0.0, seed=0):
        """size=(x,y,z). seg: 축마다 나눔(그늘을 꼭짓점에 굽기 위해). bevel: 모서리 깎기."""
        tmp = bmesh.new()
        bmesh.ops.create_cube(tmp, size=1.0)
        bmesh.ops.scale(tmp, vec=Vector(size), verts=tmp.verts)
        if bevel > 0:
            bmesh.ops.bevel(tmp, geom=tmp.edges[:], offset=min(bevel, min(size) * 0.45), segments=1, affect='EDGES', profile=0.5)
        # 긴 면을 잘게 나눈다
        cuts = max(seg) - 1
        if cuts > 0:
            long_edges = [e for e in tmp.edges if (e.verts[0].co - e.verts[1].co).length > max(size) * 0.5]
            bmesh.ops.subdivide_edges(tmp, edges=long_edges, cuts=cuts, use_grid_fill=True)
        if jitter > 0:
            r = random.Random(seed)
            for v in tmp.verts: v.co += Vector((r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(-1, 1))) * jitter
        self._take(mat, tmp, M)

    def cyl(self, mat, r1, r2, h, n=12, M=Matrix(), rings=1, cap=True):
        tmp = bmesh.new()
        bmesh.ops.create_cone(tmp, cap_ends=cap, cap_tris=False, segments=n, radius1=r1, radius2=r2, depth=h)
        if rings > 1:
            side = [e for e in tmp.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > h * 0.5]
            bmesh.ops.subdivide_edges(tmp, edges=side, cuts=rings - 1)
        self._take(mat, tmp, M)

    def torus(self, mat, R, r, n=24, m=6, M=Matrix()):
        verts, faces = [], []
        for i in range(n):
            a = 2 * math.pi * i / n
            for j in range(m):
                b = 2 * math.pi * j / m
                verts.append(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)))
        for i in range(n):
            for j in range(m):
                a0, a1 = i * m + j, i * m + (j + 1) % m
                b0, b1 = ((i + 1) % n) * m + j, ((i + 1) % n) * m + (j + 1) % m
                faces.append((a0, b0, b1, a1))
        self.add_geo(mat, verts, faces, M)

    def tube(self, mat, pts, r, n=6, M=Matrix()):
        """점 목록을 따라 가는 관(밧줄·손잡이)."""
        pts = [Vector(p) for p in pts]
        verts, faces = [], []
        for k, p in enumerate(pts):
            t = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
            a = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
            u = t.cross(a).normalized(); v = t.cross(u)
            rr = r(k / (len(pts) - 1)) if callable(r) else r
            for j in range(n):
                b = 2 * math.pi * j / n
                verts.append(p + (u * math.cos(b) + v * math.sin(b)) * rr)
        for k in range(len(pts) - 1):
            for j in range(n):
                faces.append((k * n + j, (k + 1) * n + j, (k + 1) * n + (j + 1) % n, k * n + (j + 1) % n))
        faces.append(tuple(range(n))[::-1]); faces.append(tuple((len(pts) - 1) * n + j for j in range(n)))
        self.add_geo(mat, verts, faces, M)

    def _take(self, mat, tmp, M):
        bmesh.ops.transform(tmp, matrix=M, verts=tmp.verts)
        me = bpy.data.meshes.new('t'); tmp.to_mesh(me); tmp.free()
        self.b(mat).from_mesh(me); bpy.data.meshes.remove(me)

    def build(self):
        empty = bpy.data.objects.new(self.name, None); COL.objects.link(empty)
        obs = []
        for mat, bm in self.bm.items():
            bm.normal_update()
            me = bpy.data.meshes.new(f'{self.name}_{mat}'); bm.to_mesh(me); bm.free()
            ob = bpy.data.objects.new(f'{self.name}_{mat}', me); COL.objects.link(ob); ob.parent = empty
            m = bpy.data.materials.get(mat) or bpy.data.materials.new(mat)
            me.materials.append(m)
            obs.append(ob)
        return empty, obs


def T(x=0, y=0, z=0): return Matrix.Translation((x, y, z))
def Rz(a): return Matrix.Rotation(a, 4, 'Z')
def Rx(a): return Matrix.Rotation(a, 4, 'X')
def Ry(a): return Matrix.Rotation(a, 4, 'Y')


# ───────── 소품 ─────────
def barrel(name='barrel', H=0.84, RE=0.26, RM=0.32, N=16, seed=1):
    p = Prop(name); r = random.Random(seed)
    rad = lambda t: RE + (RM - RE) * math.sin(math.pi * t)
    for i in range(N):
        a0, a1 = 2 * math.pi * i / N, 2 * math.pi * (i + 1) / N
        gap = 0.004; rows, cols = 5, 1; dz = r.uniform(-0.006, 0.006)
        verts, faces, grid = [], [], []
        for k in range(rows + 1):
            t = k / rows; z = t * H + dz; row = []
            for c in range(cols + 1):
                a = a0 + gap + (a1 - a0 - 2 * gap) * c / cols
                ro = rad(t); ri = ro - 0.02
                row.append((len(verts), len(verts) + 1))
                verts += [(ro * math.cos(a), ro * math.sin(a), z), (ri * math.cos(a), ri * math.sin(a), z)]
            grid.append(row)
        for k in range(rows):
            for c in range(cols):
                faces.append((grid[k][c][0], grid[k][c + 1][0], grid[k + 1][c + 1][0], grid[k + 1][c][0]))
                faces.append((grid[k][c][1], grid[k + 1][c][1], grid[k + 1][c + 1][1], grid[k][c + 1][1]))
        for k in range(rows):
            for c, flip in ((0, False), (cols, True)):
                q = (grid[k][c][0], grid[k + 1][c][0], grid[k + 1][c][1], grid[k][c][1])
                faces.append(q[::-1] if flip else q)
        for k, flip in ((0, False), (rows, True)):
            for c in range(cols):
                q = (grid[k][c][0], grid[k][c][1], grid[k][c + 1][1], grid[k][c + 1][0])
                faces.append(q[::-1] if flip else q)
        p.add_geo('planksDark' if i % 7 == 3 else 'planks', verts, faces)
    for t in (0.1, 0.3, 0.7, 0.9):
        R = rad(t) + 0.003
        p.cyl('iron', R + 0.002, R + 0.002, 0.035, 24, T(0, 0, t * H), cap=False)  # 쇠테(바깥 면만, 널이 안을 가린다)
    # 뚜껑: 판자 다섯, 테두리 안쪽으로 2cm 들어감
    w = 2 * (RE - 0.024)
    for k in range(5):
        x = -w / 2 + w * (k + 0.5) / 5
        half = math.sqrt(max(0.0, (RE - 0.024) ** 2 - x ** 2))
        p.box('planksDark' if k == 2 else 'planks', (w / 5 - 0.004, 2 * half - 0.004, 0.025), T(x, 0, H - 0.03), seg=(1, 3, 1))
    p.cyl('planksDark', 0.025, 0.025, 0.02, 8, T(0.06, 0.05, H - 0.012))  # 마개
    p.box('planksDark', (0.01, 0.06, 0.06), T(-0.0, -RM - 0.01, H * 0.5) @ Rz(0), bevel=0.003)  # 꼭지 자리
    return p


def crate(name='crate', S=1.0, seed=2):
    """한 변 S. 가로 널 셋씩, 모서리 기둥, 앞뒤 X자 버팀."""
    p = Prop(name); r = random.Random(seed)
    h = S; t = 0.035 * S; post = 0.07 * S
    for side in range(4):
        M = Rz(side * math.pi / 2)
        for k in range(3):  # 가로 널(틈 있음)
            z = h * (k + 0.5) / 3
            p.box('planks', (S - 2 * post + 0.004, t, h / 3 - 0.012 * S), M @ T(0, -S / 2 + t / 2, z) @ Rx(r.uniform(-0.01, 0.01)), seg=(3, 1, 1), bevel=0.004, jitter=0.002, seed=r.random())
        if side in (0, 2):  # 대각 버팀
            L = math.hypot(S - 2 * post, h - 0.05)
            a = math.atan2(h - 0.05, S - 2 * post)
            p.box('planksDark', (L, t * 0.9, 0.08 * S), M @ T(0, -S / 2 - t * 0.45, h / 2) @ Ry(-a), seg=(4, 1, 1), bevel=0.004)
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.box('planksDark', (post, post, h), T(sx * (S / 2 - post / 2), sy * (S / 2 - post / 2), h / 2), seg=(1, 1, 4), bevel=0.006)
    for k in range(4):  # 뚜껑 널
        y = -S / 2 + post + (S - 2 * post) * (k + 0.5) / 4
        p.box('planks', (S - 0.02, (S - 2 * post) / 4 - 0.01, t), T(0, y, h - t / 2 + 0.004), seg=(4, 1, 1), bevel=0.004)
    p.box('planks', (S - 0.02, S - 0.02, t), T(0, 0, t / 2), seg=(3, 3, 1))  # 바닥
    for sx in (-1, 1):  # 쇠 모서리 덧쇠
        for sy in (-1, 1):
            p.box('iron', (0.012, 0.012, h * 0.18), T(sx * (S / 2 + 0.002), sy * (S / 2 + 0.002), h - h * 0.09))
    return p


def sack_geo(p, mat, R0=0.22, H=0.5, M=Matrix(), seed=3, tied=True):
    """불룩한 자루: 주름진 몸통, 묶인 목, 끈."""
    r = random.Random(seed)
    rows, n = 12, 16
    ph = [r.uniform(0, 6.28) for _ in range(4)]
    verts, faces = [], []
    prof = [(0.0, 0.0), (0.6, 0.0), (0.95, 0.12), (1.0, 0.35), (0.92, 0.6), (0.7, 0.78), (0.3, 0.86), (0.18, 0.9), (0.2, 0.95), (0.26, 1.0)]
    def at(u):
        u *= len(prof) - 1; i = min(int(u), len(prof) - 2); f = u - i
        return prof[i][0] * (1 - f) + prof[i + 1][0] * f, prof[i][1] * (1 - f) + prof[i + 1][1] * f
    for k in range(rows + 1):
        rr, zz = at(k / rows)
        for j in range(n):
            a = 2 * math.pi * j / n
            wob = 1 + 0.06 * math.sin(3 * a + ph[0]) + 0.04 * math.sin(5 * a + ph[1] + zz * 6) + 0.03 * math.sin(9 * a + ph[2])
            if 0.86 < zz < 0.97: wob *= 1 + 0.25 * (0.5 + 0.5 * math.sin(8 * a + ph[3]))  # 목 주름
            verts.append((R0 * rr * wob * math.cos(a), R0 * rr * wob * math.sin(a) * 0.85, H * zz))
    for k in range(rows):
        for j in range(n):
            faces.append((k * n + j, k * n + (j + 1) % n, (k + 1) * n + (j + 1) % n, (k + 1) * n + j))
    faces.append(tuple(rows * n + j for j in range(n)))
    faces.append(tuple(range(n))[::-1])
    p.add_geo(mat, verts, faces, M)
    if tied:
        p.torus('rope', R0 * 0.2, 0.012, 14, 5, M @ T(0, 0, H * 0.9))
        p.tube('rope', [(R0 * 0.2, 0, H * 0.9), (R0 * 0.35, -0.03, H * 0.8), (R0 * 0.42, -0.05, H * 0.62)], 0.008, 5, M)


def sack(name='sack', seed=3):
    p = Prop(name); sack_geo(p, 'sack', seed=seed); return p


def bench(name='bench'):
    p = Prop(name); r = random.Random(5)
    L = 1.5
    for k in range(2):  # 앉는 판 두 장
        p.box('planks', (L, 0.18, 0.05), T(0, -0.09 + k * 0.19 - 0.02, 0.45) @ Rz(r.uniform(-0.01, 0.01)), seg=(6, 1, 1), bevel=0.008, jitter=0.002, seed=k)
    for k in range(2):  # 등판 두 장
        p.box('planks', (L, 0.04, 0.12), T(0, 0.2, 0.68 + k * 0.15) @ Rx(-0.12), seg=(6, 1, 1), bevel=0.008)
    for s in (-1, 1):
        x = s * 0.6
        p.box('planksDark', (0.07, 0.07, 0.45), T(x, -0.13, 0.225) @ Ry(s * 0.05), seg=(1, 1, 3), bevel=0.008)
        p.box('planksDark', (0.07, 0.07, 0.92), T(x, 0.21, 0.46) @ Rx(-0.1), seg=(1, 1, 4), bevel=0.008)
        p.box('planksDark', (0.06, 0.42, 0.06), T(x, 0.03, 0.39), seg=(1, 3, 1), bevel=0.008)  # 다리 이음
        p.box('planksDark', (0.06, 0.4, 0.05), T(x, 0.02, 0.12), seg=(1, 3, 1), bevel=0.006)
        for dz in (0.45,):
            p.cyl('iron', 0.008, 0.008, 0.012, 6, T(x, -0.09, dz + 0.03))
    p.box('planksDark', (L - 0.2, 0.05, 0.05), T(0, 0.03, 0.12), seg=(5, 1, 1), bevel=0.006)
    return p


def cart(name='cart'):
    """손수레: 판자 짐칸, 바퀴 하나(바퀴살 8), 손잡이 둘, 받침다리, 자루 둘. 앞(-Y)이 바퀴 쪽."""
    p = Prop(name); r = random.Random(6)
    # 짐칸(x 1.1 × y 0.7, 높이 0.55)
    for k in range(5):
        y = -0.35 + 0.7 * (k + 0.5) / 5
        p.box('planks', (1.1, 0.7 / 5 - 0.008, 0.04), T(0, y, 0.55), seg=(5, 1, 1), bevel=0.005, jitter=0.002, seed=k)
    for s in (-1, 1):
        for k in range(2):
            p.box('planksDark' if k else 'planks', (1.12, 0.035, 0.11), T(0, s * 0.35, 0.63 + k * 0.12), seg=(5, 1, 1), bevel=0.005)
        p.box('planksDark', (0.035, 0.7, 0.11), T(s * 0.56, 0, 0.63), seg=(1, 3, 1), bevel=0.005)
        p.box('planksDark', (0.035, 0.7, 0.11), T(s * 0.56, 0, 0.75), seg=(1, 3, 1), bevel=0.005)
        for x in (-0.5, 0, 0.5):
            p.box('planksDark', (0.05, 0.05, 0.32), T(x, s * 0.37, 0.69), bevel=0.006)
    # 바퀴(x=0.35, 축 y방향)
    W = T(0.35, 0, 0.34) @ Rx(math.pi / 2)
    p.torus('planksDark', 0.31, 0.035, 28, 6, W)
    p.torus('iron', 0.34, 0.012, 32, 4, W)
    for k in range(8):
        a = k * math.pi / 4
        p.box('planks', (0.29, 0.025, 0.03), W @ Rz(a) @ T(0.15, 0, 0), bevel=0.004)
    p.cyl('planksDark', 0.06, 0.06, 0.12, 10, W)
    p.cyl('iron', 0.02, 0.02, 0.8, 6, W)
    # 손잡이(-x 쪽으로 뻗음) + 받침다리
    for s in (-1, 1):
        p.tube('planksDark', [(-0.4, s * 0.3, 0.52), (-0.9, s * 0.29, 0.44), (-1.35, s * 0.28, 0.35)], lambda t: 0.035 - 0.008 * t, 7)
        p.box('planksDark', (0.05, 0.05, 0.34), T(-0.45, s * 0.3, 0.2) @ Ry(0.08), seg=(1, 1, 3), bevel=0.006)
    sack_geo(p, 'sack', 0.2, 0.46, T(-0.15, 0.1, 0.57) @ Rz(0.4), seed=11)
    sack_geo(p, 'sack', 0.18, 0.4, T(0.22, -0.12, 0.57) @ Rx(0.25) @ Rz(1.3), seed=12, tied=False)
    return p


def well(name='well'):
    """돌 우물: 막돌을 둥글게 세 켜, 기둥 둘, 가로대·도르래, 너와 지붕, 두레박."""
    p = Prop(name); r = random.Random(7)
    for layer in range(3):
        n = 13; off = 0.5 * (layer % 2)
        for i in range(n):
            a = 2 * math.pi * (i + off) / n
            R = 0.66
            M = T(R * math.cos(a), R * math.sin(a), 0.09 + layer * 0.165) @ Rz(a + r.uniform(-0.06, 0.06))
            p.box('stone', (0.2 + r.uniform(-0.02, 0.02), 0.34 + r.uniform(-0.03, 0.03), 0.15 + r.uniform(-0.015, 0.015)), M, seg=(2, 2, 1), bevel=0.03, jitter=0.012, seed=r.random())
    p.cyl('stone', 0.83, 0.83, 0.06, 26, T(0, 0, 0.53), cap=False)  # 갓돌 바깥 테
    for i in range(13):
        a = 2 * math.pi * (i + 0.25) / 13
        p.box('stone', (0.18, 0.36, 0.08), T(0.68 * math.cos(a), 0.68 * math.sin(a), 0.54) @ Rz(a), bevel=0.025, jitter=0.01, seed=i + 50)
    p.cyl('painted', 0.5, 0.5, 0.02, 20, T(0, 0, 0.25))  # 물낯
    # 기둥·가로대
    for s in (-1, 1):
        p.box('planksDark', (0.11, 0.11, 1.5), T(s * 0.68, 0, 1.15), seg=(1, 1, 5), bevel=0.012, jitter=0.004, seed=s)
        p.box('planksDark', (0.06, 0.06, 0.45), T(s * 0.68, 0.16, 0.62) @ Rx(0.6), bevel=0.008)
    p.cyl('planksDark', 0.055, 0.055, 1.6, 10, T(0, 0, 1.55) @ Ry(math.pi / 2), rings=4)
    p.cyl('planks', 0.12, 0.12, 0.25, 12, T(0, 0, 1.55) @ Ry(math.pi / 2))  # 감는 통
    p.tube('planksDark', [(0.8, 0, 1.55), (0.95, 0, 1.55), (0.95, -0.2, 1.55), (0.95, -0.2, 1.4)], 0.02, 6)  # 손잡이
    # 너와 지붕(두 비탈, 널 여섯 줄씩)
    for s in (-1, 1):
        for k in range(6):
            yy = -0.55 + 1.1 * (k + 0.5) / 6
            for j in range(3):
                x = s * (0.12 + 0.32 * j / 3 * 2.2 / 2)
                M = T(s * 0.42, yy, 1.98 - 0.0) @ Ry(s * 0.5) @ T(s * (-0.36 + 0.28 * j), 0, 0.02 * j)
                p.box('shingle', (0.3, 1.1 / 6 + 0.02, 0.025), M @ Rz(r.uniform(-0.03, 0.03)), bevel=0.004, jitter=0.003, seed=k * 10 + j)
        p.box('planksDark', (0.06, 1.2, 0.06), T(s * 0.78, 0, 1.78), bevel=0.008)
    p.box('planksDark', (0.07, 1.25, 0.07), T(0, 0, 2.2), seg=(1, 4, 1), bevel=0.01)
    # 밧줄·두레박
    p.cyl('rope', 0.01, 0.01, 0.75, 5, T(0, 0, 1.12))
    p.cyl('planksDark', 0.12, 0.1, 0.16, 12, T(0, 0, 0.78), rings=2)
    p.torus('iron', 0.115, 0.007, 16, 4, T(0, 0, 0.82))
    p.tube('iron', [(-0.11, 0, 0.84), (-0.07, 0, 0.92), (0, 0, 0.95), (0.07, 0, 0.92), (0.11, 0, 0.84)], 0.005, 4)
    return p


def rowboat(name='rowboat'):
    """쪽배(v3.80): 겹붙인 널(한쪽 다섯 줄), 갈빗대 다섯, 가로 앉을판 둘, 뱃전 테, 용골, 노 한 쌍, 뱃머리 밧줄 사리.
    길이 2.4m(x), 폭 0.8m, 뱃전 높이 0.5m. 예전 모형은 캡슐 두 개였다."""
    p = Prop(name); r = random.Random(8)
    L, W, NX = 2.4, 0.4, 24

    def hull(x, phi, inset=0.0):
        u = 2 * x / L
        w = W * max(0.0, 1 - u * u) ** 0.55
        d = 0.36 * max(0.0, 1 - u * u) ** 0.35 + 0.02
        top = 0.5 + 0.1 * u * u  # 뱃전이 두 끝에서 솟는다
        return Vector((x, (w - inset) * math.cos(phi), top - (d - inset) * math.sin(phi)))

    xs = [(-L / 2 + 0.02) + (L - 0.04) * i / NX for i in range(NX + 1)]
    K = 5
    for side in (-1, 1):
        for k in range(K):  # 널 한 줄 = 띠 하나(겹붙임: 위 널이 아래 널을 2cm 덮는다)
            p0, p1 = (math.pi / 2) * k / K, (math.pi / 2) * (k + 1) / K + 0.06
            verts, faces = [], []
            for x in xs:
                for ph in (p0, p1):
                    v = hull(x, ph); v.y *= side
                    verts.append(v)
            for i in range(NX):
                a, b, c, d = 2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2
                faces.append((a, d, c, b) if side > 0 else (a, b, c, d))
            tmp = bmesh.new()
            vs = [tmp.verts.new(v) for v in verts]
            for f in faces: tmp.faces.new([vs[j] for j in f])
            bmesh.ops.solidify(tmp, geom=tmp.faces[:], thickness=0.018)
            p._take('planks', tmp, Matrix())  # 널은 밝게, 테·용골·갈빗대만 짙게
    # 용골·이물·고물 기둥
    p.tube('planksDark', [hull(x, math.pi / 2) - Vector((0, 0, 0.02)) for x in xs[1:-1]], 0.035, 6)
    for s in (-1, 1):
        p.tube('planksDark', [hull(s * (L / 2 - 0.04), a) for a in (0.0, 0.8, 1.57)], 0.04, 6)
    # 갈빗대(안쪽 테)
    for x in (-0.75, -0.38, 0.0, 0.38, 0.75):
        pts = [hull(x, ph, 0.03) for ph in [math.pi / 2 * (1 - t / 6) for t in range(7)]]
        pts = [Vector((q.x, -q.y, q.z)) for q in reversed(pts[1:])] + pts
        p.tube('planksDark', pts, 0.022, 5)
    # 뱃전 테
    for side in (-1, 1):
        p.tube('planksDark', [Vector((v.x, v.y * side, v.z + 0.015)) for v in (hull(x, 0.0) for x in xs)], 0.03, 6)
    # 앉을판 둘
    for x in (-0.45, 0.45):
        w = hull(x, 0.25).y
        p.box('planks', (0.22, 2 * w - 0.02, 0.035), T(x, 0, 0.36), seg=(1, 3, 1), bevel=0.006, jitter=0.002, seed=int(x * 10))
    # 노 한 쌍(배 안에 비스듬히)
    for s, z in ((-1, 0.42), (1, 0.45)):
        a = s * 0.08
        M = T(0.1, s * 0.12, z) @ Rz(a)
        p.tube('planksDark', [M @ Vector((-1.0, 0, 0)), M @ Vector((0.55, 0, 0))], 0.022, 6)
        p.box('planks', (0.5, 0.13, 0.016), M @ T(0.75, 0, 0), seg=(3, 1, 1), bevel=0.006)
    # 노걸이(쇠)·밧줄 사리
    for side in (-1, 1):
        v = hull(0.0, 0.0); p.cyl('iron', 0.012, 0.012, 0.09, 6, T(0.0, side * v.y, v.z + 0.06))
    p.torus('rope', 0.1, 0.022, 18, 5, T(0.95, 0.0, 0.33))
    p.torus('rope', 0.075, 0.02, 16, 5, T(0.95, 0.0, 0.37))
    lo = min(v.co.z for bm in p.bm.values() for v in bm.verts)
    for bm in p.bm.values(): bmesh.ops.translate(bm, vec=(0, 0, -lo), verts=bm.verts)  # 용골 밑이 바닥(0)
    return p


def signpost(name='signpost'):
    """이정표(v3.80): 깎은 기둥, 갓, 화살 팻말 셋(글자 홈), 못, 밑동 버팀 돌. 예전 모형은 막대 + 판 둘 + 삼각뿔."""
    p = Prop(name); r = random.Random(9)
    p.box('planks', (0.13, 0.13, 2.2), T(0, 0, 1.1), seg=(1, 1, 8), bevel=0.02, jitter=0.004, seed=1)
    p.box('planksDark', (0.22, 0.22, 0.05), T(0, 0, 2.17), bevel=0.012)  # 갓
    p.cyl('planksDark', 0.13, 0.0, 0.12, 4, T(0, 0, 2.25) @ Rz(math.pi / 4))
    for k, (z, s, a) in enumerate(((1.9, 1, 0.12), (1.58, -1, -0.2), (1.28, 1, 0.5))):
        M = T(0, 0, z) @ Rz(a) @ T(s * 0.08, 0, 0)
        Lb = 0.82 - 0.06 * k
        # 판(끝을 화살로 깎는다: 오각형 기둥)
        hh, d = 0.11, 0.035
        tip = s * (Lb + 0.14)
        pts = [(0, -d, -hh), (s * Lb, -d, -hh), (tip, -d, 0), (s * Lb, -d, hh), (0, -d, hh)]
        back = [(x, d, zz) for x, _, zz in pts]
        n = len(pts)
        faces = [tuple(range(n)), tuple(n + i for i in reversed(range(n)))]
        for i in range(n):
            j = (i + 1) % n
            faces.append((i, j, n + j, n + i))
        if s < 0: faces = [tuple(reversed(f)) for f in faces]
        tmp = bmesh.new()
        vs = [tmp.verts.new(M @ Vector(v)) for v in pts + back]
        for f in faces: tmp.faces.new([vs[i] for i in f])
        bmesh.ops.bevel(tmp, geom=tmp.edges[:], offset=0.006, segments=1, affect='EDGES')
        bmesh.ops.subdivide_edges(tmp, edges=[e for e in tmp.edges if abs((e.verts[0].co - e.verts[1].co).length) > 0.3], cuts=3)
        p._take('planks', tmp, Matrix())
        for g in range(4):  # 글자 홈(어두운 짧은 줄)
            p.box('painted', (0.09, 0.006, 0.018 + 0.01 * (g % 2)), M @ T(s * (0.18 + 0.15 * g), -d - 0.002, 0.01 * ((g * 7) % 3 - 1)))
        for x in (0.05, s * (Lb - 0.06)):  # 못
            p.cyl('iron', 0.012, 0.012, 0.01, 6, M @ T(x if x != 0.05 else s * 0.05, -d - 0.004, 0) @ Rx(math.pi / 2))
    # 밑동 버팀 돌
    for i in range(6):
        a = 2 * math.pi * i / 6 + r.uniform(-0.2, 0.2)
        p.box('stone', (0.16, 0.13, 0.1), T(0.17 * math.cos(a), 0.17 * math.sin(a), 0.04) @ Rz(a), seg=(2, 2, 1), bevel=0.03, jitter=0.01, seed=i + 90)
    return p


PROPS = [barrel(), crate(), sack(), bench(), cart(), well(), rowboat(), signpost()]

# ───────── 짓기·그늘 굽기·내보내기 ─────────
roots = []
for pr in PROPS:
    empty, obs = pr.build()
    roots.append((empty, obs))

SC.render.engine = 'CYCLES'; SC.cycles.device = 'CPU'; SC.cycles.samples = 64
world = bpy.data.worlds.new('w'); SC.world = world
bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0)); ground = bpy.context.object; ground.name = '_ground'

for empty, obs in roots:
    for e2, o2 in roots:
        for o in o2: o.hide_render = (e2 is not empty)
    for ob in obs:
        mat = ob.data.materials[0].name
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
        if empty.name == 'barrel' and mat.startswith('planks'):
            # 통 널의 바깥면은 둥근 통 하나처럼 매끈하게(널마다 평평하면 줄무늬로 어둡다): 바깥면 꼭짓점 노멀 = 지름 방향
            me = ob.data; nrm = []
            for poly in me.polygons:
                c = poly.center; radial = Vector((c.x, c.y, 0)).normalized()
                outer = poly.normal.dot(radial) > 0.8
                for li in poly.loop_indices:
                    v = me.vertices[me.loops[li].vertex_index].co
                    nrm.append(Vector((v.x, v.y, 0)).normalized() if outer else poly.normal.copy())
            me.normals_split_custom_set(nrm)
        ca = ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        ob.data.color_attributes.active_color = ca
        if mat in AO_MIN:
            for d in ca.data: d.color = (*TINT[mat], 1)
            continue
        SC.render.bake.target = 'VERTEX_COLORS'
        SC.world.light_settings.distance = 0.35
        bpy.ops.object.bake(type='AO')
        tint = TINT.get(mat, (1, 1, 1))
        for d in ca.data:
            a = d.color[0]
            fl = AO_FLOOR.get(empty.name, 0.66)
            k = 1.0 if os.environ.get("NOAO") else min(1.0, fl + (1.08 - fl) * a)  # 그늘을 너무 까맣게 하지 않는다(게임 조명·그림자가 또 어둡게 한다)
            d.color = (tint[0] * k, tint[1] * k, tint[2] * k, 1)

bpy.data.objects.remove(ground)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                          export_texcoords=False, export_materials='PLACEHOLDER', export_apply=True, export_yup=True)
tri = {}
for empty, obs in roots:
    tri[empty.name] = sum(len(p.vertices) - 2 for o in obs for p in o.data.polygons)
print('DONE', OUT, os.path.getsize(OUT), tri)
