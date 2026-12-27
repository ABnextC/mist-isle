# 장면 촬영(v3.57): python3 tools/shots/shoot.py OUT PORT [장면 json] [이름,이름…]
# 환경 변수: GFX(화질 단계, 기본 high), VW·VH(창 크기, 기본 960×600), PRE(장면 전에 돌릴 JS 식, 점검용).
# 정적 서버(python3 -m http.server PORT)가 필요하다. 장면마다 x 좌표로 섬(지역)이 정해지고,
# 섬마다 새 판을 만들어 그 자리로 옮긴 뒤 저장·다시 불러와야 그 섬이 그려진다. 높음 화질, 시드 7.
import asyncio, sys, json
from playwright.async_api import async_playwright
ARGS = ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
out = sys.argv[1]; port = sys.argv[2]
import os
EXTRA = os.environ.get('EXTRA', '')  # 주소 뒤에 붙일 것(예: '&real=1', 2026-12-27)
SPOTS = json.loads(open(sys.argv[3] if len(sys.argv) > 3 else os.path.join(os.path.dirname(__file__), 'scenes.json')).read())
for s in SPOTS: s.setdefault('t', float(os.environ.get('SHOT_T', 120)))
if len(sys.argv) > 4: SPOTS = [s for s in SPOTS if s['name'] in sys.argv[4].split(',')]
groups = {}
for s in SPOTS: groups.setdefault(int(s['x'] // 1000), []).append(s)
# 짐승 장면(v3.60): mob(종류)이 있으면 (x,z)에서 가장 가까운 그 짐승 뒤 back m(기본 5)에 서서 yaw 쪽으로 본다.
# NPC 장면(v3.61): npc(아이디)가 있으면 그 NPC가 보는 쪽 back m(기본 3), 옆 side m에 서서 NPC를 마주 본다(yaw는 자동).
# 하루 때를 고정한다(v3.59, v3.62에서 tick도 맞춤 — t는 매 틱 tick/hz로 다시 계산된다): 화질이 높을수록 느리게 그려져 게임 시계가 덜 간다. 환경 변수 SHOT_T(게임 초, 기본 120)로 맞춘다
SET = """(s)=>{const m=window.__mist,a=m.game.state.actors.p1;m.game.state.tick=Math.round(s.t*m.game.data.config.time.hz);m.game.state.t=s.t;let X=s.x,Z=s.z;if(s.npc){const n=m.game.statics.find(o=>o.npc===s.npc);if(n){const b=s.back||3,sd=s.side||1.1,r=n.rot;s.yaw=r+Math.PI;X=n.x+Math.sin(r)*b+Math.cos(r)*sd;Z=n.z+Math.cos(r)*b-Math.sin(r)*sd;}}if(s.mob){let b=null,bd=1e9;for(const o of Object.values(m.game.state.mobs)){if(o.type!==s.mob||o.mode==='dead'||o.mode==='away')continue;const d=Math.hypot(o.x-s.x,o.z-s.z);if(d<bd){bd=d;b=o;}}if(b){X=b.x-Math.sin(s.yaw)*(s.back||5);Z=b.z-Math.cos(s.yaw)*(s.back||5);}}a.x=X;a.z=Z;if(a.tx!==undefined){a.tx=X;a.tz=Z;}a.path=null;a.target=null;
 if(m.cam){m.cam.st.yaw=s.yaw;m.cam.st.pitch=s.pitch;m.cam.st.dist=s.dist;}}"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS, executable_path=os.environ.get("CHROMIUM", "/opt/pw-browsers/chromium"))
        for g, spots in groups.items():
            ctx = await b.new_context(viewport={'width': int(os.environ.get('VW', 960)), 'height': int(os.environ.get('VH', 600))})
            pg = await ctx.new_page()
            await pg.add_init_script("localStorage.setItem('mist-isle:gfx','"+os.environ.get('GFX','high')+"');")
            await pg.goto(f"http://127.0.0.1:{port}/?seed=7&fresh&nowarm{EXTRA}", timeout=600000)
            await pg.wait_for_function("window.__mist && window.__mist.game", timeout=900000)
            await pg.evaluate(SET, spots[0])
            await pg.evaluate("()=>localStorage.setItem('mist-isle:v1', window.__mist.game.save())")
            await pg.goto(f"http://127.0.0.1:{port}/?seed=7&nowarm{EXTRA}", timeout=600000)
            await pg.wait_for_function("window.__mist && window.__mist.gfx && window.__mist.cam && !document.getElementById('boot')", timeout=900000)
            await pg.wait_for_timeout(3000)
            await pg.add_style_tag(content="body>*:not(canvas){visibility:hidden!important} canvas{visibility:visible!important}")
            # 점검용(v3.71): 환경 변수 PRE의 JS 식을 장면 전에 한 번 돌린다(예: 물체 숨기기)
            if os.environ.get('PRE'): await pg.evaluate(os.environ['PRE'])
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
