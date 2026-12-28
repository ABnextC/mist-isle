// 실사 소품(2026-12-27, REAL일 때만): Poly Haven 스캔(CC0)을 tools/realforge/scans.py가 줄여 만든 client/assets/real/scans.glb.
// 음식·부엌 소품(v3.90): NVIDIA SimReady Assets(CC BY 4.0)를 tools/realforge/nvprops.py가 줄이고 그림을 한 장에 모은 nvprops.glb. 이름은 nv_로 시작한다.
// 모형마다 색·법선·(그늘,거칠기,금속) 그림을 그대로 입힌다. 못 읽었거나 꺼져 있으면 addScan이 false이고, 부르는 쪽은 예전 모형을 쓴다.

import * as THREE from 'three';
import { xf, prep } from './build.js';
import { parseNatGLB } from '../gfx/natkit.js';
import { REAL, REAL_BASE } from '../gfx/real.js';
import { addNearFade } from '../gfx/materials.js';

const MODELS = new Map();
let MATS = null;
let loading = null;

// 그림 세 장짜리 스캔 재질. 거칠기 그림이 없으면 O는 null
export async function scanTextures(tl, key, normal = true) {
  const one = async (suf, srgb) => {
    const t = await tl.loadAsync(`${REAL_BASE}${key}${suf}.webp`);
    t.flipY = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const [c, n, o] = await Promise.all([one('', true), normal ? one('N', false) : null, one('O', false)]);
  return { c, n, o };
}
export function scanMaterial(T, color = 0xffffff) {
  return new THREE.MeshStandardMaterial({
    map: T.c, normalMap: T.n, normalScale: new THREE.Vector2(1, -1), roughnessMap: T.o, metalnessMap: T.o, aoMap: T.o,
    roughness: 1, metalness: 1, color, vertexColors: true,
  });
}

export function loadScans() {
  if (!REAL) return Promise.resolve(0);
  if (loading) return loading;
  loading = (async () => {
    const glb = async (f) => {
      const r = await fetch(REAL_BASE + f);
      if (!r.ok) throw new Error(`${f} ${r.status}`);
      return parseNatGLB(await r.arrayBuffer());
    };
    const models = new Map((await Promise.all([glb('scans.glb'), glb('nvprops.glb')])).flatMap((m) => [...m]));
    const keys = [...new Set([...models.values()].flatMap((p) => Object.keys(p)))];
    const tl = new THREE.TextureLoader();
    const ts = await Promise.all(keys.map((k) => scanTextures(tl, k)));
    MATS = Object.fromEntries(keys.map((k, i) => [k, scanMaterial(ts[i])]));
    for (const k of ['rp_nvprops', 'rp_yellow_onion', 'rp_food_pears_asian_01', 'rp_sweet_potato']) if (MATS[k]) addNearFade(MATS[k], { near: [0.8, 2.8, 3.5, 6.0, 0.35, 0.5] }); // 술청·벽이 카메라 앞에서 비워질 때 그 위 그릇만 떠 있지 않게(planks와 같은 값)
    for (const [k, v] of models) MODELS.set(k, v);
    return MODELS.size;
  })().catch((e) => {
    console.warn('실사 소품을 못 읽음(예전 모형을 쓴다)', e);
    MATS = null;
    return 0;
  });
  return loading;
}
export const scanReady = (name) => (name ? MODELS.has(name) : MODELS.size > 0);
export const scanMaterials = () => MATS;

// 한 변 1m·바닥 원점의 상자 자리: 살이 성긴 나무 상자 넷을 두 줄 두 단으로 쌓는다(한 상자를 늘리면 살이 뭉개진다)
export function addCrates(add, t = {}) {
  if (!scanReady()) return false;
  const rs = [1, -1, -1, 1];
  for (let i = 0; i < 4; i++) addScan(add, 'box', t, { x: 0, y: (i >> 1) * 0.5, z: (i % 2 ? 1 : -1) * 0.25, sx: rs[i] * 1.19, sz: rs[i] * 1.19, sy: 1.4 });
  return true;
}

// 모형 kit의 add로 스캔 소품을 붙인다(상자 조각과 합쳐지게 색인 없이). pre: 먼저 할 변환(눕히기 등)
export function addScan(add, name, t = {}, pre = null) {
  const p = MODELS.get(name);
  if (!p) return false;
  for (const [k, g] of Object.entries(p)) {
    const q = prep(g.toNonIndexed());
    add(k, xf(pre ? xf(q, pre) : q, t));
  }
  return true;
}
