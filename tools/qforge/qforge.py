# Quaternius 캐릭터 변환기(v3.51): Universal Base Characters·Modular Character Outfits - Fantasy(CC0, 무료판)를
# 게임 묶음(json+bin+webp)으로 바꾼다. 동작 코드(actors-view·clips)는 그대로 쓴다.
#
# 1. glTF를 정지 자세(T자)로 입힌다(65뼈 UE 마네킹).
# 2. 팔·다리·목을 우리 쉼자세(팔 내림) 방향으로 굽히고, 오른손은 주먹·왼손은 반쯤 쥔다. 65뼈 선형 혼합 스키닝.
# 3. 무게를 게임 뼈 19개로 모은다(손가락→손, ball→발, spine_02·03→가슴).
# 4. 머리는 Superhero 몸에서 머리·목 무게가 큰 면만 떼고, 옷(Regular 비율)에 얹는다(머리·척추 관절 자리가 같다).
#
# 사용: python3 qforge.py UBC_DIR OUTFIT_DIR OUT_DIR
#   UBC_DIR     = 'Universal Base Characters[Standard]'
#   OUTFIT_DIR  = 'Modular Character Outfits - Fantasy[Standard]'
#   OUT_DIR     = client/assets/char
import os, sys, json
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'charforge'))
from gltf import Gltf  # noqa: E402
from pack import Packer  # noqa: E402

UBC, OUTF, OUT = sys.argv[1:4]
TORSO = os.environ.get('QF_TORSO', '1') == '1'
NECK_BACK = float(os.environ.get('QF_NECK', '14'))
HEAD_BACK = float(os.environ.get('QF_HEAD', '12'))
BASE = os.path.join(UBC, 'Base Characters', 'Godot - UE')
HAIRD = os.path.join(UBC, 'Hairstyles', 'Rigged to Head Bone', 'glTF (Godot -Unreal)')
OFD = os.path.join(OUTF, 'Exports', 'glTF (Godot-Unreal)', 'Outfits')

# 게임 뼈 ← Quaternius 관절
OURS = {'hips': 'pelvis', 'spine': 'spine_01', 'chest': 'spine_02', 'neck': 'neck_01', 'head': 'Head',
        'clavR': 'clavicle_r', 'shR': 'upperarm_r', 'elR': 'lowerarm_r', 'handR': 'hand_r',
        'thR': 'thigh_r', 'knR': 'calf_r', 'ftR': 'foot_r',
        'clavL': 'clavicle_l', 'shL': 'upperarm_l', 'elL': 'lowerarm_l', 'handL': 'hand_l',
        'thL': 'thigh_l', 'knL': 'calf_l', 'ftL': 'foot_l'}
ORDER = ['hips', 'spine', 'chest', 'neck', 'head', 'clavR', 'shR', 'elR', 'handR', 'thR', 'knR', 'ftR',
         'clavL', 'shL', 'elL', 'handL', 'thL', 'knL', 'ftL']
PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck', 'clavR': 'chest', 'shR': 'clavR',
          'elR': 'shR', 'handR': 'elR', 'thR': 'hips', 'knR': 'thR', 'ftR': 'knR', 'clavL': 'chest', 'shL': 'clavL', 'elL': 'shL',
          'handL': 'elL', 'thL': 'hips', 'knL': 'thL', 'ftL': 'knL'}


def game_bone(j):
    if j in ('root',):
        return 'hips'
    if j == 'spine_03':
        return 'chest'
    for s, side in (('_r', 'R'), ('_l', 'L')):
        if j.endswith(s):
            b = j[:-2]
            if b.startswith(('index', 'middle', 'ring', 'pinky', 'thumb')) or b == 'hand':
                return 'hand' + side
            if b.startswith('ball') or b == 'foot':
                return 'ft' + side
            return {'clavicle': 'clav', 'upperarm': 'sh', 'lowerarm': 'el', 'thigh': 'th', 'calf': 'kn'}[b.split('_')[0]] + side
    for k, v in OURS.items():
        if v == j:
            return k
    raise KeyError(j)


def rot_between(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b)
    v = np.cross(a, b); c = float(np.dot(a, b))
    if c > 1 - 1e-9:
        return np.eye(3)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K * (1 / (1 + c))


def axis_angle(ax, ang):
    ax = np.asarray(ax, float); ax /= np.linalg.norm(ax)
    K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]])
    return np.eye(3) + np.sin(ang) * K + (1 - np.cos(ang)) * K @ K


