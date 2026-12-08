# 건물 불투명 점검(v3.50): 정적 서버(8765) 필요. 건물 둘레에서 안쪽으로 광선을 쏴, 처마 아래 높이에서 반대편까지 새는 틈이 있는지 본다.
# 지은 집(오두막·집·저택)은 시험용 집터 셋을 등대 마을에 세워서 본다. 사용: python3 tools/seal_audit.py [high|low]
import asyncio,sys,json
from playwright.async_api import async_playwright
ARGS=["--no-sandbox","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"]
tier=sys.argv[1] if len(sys.argv)>1 else "high"
JS="""async()=>{
const THREE=await import('three');
const m=window.__mist,g=m.game,scene=m.gfx.view.scene;
const ctx=g._ctx;const tiers=['hut','house','manor'];const pos=[[-34,-14,0.3],[34,-16,-0.4],[-30,28,2.0]];
pos.forEach((q,i)=>{const id='t'+i;ctx.data.housing.plots.push({id,at:'s_lighthouse',dx:q[0],dz:q[1],rot:q[2]});ctx.state.houses[id]={owner:'x',tier:tiers[i],furniture:[],garden:[],restAt:-1e9,since:0};});
ctx.refreshStatics();ctx.emit('house.buy',{actor:'p1',plot:'t0',at:'s_lighthouse',tier:'hut'});
await new Promise(r=>setTimeout(r,3000));
const ids=['t0','t1','t2','inn_lighthouse','tavern_lighthouse','shop_lighthouse'];
const out=[];
const ms=[];scene.traverse(o=>{if(o.isMesh&&!o.isInstancedMesh&&o.visible&&o.material&&!o.material.transparent&&o.material.colorWrite!==false)ms.push(o)});
scene.updateMatrixWorld(true);
const rc=new THREE.Raycaster();
for(const id of ids){
  const b=g.interior(id); if(!b)continue;
  const d=b.def,cx=b.x,cz=b.z,rot=b.rot||0,hw=d.w/2,hd=d.d/2;
  const gy=m.gfx.ground.hf.height(cx,cz);
  let miss=0,tot=0;const ex=[];
  for(let k=0;k<4;k++){
    const a=rot+k*Math.PI/2; // 방향
    const fx=Math.sin(a),fz=Math.cos(a), sx=Math.cos(a),sz=-Math.sin(a);
    const half=(k%2===0)?hd:hw, lat=(k%2===0)?hw:hd;
    for(let o=-lat+0.4;o<=lat-0.4;o+=0.5)for(let h=0.4;h<=d.floorH*2-0.3;h+=0.5){
      const R=half+6;
      const sxp=cx+fx*R+sx*o, szp=cz+fz*R+sz*o;
      const dir=new THREE.Vector3(-fx,0,-fz);
      rc.set(new THREE.Vector3(sxp,gy+h,szp),dir);rc.far=R+half+14;
      // 지붕 위를 지나치는 선은 제외: 높이가 집 안 가장 높은 곳 위면 건너뜀
      const hit=rc.intersectObjects(ms,false);
      tot++;
      // 건물 반대편 끝(거리 > R+half-1)까지 아무것도 안 맞으면 투과
      const first=hit.length?hit[0].distance:1e9;
      if(first>R+half+0.6){miss++;if(ex.length<4)ex.push([k,+o.toFixed(1),+h.toFixed(1)]);}
    }
  }
  // 위에서 아래로: 지붕 면적 안쪽(모서리 0.8 안)은 처마 높이 위에서 먼저 맞아야 한다(지붕에 구멍이 없다)
  for(let x=-hw+0.8;x<=hw-0.8;x+=0.6)for(let z=-hd+0.8;z<=hd-0.8;z+=0.6){
    const c=Math.cos(rot),sn=Math.sin(rot);const wx=cx+x*c+z*sn,wz=cz-x*sn+z*c;
    rc.set(new THREE.Vector3(wx,gy+d.floorH*2+12,wz),new THREE.Vector3(0,-1,0));rc.far=40;
    const hh=rc.intersectObjects(ms,false);tot++;
    if(!hh.length||hh[0].point.y<gy+d.floorH*2-0.5){miss++;if(ex.length<4)ex.push(['roof',+x.toFixed(1),+z.toFixed(1)]);}
  }
  out.push([id,d.w,d.d,tot,miss,ex]);
}
return out;}"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=ARGS)
        pg=await (await b.new_context(viewport={'width':900,'height':560})).new_page()
        await pg.add_init_script("localStorage.setItem('mist-isle:gfx','%s');"%tier)
        await pg.goto("http://127.0.0.1:8765/?seed=7&fresh&nowarm")
        await pg.wait_for_function("window.__mist && window.__mist.gfx && !document.getElementById('boot')", timeout=600000)
        await pg.wait_for_timeout(3000)
        r=await pg.evaluate(JS)
        bad=[x for x in r if x[4]>0]
        for x in r: print(x[0],'광선',x[3],'새어 나감',x[4],x[5])
        print('FAIL' if bad else 'OK 건물 벽·지붕 밖에서 안이 비치는 틈 0')
        await b.close()
        sys.exit(1 if bad else 0)
asyncio.run(main())
