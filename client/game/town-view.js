// 정착지 그리기: 작업대·집·등대·게시판·모닥불·난파선·부두·가로등, 숲머리(v0.4)의 천막·오두막·짓는 자리.
// 밤이 되면 창문과 불이 켜지고 등대 불빛이 돈다. 불·연기 자리는 fx에 넘긴다.
// 마을 사업이 끝나면(project.done) 짓는 자리를 걷고 작업대·건물을 세운다. 2단계 작업대엔 깃발을 단다.
// 모닥불·대장간·횃불 불빛은 점광원 두 개를 돌려 쓴다(가까운 곳에만 켠다. 광원 수가 늘면 모든 재질이 무거워진다).

import { REAL } from './gfx/real.js';
import * as THREE from 'three';
import { STATIONS, house, lighthouse, board, market, campfire, wreck, pier, lampPost, fence, bake, tent, cabin, site, pennant, torch,
  banner, palisade, crates, watchtower, shipBlack, chest, supply, papers, altar, pillar, arch, mural, rubble, brazier, towerOld, pump, heartCrystal, drillRig, waystone, stable } from './models/town.js';
import { makeMount } from './models/mounts.js';
import { homeKit, topOf } from './models/interior.js';
import { furnitureModel } from './models/furniture.js';
import { assignSlots, stationSlots } from '../../core/systems/interiors.js';

const BEAM_V = `
varying float vAlong;
varying float vEdge;
void main() {
  vAlong = -position.z / 70.0;
  vEdge = length(position.xy) / max(0.001, 5.0 * vAlong + 0.3);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const BEAM_F = `
