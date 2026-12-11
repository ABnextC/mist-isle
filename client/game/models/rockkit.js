// 바위 키트(v3.55): Poly Haven 바위 스캔(CC0)을 tools/rockforge가 줄이고 색을 다시 구운 묶음.
// client/assets/rocks/rocks.glb + 모형마다 색 질감 하나(webp). 노드 이름 끝(…__boulder_a) = 질감 열쇠.
// 모형은 바닥 y=0, 가로 반지름 1. 못 읽으면 rockReady()가 false이고 예전 절차 바위를 쓴다.

import * as THREE from 'three';
import { xf } from './build.js';
import { parseNatGLB } from '../gfx/natkit.js';

const MODELS = new Map();
let TEX = null;
let loading = null;

export const ROCKS = ['boulder_a', 'boulder_b', 'rock_a', 'rock_b', 'stone_a', 'moss_a', 'moss_b', 'moss_c', 'face_a', 'face_b', 'coast_a', 'peb_a', 'peb_b', 'peb_c'];
export const rockReady = () => MODELS.size > 0 && !!TEX;
export const rockModel = (name) => (rockReady() ? MODELS.get(name) || null : null);

// 모형 kit의 add로 바위를 붙인다(색인 없이, 재질 이름 rk_<열쇠>). 없으면 false
export function addRock(add, name, t = {}) {
  const p = rockModel(name);
  if (!p) return false;
  for (const [k, g] of Object.entries(p)) add('rk_' + k, xf(g.toNonIndexed(), t));
  return true;
}

export function loadRocks(base = new URL('../../assets/rocks/', import.meta.url).href) {
  if (loading) return loading;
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

let MATS = null;
export function rockMaterials() {
  if (!rockReady()) return null;
  if (MATS) return MATS;
  MATS = {};
  // 스캔 색이 붉게 떠서 차가운 회색으로 살짝 눌러 섬 땅과 맞춘다(붉은 사암 계열은 더 세게).
  const COOL = { coast_a: 0xb4c0cc, peb_a: 0xb8c2cc, peb_c: 0xb8c2cc, stone_a: 0xbcc6d0, rock_a: 0xc4ccd4 };
  for (const k of ROCKS) MATS['rk_' + k] = new THREE.MeshStandardMaterial({ map: TEX[k], color: COOL[k] || 0xd6dce2, vertexColors: true, roughness: 0.92, metalness: 0 });
  return MATS;
}
