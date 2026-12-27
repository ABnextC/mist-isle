// 짐승 키트(v3.60): Quaternius Ultimate Animated Animal Pack(CC0)의 사슴·수사슴·늑대. 뼈대와 동작이 든 몸이다.
// tools/beastforge/beastforge.py가 만든 client/assets/beasts/<이름>.json+.bin을 읽는다(색은 꼭짓점 색으로 구워져 있다).
// 못 읽으면(파일 없음·Node 테스트·?nobeast) beastReady()가 false이고, creatures.js의 손으로 짠 몸을 쓴다.

import * as THREE from 'three';
import { REAL, REAL_BASE } from '../gfx/real.js';
import { furBeast, smoothBody, shapeKit, addTusks } from './realfur.js';

const KITS = new Map(); // 이름 → { geo, bones, ibm, clips, bounds }
let loading = null;
let RAW = null; // 펴기 전 늑대 몸
let rawGeo = null;
const ARR = { f32: Float32Array, u16: Uint16Array, u32: Uint32Array, u8: Uint8Array };
export const BEAST_NAMES = ['deer', 'stag', 'wolf'];

export const beastReady = (name) => KITS.has(name);

function build(meta, bin) {
  const view = (a) => new ARR[a.type](bin, a.offset, a.count);
  const A = meta.attr;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(view(A.position), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(view(A.normal), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(view(A.color), 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(view(A.skinIndex), 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(view(A.skinWeight), 4));
  geo.setIndex(new THREE.BufferAttribute(view(A.index), 1));
  geo.computeBoundingSphere();
  const m16 = view(A.ibm);
  const ibm = meta.bones.map((_, i) => new THREE.Matrix4().fromArray(m16, i * 16));
  const PATH = { translation: 'position', rotation: 'quaternion', scale: 'scale' };
  const clips = {};
  for (const [name, c] of Object.entries(meta.clips)) {
    const tracks = c.tracks.map((tr) => {
      const prop = `${meta.bones[tr.bone].name}.${PATH[tr.path]}`;
      const T = tr.path === 'rotation' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
      return new T(prop, view(tr.times), view(tr.values));
    });
    clips[name] = new THREE.AnimationClip(name, c.dur, tracks);
  }
  rawGeo = geo;
  return { geo: REAL ? smoothBody(geo, 1, 2) : geo, bones: meta.bones, ibm, clips, bounds: meta.bounds };
}

export function loadBeasts(base = new URL('../../assets/beasts/', import.meta.url).href) {
  if (loading) return loading;
  const sculpts = REAL ? import('./realbeasts.js').then((m) => m.loadSculpts(REAL_BASE)) : null;
  loading = Promise.all(BEAST_NAMES.map((n) => Promise.all([
    fetch(base + n + '.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))),
    fetch(base + n + '.bin').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))),
  ]).then(([meta, bin]) => { KITS.set(n, build(meta, bin)); if (n === 'wolf') RAW = { ...KITS.get(n), geo: rawGeo }; })
    .catch((e) => console.warn('짐승 키트를 못 읽음(손으로 짠 몸을 쓴다)', n, e)))).then(() => sculpts).then(() => {
    // 실사: 곰·멧돼지 몸은 늑대 뼈대에서 빚는다
    if (REAL && RAW) for (const n of ['bear', 'boar']) KITS.set(n, shapeKit(RAW, n));
    return KITS.size;
  });
  return loading;
}

// 짐승 하나: 뼈를 새로 세우고 형상·동작은 함께 쓴다. height = 땅에서 머리끝까지(m)
export function makeBeast(name, height) {
  const K = KITS.get(name);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, emissive: 0x000000 });
  const bones = K.bones.map((b) => {
    const o = new THREE.Bone();
    o.name = b.name;
    o.position.fromArray(b.t);
    o.quaternion.fromArray(b.r);
    o.scale.fromArray(b.s);
    return o;
  });
  const inner = new THREE.Group();
  K.bones.forEach((b, i) => (b.parent >= 0 ? bones[b.parent] : inner).add(bones[i]));
  const mesh = new THREE.SkinnedMesh(K.geo, m);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false; // 뼈가 움직이면 묶음 공이 맞지 않는다
  inner.add(mesh);
  inner.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones, K.ibm), new THREE.Matrix4());
  const root = new THREE.Group();
  root.add(inner);
  root.scale.setScalar(height / K.bounds.h);
  const mixer = new THREE.AnimationMixer(inner);
  const acts = {};
  for (const [n, c] of Object.entries(K.clips)) acts[n] = mixer.clipAction(c);
  const q = { root, m, mesh, mixer, acts, kit: name, legs: [], L: (K.bounds.z1 - K.bounds.z0) * (height / K.bounds.h) };
  if (!REAL) return q;
  if (name === 'boar') addTusks(q, K);
  return furBeast(q, K);
}
