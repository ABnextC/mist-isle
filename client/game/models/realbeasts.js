// 실사 짐승 2(2026-12-27): 털 없는 몸 — 해안 게·돌 해태·늪 이무기·망령. creatures.js의 손으로 짠 몸과 묶음 이름·축이 같아서
// mobs-view.js의 동작(걷기·집게·앉기·굽이치기·떠다니기)을 그대로 쓴다. 겉면은 sculpt.js로 빚고, 잔결은 셰이더가 판다.
import * as THREE from 'three';
import { rng } from './build.js';
import { sculpt, E, K, noise3 } from './sculpt.js';
import { mergeGeometries } from 'three-addons';
import { G } from '../gfx/materials.js';
import { crystalGeo, crystalMaterial } from '../gfx/crystal.js';

const cache = {};
const once = (key, make) => (cache[key] ||= baked[key] || make());

// 빚기는 해태 하나에 24초(소프트웨어 렌더 환경 CPU)라 게임에서 하지 않고, tools/realforge/bake.py가 미리 구운 묶음을 읽는다.
// 묶음이 없으면 그 자리에서 빚는다. 모양을 고치면 bake.py를 다시 돌린다.
const baked = {};
const SET = { position: [Float32Array, 3], normal: [Int8Array, 4], color: [Uint16Array, 4], aBody: [Float32Array, 2] };
// 받는 양을 절반 아래로(24MB → 11MB). 서버가 이미 풀어 보냈으면 그대로 쓴다
async function gunzip(r) {
  if (!r.ok) throw new Error(`sculpts ${r.status}`);
  const buf = await r.arrayBuffer();
  const h = new Uint8Array(buf, 0, 2);
  if (h[0] !== 0x1f || h[1] !== 0x8b) return buf;
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export async function loadSculpts(base) {
  try {
    const [meta, bin] = await Promise.all([fetch(base + 'sculpts.json').then((r) => r.json()), fetch(base + 'sculpts.bin.gz').then(gunzip)]);
    for (const [key, d] of Object.entries(meta)) {
      const g = new THREE.BufferGeometry();
      for (const [name, at] of Object.entries(d.attr)) {
        const [T, w] = SET[name];
        g.setAttribute(name, new THREE.BufferAttribute(new T(bin, at, d.n * w), w, T !== Float32Array));
      }
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(bin, d.index, d.tri * 3), 1));
      g.computeBoundingSphere();
      baked[key] = g;
    }
  } catch (e) {
    console.warn('빚은 짐승 묶음을 못 읽어 바로 빚는다', e);
  }
}
// 굽기: sculpt()로 만든 것만 묶는다
export function packSculpts() {
  const meta = {};
  const out = [];
  let size = 0;
  const put = (arr) => { const at = size; const u = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); out.push(u); size += u.length; const pad = (4 - (size % 4)) % 4; if (pad) { out.push(new Uint8Array(pad)); size += pad; } return at; };
  for (const [key, g] of Object.entries(cache)) {
    if (!g.userData?.sculpt) continue;
    const n = g.attributes.position.count;
    const attr = {};
    for (const [name, [T, w]] of Object.entries(SET)) {
      const a = g.attributes[name];
      if (!a) continue;
      const k = T === Int8Array ? 127 : T === Uint16Array ? 65535 : 1;
      const arr = new T(n * w);
      for (let i = 0; i < n; i++) for (let c = 0; c < w; c++) arr[i * w + c] = c < a.itemSize ? (k === 1 ? a.array[i * a.itemSize + c] : Math.round(Math.max(k === 127 ? -1 : 0, Math.min(1, a.array[i * a.itemSize + c])) * k)) : k;
      attr[name] = put(arr);
    }
    meta[key] = { n, tri: g.index.count / 3, attr, index: put(Uint32Array.from(g.index.array)) };
  }
  const bin = new Uint8Array(size);
  let o = 0;
  for (const u of out) { bin.set(u, o); o += u.length; }
  return { meta, bin };
}
const V3 = THREE.Vector3;
function mesh(geo, m) {
  const o = new THREE.Mesh(geo, m);
  o.castShadow = o.receiveShadow = true;
  return o;
}
const group = (parent, x, y, z) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};

const NOISE = `
float rbH(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float rbN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rbH(i), rbH(i + vec3(1,0,0)), f.x), mix(rbH(i + vec3(0,1,0)), rbH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(rbH(i + vec3(0,0,1)), rbH(i + vec3(1,0,1)), f.x), mix(rbH(i + vec3(0,1,1)), rbH(i + vec3(1,1,1)), f.x), f.y), f.z); }
float rbF(vec3 p){ return rbN(p) * 0.5 + rbN(p * 2.03 + 1.7) * 0.27 + rbN(p * 4.1 + 5.1) * 0.15 + rbN(p * 8.3 + 2.2) * 0.08; }`;

// 잔결 재질: body는 vRP(몸 좌표 m)에서 높이 h(m)와 색·거칠기를 정하는 GLSL. 높이 차로 법선을 흔든다
function detail(base, key, body, { uv = false, uniforms = null } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0, emissive: 0x000000, ...base });
  m.onBeforeCompile = (sh) => {
    if (uniforms) Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vRP;\nvarying vec3 vRN;${uv ? '\nattribute vec2 aBody;\nvarying vec2 vBody;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRP = position; vRN = normal;${uv ? '\nvBody = aBody;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRP;\nvarying vec3 vRN;\n${uv ? 'varying vec2 vBody;' : ''}\n${NOISE}\nfloat gH = 0.0;\nfloat gRo = 1.0;\nvec3 gEm = vec3(0.0);${uniforms ? '\nuniform float uTime;\nuniform float uHeat;' : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float lod = clamp(1.4 - length(fwidth(vRP)) * 130.0, 0.0, 1.0);
        { vec3 col = diffuseColor.rgb; float h = 0.0; ${body} diffuseColor.rgb = col; gH = h; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness * gRo, 0.06, 1.0);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gEm;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition);
          vec3 R1 = cross(sY, normal), R2 = cross(normal, sX);
          float det = dot(sX, R1) * faceDirection;
          vec3 gr = sign(det) * (dFdx(gH) * R1 + dFdy(gH) * R2);
          normal = normalize((abs(det) + 1e-12) * normal - gr);
        }`);
  };
  m.customProgramCacheKey = () => 'realbeast|' + key;
  return m;
}

// ── 해안 게 ─────────────────────────────────────────
const crabMat = () => detail({ roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 }, 'crab1', `
  float g = rbN(vRP * 210.0), b = rbF(vRP * 24.0);
  h = (smoothstep(0.55, 0.95, g) * 0.0011 + b * 0.0016) * lod;
  col *= 0.68 + 0.62 * b;
  col = mix(col, col * vec3(1.5, 1.28, 1.05) + 0.03, smoothstep(0.62, 0.9, g) * 0.5 * lod);
  float sp = smoothstep(0.6, 0.72, rbN(vRP * 62.0 + 9.0));
  col = mix(col, vec3(0.42, 0.3, 0.2), sp * 0.16);
  gRo = 0.75 + 0.6 * b;`);
export function realCrab(seed) {
  const R = rng(seed);
  const m = crabMat();
  m.color.setRGB(0.9 + R() * 0.2, 0.9 + R() * 0.2, 0.9 + R() * 0.2);
  const top = 0x6e3a28;
  const low = 0xc79a72;
  const tip = 0x2a1a16;
  const root = new THREE.Group();
  const torso = group(root, 0, 0.2, 0);
  // 등딱지: 앞이 넓은 부채꼴, 가장자리 가시, 위장 자국 골
  torso.add(mesh(once('crab-body', () => {
    const p = [E(0.29, 0.085, 0.2, [0, 0.02, 0.01], top), E(0.2, 0.075, 0.2, [0, 0.035, -0.04], top), E(0.24, 0.07, 0.16, [0, -0.03, 0], low), E(0.12, 0.05, 0.09, [0, 0.07, 0.04], top)];
    for (const s of [-1, 1]) {
      for (let i = 0; i < 7; i++) { const a = 0.32 + i * 0.17; const c = [s * Math.sin(a) * 0.275, 0.015, 0.02 + Math.cos(a) * 0.185]; p.push(K(c, [c[0] * 1.1, 0.02, c[2] + 0.022], 0.018, 0.003, top, { k: 0.02 })); }
      p.push(E(0.08, 0.035, 0.07, [s * 0.13, 0.075, -0.02], top), E(0.03, 0.03, 0.05, [s * 0.07, 0.035, 0.19], tip, { sub: true, k: 0.02 }));
    }
    for (let i = 0; i < 4; i++) p.push(K([-0.05 + i * 0.034, -0.02, 0.19], [-0.05 + i * 0.034, -0.045, 0.185], 0.017, 0.013, low, { k: 0.008 }));
    return sculpt(p, { res: 0.0085, k: 0.05, bump: (x, y, z) => {
      const groove = Math.exp(-(((Math.abs(x) - 0.075 - z * z * 1.2) / 0.012) ** 2)) * 0.007 * (y > 0.03 ? 1 : 0);
      return (noise3(x * 45, y * 45, z * 45) - 0.5) * 0.006 - groove;
    } });
  }), m));
  const eyeM = new THREE.MeshPhysicalMaterial({ color: 0x0a0808, roughness: 0.12, clearcoat: 1 });
  for (const s of [-1, 1]) {
    torso.add(mesh(once('crab-stalk' + s, () => sculpt([K([s * 0.07, 0.03, 0.175], [s * 0.085, 0.085, 0.2], 0.013, 0.012, top)], { res: 0.006, k: 0.02 })), m));
    const e = mesh(once('crab-eye', () => new THREE.SphereGeometry(0.018, 16, 12)), eyeM);
    e.position.set(s * 0.086, 0.095, 0.203);
    torso.add(e);
  }
  // 걷는 다리: 세 마디(넓적한 넓적마디·정강마디·뾰족한 발끝)
  const legs = [];
  for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) {
    const g = group(torso, sx * 0.22, -0.02, 0.1 - i * 0.075);
    g.rotation.z = sx * 0.12;
    g.rotation.y = sx * (-0.45 + i * 0.3);
    g.add(mesh(once(`crab-leg${sx}`, () => sculpt([
      K([0, 0, 0], [sx * 0.05, 0.015, 0], 0.024, 0.026, low),
      E(0.085, 0.036, 0.02, [sx * 0.12, 0.06, 0], top, { rz: sx * 0.62 }),
      E(0.07, 0.025, 0.017, [sx * 0.235, 0.045, 0], top, { rz: sx * -0.95 }),
      K([sx * 0.262, -0.01, 0], [sx * 0.3, -0.185, 0], 0.016, 0.003, tip),
    ], { res: 0.008, k: 0.025 })), m));
    legs.push({ g, ph: i * 1.7 + (sx > 0 ? Math.PI : 0), side: true });
  }
  const head = group(torso, 0, 0, 0.22);
  const claws = [];
  for (const sx of [-1, 1]) {
    const g = group(head, sx * 0.12, 0, 0);
    const big = sx > 0 ? 1.12 : 0.92;
    g.add(mesh(once('crab-claw' + sx, () => {
      const s = big;
      const p = [
        K([sx * 0.02, -0.01, -0.04], [sx * 0.11, 0.015, 0.03], 0.03, 0.038, top), E(0.042, 0.04, 0.05, [sx * 0.13, 0.02, 0.06], top),
        E(0.055 * s, 0.062 * s, 0.09 * s, [sx * 0.1, 0.03, 0.14], top, { ry: -sx * 0.5 }),
        K([sx * 0.08, 0.055, 0.2], [sx * 0.0, 0.05, 0.3], 0.03 * s, 0.007, 0xb06a48, { k: 0.03 }), K([sx * 0.0, 0.05, 0.3], [sx * -0.02, 0.035, 0.315], 0.008, 0.004, tip, { k: 0.015 }),
        K([sx * 0.07, 0.0, 0.2], [sx * -0.005, 0.012, 0.295], 0.027 * s, 0.007, 0xb06a48, { k: 0.014 }),
      ];
      for (let i = 0; i < 4; i++) { const t = i / 4; p.push(E(0.007, 0.009, 0.007, [sx * (0.065 - t * 0.06), 0.03, 0.215 + t * 0.075], low, { k: 0.008 })); }
      return sculpt(p, { res: 0.007, k: 0.03, bump: (x, y, z) => Math.max(0, noise3(x * 70, y * 70, z * 70) - 0.62) * 0.014 });
    }), m));
    claws.push({ g, sx });
  }
  return { m, root, torso, legs, neck: null, head, tail: null, claws, R };
}

// ── 돌 해태 ─────────────────────────────────────────
// 화강암을 쪼아 만든 석상: 정 자국·검은 알갱이·빗물 얼룩·이끼
const stoneMat = () => detail({ roughness: 0.93 }, 'stone1', `
  float f = rbF(vRP * 9.0), g = rbN(vRP * 150.0), pit = smoothstep(0.62, 0.9, rbN(vRP * 58.0));
  h = (f * 0.012 + g * 0.0016 - pit * 0.0035) * lod;
  float ck = abs(rbF(vRP * 3.1 + 4.0) - 0.5);
  float crack = (1.0 - smoothstep(0.0, 0.007, ck)) * smoothstep(0.52, 0.66, rbN(vRP * 2.2 + 11.0));
  h -= crack * 0.004 * lod;
  col *= 0.66 + 0.6 * f;
  col = mix(col, vec3(0.1, 0.1, 0.105), smoothstep(0.7, 0.82, rbN(vRP * 190.0 + 3.0)) * 0.55 * lod);
  col = mix(col, vec3(0.7, 0.67, 0.62), smoothstep(0.72, 0.84, rbN(vRP * 165.0 + 17.0)) * 0.35 * lod);
  col *= 1.0 - 0.5 * crack * (0.4 + 0.6 * lod);
  float rain = rbN(vec3(vRP.x * 14.0, vRP.y * 1.6, vRP.z * 14.0));
  col *= 1.0 - 0.32 * smoothstep(0.52, 0.85, rain) * (1.0 - abs(vRN.y));
  float moss = smoothstep(0.42, 0.68, f * 0.55 + vRN.y * 0.42 + rbN(vRP * 5.0) * 0.18);
  float tuft = rbN(vRP * 260.0);
  col = mix(col, mix(vec3(0.045, 0.06, 0.018), vec3(0.15, 0.17, 0.05), tuft), moss * 0.85);
  h += moss * (0.004 + tuft * 0.004) * lod;`);
// 파수꾼 셋(v3.92): 같은 석상 몸이지만 돌이 다르다. uHeat(0 잠듦 ~ 1 깨어남)이 금 속의 빛을 키우고, 쓰러지면 식는다.
// 갈라진 판: 가장 가까운 점과 둘째 점까지의 거리 차로 금을 낸다
const CELL = `
  vec3 cq = vRP * CELLS + (vec3(rbN(vRP * 9.0), rbN(vRP * 9.0 + 7.0), rbN(vRP * 9.0 + 13.0)) - 0.5) * 1.1;
  vec3 ci = floor(cq), cf = fract(cq);
  float d1 = 9.0, d2 = 9.0, cid = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 c = ci + o;
    float id = rbH(c + 3.0);
    vec3 r = o + vec3(id, rbH(c + 17.0), rbH(c + 31.0)) - cf;
    float dd = dot(r, r);
    if (dd < d1) { d2 = d1; d1 = dd; cid = id; } else if (dd < d2) d2 = dd;
  }
  float gap = sqrt(d2) - sqrt(d1);
  float brk = smoothstep(0.4, 0.62, rbN(vRP * 3.7 + 21.0) * 0.7 + rbN(vRP * 13.0 + 6.0) * 0.3); // 금이 끊기는 자리`;
