"""건물 안 촬영: python3 tools/shots/interior.py OUT PORT [장면,장면…]
마을 공용 건물(data/housing.json buildings)이나 그 안의 지역 좌표에 카메라를 두고 찍는다. 정적 서버가 켜져 있어야 한다.
환경 변수: GFX(기본 high), W·H(기본 1280×760), SCALE(그리기 배율, 기본 1), EXTRA(주소 뒤에 붙일 것), T(게임 시각 초, 기본 300 = 한낮)
"""
import asyncio, base64, os, sys
from playwright.async_api import async_playwright

OUT, PORT = sys.argv[1], sys.argv[2]
ONLY = sys.argv[3].split(',') if len(sys.argv) > 3 else None
E = os.environ.get
# 이름: (건물, 층, 사람 자리[x,z], 카메라[x,y,z], 보는 곳[x,y,z], 화각)
SHOTS = {
    'inn': ('inn_lighthouse', 0, [4.6, 3.2], [4.9, 2.5, 3.5], [-1.2, 0.8, -1.4], 62),
    'inn_counter': ('inn_lighthouse', 0, [4.6, 3.2], [-1.2, 1.75, 1.0], [-2.7, 1.05, -1.6], 50),
    'inn_table': ('inn_lighthouse', 0, [-1, 3.2], [2.55, 1.45, 2.15], [1.55, 0.8, 0.95], 45),
    'inn_kitchen': ('inn_lighthouse', 0, [4.6, 3.2], [0.1, 1.75, -0.7], [-0.2, 1.2, -3.6], 62),
    'inn_fire': ('inn_lighthouse', 0, [4.6, 3.2], [2.2, 1.15, -1.55], [1.8, 0.72, -3.4], 45),
    'inn_window': ('inn_lighthouse', 0, [-1, 3.2], [2.6, 1.6, -1.6], [3.45, 1.42, -3.8], 50),
    'inn_outside': ('inn_lighthouse', 0, [1.5, -6.6], [4.6, 1.9, -8.6], [2.6, 1.9, -3.8], 55),
    'inn_hearth': ('inn_lighthouse', 0, [4.6, 3.2], [3.0, 1.6, -0.6], [1.5, 0.9, -3.4], 58),
    'inn_loft': ('inn_lighthouse', 1, [1.0, -0.6], [1.4, 4.55, 3.4], [3.6, 3.85, 2.2], 55),
    'tavern_loft': ('tavern_lighthouse', 1, [-1.6, 3.0], [3.6, 4.7, 3.4], [1.0, 3.9, 0.6], 58),
    'tavern': ('tavern_lighthouse', 0, [4.6, 3.2], [4.9, 2.5, 3.5], [-1.2, 0.8, -1.6], 62),
    'tavern_bar': ('tavern_lighthouse', 0, [4.6, 3.2], [1.6, 1.75, 0.2], [-0.6, 1.0, -2.2], 55),
    'shop': ('shop_lighthouse', 0, [4.6, 3.2], [4.9, 2.4, 3.6], [-0.6, 0.8, -1.4], 62),
    'shop_table': ('shop_lighthouse', 0, [-1, 3.2], [1.9, 1.7, 3.4], [0.7, 0.85, 2.1], 50),
}
JS = """async ([bld, floor, me, cam, look, fov, T]) => {
  const m = window.__mist, a = m.game.state.actors.p1, b = m.game.interior(bld), v = m.gfx.view;
  const G = (await import(new URL('client/game/gfx/materials.js', document.baseURI).href)).G;
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  const w = ([x, z]) => [b.x + x * c + z * s, b.z - x * s + z * c];
  [a.x, a.z] = w(me); a.floor = floor; a.path = null; if (a.tx !== undefined) { a.tx = a.x; a.tz = a.z; }
  const by = b.y ?? v.scene.getObjectByName('home:' + bld)?.position.y ?? m.gfx.ground.hf.height(b.x, b.z);
  if (!m.camHook) { // 카메라 앞 비우기를 끈다: 재질마다 범위가 따로라 그리기 직전에 모두 고친다
    const R = v.render; v.render = (...q) => { G.uFocus.value.w = 0; v.scene.traverse((o) => { for (const t of [].concat(o.material || [])) v.renderer.properties.get(t).uniforms?.uNearFade?.value.set(0.05, 0.1, 0.01, 0.02); }); return R.apply(v, q); };
    const o = m.cam.update; m.cam.update = (...q) => { const r = o.apply(m.cam, q); m.camHook?.(v.camera); return r; }; }
  const P = w([cam[0], cam[2]]), L = w([look[0], look[2]]);
  m.camHook = (k) => { k.position.set(P[0], by + cam[1], P[1]); k.fov = fov; k.near = 0.05; k.updateProjectionMatrix(); k.lookAt(L[0], by + look[1], L[1]); k.updateMatrixWorld(); };
  m.game.state.tick = Math.round(T * m.game.data.config.time.hz); m.game.state.t = T;
  return { by, keys: Object.keys(b) };
}"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], executable_path=E('CHROMIUM', '/opt/pw-browsers/chromium'))
        pg = await (await b.new_context(viewport={'width': int(E('W', '1280')), 'height': int(E('H', '760'))}, device_scale_factor=float(E('SCALE', '1')))).new_page()
        pg.on('pageerror', lambda e: print('오류', str(e)[:300], flush=True))
        pg.on('console', lambda m: print('경고', m.text[:200], flush=True) if '못 읽음' in m.text else None)
        await pg.add_init_script(f"try{{localStorage.setItem('mist-isle:gfx','{E('GFX', 'high')}')}}catch{{}}")
        await pg.goto(f"http://127.0.0.1:{PORT}/?seed=7&fresh&nowarm&real=1{E('EXTRA', '')}", timeout=300000)
        await pg.wait_for_function("window.__mist && window.__mist.gfx && window.__mist.cam && !document.getElementById('boot')", timeout=300000)
        await pg.add_style_tag(content='body>*:not(canvas){visibility:hidden!important}')
        for n, (bld, *rest) in SHOTS.items():
            if ONLY and n not in ONLY:
                continue
            r = await pg.evaluate(JS, [bld, *rest, float(E('T', '300'))])
            await pg.wait_for_timeout(int(E('WAIT', '6000')))
            await pg.screenshot(path=f'{OUT}_{n}.jpg', type='jpeg', quality=92, timeout=120000)
            i = await pg.evaluate('(()=>{const i=window.__mist.gfx.view.renderer.info;return [i.render.calls,i.render.triangles,i.memory.textures]})()')
            print(n, r, i, flush=True)
        await b.close()
asyncio.run(main())
