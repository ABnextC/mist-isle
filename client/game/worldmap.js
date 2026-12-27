// 큰 지도(M): 그림 지도를 따로 그리지 않고 카메라를 하늘로 올려 실제 섬을 내려다본다.
// 그래서 당기면 잎·지붕·모래가 그대로 드러난다. 그 위에 얹는 표시는 높이에 따라 네 단계로 바뀐다.
//   0 섬 전체: 구역·마을·유적   1 지역: 산지 고리·길잡이 돌·야영지   2 마을: 작업대·건물·사람·짐승   3 발밑: 노드에 남은 양·짐승 체력
// 미니맵·이야기 글은 x가 큰 쪽을 동쪽으로 친다. 3D를 북쪽(z+)이 위로 가게 내려다보면 동쪽이 왼쪽에 오므로,
// 화면을 좌우로 뒤집어(game.css .map-open) 미니맵과 같은 방향으로 맞춘다.
// 짐승과 노드는 미니맵과 똑같이 내 둘레에서만 보인다(멀리 훔쳐보기 막기).

import * as THREE from 'three';
import { regionAt } from '../../core/terrain.js';
import { npcPos, siteXZ } from '../../core/world.js';
import { hasMark } from '../../core/systems/quests.js';
import { isUnlocked } from '../../core/systems/unlocks.js';

const clamp = THREE.MathUtils.clamp;
const MIN_D = 9;
const MAX_D = 540;
const FOV = 40;
const LEVELS = [
  { above: 230, name: '섬 전체', tip: '구역·마을·유적' },
  { above: 85, name: '지역', tip: '산지·길잡이 돌·야영지' },
  { above: 30, name: '마을', tip: '작업대·건물·사람·짐승' },
  { above: 0, name: '발밑', tip: '캘 거리에 남은 양·짐승 체력' },
];
export const levelOf = (dist) => LEVELS.findIndex((l) => dist > l.above);
// 멀면 곧장 내려다보고, 당길수록 눕힌다
export const pitchOf = (dist) => THREE.MathUtils.lerp(0.82, 1.5, THREE.MathUtils.smoothstep(Math.log(dist), Math.log(16), Math.log(260)));
// 미니맵과 같은 앎의 범위: 짐승 60m, 노드 70m(등불의 각인이면 130m)
export const sightOf = (a) => ({ mob: 60, node: hasMark(a, 'lantern_mark') ? 130 : 70 });

const BUILDING = { lighthouse: '등대', house: '집', cabin: '오두막', tent: '천막', tent_black: '천막', tent_red: '천막', tent_white: '천막', board: '게시판', market: '장터', stable: '마구간', watchtower: '망루', tower_old: '옛 탑', wreck: '난파선', ship_black: '검은 돛배', ship_white: '돛배', campfire: '모닥불', pump: '펌프', drill_rig: '채굴 장치', heart_crystal: '심장 결정', altar: '제단', arch: '돌문' };
const DOT = { logging: '#f2ead2', mining: '#ffab5e', harvesting: '#b4f07c', hunting: '#e0a070', fishing: '#7fd6ff' };

