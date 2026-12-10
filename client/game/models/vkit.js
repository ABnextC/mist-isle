// 마을 키트(v3.53): Quaternius Medieval Village MegaKit(CC0 무료판)의 창틀·덧문·문틀·굴뚝·덩굴 등.
// tools/natforge/vkforge.py가 만든 client/assets/village/village.glb와 질감(webp). 노드 이름 끝(…__vkTrim) = 재질 열쇠.
// 유리 조각은 게임 'window' 재질(밤에 불빛)로 그린다. 못 읽으면 vkReady()가 false이고 모형은 예전 상자를 쓴다.

import * as THREE from 'three';
import { xf } from './build.js';
import { parseNatGLB } from '../gfx/natkit.js';

const MODELS = new Map();
let TEX = null;
let loading = null;

export const vkReady = () => MODELS.size > 0 && !!TEX;

// 모형 kit의 add로 모듈을 붙인다(복제본, 색인 없이 — 상자 조각과 한 덩이로 합쳐진다). 없으면 false
export function addVk(add, name, t = {}) {
  if (!vkReady()) return false;
  const p = MODELS.get(name);
  if (!p) return false;
  for (const [mat, g] of Object.entries(p)) add(mat, xf(g.toNonIndexed(), t));
  return true;
}

const TEX_KEYS = ['vkTrim', 'vkTrimN', 'vkMetal', 'vkVine', 'vkStone', 'vkStoneN', 'vkRock'];

export function loadVillage(base = new URL('../../assets/village/', import.meta.url).href) {
  if (loading) return loading;
  const tl = new THREE.TextureLoader();
  const tex = (k) => new Promise((res, rej) => tl.load(base + k + '.webp', (t) => {
    t.flipY = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (!k.endsWith('N')) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    res(t);
  }, undefined, rej));
  loading = Promise.all([
    fetch(base + 'village.glb').then((r) => {
      if (!r.ok) throw new Error(`village ${r.status}`);
      return r.arrayBuffer();
    }),
    Promise.all(TEX_KEYS.map(tex)),
  ])
    .then(([buf, ts]) => {
      for (const [k, v] of parseNatGLB(buf)) MODELS.set(k, v);
      TEX = Object.fromEntries(TEX_KEYS.map((k, i) => [k, ts[i]]));
      return MODELS.size;
    })
    .catch((e) => {
      console.warn('마을 키트를 못 읽음(예전 상자 창틀을 쓴다)', e);
      MODELS.clear();
      TEX = null;
      return 0;
    });
  return loading;
}

let MATS = null;
export function vkMaterials() {
  if (!vkReady()) return null;
  if (MATS) return MATS;
  const T = TEX;
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, ...o });
  MATS = {
    vkTrim: std({ map: T.vkTrim, normalMap: T.vkTrimN, roughness: 0.85 }),
    vkMetal: std({ map: T.vkMetal, color: 0x9a9088, roughness: 0.6, metalness: 0.3 }), // 금속을 세게 하면 하늘이 비쳐 파랗게 뜬다
    vkVine: std({ map: T.vkVine, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 }),
    vkStone: std({ map: T.vkStone, normalMap: T.vkStoneN, roughness: 0.95 }),
    vkRock: std({ map: T.vkRock, roughness: 0.95 }),
  };
  MATS.vkTrim.normalScale.set(1, -1);
  MATS.vkStone.normalScale.set(1, -1);
  return MATS;
}

// 테스트용
export function setVillageFromBuffer(buf) {
  MODELS.clear();
  for (const [k, v] of parseNatGLB(buf)) MODELS.set(k, v);
  TEX = TEX || {};
  return MODELS.size;
}
export const vkModelNames = () => [...MODELS.keys()];
