// 자연 키트(v3.52): Quaternius Stylized Nature MegaKit(CC0 무료판)의 나무·덤불·풀·바위를 읽는다.
// tools/natforge/natforge.py가 만든 client/assets/nature/nature.glb와 질감(webp).
// glb 맨 위 노드 = 모형 하나, 아래 노드 이름 끝(…__leafCommon) = 재질 열쇠. 색인은 그대로 둔다(인스턴스로 많이 그린다).
// 못 읽으면(파일 없음·Node 테스트) natReady()가 false이고, flora는 예전 절차 모형을 쓴다.

import * as THREE from 'three';
import { foliageMaterial, addNearFade, G } from './materials.js';
import { REAL, REAL_BASE, REAL_TREES, REAL_NODES, REAL_DEAD } from './real.js';

const MODELS = new Map(); // 이름 → { 열쇠: BufferGeometry }
let TEX = null;
let REAL_TEX = null; // 실사 숲 시험(2026-12-27)을 켰을 때만
let loading = null;

export const natReady = () => MODELS.size > 0 && !!TEX;
export const natModel = (name) => MODELS.get(name) || null;

const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

export function parseNatGLB(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('glb 아님');
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  const binOff = 20 + jsonLen + 8;
  // want: 가져올 성분 수(법선은 넷 중 셋, 색은 넷 중 셋)
  const acc = (i, want = 0) => {
    const a = json.accessors[i];
    const bv = json.bufferViews[a.bufferView];
    const C = COMP[a.componentType];
    const n = NUM[a.type];
    const raw = new C(buf.slice(binOff + (bv.byteOffset || 0), binOff + (bv.byteOffset || 0) + a.count * n * C.BYTES_PER_ELEMENT));
    const m = want || n;
    if (!a.normalized && m === n) return raw;
    const out = new Float32Array(a.count * m);
    const s = a.normalized ? 1 / NORM[a.componentType] : 1;
    for (let k = 0; k < a.count; k++) for (let c = 0; c < m; c++) out[k * m + c] = Math.max(-1, raw[k * n + c] * s);
    return out;
  };
  const out = new Map();
  const byMesh = new Map(); // v3.80: 중간 판(_mid) 잎은 가까운 판과 같은 메시를 가리킨다 → 기하도 하나만
  for (const ri of json.scenes[0].nodes) {
    const root = json.nodes[ri];
    const parts = {};
    for (const ci of root.children || []) {
      const nd = json.nodes[ci];
      const key = nd.name.split('__').pop();
      if (byMesh.has(nd.mesh)) {
        parts[key] = byMesh.get(nd.mesh);
        continue;
      }
      const pr = json.meshes[nd.mesh].primitives[0];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(acc(pr.attributes.POSITION), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(acc(pr.attributes.NORMAL, 3), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(acc(pr.attributes.TEXCOORD_0), 2));
      g.setAttribute('color', new THREE.BufferAttribute(acc(pr.attributes.COLOR_0, 3), 3));
      g.setIndex(new THREE.BufferAttribute(acc(pr.indices), 1));
      g.computeBoundingSphere();
      parts[key] = g;
      byMesh.set(nd.mesh, g);
    }
    out.set(root.name, parts);
  }
  return out;
}

const TEX_KEYS = ['bark', 'barkN', 'barkTwisted', 'barkDead', 'leafCommon', 'leafPine', 'leafBush', 'leaves', 'flowers', 'grass', 'mush', 'pathRocks'];

export function loadNature(base = new URL('../../assets/nature/', import.meta.url).href) {
  if (loading) return loading;
  const tl = new THREE.TextureLoader();
  const tex = (k) => new Promise((res, rej) => tl.load(base + k + '.webp', (t) => {
    t.flipY = false; // glTF uv 그대로
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (!k.endsWith('N')) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    res(t);
  }, undefined, rej));
  loading = Promise.all([
    fetch(base + 'nature.glb').then((r) => {
      if (!r.ok) throw new Error(`nature ${r.status}`);
      return r.arrayBuffer();
    }),
    Promise.all(TEX_KEYS.map(tex)),
  ])
    .then(([buf, ts]) => {
      for (const [k, v] of parseNatGLB(buf)) MODELS.set(k, v);
      TEX = Object.fromEntries(TEX_KEYS.map((k, i) => [k, ts[i]]));
      return REAL ? loadReal(tl).then(() => MODELS.size) : MODELS.size;
    })
    .catch((e) => {
      console.warn('자연 묶음을 못 읽음(예전 모형을 쓴다)', e);
      MODELS.clear();
      TEX = null;
      return 0;
    });
  return loading;
}

// 실사 숲 시험(2026-12-27, ?real=1): 같은 이름의 모형을 스캔 나무·식물로 바꿔 끼운다. 못 읽으면 지금 모형을 그대로 쓴다
const REAL_BARK = ['barkfirA', 'barkLfir', 'barksap', 'barkisle', 'barkLisle', 'barkjaca', 'barkisl2'];
const REAL_LEAF = ['leafCfir', 'leafCsap', 'leafCisle', 'leafCjaca', 'leafCisl2', 'leafisle', 'leafjaca', 'leafisl2'];
const REAL_PLANT = ['leafRfern', 'leafRnettle', 'leafRweed', 'leafRsorrel', 'leafRcel', 'leafRdand', 'leafRgrass', 'leafRmoon'];
const REAL_WOOD = ['barkRdry', 'barkRdeb', 'barkRlog', 'barkRstump'];
// 가지 재질은 활엽수 셋이 한 장을 같이 쓴다(원본도 같은 질감)
const REAL_ALIAS = { barkLjaca: 'barkLisle', barkLisl2: 'barkLisle' };
async function loadReal(tl) {
  try {
    const glb = (f) => fetch(REAL_BASE + f).then((r) => {
      if (!r.ok) throw new Error(`${f} ${r.status}`);
      return r.arrayBuffer();
    });
    const keys = [...REAL_BARK, ...REAL_BARK.map((k) => k + 'N'), ...REAL_LEAF, ...REAL_PLANT, ...REAL_WOOD];
    const [trees, plants, ts] = await Promise.all([glb('trees.glb').then(parseNatGLB), glb('plants.glb').then(parseNatGLB), Promise.all(keys.map(async (k) => {
      const t = await tl.loadAsync(`${REAL_BASE}${k}.webp`);
      t.flipY = false;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      if (!k.endsWith('N')) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }))]);
    for (const [name, src] of Object.entries(REAL_TREES)) for (const suf of ['', '_mid', '_far']) MODELS.set(name + suf, trees.get(src + suf));
    for (const [name, src] of Object.entries(REAL_NODES)) {
      MODELS.set(name, trees.get(src + '_mid'));
      MODELS.set(name + '_far', trees.get(src + '_far'));
    }
    // 선 채 마른 나무(v3.85): 스캔 활엽수에서 잎을 떼고 줄기와 잔가지만 쓴다. 껍질은 바랜 재질(barkD…)로 바꾼다
    for (const [name, src] of Object.entries(REAL_DEAD)) for (const suf of ['', '_mid', '_far']) {
      const p = trees.get(src + suf);
      MODELS.set(name + suf, Object.fromEntries(Object.entries(p).filter(([k]) => k.startsWith('bark')).map(([k, g]) => [k.replace('bark', 'barkD'), g])));
    }
    MODELS.set('RBush', trees.get('RBush'));
    for (const [name, p] of plants) MODELS.set(name, p);
    REAL_TEX = Object.fromEntries(keys.map((k, i) => [k, ts[i]]));
  } catch (e) {
    console.warn('실사 숲 자료를 못 읽음(지금 모형을 쓴다)', e);
  }
}
export const realReady = () => !!REAL_TEX;
function realMaterials(M) {
  const T = REAL_TEX;
  for (const k of REAL_BARK) M[k] = barkMaterial(T[k], T[k + 'N']);
  for (const [k, v] of Object.entries(REAL_ALIAS)) M[k] = M[v];
  for (const k of ['isle', 'jaca', 'isl2']) {
    M['barkD' + k] = barkMaterial(T['bark' + k], T[`bark${k}N`]);
    M['barkD' + k].color.setRGB(0.78, 0.76, 0.74); // 볕에 바랜 마른 껍질
    M['barkDL' + k] = M['barkD' + k];
  }
  for (const k of REAL_WOOD) M[k] = new THREE.MeshStandardMaterial({ map: T[k], vertexColors: true, roughness: 0.95 });
  for (const k of REAL_LEAF) {
    const fir = k === 'leafCfir' || k === 'leafCsap';
    M[k] = foliageMaterial({ map: T[k], color: fir ? new THREE.Color(1.7, 1.65, 1.5) : 0xffffff, nearFade: true, sway: fir ? 0.006 : 0.008, translucency: fir ? 0.5 : 0.55, alphaTest: 0.42, roughness: fir ? 0.8 : 0.6, vertexColors: true });
  }
  for (const k of REAL_PLANT) M[k] = foliageMaterial({ map: T[k], sway: 0.25, translucency: 0.45, alphaTest: 0.42, roughness: 0.7, vertexColors: true, seasonal: !['leafRcel', 'leafRdand', 'leafRmoon'].includes(k) });
  // 열매 덤불: 다가가서 따는 것이라 카메라 앞에서 비우지 않는다
  M.leafBerry = foliageMaterial({ map: T.leafCisl2, sway: 0.02, translucency: 0.5, alphaTest: 0.42, roughness: 0.6, vertexColors: true });
  M.barkBerry = new THREE.MeshStandardMaterial({ map: M.barkLisl2.map, normalMap: M.barkLisl2.normalMap, vertexColors: true, roughness: 0.95 });
  // 달맞이풀·서리꽃: 꽃 스캔에 은은한 빛을 얹는다
  for (const [k, c, e] of [['moonBloom', 0xfff0c0, 0xefd77a], ['frostBloom', 0xc8e0ff, 0x9fd0ff]]) {
    M[k] = foliageMaterial({ map: T.leafRmoon, color: c, sway: 0.25, translucency: 0.45, alphaTest: 0.42, roughness: 0.7, vertexColors: true, seasonal: false });
    Object.assign(M[k], { emissive: new THREE.Color(e), emissiveIntensity: 0.22, emissiveMap: T.leafRmoon });
  }
}

// 줄기: 질감 + 법선 지도 + 꼭짓점 색(그늘). 바람에 아주 조금 흔들린다(가지 끝)
function barkMaterial(map, normalMap) {
  const m = new THREE.MeshStandardMaterial({ map, normalMap, vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  m.normalScale.set(0.8, -0.8);
  return addNearFade(m); // v3.66: 카메라 가까운 줄기·가지도 잎과 함께 비운다
}

let MATS = null;
export function natMaterials() {
  if (!natReady()) return null;
  if (MATS) return MATS;
  const T = TEX;
  MATS = {
    bark: barkMaterial(T.bark, T.barkN),
    barkTwisted: barkMaterial(T.barkTwisted, T.barkN), // 지역별 숲(v3.56)
    barkDead: barkMaterial(T.barkDead, T.barkN),
    leafCommon: foliageMaterial({ map: T.leafCommon, nearFade: true, sway: 0.01, translucency: 0.45, alphaTest: 0.4, vertexColors: true }),
    leafPine: foliageMaterial({ map: T.leafPine, nearFade: true, sway: 0.008, translucency: 0.3, alphaTest: 0.4, roughness: 0.85, vertexColors: true }),
    leafBush: foliageMaterial({ map: T.leafBush, sway: 0.1, translucency: 0.4, alphaTest: 0.4, vertexColors: true }),
    leafTwisted: foliageMaterial({ map: T.leafBush, color: 0x8c9b78, nearFade: true, sway: 0.03, translucency: 0.35, alphaTest: 0.4, vertexColors: true }), // 굽은 나무(v3.56)
    leaves: foliageMaterial({ map: T.leaves, sway: 0.18, translucency: 0.45, alphaTest: 0.42, vertexColors: true }),
    flowers: foliageMaterial({ map: T.flowers, sway: 0.2, translucency: 0.3, alphaTest: 0.42, vertexColors: true, seasonal: false }),
    grass: foliageMaterial({ map: T.grass, color: 0x86a04a, sway: 0.35, translucency: 0.4, alphaTest: 0.4, vertexColors: true }),
    mush: new THREE.MeshStandardMaterial({ map: T.mush, vertexColors: true, roughness: 0.7 }),
    pathRocks: new THREE.MeshStandardMaterial({ map: T.pathRocks, color: 0xd2c6ac, vertexColors: true, roughness: 0.95 }),
  };
  if (REAL_TEX) realMaterials(MATS);
  return MATS;
}
export const natTextures = () => TEX;
export { G as natClock };

// 테스트용
export function setNatureFromBuffer(buf) {
  MODELS.clear();
  for (const [k, v] of parseNatGLB(buf)) MODELS.set(k, v);
  return MODELS.size;
}