export function createWorldMap({ game, view, hf, pid, hud }) {
  const el = document.createElement('div');
  el.className = 'worldmap';
  el.hidden = true;
  el.innerHTML = `<canvas></canvas>
    <header><b></b><span></span></header>
    <nav><button data-m="in" title="당기기">＋</button><button data-m="out" title="밀기">－</button><button data-m="me" title="내 자리">◎</button><button data-m="close" title="닫기 (M)">✕</button></nav>
    <footer>끌어서 옮기기 · 휠로 확대 · 두 번 누르면 그곳으로 당기기 · M 닫기</footer>`;
  document.body.append(el);
  const cv = el.querySelector('canvas');
  const g = cv.getContext('2d');
  const title = el.querySelector('header b');
  const sub = el.querySelector('header span');
  const S = { open: false, x: 0, z: 0, dist: 200, toX: 0, toZ: 0, toDist: 200 };
  const focus = new THREE.Vector3();
  const v = new THREE.Vector3();
  const keys = new Set();
  const saved = { fov: 52, near: 0.12 };
  const me = () => game.state.actors[pid];
  let region = null;
  let boxes = [];

  function open() {
    if (S.open) return;
    const a = me();
    region = regionAt(game.data.lists.regions, a.x);
    hud.close();
    Object.assign(S, { open: true, x: a.x, z: a.z, toX: a.x, toZ: a.z, dist: 60, toDist: 190 });
    saved.fov = view.camera.fov;
    saved.near = view.camera.near;
    el.hidden = false;
    document.body.classList.add('map-open');
    view.setMap(1);
  }
  function close() {
    if (!S.open) return;
    S.open = false;
    keys.clear();
    el.hidden = true;
    document.body.classList.remove('map-open');
    Object.assign(view.camera, saved);
    view.camera.updateProjectionMatrix();
    view.setMap(0);
  }

  // ── 조작 ──
  const metresPerPx = () => (2 * S.dist * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / window.innerHeight;
  function pan(dx, dy) {
    const k = metresPerPx();
    S.toX -= dx * k;
    S.toZ += (dy * k) / Math.max(0.5, Math.sin(pitchOf(S.dist)));
  }
  // 화면의 점이 가리키는 땅(카메라 광선과 초점 높이의 평면)
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0));
  function groundPoint(px, py) {
    ray.setFromCamera(new THREE.Vector2(1 - (px / window.innerWidth) * 2, 1 - (py / window.innerHeight) * 2), view.camera);
    plane.constant = -focus.y;
    return ray.ray.intersectPlane(plane, new THREE.Vector3());
  }
  function zoom(f, px = null, py = null) {
    const d = clamp(S.toDist * f, MIN_D, MAX_D);
    const q = px == null ? null : groundPoint(px, py);
    if (q) {
      const k = 1 - d / S.toDist;
      S.toX += (q.x - S.toX) * k;
      S.toZ += (q.z - S.toZ) * k;
    }
    S.toDist = d;
  }
  const ptr = new Map();
  let pinch = 0;
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    ptr.set(e.pointerId, [e.clientX, e.clientY]);
    pinch = 0;
  });
  cv.addEventListener('pointermove', (e) => {
    const p = ptr.get(e.pointerId);
    if (!p) return;
    if (ptr.size === 1) pan(e.clientX - p[0], e.clientY - p[1]);
    ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptr.size === 2) {
      const [m, n] = [...ptr.values()];
      const d = Math.hypot(m[0] - n[0], m[1] - n[1]);
      if (pinch) zoom(pinch / d);
      pinch = d;
    }
  });
  for (const ev of ['pointerup', 'pointercancel']) cv.addEventListener(ev, (e) => { ptr.delete(e.pointerId); pinch = 0; });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0022), e.clientX, e.clientY); }, { passive: false });
  cv.addEventListener('dblclick', (e) => zoom(0.4, e.clientX, e.clientY));
  el.querySelector('nav').addEventListener('click', (e) => {
    const m = e.target.closest('button')?.dataset.m;
    if (m === 'in') zoom(0.6);
    else if (m === 'out') zoom(1.65);
    else if (m === 'me') Object.assign(S, { toX: me().x, toZ: me().z });
    else if (m === 'close') close();
  });
  // 지도가 열린 동안 글쇠는 지도가 먼저 받는다(걷거나 칼을 휘두르지 않게)
  const PAN = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
  window.addEventListener('keydown', (e) => {
    if (!S.open || /INPUT|TEXTAREA/.test(e.target?.tagName || '')) return;
    e.stopImmediatePropagation();
    if (e.code === 'KeyM' || e.code === 'Escape') { if (!e.repeat) close(); }
    else if (PAN[e.code]) keys.add(e.code);
    else if (e.key === '+' || e.key === '=') zoom(0.8);
    else if (e.key === '-') zoom(1.25);
    if (e.code !== 'F5' && e.code !== 'F12') e.preventDefault();
  }, true);
  window.addEventListener('keyup', (e) => keys.delete(e.code), true);
  window.addEventListener('blur', () => keys.clear());

  // ── 카메라: 매 장 ──
  function update(dt) {
    if (!S.open) return null;
    for (const c of keys) {
      S.toX += PAN[c][0] * S.dist * dt * 0.9;
      S.toZ += PAN[c][1] * S.dist * dt * 0.9;
    }
    const [x0, z0, x1, z1] = region.bounds;
    S.toX = clamp(S.toX, x0, x1);
    S.toZ = clamp(S.toZ, z0, z1);
    const k = 1 - Math.exp(-dt * 9);
    S.x += (S.toX - S.x) * k;
    S.z += (S.toZ - S.z) * k;
    S.dist *= (S.toDist / S.dist) ** k;
    focus.set(S.x, Math.max(0, hf.height(S.x, S.z)), S.z);
    const c = view.camera;
    const p = pitchOf(S.dist);
    c.position.set(focus.x, focus.y + Math.sin(p) * S.dist, focus.z - Math.cos(p) * S.dist);
    c.position.y = Math.max(c.position.y, hf.height(c.position.x, c.position.z) + 4);
    c.lookAt(focus);
    c.fov = FOV;
    c.near = Math.max(0.3, S.dist * 0.05);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    view.setMap(S.dist);
    return focus;
  }

  // ── 표시 ──
  function at(x, z, up = 0) {
    v.set(x, Math.max(0, hf.height(x, z)) + up, z).project(view.camera);
    if (v.z > 1 || Math.abs(v.x) > 1.08 || Math.abs(v.y) > 1.08) return null;
    return [(0.5 - v.x * 0.5) * window.innerWidth, (0.5 - v.y * 0.5) * window.innerHeight];
  }
  // 글자가 겹치면 뒤에 온(덜 중요한) 것을 뺀다
  function label(p, text, { size = 13, color = '#fff', weight = 600, dy = 0, small = null, force = false } = {}) {
    g.font = `${weight} ${size}px system-ui, sans-serif`;
    const w = Math.max(g.measureText(text).width, small ? small.length * 9 : 0) + 8;
    const h = size + (small ? 15 : 0) + 4;
    const b = [p[0] - w / 2, p[1] + dy - size, p[0] + w / 2, p[1] + dy - size + h];
    if (!force && boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) return false;
    boxes.push(b);
    g.textAlign = 'center';
    g.lineJoin = 'round';
    g.lineWidth = 3.5;
    g.strokeStyle = 'rgba(8, 14, 18, .82)';
    g.fillStyle = color;
    g.strokeText(text, p[0], p[1] + dy);
    g.fillText(text, p[0], p[1] + dy);
    if (small) {
      g.font = '500 11.5px system-ui, sans-serif';
      g.lineWidth = 3;
      g.strokeText(small, p[0], p[1] + dy + 15);
      g.fillStyle = 'rgba(232, 238, 236, .92)';
      g.fillText(small, p[0], p[1] + dy + 15);
    }
    return true;
  }
  function shape(p, r, fill, stroke = 'rgba(8,14,18,.85)', kind = 'dot') {
    g.beginPath();
    if (kind === 'diamond') {
      g.moveTo(p[0], p[1] - r);
      g.lineTo(p[0] + r * 0.75, p[1]);
      g.lineTo(p[0], p[1] + r);
      g.lineTo(p[0] - r * 0.75, p[1]);
      g.closePath();
    } else g.arc(p[0], p[1], r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.strokeStyle = stroke;
    g.lineWidth = 1.5;
    g.fill();
    g.stroke();
  }
  function groundRing(x, z, r, style, dash) {
    g.beginPath();
    let pen = false;
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const p = at(x + Math.cos(a) * r, z + Math.sin(a) * r, 0.5);
      if (!p) { pen = false; continue; }
      if (pen) g.lineTo(...p);
      else g.moveTo(...p);
      pen = true;
    }
    g.setLineDash(dash || []);
    g.lineWidth = 2;
    g.strokeStyle = style;
    g.stroke();
    g.setLineDash([]);
  }
  function bar(p, k, color) {
    g.fillStyle = 'rgba(8,14,18,.8)';
    g.fillRect(p[0] - 23, p[1], 46, 6);
    g.fillStyle = color;
    g.fillRect(p[0] - 22, p[1] + 1, 44 * clamp(k, 0, 1), 4);
  }

  function draw(goal, time) {
    if (!S.open) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    boxes = [];
    const { state, data } = game;
    const a = me();
    const L = levelOf(S.dist);
    const near = (o, r) => Math.hypot(o.x - a.x, o.z - a.z) <= r;
    const [x0, , x1, z1] = region.bounds;
    const inIsle = (o) => o.x >= x0 && o.x <= x1;
    title.textContent = region.name;
    sub.textContent = `${LEVELS[L].name} — ${LEVELS[L].tip}`;

    // 나와 목표는 어느 높이에서나
    const mine = at(a.x, a.z, 1);
    if (goal) {
      const q = at(goal.x, goal.z, 1);
      if (q) {
        shape(q, 8 + Math.sin(time * 4) * 1.5, '#ffcf5a', '#3a2a08', 'diamond');
        label(q, '목표', { dy: 24, color: '#ffe08a', force: true });
      }
    }

    // 구역 경계와 이름(0·1단계)
    if (L <= 1) {
      const zones = region.zones || [];
      zones.forEach((zn, i) => {
        g.beginPath();
        let pen = false;
        for (let x = x0; x <= x1; x += 8) {
          const p = hf.height(x, zn.z0) > 0 ? at(x, zn.z0, 1) : null;
          if (!p) { pen = false; continue; }
          if (pen) g.lineTo(...p);
          else g.moveTo(...p);
          pen = true;
        }
        g.setLineDash([8, 7]);
        g.lineWidth = 2;
        g.strokeStyle = 'rgba(236, 226, 180, .7)';
        g.stroke();
        g.setLineDash([]);
        const p = at((x0 + x1) / 2, (zn.z0 + (zones[i + 1]?.z0 ?? z1)) / 2);
        if (p && L === 0) label(p, zn.name, { size: 19, weight: 700, color: '#f3ecd0', small: `${zn.tier}단계 지역${zn.disputed ? ' · 분쟁' : ''}` });
      });
    }

    // 마을
    for (const s of Object.values(state.settlements)) {
      if (s.region !== region.id) continue;
      const p = at(s.x, s.z, 2);
      if (!p || L === 3) continue;
      if (L <= 1) shape(p, 7, '#fff', a.home === s.id ? '#e0a92e' : '#26323a');
      label(p, s.name, { size: L === 0 ? 16 : 18, weight: 700, dy: L <= 1 ? -13 : 0, small: L >= 1 ? `주민 ${Math.round(s.pop)}명${a.home === s.id ? ' · 내 터전' : ''}` : null });
    }
    // 자리: 멀리서는 싸움이 있는 곳만
    for (const s of region.sites || []) {
      const foe = !!s.members?.length;
      if (L === 0 && !foe) continue;
      if (L === 3) continue;
      const [sx, sz] = siteXZ(game.terrain, s);
      const p = at(sx, sz, 2);
      if (!p) continue;
      if (label(p, s.name, { dy: -12, color: foe ? '#ffb7a4' : '#e6efe6', small: L >= 1 && foe ? `적 ${s.members.length}` : null })) shape(p, 5, foe ? '#d2483c' : '#9ab7a6', undefined, 'diamond');
    }
    // 산지 고리와 길잡이 돌
    const rumors = isUnlocked({ state, data }, a, 'rumors');
    const seen = new Set((a.survey?.region === region.id ? a.survey.found : []).map((f) => f.vein));
    if (L === 1 || L === 2) {
      for (const vn of Object.values(state.veins)) {
        if (vn.common || !vn.center || vn.region !== region.id || (!rumors && !seen.has(vn.id))) continue;
        groundRing(vn.center[0], vn.center[1], vn.radius, 'rgba(255, 232, 150, .85)', [6, 6]);
        const p = at(vn.center[0], vn.center[1]);
        if (p) label(p, data.nodes[vn.node]?.name || '산지', { color: '#ffe9a8', small: '산지 소문' });
      }
    }
    for (const o of game.statics) {
      if (!inIsle(o)) continue;
      if (o.kind === 'waystone' && L <= 2) {
        const p = at(o.x, o.z, 1.5);
        const known = a.ways?.[o.way] != null;
        if (!p) continue;
        shape(p, 6, known ? '#8fdcff' : '#8b9296', undefined, 'diamond');
        if (L >= 1) label(p, '길잡이 돌', { size: 12, dy: 20, color: known ? '#bfeaff' : '#c9cdd0', small: known ? null : '아직 못 익힘' });
      } else if (L >= 2 && BUILDING[o.kind]) {
        const p = at(o.x, o.z, L === 3 ? 2.5 : 3);
        if (p) label(p, BUILDING[o.kind], { size: 12.5, color: '#f0e3c8' });
      }
    }
    if (L >= 2) {
      // 작업대와 단계
      for (const s of Object.values(state.settlements)) {
        if (s.region !== region.id) continue;
        for (const st of s.stations || []) {
          const p = at(st.x, st.z, 1.8);
          if (p) label(p, data.stations[st.type].name, { size: 13, color: '#ffdca0', small: st.tier ? `${st.tier}단계` : null });
        }
      }
      for (const n of data.lists.npcs || []) {
        const q = npcPos(game, n.id);
        if (!q || !inIsle(q)) continue;
        const p = at(q.x, q.z, 2.1);
        if (p && label(p, n.name, { size: 13, dy: -9, color: '#fff3c4', small: L === 3 ? n.title : null })) shape(p, 4, '#ffd24a');
      }
    }
    // 노드: 2단계는 점, 3단계는 이름과 남은 양. 1단계는 둘레의 갈래별 점만
    const sight = sightOf(a);
    if (L >= 1) {
      for (const n of Object.values(state.nodes)) {
        if (n.charges <= 0 || !near(n, sight.node)) continue;
        const p = at(n.x, n.z, L === 3 ? 0.8 : 0.3);
        if (!p) continue;
        const def = data.nodes[n.type];
        shape(p, L === 1 ? 2.6 : 4, DOT[def.skill] || '#fff');
        if (L >= 2) label(p, def.label || def.name, { size: L === 3 ? 14 : 11.5, dy: -10, color: DOT[def.skill], small: L === 3 ? `${n.charges}번 더` : null });
      }
      for (const m of Object.values(state.mobs || {})) {
        if (m.mode === 'dead' || m.mode === 'away' || !near(m, sight.mob)) continue;
        const T = data.creatures[m.type];
        const p = at(m.x, m.z, L === 3 ? 1.4 : 0.5);
        if (!p) continue;
        const red = m.target || T.faction || T.night;
        shape(p, T.boss || T.elite ? 7 : L === 1 ? 3 : 4.5, red ? '#f0503c' : '#ffc47a');
        if (L >= 2) label(p, T.name, { size: 12.5, dy: -10, color: red ? '#ffb0a0' : '#ffe0b4', small: T.level ? `레벨 ${T.level}` : null });
        if (L === 3) bar([p[0], p[1] + 8], m.hp / T.hp, '#e2604e');
      }
    }
    // 나
    if (mine) {
      g.save();
      g.translate(mine[0], mine[1]);
      g.rotate(a.yaw || 0);
      g.beginPath();
      g.moveTo(0, -12);
      g.lineTo(8, 8);
      g.lineTo(0, 4);
      g.lineTo(-8, 8);
      g.closePath();
      g.fillStyle = '#2fe0bd';
      g.strokeStyle = '#06231e';
      g.lineWidth = 2;
      g.fill();
      g.stroke();
      g.restore();
    }
    // 축척 막대
    const m = metresPerPx();
    const len = [1, 2, 5, 10, 20, 50, 100, 200].findLast((q) => q / m < 170) || 1;
    g.lineWidth = 3;
    g.strokeStyle = '#fff';
    g.beginPath();
    g.moveTo(24, H - 34);
    g.lineTo(24, H - 26);
    g.lineTo(24 + len / m, H - 26);
    g.lineTo(24 + len / m, H - 34);
    g.stroke();
    label([24 + len / m / 2, H - 38], `${len}m`, { size: 12, force: true });
  }

  // 지도에서 멀리 있는 짐승 모형을 숨길 때 쓴다
  const hides = (m) => S.open && Math.hypot(m.x - me().x, m.z - me().z) > sightOf(me()).mob;
  return { open, close, toggle: () => (S.open ? close() : open()), update, draw, hides, state: S, get isOpen() { return S.open; } };
}