const GUARD = {
  // 불: 식어 굳은 현무암 판, 벌어진 틈으로 용암이 비친다. 배와 가슴, 다리 안쪽일수록 뜨겁다
  fire: [0, 5.2, `
  float f = rbF(vRP * 11.0), g = rbN(vRP * 160.0), pore = smoothstep(0.6, 0.85, rbN(vRP * 75.0));
  float wide = mix(0.035, 0.15, smoothstep(0.35, 0.72, rbN(vRP * 2.6 + 5.0) - vRN.y * 0.12));
  float open = 1.0 - smoothstep(wide * 0.35, wide, gap);
  float lit = mix(0.08, 1.0, brk);
  h = ((1.0 - open) * 0.012 + f * 0.012 - pore * 0.004 + g * 0.0012) * lod;
  col = mix(vec3(0.012, 0.011, 0.011), vec3(0.052, 0.046, 0.045), f * 0.75 + cid * 0.35);
  col = mix(col, vec3(0.075, 0.034, 0.024), smoothstep(0.55, 0.75, rbN(vRP * 7.0 + 2.0)) * 0.4);
  col = mix(col, vec3(0.13, 0.125, 0.12), smoothstep(0.35, 0.9, vRN.y) * smoothstep(0.42, 0.62, rbF(vRP * 14.0 + 9.0)) * 0.6 * (1.0 - open));
  float flow = rbN(vRP * 6.0 - vec3(0.0, uTime * 0.09, uTime * 0.05));
  float deep = 1.0 - smoothstep(0.0, wide * 0.5, gap);
  float hot = lit * open * (0.35 + 0.65 * flow) * (0.55 + 0.45 * deep);
  vec3 lava = mix(vec3(0.9, 0.055, 0.006), vec3(1.0, 0.3, 0.035), smoothstep(0.2, 0.55, hot));
  lava = mix(lava, vec3(1.0, 0.68, 0.24), smoothstep(0.6, 0.95, hot));
  float halo = (1.0 - smoothstep(0.0, wide + 0.12, gap)) * 0.12 * lit;
  gEm = (lava * hot * 4.2 + vec3(0.8, 0.09, 0.012) * halo) * uHeat;
  gRo = mix(1.0, 0.6, open);`],
  // 서리: 푸른 회색 바위에 얼음이 낀다. 위를 보는 면에는 눈, 금 속에는 푸른 얼음
  frost: [0, 4.2, `
  float f = rbF(vRP * 10.0), g = rbN(vRP * 170.0);
  float open = 1.0 - smoothstep(0.012, 0.012 + 0.07 * brk + 0.01, gap);
  float ice = smoothstep(0.42, 0.6, rbF(vRP * 4.5 + 3.0) + (0.5 - f) * 0.35 - vRN.y * 0.1);
  col = mix(vec3(0.12, 0.15, 0.18), vec3(0.33, 0.37, 0.41), f);
  vec3 iceC = mix(vec3(0.16, 0.34, 0.44), vec3(0.5, 0.68, 0.76), rbF(vRP * 22.0 + 4.0));
  float frac = (1.0 - smoothstep(0.0, 0.03, abs(rbF(vRP * 13.0 + 8.0) - 0.5))) * ice;
  col = mix(col, iceC, ice * 0.8) + frac * 0.22;
  float snow = smoothstep(0.3, 0.62, vRN.y + (rbF(vRP * 12.0 + 1.0) - 0.5) * 0.9);
  col = mix(col, vec3(0.8, 0.85, 0.9), snow);
  h = (f * 0.012 * (1.0 - ice * 0.8) - open * 0.012 + g * 0.0012 * (1.0 - ice) + snow * (0.008 + g * 0.0025)) * lod;
  gRo = mix(mix(1.0, 0.16, ice), 0.85, snow);
  gEm = vec3(0.1, 0.5, 0.85) * open * (1.0 - snow) * (0.35 + 0.65 * rbN(vRP * 7.0 + uTime * 0.12)) * brk * 0.75 * uHeat + iceC * 0.035 * ice;`],
  // 심장 문: 검푸른 점판암. 금을 따라 번개가 달린다
  storm: [0, 4.6, `
  float f = rbF(vRP * 10.0), g = rbN(vRP * 160.0);
  float lay = rbN(vec3(vRP.x * 5.0, vRP.y * 34.0, vRP.z * 5.0));
  float open = 1.0 - smoothstep(0.006, 0.016 + 0.03 * brk, gap);
  h = (f * 0.012 + lay * 0.006 - open * 0.014 + g * 0.0013) * lod;
  col = mix(vec3(0.055, 0.055, 0.062), vec3(0.2, 0.2, 0.22), f * 0.7 + lay * 0.25);
  col = mix(col, vec3(0.34, 0.35, 0.4), smoothstep(0.66, 0.8, lay) * 0.35);
  col = mix(col, vec3(0.06, 0.12, 0.11), smoothstep(0.5, 0.75, rbN(vRP * 6.0 + 4.0)) * smoothstep(0.1, 0.8, vRN.y) * 0.6);
  float run = pow(rbN(vRP * 2.3 - vec3(uTime * 0.5, uTime * 0.8, uTime * 0.35)), 3.0) * 4.0;
  gEm = mix(vec3(0.16, 0.22, 1.0), vec3(0.42, 0.62, 1.0), clamp(run - 0.6, 0.0, 1.0)) * open * (0.12 + 0.88 * brk) * (0.25 + min(run, 1.3)) * 1.9 * uHeat;
  gRo = 0.85;`],
};
const guardMat = (kind) => {
  const heat = { value: 1 };
  const m = detail({ roughness: 0.92 }, 'guard-' + kind, CELL.replace('CELLS', GUARD[kind][1].toFixed(1)) + GUARD[kind][2], { uniforms: { uTime: G.uTime, uHeat: heat } });
  m.userData.heat = heat;
  return m;
};
// 등줄기에 돋은 것: 불은 뾰족한 현무암 날, 서리와 문은 수정. [재질, 줄 수, 크기]
const SPINE = {
  fire: () => new THREE.MeshStandardMaterial({ color: 0x1c1817, roughness: 0.55 }),
  frost: () => crystalMaterial({ deep: 0x2a6c92, light: 0xd8f2ff, glow: 0.42, breath: 0.05 }),
  storm: () => crystalMaterial({ deep: 0x2c3c74, light: 0xb4c2ee, glow: 0.6 }),
};
function guardSpikes(kind, seed) {
  const list = { body: [], neck: [], tail: [] };
  const R = rng(seed);
  const m4 = new THREE.Matrix4();
  const put = (part, x, y, z, r, h, rx, rz) => {
    const g = crystalGeo(r, h, R, 0.8 + R() * 0.4);
    if (kind === 'fire') g.applyMatrix4(m4.makeScale(1, 1, 0.8)).computeVertexNormals();
    g.applyMatrix4(m4.makeRotationFromEuler(new THREE.Euler(rx, 0, rz))).translate(x, y, z);
    list[part].push(g);
  };
  // 등: 엉덩이에서 어깨로 갈수록 크다. 가운데 줄과 옆 두 줄
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    const z = 0.44 - i * 0.115;
    const y = 0.36 - Math.max(0, t - 0.55) * 0.12;
    const k = 1 - Math.abs(t - 0.3) * 0.75;
    put('body', (R() - 0.5) * 0.05, y, z, 0.045 * k + 0.012, (0.3 + R() * 0.16) * k, -0.55 - R() * 0.25, (R() - 0.5) * 0.3);
    for (const s of [-1, 1]) if (R() < 0.8) put('body', s * (0.14 + R() * 0.07), y - 0.06, z + R() * 0.06, 0.03 * k + 0.01, (0.15 + R() * 0.15) * k, -0.5 - R() * 0.3, -s * (0.45 + R() * 0.35));
  }
  // 어깨 뭉치
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) put('body', s * (0.3 + R() * 0.06), 0.16 + R() * 0.14, 0.42 + (R() - 0.5) * 0.26, 0.028 + R() * 0.02, 0.14 + R() * 0.18, -0.35 - R() * 0.4, -s * (0.75 + R() * 0.5));
  for (let i = 0; i < 5; i++) put('tail', (R() - 0.5) * 0.08, 0.3 + i * 0.05, -0.13 - i * 0.02, 0.022, 0.12 + R() * 0.12, -1.0 + i * 0.2, (R() - 0.5) * 0.9);
  return Object.fromEntries(Object.entries(list).map(([k, v]) => [k, v.length ? mergeGeometries(v) : null]));
}
// 불 파수꾼의 갈기 불길 자리 [부위, x, y, z, 크기]
const MANE = [['neck', 0, 0.24, 0.0, 0.72], ['neck', 0.2, 0.14, 0.0, 0.56], ['neck', -0.2, 0.14, 0.0, 0.56], ['body', 0, 0.38, 0.42, 0.78], ['body', 0.17, 0.33, 0.3, 0.56], ['body', -0.17, 0.33, 0.3, 0.56], ['body', 0, 0.36, 0.1, 0.52], ['body', 0, 0.34, -0.25, 0.4], ['tail', 0, 0.5, -0.17, 0.46]];
// 소라 모양으로 말린 곱슬 갈기 한 뭉치: 가운데가 솟은 나선
function curl(p, at, r, out, color) {
  const n = new V3(...out).normalize();
  const u = new V3(0, 1, 0).cross(n);
  if (u.lengthSq() < 0.01) u.set(1, 0, 0);
  u.normalize();
  const v = new V3().crossVectors(n, u);
  let last = null;
  for (let i = 0; i <= 11; i++) {
    const t = i / 11;
    const a = t * Math.PI * 3.6;
    const q = new V3(...at).addScaledVector(u, Math.cos(a) * r * (1 - t * 0.86)).addScaledVector(v, Math.sin(a) * r * (1 - t * 0.86)).addScaledVector(n, r * (0.1 + 0.75 * t));
    if (last) p.push(K(last.toArray(), q.toArray(), r * 0.27, r * 0.25, color, { k: r * 0.14 }));
    last = q;
  }
}
// kind: stone 돌 해태 / fire·frost·storm 파수꾼(몸은 같고 돌과 등이 다르다)
export function realHaetae(seed, kind = 'stone') {
  const R0 = rng(seed);
  const S = 0x9a968c;
  const D = 0x76736b;
  const W = 0xb4afa3;
  const m = kind === 'stone' ? stoneMat() : guardMat(kind);
  const L = 1.5;
  const R = 0.42;
  const legLen = 0.75;
  const H = legLen + 0.2 * R;
  const root = new THREE.Group();
  const torso = group(root, 0, H, 0);
  torso.add(mesh(once('ht-body', () => {
    const p = [
      E(0.37, 0.36, 0.62, [0, 0, 0], S), E(0.44, 0.45, 0.4, [0, 0.05, 0.4], S), E(0.39, 0.38, 0.36, [0, 0.01, -0.44], S), E(0.27, 0.16, 0.5, [0, -0.24, 0], W),
      E(0.2, 0.24, 0.14, [0, 0.0, 0.76], W), E(0.17, 0.2, 0.05, [0, 0, 0.9], D, { k: 0.02 }), E(0.115, 0.145, 0.09, [0, 0, 0.93], D, { sub: true, k: 0.015 }),
    ];
    for (const s of [-1, 1]) p.push(E(0.17, 0.3, 0.24, [s * 0.28, -0.06, 0.5], S), E(0.18, 0.31, 0.27, [s * 0.25, -0.05, -0.5], S), E(0.05, 0.2, 0.3, [s * 0.36, 0.0, 0.02], S));
    for (let i = 0; i < 9; i++) p.push(E(0.07, 0.075, 0.075, [0, 0.4 - Math.abs(i - 3) * 0.008, 0.5 - i * 0.14], D, { k: 0.025, rx: -0.5 }));
    for (let r = 0; r < 2; r++) for (let i = 0; i < 9; i++) {
      const a = -Math.PI * 0.86 + ((i + r * 0.5) / 8.5) * Math.PI * 1.72;
      const o = [Math.sin(a), Math.cos(a) * 0.9, 0.25];
      curl(p, [Math.sin(a) * (0.42 - r * 0.03), Math.cos(a) * 0.42 + 0.07, 0.62 - r * 0.16], 0.1, o, S);
    }
    // 옆구리 비늘: 겹친 기와처럼
    return sculpt(p, { res: 0.0155, k: 0.09, bump: (x, y, z) => {
      const side = Math.min(1, Math.max(0, (Math.abs(x) - 0.2) * 9)) * Math.min(1, Math.max(0, (0.36 - z) * 9)) * Math.min(1, Math.max(0, (y + 0.2) * 7));
      const a = Math.atan2(y, Math.abs(x)) * 5.2;
      const row = Math.floor(z * 8.5);
      const fz = z * 8.5 - row;
      const fa = ((a + (row & 1) * 0.5) % 1 + 1) % 1 - 0.5;
      return side * (0.016 * (1 - fz) * (1 - 2.4 * fa * fa) - 0.004) + (noise3(x * 16, y * 16, z * 16) - 0.5) * 0.012;
    } });
  }), m));
  const legs = [];
  for (const [sx, sz, ph] of [[-1, 1, 0], [1, 1, Math.PI], [-1, -1, Math.PI], [1, -1, 0]]) {
    const g = group(torso, sx * R * 0.6, -R * 0.2, sz * L * 0.36);
    const l1 = legLen * 0.55;
    const l2 = legLen * 0.45;
    g.add(mesh(once(`ht-thigh${sz}`, () => sculpt([E(0.19, 0.24, 0.23, [0, -0.02, 0], S), K([0, -0.05, 0], [0, -l1, 0.01], 0.17, 0.125, S), E(0.12, 0.1, 0.13, [0, -l1 + 0.02, 0.03], S)], { res: 0.018, k: 0.09, bump: (x, y, z) => (noise3(x * 16, y * 16, z * 16 + sz) - 0.5) * 0.012 })), m));
    const kn = group(g, 0, -l1, 0);
    kn.add(mesh(once('ht-foot', () => {
      const p = [E(0.13, 0.12, 0.13, [0, 0, 0.01], S), K([0, 0, 0], [0, -l2 + 0.08, 0], 0.118, 0.115, S), E(0.15, 0.085, 0.17, [0, -l2 + 0.05, 0.05], S)];
      for (let k = 0; k < 4; k++) {
        const x = (k - 1.5) * 0.072;
        const z = 0.18 - Math.abs(k - 1.5) * 0.018;
        p.push(E(0.042, 0.055, 0.075, [x, -l2 + 0.045, z], W, { k: 0.022 }), K([x, -l2 + 0.05, z + 0.06], [x, -l2 + 0.005, z + 0.105], 0.02, 0.006, D, { k: 0.012 }));
      }
      curl(p, [0.125, -0.06, -0.04], 0.055, [1, 0, -0.3], S);
      curl(p, [-0.125, -0.06, -0.04], 0.055, [-1, 0, -0.3], S);
      return sculpt(p, { res: 0.013, k: 0.06, bump: (x, y, z) => (noise3(x * 18, y * 18, z * 18) - 0.5) * 0.009 });
    }), m));
    legs.push({ g, kn, ph, front: sz > 0, sx, l1, l2, hip: H - R * 0.2 });
  }
  const neckUp = 0.5;
  const neck = group(torso, 0, R * 0.4, L * 0.42);
  neck.rotation.x = -neckUp;
  neck.add(mesh(once('ht-neck', () => {
    const p = [E(0.27, 0.29, 0.32, [0, 0, 0.06], S)];
    for (let i = 0; i < 9; i++) { const a = -Math.PI * 0.85 + (i / 8) * Math.PI * 1.7; curl(p, [Math.sin(a) * 0.27, Math.cos(a) * 0.28, 0.06], 0.09, [Math.sin(a), Math.cos(a), 0.2], S); }
    return sculpt(p, { res: 0.014, k: 0.06 });
  }), m));
  const head = group(neck, 0, 0, 0.3);
  head.rotation.x = neckUp * 0.8;
  head.add(mesh(once('ht-head', () => {
    const p = [
      E(0.28, 0.26, 0.26, [0, 0.01, 0], S), E(0.21, 0.125, 0.19, [0, -0.045, 0.22], S), E(0.12, 0.09, 0.1, [0, 0.03, 0.29], S),
      E(0.085, 0.055, 0.06, [0, 0.03, 0.4], W, { k: 0.03 }),
      // 벌린 입
      E(0.165, 0.05, 0.17, [0, -0.155, 0.32], 0x2c2a27, { sub: true, k: 0.025 }), E(0.175, 0.06, 0.18, [0, -0.225, 0.2], S, { k: 0.03 }), E(0.1, 0.022, 0.13, [0, -0.175, 0.24], 0x6a5a52, { k: 0.02 }),
      K([0, 0.22, 0.04], [0, 0.44, -0.08], 0.06, 0.018, D, { k: 0.05 }),
    ];
    for (const s of [-1, 1]) {
      p.push(
        E(0.035, 0.028, 0.03, [s * 0.04, 0.02, 0.45], 0x2c2a27, { sub: true, k: 0.012 }), E(0.04, 0.035, 0.04, [s * 0.075, 0.03, 0.39], S, { k: 0.02 }),
        // 부리부리한 눈: 두꺼운 눈꺼풀과 치켜 올라간 눈썹
        E(0.085, 0.07, 0.05, [s * 0.13, 0.075, 0.2], S, { k: 0.02 }), E(0.058, 0.046, 0.045, [s * 0.128, 0.07, 0.25], D, { sub: true, k: 0.01 }), E(0.05, 0.04, 0.035, [s * 0.126, 0.07, 0.215], W, { k: 0.004 }),
        K([s * 0.05, 0.12, 0.27], [s * 0.2, 0.18, 0.18], 0.032, 0.026, S, { k: 0.02 }), K([s * 0.2, 0.18, 0.18], [s * 0.255, 0.24, 0.1], 0.026, 0.008, S, { k: 0.02 }),
        E(0.1, 0.075, 0.09, [s * 0.15, -0.06, 0.2], S, { k: 0.05 }), K([s * 0.17, -0.12, 0.28], [s * 0.2, -0.2, 0.2], 0.026, 0.024, S, { k: 0.02 }),
        E(0.03, 0.09, 0.06, [s * 0.28, 0.12, -0.02], S, { rz: -s * 0.9, k: 0.03 }),
        K([s * 0.105, -0.12, 0.36], [s * 0.11, -0.215, 0.375], 0.021, 0.005, W, { k: 0.01 }), K([s * 0.085, -0.19, 0.34], [s * 0.088, -0.125, 0.352], 0.017, 0.005, W, { k: 0.01 }),
      );
    }
    for (let i = 0; i < 6; i++) p.push(E(0.014, 0.02, 0.012, [(i - 2.5) * 0.03, -0.125, 0.385 - Math.abs(i - 2.5) * 0.008], W, { k: 0.006 }));
    for (let r = 0; r < 2; r++) for (let i = 0; i < 12; i++) {
      const a = -Math.PI * 0.92 + ((i + r * 0.5) / 11.5) * Math.PI * 1.84;
      curl(p, [Math.sin(a) * (0.3 - r * 0.02), Math.cos(a) * 0.29 + 0.01, -0.05 - r * 0.12], 0.075, [Math.sin(a), Math.cos(a), 0.35 - r * 0.5], S);
    }
    return sculpt(p, { res: 0.0098, k: 0.045, bump: (x, y, z) => (noise3(x * 26, y * 26, z * 26) - 0.5) * 0.006 });
  }), m));
  const glow = new THREE.MeshBasicMaterial({ color: 0x2e3438 });
  const ball = once('ht-ball', () => new THREE.SphereGeometry(1, 20, 14));
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(ball, glow);
    e.position.set(s * 0.127, 0.068, 0.238);
    e.scale.set(0.022, 0.022, 0.014);
    head.add(e);
  }
  const gem = new THREE.Mesh(ball, glow);
  gem.position.set(0, 0, 0.885);
  gem.scale.set(0.085, 0.11, 0.045);
  torso.add(gem);
  const tail = group(torso, 0, R * 0.4, -L * 0.48);
  tail.add(mesh(once('ht-tail', () => {
    const p = [K([0, -0.02, 0], [0, 0.14, -0.13], 0.1, 0.085, S), K([0, 0.14, -0.13], [0, 0.36, -0.1], 0.085, 0.07, S), K([0, 0.36, -0.1], [0, 0.56, -0.2], 0.07, 0.02, S)];
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) curl(p, [s * (0.1 - i * 0.008), 0.06 + i * 0.07, -0.13 + Math.sin(i) * 0.03], 0.07 - i * 0.005, [s, 0.2, -0.3], S);
    return sculpt(p, { res: 0.013, k: 0.04 });
  }), m));
  root.scale.setScalar(1.45);
  const q = { m, root, torso, legs, neck, head, tail, glow, R: R0, L, H, rad: R, statue: true };
  if (kind === 'stone') return q;
  const at = { body: torso, neck, tail };
  const sm = SPINE[kind]();
  for (const [part, g] of Object.entries(once('ht-spikes-' + kind, () => guardSpikes(kind, 5)))) if (g) at[part].add(mesh(g, sm));
  q.heat = m.userData.heat;
  q.eye = { fire: [3.4, 1.0, 0.16], frost: [0.7, 1.9, 2.8], storm: [1.0, 1.3, 3.4] }[kind];
  if (kind === 'fire') q.mane = MANE.map(([part, x, y, z, s]) => { const o = group(at[part], x, y, z); o.userData.s = s; return o; });
  return q;
}