class Pose:
    """관절 세계 행렬(정지 자세)을 고쳐 가며 쉼자세를 만든다."""

    def __init__(self, g):
        self.g = g
        self.names = g.names
        self.rest = {n: g.world[i].copy() for i, n in enumerate(g.names)}
        self.cur = {n: m.copy() for n, m in self.rest.items()}
        self.kids = {}
        for c, p in g.parent.items():
            self.kids.setdefault(g.names[p], []).append(g.names[c])

    def desc(self, n):
        out = [n]
        for c in self.kids.get(n, []):
            out += self.desc(c)
        return out

    def pos(self, n):
        return self.cur[n][:3, 3]

    def rotate(self, n, R):
        """관절 n을 자기 자리를 축으로 세계 회전 R만큼 돌린다(자식 포함)."""
        p = self.pos(n).copy()
        T = np.eye(4); T[:3, :3] = R; T[:3, 3] = p - R @ p
        for d in self.desc(n):
            self.cur[d] = T @ self.cur[d]

    def aim(self, n, child, target):
        self.rotate(n, rot_between(self.pos(child) - self.pos(n), np.asarray(target, float)))

    def local_rot(self, n, ax, ang):
        """관절 n의 국소축 ax로 ang만큼(손가락 굽히기)."""
        R0 = self.cur[n][:3, :3]
        ax_w = R0 @ (np.asarray(ax, float) / np.linalg.norm(ax))
        self.rotate(n, axis_angle(ax_w, ang))

    def delta(self, n):
        return self.cur[n] @ np.linalg.inv(self.rest[n])


def ref_dirs(kind):
    """옛 MakeHuman 몸의 뼈 방향(쉼자세)을 표적으로 쓴다."""
    meta = json.load(open(os.path.join(OUT, f'pioneer_{kind}.json')))
    P = {b['name']: np.array(b['pos']) for b in meta['bones']}
    d = lambda a, b: P[b] - P[a]
    return {
        'upperarm_r': d('shR', 'elR'), 'lowerarm_r': d('elR', 'handR'),
        'upperarm_l': d('shL', 'elL'), 'lowerarm_l': d('elL', 'handL'),
        'thigh_r': d('thR', 'knR'), 'calf_r': d('knR', 'ftR'),
        'thigh_l': d('thL', 'knL'), 'calf_l': d('knL', 'ftL'),
        'pelvis': d('hips', 'spine'), 'spine_01': d('spine', 'chest'), 'spine_02': d('chest', 'neck'), 'neck_01': d('neck', 'head'),
        'clavicle_r': d('clavR', 'shR'), 'clavicle_l': d('clavL', 'shL'),
    }


def make_pose(g, kind):
    ps = Pose(g)
    R = ref_dirs(kind)
    if TORSO:
        # 몸통·목: 동작(clips)은 옛 몸의 쉼자세를 기준으로 짜였다. 마디 방향을 그쪽에 맞춰야 고개가 숙지 않는다
        ps.aim('pelvis', 'spine_01', R['pelvis'])
        ps.aim('spine_01', 'spine_02', R['spine_01'])
        ps.aim('spine_02', 'neck_01', R['spine_02'])
        ps.aim('neck_01', 'Head', R['neck_01'])
        # 옛 몸은 쉼자세에서 얼굴이 조금 들려 있어, 동작의 고개 숙임(서기 약 24°)이 그대로 보기 좋았다.
        # Quaternius 얼굴은 정면을 봐서 같은 동작에 고개가 푹 숙는다 → 목·머리를 미리 뒤로 젖혀 둔다
        ps.rotate('neck_01', axis_angle([1, 0, 0], -np.radians(NECK_BACK)))
        ps.rotate('Head', axis_angle([1, 0, 0], -np.radians(HEAD_BACK)))
    for side in ('r', 'l'):
        ps.aim(f'upperarm_{side}', f'lowerarm_{side}', R[f'upperarm_{side}'])
        ps.aim(f'lowerarm_{side}', f'hand_{side}', R[f'lowerarm_{side}'])
        # 손목은 아래팔을 곧게 잇는다
        ps.aim(f'hand_{side}', f'middle_01_{side}', R[f'lowerarm_{side}'])
        ps.aim(f'thigh_{side}', f'calf_{side}', R[f'thigh_{side}'])
        ps.aim(f'calf_{side}', f'foot_{side}', R[f'calf_{side}'])
        # 손가락: 오른손 주먹(도구를 쥔다), 왼손 반쯤 쥠
        k = 1.0 if side == 'r' else 0.35
        for f in ('index', 'middle', 'ring', 'pinky'):
            for s in ('01', '02', '03'):
                ps.local_rot(f'{f}_{s}_{side}', [0, 0, 1], k * (1.15 if s == '02' else 1.0))
        ps.local_rot(f'thumb_02_{side}', [0, 0, 1], 0.5 * k)
    return ps


