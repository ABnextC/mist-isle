// 바위 키트(v3.55): Poly Haven 바위 스캔(CC0)을 tools/rockforge가 줄이고 색을 다시 구운 묶음.
// client/assets/rocks/rocks.glb + 모형마다 색 질감 하나(webp). 노드 이름 끝(…__boulder_a) = 질감 열쇠.
// 모형은 바닥 y=0, 가로 반지름 1. 못 읽으면 rockReady()가 false이고 예전 절차 바위를 쓴다.

import * as THREE from 'three';
import { xf } from './build.js';
import { parseNatGLB } from '../gfx/natkit.js';
import { REAL, REAL_BASE } from '../gfx/real.js';
import { scanTextures, scanMaterial } from './realkit.js';

const MODELS = new Map();
let TEX = null;
let loading = null;

export const ROCKS = ['boulder_a', 'boulder_b', 'rock_a', 'rock_b', 'stone_a', 'moss_a', 'moss_b', 'moss_c', 'face_a', 'face_b', 'coast_a', 'peb_a', 'peb_b', 'peb_c'];
let REAL_MATS = null; // 실사(2026-12-27): 색·법선·거칠기 그림이 있는 큰 판
export const rockReady = () => MODELS.size > 0 && !!(TEX || REAL_MATS);
export const rockModel = (name) => (rockReady() ? MODELS.get(name) || null : null);

// 모형 kit의 add로 바위를 붙인다(색인 없이, 재질 이름 rk_<열쇠>). 없으면 false
export const realRocks = () => !!REAL_MATS;
export function addRock(add, name, t = {}, mat = null) {
  const p = rockModel(name);
  if (!p) return false;
  for (const [k, g] of Object.entries(p)) add(mat || 'rk_' + k, xf(g.toNonIndexed(), t));
  return true;
}

export function loadRocks(base = new URL('../../assets/rocks/', import.meta.url).href) {
  if (loading) return loading;
  if (REAL) return (loading = loadRealRocks());
  const tl = new THREE.TextureLoader();
  const tex = (k) => new Promise((res, rej) => tl.load(base + k + '.webp', (t) => {
    t.flipY = false;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    t.needsUpdate = true;
    res(t);
  }, undefined, rej));
  loading = Promise.all([
    fetch(base + 'rocks.glb').then((r) => {
      if (!r.ok) throw new Error(`rocks ${r.status}`);
      return r.arrayBuffer();
    }),
    Promise.all(ROCKS.map(tex)),
  ])
    .then(([buf, ts]) => {
      for (const [k, v] of parseNatGLB(buf)) MODELS.set(k, v);
      TEX = Object.fromEntries(ROCKS.map((k, i) => [k, ts[i]]));
      return MODELS.size;
    })
    .catch((e) => {
      console.warn('바위 묶음을 못 읽음(예전 바위를 쓴다)', e);
      MODELS.clear();
      TEX = null;
      return 0;
    });
  return loading;
}

async function loadRealRocks() {
  try {
    const r = await fetch(REAL_BASE + 'rocks.glb');
    if (!r.ok) throw new Error(`rocks ${r.status}`);
    const models = parseNatGLB(await r.arrayBuffer());
    const keys = [...new Set([...models.values()].flatMap((p) => Object.keys(p)))];
    const tl = new THREE.TextureLoader();
    const ts = await Promise.all(keys.map((k) => scanTextures(tl, k)));
    const ore = await Promise.all(['rkr_oreCopper', 'rkr_oreIron'].map((k) => scanTextures(tl, k, false)));
    REAL_MATS = Object.fromEntries(keys.map((k, i) => ['rk_' + k, scanMaterial(ts[i], k.includes('moss') ? 0xffffff : 0xe2e8ee)]));
    const by = (k) => ts[keys.indexOf(k)];
    // 광석: 녹청·녹과 금속 줄기를 구워 둔 그림(tools/realforge/ore.py). 법선은 바위 스캔 것을 같이 쓴다
    for (const [k, T] of [['oreCopper', ore[0]], ['oreIron', ore[1]]]) REAL_MATS[k] = scanMaterial({ ...T, n: by('rkr_namaqualand_boulder_04').n });
    REAL_MATS.saltRock = scanMaterial(by('rkr_rock_09'), new THREE.Color(2.6, 2.6, 2.7));
    REAL_MATS.wetRock = scanMaterial(by('rkr_rock_09'), 0x6a7068);
    REAL_MATS.wetRock.roughness = 0.45;
    REAL_MATS.coalRock = scanMaterial(ts[keys.indexOf('rkr_stone_01')], 0x1c1a1a);
    REAL_MATS.emberRock = scanMaterial(ts[keys.indexOf('rkr_stone_01')], 0x2a1a14);
    Object.assign(REAL_MATS.emberRock, { emissive: new THREE.Color(0xff4a0c), emissiveIntensity: 1.1, emissiveMap: ts[keys.indexOf('rkr_stone_01')].o });
    for (const [k, v] of models) MODELS.set(k, v);
    return MODELS.size;
  } catch (e) {
    console.warn('실사 바위를 못 읽음(절차 바위를 쓴다)', e);
    MODELS.clear();
    REAL_MATS = null;
    return 0;
  }
}

let MATS = null;
export function rockMaterials() {
  if (!rockReady()) return null;
  if (REAL_MATS) return REAL_MATS;
  if (MATS) return MATS;
  MATS = {};
  // 스캔 색이 붉게 떠서 차가운 회색으로 살짝 눌러 섬 땅과 맞춘다(붉은 사암 계열은 더 세게).
  const COOL = { coast_a: 0xb4c0cc, peb_a: 0xb8c2cc, peb_c: 0xb8c2cc, stone_a: 0xbcc6d0, rock_a: 0xc4ccd4 };
  for (const k of ROCKS) MATS['rk_' + k] = new THREE.MeshStandardMaterial({ map: TEX[k], color: COOL[k] || 0xd6dce2, vertexColors: true, roughness: 0.92, metalness: 0 });
  return MATS;
}
