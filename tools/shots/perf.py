# 렌더 수치(v3.59): python3 tools/shots/perf.py PORT [화질] [all]
# 장면마다 [그리기 호출, 삼각형, 기하 수, 질감 수]. all이면 다섯 섬 마을·들판을 다 잰다(섬마다 저장 후 다시 불러옴).
# 소프트웨어 렌더러(swiftshader) 값이라 GPU 속도가 아니라 일의 양을 견주는 데 쓴다.
import asyncio, sys, json, os
from playwright.async_api import async_playwright
ARGS = ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
port = sys.argv[1]; tier = sys.argv[2] if len(sys.argv) > 2 else 'high'; every = len(sys.argv) > 3 and sys.argv[3] == 'all'
SPOTS = {0: [('town', 206, 54), ('forest', 196, 275), ('field', 205, 150)]}
if every:
    SPOTS.update({1: [('port', 1190, 62), ('swamp', 1230, 400)], 2: [('ashtown', 2200, 66), ('snow', 2230, 380)],
                  3: [('gate', 3200, 66), ('core', 3230, 400)], 4: [('moon', 4230, 110), ('moonlit', 4230, 380)]})
INFO = "(()=>{const r=window.__mist.gfx.view.renderer.info;return [r.render.calls, Math.round(r.render.triangles/1000)+'k', r.memory.geometries, r.memory.textures]})()"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS, executable_path=os.environ.get("CHROMIUM", "/opt/pw-browsers/chromium"))
        out = {}
        for g, spots in SPOTS.items():
            ctx = await b.new_context(viewport={'width': 960, 'height': 600})
            pg = await ctx.new_page()
            await pg.add_init_script(f"localStorage.setItem('mist-isle:gfx','{tier}');")
            await pg.goto(f"http://127.0.0.1:{port}/?seed=7&fresh&nowarm")
            await pg.wait_for_function("window.__mist && window.__mist.game", timeout=900000)
            if g:
                x, z = spots[0][1], spots[0][2]
                await pg.evaluate(f"(()=>{{const a=window.__mist.game.state.actors.p1;a.x={x};a.z={z};localStorage.setItem('mist-isle:v1', window.__mist.game.save());}})()")
                await pg.goto(f"http://127.0.0.1:{port}/?seed=7&nowarm")
            await pg.wait_for_function("window.__mist && window.__mist.cam && !document.getElementById('boot')", timeout=900000)
            for name, x, z in spots:
                await pg.evaluate(f"(()=>{{const a=window.__mist.game.state.actors.p1;a.x={x};a.z={z};}})()")
                await pg.wait_for_timeout(8000)
                out[name] = await pg.evaluate(INFO)
            await ctx.close()
        print(tier, port, json.dumps(out))
        await b.close()
asyncio.run(main())