def skin_prim(o, ps):
    """정지 자세 꼭짓점을 쉼자세로 옮기고 무게를 게임 뼈로 모은다."""
    P, N, J, W = o['P'], o['N'], o['J'], o['W']
    Pp = np.zeros_like(P); Np = np.zeros_like(N)
    Ph = np.c_[P, np.ones(len(P))]
    D = {n: ps.delta(n) for n in set(J.ravel())}
    for c in range(J.shape[1]):
        Dm = np.stack([D[n] for n in J[:, c]])
        Pp += W[:, c:c + 1] * np.einsum('nij,nj->ni', Dm, Ph)[:, :3]
        Np += W[:, c:c + 1] * np.einsum('nij,nj->ni', Dm[:, :3, :3], N)
    Np /= np.maximum(np.linalg.norm(Np, axis=1, keepdims=True), 1e-9)
    gw = np.zeros((len(P), len(ORDER)))
    bi = {b: i for i, b in enumerate(ORDER)}
    for c in range(J.shape[1]):
        idx = np.array([bi[game_bone(n)] for n in J[:, c]])
        np.add.at(gw, (np.arange(len(P)), idx), W[:, c])
    top = np.argsort(-gw, axis=1)[:, :4]
    tw = np.take_along_axis(gw, top, 1)
    tw /= np.maximum(tw.sum(1, keepdims=True), 1e-9)
    # u8n로 줄일 때 합이 1이 되게 맞춘다
    q = np.round(tw * 255)
    q[:, 0] += 255 - q.sum(1)
    return Pp, Np, top.astype(np.uint8), q / 255.0


def gather(g, ps, keep_mesh=None, keep_mat=None, face_filter=None):
    """메시(이름 조건)·재질 조건에 맞는 프리미티브를 모아 하나로 합친다."""
    Ps, Ns, UVs, Is, Ws, Ix = [], [], [], [], [], []
    n0 = 0
    for ni, n in g.mesh_nodes():
        m = g.g['meshes'][n['mesh']]
        if keep_mesh and not keep_mesh(m['name']):
            continue
        for p in m['primitives']:
            mat = g.g['materials'][p['material']]['name'] if 'material' in p else ''
            if keep_mat and not keep_mat(mat):
                continue
            o = g.prim_world(ni, p)
            idx = o['index'].reshape(-1, 3)
            if face_filter is not None:
                idx = idx[face_filter(o, idx)]
                used = np.unique(idx)
                remap = -np.ones(len(o['P']), int); remap[used] = np.arange(len(used))
                for k in ('P', 'N', 'uv', 'W', 'J'):
                    o[k] = o[k][used]
                idx = remap[idx]
            Pp, Np, Ji, Wq = skin_prim(o, ps)
            Ps.append(Pp); Ns.append(Np); UVs.append(o['uv']); Is.append(Ji); Ws.append(Wq); Ix.append(idx + n0)
            n0 += len(Pp)
    if not Ps:
        return None
    return {'P': np.concatenate(Ps), 'N': np.concatenate(Ns), 'uv': np.concatenate(UVs),
            'J': np.concatenate(Is), 'W': np.concatenate(Ws), 'I': np.concatenate(Ix)}


def put(pk, name, mat, d, rigid_bone=None, origin=None):
    if d is None:
        return 0
    attrs = {'position': ((d['P'] - (origin if origin is not None else 0)).astype(np.float32), 'f32'),
             'normal': (d['N'], 'i16n'), 'uv': (np.c_[d['uv'][:, 0], 1 - d['uv'][:, 1]].astype(np.float32), 'f32')}  # 게임 질감 읽개가 그림을 뒤집어 올린다(v는 아래→위)
    if rigid_bone is None:
        attrs['skinIndex'] = (d['J'], 'u8')
        attrs['skinWeight'] = (d['W'], 'u8n')
    pk.mesh(name, mat, attrs, d['I'].ravel(), bone=rigid_bone)
    return len(d['I'])