uniform float uOpacity;
uniform vec3 uColor;
varying float vAlong;
varying float vEdge;
void main() {
  float a = pow(1.0 - clamp(vAlong, 0.0, 1.0), 1.6) * (1.0 - smoothstep(0.55, 1.0, vEdge));
  gl_FragColor = vec4(uColor * a * uOpacity, 1.0);
}`;

const NO_SHADOW = new Set(['glass', 'window', 'pane', 'vkVine']);

export function createTownView(scene, game, hf, { mats, terrain, region, me = null, camera = null }) {
  const fires = [];
  const smokes = [];
  const glows = [];
  const candles = []; // 촛불·벽난로 불길 자리(v3.91, gfx/flames.js)
  const hearths = [];
  const lights = [];
  const spots = []; // 불빛 자리(점광원 풀이 가까운 것부터 맡는다)
  let beam = null;
  // 점광원 수. 실사(PC)는 화로·횃불에 더해 가까운 촛불 몇 자루까지 둘레를 밝힌다(v3.92)
  const POOL = REAL ? 6 : 2;
  const pool = [];
  for (let i = 0; i < POOL; i++) {
    const pl = new THREE.PointLight(0xff9a48, 0, 14, 1.7);
    scene.add(pl);
    pool.push(pl);
  }

  function place(model, x, z, rot = 0, { dy = 0, tilt = null } = {}) {
    const y = hf.height(x, z) + dy;
    const geos = bake(model);
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.set(tilt ? tilt[0] : 0, rot, tilt ? tilt[1] : 0);
    for (const [mat, geo] of Object.entries(geos)) {
      const m = new THREE.Mesh(geo, mats[mat] || mats.painted);
      m.castShadow = !NO_SHADOW.has(mat);
      m.receiveShadow = true;
      group.add(m);
    }
    scene.add(group);
    group.updateMatrixWorld(true);
    const toWorld = (p) => p.clone().applyMatrix4(group.matrixWorld);
    const fx = model.fx;
    // 켜고 끌 수 있는 불(v0.5.1, 옛 화로): 불·불빛 자리를 무리에 달아 둔다
    group.userData.fires = [];
    group.userData.spots = [];
    for (const f of fx.fires) {
      // 실사에서는 바깥 불도 벽난로와 같은 불길로 그린다(v3.93). 멀리서도 보여야 하므로 far를 길게 잡는다
      const e = { p: toWorld(f.p), s: f.s, low: !!f.low, fine: !!f.fine || REAL, off: false };
      fires.push(e);
      group.userData.fires.push(e);
      if (REAL && !f.fine) hearths.push(Object.assign(e, { ry: rot, k: f.low ? 1.15 : 1.75, w: f.low ? 0.5 : 0.42, far: 75 }));
    }
    for (const s of fx.smokes) smokes.push(toWorld(s));
    for (const g of fx.glows) glows.push(toWorld(g));
    for (const l of fx.lights) {
      const p = toWorld(l.p);
      if (l.kind === 'lighthouse') {
        const pl = new THREE.PointLight(0xffd69a, 0, 50, 1.6);
        pl.position.copy(p);
        scene.add(pl);
        lights.push({ l: pl, max: 40 });
        const cone = new THREE.ConeGeometry(5, 70, 24, 1, true);
        cone.translate(0, -35, 0);
        cone.rotateX(-Math.PI / 2);
        beam = new THREE.Mesh(cone, new THREE.ShaderMaterial({
          vertexShader: BEAM_V, fragmentShader: BEAM_F, uniforms: { uOpacity: { value: 0 }, uColor: { value: new THREE.Color(1.0, 0.92, 0.7) } },
          transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
        }));
        beam.position.copy(p);
        scene.add(beam);
      } else {
        const sp = l.kind === 'crystal' ? { p, range: 15, max: 9, always: 0.35, color: 0x62c4ff, calm: true, off: false } : { p, range: l.kind === 'forge' ? 9 : l.kind === 'torch' ? 8 : 14, max: l.kind === 'forge' ? 6 : l.kind === 'torch' ? 4 : 10, always: l.kind === 'forge' ? 0.35 : 0.15, off: false };
        spots.push(sp);
        group.userData.spots.push(sp);
      }
    }
    return group;
  }

  function drop(group) {
    if (!group) return;
    scene.remove(group);
    group.traverse((o) => o.geometry?.dispose());
  }

  // 작업대·짓는 자리·깃발: 상태가 바뀌면 맞춰 다시 놓는다
  const placed = {};
  const sites = {};
  const flags = {};
  const key = (sid, type) => sid + ':' + type;
  function syncStations() {
    for (const s of Object.values(game.state.settlements)) {
      if (s.region !== region.id) continue; // 다른 섬 마을은 그리지 않는다(v0.6)
      const sdef = region.settlements.find((x) => x.id === s.id);
      for (const st of s.stations) {
        const k = key(s.id, st.type);
        if (!placed[k] && STATIONS[st.type]) {
          placed[k] = place(STATIONS[st.type](), st.x, st.z, st.rot);
          drop(sites[k]);
          delete sites[k];
        }
        const want = st.tier >= 2;
        if (want && !flags[k]) {
          const fx = Math.sin(st.rot || 0) * -1.4 + Math.cos(st.rot || 0) * 1.3;
          const fz = Math.cos(st.rot || 0) * -1.4 - Math.sin(st.rot || 0) * 1.3;
          flags[k] = place(pennant(st.tier), st.x + fx, st.z + fz, st.rot || 0);
        } else if (!want && flags[k]) {
          drop(flags[k]);
          delete flags[k];
        }
      }
      for (const st of sdef?.stations || []) {
        if (!st.build) continue;
        const k = key(s.id, st.type);
        if (placed[k] || sites[k]) continue;
        sites[k] = place(site(st.type.length * 13 + st.dx * 7, game.data.stations[st.type].r || 1), s.x + st.dx, s.z + st.dz, st.rot || 0);
      }
    }
  }
  syncStations();

  // 집·천막·오두막·게시판 같은 정적 건물: 사업으로 생긴 것은 끝난 뒤에 더한다
  const shown = new Set();
  let houseSeed = 1;
  function syncStatics() {
    for (const o of game.statics) {
      if (o.x < region.bounds[0] - 60 || o.x > region.bounds[2] + 60) continue; // 이 섬 것만
      if (o.plot) continue; // 집터는 syncHomes가 그린다(v0.8)
      const k = `${o.kind}@${o.x.toFixed(1)},${o.z.toFixed(1)}`;
      if (shown.has(k)) continue;
      shown.add(k);
      if (o.kind === 'house') place(house(houseSeed++ * 97), o.x, o.z, o.rot);
      else if (o.kind === 'lighthouse') place(lighthouse(), o.x, o.z, o.rot);
      else if (o.kind === 'board') place(board(), o.x, o.z, o.rot || 0.2);
      else if (o.kind === 'market') place(market(), o.x, o.z, o.rot || 0);
      else if (o.kind === 'campfire') place(campfire(), o.x, o.z, 0);
      else if (o.kind === 'tent') place(tent(houseSeed++ * 31), o.x, o.z, o.rot);
      else if (o.kind === 'cabin') place(cabin(houseSeed++ * 53), o.x, o.z, o.rot);
      else if (o.kind === 'wreck') place(wreck(), o.x, o.z, o.rot, { dy: -0.55, tilt: [0.05, 0.16] });
      // 검은 돛 약탈단 자리(v0.5)와 퀘스트 물체
      else if (o.kind === 'tent_black') place(tent(houseSeed++ * 31, 'sailBlack'), o.x, o.z, o.rot);
      else if (o.kind === 'tent_red') place(tent(77, 'clothRed'), o.x, o.z, o.rot);
      else if (o.kind === 'watchtower') place(watchtower(), o.x, o.z, o.rot);
      else if (o.kind === 'banner') place(banner(houseSeed++), o.x, o.z, o.rot);
      else if (o.kind === 'palisade') place(palisade(o.len || 8), o.x, o.z, o.rot);
      else if (o.kind === 'crates') place(crates(houseSeed++), o.x, o.z, o.rot);
      else if (o.kind === 'ship_black') place(shipBlack(), o.x, o.z, o.rot, { dy: -0.75, tilt: [0.03, 0.12] });
      else if (o.kind === 'tower_old') place(towerOld(), o.x, o.z, o.rot);
      else if (o.kind === 'pump') place(pump(), o.x, o.z, o.rot);
      else if (o.kind === 'heart_crystal') place(heartCrystal(), o.x, o.z, o.rot);
      else if (o.kind === 'drill_rig') place(drillRig(), o.x, o.z, o.rot);
      else if (o.kind === 'ship_white') place(shipBlack('cloth'), o.x, o.z, o.rot, { dy: -0.75, tilt: [0.02, 0.06] });
      else if (o.kind === 'chest') place(chest(houseSeed++), o.x, o.z, o.rot);
      else if (o.kind === 'supply') place(supply(), o.x, o.z, o.rot);
      else if (o.kind === 'papers') place(papers(), o.x, o.z, o.rot);
      // 2장(v0.5.1): 본토 배 난파 자리와 옛 등불터
      else if (o.kind === 'banner_blue') place(banner(houseSeed++, 'clothBlue', 'cloth'), o.x, o.z, o.rot);
      else if (o.kind === 'tent_white') place(tent(houseSeed++ * 31, 'cloth'), o.x, o.z, o.rot);
      else if (o.kind === 'altar') place(altar(), o.x, o.z, o.rot);
      else if (o.kind === 'pillar' || o.kind === 'pillar_broken' || o.kind === 'pillar_fallen') place(pillar(o.kind, houseSeed++), o.x, o.z, o.rot, { dy: -0.06 });
      else if (o.kind === 'arch') place(arch(), o.x, o.z, o.rot, { dy: -0.06 });
      else if (o.kind === 'mural') place(mural(), o.x, o.z, o.rot, { dy: -0.06 });
      else if (o.kind === 'rubble') place(rubble(houseSeed++), o.x, o.z, o.rot);
      else if (o.kind === 'waystone') {
        // 길잡이 돌(v3.2): 마을 쪽을 보게. 익힌 돌과 아닌 돌을 둘 다 놓고 하나만 보인다
        const w = game.data.waystones?.[o.way];
        const c = w?.at ? game.data.settlements[w.at] : null;
        const rot = c ? Math.atan2(c.x - o.x, c.z - o.z) : o.rot || 0;
        const on = place(waystone(true), o.x, o.z, rot, { dy: -0.04 });
        const off = place(waystone(false), o.x, o.z, rot, { dy: -0.04 });
        ways.push({ way: o.way, on, off, lit: null });
      } else if (o.kind === 'stable') {
        place(stable(houseSeed++), o.x, o.z, o.rot);
        // 마구간 안에 매어 둔 조랑말 한 마리
        const q = makeMount('pony', houseSeed * 11);
        const r = o.rot || 0;
        const lx = -1.2;
        const lz = 0.1;
        const px = o.x + lx * Math.cos(r) + lz * Math.sin(r);
        const pz = o.z - lx * Math.sin(r) + lz * Math.cos(r);
        q.root.position.set(px, hf.height(px, pz), pz);
        q.root.rotation.y = r + Math.PI; // 여물통(뒷벽) 쪽을 본다
        q.neck.rotation.x += 0.5; // 고개를 숙여 여물을 먹는다
        scene.add(q.root);
      } else if (o.kind === 'brazier') {
        // 켠 것과 꺼진 것을 둘 다 놓고, 내 퀘스트 진행에 맞춰 하나만 보인다
        const on = place(brazier(true), o.x, o.z, o.rot);
        const off = place(brazier(false), o.x, o.z, o.rot);
        braziers.push({ obj: o.obj, on, off, lit: null });
      }
    }
  }
  const braziers = [];
  const ways = [];
  syncStatics();
  function syncWays() {
    const W = me?.()?.ways || {};
    for (const w of ways) {
      const lit = W[w.way] != null;
      if (lit === w.lit) continue;
      w.lit = lit;
      w.on.visible = lit;
      w.off.visible = !lit;
    }
  }
  // 내 집(v0.8): 집터마다 팻말 → 오두막 → 집 → 큰 집. 바뀌면 그 자리만 다시 놓는다
  const homes = {};
  const GHOST = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); // 안 보이되 그림자는 드리우는 지붕·2층
  // 내부가 있는 집(v3.23): 조각(벽·지붕·마루·계단·가구)을 묶음으로 만들어 두고 매 프레임 가리고 보인다
  function placeInterior(b) {
    const kitSet = homeKit(b.tier, b.def);
    const root = new THREE.Group();
    root.position.set(b.x, b.base, b.z);
    root.rotation.y = b.rot;
    scene.add(root);
    const small = [];
    const grp = (model) => {
      const g = new THREE.Group();
      for (const [mat, geo] of Object.entries(bake(model))) {
        const m = new THREE.Mesh(geo, mats[mat] || mats.painted);
        m.castShadow = !NO_SHADOW.has(mat);
        m.receiveShadow = true;
        m.userData.mat = m.material;
        if (mat === 'rp_nvprops') small.push(m); // 음식·그릇(v3.90): 멀면 그리지 않는다
        g.add(m);
      }
      root.add(g);
      return g;
    };
    const H = { b, small, root, base: grp(kitSet.base), roof: grp(kitSet.roof), slab: grp(kitSet.slab), stairs: grp(kitSet.stairs), decor0: grp(kitSet.decor0), decor1: grp(kitSet.decor1), walls: {}, fires: [], spots: [], candles: [], hearths: [] };
    for (const [side, w] of Object.entries(kitSet.walls)) H.walls[side] = { w0: grp(w.w0), w0low: grp(w.w0low), w1: grp(w.w1), w1low: grp(w.w1low) };
    root.updateMatrixWorld(true);
    // 다락의 초(v3.92): 다락을 감춘 동안에는 불꽃도 끈다
    for (const p of kitSet.decor1.fx?.candles || []) H.candles.push({ p: p.clone().applyMatrix4(root.matrixWorld), show: () => H.decor1.visible });
    for (const model of [kitSet.base, kitSet.decor0]) {
      for (const f of model.fx.fires) {
        const e = { p: f.p.clone().applyMatrix4(root.matrixWorld), s: f.s, low: !!f.low, fine: !!f.fine, off: false };
        fires.push(e);
        H.fires.push(e);
      }
      for (const s of model.fx.smokes) smokes.push(s.clone().applyMatrix4(root.matrixWorld));
      for (const p of model.fx.candles || []) H.candles.push({ p: p.clone().applyMatrix4(root.matrixWorld) });
      for (const h of model.fx.hearths || []) H.hearths.push({ p: h.p.clone().applyMatrix4(root.matrixWorld), s: h.s, ry: b.rot });
      for (const l of model.fx.lights) {
        const sp = { p: l.p.clone().applyMatrix4(root.matrixWorld), range: 10, max: 6, always: 0.65, pri: l.pri ? 1 : 0, off: false };
        spots.push(sp);
        H.spots.push(sp);
      }
    }
    candles.push(...H.candles);
    hearths.push(...H.hearths);
    root.userData.fires = H.fires;
    root.userData.spots = H.spots;
    H.furn = [new THREE.Group(), new THREE.Group()]; // 층별: 놓은 가구·설치한 작업대(v3.24)
    for (const g of H.furn) root.add(g);
    H.furn[1].position.y = b.def.floorH;
    H.dyn = { fires: [], spots: [], candles: [], hearths: [] };
    return H;
  }
  // 촛불·불길 자리를 목록에서 거둔다
  function dropFlames(o) {
    for (const c of o.candles) candles.splice(candles.indexOf(c), 1);
    for (const c of o.hearths) hearths.splice(hearths.indexOf(c), 1);
  }
  // 놓은 가구와 작업대를 자리에 다시 세운다(바뀔 때만). 불빛·불은 따로 거두고 다시 단다
  function syncFurniture() {
    for (const h of Object.values(homes)) {
      const H = h.H;
      if (!H) continue;
      if (H.b.kind !== 'home') continue;
      const plot = H.b.plot;
      const house = game.state.houses?.[plot];
      if (!house) continue;
      const sig = JSON.stringify([house.tier, (house.furniture || []).map((e) => e.item), house.stations || []]);
      if (H.sig === sig) continue;
      H.sig = sig;
      for (const f of H.dyn.fires) fires.splice(fires.indexOf(f), 1);
      for (const s of H.dyn.spots) spots.splice(spots.indexOf(s), 1);
      dropFlames(H.dyn);
      H.dyn = { fires: [], spots: [], candles: [], hearths: [] };
      for (const g of H.furn) {
        for (const c of [...g.children]) {
          g.remove(c);
          c.traverse((o) => o.geometry?.dispose());
        }
      }
      const mount = (model, slot) => {
        const parent = H.furn[slot.floor ? 1 : 0];
        const g = new THREE.Group();
        for (const [mat, geo] of Object.entries(bake(model))) {
          const m = new THREE.Mesh(geo, mats[mat] || mats.painted);
          m.castShadow = !NO_SHADOW.has(mat);
          m.receiveShadow = true;
          g.add(m);
        }
        g.position.set(slot.x, 0, slot.z);
        g.rotation.y = slot.ry || 0;
        parent.add(g);
        H.root.updateMatrixWorld(true);
        const wm = g.matrixWorld;
        for (const f of model.fx.fires) {
          const e = { p: f.p.clone().applyMatrix4(wm), s: f.s, low: !!f.low, fine: !!f.fine, off: false };
          fires.push(e);
          H.dyn.fires.push(e);
        }
        for (const p of model.fx.candles || []) {
          const e = { p: p.clone().applyMatrix4(wm) };
          candles.push(e);
          H.dyn.candles.push(e);
        }
        for (const q of model.fx.hearths || []) {
          const e = { p: q.p.clone().applyMatrix4(wm), s: q.s, ry: H.b.rot + (slot.ry || 0) };
          hearths.push(e);
          H.dyn.hearths.push(e);
        }
        for (const l of model.fx.lights) {
          const sp = { p: l.p.clone().applyMatrix4(wm), range: 9, max: 3.5, always: 0.6, off: false };
          spots.push(sp);
          H.dyn.spots.push(sp);
        }
      };
      for (const { entry, slot } of assignSlots(H.b.def, house.furniture, game.data.items)) {
        mount(furnitureModel(game.data.items[entry.item]?.furnish?.model), slot);
      }
      const tier = game.data.housing.tiers.find((t) => t.id === house.tier);
      for (const { type, slot } of stationSlots(H.b.def, tier, house)) {
        if (STATIONS[type]) mount(STATIONS[type](), slot);
      }
    }
  }
  const setGhost = (grp, on) => grp.traverse((o) => {
    if (o.isMesh) o.material = on ? GHOST : o.userData.mat;
  });
  function dropHome(h) {
    if (!h) return;
    if (h.H) {
      for (const f of h.H.fires) fires.splice(fires.indexOf(f), 1);
      for (const s of h.H.spots) spots.splice(spots.indexOf(s), 1);
      dropFlames(h.H);
      dropFlames(h.H.dyn);
      for (const f of h.H.dyn?.fires || []) fires.splice(fires.indexOf(f), 1);
      for (const s of h.H.dyn?.spots || []) spots.splice(spots.indexOf(s), 1);
      drop(h.H.root);
      return;
    }
    drop(h.g);
  }
  function syncHomes() {
    for (const o of game.statics) {
      const key = o.plot || o.bld;
      if (!key || o.x < region.bounds[0] - 60 || o.x > region.bounds[2] + 60) continue;
      const want = o.kind;
      if (homes[key]?.kind === want) continue;
      dropHome(homes[key]);
      const b = want === 'plot_sign' ? null : game.interior(key);
      if (b) homes[key] = { kind: want, H: placeInterior(b) };
      else {
        let g;
        if (want === 'plot_sign') g = place(pennant(o.plot.length), o.x, o.z, o.rot);
        else if (want === 'home_hut') g = place(cabin(houseSeed++ * 17), o.x, o.z, o.rot);
        else {
          g = place(house(houseSeed++ * 13), o.x, o.z, o.rot);
          if (want === 'home_manor') g.scale.setScalar(1.3);
        }
        homes[key] = { kind: want, g };
      }
    }
  }
  // 안에 들어가면 지붕·위층을 감추고, 카메라 쪽 벽은 낮춘다(밖에서는 통째로 보인다)
  const _cp = new THREE.Vector3();
  let indoorK = 0;
  const SMALL_FAR = 24; // m. 창·문 너머로 접시가 보이는 한계쯤
  function updateHomes() {
    const a = me?.();
    const inside = a ? game.interiorAt(a.x, a.z) : null;
    indoorK = inside ? 1 : 0;
    for (const h of Object.values(homes)) {
      const H = h.H;
      if (!H) continue;
      const mine = inside && inside === game.interior(H.b.plot);
      const near = !!mine || (!!a && Math.hypot(a.x - H.b.x, a.z - H.b.z) < SMALL_FAR);
      if (H.near !== near) {
        H.near = near;
        for (const m of H.small) m.visible = near;
      }
      const fl = mine ? a.floor || 0 : -1;
      let lo = { front: 0, back: 0, left: 0, right: 0 };
      if (mine && camera) {
        H.root.worldToLocal(_cp.copy(camera.position));
        const hw = H.b.def.w / 2;
        const hd = H.b.def.d / 2;
        lo = { front: _cp.z > hd ? 1 : 0, back: _cp.z < -hd ? 1 : 0, left: _cp.x < -hw ? 1 : 0, right: _cp.x > hw ? 1 : 0 };
      }
      const ghostUp = mine && fl === 0;
      const hideRoof = !!mine;
      if (H.last !== `${fl}${lo.front}${lo.back}${lo.left}${lo.right}`) {
        H.last = `${fl}${lo.front}${lo.back}${lo.left}${lo.right}`;
        setGhost(H.roof, hideRoof);
        setGhost(H.slab, ghostUp);
        H.decor1.visible = !ghostUp;
        H.furn[1].visible = !ghostUp;
        for (const [side, w] of Object.entries(H.walls)) {
          const low = !!lo[side];
          w.w0.visible = !low;
          w.w0low.visible = low;
          setGhost(w.w1, ghostUp);
          w.w1.visible = !low || ghostUp;
          w.w1low.visible = low && !ghostUp;
        }
      }
    }
  }
  // 눈·꽃잎이 들어오면 안 되는 지붕 자리: 가까운 순(particles.js)
  function roomsNear(x, z) {
    return Object.values(homes).filter((h) => h.H).map(({ H }) => ({ x: H.b.x, z: H.b.z, rot: H.b.rot, hw: H.b.def.w / 2, hd: H.b.def.d / 2, top: H.root.position.y + topOf(H.b.def, H.b.tier) + 1.2, d: (H.b.x - x) ** 2 + (H.b.z - z) ** 2 }))
      .sort((a, b) => a.d - b.d);
  }
  syncHomes();
  syncFurniture();
  for (const t of ['house.buy', 'house.upgrade']) game.on(t, () => {
    syncHomes();
    syncFurniture();
  });
  for (const t of ['house.place', 'house.take', 'house.station']) game.on(t, syncFurniture);
  game.on('project.done', () => {
    syncStations();
    syncStatics();
  });
  game.on('station.down', syncStations);
  game.on('station.up', syncStations);

  // 마을 앞 바닷가 부두와 길가 가로등·울타리(충돌 없는 장식)
  const t = region.settlements[0];
  const px = t.x + 16;
  const pz = terrain.shoreZ(px) + 5;
  const pm = pier(hf, px, pz, 18);
  {
    const g = place(pm, px, pz, 0);
    g.position.y = 0;
  }
  const [sx, sz] = terrain.beachPoint(region.spawn[0], region.spawn[1]);
  for (const k of [0.32, 0.62]) {
    const lx = t.x + (sx - t.x) * k + 2.4;
    const lz = t.z + (sz - t.z) * k + 1.5;
    place(lampPost(), lx, lz, Math.atan2(sx - t.x, sz - t.z));
  }
  place(fence(8), t.x + 14, t.z + 20, -0.5);
  place(fence(6.4), t.x - 28.6, t.z + 3, 1.4); // 여관 뒤뜰(v3.90 전에는 여관 안을 가로질렀다)

  // 마을마다 가로등 고리(v3.5): 반지름의 0.62쯤에 건물·작업대를 피해 둥글게 세운다. 밤에 불이 켜진다
  for (const s of region.settlements) {
    const n = Math.max(3, Math.round(s.radius / 5));
    const free = (x, z) => hf.height(x, z) > 0.5 && !game.statics.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r || 0.6) + 2.2)
      && !(s.stations || []).some((st) => Math.hypot(s.x + st.dx - x, s.z + st.dz - z) < 3.6);
    for (let i = 0; i < n; i++) {
      for (let tr = 0; tr < 5; tr++) {
        const a = (i / n) * Math.PI * 2 + s.x * 0.013 + tr * 0.11;
        const d = s.radius * (0.62 + (tr % 2) * 0.08);
        const lx = s.x + Math.cos(a) * d;
        const lz = s.z + Math.sin(a) * d;
        if (!free(lx, lz)) continue;
        place(lampPost(), lx, lz, Math.atan2(s.x - lx, s.z - lz));
        break;
      }
    }
  }

  // 숲머리: 길목 횃불 두 개와 숲 쪽 울타리
  const f = region.settlements[1];
  if (f) {
    const road = Math.atan2(t.x - f.x, t.z - f.z);
    for (const side of [-1, 1]) {
      const a = road + side * 0.32;
      place(torch(), f.x + Math.sin(a) * (f.radius - 2), f.z + Math.cos(a) * (f.radius - 2), 0);
    }
    place(fence(9.6), f.x - 15, f.z + 16, 0.15);
    place(fence(8), f.x + 8, f.z + 17.5, -0.2);
    place(fence(6.4), f.x + 17, f.z + 6, -1.35);
  }

  // 옛 화로: 내가 불을 넣었거나(쓴 물체) 그 퀘스트를 끝냈으면 켠다
  function litFor(a, obj) {
    const Q = a?.quests;
    if (!Q) return false;
    for (const q of game.data.lists.quests) {
      const i = q.steps.findIndex((st) => st.type === 'use' && st.objs.includes(obj));
      if (i < 0) continue;
      if (Q.done[q.id] != null) return true;
      const p = Q.active[q.id];
      if (p && (p.step > i || (p.step === i && p.used.includes(obj)))) return true;
    }
    return false;
  }
  function syncBraziers() {
    const a = me?.();
    for (const b of braziers) {
      const lit = litFor(a, b.obj);
      if (lit === b.lit) continue;
      b.lit = lit;
      b.on.visible = lit;
      b.off.visible = !lit;
      for (const f of b.on.userData.fires) f.off = !lit;
      for (const sp of b.on.userData.spots) sp.off = !lit;
    }
  }
  // 등대 불(v0.5.1): 1장 끝 ~ 2장 「다시 켜는 등불」 전에는 흐리고 깜빡인다. 새 등심을 끼우면 푸른 기가 도는 흰빛
  function beaconState(a) {
    const Q = a?.quests;
    if (!Q) return 'warm';
    if (Q.done.c2_rekindle != null) return 'blue';
    if (Q.done.q8_captain != null) return 'dim';
    return 'warm';
  }
  const BEAM_WARM = new THREE.Color(1.0, 0.92, 0.7);
  const BEAM_BLUE = new THREE.Color(0.78, 0.93, 1.0);
  const LENS_WARM = new THREE.Color(0xffc56a);
  const LENS_BLUE = new THREE.Color(0x8fdcff);
  let beacon = null;
  let syncT = 0;

  const windowMat = mats.window;
  const near = [];
  const want = [];
  const moving = []; // 움직이는 불빛(불 파수꾼). mobs-view가 채운다
  let pickT = 0;
  function update(time, night, dt, focus = null) {
    updateHomes();
    syncT -= dt;
    if (syncT <= 0) {
      syncT = 0.5;
      syncBraziers();
      syncWays();
      const b = beaconState(me?.());
      if (b !== beacon) {
        beacon = b;
        mats.lens.emissive.copy(b === 'blue' ? LENS_BLUE : LENS_WARM);
        if (beam) beam.material.uniforms.uColor.value.copy(b === 'blue' ? BEAM_BLUE : BEAM_WARM);
      }
    }
    // 흐린 등불: 불빛이 숨을 죽였다 살아났다 한다
    const dimK = beacon === 'dim' ? 0.35 + 0.25 * Math.max(0, Math.sin(time * 0.9) * Math.sin(time * 2.3 + 1)) + (Math.sin(time * 17) > 0.93 ? -0.2 : 0) : 1;
    windowMat.emissiveIntensity = 2.2 * night;
    mats.pane.emissiveIntensity = 2.2 * night;
    mats.glass.emissiveIntensity = 0.05 + 3.5 * night;
    if (mats.moonPetal) mats.moonPetal.emissiveIntensity = 0.12 + 1.1 * night; // 달맞이풀(v2.4)은 밤에 빛난다
    mats.lens.emissiveIntensity = (0.05 + 3.5 * night) * dimK;
    mats.coal.emissiveIntensity = 1.4 + 0.6 * Math.sin(time * 3.1) * Math.sin(time * 1.7);
    for (const { l, max, flicker, always = 0 } of lights) {
      const k = Math.max(always, night);
      l.intensity = max * k * dimK * (flicker ? 0.82 + 0.18 * Math.sin(time * 13 + l.position.x) * Math.sin(time * 7.7) : 1);
    }
    // 불빛 풀: 0.3초마다 가장 가까운 불 자리를 고른다. 맡은 불은 그대로 두고, 밀려난 불은 서서히 꺼진 뒤 자리를 내준다(v3.92)
    pickT -= dt;
    if (focus && pickT <= 0) {
      pickT = 0.3;
      near.length = 0;
      for (const list of [spots, moving]) for (const sp of list) {
        if (sp.off) continue;
        const d = (sp.p.x - focus.x) ** 2 + (sp.p.z - focus.z) ** 2;
        if (d < 60 * 60) near.push({ sp, d: sp.pri ? Math.max(0, d - 100) : d }); // 벽난로는 10m 앞선 것으로 친다
      }
      near.sort((x, y) => x.d - y.d);
      want.length = 0;
      for (const e of near.slice(0, REAL ? 3 : POOL)) want.push(e.sp);
      if (REAL) {
        // 남는 자리는 촛불에. 다른 층의 초는 바닥에 가려 있으니 뺀다
        near.length = 0;
        for (const c of candles) {
          if (c.show && !c.show()) continue;
          const d = (c.p.x - focus.x) ** 2 + (c.p.z - focus.z) ** 2;
          const dy = c.p.y - focus.y;
          if (d < 9 * 9 && dy > -0.6 && dy < 2.4) near.push({ sp: (c.sp ||= { p: c.p.clone().setY(c.p.y + 0.1), range: 4, max: 1.1, always: 0.6, color: 0xffa25a, candle: true }), d });
        }
        near.sort((x, y) => x.d - y.d);
        for (const e of near) {
          if (want.length >= POOL) break;
          // 한 식탁의 초 둘은 하나로 친다
          if (!want.some((o) => o.candle && o.p.distanceToSquared(e.sp.p) < 1)) want.push(e.sp);
        }
      }
    }
    for (const pl of pool) if (pl.userData.sp && !want.includes(pl.userData.sp)) pl.userData.out = true;
      else pl.userData.out = false;
    for (const sp of want) {
      if (pool.some((pl) => pl.userData.sp === sp)) continue;
      const pl = pool.find((o) => !o.userData.sp);
      if (!pl) continue;
      Object.assign(pl.userData, { sp, k: 0, out: false });
      pl.distance = sp.range;
      pl.color.setHex(sp.color || 0xff9a48);
    }
    for (const pl of pool) {
      const u = pl.userData;
      const sp = u.sp;
      if (!sp || sp.off) {
        pl.intensity = 0;
        u.sp = null;
        continue;
      }
      u.k = Math.min(1, Math.max(0, u.k + (u.out ? -dt : dt) * 5));
      if (u.out && u.k === 0) {
        pl.intensity = 0;
        u.sp = null;
        continue;
      }
      pl.position.copy(sp.p);
      const k = Math.max(sp.always, night) * (sp.k ?? 1) * u.k;
      const flick = sp.calm ? 0.9 + 0.1 * Math.sin(time * 0.9) : sp.candle ? 0.93 + 0.07 * Math.sin(time * 9.1 + sp.p.x * 5) * Math.sin(time * 5.3 + sp.p.z * 3) : 0.82 + 0.18 * Math.sin(time * 13 + sp.p.x) * Math.sin(time * 7.7);
      pl.intensity = sp.max * k * flick;
    }
    if (beam) {
      beam.rotation.y = time * 0.5;
      beam.material.uniforms.uOpacity.value = 0.16 * night * dimK;
      beam.visible = night > 0.02;
    }
  }

  return { update, fires, smokes, glows, candles, hearths, moving, roomsNear, get indoor() { return indoorK; } };
}
