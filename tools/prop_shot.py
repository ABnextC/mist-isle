# 소품 촬영(v3.50): 게임을 띄워 마을 소품(통 무더기·손수레·우물·벤치·상자 더미) 가까이에 따로 카메라를 두고 찍는다.
# 정적 서버(8765) 필요. 사용: python3 tools/prop_shot.py OUT_PREFIX [noprops] [high|low]
# 같은 장면을 ?noprops(예전 절차 모형)로도 찍어 전후를 견준다. 후처리(post)는 거치지 않은 원 렌더다.
import asyncio, sys, json, base64
from playwright.async_api import async_playwright
ARGS = ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/props'
noprops = 'noprops' in sys.argv[2:]
tier = 'low' if 'low' in sys.argv[2:] else 'high'
JS = """async (kinds)=>{
const THREE=await import('three');
const m=window.__mist, v=m.gfx.view, hf=m.gfx.ground.hf, spots=m.gfx.decor.spots;
const cam=new THREE.PerspectiveCamera(40, 900/560, 0.1, 400);
const shots=[];
const town=m.game.data.settlements['s_lighthouse']||Object.values(m.game.data.settlements)[0];
for(const [kind,dist,h,az] of kinds){
  let p=null;
  if(kind==='town'){p=[town.x+6,town.z+4];}
  else{const L=(spots[kind]||[]).slice().sort((a,b)=>Math.hypot(a[0]-town.x,a[1]-town.z)-Math.hypot(b[0]-town.x,b[1]-town.z));p=L[0];}
  if(!p){shots.push([kind,null]);continue;}
  const y=hf.height(p[0],p[1]);
  cam.position.set(p[0]+Math.sin(az)*dist, y+h, p[1]+Math.cos(az)*dist);
  cam.lookAt(p[0], y+0.5, p[1]);
  v.renderer.render(v.scene, cam);
  shots.push([kind, v.renderer.domElement.toDataURL('image/png'), p]);
}
return shots;}"""
KINDS = [['barrels', 3.2, 1.6, 0.6], ['cart', 3.6, 1.8, 2.2], ['well', 4.6, 2.4, 0.5], ['bench', 3.0, 1.4, 0.3], ['town', 12, 6, 0.8]]

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=ARGS)
        pg = await (await b.new_context(viewport={'width': 900, 'height': 560})).new_page()
        logs = []
        pg.on('console', lambda msg: logs.append(msg.text) if 'props' in msg.text or '소품' in msg.text else None)
        await pg.add_init_script("localStorage.setItem('mist-isle:gfx','%s');" % tier)
        await pg.goto("http://127.0.0.1:8765/?seed=7&fresh&nowarm" + ("&noprops" if noprops else ""))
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