// ── 늪 이무기 ───────────────────────────────────────
// 몸통은 뼈 16개에 붙은 한 장짜리 겉면이라 굽이쳐도 마디가 갈라지지 않는다. 비늘은 몸 좌표(둘레·길이)로 판다
const SCALE = `
  vec2 q = vBody;
  float belly = smoothstep(0.30, 0.36, abs(q.x - 0.5));
  vec2 s = vec2(q.x * 44.0, q.y * 13.0);
  float row = floor(s.y);
  s.x += mod(row, 2.0) * 0.5;
  vec2 f = vec2(fract(s.x) - 0.5, fract(s.y));
  float edge = 1.0 - smoothstep(0.30, 0.52, length(vec2(f.x * 1.05, (f.y - 0.42) * 0.86)));
  float hs = edge * (1.0 - f.y * 0.55) + (1.0 - smoothstep(0.0, 0.07, abs(f.x))) * 0.22 * edge;
  float bf = fract(q.y * 7.0);
  float hb = smoothstep(0.0, 0.12, bf) * (1.0 - bf * 0.5);
  float id = rbH(vec3(floor(s.x), row, 3.0));
  float mott = rbF(vec3(q.x * 9.0, q.y * 3.2, 1.0));
  h = mix(hs * 0.010, hb * 0.013, belly) * lod + rbN(vRP * 120.0) * 0.0006 * lod;
  col *= mix((0.42 + 0.62 * hs) * (0.78 + 0.4 * id), 0.6 + 0.45 * hb, belly);
  float band = smoothstep(0.48, 0.6, mott);
  col = mix(col, col * vec3(0.42, 0.48, 0.4), band * (1.0 - belly));
  col = mix(col, col * vec3(1.5, 1.35, 0.75), smoothstep(0.3, 0.2, mott) * 0.7 * (1.0 - belly));
  gRo = mix(1.25, 0.72, max(hs, belly * hb)) + 0.3 * mott;`;
