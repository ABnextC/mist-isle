# 소품 촬영(v3.50): 게임을 띄워 마을 소품(통 무더기·손수레·우물·벤치·상자 더미) 가까이에 따로 카메라를 두고 찍는다.
# 정적 서버(8765, 환경 변수 PORT) 필요. KINDS=boat,sign 처럼 고를 수 있다. 사용: python3 tools/prop_shot.py OUT_PREFIX [noprops] [high|low]
# 같은 장면을 ?noprops(예전 절차 모형)로도 찍어 전후를 견준다. 후처리(post)는 거치지 않은 원 렌더다.
import asyncio, sys, json, base64
from playwright.async_api import async_playwright
ARGS = ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/props'
noprops = 'noprops' in sys.argv[2:]
tier = 'low' if 'low' in sys.argv[2:] else 'high'
JS = """async (kinds)=>{
const THREE=await import('three');
const MT=await import('/client/game/gfx/materials.js'); // v3.80: 카메라 앞 비우기(v3.66·v3.72) 끄기 — 가까이 찍으면 소품이 비워진다
MT.G.uFocus.value.w=0; MT.G.uNearFade.value.set(0,0.01,0,0.01);
const m=window.__mist, v=m.gfx.view, hf=m.gfx.ground.hf, spots=m.gfx.decor.spots;
const cam=new THREE.PerspectiveCamera(40, 900/560, 0.1, 400);
const shots=[];
const town=m.game.data.settlements['s_lighthouse']||Object.values(m.game.data.settlements)[0];
for(const [kind,dist,h,az,look] of kinds){
  let p=null;
  if(kind==='town'){p=[town.x+6,town.z+4];}
  else{const L=(spots[kind]||[]).slice().sort((a,b)=>Math.hypot(a[0]-town.x,a[1]-town.z)-Math.hypot(b[0]-town.x,b[1]-town.z));p=L[0];}
  if(!p){shots.push([kind,null]);continue;}
  const y=hf.height(p[0],p[1]);
  cam.position.set(p[0]+Math.sin(az)*dist, y+h, p[1]+Math.cos(az)*dist);
  cam.lookAt(p[0], y+(look||0.5), p[1]);
  v.renderer.render(v.scene, cam);
  shots.push([kind, v.renderer.domElement.toDataURL('image/png'), p]);
}
return shots;}"""
KINDS = [['barrels', 3.2, 1.6, 0.6], ['cart', 3.6, 1.8, 2.2], ['well', 4.6, 2.4, 0.5], ['bench', 3.0, 1.4, 0.3], ['town', 12, 6, 0.8],
         ['boat', 3.6, 2.0, 0.9], ['sign', 5.0, 2.0, 0.4, 1.3]]  # v3.80: 쪽배·이정표
import os
if os.environ.get('KINDS'): KINDS = [k for k in KINDS if k[0] in os.environ['KINDS'].split(',')]
PORT = os.environ.get('PORT', '8765')  # v3.80: 옛 판 서버와 견줄 때

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS, executable_path=os.environ.get('CHROMIUM', '/opt/pw-browsers/chromium'))
        pg = await (await b.new_context(viewport={'width': 900, 'height': 560})).new_page()
        logs = []
        pg.on('console', lambda msg: logs.append(msg.text) if 'props' in msg.text or '소품' in msg.text else None)
        await pg.add_init_script("localStorage.setItem('mist-isle:gfx','%s');" % tier)
        await pg.goto(f"http://127.0.0.1:{PORT}/?seed=7&fresh&nowarm" + ("&noprops" if noprops else ""))
        await pg.wait_for_function("window.__mist && window.__mist.gfx && !document.getElementById('boot')", timeout=600000)
        await pg.wait_for_timeout(4000)
        r = await pg.evaluate(JS, KINDS)
        info = {}
        for kind, url, *rest in r:
            if not url: print(kind, '없음'); continue
            open(f'{out}-{kind}.png', 'wb').write(base64.b64decode(url.split(',')[1]))
            info[kind] = rest[0]
        st = await pg.evaluate("(()=>{const i=window.__mist.gfx.view.renderer.info;return {calls:i.render.calls,tris:i.render.triangles}})()")
        print(json.dumps({'spots': info, 'last': st, 'logs': logs[:3]}, ensure_ascii=False))
        await b.close()
asyncio.run(main())
