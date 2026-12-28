// 맵 꾸미기(v3.5): 마을 안 소품, 들판·숲의 돌무더기·선돌·버섯·무너진 담, 물가의 부표·그물·쪽배·갈대.
// 충돌 없는 장식이고 화면에서만 그린다. 자리는 지역 id로 씨앗을 준 난수로만 정해서 어느 화면에서나 같다.
// 건물·작업대·NPC 서는 자리·노드·길을 피한다. 화질 단계(tier.flora)에 따라 개수를 줄인다.

import * as THREE from 'three';
import { siteXZ } from '../../../core/world.js';
import { hashStr } from '../../../core/terrain.js';
import { rng } from '../models/build.js';
import { bakeParts, well, cart, haybale, barrels, bench, signpost, cairn, standingStone, mushrooms, buoy, netPoles, rowboat, reedClump, ruinWall, duneGrass, fernClump, pebbles, boulder, flowerBed, vegPatch, coastRock, cliffFace, woodpile, flowerPots } from '../models/decor.js';

// 한 가지 소품: 변형(seed)마다 모형을 구워 두고, 놓을 자리 목록을 모아 재질별 InstancedMesh로 그린다
function makeKind(make, variants = 1) {
  const baked = [];
  for (let v = 0; v < variants; v++) baked.push(bakeParts(make(v + 1)));
  return { baked, lists: baked.map(() => []) };
}

