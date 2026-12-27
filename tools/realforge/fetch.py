"""Poly Haven(CC0) 스캔 받기: python3 tools/realforge/fetch.py [scans] (scans는 바위·소품·건물 질감, 약 1GB)  → REAL_SRC(기본 /tmp/lab/a)/<이름>/…"""
import json, os, subprocess, sys
SRC = os.environ.get('REAL_SRC', '/tmp/lab/a')
MODELS = dict(fir_tree_01='2k', fir_sapling_medium='1k', dead_tree_trunk='1k', tree_stump_01='1k', island_tree_01='2k', island_tree_02='2k', jacaranda_tree='2k', fern_02='1k', nettle_plant='1k', weed_plant_02='1k',
              celandine_01='1k', dandelion_01='1k', shrub_sorrel_01='1k', grass_medium_01='1k', dry_branches_medium_01='1k', bark_debris_01='1k')
GROUND = ('forrest_ground_01', 'forest_leaves_04', 'forest_ground_04', 'dense_sand')


def get(url, path):
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        subprocess.run(['curl', '-sf', '-o', path, url], check=True)


def files(name):
    return json.loads(subprocess.check_output(['curl', '-sf', f'https://api.polyhaven.com/files/{name}']))


def alpha_url(d, res):
    """잎 알파 지도는 따로 있다(JPG 색 지도에는 알파가 없다)"""
    for k, v in d.items():
        if 'lpha' in k and isinstance(v, dict) and res in v:
            return k, v[res].get('png', v[res].get('jpg'))['url']
    return None, None


def fetch_scans():
    """scans.py 표에 적힌 원본을 모두 받는다"""
    from scans import SCANS, ROCKS, TER
    for n in sorted({v[0] for v in [*SCANS.values(), *ROCKS.values()]} | set(TER.values())):
        d = files(n)
        if 'gltf' in d:
            g = (d['gltf'].get('2k') or d['gltf']['1k'])['gltf']
            for p, u in [(f'{n}.gltf', g['url'])] + [(k, v['url']) for k, v in g['include'].items()]:
                assert '..' not in p and not p.startswith('/')
                get(u, f'{SRC}/{n}/{p}')
        if n in TER.values():
            for k in ('Diffuse', 'nor_gl', 'AO', 'Rough', 'Displacement'):
                if k in d:
                    get(d[k]['2k']['jpg']['url'], f'{SRC}/{n}/{k}.jpg')
        print(n)


if __name__ == '__main__' and 'scans' in sys.argv:
    fetch_scans()
elif __name__ == '__main__':
    for n, res in MODELS.items():
        d = files(n)
        g = d['gltf'][res]['gltf']
        for p, u in [(f'{n}.gltf', g['url'])] + [(k, v['url']) for k, v in g['include'].items()]:
            assert '..' not in p and not p.startswith('/')
            get(u, f'{SRC}/{n}/{p}')
        k, u = alpha_url(d, res)
        if u:
            get(u, f'{SRC}/{n}/' + (k if k == 'Alpha' else k.lower()) + '.png')
        print(n, k or '-')
    for n in GROUND:
        d = files(n)
        for k in ('Diffuse', 'nor_gl', 'AO', 'Rough', 'Displacement'):
            get(d[k]['2k']['jpg']['url'], f'{SRC}/{n}/{k}.jpg')
        print(n)
