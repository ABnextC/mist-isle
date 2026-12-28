"""홍보 영상 촬영: 시계를 한 장씩 넘기며 게임 화면을 프레임으로 뽑는다(느린 렌더러에서도 매끄럽다).
쓰는 법: python3 tools/promo/film.py PORT OUT [장면,장면…]   (장면은 tools/promo/shots.js, 정적 서버가 켜져 있어야 한다)
환경 변수: W·H(크기, 기본 1280×720), FPS(24), GFX(high), STILL=k(고르게 k장만)
  SEC=길이 상한(초), SCALE(그리기 배율)
"""
import asyncio, base64, os, sys, time
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
PORT, OUT = sys.argv[1], sys.argv[2]
ONLY = sys.argv[3].split(',') if len(sys.argv) > 3 else None
W, H, FPS = int(os.environ.get('W', 1280)), int(os.environ.get('H', 720)), int(os.environ.get('FPS', 24))
STILL = os.environ.get('STILL')
GFX = os.environ.get('GFX', 'high')
ARGS = ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
CLOCK = """
(() => {
  const now = performance.now.bind(performance), raf = window.requestAnimationFrame.bind(window);
  const F = window.__film = { on: false, T: 0, q: [], shot: null, u: 0, s: 0 };
  performance.now = () => (F.on ? F.T : now());
  window.requestAnimationFrame = (cb) => (F.on ? F.q.push(cb) : raf(cb));
  F.start = () => { F.T = now(); F.on = true; };
  F.step = (ms) => { F.T += ms; const q = F.q; F.q = []; for (const cb of q) cb(F.T); };
  F.grab = () => document.querySelector('body > canvas').toDataURL('image/jpeg', 0.93).slice(23);
})();
"""

async def main():
    shots_js = open(os.path.join(HERE, 'shots.js'), encoding='utf8').read()
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS, executable_path=os.environ.get('CHROMIUM', '/opt/pw-browsers/chromium'))
        pg = None

        async def fresh_page():  # 섬을 바꿀 때마다 새 창: 앞 섬이 쓰던 메모리를 비운다
            nonlocal pg
            if pg: await pg.context.close()
            ctx = await b.new_context(viewport={'width': W, 'height': H})
            pg = await ctx.new_page()
            pg.on('pageerror', lambda e: print('오류', str(e)[:300], flush=True))
            await pg.add_init_script(CLOCK)
            await pg.add_init_script(f"try{{localStorage.setItem('mist-isle:gfx','{GFX}')}}catch{{}}")

        await fresh_page()
        url = f'http://127.0.0.1:{PORT}/?seed=7&nowarm&real=1'
        ready = "window.__mist && window.__mist.gfx && window.__mist.cam && !document.getElementById('boot')"
        region = None

        async def load(x, z, fresh):
            if fresh:
                await pg.goto(url + '&fresh', timeout=300000)
                await pg.wait_for_function(ready, timeout=300000)
                await pg.evaluate("([x,z])=>{const m=window.__mist,a=m.game.state.actors.p1;a.x=x;a.z=z;localStorage.setItem('mist-isle:v1',m.game.save())}", [x, z])
                if x < 1000: return
            await pg.goto(url, timeout=300000)
            await pg.wait_for_function(ready, timeout=300000)

        await pg.goto(f'http://127.0.0.1:{PORT}/README.md')
        names = await pg.evaluate(shots_js + ";Object.entries(SHOTS).map(([k,s])=>[k,s.at,s.sec,!!s.hud])")
        names = [n for n in names if not ONLY or n[0] in ONLY]
        for name, at, sec, hud in names:
            r = int(at[0] // 1000)
            if r != region:
                await fresh_page()
                await load(at[0], at[1], True)
                region = r
                await pg.add_script_tag(content=shots_js + ';window.SHOTS=SHOTS;')
                await pg.evaluate('()=>filmSetup()')
                await pg.add_style_tag(content='.toast,.log,.feed{display:none!important}')
            t0 = time.time()
            await pg.evaluate("(n)=>filmBegin(n)", name)
            n = round(min(sec, float(os.environ.get('SEC', 99))) * FPS)
            os.makedirs(f'{OUT}/{name}', exist_ok=True)
            want = {round((k + 0.5) * n / int(STILL)) for k in range(int(STILL))} if STILL else None
            for i in range(n):
                keep = want is None or i in want
                keys = await pg.evaluate("([i,n,dt,g,r])=>filmStep(i,n,dt,g,r)", [i, n, 1000 / FPS, keep and not hud, keep])
                f = f'{OUT}/{name}/{i:04d}.jpg'
                if keep and hud: await pg.screenshot(path=f, type='jpeg', quality=93, timeout=120000)
                elif keep: open(f, 'wb').write(base64.b64decode(keys))
            # 메모리가 모자라 그래픽 처리기가 죽으면 까만 장면이 조용히 이어진다: 바로 멈춘다
            if await pg.evaluate("()=>[...document.querySelectorAll('canvas')].some(c=>c.getContext('webgl2')?.isContextLost())"):
                sys.exit(f'{name}: 그래픽이 끊겨 까맣게 나왔다. 동시에 띄운 창을 줄이고 다시 찍는다')
            print(f'{name} {n}장 {time.time() - t0:.0f}초', flush=True)
        await b.close()

asyncio.run(main())