def tex(src, dst, size, mode='RGB'):
    im = Image.open(src).convert(mode)
    if im.size[0] > size:
        im = im.resize((size, size), Image.LANCZOS)
    im.save(os.path.join(OUT, dst), 'WEBP', quality=88, method=6)


def build(kind):
    K = 'Male' if kind == 'm' else 'Female'
    sh = Gltf(os.path.join(BASE, f'Superhero_{K}_FullBody.gltf'))
    pea = Gltf(os.path.join(OFD, f'{K}_Peasant.gltf'))
    ran = Gltf(os.path.join(OFD, f'{K}_Ranger.gltf'))
    ps_sh, ps_pea, ps_ran = make_pose(sh, kind), make_pose(pea, kind), make_pose(ran, kind)
    name = f'qt_{kind}'
    pk = Packer()
    # 뼈: 옷 쪽(Regular 비율) 쉼자세 관절 자리
    for b in ORDER:
        pk.meta['bones'].append({'name': b, 'parent': ORDER.index(PARENT[b]) if PARENT[b] else -1,
                                 'pos': [round(float(x), 5) for x in ps_pea.pos(OURS[b])]})
    headPos = ps_pea.pos('Head')

    # 머리: 머리·목 무게가 0.5 넘는 꼭짓점만 있는 면
    def head_faces(o, idx):
        hw = np.zeros(len(o['P']))
        for c in range(o['J'].shape[1]):
            hw += np.where(np.isin(o['J'][:, c], ['Head', 'neck_01']), o['W'][:, c], 0)
        return (hw[idx] > 0.5).all(1)
    tris = {}
    head = gather(sh, ps_sh, keep_mat=lambda m: m.startswith('MI_Superhero'), face_filter=head_faces)
    tris['skin'] = put(pk, 'skin', 'qskin', head)
    bm = [m['name'] for m in sh.g['materials'] if m['name'].startswith('MI_Hair')][0]
    tris['brows'] = put(pk, 'brows', 'qhair2' if bm.endswith('_2') else 'qhair1', gather(sh, ps_sh, keep_mat=lambda m: m.startswith('MI_Hair')))
    eyes = gather(sh, ps_sh, keep_mat=lambda m: m == 'MI_Eyes')
    tris['eyes'] = put(pk, 'eyes', 'qeye', eyes)
    eyeY = float(eyes['P'][:, 1].mean() - headPos[1])
    # 기본 옷(농부): 몸통(팔·손 포함)·다리(발 포함). 손 피부는 따로 재질
    cl = lambda m: not m.startswith('MI_Regular')
    tris['chest_base'] = put(pk, 'chest_base', 'qpeasant', gather(pea, ps_pea, keep_mesh=lambda n: n.endswith(('_Arms', '_Body')), keep_mat=cl))
    tris['chest_base.hand'] = put(pk, 'chest_base.hand', 'qhand', gather(pea, ps_pea, keep_mesh=lambda n: n.endswith('_Arms'), keep_mat=lambda m: m.startswith('MI_Regular')))
    tris['legs_base'] = put(pk, 'legs_base', 'qpeasant', gather(pea, ps_pea, keep_mesh=lambda n: n.endswith(('_Legs', '_Feet')), keep_mat=cl))
    # 머리카락: 머리 뼈 국소 좌표(뼈 축이 세계축과 같다). 기본은 짧은 머리, 나머지는 따로 묶음
    styles = ['SimpleParted', 'Buzzed', 'Long', 'Beard'] if kind == 'm' else ['Long', 'Buns', 'BuzzedFemale', 'SimpleParted']
    default = 'SimpleParted' if kind == 'm' else 'Long'
    hairs = {}
    for st in styles:
        hg = Gltf(os.path.join(HAIRD, f'Hair_{st}.gltf'))
        d = gather(hg, make_pose(hg, kind))
        hm = 'qhair2' if hg.g['materials'][0]['name'].endswith('_2') else 'qhair1'
        if st == default:
            tris['hair'] = put(pk, 'hair', hm, d, rigid_bone='head', origin=headPos)
        if st == default:
            continue
        hp = Packer()
        put(hp, 'hair', hm, d, rigid_bone='head', origin=headPos)
        hp.meta['extra'] = {'hairStyle': st.lower()}
        hp.write(os.path.join(OUT, f'{name}-hair-{st.lower()}'))
        hairs[st.lower()] = f'{name}-hair-{st.lower()}'
    # 갑옷 종류 묶음: light = 레인저(두건·어깨·팔찌·허리띠·장화)
    lp = Packer()
    lt = {}
    lt['head_light'] = put(lp, 'head_light', 'qranger', gather(ran, ps_ran, keep_mesh=lambda n: n.endswith('_Hood')))
    lt['chest_light'] = put(lp, 'chest_light', 'qranger', gather(ran, ps_ran, keep_mesh=lambda n: '_Arms' in n or '_Body' in n or '_Acc_' in n, keep_mat=cl))
    lt['chest_light.hand'] = put(lp, 'chest_light.hand', 'qhand', gather(ran, ps_ran, keep_mesh=lambda n: n.endswith('_Arms'), keep_mat=lambda m: m.startswith('MI_Regular')))
    lt['legs_light'] = put(lp, 'legs_light', 'qranger', gather(ran, ps_ran, keep_mesh=lambda n: '_Legs' in n or '_Feet' in n))
    lp.meta['extra'] = {'class': 'light'}
    lp.write(os.path.join(OUT, f'{name}-light'))

    sk = 'Male_Dark' if kind == 'm' else 'Female_Dark_BaseColor'
    pk.meta['textures'] = {
        'skin': f'{name}-skin.webp', 'skinN': f'{name}-skinN.webp',
        'hand': f'{name}-hand.webp',
        'peasant': 'qt_peasant.webp', 'peasantN': 'qt_peasantN.webp', 'peasantORM': 'qt_peasantORM.webp',
        'ranger': 'qt_ranger.webp', 'rangerN': 'qt_rangerN.webp', 'rangerORM': 'qt_rangerORM.webp',
        'hair1': 'qt_hair1.webp', 'hair2': 'qt_hair2.webp', 'eye': 'qt_eye.webp',
    }
    tex(os.path.join(BASE, f'T_Superhero_{sk}.png'), f'{name}-skin.webp', 2048)
    tex(os.path.join(BASE, f'T_Superhero_{K}_Normal.png'), f'{name}-skinN.webp', 1024)
    tex(os.path.join(OFD, f'T_Regular_{K}_Dark_BaseColor.png'), f'{name}-hand.webp', 1024)
    hand_r = ps_pea.cur['hand_r']
    mid = (ps_pea.pos('middle_02_r') + ps_pea.pos('index_02_r')) / 2
    grip = mid - ps_pea.pos('hand_r')
    grip = grip + np.array([0, 0, 0.0])
    P = {b['name']: np.array(b['pos']) for b in pk.meta['bones']}
    height = float(head['P'][:, 1].max())
    pk.meta['extra'] = {
        'qt': True, 'female': kind == 'f', 'eyeY': round(eyeY, 4), 'hipsY': float(P['hips'][1]), 'height': height,
        'gripR': [round(float(x), 4) for x in grip], 'gid': {},
        'hairDefault': default.lower(), 'hairs': {k: v for k, v in hairs.items() if k != default.lower()},
        'classes': {'light': f'{name}-light', 'knight': f'pioneer_{kind}-knight'},
        'credit': 'Quaternius Universal Base Characters·Modular Character Outfits - Fantasy (CC0)',
    }
    pk.write(os.path.join(OUT, name))
    print(name, 'tris', {k: v for k, v in {**tris, **lt}.items()}, 'height', round(height, 3), 'grip', pk.meta['extra']['gripR'])


def shared_textures():
    for o, n in (('Peasant', 'peasant'), ('Ranger', 'ranger')):
        tex(os.path.join(OFD, f'T_{o}_BaseColor.png'), f'qt_{n}.webp', 2048)
        tex(os.path.join(OFD, f'T_{o}_Normal.png'), f'qt_{n}N.webp', 2048)
        tex(os.path.join(OFD, f'T_{o}_ORM.png'), f'qt_{n}ORM.webp', 1024)
    for i in (1, 2):
        tex(os.path.join(BASE, f'T_Hair_{i}_BaseColor.png'), f'qt_hair{i}.webp', 1024)
    tex(os.path.join(BASE, 'T_Eye_Brown.png'), 'qt_eye.webp', 256)


if __name__ == '__main__':
    which = sys.argv[4:] or ['m', 'f']
    shared_textures()
    for k in which:
        build(k)
