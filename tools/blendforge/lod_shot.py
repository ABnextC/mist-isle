# blendforge.lod_shot — 나무 LOD 전후 비교 촬영(v3.80). 망원 카메라로 먼 나무를 크게 찍는다.
# 사용: python3 tools/blendforge/lod_shot.py OUT_PREFIX PORT [화질=ultra]
# 섬마다 새 판을 열어 플레이어를 카메라 자리에 두고(나무 LOD는 플레이어 거리로 고른다) 숲 쪽을 시야각 FOV로 본다.
# 후처리 없이 장면을 바로 그린 원 렌더다. 같은 명령을 옛 판 서버로 돌려 나란히 견준다.
import asyncio, sys, json, base64, os
from playwright.async_api import async_playwright
ARGS = ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
out, port = sys.argv[1], sys.argv[2]
tier = sys.argv[3] if len(sys.argv) > 3 else 'ultra'
# 이름, 섬, 표적 x·z, 방향(라디안, 표적에서 카메라 쪽), 거리 m, 눈높이 m, 시야각
SPOTS = [
    ('forest_90', 0, 196, 275, 3.4, 90, 14, 16),
    ('forest_200', 0, 196, 275, 3.4, 200, 30, 9),
    ('ash_90', 2, 2230, 250, 3.9, 90, 20, 16),
    ('ash_200', 2, 2230, 250, 3.9, 200, 40, 9),
    ('moon_90', 4, 4230, 380, 2.4, 90, 14, 16),
]
if os.environ.get('ONLY'): SPOTS = [s for s in SPOTS if s[0] in os.environ['ONLY'].split(',')]
JS = """async ([x,z,tx,tz,h,fov])=>{
const THREE=await import('three');
const m=window.__mist, v=m.gfx.view, hf=m.gfx.ground.hf;
m.gfx.flora.update(1e9,1e9); m.gfx.flora.update(x,z);
const cam=new THREE.PerspectiveCamera(fov, 1200/720, 0.5, 2000);
cam.position.set(x, hf.height(x,z)+h, z);
cam.lookAt(tx, hf.height(tx,tz)+6, tz);
v.renderer.setRenderTarget(null);
v.renderer.render(v.scene, cam);
const i=v.renderer.info.render;
return [v.renderer.domElement.toDataURL('image/png'), i.triangles, i.calls];}"""
async def main():
    import math
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS, executable_path=os.environ.get("CHROMIUM", "/opt/pw-browsers/chromium"))
        res = {}
        groups = {}
        for s in SPOTS: groups.setdefault(s[1], []).append(s)
        for g, spots in groups.items():
            ctx = await b.new_context(viewport={'width': 1200, 'height': 720})
            pg = await ctx.new_page()
            await pg.add_init_script(f"localStorage.setItem('mist-isle:gfx','{tier}');")
            await pg.goto(f"http://127.0.0.1:{port}/?seed=7&fresh&nowarm")
            await pg.wait_for_function("window.__mist && window.__mist.game", timeout=900000)
            _, _, tx, tz, a, d, *_ = spots[0]
            await pg.evaluate(f"(()=>{{const p=window.__mist.game.state.actors.p1;p.x={tx + math.sin(a) * d};p.z={tz + math.cos(a) * d};localStorage.setItem('mist-isle:v1', window.__mist.game.save());}})()")
            await pg.goto(f"http://127.0.0.1:{port}/?seed=7&nowarm")
            await pg.wait_for_function("window.__mist && window.__mist.gfx && window.__mist.cam && !document.getElementById('boot')", timeout=900000)
            await pg.wait_for_timeout(5000)
            for name, _, tx, tz, a, d, h, fov in spots:
                x, z = tx + math.sin(a) * d, tz + math.cos(a) * d
                await pg.evaluate(f"(()=>{{const p=window.__mist.game.state.actors.p1;p.x={x};p.z={z};if(p.tx!==undefined){{p.tx={x};p.tz={z};}}p.path=null;}})()")
                await pg.wait_for_timeout(6000)
                url, tri, calls = await pg.evaluate(JS, [x, z, tx, tz, h, fov])
                open(f'{out}_{name}.png', 'wb').write(base64.b64decode(url.split(',')[1]))
                res[name] = [round(tri / 1000), calls]
                print(name, res[name], flush=True)
            await ctx.close()
        print(json.dumps(res))
        await b.close()
asyncio.run(main())
