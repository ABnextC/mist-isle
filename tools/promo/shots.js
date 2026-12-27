// 홍보 영상 장면. film.py가 페이지에 넣어 쓴다. 장면 하나 = { at: [x, z], sec, hud, begin(M), cam(u, s, M) → { p, l, f } }
// u는 0~1, s는 초. cam이 없으면 게임 카메라를 그대로 쓴다. h(x, z)는 땅 높이.
const M = {};
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => k * k * (3 - 2 * k);
const h = (x, z) => Math.max(0, M.m.gfx.ground.hf.height(x, z));
// 한 점 둘레를 도는 카메라: 각도 a(라디안, 0이면 북쪽에서 본다), 거리 r, 높이 y
const orbit = (c, a, r, y, f = 40, ly = 1.2) => ({ p: [c.x + Math.sin(a) * r, h(c.x, c.z) + y, c.z + Math.cos(a) * r], l: [c.x, h(c.x, c.z) + ly, c.z], f });
// 두 자리 사이를 미끄러지는 카메라. 높이는 땅에서 잰다
const dolly = (a, b, la, lb, f = 40) => (u) => {
  const k = ease(u), x = lerp(a[0], b[0], k), z = lerp(a[2], b[2], k), lx = lerp(la[0], lb[0], k), lz = lerp(la[2], lb[2], k);
  return { p: [x, h(x, z) + lerp(a[1], b[1], k), z], l: [lx, h(lx, lz) + lerp(la[1], lb[1], k), lz], f };
};
const me = () => M.m.game.state.actors.p1;
const time = (at) => { const t = at + (M.shift || 0); const g = M.m.game; g.state.tick = Math.round(t * g.data.config.time.hz); g.state.t = t; };
const put = (x, z, yaw = 0) => Object.assign(me(), { x, z, yaw, path: null, dest: null, move: null, action: null });
const npc = (id) => M.m.game.statics.find((o) => o.npc === id);
const hide = (on) => { const v = M.m.actorsView.views.get('p1'); if (v) v.m.root.visible = !on; };
const look = (yaw, pitch = 0.2, dist = 7) => Object.assign(M.m.cam.st, { yaw, pitch, dist });
const nodes = (skill) => Object.values(M.m.game.state.nodes).filter((n) => n.charges > 0 && M.m.game.data.nodes[n.type].skill === skill);
const nearest = (list, x, z) => list.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
const mob = (type) => Object.values(M.m.game.state.mobs).filter((o) => o.type === type && o.mode !== 'dead');
const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code.replace('Key', '').toLowerCase(), bubbles: true }));
function wear(ids) {
  const a = me(), d = M.m.game.data;
  for (const id of ids) {
    const it = d.items[id], uid = `promo_${id}`;
    const stats = Object.fromEntries(Object.keys(it.statConvert || {}).map((k) => [k, 60]));
    if (!a.bag.some((e) => e.uid === uid)) a.bag.push({ uid, item: id, stats, star: 4, dur: 500, maxDur: 500, broken: false });
    if (!Object.values(a.equip).includes(uid)) M.m.game.dispatch({ type: 'EQUIP', actor: 'p1', uid }); // 다시 부르면 벗겨지므로 한 번만
  }
}
const LIGHT = ['arm_leather_vest', 'arm_leather_pants'];
const HEAVY = ['arm_iron_cuirass', 'arm_iron_greaves', 'arm_iron_helm'];
const DAWN = 3105, MORNING = 200, NOON = 700, DUSK = 1960, NIGHT = 2500;
let foe = null, fight = null;
// solo면 상대 하나만 남긴다. 상대 체력을 늘려 장면이 끝나기 전에 쓰러지지 않게 한다
function battle(type, x, z, solo = false) {
  M.duel = null;
  const a = me();
  const list = mob(type);
  foe = nearest(list, x, z);
  if (!foe) return;
  for (const o of Object.values(M.m.game.state.mobs)) { if (o === foe || Math.hypot(o.x - foe.x, o.z - foe.z) > 60) continue; if (solo || Math.hypot(o.x - foe.x, o.z - foe.z) > 9) delete M.m.game.state.mobs[o.id]; else o.hp *= 2; }
  foe.hp *= 5;
  a.hp = 99999; a.maxHp = 99999; a.stamina = 999;
  put(foe.x + 2.6, foe.z - 1.6, -1);
  fight.startFight(a, foe.id, { read: 0.9, block: 0.25, heal: 0 });
  for (let i = 0; i < 30; i++) M.m.game.advance(1 / 15);
}
// 싸우는 둘을 옆에서: 둘을 잇는 선에 직각으로 서서 천천히 돈다. 둘이 움직이면 부드럽게 따라간다
function duel(u, r, y, f, side = 1, ly = 1.1, turn = 0.5, back = 0) {
  const a = M.m.actorsView.positionOf('p1'), c = { x: (a.x + foe.x) / 2, z: (a.z + foe.z) / 2 };
  if (u === 0 || !M.duel) M.duel = { ...c, a: Math.atan2(foe.x - a.x, foe.z - a.z) };
  const d = M.duel;
  d.x += (c.x - d.x) * 0.08; d.z += (c.z - d.z) * 0.08;
  return orbit(d, d.a + side * (Math.PI / 2 + back) + (u - 0.5) * turn, r, y, f, ly);
}
const SHOTS = {
  // ── 등대섬(튜토리얼) ──
  dawn: { at: [179, 47], warm: 170, sec: 3.4, begin() { time(DAWN); put(185, 60); hide(true); }, cam: dolly([140, 6, 2], [150, 9, 8], [179, 7, 47], [179, 8, 47], 38) },
  beach: { at: [185, 30], sec: 3.3, hud: true, begin() { time(MORNING); put(194, 27, -1.5); look(-1.45, 0.14, 5.5); key('KeyW', true); } },
  pick: { at: [165, 27], sec: 1.8, begin() { time(MORNING + 40); const n = nearest(nodes('logging'), 165, 25); foe = n; put(n.x + 0.9, n.z + 0.4, -1.9); M.m.ui.gather = n.id; }, cam: (u) => orbit(foe, 0.75 - u * 0.5, 3.2, 1.3, 38, 0.6) },
  talk: { at: [185, 55], sec: 3.3, begin() {
    time(NOON + 500); const n = npc('haerim'), r = n.rot || 0;
    put(n.x + Math.sin(r) * 2, n.z + Math.cos(r) * 2, r + Math.PI);
    M.m.actorsView.speak('haerim', 6, 0.5); foe = { x: n.x, z: n.z, r };
  }, cam: (u) => orbit(foe, foe.r + 0.75 - u * 0.25, 1.5, 1.62, 30, 1.52) },
  craft: { at: [205, 55], sec: 1.8, hud: true, begin() {
    time(MORNING + 120); put(206, 56, 0.6); look(0.6, 0.25, 8); const a = me(), g = M.m.game;
    for (const id of ['stone', 'log_drift']) { const lot = Object.values(g.state.lots).find((l) => l.item === id); if (lot && !a.bag.some((e) => e.item === id)) a.bag.push({ item: id, lot: lot.id, bonus: null, qty: 12 }); }
    M.m.hud.open('craft', { station: 'hand' });
  }, end() { M.m.hud.close(); } },
  leaf: { at: [190, 262], sec: 3.3, begin() { time(MORNING + 300); foe = nearest(nodes('logging').filter((q) => /oak/.test(q.type)), 190, 270); put(foe.x + 4, foe.z); hide(true); }, cam: (u) => orbit(foe, Math.PI + 0.5 - u * 0.4, 5.6 - u * 1.8, 2 + u * 1.4, 36, 3.8) },
  town: { at: [206, 54], sec: 3.3, begin() { time(NOON + 200); put(206, 54); hide(true); }, cam: dolly([216, 6.5, 44], [209, 3.6, 49], [203, 1.5, 62], [200, 1.4, 64], 44) },
  camp: { at: [295, 160], sec: 4.4, begin() { time(NOON + 400); wear([...LIGHT, 'wpn_sword_iron']); battle('raider', 295, 160); }, cam: (u) => duel(u, 4.4, 1.5, 42, 1, 1.1, 0.5, 0.45) },
  ride: { at: [205, 120], sec: 2.3, begin() { time(DUSK - 260); put(205, 110, 0.1); me().mounts = { own: ['horse'], pick: 'horse', gear: { saddle: null, shoes: null } }; me().riding = 'horse'; look(0.1, 0.2, 7); key('KeyW', true); }, end() { me().riding = null; }, cam: () => { const a = M.m.actorsView.positionOf('p1'); return { p: [a.x + 5.2, a.y + 1.5, a.z + 2.6], l: [a.x, a.y + 1.5, a.z + 0.7], f: 40 }; } },
  night: { at: [179, 47], warm: 170, sec: 6.8, begin() { time(2260); put(185, 60); hide(true); }, cam: dolly([228, 5, 4], [218, 7, 6], [179, 9, 47], [179, 9, 47], 40) },
  // 포스터용 한 장: 해 질 녘 말을 타고 등대를 바라본다(가로·세로)
  key: { at: [160, 30], own: true, sec: 0.1, warm: 60, begin() { time(DUSK + 60); wear([...LIGHT, 'wpn_sword_iron']); me().mounts = { own: ['horse'], pick: 'horse', gear: { saddle: null, shoes: null } }; me().riding = 'horse'; put(157.6, 25.4, 0.8); look(0.75, 0.2, 7); }, end() { me().riding = null; }, cam: () => { const w = innerWidth > innerHeight; return { p: [150.5, h(151, 21) + 1.5, 20.5], l: [170, h(170, 38) + (w ? 5 : 7), 36], f: w ? 38 : 54 }; } },
  // ── 본섬 ──
  map: { at: [1196, 68], sec: 6.5, hud: true, clean: true, begin() { time(NOON); put(1186, 70); M.m.worldmap.open(); Object.assign(M.m.worldmap.state, { dist: 520, toDist: 520, x: 1230, z: 190, toX: 1230, toZ: 190 }); }, tick(s, u) { const S = M.m.worldmap.state, k = ease(Math.min(1, u * 1.08)); S.toDist = S.dist = 520 * (13 / 520) ** k; const q = 1 - (1 - k) ** 2; S.toX = S.x = lerp(1230, 1187, q); S.toZ = S.z = lerp(190, 68, q); }, end() { M.m.worldmap.close(); } },
  ship: { at: [1236, 20], sec: 2.3, begin() { time(DUSK); put(1240, 40); hide(true); }, cam: dolly([1258, 3, 6], [1252, 4, 10], [1236, 3, 8], [1234, 4, 10], 44) },
  imugi: { at: [1330, 392], sec: 4.4, begin() { time(NOON + 300); wear([...HEAVY, 'wpn_spear_iron']); battle('imugi', 1330, 392, true); }, cam: (u) => duel(u, 6, 1.7, 44, 1, 1.2, 0.5, 0.75) },
  ember: { at: [2300, 190], sec: 2.3, begin() { time(DUSK); wear([...HEAVY, 'wpn_battleaxe_iron']); battle('fire_guardian', 2300, 190, true); }, cam: (u) => duel(u, 6, 1.7, 44, 1, 1.4, 0.5, 0.75) },
  snow: { at: [2230, 400], sec: 2.3, begin() { time(NOON); put(2230, 395); hide(true); }, cam: dolly([2175, 6, 372], [2168, 8, 378], [2140, 7, 402], [2140, 8, 402], 42) },
  heart: { at: [3220, 400], warm: 170, sec: 3.4, begin() { time(NIGHT); put(3220, 400, 0); look(0, 0.2, 9); wear(LIGHT); }, cam: dolly([3224, 2.2, 388], [3222, 2.6, 394], [3220, 4, 420], [3220, 5, 420], 46) },
};
async function filmSetup() {
  M.m = window.__mist;
  M.G = (await import(new URL('client/game/gfx/materials.js', document.baseURI).href)).G;
  fight = await import(new URL('core/ai/fighter.js', document.baseURI).href);
  const m = M.m, F = window.__film, orig = m.cam.update;
  m.cam.update = (...x) => {
    const o = orig.apply(m.cam, x), S = F.shot;
    if (S?.cam && !m.worldmap.isOpen) {
      const q = S.cam(F.u, F.s), c = m.gfx.view.camera;
      c.position.set(...q.p); c.fov = innerWidth < innerHeight && !S.own ? Math.min(72, q.f * 1.6) : q.f; /* 세로 화면은 옆이 좁다 */ c.updateProjectionMatrix(); c.lookAt(...q.l); c.updateMatrixWorld();
    }
    return o;
  };
  const v = m.gfx.view, render = v.render;
  const marks = ['guide', 'target-ring'].map((k) => v.scene.getObjectByName(k));
  v.render = (...x) => {
    if (M.draw === false) return;
    const clean = F.shot && (!F.shot.hud || F.shot.clean); // 화면 정보 없는 장면: 길잡이 표시를 숨기고, 카메라 앞 비우기도 끈다
    M.near ||= M.G.uNearFade.value.clone();
    if (F.shot?.hud) M.G.uNearFade.value.copy(M.near);
    else M.G.uNearFade.value.set(0.05, 0.1, 0.01, 0.02);
    if (clean) { M.G.uFocus.value.w = 0; for (const o of marks) if (o) o.visible = false; }
    render.apply(v, x);
  };
  F.start();
}
const release = () => { for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) key(k, false); };
function filmBegin(n) {
  const F = window.__film;
  F.shot?.end?.();
  hide(false);
  release();
  F.shot = window.SHOTS[n]; F.u = 0; F.s = 0;
  // 때를 훌쩍 옮기면 하늘·안개가 천천히 따라온다: 먼저 한 번 흘려보내고 장면을 다시 차린다
  M.shift = 0;
  F.shot.begin?.();
  const from = M.m.game.state.t;
  for (let i = 0; i < (F.shot.warm || 16); i++) { M.draw = i % 8 === 0; F.step(F.shot.warm ? 60 : 200); }
  M.draw = false;
  F.shot.end?.();
  release();
  F.step(42);
  M.shift = M.m.game.state.t - from + 3; // 시계를 되돌리면 공격 대기 시간이 꼬인다: 늘 앞으로만 간다
  F.shot.begin?.();
  for (let i = 0; i < 6; i++) F.step(42); // 그림자·풀·나무가 새 자리를 따라오게
}
function filmStep(i, n, dt, grab, draw = true) {
  const F = window.__film;
  F.u = i / Math.max(1, n - 1); F.s = (i * dt) / 1000;
  F.shot.tick?.(F.s, F.u);
  M.draw = draw;
  F.step(dt);
  return grab ? F.grab() : null;
}
