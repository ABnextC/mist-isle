# 장면 촬영(v3.57): python3 tools/shots/shoot.py OUT PORT [장면 json] [이름,이름…]
# 정적 서버(python3 -m http.server PORT)가 필요하다. 장면마다 x 좌표로 섬(지역)이 정해지고,
# 섬마다 새 판을 만들어 그 자리로 옮긴 뒤 저장·다시 불러와야 그 섬이 그려진다. 높음 화질, 시드 7.
import asyncio, sys, json
from playwright.async_api import async_playwright
ARGS = ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
out = sys.argv[1]; port = sys.argv[2]
import os
SPOTS = json.loads(open(sys.argv[3] if len(sys.argv) > 3 else os.path.join(os.path.dirname(__file__), 'scenes.json')).read())
if len(sys.argv) > 4: SPOTS = [s for s in SPOTS if s['name'] in sys.argv[4].split(',')]
groups = {}
for s in SPOTS: groups.setdefault(int(s['x'] // 1000), []).append(s)
SET = """(s)=>{const m=window.__mist,a=m.game.state.actors.p1;a.x=s.x;a.z=s.z;if(a.tx!==undefined){a.tx=s.x;a.tz=s.z;}a.path=null;a.target=null;
 if(m.cam){m.cam.st.yaw=s.yaw;m.cam.st.pitch=s.pitch;m.cam.st.dist=s.dist;}}"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS, executable_path=os.environ.get("CHROMIUM", "/opt/pw-browsers/chromium"))
        for g, spots in groups.items():
            ctx = await b.new_context(viewport={'width': 960, 'height': 600})
            pg = await ctx.new_page()
            await pg.add_init_script("localStorage.setItem('mist-isle:gfx','high');")
            await pg.goto(f"http://127.0.0.1:{port}/?seed=7&fresh&nowarm")
            await pg.wait_for_function("window.__mist && window.__mist.game", timeout=900000)
            await pg.evaluate(SET, spots[0])
            await pg.evaluate("()=>localStorage.setItem('mist-isle:v1', window.__mist.game.save())")
            await pg.goto(f"http://127.0.0.1:{port}/?seed=7&nowarm")
            await pg.wait_for_function("window.__mist && window.__mist.gfx && window.__mist.cam && !document.getElementById('boot')", timeout=900000)
            await pg.wait_for_timeout(3000)
            await pg.add_style_tag(content="body>*:not(canvas){visibility:hidden!important} canvas{visibility:visible!important}")
            for s in spots:
                await pg.evaluate(SET, s)
                await pg.wait_for_timeout(s.get('wait', 7000))
                await pg.evaluate(SET, s)
                await pg.wait_for_timeout(1500)
                await pg.screenshot(path=f"{out}_{s['name']}.jpg", type='jpeg', quality=85, timeout=180000)
                print('shot', s['name'], flush=True)
            await ctx.close()
        await b.close()
asyncio.run(main())