export function createDecor(scene, { hf, ground, region, tier, mats, game }) {
  const R = rng(hashStr(region.id) + 3500);
  const k = tier.flora;
  const terrain = game.terrain;
  const [bx0, bz0, bx1, bz1] = region.bounds;
  const edge = region.terrain.edge ?? 12;
  const shadow = tier.rank >= 2;

  const kinds = {
    well: makeKind(well, 1),
    cart: makeKind(cart, 1),
    hay: makeKind(haybale, 1),
    barrels: makeKind(barrels, 3),
    bench: makeKind(bench, 1),
    sign: makeKind(signpost, 2),
    cairn: makeKind(cairn, 3),
    stone: makeKind(standingStone, 4),
    mush: makeKind(mushrooms, 3),
    buoy: makeKind(buoy, 2),
    net: makeKind(netPoles, 2),
    boat: makeKind(rowboat, 2),
    reed: makeKind(reedClump, 4),
    ruin: makeKind((s) => ruinWall(s, 3 + s), 3),
    dune: makeKind(duneGrass, 3),
    fern: makeKind(fernClump, 3),
    pebble: makeKind(pebbles, 3),
    boulder: makeKind(boulder, 3),
    bed: makeKind(flowerBed, 3),
    veg: makeKind(vegPatch, 2),
    coast: makeKind(coastRock, 2),
    cliff: makeKind(cliffFace, 2),
    woodpile: makeKind(woodpile, 2),
    pots: makeKind(flowerPots, 3),
  };
  const counts = {};
  // 마을 공용 건물(여관·술집·상점) 안쪽 자리인가: 바깥 장의자나 짚단이 마루에 놓이지 않게 한다(v3.90)
  const housing = game.data.housing;
  const homes = (housing.buildings || []).flatMap((b) => {
    const def = housing.interiors[b.layout];
    const t = game.data.settlements[b.at];
    return def && t ? [{ x: t.x + b.dx, z: t.z + b.dz, c: Math.cos(b.rot), s: Math.sin(b.rot), w: def.w / 2 + 0.6, d: def.d / 2 + 0.6 }] : [];
  });
  const indoors = (x, z) => homes.some((h) => Math.abs((x - h.x) * h.c - (z - h.z) * h.s) < h.w && Math.abs((x - h.x) * h.s + (z - h.z) * h.c) < h.d);
  const put = (kind, x, z, ry = 0, s = 1, dy = 0, tilt = null) => {
    const K = kinds[kind];
    const v = Math.floor(R() * K.lists.length);
    if (indoors(x, z)) return; // 난수는 뽑은 뒤라 다른 장식 자리는 그대로다
    K.lists[v].push({ x, y: hf.height(x, z) + dy, z, ry, s, rx: tilt?.[0] || 0, rz: tilt?.[1] || 0 });
    counts[kind] = (counts[kind] || 0) + 1;
  };

  // ── 비켜야 할 곳 ──
  const towns = region.settlements || [];
  const sites = (region.sites || []).map((s) => ({ s, p: siteXZ(terrain, s) }));
  const keep = []; // [x, z, r]
  for (const o of game.statics) {
    if (o.x < bx0 - 4 || o.x > bx1 + 4) continue;
    keep.push([o.x, o.z, (o.r || 0.6) + 1.3 + (o.len ? o.len / 2 : 0)]);
  }
  for (const t of towns) for (const st of t.stations || []) keep.push([t.x + st.dx, t.z + st.dz, 3.2]);
  for (const sp of sites) keep.push([sp.p[0], sp.p[1], 2.2]);
  // NPC가 하루 동안 서는 자리
  for (const n of Object.values(game.data.npcs || {})) {
    const spots = [{ at: n.at, site: n.site, dx: n.dx, dz: n.dz }, ...(n.routine || [])];
    for (const sp of spots) {
      const b = sp.at ? game.data.settlements[sp.at] : sp.site ? game.data.sites?.[sp.site] : null;
      if (!b) continue;
      const [x, z] = b.x != null ? [b.x, b.z] : siteXZ(terrain, b);
      if (x >= bx0 - 4 && x <= bx1 + 4) keep.push([x + (sp.dx || 0), z + (sp.dz || 0), 2.0]);
    }
  }
  const nodes = Object.values(game.state.nodes).filter((n) => n.x >= bx0 && n.x <= bx1);
  const blocked = (x, z, r = 0) => {
    for (const [kx, kz, kr] of keep) if (Math.abs(kx - x) < kr + r && Math.abs(kz - z) < kr + r && Math.hypot(kx - x, kz - z) < kr + r) return true;
    for (const n of nodes) if (Math.abs(n.x - x) < 3 + r && Math.abs(n.z - z) < 3 + r && Math.hypot(n.x - x, n.z - z) < 3 + r) return true;
    return false;
  };
  const inBounds = (x, z) => x > bx0 + edge + 2 && x < bx1 - edge - 2 && z > bz0 + 2 && z < bz1 - edge - 2;
  const onLand = (x, z, hMin = 0.6) => hf.height(x, z) > hMin;
  const placed = []; // 놓은 자리(서로 너무 붙지 않게)
  const free = (x, z, gap) => !placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < gap);
  const mark = (x, z) => placed.push([x, z]);

  // 몇 번이고 자리를 뽑아 맞는 곳에 놓는다
  function scatter(n, tries, pick, ok, gap, fn) {
    let done = 0;
    for (let i = 0; i < tries && done < n; i++) {
      const [x, z] = pick();
      if (!ok(x, z) || !free(x, z, gap)) continue;
      fn(x, z);
      mark(x, z);
      done++;
    }
  }

  // ── 마을 안 ──
  for (const t of towns) {
    if (t.x < bx0 || t.x > bx1) continue;
    const Rt = t.radius;
    const onRing = (r0, r1) => () => {
      const a = R() * 6.2832;
      const d = Rt * (r0 + R() * (r1 - r0));
      return [t.x + Math.cos(a) * d, t.z + Math.sin(a) * d];
    };
    const roadFree = (x, z) => ground.groundAt(x, z).path < 0.12 && hf.slope(x, z) < 0.35 && onLand(x, z, 0.5) && !blocked(x, z);
    const faceCenter = (x, z) => Math.atan2(t.x - x, t.z - z);
    if (Rt >= 15) scatter(1, 60, onRing(0.3, 0.6), roadFree, 5, (x, z) => put('well', x, z, R() * 6.28, 1, -0.02));
    scatter(Rt >= 25 ? 2 : 1, 60, onRing(0.35, 0.9), roadFree, 5, (x, z) => put('cart', x, z, faceCenter(x, z) + (R() - 0.5), 1, -0.02));
    scatter(Math.round(Rt / 7), 80, onRing(0.4, 0.95), roadFree, 3, (x, z) => put('hay', x, z, R() * 3.14, 0.9 + R() * 0.3, -0.02));
    scatter(Math.round(Rt / 5), 100, onRing(0.3, 1.0), roadFree, 3.2, (x, z) => put('barrels', x, z, R() * 6.28, 1, -0.02));
    scatter(Math.round(Rt / 9), 80, onRing(0.35, 0.8), roadFree, 4, (x, z) => put('bench', x, z, faceCenter(x, z), 1, -0.02));
    scatter(Rt >= 25 ? 2 : 1, 80, onRing(1.0, 1.25), (x, z) => ground.groundAt(x, z).path > 0.12 && ground.groundAt(x, z).path < 0.7 && !blocked(x, z, -1), 12, (x, z) => put('sign', x, z, faceCenter(x, z) + (R() - 0.5) * 0.6, 1, -0.02));
  }

  // ── 들판·숲·명소 ──
  const area = (bx1 - bx0 - 2 * edge) * (bz1 - bz0 - edge);
  const nField = Math.max(4, Math.round(area / 6000 * k));
  const landPick = () => [bx0 + edge + 6 + R() * (bx1 - bx0 - 2 * edge - 12), bz0 + 20 + R() * (bz1 - bz0 - edge - 24)];
  const wild = (x, z) => inBounds(x, z) && onLand(x, z, 1.2) && hf.slope(x, z) < 0.42 && ground.groundAt(x, z).path < 0.05 && !blocked(x, z)
    && !towns.some((t) => Math.hypot(x - t.x, z - t.z) < t.radius + 8);
  // 돌무더기: 높은 곳에 길잡이처럼 선다
  scatter(nField, 400, landPick, (x, z) => wild(x, z) && hf.height(x, z) > 2.5, 28, (x, z) => put('cairn', x, z, R() * 6.28, 0.9 + R() * 0.5, -0.05));
  // 선돌: 홀로 선 것과 둥글게 선 돌 고리
  scatter(Math.max(2, Math.round(nField * 0.8)), 400, landPick, wild, 22, (x, z) => put('stone', x, z, R() * 6.28, 0.8 + R() * 0.6, -0.08));
  const rings = Math.max(1, Math.round(nField / 5));
  scatter(rings, 600, landPick, (x, z) => wild(x, z) && wild(x + 5, z) && wild(x - 5, z) && wild(x, z + 5) && wild(x, z - 5) && hf.slope(x, z) < 0.18, 70, (x, z) => {
    const n = 6 + Math.floor(R() * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.2832;
      put('stone', x + Math.cos(a) * 4.2, z + Math.sin(a) * 4.2, a + 1.57, 0.65 + R() * 0.3, -0.08);
    }
  });
  // 무너진 돌담
  scatter(Math.max(2, Math.round(nField * 0.7)), 400, landPick, wild, 30, (x, z) => put('ruin', x, z, R() * 6.28, 1, -0.06));
  // 버섯: 나무 그늘 아래, 이끼 낀 곳
  const nMush = Math.round(area / 1400 * k);
  scatter(nMush, nMush * 14, landPick, (x, z) => {
    if (!wild(x, z)) return false;
    const g = ground.groundAt(x, z);
    return g.canopy > 0.3 && g.rock < 0.4;
  }, 5, (x, z) => put('mush', x, z, R() * 6.28, 0.8 + R() * 0.8, -0.01));
  // 이름 있는 자리(명소)에는 돌무더기를 하나씩 놓는다. 이미 건물이 있는 자리는 건너뛴다
  for (const { s, p } of sites) {
    if (!inBounds(p[0], p[1]) || (s.structures || []).length || (s.objects || []).length) continue;
    const a = R() * 6.28;
    const x = p[0] + Math.cos(a) * 3.2;
    const z = p[1] + Math.sin(a) * 3.2;
    if (onLand(x, z, 0.5) && !blocked(x, z)) put('cairn', x, z, a, 1.1, -0.05);
  }

  // ── 물가·바다 ──
  const shoreX = () => bx0 + edge + 8 + R() * (bx1 - bx0 - 2 * edge - 16);
  const nearTown = (x, z, pad) => towns.some((t) => Math.hypot(x - t.x, z - t.z) < t.radius + pad);
  // 쪽배: 바닷가에 올려 둔다(물가선과 나란히)
  scatter(Math.round(5 * k), 700, () => { const x = shoreX(); return [x, terrain.shoreZ(x) + 4 + R() * 2.5]; },
    (x, z) => onLand(x, z, 0.1) && hf.slope(x, z) < 0.3 && !blocked(x, z) && !nearTown(x, z, -4), 40,
    (x, z) => put('boat', x, z, (R() - 0.5) * 0.5 + (R() < 0.5 ? 0 : Math.PI), 1, -0.05));
  // 그물 말뚝: 마을 가까운 바닷가
  scatter(Math.round(3 * k), 200, () => { const x = shoreX(); return [x, terrain.shoreZ(x) + 4.5 + R() * 2]; },
    (x, z) => onLand(x, z, 0.1) && hf.slope(x, z) < 0.3 && !blocked(x, z) && nearTown(x, z, 110), 30,
    (x, z) => put('net', x, z, (R() - 0.5) * 0.3, 1, -0.05));
  // 부표: 얕은 바다에 떠 있다
  scatter(Math.round(12 * k), 400, () => { const x = shoreX(); return [x, terrain.shoreZ(x) - 3 - R() * 12]; },
    (x, z) => { const h = hf.height(x, z); return h < -0.3 && h > -1.6; }, 12, (x, z) => put('buoy', x, z, R() * 6.28, 1, 0.02 - hf.height(x, z)));
  // 갈대 무리: 얕은 물가와 질척한 땅
  scatter(Math.round(area / 1500 * k), 3000, landPick,
    (x, z) => { const h = hf.height(x, z); return inBounds(x, z) && h > -0.7 && h < 0.45 && !blocked(x, z) && !nearTown(x, z, 4); }, 3.5,
    (x, z) => put('reed', x, z, R() * 6.28, 0.8 + R() * 0.7, -0.05));

  // ── 새 바닷가·강가·산비탈(v3.17) ──
  // 서·동·북 해안선은 남쪽처럼 shoreZ로 잡을 수 없어서 땅 높이로 찾는다: 높이 0.2~1.1m이고 가까이 바다(-0.2m 아래)가 있는 곳
  const seaNear = (x, z, r) => { for (let a = 0; a < 8; a++) if (hf.height(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r) < -0.2) return true; return false; };
  const anyPick = () => [bx0 + 4 + R() * (bx1 - bx0 - 8), bz0 + 14 + R() * (bz1 - bz0 - 18)];
  const beach = (x, z) => { const h = hf.height(x, z); return h > 0.25 && h < 1.1 && hf.slope(x, z) < 0.3 && !blocked(x, z) && !nearTown(x, z, 0) && seaNear(x, z, 7); };
  // 쪽배·그물 말뚝·부표를 새 해안에도(남쪽 해안선 밖의 바닷가만, 남쪽 것과 겹치지 않게 gap으로)
  scatter(Math.round(4 * k), 2500, anyPick, (x, z) => beach(x, z) && z > terrain.shoreZ(x) + 30, 40,
    (x, z) => put('boat', x, z, R() * 6.28, 1, -0.05));
  scatter(Math.round(3 * k), 2500, anyPick, (x, z) => beach(x, z) && z > terrain.shoreZ(x) + 30 && nearTown(x, z, 140), 30,
    (x, z) => put('net', x, z, R() * 6.28, 1, -0.05));
  scatter(Math.round(8 * k), 2500, anyPick, (x, z) => { const h = hf.height(x, z); return z > terrain.shoreZ(x) + 30 && h < -0.3 && h > -1.5 && seaNear(x, z, 14) && !blocked(x, z); }, 14,
    (x, z) => put('buoy', x, z, R() * 6.28, 1, 0.02 - hf.height(x, z)));
  // 모래풀: 모래가 끝나는 둔덕(높이 0.8~2.2m)에서 바다가 가까운 곳. 몽돌: 물가선
  scatter(Math.round(area / 700 * k), 6000, anyPick, (x, z) => { const h = hf.height(x, z); return h > 0.8 && h < 2.2 && hf.slope(x, z) < 0.35 && !blocked(x, z) && !nearTown(x, z, 4) && ground.groundAt(x, z).path < 0.05 && seaNear(x, z, 16); }, 2.6,
    (x, z) => put('dune', x, z, R() * 6.28, 0.8 + R() * 0.7, -0.03));
  scatter(Math.round(area / 2600 * k), 4000, anyPick, (x, z) => { const h = hf.height(x, z); return h > 0.0 && h < 0.9 && hf.slope(x, z) < 0.3 && !blocked(x, z) && !nearTown(x, z, 0) && seaNear(x, z, 6); }, 9,
    (x, z) => put('pebble', x, z, R() * 6.28, 0.9 + R() * 0.8, -0.02));
  // 강가: 물길에서 물가 0.3~3m 안. 갈대·고사리·몽돌을 번갈아 놓는다
  const rvs = (terrain.of ? terrain.of(region.id) : terrain).rivers || [];
  const bankPick = () => {
    const rv = rvs[Math.floor(R() * rvs.length)];
    const p = rv.pts[Math.floor(R() * rv.pts.length)];
    const a = R() * 6.28;
    const d = p[3] / 2 + 0.3 + R() * 3.2;
    return [p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d];
  };
  if (rvs.length) {
    const rvLen = rvs.reduce((s, rv) => s + rv.pts.length * 2, 0);
    const onBank = (x, z) => { const d = (terrain.riverDist || (() => 1e9))(x, z); return d > 0.3 && d < 3.6 && hf.slope(x, z) < 0.5 && !blocked(x, z) && !nearTown(x, z, 4) && ground.groundAt(x, z).path < 0.1; };
    scatter(Math.round(rvLen / 14 * k), 4000, bankPick, onBank, 3, (x, z) => put('reed', x, z, R() * 6.28, 0.7 + R() * 0.6, -0.05));
    scatter(Math.round(rvLen / 10 * k), 4000, bankPick, onBank, 2.6, (x, z) => put('fern', x, z, R() * 6.28, 0.8 + R() * 0.6, -0.03));
    scatter(Math.round(rvLen / 18 * k), 4000, bankPick, onBank, 5, (x, z) => put('pebble', x, z, R() * 6.28, 0.8 + R() * 0.8, -0.02));
  }
  // 산비탈의 바위: 높이 22m 넘는 곳에 큰 바위. 높을수록 크다. 비탈이 가파를수록 아래쪽이 뜨니 크기×기울기만큼 묻고, 노드와 겹치지 않게 넉넉히 비킨다
  scatter(Math.round(area / 5000 * k), 5000, landPick, (x, z) => { const h = hf.height(x, z); return h > 22 && hf.slope(x, z) < 0.65 && inBounds(x, z) && !blocked(x, z, 3) && !nearTown(x, z, 10); }, 10,
    (x, z) => { const sc = 1.2 + Math.min(2.2, (hf.height(x, z) - 22) / 30) + R() * 0.8; put('boulder', x, z, R() * 6.28, sc, -0.2 - sc * hf.slope(x, z) * 0.9); });

  // ── 해안 바위·바위 벼랑(v3.55, 바위 스캔) ── 따로 씨앗
  {
    const R3 = rng(hashStr(region.id) + 3700);
    const put3 = (kind, x, z, ry, s, dy) => {
      const K = kinds[kind];
      K.lists[Math.floor(R3() * K.lists.length)].push({ x, y: hf.height(x, z) + dy, z, ry, s, rx: 0, rz: 0 });
      counts[kind] = (counts[kind] || 0) + 1;
    };
    const pick3 = () => [bx0 + 4 + R3() * (bx1 - bx0 - 8), bz0 + 14 + R3() * (bz1 - bz0 - 18)];
    // 서로 간격만 본다(모래풀·갈대 같은 잔 소품 자리와는 겹쳐도 된다)
    const own = [];
    const sc3 = (n, tries, ok, gap, fn) => {
      let done = 0;
      for (let i = 0; i < tries && done < n; i++) {
        const [x, z] = pick3();
        if (!ok(x, z) || own.some((p) => Math.hypot(p[0] - x, p[1] - z) < gap)) continue;
        fn(x, z);
        own.push([x, z]);
        done++;
      }
    };
    const grad = (x, z) => [hf.height(x + 1, z) - hf.height(x - 1, z), hf.height(x, z + 1) - hf.height(x, z - 1)];
    // 해안 바위: 물가선(높이 -0.4~0.9m)에서 바다가 가까운 곳, 마을·배 자리는 피한다
    sc3(Math.round(area / 3200 * k), 8000, (x, z) => { const h = hf.height(x, z); return h > -0.4 && h < 0.9 && seaNear(x, z, 5) && !blocked(x, z, 2) && !nearTown(x, z, 10); }, 16,
      (x, z) => put3('coast', x, z, R3() * 6.28, 2.0 + R3() * 2.0, -0.15));
    // 바위 벼랑: 가파른 비탈(기울기 0.5 넘음, 높이 3m 넘음). 앞이 비탈 아래를 본다
    sc3(Math.round(area / 700 * k), 12000, (x, z) => { const h = hf.height(x, z); return h > 3 && hf.slope(x, z) > 0.45 && inBounds(x, z) && !blocked(x, z, 3) && !nearTown(x, z, 6); }, 7,
      (x, z) => { const [gx, gz] = grad(x, z); put3('cliff', x, z, Math.atan2(-gx, -gz) + (R3() - 0.5) * 0.5, 1.6 + R3() * 1.6, -0.6 - hf.slope(x, z) * 1.6); });
  }

  // ── 집 마당(v3.54): 앞 꽃밭·뒤뜰 텃밭 ──
  // 따로 씨앗을 쓴다(앞 소품 자리가 바뀌지 않게). 집 둘레 다른 건물·작업대·노드·NPC 자리와 길 한가운데는 피한다
  {
    const R2 = rng(hashStr(region.id) + 3600);
    const R3 = rng(hashStr(region.id) + 3750);
    const put2 = (kind, x, z, ry, s = 1) => {
      const K = kinds[kind];
      K.lists[Math.floor(R2() * K.lists.length)].push({ x, y: hf.height(x, z) - 0.02, z, ry, s, rx: 0, rz: 0 });
      counts[kind] = (counts[kind] || 0) + 1;
    };
    const bldgs = [];
    for (const o of game.statics) {
      if (o.x < bx0 - 4 || o.x > bx1 + 4) continue;
      if (o.kind === 'house') bldgs.push({ o, x: o.x, z: o.z, rot: o.rot, w: 5.0, d: 4.2, beds: [[-2.15, 0.62, 0.7]] });
      else if (o.kind === 'cabin') bldgs.push({ o, x: o.x, z: o.z, rot: o.rot, w: 4.4, d: 3.6, beds: [[1.0, 0.75, 0.75]] });
      else if (o.bld) {
        const b = game.interior?.(o.bld);
        if (!b) continue;
        const { w, d, doorW } = b.def;
        const beds = [[-(doorW / 2 + 1.35), 0.5, 1]];
        if (w / 2 > doorW / 2 + 3.2) beds.push([doorW / 2 + 2.75, 0.5, 1]);
        bldgs.push({ o, x: b.x, z: b.z, rot: b.rot, w, d, beds, doorW });
      }
    }
    // 내 건물은 빼고 막힘을 본다
    const clearOf = (x, z, r, self) => {
      for (const [kx, kz, kr] of keep) {
        if (Math.abs(kx - self.x) < 0.01 && Math.abs(kz - self.z) < 0.01) continue;
        if (Math.hypot(kx - x, kz - z) < kr + r - 1.2) return false;
      }
      for (const n of nodes) if (Math.hypot(n.x - x, n.z - z) < 2.5 + r) return false;
      for (const B of bldgs) if (B !== self && Math.hypot(B.x - x, B.z - z) < Math.max(B.w, B.d) / 2 + r + 0.5) return false;
      return true;
    };
    for (const B of bldgs) {
      const c = Math.cos(B.rot);
      const sn = Math.sin(B.rot);
      const W = (lx, lz) => [B.x + lx * c + lz * sn, B.z - lx * sn + lz * c];
      for (const [lx, gap, sc] of B.beds) {
        const [x, z] = W(lx, B.d / 2 + gap);
        if (!onLand(x, z, 0.5) || hf.slope(x, z) > 0.3 || ground.groundAt(x, z).path > 0.55 || !clearOf(x, z, 0.8, B)) continue;
        put2('bed', x, z, B.rot, sc);
      }
      // 텃밭: 집 뒤 2.6m(작은 집·통나무집만, 여관·술집·상점은 뒷마당이 좁다)
      if (B.o.kind === 'house' || B.o.kind === 'cabin') {
        const [x, z] = W(0.2, -(B.d / 2 + 2.6));
        const ok = [[-1.7, -1.3], [1.7, -1.3], [-1.7, 1.3], [1.7, 1.3], [0, 0]].every(([ax, az]) => {
          const [px, pz] = W(0.2 + ax, -(B.d / 2 + 2.6) + az);
          return onLand(px, pz, 0.5) && hf.slope(px, pz) < 0.22 && ground.groundAt(px, pz).path < 0.35;
        });
        if (ok && clearOf(x, z, 2.0, B)) put2('veg', x, z, B.rot, 1);
      }
      // 집 살림(v3.66): 옆벽 뒤쪽에 장작더미, 반대 옆에 통·상자, 문 옆에 화분. 따로 씨앗(R3)
      const side = R3() < 0.5 ? -1 : 1;
      const tryPut = (kind, lx, lz, ry, r, pathMax = 0.45) => {
        const [x, z] = W(lx, lz);
        if (!onLand(x, z, 0.5) || hf.slope(x, z) > 0.32 || ground.groundAt(x, z).path > pathMax || !clearOf(x, z, r, B)) return;
        const K = kinds[kind];
        K.lists[Math.floor(R3() * K.lists.length)].push({ x, y: hf.height(x, z) - 0.02, z, ry, s: 1, rx: 0, rz: 0 });
        counts[kind] = (counts[kind] || 0) + 1;
      };
      if (R3() < 0.75) tryPut('woodpile', side * (B.w / 2 + 0.38), -B.d * 0.15, B.rot + side * Math.PI / 2, 0.9);
      if (R3() < 0.6) tryPut('barrels', -side * (B.w / 2 + 0.7), -B.d * 0.25, R3() * 6.28, 0.9);
      const doorX = B.o.kind === 'house' ? 1.3 : B.o.kind === 'cabin' ? -1.0 : (B.doorW || 1.4) / 2 + 0.55;
      if (R3() < 0.7) tryPut('pots', doorX, B.d / 2 + 0.32, B.rot, 0.5, 0.6);
    }
  }

  // ── 그리기 ──
  const meshes = [];
  const d = new THREE.Object3D();
  for (const K of Object.values(kinds)) {
    K.baked.forEach((geos, v) => {
      const list = K.lists[v];
      if (!list.length) return;
      for (const [mat, geo] of Object.entries(geos)) {
        const m = new THREE.InstancedMesh(geo, mats[mat] || mats.painted, list.length);
        list.forEach((t, i) => {
          d.position.set(t.x, t.y, t.z);
          d.rotation.set(t.rx, t.ry, t.rz);
          d.scale.setScalar(t.s);
          d.updateMatrix();
          m.setMatrixAt(i, d.matrix);
        });
        m.castShadow = shadow && mat !== 'reed';
        m.receiveShadow = true;
        m.computeBoundingSphere();
        scene.add(m);
        meshes.push(m);
      }
    });
  }
  const spots = Object.fromEntries(Object.entries(kinds).map(([n, K]) => [n, K.lists.flat().map((t) => [t.x, t.z])]));
  return { counts, meshes, spots };
}
