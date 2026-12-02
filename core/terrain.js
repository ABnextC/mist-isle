// 지형 높이 함수. 코어(이동·노드 배치)와 3D 화면(지형 메시)이 같은 함수를 쓴다.
// 결정적이다: 같은 지역·같은 월드 시드면 같은 섬이 나온다. Math.random을 쓰지 않는다.

function hash2(ix, iz, seed) {
  let h = Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iz | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function hashStr(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h | 0;
}

const fade = (t) => t * t * (3 - 2 * t);

export function smoothstep(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function valueNoise(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const u = fade(x - ix);
  const v = fade(z - iz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

export function fbm(x, z, seed, octaves = 4) {
  let s = 0;
  let amp = 0.5;
  let f = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    s += valueNoise(x * f, z * f, seed + i * 101) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return s / norm; // 0..1
}

// region.terrain 값으로 섬 하나를 만든다. 남쪽(z가 작은 쪽)이 바다다.
export function makeTerrain(region, worldSeed) {
  const T = region.terrain;
  const s = (worldSeed ^ hashStr(region.id)) | 0;
  const [x0, z0, x1, z1] = region.bounds;
  const SW = T.swamp || null;
  const SH = T.shape || null;
  // 해안선(v3.14, 월드 통일): 옛 지역의 서·동·북 가장자리를 숲 벽 대신 달무리 만처럼 울퉁불퉁한 바닷가로 바꾼다.
  // 남쪽 바닷가(shoreZ)와 가장자리에서 먼 안쪽 높이는 그대로 두고, 가장자리 가까이만 모래·바다로 이어 붙인다.
  const CO = !SH && T.coast ? T.coast : null;
  // 해안선 위치는 가장자리에서 in(m)만큼 안쪽과 out(m)만큼 바깥 사이를 잡음으로 오간다. 안쪽 최대(in)는 옛 내용물(노드·짐승·마을)이 닿는 곳보다 바깥에 둔다
  const coastEdge = CO
    ? (x, z) => {
      const n01 = (a, b, sd) => Math.max(0, Math.min(1, 0.5 + 1.7 * (0.65 * valueNoise(a / CO.scale, b, s + sd) + 0.35 * valueNoise(a / (CO.scale * 0.4), b + 3.1, s + sd + 5) - 0.5)));
      const dW = x - (x0 + CO.in - CO.out * n01(z, 0.5, 301));
      const dE = x1 - CO.in + CO.out * n01(z, 1.5, 331) - x;
      const dN = z1 - CO.in + CO.out * n01(x, 2.5, 361) - z;
      // 모서리는 부드럽게 둥글린다(소프트 최소)
      const k = CO.round;
      return -k * Math.log(Math.exp(-dW / k) + Math.exp(-dE / k) + Math.exp(-dN / k));
    }
    : null;
  // 불규칙한 섬(v3.6): 둥근 사각(초타원) 해안선에 낮은 주파수 잡음을 얹는다. 네 방향이 모두 바다로 열린다.
  // coastD: 해안선에서 뭍 쪽으로 잰 거리(m, 바다는 음수). 남쪽 바닷가 함수 shoreZ(x)는 이 선을 남쪽에서 처음 만나는 z로 정해 둔다(마을·산지 배치가 그대로 쓴다)
  const coastD = SH
    ? (x, z) => {
      const u = (x - SH.cx) / SH.rx;
      const v = (z - SH.cz) / SH.rz;
      const r = Math.pow(Math.pow(Math.abs(u), SH.p) + Math.pow(Math.abs(v), SH.p), 1 / SH.p);
      const n = (fbm(x / SH.scale, z / SH.scale, SH.seed + 211, 3) - 0.5) * 2 * SH.wob
        + (fbm(x / (SH.scale * 0.4), z / (SH.scale * 0.4), SH.seed + 233, 2) - 0.5) * 2 * SH.wob * 0.3;
      return (1 - r * (1 + n)) * Math.min(SH.rx, SH.rz);
    }
    : null;
  let shoreTab = null;
  if (SH) {
    const [bx0, bz0, bx1] = region.bounds;
    shoreTab = [];
    for (let x = bx0; x <= bx1 + 1; x++) {
      let zz = null;
      for (let z = bz0; z <= region.bounds[3]; z += 2) {
        if (coastD(x, z) > 0) {
          let lo = z - 2;
          let hi = z;
          for (let i = 0; i < 8; i++) {
            const mid = (lo + hi) / 2;
            if (coastD(x, mid) > 0) hi = mid; else lo = mid;
          }
          zz = hi;
          break;
        }
      }
      shoreTab.push(zz ?? SH.cz);
    }
  }
  function shoreZ(x) {
    if (shoreTab) {
      const f = Math.max(0, Math.min(shoreTab.length - 1.001, x - region.bounds[0]));
      const i = Math.floor(f);
      return shoreTab[i] + (shoreTab[i + 1] - shoreTab[i]) * (f - i);
    }
    return T.shore
      + T.shoreWobble * (valueNoise(x / 70, 0.5, s + 7) * 2 - 1)
      + 0.4 * T.shoreWobble * (valueNoise(x / 21, 3.5, s + 9) * 2 - 1);
  }

  // 지형 굴곡(v3.15): 마을·터와 겹치지 않는 안쪽 빈 곳에 구릉·능선·분지를 흩어 놓는다. 자리는 월드 시드로 정해진다.
  // 한 덩이는 부드럽게 가장자리가 0으로 사라지므로 이어 붙인 경계가 보이지 않는다. 남쪽 바닷가·해안선·늪과 정착지 둘레는 옛 높이 그대로다.
  const RL = !SH && T.relief ? T.relief : null;
  const forms = [];
  if (RL) {
    const keep = [...(region.settlements || []).map((t) => [t.x, t.z, t.radius]),
      ...(region.sites || []).filter((st) => st.x != null && (st.members || st.structures?.length || st.flat != null)).map((st) => [st.x, st.z, st.r || 12])];
    const u = (k) => hash2(k, 17, s + 4001);
    for (let k = 0; k < RL.tries && forms.length < RL.count; k++) {
      const kind = u(k * 7 + 4);
      // 능선(길쭉)·구릉(둥글)·분지(움푹)
      const t = kind < 0.4 ? 'ridge' : kind < 0.8 ? 'hill' : 'basin';
      const r = (RL.rMin + (RL.rMax - RL.rMin) * u(k * 7 + 1)) * (t === 'ridge' ? 0.55 : 1);
      const e = t === 'ridge' ? 2.8 : 1;
      const fr = r * e + 10; // 덩이가 닿는 가장 먼 거리(잡음 일렁임 포함)
      const cx = x0 + RL.edge + fr + (x1 - x0 - 2 * (RL.edge + fr)) * u(k * 7 + 2);
      const cz = z0 + RL.shore + fr + (z1 - z0 - RL.shore - RL.edge - 2 * fr) * u(k * 7 + 3);
      if (cx - fr < x0 + RL.edge || cx + fr > x1 - RL.edge || cz + fr > z1 - RL.edge) continue;
      if (SW && cz + fr > SW.z0 - SW.fade * 2) continue;
      if (CO && coastEdge(cx, cz) < fr + 12) continue;
      if (keep.some((q) => Math.hypot(cx - q[0], cz - q[1]) < q[2] + fr + RL.keep)) continue;
      if (forms.some((f) => Math.hypot(cx - f.x, cz - f.z) < (f.r * f.e + fr) * 0.55)) continue;
      const ang = u(k * 7 + 5) * Math.PI;
      forms.push({ x: cx, z: cz, r, t, c: Math.cos(ang), n: Math.sin(ang), a: RL.amp * (0.6 + 0.4 * u(k * 7 + 6)) * (t === 'basin' ? -0.55 : 1), e });
    }
  }
  const reliefAt = (x, z) => {
    let h = 0;
    // 가장자리를 잡음으로 일렁이게 해서 찍어 놓은 타원처럼 보이지 않게 한다
    const wx = (valueNoise(x / 55, z / 55, s + 4101) - 0.5) * 18;
    const wz = (valueNoise(x / 55 + 5.3, z / 55, s + 4103) - 0.5) * 18;
    for (const f of forms) {
      const dx = x + wx - f.x;
      const dz = z + wz - f.z;
      if (dx > f.r * f.e || dx < -f.r * f.e || dz > f.r * f.e || dz < -f.r * f.e) continue;
      const a = (dx * f.c + dz * f.n) / (f.r * f.e);
      const b = (-dx * f.n + dz * f.c) / (f.r * (f.e > 1 ? 0.7 : 1));
      const q = a * a + b * b;
      if (q < 1) { const w = 1 - q; h += f.a * w * w * (3 - 2 * w) * (0.7 + 0.6 * valueNoise(x / 17, z / 17, s + 4107)); }
    }
    return h;
  };

  function baseHeight(x, z) {
    const d = coastD ? coastD(x, z) : z - shoreZ(x); // 해안선에서 뭍 쪽으로 잰 거리
    let h = d < 0
      ? Math.max(T.seaFloor, d * 0.16)
      : T.beach * smoothstep(0, 18, d) + T.inland * smoothstep(12, 320, d);
    h += (fbm(x / 85, z / 85, s + 31, 4) - 0.45) * T.hills * smoothstep(8, 120, d);
    h += (fbm(x / 9, z / 9, s + 57, 2) - 0.5) * 0.5 * smoothstep(-3, 8, d);
    if (RL) {
      // 분지가 땅을 물 아래로 끌어내리지 않게 한다(원래 낮은 곳은 그대로)
      const rl = reliefAt(x, z) * smoothstep(12, 50, d);
      h = rl < 0 ? Math.max(h + rl, Math.min(h, 1.2)) : h + rl;
    }
    // 늪(v0.6): swamp.z0 북쪽은 물 높이 가까이 내려앉는다. 웅덩이(물)와 진흙 둔덕이 섞인다
    if (SW) {
      const k = smoothstep(SW.z0 - SW.fade, SW.z0 + SW.fade, z + (valueNoise(x / 40, 9.5, s + 13) - 0.5) * 24);
      if (k > 0) h = h * (1 - k) + (SW.level + (fbm(x / 26, z / 26, s + 91, 3) - 0.5) * SW.amp) * k;
    }
    if (CO) {
      if (Math.min(x - x0, x1 - x, z1 - z) < CO.reach) {
        const de = coastEdge(x, z);
        const k = smoothstep(0, CO.fade, de);
        if (k < 1) {
          const he = de < 0 ? Math.max(T.seaFloor, de * 0.16) : T.beach * smoothstep(0, 18, de);
          h = Math.min(h, he * (1 - k) + h * k); // 낮추기만 한다(남쪽 바다·늪은 그대로)
        }
      }
    } else if (!SH) {
      const edge = Math.max(smoothstep(x0 + 32, x0, x), smoothstep(x1 - 32, x1, x), smoothstep(z1 - 32, z1, z));
      if (edge > 0) h += edge * T.ridge * (0.75 + 0.5 * fbm(x / 18, z / 18, s + 77, 2));
    }
    return h;
  }

  // 정착지 둘레는 평평하게 다진다. 해안 마을은 정해진 높이, 내륙 마을(flat: local)은 그 자리 높이로.
  const towns = (region.settlements || []).map((t) => ({
    x: t.x, z: t.z, radius: t.radius, h: t.flat === 'local' ? baseHeight(t.x, t.z) : T.townHeight,
  }));
  // 늪 마을 같은 자리(v0.6)도 flat 높이로 다진다(물 위 마른 땅)
  for (const st of region.sites || []) if (st.flat != null && st.x != null) towns.push({ x: st.x, z: st.z, radius: st.r, h: st.flat === 'local' ? baseHeight(st.x, st.z) : st.flat });

  function height(x, z) {
    let h = baseHeight(x, z);
    for (const t of towns) {
      const dt = Math.hypot(x - t.x, z - t.z);
      if (dt < t.radius + 16) {
        const k = smoothstep(t.radius + 16, t.radius - 6, dt);
        h = h * (1 - k) + t.h * k;
      }
    }
    return h;
  }

  // 섬 가장자리(edge m)는 빽빽한 숲이라 들어갈 수 없다. 남쪽은 바다라 열어 둔다.
  const E = CO ? 1 : (T.edge ?? 1); // 해안선이 있으면 바다·높이로 막힌다
  const walkable = CO
    ? (x, z) => height(x, z) > T.wadeDepth // 해안선이 울퉁불퉁해 바깥 모래밭도 걷는다. 바다 깊이로만 막힌다
    : (x, z) => x >= x0 + E && x <= x1 - E && z >= z0 + 1 && z <= z1 - E && height(x, z) > T.wadeDepth;

  return {
    height,
    shoreZ,
    walkable,
    seed: s,
    // 해안선에서 뭍 쪽으로 inland m 들어간 점
    beachPoint: (x, inland) => [x, shoreZ(x) + inland],
  };
}

// 여러 지역(v0.6): 한 좌표계에 지역을 x로 겹치지 않게 늘어놓는다(등대섬 0~400, 본섬 1000~).
// 어느 지역인지는 좌표로 안다. 지역 사이는 걸어서 건널 수 없다(가장자리 숲·바다).
export function regionAt(regions, x) {
  let best = regions[0];
  let bd = Infinity;
  for (const r of regions) {
    const d = x < r.bounds[0] ? r.bounds[0] - x : x > r.bounds[2] ? x - r.bounds[2] : 0;
    if (d < bd) { bd = d; best = r; }
  }
  return best;
}

export function makeWorld(regions, worldSeed) {
  const by = new Map(regions.map((r) => [r.id, makeTerrain(r, worldSeed)]));
  const at = (x) => by.get(regionAt(regions, x).id);
  return {
    height: (x, z) => at(x).height(x, z),
    shoreZ: (x) => at(x).shoreZ(x),
    walkable: (x, z) => at(x).walkable(x, z),
    beachPoint: (x, inland) => at(x).beachPoint(x, inland),
    regionAt: (x) => regionAt(regions, x),
    of: (id) => by.get(id),
    seed: by.get(regions[0].id).seed,
  };
}

// 구역: 지역 안에서 북쪽으로 일정 선(z0)을 넘으면 그 구역이다(v0.3 참나무 숲)
export function zoneAt(region, x, z) {
  let found = null;
  for (const zn of region.zones || []) if (z >= zn.z0) found = zn;
  return found;
}

// 노드 서식지 검사: 높이 범위, 정착지·가장자리 피하기, 구역(zone이 있으면 그 구역 안, 없으면 구역 밖)
export function fitsHabitat(terrain, region, nodeType, x, z) {
  const hab = nodeType.habitat;
  const [x0, z0, x1, z1] = region.bounds;
  const m = Math.max(14, (region.terrain.edge ?? 0) + 2);
  if (x < x0 + m || x > x1 - m || z < z0 + 2 || z > z1 - m) return false;
  for (const t of region.settlements) if (Math.hypot(x - t.x, z - t.z) < t.radius + 6) return false;
  // 야영지·정박지(v0.5) 안에는 나지 않는다
  for (const s of region.sites || []) {
    if (!s.members && !s.structures?.length) continue;
    const [sx, sz] = s.beach ? terrain.beachPoint(s.beach[0], s.beach[1]) : [s.x, s.z];
    if (Math.hypot(x - sx, z - sz) < s.r + 4) return false;
  }
  const zone = zoneAt(region, x, z);
  if (nodeType.zone) {
    if (!zone || zone.id !== nodeType.zone) return false;
    if (nodeType.deep && z < zone.z0 + nodeType.deep) return false;
  } else if (zone) return false;
  const h = terrain.height(x, z);
  return h >= hab[0] && h <= hab[1];
}