const scaleMat = () => detail({ roughness: 0.46, clearcoat: 0.45, clearcoatRoughness: 0.28 }, 'scale1', SCALE, { uv: true });
export function realImugi(seed) {
  const R0 = rng(seed);
  const m = scaleMat();
  const root = new THREE.Group();
  const torso = group(root, 0, 0, 0);
  const N = 16;
  const segs = [];
  const segZ = [];
  const segY = [];
  const rad = (k) => 0.5 * (1 - Math.max(0, k) * 0.82) * (0.8 + 0.2 * Math.min(1, Math.max(0, k * 7 + 0.4))) + 0.06;
  for (let i = 0; i < N; i++) {
    const b = new THREE.Bone();
    segZ.push(-i * 0.5);
    segY.push(rad(i / (N - 1)) * 0.71);
    b.position.set(0, segY[i], segZ[i]);
    torso.add(b);
    segs.push(b);
  }
  const geo = once('im-body', () => {
    const RN = 190;
    const AN = 56;
    const pos = [], nor = [], col = [], bod = [], si = [], sw = [], idx = [];
    const dark = new THREE.Color(0x5a6a3e), back = new THREE.Color(0x3a4629), pale = new THREE.Color(0xa89c66), c = new THREE.Color();
    for (let r = 0; r <= RN; r++) {
      const f = -0.7 + (r / RN) * (N - 1 + 1.75); // 마디 단위 자리
      const k = f / (N - 1);
      let R1 = rad(k);
      if (f > N - 1) R1 *= Math.max(0.02, 1 - (f - N + 1) / 1.06);
      const i0 = Math.max(0, Math.min(N - 2, Math.floor(f)));
      const w = Math.max(0, Math.min(1, f - i0));
      const y0 = segY[i0] + (segY[i0 + 1] - segY[i0]) * w;
      for (let a = 0; a <= AN; a++) {
        const u = a / AN;
        const t = (u - 0.5) * Math.PI * 2; // u 0.5 = 등, 0·1 = 배
        const ridge = Math.exp(-((t / 0.16) ** 2)) * 0.1 * (0.55 + 0.45 * Math.abs(Math.sin(f * Math.PI * 2.4)));
        const x = Math.sin(t) * R1;
        let y = Math.cos(t) * R1 * 0.88 * (1 + ridge * 1.6);
        if (y < -R1 * 0.62) y = -R1 * 0.62 + (y + R1 * 0.62) * 0.4; // 바닥에 눌린 배
        pos.push(x, y0 + y, -f * 0.5);
        nor.push(Math.sin(t), Math.cos(t), 0);
        const bl = THREE.MathUtils.smoothstep(Math.abs(u - 0.5), 0.29, 0.37);
        c.copy(back).lerp(dark, THREE.MathUtils.smoothstep(Math.abs(u - 0.5), 0.02, 0.2)).lerp(pale, bl);
        col.push(c.r, c.g, c.b);
        bod.push(u, f * 0.5 * (0.8 + k * 0.9));
        si.push(i0, i0 + 1, 0, 0);
        sw.push(1 - w, w, 0, 0);
        if (r < RN && a < AN) { const o = r * (AN + 1) + a; idx.push(o, o + AN + 1, o + 1, o + 1, o + AN + 1, o + AN + 2); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aBody', new THREE.Float32BufferAttribute(bod, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
  const body = new THREE.SkinnedMesh(geo, m);
  body.castShadow = body.receiveShadow = true;
  body.frustumCulled = false;
  torso.add(body);
  root.updateMatrixWorld(true);
  body.bind(new THREE.Skeleton(segs));
  // 머리: 악어와 뱀 사이. 벌어진 입, 이빨, 콧구멍, 눈두덩, 자라다 만 뿔, 수염
  const G = 0x37432a;
  const B = 0x202818;
  const Y = 0xa3965f;
  const bone = 0x8d8468;
  const head = group(torso, 0, 0.62, 0.55);
  const hg = once('im-head', () => {
    const p = [
      E(0.4, 0.29, 0.46, [0, 0.02, -0.12], G), E(0.31, 0.2, 0.36, [0, 0.04, 0.3], G), E(0.235, 0.13, 0.34, [0, 0.03, 0.66], G), E(0.2, 0.11, 0.13, [0, 0.055, 0.92], B),
      E(0.24, 0.05, 0.46, [0, -0.125, 0.66], 0x4a1f1c, { sub: true, k: 0.03 }), E(0.24, 0.085, 0.5, [0, -0.215, 0.5], Y, { k: 0.05 }), E(0.3, 0.15, 0.3, [0, -0.17, 0.05], Y), E(0.08, 0.025, 0.32, [0, -0.145, 0.6], 0x7a3a34, { k: 0.02 }),
    ];
    for (const s of [-1, 1]) {
      p.push(
        E(0.14, 0.15, 0.2, [s * 0.27, -0.03, 0.02], G), E(0.11, 0.075, 0.15, [s * 0.215, 0.2, 0.3], B, { k: 0.05, rz: -s * 0.35 }), E(0.068, 0.06, 0.07, [s * 0.285, 0.15, 0.345], B, { sub: true, k: 0.02 }),
        E(0.028, 0.02, 0.04, [s * 0.085, 0.15, 0.97], 0x0c0d0a, { sub: true, k: 0.02 }), E(0.05, 0.035, 0.06, [s * 0.085, 0.13, 0.93], B, { k: 0.03 }),
        K([s * 0.17, 0.22, 0.02], [s * 0.25, 0.42, -0.24], 0.06, 0.042, bone, { k: 0.04 }), K([s * 0.25, 0.42, -0.24], [s * 0.24, 0.47, -0.5], 0.042, 0.008, bone, { k: 0.02 }),
      );
      for (let i = 0; i < 9; i++) {
        const z = 0.32 + i * 0.075;
        const w = 0.235 - Math.max(0, i - 4) * 0.018;
        const l = i === 7 || i === 3 ? 0.12 : 0.065 + (i % 2) * 0.02;
        p.push(K([s * w, -0.06, z], [s * (w + 0.005), -0.06 - l, z + 0.01], 0.019, 0.003, 0xcfc4a0, { k: 0.008 }));
        if (i < 8) p.push(K([s * (w - 0.03), -0.18, z + 0.035], [s * (w - 0.03), -0.11, z + 0.035], 0.015, 0.003, 0xcfc4a0, { k: 0.008 }));
      }
      for (let i = 0; i < 5; i++) p.push(K([s * 0.33, 0.06 - i * 0.05, -0.18 - i * 0.02], [s * (0.47 - i * 0.02), 0.13 - i * 0.075, -0.42], 0.035, 0.006, B, { k: 0.03 }));
      // 수염: 굽이치며 가늘어진다
      let a = [s * 0.19, 0.0, 0.92];
      for (let i = 1; i <= 8; i++) { const b = [s * (0.19 + i * 0.065), -0.02 - Math.sin(i * 0.55) * 0.16, 0.92 + Math.sin(i * 0.5) * 0.12 - i * 0.03]; p.push(K(a, b, 0.02 - i * 0.0018, 0.018 - i * 0.0018, bone, { k: 0.015 })); a = b; }
    }
    const g = sculpt(p, { res: 0.0165, k: 0.09, bump: (x, y, z) => (noise3(x * 20, y * 20, z * 20) - 0.5) * 0.016 });
    const P = g.attributes.position;
    const b = new Float32Array(P.count * 2);
    for (let i = 0; i < P.count; i++) { b[i * 2] = Math.min(0.79, Math.max(0.21, 0.5 + Math.atan2(P.getX(i), P.getY(i) + 0.12) / (Math.PI * 2))); b[i * 2 + 1] = 2 - P.getZ(i) * 1.25; }
    g.setAttribute('aBody', new THREE.BufferAttribute(b, 2));
    return g;
  });
  head.add(mesh(hg, m));
  const eye = new THREE.MeshPhysicalMaterial({ color: 0xc99322, emissive: 0x6a3c06, emissiveIntensity: 0.7, roughness: 0.1, clearcoat: 1 });
  const slit = new THREE.MeshBasicMaterial({ color: 0x050403 });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(once('im-eye', () => new THREE.SphereGeometry(0.052, 24, 16)), eye);
    e.position.set(s * 0.262, 0.148, 0.342);
    const p = new THREE.Mesh(once('im-slit', () => new THREE.SphereGeometry(1, 12, 10)), slit);
    p.position.set(s * 0.036, 0.004, 0.026);
    p.scale.set(0.012, 0.034, 0.012);
    e.add(p);
    head.add(e);
  }
  root.scale.setScalar(1.3 + R0() * 0.05);
  return { m, root, torso, legs: [], neck: null, head, tail: null, segs, segZ, segY, R: R0, L: 3.2, serpent: true };
}

// ── 망령 ───────────────────────────────────────────
// 해진 수의와 두건, 속에 마른 해골. 자락은 구멍 나고 올이 풀려 허리 아래로 흩어진다
// 망령마다 다른 천(v3.95). rim(해진 가장자리)과 vein(올을 따라 난 금)에만 빛을 주고 천은 잿빛으로 둔다.
// 온몸을 푸르게 물들이면 낮에 멀리서 파란 덩어리로 보인다
const SHROUD = {
  mist: '',
  // 폭풍: 그을린 천에 번개가 달린다
  storm: `
    float run = pow(rbN(vRP * 2.6 - vec3(uTime * 0.6, uTime * 0.9, uTime * 0.4)), 3.0) * 4.0;
    col = mix(col, vec3(0.03, 0.032, 0.038), smoothstep(0.42, 0.62, rbF(vRP * 3.4 + 11.0)) * 0.6);
    gEm = mix(vec3(0.2, 0.27, 1.0), vec3(0.6, 0.75, 1.0), clamp(run - 0.6, 0.0, 1.0)) * vein * min(run, 1.6) * 1.5 + vec3(0.12, 0.17, 0.6) * rim * 0.35;`,
  // 달무리: 젖은 명주. 은빛 물결이 위로 흐른다
  moon: `
    float wave = pow(0.5 + 0.5 * sin(vRP.y * 9.0 - uTime * 0.9 + rbF(vRP * 4.0) * 6.0), 6.0);
    gRo = 0.55;
    gEm = vec3(0.4, 0.5, 0.6) * (wave * 0.12 + rim * 0.4 + vein * wave * 0.5);`,
  // 심장부: 영맥의 푸른 금이 천에 번졌다. 자락 끝부터 수정이 된다
  core: `
    float pulse = 0.55 + 0.45 * sin(uTime * 1.3 + vRP.y * 4.0);
    float ice = smoothstep(0.75, 0.2, hem);
    col = mix(col, vec3(0.16, 0.3, 0.38), ice * 0.6);
    gRo = mix(1.0, 0.35, ice);
    gEm = vec3(0.07, 0.42, 0.75) * (vein * pulse * 1.1 + rim * 0.55);`,
  // 여왕: 물에 불은 천에 진주와 거품
  queen: `
    vec3 pq = vRP * 26.0; vec3 pi = floor(pq);
    float pearl = step(0.86, rbH(pi + 5.0)) * (1.0 - smoothstep(0.2, 0.27, length(fract(pq) - 0.5)));
    col = mix(col * vec3(0.72, 0.95, 0.92), vec3(0.85, 0.83, 0.78), pearl);
    col = mix(col, vec3(0.75, 0.84, 0.86), rim * 0.7);
    h += pearl * 0.006;
    gRo = mix(0.42, 0.12, pearl);
    gEm = vec3(0.05, 0.3, 0.32) * (vein * 0.5 + rim * 0.25);`,
  // 등지기: 타다 남은 수의. 구멍 가장자리에 불씨가 산다
  keeper: `
    float live = smoothstep(0.35, 0.75, rbN(vRP * 5.0 - vec3(0.0, uTime * 0.25, 0.0)));
    col = mix(col, vec3(0.018, 0.015, 0.013), clamp(rim * 1.4 + smoothstep(0.5, 0.7, rbF(vRP * 4.0 + 2.0)) * 0.55, 0.0, 1.0));
    gEm = mix(vec3(0.85, 0.09, 0.01), vec3(1.0, 0.5, 0.12), live) * (rim * (0.35 + live) + vein * live * 0.45) * 1.5;`,
  // 여강: 물이끼가 앉고 진흙이 말랐다
  river: `
    col = mix(col, vec3(0.045, 0.075, 0.025), smoothstep(0.38, 0.56, rbF(vRP * vec3(6.0, 2.2, 6.0) + 5.0)) * 0.85);
    col = mix(col, vec3(0.13, 0.1, 0.07), smoothstep(0.7, 0.25, hem) * 0.6);
    gRo = 0.7;
    gEm = vec3(0.16, 0.3, 0.12) * rim * 0.12;`,
};
function shroudMat(kind = 'mist') {
  const m = detail({ roughness: 1, transparent: true, opacity: 0.8, side: THREE.DoubleSide, sheen: 0.4, sheenRoughness: 0.7, sheenColor: 0x9fb4c4 }, 'shroud2-' + kind, `
    float wv = sin(vRP.x * 900.0 + vRP.z * 500.0) * sin(vRP.y * 1000.0);
    float f = rbF(vRP * vec3(9.0, 3.0, 9.0));
    h = (wv * 0.0004 + rbN(vRP * vec3(60.0, 18.0, 60.0)) * 0.004) * lod;
    col *= 0.45 + 0.85 * f;
    col = mix(col, vec3(0.1, 0.09, 0.075), smoothstep(0.55, 0.75, rbF(vRP * 5.0 + 8.0)) * 0.5);
    float hem = diffuseColor.a;
    float hole = rbF(vRP * vec3(21.0, 7.0, 21.0) + 3.0);
    if (hole < (1.0 - hem) * 0.95 - 0.1) discard;
    if (rbN(vRP * 34.0 + 21.0) > 0.93) discard;
    float rim = (1.0 - smoothstep(0.0, 0.09, hole - (1.0 - hem) * 0.95 + 0.1)) * smoothstep(0.98, 0.6, hem);
    float vein = (1.0 - smoothstep(0.004, 0.022, abs(rbF(vRP * vec3(5.5, 2.4, 5.5) + 13.0) - 0.5))) * smoothstep(0.35, 0.6, rbN(vRP * 3.0 + 17.0));
    ${SHROUD[kind]}`, { uniforms: { uTime: G.uTime, uHeat: { value: 1 } } });
  return m;
}
const rgba = (g, fn) => {
  const c = g.attributes.color;
  const p = g.attributes.position;
  const a = new Float32Array(c.count * 4);
  for (let i = 0; i < c.count; i++) a.set([c.getX(i), c.getY(i), c.getZ(i), fn(p.getY(i))], i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(a, 4));
  return g;
};
// 천 통: 둘레로 주름이 지고 아래로 갈수록 벌어진다. prof(t) → [반지름 x, 반지름 z, y]
function drape(prof, { rows = 44, cols = 96, folds = 9, deep = 0.12, seed = 0, color = 0x8d99a2, dark = 0x3e474f, fade = () => 1 }) {
  const pos = [], col = [], idx = [];
  const A = new THREE.Color(color);
  const B = new THREE.Color(dark);
  const c = new THREE.Color();
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const [rx, rz, y] = prof(t);
    for (let k = 0; k <= cols; k++) {
      const a = (k / cols) * Math.PI * 2;
      const n = noise3(Math.cos(a) * 2 + seed, Math.sin(a) * 2, t * 2.2 + seed);
      const w = Math.sin(a * folds + n * 5 + seed) * 0.6 + Math.sin(a * (folds * 2 + 1) + n * 7) * 0.4;
      const s = 1 + w * deep * Math.min(1, t * 2.2);
      const hem = t > 0.8 ? (noise3(a * 3.3, seed, 1) - 0.5) * 0.3 * (t - 0.8) * 5 : 0;
      pos.push(Math.sin(a) * rx * s, y + hem, Math.cos(a) * rz * s);
      c.copy(B).lerp(A, Math.min(1, Math.max(0, 0.55 + w * 0.45)));
      col.push(c.r, c.g, c.b, fade(t));
      if (r < rows && k < cols) { const o = r * (cols + 1) + k; idx.push(o, o + cols + 1, o + 1, o + 1, o + cols + 1, o + cols + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const lerp = THREE.MathUtils.lerp;
export function realWraith(seed, kind = 'mist') {
  const R = rng(seed);
  const m = shroudMat(kind);
  const root = new THREE.Group();
  const torso = group(root, 0, 1.05, 0);
  const cloth = (g) => new THREE.Mesh(g, m);
  torso.add(cloth(once('wr-robe', () => drape((t) => [lerp(0.2, 0.3, Math.min(1, t * 6)) * (t < 0.2 ? 1 : 1 - (t - 0.2) * 0.22) + t * 0.05, lerp(0.13, 0.2, Math.min(1, t * 6)) + t * 0.04, 0.24 - t * 1.42], { rows: 60, folds: 11, deep: 0.17, fade: (t) => 1 - THREE.MathUtils.smoothstep(t, 0.5, 1) * 0.95 }))));
  torso.add(cloth(once('wr-cape', () => drape((t) => [0.14 + Math.sqrt(t) * 0.25, 0.12 + Math.sqrt(t) * 0.16, 0.3 - t * 0.5], { rows: 26, folds: 8, deep: 0.14, seed: 4, color: 0x9aa6ae, fade: (t) => 1 - THREE.MathUtils.smoothstep(t, 0.7, 1) * 0.6 }))));
  const head = group(torso, 0, 0.4, 0.03);
  // 두건: 앞이 트인 껍데기. 겉은 천, 속은 어둡다
  head.add(cloth(once('wr-hood', () => {
    const g = sculpt([
      E(0.185, 0.225, 0.21, [0, 0.0, -0.02], 0x8a959d), E(0.1, 0.12, 0.14, [0, 0.13, -0.14], 0x6c767e), E(0.19, 0.1, 0.17, [0, -0.19, -0.02], 0x7c878f), K([-0.12, 0.13, 0.12], [0.12, 0.13, 0.12], 0.05, 0.05, 0x97a2aa),
      E(0.125, 0.175, 0.24, [0, -0.02, 0.17], 0x15181b, { sub: true, k: 0.03 }),
    ], { res: 0.0095, k: 0.07, bump: (x, y, z) => Math.sin(Math.atan2(x, y + 0.3) * 26 + noise3(x * 9, y * 9, z * 9) * 6) * 0.007 });
    return rgba(g, () => 1);
  })));
  const boneM = detail({ roughness: 0.75 }, 'bone1', `
    float f = rbF(vRP * 38.0), g = rbN(vRP * 260.0);
    h = (f * 0.004 - smoothstep(0.7, 0.95, g) * 0.0012) * lod;
    col *= 0.45 + 0.8 * f;`);
  const face = new THREE.Group();
  head.add(face);
  face.add(new THREE.Mesh(once('wr-skull', () => {
    const b = 0x8b8674;
    const d = 0x0b0b0b;
    const p = [E(0.098, 0.115, 0.11, [0, 0.03, 0.03], b), E(0.07, 0.05, 0.05, [0, -0.045, 0.1], b), E(0.058, 0.035, 0.05, [0, -0.105, 0.085], b), E(0.016, 0.026, 0.03, [0, -0.02, 0.142], d, { sub: true, k: 0.01 })];
    for (const s of [-1, 1]) p.push(E(0.034, 0.029, 0.05, [s * 0.042, 0.022, 0.135], d, { sub: true, k: 0.014 }), K([s * 0.05, -0.022, 0.12], [s * 0.095, -0.005, 0.05], 0.013, 0.012, b, { k: 0.015 }), K([s * 0.015, 0.055, 0.138], [s * 0.08, 0.05, 0.105], 0.014, 0.012, b, { k: 0.016 }), E(0.03, 0.05, 0.05, [s * 0.085, -0.065, 0.085], d, { sub: true, k: 0.02 }));
    for (let i = 0; i < 8; i++) for (const y of [-0.074, -0.091]) p.push(E(0.0062, 0.0095, 0.008, [(i - 3.5) * 0.0125, y, 0.141 - Math.abs(i - 3.5) ** 2 * 0.0018], 0xa8a084, { k: 0.003 }));
    return sculpt(p, { res: 0.0052, k: 0.025, pad: 0.03, paint: (c, x, y, z) => { const e = Math.min(Math.hypot((Math.abs(x) - 0.042) / 0.034, (y - 0.022) / 0.03), Math.hypot(x / 0.016, (y + 0.02) / 0.026)); if (e < 1.05 && z < 0.13) c[0] = c[1] = c[2] = 0.01; } });
  }), boneM));
  const glow = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 1 });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(once('wr-eye', () => new THREE.SphereGeometry(0.0085, 12, 10)), glow);
    e.position.set(s * 0.042, 0.022, 0.108);
    head.add(e);
  }
  const arms = [];
  for (const sx of [-1, 1]) {
    const g = group(torso, sx * 0.27, 0.12, 0.02);
    g.add(cloth(once('wr-arm', () => drape((t) => { const o = Math.sqrt(Math.min(1, t * 5)); return [o * lerp(0.085, 0.1, t), o * lerp(0.09, 0.1, t), 0.1 - t * 0.54]; }, { rows: 22, cols: 48, folds: 6, deep: 0.14, seed: 2 }))));
    const kn = group(g, 0, -0.4, 0);
    kn.add(cloth(once('wr-sleeve', () => drape((t) => [lerp(0.09, 0.155, t), lerp(0.09, 0.17, t), 0.05 - t * 0.44], { rows: 26, cols: 60, folds: 7, deep: 0.18, seed: 7, fade: (t) => 1 - THREE.MathUtils.smoothstep(t, 0.6, 1) * 0.8 }))));
    kn.add(new THREE.Mesh(once('wr-hand', () => {
      const b = 0x7d7864;
      const p = [K([0, -0.05, 0], [0, -0.28, 0], 0.018, 0.015, b), E(0.036, 0.045, 0.016, [0, -0.32, 0.004], b)];
      for (let k = 0; k < 5; k++) {
        const x = (k - 2) * 0.018;
        const th = k === 0;
        let a = [x, th ? -0.31 : -0.35, 0.004];
        for (let i = 0; i < 3; i++) { const l = (th ? 0.034 : 0.05) - i * 0.006; const e = [a[0] + (k - 2) * 0.007 * (th ? 2 : 1), a[1] - l * Math.cos(i * 0.35), a[2] + l * Math.sin(0.15 + i * 0.4)]; p.push(K(a, e, 0.0088 - i * 0.0012, i === 2 ? 0.002 : 0.0066 - i * 0.001, b, { k: 0.006 }), E(0.0098, 0.0098, 0.0098, a, b, { k: 0.006 })); a = e; }
      }
      return sculpt(p, { res: 0.0055, k: 0.014, pad: 0.03 });
    }), boneM));
    arms.push({ g, kn, sx });
  }
  const tail = group(torso, 0, -0.9, 0);
  tail.add(cloth(once('wr-tail', () => drape((t) => [0.2 - t * 0.06, 0.15 - t * 0.04, 0.35 - t * 0.75], { rows: 30, folds: 7, deep: 0.3, seed: 11, color: 0x6c7780, fade: (t) => 0.75 * (1 - t) }))));
  return { m, root, torso, legs: [], neck: null, head, tail, arms, glow, face, R, float: true, tele: 0.12, alpha: 0.8, emis: [0.1, 0.14, 0.18], L: 0.6 };
}

// ── 탈것 ───────────────────────────────────────────
const coatMat = () => detail({ roughness: 0.62, sheen: 0.35, sheenRoughness: 0.45, sheenColor: 0x8a7a66 }, 'coat1', `
  float st = rbN(vRP * vec3(420.0, 420.0, 90.0)), f = rbF(vRP * 5.0);
  h = st * 0.0009 * lod;
  col *= (0.8 + 0.36 * f) * mix(1.0, 0.82 + 0.34 * st, lod);
  gRo = 0.85 + 0.3 * st;`);
const maneMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide });
// 털 가닥 다발: roots [x,y,z] 자리에서 dir로 나와 아래로 처지는 가는 띠
function locks(R, n, at, { len, w = 0.006, color, down = [0, -1, 0], segs = 6 }) {
  const pos = [], nor = [], col = [], idx = [], si = [], sw = [];
  const c0 = new THREE.Color(color);
  const d = new V3(...down);
  for (let i = 0; i < n; i++) {
    const { p, dir, l = 1, skin } = at(i / n, R);
    const q = new V3(...p);
    const v = new V3(...dir).normalize();
    const L = len * l * (0.7 + 0.5 * R());
    const side = new V3(R() - 0.5, R() - 0.5, R() - 0.5).normalize();
    const k = 0.65 + R() * 0.7;
    const b0 = pos.length / 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const x = new V3().crossVectors(v, side).normalize();
      const ww = w * (1 - t * 0.85) * (0.7 + 0.6 * R());
      const nn = new V3().crossVectors(x, v).normalize();
      for (const g of [-1, 1]) { pos.push(q.x + x.x * ww * g, q.y + x.y * ww * g, q.z + x.z * ww * g); nor.push(nn.x, nn.y, nn.z); const e = k * (0.75 + 0.4 * t); col.push(c0.r * e, c0.g * e, c0.b * e); if (skin) { si.push(...skin[0]); sw.push(...skin[1]); } }
      if (s < segs) { const o = b0 + s * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
      q.addScaledVector(v, L / segs);
      v.lerp(d, 0.34).normalize();
      v.x += (R() - 0.5) * 0.12;
      v.z += (R() - 0.5) * 0.12;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  if (si.length) {
    g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  }
  g.setIndex(idx);
  return g;
}
// 살갗에서 털 뿌리를 고른다: ok(x,y,z)인 꼭짓점과 그 법선. 털은 뒤로 눕는다
function skinRoots(g, ok) {
  const P = g.attributes.position;
  const N = g.attributes.normal;
  const S = g.attributes.skinIndex;
  const W = g.attributes.skinWeight;
  const list = [];
  for (let i = 0; i < P.count; i++) if (ok(P.getX(i), P.getY(i), P.getZ(i))) list.push(i);
  return (t, r) => { const i = list[Math.floor(r() * list.length)]; return { p: [P.getX(i), P.getY(i), P.getZ(i)], dir: [N.getX(i) * 0.8, N.getY(i) * 0.6, N.getZ(i) * 0.6 - 0.6], l: 0.6 + r() * 0.6, skin: [S.array.slice(i * 4, i * 4 + 4), W.array.slice(i * 4, i * 4 + 4)] }; };
}
// 빚을 때는 흰 털(색은 재질 색으로 입힌다)과 검은 발굽·주둥이만 가른다
const W0 = 0xffffff;
const HOOF = 0x2a2420;
const RIDE = {
  pony: { L: 1.3, H: 0.95, R: 0.3, lr: 0.072, legLen: 0.82, headLen: 0.42, stout: 1.12 },
  horse: { L: 1.65, H: 1.25, R: 0.35, lr: 0.075, legLen: 1.08, headLen: 0.54, stout: 1 },
  storm: { L: 1.75, H: 1.32, R: 0.36, lr: 0.078, legLen: 1.14, headLen: 0.56, stout: 1 },
  goat: { L: 1.25, H: 0.95, R: 0.33, lr: 0.075, legLen: 0.8, headLen: 0.36, stout: 1.05, neckUp: 0.7, nl: 0.36, slim: 0.62 },
  mist_deer: { L: 1.45, H: 1.15, R: 0.3, lr: 0.058, legLen: 1.05, headLen: 0.4, stout: 0.88, neckUp: 0.95, nl: 0.68, slim: 0.56 },
};
export function realMount(look, seed, { coat, mane, glow = null }) {
  const d = RIDE[look];
  const { L, H, R, lr, legLen, headLen, stout } = d;
  const hoofed = !d.slim;
  const nk = d.slim || 1; // 목 굵기
  const nl = d.nl || headLen * 1.45;
  const neckUp = d.neckUp ?? 1.0;
  const l1 = legLen * 0.55;
  const l2 = legLen * 0.45;
  const hip = H - R * 0.2;
  const ext = Math.max(0.01, hip - legLen);
  const m = coatMat();
  m.color.set(coat);
  const root = new THREE.Group();
  const torso = group(root, 0, H, 0);
  const T = (k) => `mt-${look}-${k}`;
  const wob = (x, y, z) => (noise3(x * 9, y * 9, z * 9) - 0.5) * 0.012;
  // 몸통·다리·목을 한 덩어리로 빚어 뼈(그룹)에 묶는다. 따로 빚으면 어깨와 무릎이 인형 관절처럼 갈라져 보인다
  const sU = Math.sin(neckUp);
  const cU = Math.cos(neckUp);
  const N = (y, z) => [0, R * 0.35 + y * cU + z * sU, L * 0.45 - y * sU + z * cU]; // 목 좌표 → 몸통 좌표
  const legAt = [[-1, 1, 0], [1, 1, Math.PI], [-1, -1, Math.PI], [1, -1, 0]];
  const bodyGeo = once(T('body'), () => {
    const p = [
      E(R * 0.9 * stout, R * 0.96 * stout, L * 0.4, [0, -R * 0.02, 0], W0), E(R * 0.78, R * 0.94, R * 0.85, [0, -R * 0.02, L * 0.34], W0), E(R * 0.84, R * 0.95, R * 0.98, [0, R * 0.08, -L * 0.33], W0),
      E(R * 0.24, R * 0.3, L * 0.17, [0, R * 0.7, L * 0.24], W0), E(R * 0.16, R * 0.2, R * 0.3, [0, R * 0.42, -L * 0.33 - R * 0.8], W0),
      K(N(-R * 0.2, -0.16), N(-R * 0.05, nl * 0.86), R * 0.62 * nk, R * 0.3 * Math.sqrt(nk), W0), K(N(R * 0.2 * nk, -0.16), N(R * 0.14, nl * 0.84), R * 0.4 * nk, R * 0.2 * nk, W0), K(N(0, nl * 0.8), N(-R * 0.02, nl * 0.93), R * 0.28 * Math.sqrt(nk), R * 0.24, W0),
    ];
    for (const s of [-1, 1]) p.push(E(R * 0.34, R * 0.74, R * 0.46, [s * R * 0.48, -R * 0.1, L * 0.34], W0, { rx: 0.35 }), E(R * 0.4, R * 0.8, R * 0.62, [s * R * 0.44, -R * 0.12, -L * 0.35], W0, { rx: -0.3 }), E(R * 0.2, R * 0.22, R * 0.24, [s * R * 0.24, -R * 0.5, L * 0.44], W0), E(R * 0.16, R * 0.14, R * 0.3, [s * R * 0.5, R * 0.56, -L * 0.22], W0));
    const LOW = hoofed ? 0x8a7c70 : 0xb8a898;
    for (const [sx, sz] of legAt) {
      const back = sz < 0 ? 1 : 0;
      const at = (x, y, z) => [sx * R * 0.55 + x, -R * 0.2 + y, sz * L * 0.36 + z];
      const ky = -l1;
      const by = -l1 - l2 - ext;
      p.push(
        E(lr * (1.35 + back * 0.45), l1 * 0.42, lr * (1.8 + back * 0.8), at(0, -l1 * 0.2, 0), W0), K(at(0, -l1 * 0.25, 0), at(0, ky, back * -0.03), lr * (1.12 + back * 0.2), lr * 0.6, W0),
        E(lr * 0.66, lr * 1.0, lr * 0.74, at(0, ky, back * -0.03 + (1 - back) * 0.006), W0, { k: 0.03 }), K(at(0, ky, back * -0.03), at(0, by + 0.17, 0), lr * 0.5, lr * 0.4, LOW, { k: 0.03 }), K(at(0, ky - lr, -lr * 0.42 + back * -0.03), at(0, by + 0.17, -lr * 0.34), lr * 0.24, lr * 0.26, LOW, { k: 0.02 }),
        E(lr * 0.52, lr * 0.56, lr * 0.6, at(0, by + 0.15, 0), LOW, { k: 0.03 }), K(at(0, by + 0.14, 0), at(0, by + 0.075, lr * 0.42), lr * 0.42, lr * 0.52, LOW, { k: 0.03 }),
      );
      if (back) p.push(K(at(0, ky * 0.62, -lr * 0.9), at(0, ky + lr * 0.3, -0.03 - lr * 0.85), lr * 0.3, lr * 0.34, W0, { k: 0.05 }));
      if (hoofed) p.push(K(at(0, by + 0.07, lr * 0.5), at(0, by + 0.028, lr * 0.68), lr * 0.62, lr * 0.84, HOOF, { k: 0.01 }), E(lr * 2, 0.05, lr * 3, at(0, by - 0.05, 0), HOOF, { sub: true, k: 0.004 }));
      else for (const s of [-1, 1]) p.push(E(lr * 0.36, lr * 0.62, lr * 0.85, at(s * lr * 0.3, by + 0.04, lr * 0.5), HOOF, { k: 0.008, rx: 0.25 }));
    }
    return sculpt(p, { res: 0.0135, k: 0.085, bump: (x, y, z) => wob(x, y, z) + 0.004 * Math.sin(z * 60) * Math.max(0, 1 - Math.abs(z + 0.02) * 4) * Math.max(0, Math.min(1, (0.1 - y) * 6)) });
  });
  const legs = [];
  for (const [sx, sz, ph] of legAt) {
    const g = group(torso, sx * R * 0.55, -R * 0.2, sz * L * 0.36);
    const kn = group(g, 0, -l1, 0);
    legs.push({ g, kn, ph, front: sz > 0, sx, l1, l2, hip });
  }
  const neck = group(torso, 0, R * 0.35, L * 0.45);
  neck.rotation.x = -neckUp;
  // 뼈 번호: 0 몸통, 1~4 허벅지, 5~8 정강이, 9 목
  if (!bodyGeo.attributes.skinIndex) {
    const P = bodyGeo.attributes.position;
    const si = new Uint8Array(P.count * 4);
    const sw = new Float32Array(P.count * 4);
    const ss = THREE.MathUtils.smoothstep;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i);
      const y = P.getY(i);
      const z = P.getZ(i);
      const li = (z > 0 ? 0 : 2) + (x > 0 ? 1 : 0);
      const ly = -R * 0.2 - y; // 엉덩이·어깨에서 내려온 거리
      const wn = ss((y - R * 0.35) * sU + (z - L * 0.45) * cU, -0.12, 0.22) * (y > -R * 0.5 ? 1 : 0);
      const wl = (1 - wn) * ss(ly, -0.02, l1 * 0.5) * (1 - ss(Math.abs(z - (z > 0 ? 1 : -1) * L * 0.36), R * 0.55, R * 0.95));
      const wk = ss(ly, l1 - lr * 1.1, l1 + lr * 1.1);
      si.set([0, 1 + li, 5 + li, 9], i * 4);
      sw.set([1 - wn - wl, wl * (1 - wk), wl * wk, wn], i * 4);
    }
    bodyGeo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    bodyGeo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  }
  root.updateMatrixWorld(true);
  const skel = new THREE.Skeleton([torso, ...legs.map((l) => l.g), ...legs.map((l) => l.kn), neck]);
  const skinned = (geo, mat) => {
    const o = new THREE.SkinnedMesh(geo, mat);
    o.castShadow = o.receiveShadow = true;
    o.boundingSphere = new THREE.Sphere(new V3(0, 0, 0), L * 1.3 + 0.4);
    torso.add(o);
    o.updateMatrixWorld(true);
    o.bind(skel);
  };
  skinned(bodyGeo, m);
  const head = group(neck, 0, 0, d.slim ? nl * 0.84 : nl * 0.85);
  head.rotation.x = neckUp * 0.8 + 0.42; // 콧등이 비스듬히 아래로
  const q0 = hoofed ? R : R * 0.82; // 머리 굵기 자
  head.add(mesh(once(T('head'), () => {
    const h = headLen;
    const p = [
      E(q0 * 0.3, q0 * 0.33, h * 0.34, [0, 0.01, h * 0.06], W0), K([0, 0.0, h * 0.2], [0, -h * 0.1, h * 0.78], q0 * 0.3, q0 * 0.2, W0),
      E(q0 * 0.21, q0 * 0.22, q0 * 0.24, [0, -h * 0.13, h * 0.84], 0x6a5e54), E(q0 * 0.14, q0 * 0.1, q0 * 0.17, [0, -h * 0.16 - q0 * 0.17, h * 0.84], 0x5a5048, { k: 0.02 }),
      E(q0 * 0.3, 0.004, q0 * 0.3, [0, -h * 0.16 - q0 * 0.1, h * 0.95], 0x1a1412, { sub: true, k: 0.008, rx: 0.2 }),
    ];
    for (const s of [-1, 1]) p.push(
      E(q0 * 0.13, q0 * 0.32, h * 0.25, [s * q0 * 0.17, -q0 * 0.2, h * 0.12], W0, { k: 0.05 }), E(q0 * 0.1, q0 * 0.1, q0 * 0.14, [s * q0 * 0.25, q0 * 0.12, h * 0.24], W0, { k: 0.03 }), E(0.026, 0.021, 0.026, [s * q0 * 0.33, q0 * 0.095, h * 0.25], HOOF, { sub: true, k: 0.008 }),
      E(q0 * 0.045, q0 * 0.07, q0 * 0.06, [s * q0 * 0.17, -h * 0.145, h * 0.94], 0x120e0c, { sub: true, k: 0.02 }), K([s * q0 * 0.21, q0 * 0.02, h * 0.34], [s * q0 * 0.15, -q0 * 0.12, h * 0.62], q0 * 0.05, q0 * 0.025, W0, { k: 0.03 }),
      K([s * q0 * 0.2, q0 * 0.24, -0.02], [s * q0 * (hoofed ? 0.27 : 0.62), q0 * (hoofed ? 0.66 : 0.42), -0.02], q0 * 0.1, q0 * 0.025, W0, { k: 0.03 }), E(q0 * 0.045, q0 * 0.15, q0 * 0.05, [s * q0 * (hoofed ? 0.25 : 0.42), q0 * (hoofed ? 0.46 : 0.36), 0.025], 0x4a3a30, { sub: true, k: 0.012, rz: -s * (hoofed ? 0.15 : 1.0) }),
    );
    if (look === 'goat') for (const s of [-1, 1]) {
      let a = [s * q0 * 0.14, q0 * 0.26, 0.02];
      for (let i = 1; i <= 22; i++) { const t = i / 22; const w = t * 4.4; const r = 0.13 * (1 - t * 0.35); const b = [s * (q0 * 0.14 + t * 0.2), q0 * 0.26 + Math.sin(w) * r + 0.02, 0.02 - (1 - Math.cos(w)) * r]; p.push(K(a, b, 0.047 * (1 - t * 0.8) + (i % 2) * 0.005, 0.045 * (1 - t * 0.8), 0x8a7a5e, { k: 0.008 })); a = b; }
    }
    return sculpt(p, { res: 0.0088, k: 0.05, bump: (x, y, z) => (noise3(x * 30, y * 30, z * 30) - 0.5) * 0.003 });
  }), m));
  const eyeM = new THREE.MeshPhysicalMaterial({ color: 0x140c07, roughness: 0.08, clearcoat: 1 });
  for (const s of [-1, 1]) { const e = mesh(once('mt-eye', () => new THREE.SphereGeometry(0.0225, 18, 12)), eyeM); e.position.set(s * q0 * 0.285, q0 * 0.098, headLen * 0.25); head.add(e); }
  const tail = group(torso, 0, R * 0.3, -L * 0.5);
  const hairM = maneMat();
  const hair = (parent, key, make) => parent.add(mesh(once(`${T(key)}-${seed % 4}`, make), hairM));
  const fur = (key, make) => skinned(once(`${T(key)}-${seed % 4}`, make), hairM);
  const Rn = rng(seed + 7);
  if (hoofed) {
    hair(neck, 'mane', () => locks(Rn, 2000, (t, r) => ({ p: [(r() - 0.5) * 0.03, R * 0.44 - t * R * 0.13, -0.1 + t * (nl + 0.06)], dir: [r() > 0.12 ? 0.9 : -0.8, 0.5, 0.1], l: 0.75 + 0.5 * Math.sin(t * 3) }), { len: look === 'pony' ? 0.34 : 0.42, color: mane, down: [0.12, -Math.cos(neckUp), -Math.sin(neckUp)] }));
    hair(head, 'fore', () => locks(Rn, 130, (t, r) => ({ p: [(r() - 0.5) * 0.05, q0 * 0.33, 0.0 + r() * 0.03], dir: [(r() - 0.5) * 0.7, 0.5, 1] }), { len: 0.2, color: mane, down: [0, -0.45, 0.9] }));
    hair(tail, 'tail', () => locks(Rn, 1200, (t, r) => ({ p: [(r() - 0.5) * 0.05, (r() - 0.5) * 0.04, -r() * 0.08], dir: [(r() - 0.5) * 0.5, 0.15, -1], l: 0.75 + 0.4 * r() }), { len: legLen * 0.75, w: 0.007, color: mane, segs: 9 }));
    // 굴레: 콧등·볼·이마 가죽 끈
    const strap = new THREE.MeshStandardMaterial({ color: 0x3a2114, roughness: 0.55 });
    const ring = (z, y, rx, ry, tilt) => { const o = mesh(once(`${T('strap')}${z}`, () => { const pts = []; for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; pts.push(new V3(Math.sin(a) * rx, y + Math.cos(a) * ry, z + Math.cos(a) * tilt)); } return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 80, 0.0075, 6, true); }), strap); head.add(o); };
    ring(headLen * 0.6, -headLen * 0.085, q0 * 0.235, q0 * 0.235, 0.02);
    ring(headLen * 0.02, -q0 * 0.06, q0 * 0.335, q0 * 0.43, -0.02);
  } else if (look === 'goat') {
    fur('fleece', () => locks(Rn, 6500, skinRoots(bodyGeo, (x, y, z) => y > -R * 1.25 && y < R * 1.5 && !(y > R * 0.75 && Math.abs(z) < L * 0.2)), { len: 0.17, w: 0.0075, color: mane, segs: 5 }));
    hair(head, 'beard', () => locks(Rn, 160, (t, r) => ({ p: [(r() - 0.5) * 0.04, -headLen * 0.16 - q0 * 0.22, headLen * (0.62 + r() * 0.2)], dir: [(r() - 0.5) * 0.3, -1, 0] }), { len: 0.18, color: mane, down: [0, -0.8, -0.5] }));
    hair(tail, 'tail', () => locks(Rn, 160, (t, r) => ({ p: [(r() - 0.5) * 0.05, 0, 0], dir: [(r() - 0.5) * 0.5, 0.4, -1] }), { len: 0.16, color: mane }));
  } else {
    hair(tail, 'tail', () => locks(Rn, 220, (t, r) => ({ p: [(r() - 0.5) * 0.05, 0, 0], dir: [(r() - 0.5) * 0.6, 0.1, -1] }), { len: 0.2, color: 0xe8eef2 }));
    fur('ruff', () => locks(Rn, 1500, skinRoots(bodyGeo, (x, y, z) => z > L * 0.44 && y > -R * 0.3 && y < R * 0.35 + nl * 0.5), { len: 0.12, color: 0xb4c0ca, segs: 5 }));
    const ant = new THREE.Mesh(once('mt-antler', () => {
      const p = [];
      for (const s of [-1, 1]) {
        let a = [s * 0.05, 0.08, -0.02];
        for (let i = 1; i <= 8; i++) { const t = i / 8; const b = [s * (0.05 + Math.sin(t * 1.9) * 0.3), 0.08 + t * 0.62, -0.02 - Math.sin(t * 2.6) * 0.18]; p.push(K(a, b, 0.021 - t * 0.012, 0.02 - t * 0.013, W0, { k: 0.02 })); if (i === 2 || i === 4 || i === 6) p.push(K(b, [b[0] + s * 0.02, b[1] + 0.17, b[2] + 0.17 - i * 0.01], 0.013, 0.003, W0, { k: 0.025 })); a = b; }
      }
      return sculpt(p, { res: 0.0095, k: 0.02, pad: 0.03 });
    }), glow || m);
    head.add(ant);
  }
  return { m, root, torso, legs, neck, head, tail, R: rng(seed), L, H, rad: R, glow, hairM };
}
// 안장: 양털 깔개 위에 가죽 안장. 앞가지·뒷가지가 솟고 등자끈이 옆구리를 따라 늘어진다. 돌려주는 값은 몸통 기준 앉는 높이
export function realSaddle(q, fine) {
  const S = new THREE.Group();
  const r = q.rad;
  const top = r * 0.93;
  const k = `sd-${q.L.toFixed(2)}`;
  const leather = detail({ roughness: 0.5, clearcoat: 0.15, clearcoatRoughness: 0.5, vertexColors: false, color: fine ? 0x5a2019 : 0x4c2d18 }, 'saddle1', `
    float g = rbN(vRP * 240.0), f = rbF(vRP * 14.0);
    h = (g * 0.0009 + f * 0.0015) * lod; col *= 0.62 + 0.75 * f; gRo = 0.8 + 0.5 * f;`);
  const wool = detail({ roughness: 1, vertexColors: false, color: fine ? 0x2b4468 : 0x8d7f63 }, 'wool1', `
    float g = rbN(vRP * 170.0); h = g * 0.004 * lod; col *= 0.55 + 0.7 * g;`);
  const flap = (w, l, th, drop) => { const p = []; for (let i = -7; i <= 7; i++) { const a = (i / 7) * drop; p.push(E(w, th, l, [Math.sin(a) * r * 0.97, Math.cos(a) * r * 0.97 + 0.01, -0.01], W0, { rz: -a, k: 0.03 })); } return p; };
  S.add(mesh(once(k + 'pad', () => sculpt(flap(0.07, q.L * 0.2, 0.018, 1.25), { res: 0.013, k: 0.03 })), wool));
  S.add(mesh(once(k + 'seat', () => sculpt([...flap(0.06, q.L * 0.135, 0.024, 1.05).map((e) => ({ ...e, y: e.y + 0.012 })), E(r * 0.42, 0.045, q.L * 0.15, [0, top + 0.045, 0], W0), E(r * 0.2, 0.075, 0.035, [0, top + 0.1, q.L * 0.125], W0, { rx: 0.35 }), E(0.03, 0.03, 0.04, [0, top + 0.175, q.L * 0.14], W0), E(r * 0.42, 0.07, 0.035, [0, top + 0.09, -q.L * 0.135], W0, { rx: -0.45 })], { res: 0.011, k: 0.04 })), leather));
  const iron = new THREE.MeshStandardMaterial({ color: fine ? 0xb08a3a : 0x6a6a6a, metalness: 0.85, roughness: 0.38 });
  for (const s of [-1, 1]) {
    const y0 = top - r * 0.62;
    const y1 = top - q.H * 0.55;
    const strap = mesh(once(k + 'strap', () => new THREE.BoxGeometry(0.007, y0 - y1, 0.032, 1, 8, 1)), leather);
    strap.position.set(s * r * 1.02, (y0 + y1) / 2, 0.02);
    S.add(strap);
    const st = mesh(once('sd-stirrup', () => { const pts = []; for (let i = 0; i <= 20; i++) { const a = -2.2 + (i / 20) * 4.4; pts.push(new V3(0, Math.cos(a) * 0.065, Math.sin(a) * 0.06)); } return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 48, 0.007, 8, true); }), iron);
    st.position.set(s * r * 1.02, y1 - 0.055, 0.02);
    S.add(st);
  }
  q.torso.add(S);
  q.saddle = S;
  return top + 0.1;
}
