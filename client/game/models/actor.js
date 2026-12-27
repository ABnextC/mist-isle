// 개척자 모형(v0.5): MakeHuman(CC0) 실제 사람 몸을 바탕으로 파이썬 생성기(tools/charforge)가 옷·피부 질감·눈·속눈썹·머리카락을 빚은 묶음.
// 뼈는 축이 세계축과 같은 19개(엉덩이·허리·가슴·목·머리·쇄골·어깨·팔꿈치·손·허벅지·무릎·발). R은 해부학적 오른손(-x, 도구 쥐는 손).
// 동작 코드는 예전 관절 이름을 그대로 쓴다(actors-view의 pose가 좌우를 해부학 기준으로 맞춘다).

import * as THREE from 'three';
import { P, merge } from './build.js';
import { REAL } from '../gfx/real.js';
import { loadHeads, personOf, skinTexture, eyeTexture, hairPack, cardMaterial, eyeMaterials, lashMaterialReal, RACES, hatMaterial, peakGeometry, tailGeometry, teethMaterial } from './realhead.js';
import { loadPack } from './charpack.js';
import { skinMaterial, clothMaterial, eyeMaterial, lashMaterial, hairMaterial } from './charmat.js';
import { buildAcc, WRAP_COLORS } from './acc.js';
import { FACE_KEYS, faceOf, makeupOf } from './face.js';

const BASE_URL = new URL('../../assets/char/', import.meta.url).href;
// v3.51: 기본 몸은 Quaternius(CC0) 몸·옷(tools/qforge). ?mhchar를 붙이면 예전 MakeHuman 몸으로 돌아간다
// 실사(2026-12-27)에서는 MakeHuman 몸을 쓴다: 땀구멍·살빛 산란·가닥 머리카락·옷감 짜임이 있어 실제 사람에 더 가깝다. ?qtchar면 Quaternius 몸
const MH_CHAR = typeof location !== 'undefined' && (/[?&]mhchar\b/.test(location.search) || (REAL && !/[?&]qtchar\b/.test(location.search)));
const BODIES = MH_CHAR ? { m: 'pioneer_m', f: 'pioneer_f' } : { m: 'qt_m', f: 'qt_f' };

// 피부 톤(배수), 머리색(선형), 눈동자, 목수건
export const SKIN_TONES = [[1, 1, 1], [0.93, 0.86, 0.8], [1.03, 1.0, 0.97], [0.78, 0.66, 0.56]];
// 앞 여덟은 젊은 머리색, 뒤 둘(회색·흰색)은 나이 든 사람(v3.31)
export const HAIR_COLORS = [[0.05, 0.034, 0.024], [0.13, 0.07, 0.035], [0.022, 0.018, 0.016], [0.26, 0.15, 0.07], [0.09, 0.055, 0.03],
  [0.2, 0.07, 0.03], [0.33, 0.21, 0.09], [0.17, 0.1, 0.055], [0.34, 0.33, 0.32], [0.62, 0.6, 0.57]];
// 머리 모양: 짧은 쪽이 더 흔하다. 시드로 정하고 look.hair로 덮어쓴다
export const HAIR_STYLES = { m: ['crop', 'crop', 'buzz', 'swept', 'swept', 'mtail', 'mlong'], f: ['bob', 'bob', 'flong', 'flong', 'ftail', 'fbun', 'pixie'] };
// Quaternius 머리 모양(v3.51): 묶음 이름은 소문자. 수염은 남자 몇에게 따로 붙인다
export const QT_HAIR_STYLES = { m: ['simpleparted', 'simpleparted', 'buzzed', 'simpleparted', 'buzzed', 'long', 'simpleparted'], f: ['long', 'long', 'buns', 'long', 'buns', 'long', 'buzzedfemale'] }; // v3.61: 여자 simpleparted는 뒤통수가 비어(원본 모양) 무작위에서 뺐다
export const IRIS_COLORS = [[0.27, 0.14, 0.07], [0.2, 0.11, 0.06], [0.33, 0.19, 0.08], [0.15, 0.09, 0.05], [0.25, 0.14, 0.07], [0.29, 0.2, 0.08], [0.15, 0.2, 0.26], [0.17, 0.22, 0.12]];
const SCARVES = [0xa8432e, 0xc08a2a, 0x3e6a8a, 0x6a3a6a, 0x8a3a3a];

let BASE = null;
const qtTex = {}; // Quaternius 질감(옷 질감은 남녀가 나눠 쓴다)
let pending = null;
const texLoader = () => {
  const l = new THREE.ImageBitmapLoader();
  l.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  return l;
};
function loadTex(url, srgb) {
  return new Promise((res, rej) => {
    texLoader().load(url, (bmp) => {
      const t = new THREE.Texture(bmp);
      t.flipY = false;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = 4;
      t.needsUpdate = true;
      res(t);
    }, undefined, rej);
  });
}

export function prepareActorBase() {
  if (BASE) return Promise.resolve(BASE);
  if (pending) return pending;
  pending = (async () => {
    const t0 = performance.now();
    const out = { bodies: {} };
    const shared = await Promise.all([loadTex(BASE_URL + 'eye.webp', true), loadTex(BASE_URL + 'lash.png', true), loadTex(BASE_URL + 'detail.webp', false),
      loadTex(BASE_URL + 'detail2.webp', false).catch(() => null),
      loadTex(BASE_URL + 'skin_micro.webp', false).catch(() => null),
      ...['linen', 'wool', 'leather', 'canvas'].map((k) => loadTex(BASE_URL + 'fab_' + k + '.webp', false).catch(() => null))]);
    const [eye, lash, detail, detail2, micro, ...fabs] = shared;
    if (micro) { micro.wrapS = micro.wrapT = THREE.RepeatWrapping; micro.anisotropy = 8; }
    for (const f of fabs) if (f) { f.wrapS = f.wrapT = THREE.RepeatWrapping; f.anisotropy = 8; }
    detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
    if (detail2) detail2.wrapS = detail2.wrapT = THREE.RepeatWrapping;
    out.tex = { eye, lash, detail, detail2, fabs, micro };
    await Promise.all(Object.entries(BODIES).map(async ([k, id]) => {
      let pk;
      try {
        pk = await loadPack(BASE_URL + id);
      } catch (e) {
        console.warn('캐릭터 묶음을 못 읽음', id, e);
        return;
      }
      let T = pk.meta.textures;
      if (pk.meta.extra?.qt) {
        T = { ...T, peasantM: 'qt_peasantM.webp', rangerM: 'qt_rangerM.webp' }; // 옷 물들일 칸 지도(v3.61, tools/qforge/regions.py)
        const ks = Object.keys(T);
        const srgb = (k) => !/N$|M$/.test(k);
        const ts = await Promise.all(ks.map((k) => (qtTex[T[k]] ||= loadTex(BASE_URL + T[k], srgb(k))).catch(() => null)));
        out.bodies[k] = { pk, qt: Object.fromEntries(ks.map((k2, i) => [k2, ts[i]])) };
        return;
      }
      const [A, B, M] = await Promise.all([loadTex(BASE_URL + T.skinA, true), loadTex(BASE_URL + T.skinB, false), T.skinM ? loadTex(BASE_URL + T.skinM, false) : null]);
      let hair = null;
      if (T.hair) hair = await loadTex(BASE_URL + T.hair, false);
      out.bodies[k] = { pk, A, B, M, hair };
    }));
    if (REAL && MH_CHAR) out.heads = await loadHeads(Object.keys(BODIES));
    out.ms = Math.round(performance.now() - t0);
    BASE = out;
    return out;
  })();
  return pending;
}

const c3 = (a) => new THREE.Color(a[0], a[1], a[2]);

// 갑옷 종류별 옷 조각 묶음(머리·몸통·다리): 처음 입을 때 읽고 몸마다 한 번만 둔다
const classPacks = {};
export function loadClassPack(kind, cls) {
  const key = `${kind}:${cls}`;
  if (classPacks[key]) return classPacks[key];
  const B = BASE?.bodies[kind];
  const cl = B?.pk.meta.extra?.classes;
  const id = cl?.[cls] ?? (cls === 'knight' && cl?.heavy ? cl.heavy.replace('heavy', 'knight') : null); // knight: 외부 갑옷 시험(v3.46)
  classPacks[key] = id ? loadPack(BASE_URL + id).catch((e) => { console.warn('옷 조각 묶음을 못 읽음', id, e); delete classPacks[key]; return null; }) : Promise.resolve(null);
  return classPacks[key];
}
const loadedPacks = {}; // 다 읽힌 묶음(동기 확인용)
// 외부 전신 갑옷 재질(v3.46): 큰 텍스처 셋(2048²·2048²·1024²)이라 모든 캐릭터가 한 벌만 나눠 쓴다
let knightMat = null;
function knightMaterial(kt) {
  if (knightMat) return knightMat;
  const tl = new THREE.TextureLoader();
  const lt = (f, srgb) => { const x = tl.load(BASE_URL + f); x.flipY = false; x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 8; if (srgb) x.colorSpace = THREE.SRGBColorSpace; return x; };
  const mr = lt(kt.mr, false);
  knightMat = new THREE.MeshStandardMaterial({ map: lt(kt.base, true), normalMap: lt(kt.normal, false), metalnessMap: mr, roughnessMap: mr, color: 0xffffff, metalness: 0.12, roughness: 0.7, side: THREE.DoubleSide, envMapIntensity: 1.2 });
  knightMat.color.setRGB(1.35, 1.35, 1.4); // 게임 조명 아래서 철빛이 죽지 않게 밝힌다
  return knightMat;
}
// 머리 모양 묶음(v3.31): 기본 모양은 몸 묶음 안에 있고, 나머지는 쓸 때 한 번 읽는다
const hairPacks = {};
const hairLoaded = {};
export function loadHairPack(kind, style) {
  const key = `${kind}:${style}`;
  if (hairPacks[key]) return hairPacks[key];
  const id = BASE?.bodies[kind]?.pk.meta.extra?.hairs?.[style];
  hairPacks[key] = id ? loadPack(BASE_URL + id).then((pk2) => { hairLoaded[key] = pk2; return pk2; }).catch((e) => { console.warn('머리 모양 묶음을 못 읽음', id, e); delete hairPacks[key]; return null; }) : Promise.resolve(null);
  return hairPacks[key];
}
export const ARMOR_CLASSES = ['robe', 'light', 'heavy', 'smock']; // smock: 마을 사람 겉옷(v3.30, 갑옷 아님)
const ROBES = [0x1f4fa6, 0xa3202e, 0x1f7a4d, 0x6a2fa8, 0x127f8c, 0xb5541c, 0x7a1f4a]; // v3.44: 더 선명한 사파이어·진홍·에메랄드·보라·청록·주황·자주
const SASHES = [0xe0b04a, 0xd9d2b0, 0xb52a3a, 0x2c5ea8, 0xe2c26a];
const ROBE_THREADS = [0xf0c860, 0xdfe3ee, 0xf0c860, 0xe8b04a];
const HIDDEN = new THREE.MeshBasicMaterial({ visible: false });
// 로브 자락(v3.61): 무료판에 로브 옷이 없어 레인저 윗옷 밑에 긴 자락을 붙인다.
// 다리(기본 바지) 둘레를 높이마다 재어 그보다 조금 넓게, 아래로 갈수록 퍼지는 통을 만든다.
// 뼈 무게: 허리는 엉덩이, 아래로 갈수록 그쪽 허벅지를 따라간다(걸을 때 자락이 다리와 함께 흔들린다).
// 무늬: 레인저 질감의 통짜 초록 천 칸(u 0.735~0.808, v 0.265~0.455)을 빌려 와 같은 천·같은 물감으로 보인다.
// 모자 밑 머리 자르기(v3.61): 모자 속(챙 밑단 위·모자 둘레 안)에 든 머리카락 조각을 그리지 않는다.
// 묶은 머리·풍성한 머리가 모자 꼭대기를 뚫고 나오던 것을 막는다. 머리는 머리 뼈에 붙은 일반 메시라 위치가 곧 머리 기준 좌표다.
function hairClipMaterial(src) {
  const m = src.clone();
  const u = { uClip: { value: new THREE.Vector4(0, 0, 1, 1) }, uClipY: { value: new THREE.Vector2(99, 0) } }; // y: 자르는 높이, 기울기: 뒤로 갈수록 낮춘다
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHL = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHL;\nuniform vec4 uClip;\nuniform vec2 uClipY;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vHL.y > uClipY.x + uClipY.y * (vHL.z - uClip.y)) { vec2 q = (vHL.xz - uClip.xy) / uClip.zw; if (dot(q, q) < 1.0) discard; }');
  };
  m.customProgramCacheKey = () => 'hairclip';
  m.userData.clip = u;
  return m;
}
const skirtCache = {};
// Quaternius 로브 색: 예전 몸의 선명한 ROBES를 질감 위에 칠하면 플라스틱처럼 떠서, 염료 빛으로 누른 짝을 쓴다
const ROBES_QT = [0x2e4470, 0x6e2a32, 0x2e5c44, 0x4e3a6a, 0x2a5a62, 0x7a4a2c, 0x5c2e48];
const SKIRT_UV = [0.738, 0.805, 0.27, 0.45];
function skirtGeometry(kind, legsGeo, bones) {
  if (skirtCache[kind]) return skirtCache[kind];
  const bi = (n) => bones.findIndex((b) => b.name === n);
  const hips = bones[bi('hips')].pos;
  const iH = bi('hips'), iL = bi('thL'), iR = bi('thR'), iKL = bi('knL'), iKR = bi('knR');
  const y0 = hips[1] + 0.05, y1 = 0.3; // 윗옷 가죽 자락 속 ~ 정강이 중간
  const cz = hips[2] + 0.005;
  const RINGS = 14, SEG = 40;
  // 높이마다 다리 둘레(x 반지름, z 반지름)를 잰다
  const pos = legsGeo.attributes.position;
  const rx = new Float32Array(RINGS + 1).fill(0.08), rz = new Float32Array(RINGS + 1).fill(0.07);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = (y0 - y) / (y0 - y1);
    if (t < -0.05 || t > 1.05) continue;
    const r = Math.min(RINGS, Math.max(0, Math.round(t * RINGS)));
    rx[r] = Math.max(rx[r], Math.abs(pos.getX(i)));
    rz[r] = Math.max(rz[r], Math.abs(pos.getZ(i) - cz));
  }
  // 아래로 갈수록 줄지 않게(A자), 여유를 더한다
  for (let r = 1; r <= RINGS; r++) { rx[r] = Math.max(rx[r], rx[r - 1]); rz[r] = Math.max(rz[r], rz[r - 1]); }
  const P = [], N = [], U = [], SI = [], SW = [], I = [];
  for (let r = 0; r <= RINGS; r++) {
    const t = r / RINGS;
    const y = y0 + (y1 - y0) * t;
    const fl = 1 + t * 0.12; // 밑단으로 조금 퍼짐
    const ax = (rx[r] + 0.03) * fl, az = (rz[r] + 0.03) * fl + t * 0.02; // 바지 주머니·허리띠가 옆구리로 비치지 않을 만큼
    for (let k = 0; k <= SEG; k++) {
      const a = (k / SEG) * Math.PI * 2;
      const sx = Math.sin(a), sz = Math.cos(a);
      // 잔주름: 밑으로 갈수록 깊은 세로 물결
      const wv = 1 + Math.sin(a * 9) * 0.035 * t;
      P.push(sx * ax * wv, y, cz + sz * az * wv);
      N.push(sx / ax, 0.15, sz / az);
      const uu = 1 - Math.abs((k / SEG) * 2 - 1); // 둘레 절반씩 거울로(늘어짐을 줄인다)
      U.push(SKIRT_UV[0] + (SKIRT_UV[1] - SKIRT_UV[0]) * uu, SKIRT_UV[3] - (SKIRT_UV[3] - SKIRT_UV[2]) * t);
      const sL = Math.min(1, Math.max(0, (sx + 0.35) / 1.1)), sR = Math.min(1, Math.max(0, (-sx + 0.35) / 1.1));
      const leg = Math.min(0.8, t * 0.95);
      const knee = Math.max(0, t - 0.75) * 0.6; // 밑단은 무릎도 조금 따른다
      const wL = leg * sL / (sL + sR || 1), wR = leg * sR / (sL + sR || 1);
      SI.push(iH, iL, iR, sx > 0 ? iKL : iKR);
      SW.push(1 - wL - wR, wL * (1 - knee), wR * (1 - knee), (wL + wR) * knee);
    }
  }
  for (let r = 0; r < RINGS; r++) for (let k = 0; k < SEG; k++) {
    const a = r * (SEG + 1) + k, b = a + SEG + 1;
    I.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.attributes.normal.normalized = false;
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
  g.setIndex(I);
  g.computeVertexNormals();
  return (skirtCache[kind] = g);
}

function applyMakeup(u, mk) {
  u.uLip.value.set(mk.lip); u.uBlush.value.set(mk.blush); u.uShadow.value.set(mk.shadow);
  u.uMkAmt.value.set(mk.amt[0], mk.amt[1], mk.amt[2], mk.amt[3]);
}

// 옷 물들이기(v3.61): Quaternius 옷 질감은 색이 한 벌로 박혀 있어 모두 같은 옷으로 보였다.
// 칸 지도(R 밝은 천·G 주 천·B 둘째 천)를 따라 그 칸만 다른 색으로 바꾼다. 질감의 밝기 무늬(주름·얼룩)는 그대로 둔다.
// REF: 칸마다 원래 질감의 평균 밝기(선형). 목표 색 × (그 자리 밝기 / 평균 밝기)로 칠한다.
const DYE_REF = { qpeasant: [0.222, 0.0182, 1], qranger: [1, 0.097, 0.0147] };
const DYE_HEAD = 'uniform sampler2D uDyeM;\nuniform vec3 uDyeA, uDyeB, uDyeC, uDyeW, uDyeRef;\n';
const DYE_BODY = `
  {
    vec3 dm = texture2D(uDyeM, vMapUv).rgb * uDyeW;
    float L = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    diffuseColor.rgb = mix(diffuseColor.rgb, uDyeA * min(L / uDyeRef.x, 1.8), dm.r);
    diffuseColor.rgb = mix(diffuseColor.rgb, uDyeB * min(L / uDyeRef.y, 1.8), dm.g);
    diffuseColor.rgb = mix(diffuseColor.rgb, uDyeC * min(L / uDyeRef.z, 1.8), dm.b);
  }`;
function makeDyeable(mat, mask, ref) {
  if (!mask) return null;
  const u = { uDyeM: { value: mask }, uDyeA: { value: new THREE.Color(1, 1, 1) }, uDyeB: { value: new THREE.Color(1, 1, 1) }, uDyeC: { value: new THREE.Color(1, 1, 1) },
    uDyeW: { value: new THREE.Vector3() }, uDyeRef: { value: new THREE.Vector3(...ref) } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + DYE_HEAD).replace('#include <map_fragment>', '#include <map_fragment>' + DYE_BODY);
  };
  mat.customProgramCacheKey = () => 'qtdye';
  return u;
}
// 마을 사람 셔츠 천(설계 밝기, 칠할 때 DYE_GAIN을 곱한다): 생성·귀리·푸른 잿빛·황토·바랜 분홍·쑥·바랜 쪽
const LINENS = [0xd8cfb8, 0xcfc4a6, 0xb6c0c6, 0xd2b98a, 0xc9aaa0, 0xb9c2a0, 0xa9b4cc];
const DYE_GAIN = { a: 0.45, pB: 0.45, rG: 1.3, rB: 0.45 };

export function makeActorModel({ tunic = 0x2f7f78, trousers = 0x3e4452, seed = 1, body = null, hat: hatOpt, acc = null, build = null, face = null, hairStyle = null, age, hairColor } = {}) {
  if (!BASE) throw new Error('prepareActorBase()를 먼저 기다려야 한다');
  const kind = body || (seed % 3 === 1 ? 'f' : 'm');
  const B = BASE.bodies[kind] || BASE.bodies.m;
  const HD = BASE.heads?.[kind] || null; // 실사 머리(realhead.js)
  const who = HD ? personOf(seed, kind, age, hairStyle) : null;
  const pk = HD ? { ...B.pk, meshes: { ...B.pk.meshes, ...HD.pk.meshes } } : B.pk;
  if (HD) delete pk.meshes.hair;
  const meta = pk.meta;
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  // 뼈: 세계축 정렬, 위치만 부모 기준
  const bones = meta.bones.map((b) => {
    const o = new THREE.Bone();
    o.name = b.name;
    return o;
  });
  meta.bones.forEach((b, i) => {
    const pp = b.parent >= 0 ? meta.bones[b.parent].pos : [0, 0, 0];
    bones[i].position.set(b.pos[0] - pp[0], b.pos[1] - pp[1], b.pos[2] - pp[2]);
    (b.parent >= 0 ? bones[b.parent] : root).add(bones[i]);
  });
  const by = Object.fromEntries(meta.bones.map((b, i) => [b.name, bones[i]]));
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  // 체격(v3.30): 키·몸집을 조금씩 달리한다. 발은 땅(y=0)에 붙은 채 늘고 줄어든다.
  // 뼈대의 기준 자세를 잰 뒤에 키운다(v3.86). 먼저 키우면 살갗만 원래 크기로 남아 눈·머리카락·모자가 최대 10cm 어긋났다.
  if (build) root.scale.set(build.w, build.h, build.w);

  const tone = c3(SKIN_TONES[(seed * 7) % SKIN_TONES.length]);
  const female = kind === 'f';
  const hcIdx = hairColor ?? (age > 0.62 ? 8 + (seed % 2) : who?.dark ? [2, 0, 2, 4][seed % 4] : (seed * 3 + 1) % 8);
  const hairC = c3(HAIR_COLORS[hcIdx % HAIR_COLORS.length]);
  const QT = !!meta.extra?.qt; // Quaternius 몸(v3.51)
  const qtOk = (st) => st && (st === meta.extra?.hairDefault || meta.extra?.hairs?.[st]);
  const hStyle = (QT ? qtOk(hairStyle) && hairStyle : hairStyle) || (QT ? QT_HAIR_STYLES : HAIR_STYLES)[female ? 'f' : 'm'][(seed * 7 + 3) % 7];
  // Quaternius 재질: 그림 질감 그대로(PBR). 피부는 톤을 곱하고, 옷은 사람마다 겉옷 색을 조금 섞는다
  const Q = B.qt || {};
  const qmat = (map, n, orm, o = {}) => new THREE.MeshStandardMaterial({ map: map || null, normalMap: n || null, roughnessMap: orm || null, metalnessMap: orm || null,
    roughness: orm ? 1 : 0.72, metalness: orm ? 1 : 0, side: THREE.DoubleSide, normalScale: new THREE.Vector2(1, -1), ...o }); // 법선 지도는 Unreal(DirectX) 방식이라 초록을 뒤집는다
  const skinM = QT ? qmat(Q.skin, Q.skinN, null, { roughness: 0.62 }) : skinMaterial(HD ? HD.skin : B.A, B.B, BASE.tex.micro, HD ? null : B.M);
  if (QT) {
    skinM.color.copy(tone);
  } else {
    applyMakeup(skinM.userData.u, makeupOf(seed, female, age, tone));
    skinM.userData.u.uTone.value.copy(tone);
    skinM.userData.u.uHair.value.copy(hairC);
    if (HD) {
      skinM.userData.u.uTone.value.setScalar(who.tone);
      skinM.userData.u.uStub.value = who.stub;
      skinM.userData.u.uSat.value = [0.88, 0.76, who.age > 0.68 ? 0.4 : 0.55][who.race];
      skinM.userData.u.uScalp.value = 0.6 * (1 - 0.6 * Math.min(1, Math.max(0, (hairC.r + hairC.g + hairC.b) / 3 - 0.15) * 3)); // 흰머리는 두피가 비친다
      skinM.userData.u.uEyeY.value = HD.pk.meshes.eyeL.info.pivot[1];
    }
  }
  const qtM = {};
  let npcTint = null; // NPC가 정해 둔 칸 색(setTints)
  let skirt = null;
  let robeOn = false; // 로브 몸통(v3.61: 레인저 옷을 로브 색으로 칠하고 긴 자락을 단다)
  if (QT) {
    qtM.qskin = skinM;
    qtM.qhand = qmat(Q.hand, null, null, { roughness: 0.62 });
    qtM.qhand.color.copy(tone);
    qtM.qpeasant = qmat(Q.peasant, Q.peasantN, Q.peasantORM);
    qtM.qranger = qmat(Q.ranger, Q.rangerN, Q.rangerORM);
    const hc = hairC.clone().multiplyScalar(3.2);
    qtM.qhair1 = qmat(Q.hair1, null, null, { roughness: 0.55, color: hc });
    qtM.qhair2 = qmat(Q.hair2, null, null, { roughness: 0.55, color: hc });
    qtM.qeye = qmat(Q.eye, null, null, { roughness: 0.15 });
    // 옷 물들이기(v3.61): 셔츠는 천 색 + 겉옷 기운, 조끼·바지는 바지 색. 레인저 초록은 경갑 그대로 두고 로브·NPC 색만 바꾼다
    qtM.dye = { qpeasant: makeDyeable(qtM.qpeasant, Q.peasantM, DYE_REF.qpeasant), qranger: makeDyeable(qtM.qranger, Q.rangerM, DYE_REF.qranger) };
    const tc = new THREE.Color(tunic);
    if (!qtM.dye.qpeasant) for (const k of ['qpeasant', 'qranger']) qtM[k].color.setRGB(1, 1, 1).lerp(tc.clone().multiplyScalar(2.2), 0.22);
  }
  // 칸 색 정하기: hex 하나나 null(원래 질감 색)
  const dyeSet = (key, a, b, c) => {
    const u = qtM.dye?.[key];
    if (!u) return;
    const g = key === 'qpeasant' ? [DYE_GAIN.a, DYE_GAIN.pB, 1] : [1, DYE_GAIN.rG, DYE_GAIN.rB];
    [a, b, c].forEach((hex, i) => {
      const cu = [u.uDyeA, u.uDyeB, u.uDyeC][i].value;
      if (hex == null) u.uDyeW.value.setComponent(i, 0);
      else { cu.set(hex).multiplyScalar(g[i]); u.uDyeW.value.setComponent(i, 1); }
    });
  };
  const baseShirt = () => new THREE.Color(LINENS[(seed * 3 + 2) % LINENS.length]).lerp(new THREE.Color(tunic), 0.3).getHex();
  if (QT) dyeSet('qpeasant', baseShirt(), trousers, null);
  const qtMatOf = (name) => qtM[name] || skinM;
  const clothM = clothMaterial(BASE.tex.detail, BASE.tex.detail2, BASE.tex.fabs);
  const tints = clothM.userData.u.uTint.value;
  const lin = (hex) => new THREE.Color(hex);
  const set = (i, c) => tints[i].copy(c);
  set(0, lin(0xd9cdb4));
  set(1, lin(tunic));
  set(2, lin(trousers));
  set(3, lin(0x6a4128));
  set(4, lin(0x5a3a22));
  set(5, lin(SCARVES[seed % SCARVES.length]));
  set(6, lin(0x4a3020));
  set(7, lin(0x9a8a6a));
  set(8, lin(0xc8a868));
  set(9, lin(0x2a221c));
  set(10, lin(0x3e2a1c));
  const eyeR = HD && eyeMaterials(HD.eye);
  const eyeM = eyeR ? eyeR.eye : eyeMaterial(BASE.tex.eye);
  if (!HD) eyeM.userData.u.uIris.value.copy(c3(IRIS_COLORS[(seed * 5 + 2) % 8 % IRIS_COLORS.length]));
  const lashM = HD ? lashMaterialReal(HD.lash, female) : lashMaterial(BASE.tex.lash);

  // 갑옷 칸 색(v0.4.5)
  set(11, lin(ROBES[seed % ROBES.length]));
  set(12, lin(SASHES[(seed + 2) % SASHES.length]));
  set(13, lin(ROBES[seed % ROBES.length]).multiplyScalar(0.85));
  set(14, lin(0x5a3a22));
  set(15, lin(0xd8ccb0));
  set(16, lin(0xa8aeb4));
  set(17, lin(0xb8bec4));
  set(18, lin(0x6a5a46));
  set(19, lin(0xa4aab0));
  set(20, lin(0xb8a888));
  set(21, lin(0xd4a84a));
  set(22, lin(ROBES[seed % ROBES.length]).multiplyScalar(0.36));
  set(21, lin(ROBE_THREADS[(seed + 1) % ROBE_THREADS.length])); // 로브 수실(금·은)
  
  const skinned = [];
  const bindSkinned = (geometry, mat) => {
    const o = new THREE.SkinnedMesh(geometry, mat);
    root.add(o);
    o.bind(skeleton, new THREE.Matrix4());
    // 뼈 변환으로 다시 재지 않게 넉넉한 경계 구(팔 들기·구르기까지 덮는다)
    o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.45);
    o.boundingBox = new THREE.Box3(new THREE.Vector3(-1.2, -0.6, -1.2), new THREE.Vector3(1.2, 2.5, 1.2));
    o.castShadow = true;
    o.receiveShadow = true;
    skinned.push(o);
    return o;
  };
  const add = (key, mat, parent) => {
    const m = pk.meshes[key];
    if (!m) return null;
    let o;
    if (m.geometry.attributes.skinIndex) {
      o = bindSkinned(m.geometry, mat);
    } else {
      o = new THREE.Mesh(m.geometry, mat);
      (parent || root).add(o);
      o.castShadow = true;
      o.receiveShadow = true;
    }
    return o;
  };
  // 피부: 묶음(늘 보임·아래팔·정수리)마다 재질 칸. 옷이 덮으면 그 칸을 숨긴다(긴 소매·머리 장비)
  const skinGeo = pk.meshes.skin.geometry;
  const groups = pk.meshes.skin.info.groups || [];
  if (!skinGeo.groups.length && groups.length) groups.forEach(([start, count], i) => skinGeo.addGroup(start, count, i));
  const skinRegion = Object.fromEntries(groups.map((g, i) => [g[2], i]));
  const skinMats = groups.length ? groups.map(() => skinM) : skinM;
  const skin = add('skin', skinMats);
  // 기본 옷 조각
  const pieces = {};
  for (const k of ['chest_base', 'chest_base.hand', 'legs_base', 'boots']) {
    const o = add(k, QT ? qtMatOf(pk.meshes[k]?.info.material) : clothM);
    if (o) pieces[k] = o;
  }
  const lashes = add('lashes', lashM);
  if (lashes) lashes.castShadow = false;
  const teeth = HD ? add('teeth', teethMaterial(HD.teeth)) : null;
  if (teeth) teeth.visible = teeth.castShadow = false; // 입을 벌릴 때만 그린다
  const brow = HD ? add(`brow${who.brow}`, cardMaterial(HD.brows[who.brow], true, true)) : null;
  if (brow) {
    brow.castShadow = false;
    brow.renderOrder = 1;
    brow.material.userData.u.uHair.value.copy(hairC).multiplyScalar(0.7);
  }
  // Quaternius 얼굴 조각(눈썹·눈알): 전신 갑옷이면 숨긴다
  const qtFace = QT ? ['brows', 'eyes'].map((k) => add(k, qtMatOf(pk.meshes[k]?.info.material))).filter(Boolean) : [];
  for (const o of qtFace) o.castShadow = false;
  // 눈: 머리 뼈 아래 중심점(피벗)에서 돈다
  const headPos = meta.bones[meta.bones.findIndex((b) => b.name === 'head')].pos;
  const eyes = [];
  for (const k of ['eyeL', 'eyeR']) {
    const m = pk.meshes[k];
    if (!m) continue;
    const piv = new THREE.Object3D();
    const pv = m.info.pivot;
    piv.userData.side = k === 'eyeR' ? 'R' : 'L';
    piv.position.set(pv[0] - headPos[0], pv[1] - headPos[1], pv[2] - headPos[2]);
    by.head.add(piv);
    const o = new THREE.Mesh(m.geometry, eyeM);
    o.castShadow = false;
    o.receiveShadow = true;
    piv.add(o);
    if (HD) {
      const c = new THREE.Mesh(pk.meshes[k.replace('eye', 'cornea')].geometry, eyeR.cornea);
      c.renderOrder = 1;
      piv.add(c);
    }
    eyes.push(piv);
  }
  // 머리카락(머리 뼈에 고정)
  let hair = null;
  let hairReady = true;
  let hairWait = Promise.resolve();
  if (HD) {
    const col = hairC.clone();
    const empty = new THREE.BufferGeometry();
    hair = new THREE.Mesh(empty, cardMaterial(HD.brows[0], false));
    const soft = new THREE.Mesh(empty, cardMaterial(HD.brows[0], true));
    hair.castShadow = hair.receiveShadow = soft.receiveShadow = true;
    soft.renderOrder = 2;
    hair.userData.soft = soft;
    for (const o of [hair, soft]) {
      o.visible = false;
      o.material.userData.u.uHair.value.copy(col);
      by.head.add(o);
    }
    hairReady = false;
    hairWait = Promise.all([hairPack(kind, who.style), skinTexture(kind, who.skin), eyeTexture(who.eye)]).then(([h, sk, ey]) => {
      skinM.map = sk;
      eyeR.eye.map = ey;
      hair.geometry = soft.geometry = h.geometry;
      for (const o of [hair, soft]) {
        o.material.map = h.tex;
        o.updateMorphTargets();
      }
      setFace(faceNow);
      hairReady = true;
      if (hat !== undefined) { buildHat(); if (hat) hat.visible = !want.head && !knOn; }
      hair.visible = hairOn && hairReady;
      soft.visible = hair.visible && near;
    }).catch((e) => console.warn('실사 머리 조각을 못 읽음', e));
  } else if (pk.meshes.hair && B.hair) {
    // 2단: 속(알파 자르기, 그림자·깊이) + 겉(부드러운 가닥 끝, 반투명)
    const hm = hairMaterial(B.hair);
    hm.userData.u.uHair.value.copy(hairC);
    const hs = hairMaterial(B.hair, true);
    hs.userData.u.uHair.value.copy(hairC);
    const hk = `${kind}:${hStyle}`;
    const custom = hStyle !== meta.extra?.hairDefault && meta.extra?.hairs?.[hStyle];
    if (custom && !hairLoaded[hk]) hairReady = false;
    const g0 = custom && hairLoaded[hk] ? hairLoaded[hk].meshes.hair.geometry : pk.meshes.hair.geometry;
    hair = new THREE.Mesh(g0, hm);
    hair.castShadow = true;
    hair.receiveShadow = true;
    by.head.add(hair);
    const soft = new THREE.Mesh(custom && !hairLoaded[hk] ? pk.meshes.hair.geometry : g0, hs);
    soft.receiveShadow = true;
    soft.renderOrder = 2;
    by.head.add(soft);
    hair.userData.soft = soft;
    if (custom && !hairLoaded[hk]) {
      hair.visible = false;
      soft.visible = false;
      hairWait = loadHairPack(kind, hStyle).then((pk2) => {
        hairReady = true;
        if (pk2) {
          hair.geometry = pk2.meshes.hair.geometry;
          soft.geometry = pk2.meshes.hair.geometry;
        }
        if (hat !== undefined) { buildHat(); if (hat) hat.visible = !want.head && !knOn; }
        hair.visible = hairOn;
        soft.visible = hairOn && near;
      });
    }
  }

  let beard = null;
  if (QT && pk.meshes.hair) {
    const hk = `${kind}:${hStyle}`;
    const custom = hStyle !== meta.extra?.hairDefault && meta.extra?.hairs?.[hStyle];
    const src = custom && hairLoaded[hk] ? hairLoaded[hk].meshes.hair : pk.meshes.hair;
    hair = new THREE.Mesh(src.geometry, qtMatOf(src.info.material));
    hair.castShadow = true;
    hair.receiveShadow = true;
    by.head.add(hair);
    if (custom && !hairLoaded[hk]) {
      hairReady = false;
      hair.visible = false;
      hairWait = loadHairPack(kind, hStyle).then((pk2) => {
        hairReady = true;
        if (pk2) { hair.geometry = pk2.meshes.hair.geometry; hair.material = qtMatOf(pk2.meshes.hair.info.material); }
        if (hat !== undefined) { buildHat(); if (hat) hat.visible = !want.head && !knOn; }
        hair.visible = hairOn;
      });
    }
    // 수염: 남자 다섯에 하나 꼴(나이 든 사람은 둘에 하나)
    if (!female && meta.extra?.hairs?.beard && (seed % 5 === 2 || (age > 0.62 && seed % 2 === 0))) {
      loadHairPack(kind, 'beard').then((pk2) => {
        if (!pk2) return;
        beard = new THREE.Mesh(pk2.meshes.hair.geometry, qtMatOf(pk2.meshes.hair.info.material));
        beard.castShadow = true;
        beard.visible = !knOn;
        by.head.add(beard);
      });
    }
  }

  // 모자(v3.21, v3.28 손질): 맨머리 평민에게 모자를 씌운다. 챙 밑단을 눈썹 위로 올리고 앞을 들어 눈이 보이게 한다.
  // 머리 장비(투구·두건)를 입으면 숨긴다. hat 옵션: 'none'·'brim'·'cap'·'straw'·'wrap'(두건), 없으면 시드로 정한다.
  let hat = null;
  const skullBox = () => {
    const p = skinGeo.attributes.position, y0 = eyes[0].position.y + 0.045, m = 0.013;
    const b = { sx0: 9, sx1: -9, sz0: 9, sz1: -9, sy1: -9 };
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) - headPos[1];
      if (y < y0) continue;
      const x = p.getX(i) - headPos[0], z = p.getZ(i) - headPos[2];
      b.sx0 = Math.min(b.sx0, x - m); b.sx1 = Math.max(b.sx1, x + m);
      b.sz0 = Math.min(b.sz0, z - m); b.sz1 = Math.max(b.sz1, z + m);
      b.sy1 = Math.max(b.sy1, y + 0.022);
    }
    return b;
  };
  const buildHat = () => {
    if (hat) { by.head.remove(hat); hat.geometry.dispose(); hat = null; }
    const kinds = ['brim', 'cap', 'straw', null, null, null];
    const tied = hStyle === 'fbun' || hStyle === 'ftail' || hStyle === 'mtail' || (QT && (hStyle === 'buns' || hStyle === 'long')); // 묶음 머리는 모자 밑에 안 들어간다(쪽이 모자를 뚫음)
    const kindH = hatOpt === undefined || hatOpt === null ? (tied ? null : kinds[(seed * 5 + 1) % kinds.length]) : hatOpt === 'none' ? null : hatOpt;
    const hg = hair ? hair.geometry.attributes.position && hair.geometry : pk.meshes.hair?.geometry; // v3.44: 고른 머리 모양이 다 불러와진 뒤에 다시 맞춘다
    const bb = HD ? skullBox() : hg && (hg.boundingBox || (hg.computeBoundingBox(), hg.boundingBox));
    if (kindH && bb) {
      const eyeY = eyes[0] ? eyes[0].position.y : meta.extra?.eyeY ?? 0.085; // Quaternius 몸은 눈알이 피부 묶음 안에 있어 눈 높이를 묶음에 적어 둔다
      let cx = 0;
      let cz = 0;
      // v3.44: 모자 크기는 머리카락 전체(긴 머리는 옆으로 퍼진다)가 아니라 두개골 위쪽 가닥만으로 잰다
      const hp = HD ? null : hg.attributes.position;
      let sx0 = 9, sx1 = -9, sz0 = 9, sz1 = -9, sy1 = -9;
      for (let i = 0; i < (hp?.count || 0); i++) {
        const py = hp.getY(i);
        if (py < eyeY + 0.045) continue;
        const px = hp.getX(i), pz = hp.getZ(i);
        if (px < sx0) sx0 = px; if (px > sx1) sx1 = px;
        if (pz < sz0) sz0 = pz; if (pz > sz1) sz1 = pz;
        if (py > sy1) sy1 = py;
      }
      if (HD) ({ sx0, sx1, sz0, sz1, sy1 } = bb); // 실사 머리는 두개골에 맞추고 모자 속 머리는 잘라 낸다
      let rw = Math.max(0.085, (sx1 - sx0) / 2) * 1.03;
      let rd = Math.max(0.095, (sz1 - sz0) / 2) * 1.03;
      const y0 = eyeY + (QT ? 0.035 : 0.05); // 챙 밑단: 눈 위 5cm(Quaternius 몸은 이마가 낮아 3.5cm)
      let top = Math.max(sy1, y0 + 0.07) - 0.026; // 꼭대기가 머리 위로 1cm 남짓만 뜨게
      if (QT && kindH === 'wrap') {
        // v3.61: 두건 속 머리는 잘라 내므로 머리 부피를 다 따라가지 않는다(높이·폭 상한). 예전엔 곧은 통이 머리 위에 떠 보라 덩어리처럼 보였다
        rw = Math.min(rw, 0.112);
        rd = Math.min(rd, 0.125);
        top = Math.min(top + 0.012, eyeY + 0.14);
      }
      cx = (sx0 + sx1) / 2;
      cz = (sz0 + sz1) / 2;
      const prof = [];
      const add = (r, y) => prof.push(new THREE.Vector2(r, y));
      let col = 0x4a3a2a;
      let tilt = 0;
      let tiltY = 0; // 기울일 때 도는 높이
      let wrapDrop = null; // 두건 자락: 뒤·옆 아랫단을 늘어뜨린다(v3.61)
      if (kindH === 'brim') {
        col = [0x3a2f26, 0x4b3b2c, 0x2e3438, 0x52402a][seed % 4];
        tilt = -0.11;
        add(0.001, top + 0.04); add(rw * 0.55, top + 0.036); add(rw * 0.9, top + 0.0); add(rw * 1.03, y0 + 0.02);
        add(rw * 1.04 + 0.085, y0 - 0.004); add(rw * 1.04 + 0.1, y0 + 0.006);
        add(rw * 1.0 + 0.085, y0 + 0.01); add(rw * 0.97, y0 + 0.03); add(rw * 0.86, top - 0.012); add(rw * 0.52, top + 0.024); add(0.001, top + 0.03);
      } else if (kindH === 'straw') {
        col = 0xcdb678;
        tilt = -0.13;
        add(0.001, top + 0.03); add(rw * 0.6, top + 0.026); add(rw * 0.93, top - 0.01); add(rw * 1.03, y0 + 0.015);
        add(rw * 1.04 + 0.125, y0 - 0.03); add(rw * 1.04 + 0.14, y0 - 0.018);
        add(rw * 1.0 + 0.125, y0 - 0.014); add(rw * 0.97, y0 + 0.03); add(rw * 0.9, top - 0.02); add(rw * 0.55, top + 0.016); add(0.001, top + 0.02);
      } else if (kindH === 'wrap') {
        // 두건: 머리에 붙는 얕은 둥근 천. 뒤에 매듭 꼬리가 달린다.
        col = WRAP_COLORS[seed % WRAP_COLORS.length];
        if (HD) col = new THREE.Color(col).lerp(new THREE.Color(0x4a4036), 0.35).getHex(); // 물 빠진 천
        const yw = eyeY + 0.05;
        if (QT || HD) {
          // v3.61: 둥근 머릿수건. 이마 위 말린 단 + 두개골을 따라 덮는 반구, 뒤로 기울여 뒤통수까지 덮는다(예전엔 곧은 통이라 모자처럼 떴다)
          const R0 = rw * 1.02;
          add(rw * 0.98, yw - 0.006); add(rw * 1.07, yw + 0.004); add(rw * 1.075, yw + 0.016); add(R0, yw + 0.024);
          const nr = HD ? 18 : 7;
          for (let i = 1; i <= nr; i++) {
            const a = (i / nr) * Math.PI / 2;
            add(Math.max(0.001, R0 * Math.pow(Math.cos(a), 0.8)), yw + 0.024 + (top + 0.014 - yw - 0.024) * Math.pow(Math.sin(a), 1.5));
          }
          wrapDrop = { yw, top };
        } else {
          add(rw * 1.0, yw - 0.004); add(rw * 1.03, yw + 0.012); add(rw * 1.02, yw + 0.04); add(rw * 1.0, top - 0.03);
          add(rw * 0.84, top + 0.006); add(rw * 0.5, top + 0.02); add(0.001, top + 0.024);
        }
      } else if (HD) {
        // 납작모자: 띠 위로 부푼 둥근 몸통
        col = [0x5b5a50, 0x3a4a52, 0x6a5a44][seed % 3];
        tilt = -0.06;
        add(0.001, top + 0.022); add(rw * 0.4, top + 0.02); add(rw * 0.75, top + 0.008); add(rw * 1.0, top - 0.012); add(rw * 1.1, top - 0.034);
        add(rw * 1.1, y0 + 0.03); add(rw * 1.03, y0 + 0.012); add(rw * 1.01, y0 - 0.004); add(rw * 0.97, y0 - 0.004); add(rw * 0.97, y0 + 0.02);
      } else {
        col = [0x5b5a50, 0x3a4a52, 0x6a5a44][seed % 3];
        add(0.001, top + 0.03); add(rw * 0.7, top + 0.025); add(rw * 1.0, top - 0.02); add(rw * 1.05, y0 + 0.01);
        add(rw * 1.0, y0 - 0.005); add(rw * 0.93, top - 0.02); add(rw * 0.65, top + 0.012); add(0.001, top + 0.018);
      }
      // 모자 속 머리를 자를 자리: 두건은 천 선 위를 다, 다른 모자는 챙 밑단 조금 위부터(둘레는 모자보다 살짝 좁게)
      hatClip = kindH === 'wrap' && QT ? { y: eyeY + 0.07, slope: 0.6, cx, cz, rx: rw * 1.02, rz: rd * 1.1 } : kindH === 'wrap' ? { y: eyeY + 0.07, cx, cz, rx: rw * 1.02, rz: rd * 1.02 } : { y: y0 + 0.012, cx, cz, rx: rw * 0.97, rz: rd * 0.97 };
      if (HD) hatClip = { cx, cz, rx: rw, rz: rd, cut: kindH === 'wrap' ? [eyeY + 0.066, 0, 0.082, 0.022] : [y0 + 0.03, -tilt * rd, 0, 0] };
      const geo = new THREE.LatheGeometry(prof, HD ? 56 : 28);
      geo.scale(1, 1, rd / rw);
      if (tilt) { geo.translate(0, -tiltY, 0); geo.rotateX(tilt); geo.translate(0, tiltY, 0); } // 앞챙을 들어 올려 눈 앞을 비운다
      if (wrapDrop) {
        // 이마는 그대로, 옆은 조금, 뒤통수는 목덜미 쪽까지 내린다(아래 단일수록 많이)
        const gp = geo.attributes.position;
        for (let i = 0; i < gp.count; i++) {
          const x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i);
          const w = Math.pow(Math.min(1, Math.max(0, (wrapDrop.top - y) / (wrapDrop.top - wrapDrop.yw))), 1.4);
          const back = Math.max(0, -z / rd), side = Math.abs(x) / rw;
          gp.setY(i, y - w * (back * 0.085 + side * 0.025));
          let zz = z - w * back * 0.012;
          if (HD) {
            // 천 주름: 이마에서 뒤 매듭 쪽으로 비스듬히 모이는 골. 정수리로 갈수록 잦아든다
            const an = Math.atan2(Math.abs(x), z), t = (y - wrapDrop.yw) / (wrapDrop.top - wrapDrop.yw);
            const f = Math.sin(t * 15 + an * 2.6 + seed) * 0.6 + Math.sin(t * 27 - an * 3.7 + seed * 2.1 + Math.sign(x)) * 0.4;
            const k = 1 + 0.03 * f * Math.min(1, Math.max(0, t) * 6) * Math.min(1, (1.02 - t) * 2.5) * (0.4 + 0.6 * Math.min(1, an / 1.5));
            gp.setX(i, x * k);
            zz *= k;
          }
          gp.setZ(i, zz);
        }
      }
      geo.translate(cx, 0, cz);
      geo.computeVertexNormals();
      if (HD) {
        // 돌려 깎은 면의 이음매(정면)에서 법선이 갈라져 챙에 턱이 져 보였다
        const n = geo.attributes.normal, k = prof.length, e = n.count - k;
        for (let i = 0; i < k; i++) {
          const v = new THREE.Vector3().fromBufferAttribute(n, i).add(new THREE.Vector3().fromBufferAttribute(n, e + i)).normalize();
          n.setXYZ(i, v.x, v.y, v.z);
          n.setXYZ(e + i, v.x, v.y, v.z);
        }
      }
      const hm = HD ? hatMaterial(kindH, col) : new THREE.MeshStandardMaterial({ color: col, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
      hat = new THREE.Mesh(geo, hm);
      hat.castShadow = true;
      hat.receiveShadow = true;
      hat.userData.kind = kindH;
      if (kindH === 'cap') {
        // 앞챙(얼굴 쪽 +z): 눈썹 위에 얹고 살짝 든다
        const pk2 = HD ? new THREE.Mesh(peakGeometry(rw, rd), hm) : new THREE.Mesh(new THREE.BoxGeometry(rw * 1.45, 0.011, 0.05), hm);
        if (HD) pk2.position.set(cx, y0 + 0.012 + 0.06 * rd, cz);
        else {
          pk2.position.set(cx, y0 + 0.016, cz + rd * 1.05 + 0.012);
          pk2.rotation.x = -0.12;
        }
        hat.add(pk2);
      }
      if (kindH === 'wrap') {
        const yw = eyeY + 0.05;
        for (const [dx, len, rz] of [[-0.012, 0.11, 0.12], [0.014, 0.085, -0.1]]) {
          const tail = new THREE.Mesh(HD ? tailGeometry(len, dx * 40) : new THREE.BoxGeometry(0.024, len, 0.006), hm);
          tail.position.set(cx + dx, yw + (QT || HD ? -0.005 : 0.03) - len / 2, cz - rd * (QT || HD ? 1.08 : 1.15) - 0.01);
          tail.rotation.z = rz;
          hat.add(tail);
        }
      }
      by.head.add(hat);
    }
    applyHairClip();
  };
  let hatClip = null;
  function applyHairClip() {
    if (HD) {
      const c = hat && hatClip;
      hair.castShadow = !c; // 잘린 머리가 모자에 그림자를 드리우지 않게
      for (const o of [hair, hair.userData.soft]) {
        const u = o.material.userData.u;
        if (c) { u.uCutC.value.set(c.cx, c.cz, c.rx, c.rz); u.uCut.value.set(...c.cut); } else u.uCut.value.set(9, 0, 0, 0);
      }
      return;
    }
    if (!QT || !hair) return;
    const c = hat ? hatClip : null;
    if (c && !hair.material.userData.clip) hair.material = hairClipMaterial(hair.material);
    const u = hair.material.userData.clip;
    if (!u) return;
    if (c) { u.uClip.value.set(c.cx, c.cz, c.rx, c.rz); u.uClipY.value.set(c.y, c.slope || 0); } else u.uClipY.value.set(99, 0);
  }
  buildHat();
  // 소품(v3.28): 앞치마·가죽 가방·망토. 몸에 붙인 채 그대로 따라 움직인다.
  const accObjs = [];
  for (const k of Array.isArray(acc) ? acc : acc ? [acc] : []) {
    const bi = (name) => meta.bones.find((b) => b.name === name);
    const o = buildAcc(k, { seed, female: kind === 'f', height: meta.extra?.height, bonePos: bi(k === 'apron' ? 'hips' : k === 'satchel' ? 'spine' : 'chest').pos });
    if (!o) continue;
    by[o.bone].add(o.obj);
    accObjs.push({ kind: k, obj: o.obj });
  }
  // 멀리 있으면 잔 부품(속눈썹·눈알·머리카락 부드러운 끝)을 끈다
  let near = true;
  let hairOn = true;
  let knOn = false; // 전신 갑옷을 입었으면 눈·속눈썹·모자가 켜지지 않는다
  const lod = (dist, nearD = 22) => {
    const n = dist < nearD;
    if (n === near) return;
    near = n;
    if (lashes) lashes.visible = n && !knOn;
    if (brow) brow.visible = n && !knOn;
    for (const e of eyes) e.visible = n && !knOn;
    if (hair?.userData.soft) hair.userData.soft.visible = n && hairOn && hairReady;
  };
  // 옷 입히기(v0.4.5): 머리·몸통·다리 칸마다 갑옷 종류(robe·light·heavy) 또는 null(기본 옷·맨머리)
  let knightMesh = null;
  let knightBad = false; // 외부 갑옷을 못 읽으면 예전 중갑 조각으로 되돌린다
  let want = { head: null, chest: null, legs: null };
  let outfitVer = 0;
  function pieceMesh(key, pack) {
    if (pieces[key]) return pieces[key];
    const m = pack?.meshes[key];
    if (!m) return null;
    const o = bindSkinned(m.geometry, QT ? qtMatOf(m.material) : clothM);
    o.visible = false;
    pieces[key] = o;
    const h = QT && pack.meshes[key + '.hand'];
    if (h) {
      const oh = bindSkinned(h.geometry, qtM.qhand);
      oh.visible = false;
      pieces[key + '.hand'] = oh;
    }
    return o;
  }
  function applyOutfit() {
    const w = want;
    const KN = w.chest === 'heavy' && !knightBad; // v3.46: 중갑 몸통은 외부 전신 갑옷 한 벌(투구·팔·다리 포함)
    const show = KN ? {} : {
      chest: w.chest ? `chest_${w.chest}` : 'chest_base',
      legs: w.legs ? `legs_${w.legs}` : 'legs_base',
      head: w.head ? `head_${w.head}` : null,
    };
    for (const [slot, key] of Object.entries(show)) {
      if (!key || pieces[key] || key.endsWith('_knight')) continue;
      const cls = key.split('_')[1];
      const pack = loadedPacks[`${kind}:${cls}`];
      if (!pack) return false; // 아직 읽는 중
      pieceMesh(key, pack);
    }
    const on = new Set(Object.values(show).filter(Boolean));
    for (const [key, o] of Object.entries(pieces)) {
      if (key === 'boots') continue;
      o.visible = on.has(key.split('.')[0]);
    }
    // 피부 칸: 긴 소매면 아래팔, 머리 장비면 정수리·귀를 숨긴다
    if (Array.isArray(skin.material)) {
      const mats = skin.material.slice();
      if (skinRegion.forearm !== undefined) mats[skinRegion.forearm] = w.chest ? HIDDEN : skinM;
      if (skinRegion.scalp !== undefined) mats[skinRegion.scalp] = w.head ? HIDDEN : skinM;
      skin.material = mats;
    }
    // 외부 갑옷(v3.46): 온몸 한 벌. 피부·눈·머리·모자·기본 장화를 숨기고 갑옷 하나만 보인다
    const kn = KN;
    knOn = kn;
    if (kn) {
      const kp = loadedPacks[`${kind}:knight`];
      if (!kp) return false;
      if (!knightMesh) knightMesh = bindSkinned(kp.meshes.knight.geometry, knightMaterial(kp.meta.textures));
    }
    if (knightMesh) knightMesh.visible = kn;
    skin.visible = !kn;
    if (lashes) lashes.visible = !kn && near;
    if (brow) brow.visible = !kn && near;
    for (const e of eyes) e.visible = !kn;
    if (pieces.boots) pieces.boots.visible = !kn;
    for (const o of qtFace) o.visible = !kn;
    if (beard) beard.visible = !kn;
    if (kn) for (const o of Object.values(pieces)) o.visible = false;
    hairOn = !w.head && !kn;
    if (hat) hat.visible = !w.head && !kn;
    dyeOuter();
    if (robeOn && !kn && !skirt && pk.meshes.legs_base) skirt = bindSkinned(skirtGeometry(kind, pk.meshes.legs_base.geometry, meta.bones), qtM.qranger);
    if (skirt) skirt.visible = robeOn && !kn;
    if (hair) {
      hair.visible = hairOn && hairReady;
      if (hair.userData.soft) hair.userData.soft.visible = hairOn && near && hairReady;
    }
    return true;
  }
  // Quaternius 무료판에는 옷이 농부·레인저 둘뿐이다: 로브·경갑·중갑 머리·다리 → 레인저, 마을 겉옷 → 농부(기본), 중갑 몸통 → 전신 갑옷
  const qc = (c, slot) => (!QT || !c ? c || null : c === 'smock' ? null : c === 'heavy' && slot === 'chest' ? 'heavy' : 'light');
  // 레인저 옷 칠하기: 로브면 로브 색, NPC면 정해 둔 색, 아니면 원래 초록
  function dyeOuter() {
    if (!QT) return;
    const t = npcTint || {};
    if (robeOn) {
      const rc = t.robe || ROBES_QT[seed % ROBES_QT.length];
      dyeSet('qranger', null, rc, t.hood || rc);
    } else if (npcTint) {
      const g = t.hood || t.linen || t.pad || t.vest || t.robe || null;
      dyeSet('qranger', null, g, t.trousers || t.pad || g);
    } else dyeSet('qranger', null, null, null);
  }
  function setOutfit(o = {}) {
    robeOn = QT && o.chest === 'robe';
    want = { head: qc(o.head, 'head'), chest: qc(o.chest, 'chest'), legs: qc(o.legs, 'legs') };
    const ver = ++outfitVer;
    const wantKn = want.chest === 'heavy' && !knightBad;
    const need = [...new Set(wantKn ? ['knight'] : [want.head, want.chest, want.legs].filter(Boolean))].filter((c) => !loadedPacks[`${kind}:${c}`]);
    if (!need.length) {
      applyOutfit();
      return Promise.resolve(true);
    }
    return Promise.all(need.map((c) => loadClassPack(kind, c).then((pk2) => { if (pk2) loadedPacks[`${kind}:${c}`] = pk2; else if (c === 'knight') knightBad = true; })))
      .then(() => (ver === outfitVer ? (knightBad && want.chest === 'heavy' ? setOutfit(want) : applyOutfit()) : false));
  }
  const morphIdx = {};
  (pk.meshes.skin?.morphs || []).forEach((n, i) => { morphIdx[n] = i; });
  const setMorph = (name, v) => {
    if (HD) { // 조각마다 가진 모프가 다르다
      if (name === 'eOpen') teeth.visible = v > 0.03 && near && !knOn;
      for (const [o, names] of [[skin, pk.meshes.skin.morphs], [lashes, pk.meshes.lashes.morphs], [brow, pk.meshes[`brow${who.brow}`].morphs], [teeth, pk.meshes.teeth.morphs]]) {
        const i = names.indexOf(name);
        if (i >= 0) o.morphTargetInfluences[i] = v;
      }
      const hi = hair.geometry.userData.morphs?.indexOf(name) ?? -1;
      if (hi >= 0) hair.morphTargetInfluences[hi] = hair.userData.soft.morphTargetInfluences[hi] = v;
      return;
    }
    const i = morphIdx[name];
    if (i === undefined) return;
    for (const o of [skin, lashes]) if (o && o.morphTargetInfluences) o.morphTargetInfluences[i] = v;
  };

  // 얼굴(v3.31): 모프 영향을 넣고, 눈알은 눈 둘레 피부가 움직인 만큼(이동·크기) 따라가게 한다
  const faceEye = (HD ? HD.pk : pk).meta.extra.faceEye || {};
  let faceNow = null;
  const eyeBase = eyes.map((p) => p.position.clone());
  const setFace = (f) => {
    faceNow = f;
    if (HD) f = { ...f, fAge: 0, ...who.morph };
    const t = [[0, 0, 0, 0], [0, 0, 0, 0]];
    for (const k of HD ? FACE_KEYS.concat(RACES) : FACE_KEYS) {
      const v = f?.[k] || 0;
      setMorph(k, v);
      const fe = faceEye[k];
      if (!fe || !v) continue;
      ['L', 'R'].forEach((side, j) => { if (fe[side]) for (let c = 0; c < 4; c++) t[j][c] += fe[side][c] * v; });
    }
    eyes.forEach((p, i) => {
      const e = t[p.userData.side === 'R' ? 1 : 0];
      p.position.set(eyeBase[i].x + e[0], eyeBase[i].y + e[1], eyeBase[i].z + e[2]);
      p.scale.setScalar(1 + e[3]);
    });
  };
  setFace(face || faceOf(seed, female, { age }));

  const armL = { sh: by.shL, el: by.elL, hand: by.handL, clav: by.clavL };
  const armR = { sh: by.shR, el: by.elR, hand: by.handR, clav: by.clavR };
  const legL = { th: by.thL, kn: by.knL, ft: by.ftL };
  const legR = { th: by.thR, kn: by.knR, ft: by.ftR };
  const grip = meta.extra.gripR || [0, -0.085, 0.012];

  const M = {
    wood: new THREE.MeshStandardMaterial({ color: 0x6e4c30, roughness: 0.7 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.32, metalness: 0.92 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xc27a4a, roughness: 0.34, metalness: 0.9 }),
    // 안개강(v2.3): 푸른 강철에 영맥 빛이 옅게 돈다
    mist: new THREE.MeshStandardMaterial({ color: 0x8fb2c8, roughness: 0.24, metalness: 0.92, emissive: 0x1b5a6e, emissiveIntensity: 0.35 }),
    mistWood: new THREE.MeshStandardMaterial({ color: 0x3a2a24, roughness: 0.55, emissive: 0x123848, emissiveIntensity: 0.4 }),
    // 심장강(v3.3): 붉은 금빛 강철, 속에서 불씨가 비친다
    heart: new THREE.MeshStandardMaterial({ color: 0xc87a4a, roughness: 0.22, metalness: 0.95, emissive: 0x8a2a10, emissiveIntensity: 0.55 }),
    heartWood: new THREE.MeshStandardMaterial({ color: 0x3a1e18, roughness: 0.5, emissive: 0x6a2010, emissiveIntensity: 0.5 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x4b3020, roughness: 0.62 }),
    stoneM: new THREE.MeshStandardMaterial({ color: 0x7d7870, roughness: 0.9 }),
    body: skinM,
    cloth: clothM,
    hair: hair && !QT ? [hair.material, hair.userData.soft?.material].filter(Boolean) : [],
  };
  const mesh = (geo, m) => {
    const o = new THREE.Mesh(geo, m);
    o.castShadow = true;
    o.receiveShadow = true;
    return o;
  };

  // 도구(오른손)
  const tools = {};
  const handle = (len) => P(new THREE.CylinderGeometry(0.018, 0.022, len, 8), 0xffffff, { y: len / 2 - 0.08 });
  tools.logging = new THREE.Group();
  tools.logging.add(mesh(merge([handle(0.72)]), M.wood));
  tools.logging.add(mesh(merge([P(new THREE.BoxGeometry(0.03, 0.11, 0.17), 0xffffff, { y: 0.58, z: 0.07 }), P(new THREE.BoxGeometry(0.012, 0.16, 0.06), 0xffffff, { y: 0.58, z: 0.17 })]), M.metal));
  tools.mining = new THREE.Group();
  tools.mining.add(mesh(merge([handle(0.75)]), M.wood));
  tools.mining.add(mesh(merge([P(new THREE.CylinderGeometry(0.018, 0.03, 0.55, 6), 0xffffff, { y: 0.62, rx: Math.PI / 2, sz: 1 }), P(new THREE.BoxGeometry(0.06, 0.07, 0.07), 0xffffff, { y: 0.62 })]), M.metal));
  tools.harvesting = new THREE.Group();
  tools.harvesting.add(mesh(merge([handle(0.36)]), M.wood));
  tools.harvesting.add(mesh(merge([P(new THREE.TorusGeometry(0.15, 0.012, 4, 14, Math.PI * 1.15), 0xffffff, { y: 0.3, z: 0.12, ry: Math.PI / 2, rz: 0.3 })]), M.metal));
  for (const t of Object.values(tools)) {
    t.visible = false;
    t.rotation.x = Math.PI / 2;
    t.position.set(grip[0], grip[1], grip[2]);
    armR.hand.add(t);
  }
  // 무기(v0.3): 돌 몽둥이, 한손검·전투 도끼·창(구리·철)
  const weapons = {};
  const gemMat = new THREE.MeshStandardMaterial({ color: 0x7fd6ff, emissive: 0x2a7aa8, emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.1 });
  const w = (key, list) => {
    const g = new THREE.Group();
    for (const [geo, m] of list) g.add(mesh(merge(geo), m));
    g.visible = false;
    g.rotation.x = Math.PI / 2;
    g.position.set(grip[0], grip[1], grip[2]);
    armR.hand.add(g);
    weapons[key] = g;
  };
  w('club_0', [
    [[P(new THREE.CylinderGeometry(0.03, 0.022, 0.62, 8), 0xffffff, { y: 0.23 })], M.wood],
    [[P(new THREE.DodecahedronGeometry(0.085, 0), 0xffffff, { y: 0.55, sx: 1.1, sz: 0.9 })], M.stoneM],
  ]);
  for (const [tier, metal] of [[1, M.copper], [2, M.metal], [3, M.mist], [4, M.heart]]) {
    w(`sword_${tier}`, [
      [[P(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 8), 0xffffff, { y: 0.0 })], M.leather],
      [[P(new THREE.BoxGeometry(0.17, 0.025, 0.04), 0xffffff, { y: 0.09 }), P(new THREE.BoxGeometry(0.05, 0.6, 0.012), 0xffffff, { y: 0.4 }), P(new THREE.ConeGeometry(0.025, 0.09, 4), 0xffffff, { y: 0.74, sz: 0.25 })], metal],
    ]);
    w(`axe_${tier}`, [
      [[P(new THREE.CylinderGeometry(0.022, 0.026, 0.86, 8), 0xffffff, { y: 0.32 })], M.wood],
      [[P(new THREE.BoxGeometry(0.03, 0.12, 0.1), 0xffffff, { y: 0.68, z: 0.05 }), P(new THREE.CylinderGeometry(0.15, 0.15, 0.022, 14, 1, false, 0, Math.PI), 0xffffff, { y: 0.68, z: 0.1, rz: Math.PI / 2, ry: Math.PI / 2 })], metal],
    ]);
    // 전투 망치(v1.1): 굵은 자루에 네모 쇠머리
    w(`hammer_${tier}`, [
      [[P(new THREE.CylinderGeometry(0.024, 0.028, 0.92, 8), 0xffffff, { y: 0.34 })], M.wood],
      [[P(new THREE.BoxGeometry(0.13, 0.15, 0.26), 0xffffff, { y: 0.76 }), P(new THREE.BoxGeometry(0.15, 0.03, 0.28), 0xffffff, { y: 0.69 })], metal],
    ]);
    // 지팡이(v1.2): 긴 나무 자루 끝에 보석(구리 띠·철 띠)
    w(`staff_${tier}`, [
      [[P(new THREE.CylinderGeometry(0.02, 0.026, 1.55, 8), 0xffffff, { y: 0.42 }), P(new THREE.TorusGeometry(0.06, 0.014, 5, 10), 0xffffff, { y: 1.22, rx: Math.PI / 2 })], M.wood],
      [[P(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 8), 0xffffff, { y: 1.16 })], metal],
      [[P(new THREE.OctahedronGeometry(0.055, 0), 0xffffff, { y: 1.27, sy: 1.5 })], gemMat],
    ]);
    w(`spear_${tier}`, [
      [[P(new THREE.CylinderGeometry(0.018, 0.022, 1.6, 8), 0xffffff, { y: 0.45 })], M.wood],
      [[P(new THREE.ConeGeometry(0.045, 0.26, 4), 0xffffff, { y: 1.37, sz: 0.3 }), P(new THREE.CylinderGeometry(0.026, 0.026, 0.06, 8), 0xffffff, { y: 1.23 })], metal],
    ]);
  }
  // 방패(v1.1): 검과 방패를 들면 왼팔에 둥근 나무 방패
  const shields = {};
  for (const [tier, metal] of [[1, M.copper], [2, M.metal], [3, M.mist], [4, M.heart]]) {
    const g = new THREE.Group();
    g.add(mesh(merge([P(new THREE.CylinderGeometry(0.25, 0.25, 0.035, 18), 0xffffff, { rx: Math.PI / 2 })]), M.wood));
    g.add(mesh(merge([P(new THREE.TorusGeometry(0.25, 0.018, 5, 22), 0xffffff, {}), P(new THREE.SphereGeometry(0.06, 10, 6), 0xffffff, { z: -0.03, sz: 0.6 })]), metal));
    g.visible = false;
    g.position.set(-0.02, 0.02, 0.09);
    g.rotation.y = Math.PI / 2;
    armL.hand.add(g);
    shields[`sword_${tier}`] = g;
  }
  // 활(v1.2): 왼손에 쥐는 굽은 활대와 시위
  // 활의 틀: y = 활대 세로, +z = 과녁 쪽(가운데 손잡이가 원점). 손 방향과 상관없이 몸 방향에 맞춰 세운다(upright)
  for (const [tier, limb] of [[1, M.wood], [2, M.leather], [3, M.mistWood], [4, M.heartWood]]) {
    const g = new THREE.Group();
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -0.62, -0.16), new THREE.Vector3(0, 0, 0.16), new THREE.Vector3(0, 0.62, -0.16));
    const limbGeo = new THREE.TubeGeometry(curve, 16, 0.016, 5, false);
    g.add(mesh(merge([P(limbGeo, 0xffffff, {}), P(new THREE.CylinderGeometry(0.024, 0.024, 0.13, 6), 0xffffff, {})]), limb));
    g.add(mesh(merge([P(new THREE.CylinderGeometry(0.003, 0.003, 1.24, 3), 0xffffff, { z: -0.16 })]), M.leather));
    g.visible = false;
    g.userData.upright = true;
    armL.hand.add(g);
    shields[`bow_${tier}`] = g;
  }
  // 몸 방향으로 세우는 왼손 물건(활): 위치는 왼손, 방향은 몸(살짝 앞으로 기울임)
  const _bq = new THREE.Quaternion();
  const _bh = new THREE.Quaternion();
  const _tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, 0, 0.12));
  function aimOff() {
    for (const g of Object.values(shields)) {
      if (!g.visible || !g.userData.upright) continue;
      root.updateMatrixWorld(true);
      root.getWorldQuaternion(_bq).multiply(_tilt);
      armL.hand.getWorldQuaternion(_bh).invert();
      g.quaternion.copy(_bh.multiply(_bq));
      g.position.copy(gripL);
    }
  }
  // 손에 드는 소품(v0.4.9): 가죽 칼·망치·톱·국자, 먹을 것(고기·산딸기 말랭이·국그릇)
  const props = {};
  const pr = (key, list) => {
    const g = new THREE.Group();
    for (const [geo, m] of list) g.add(mesh(merge(geo), m));
    g.visible = false;
    g.rotation.x = Math.PI / 2;
    g.position.set(grip[0], grip[1], grip[2]);
    armR.hand.add(g);
    props[key] = g;
  };
  const red = new THREE.MeshStandardMaterial({ color: 0x9a1c2c, roughness: 0.45 });
  const meat = new THREE.MeshStandardMaterial({ color: 0x7a3e22, roughness: 0.55 });
  const bone = new THREE.MeshStandardMaterial({ color: 0xe6dcc4, roughness: 0.6 });
  const soup = new THREE.MeshStandardMaterial({ color: 0x5a6a2a, roughness: 0.3 });
  pr('knife', [
    [[P(new THREE.CylinderGeometry(0.016, 0.018, 0.11, 8), 0xffffff, { y: 0.0 })], M.leather],
    [[P(new THREE.BoxGeometry(0.008, 0.17, 0.032), 0xffffff, { y: 0.14, z: 0.006 }), P(new THREE.ConeGeometry(0.016, 0.05, 4), 0xffffff, { y: 0.245, sz: 0.25 })], M.metal],
  ]);
  pr('hammer', [
    [[P(new THREE.CylinderGeometry(0.016, 0.02, 0.36, 8), 0xffffff, { y: 0.1 })], M.wood],
    [[P(new THREE.BoxGeometry(0.05, 0.06, 0.13), 0xffffff, { y: 0.27, z: 0.01 })], M.metal],
  ]);
  pr('saw', [
    [[P(new THREE.BoxGeometry(0.04, 0.12, 0.05), 0xffffff, { y: 0.0 })], M.wood],
    [[P(new THREE.BoxGeometry(0.004, 0.5, 0.1), 0xffffff, { y: 0.3, z: 0.03 })], M.metal],
  ]);
  pr('ladle', [
    [[P(new THREE.CylinderGeometry(0.012, 0.014, 0.5, 6), 0xffffff, { y: 0.2 }), P(new THREE.SphereGeometry(0.045, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0xffffff, { y: 0.46, rx: Math.PI })], M.wood],
  ]);
  pr('meat', [
    [[P(new THREE.SphereGeometry(0.05, 10, 8), 0xffffff, { y: 0.07, sy: 1.4 })], meat],
    [[P(new THREE.CylinderGeometry(0.012, 0.014, 0.08, 6), 0xffffff, { y: -0.01 })], bone],
  ]);
  pr('berry', [
    [[...[[0, 0.03, 0], [0.025, 0.04, 0.01], [-0.02, 0.045, -0.01], [0.005, 0.06, 0.02], [-0.01, 0.025, 0.025]].map(([x, y, z]) => P(new THREE.SphereGeometry(0.016, 8, 6), 0xffffff, { x, y, z }))], red],
  ]);
  pr('bowl', [
    [[P(new THREE.CylinderGeometry(0.075, 0.05, 0.055, 14, 1, true), 0xffffff, { y: 0.03 }), P(new THREE.CylinderGeometry(0.05, 0.05, 0.008, 14), 0xffffff, { y: 0.004 })], M.wood],
    [[P(new THREE.CylinderGeometry(0.07, 0.07, 0.006, 14), 0xffffff, { y: 0.045 })], soup],
  ]);
  for (const g of Object.values(props)) g.traverse((o) => { if (o.material) o.material.side = THREE.DoubleSide; });
  let shownProp = null;
  function showProp(key) {
    if (key === shownProp) return;
    if (shownProp && props[shownProp]) props[shownProp].visible = false;
    shownProp = key && props[key] ? key : null;
    if (shownProp) props[shownProp].visible = true;
  }

  // 두 손으로 쥐는 도구·무기(v0.4.8): 손잡이가 두 손을 지나게 돌린다.
  // 모션 캡처 손목은 아래팔을 따르기만 해서, 오른손에만 붙이면 도끼날이 엉뚱한 쪽을 본다.
  // from→to 방향이 손잡이(+y), 몸 옆축이 날의 면(+x)이 되게. 두 손이 멀면(한 손 동작) 오른손 방향 그대로.
  const TWO = {
    logging: { mode: 'radial' }, mining: { mode: 'radial' },
    axe_1: { mode: 'radial' }, axe_2: { mode: 'radial' }, club_0: { mode: 'radial' },
    sword_1: { mode: 'radial', far: 0.3 }, sword_2: { mode: 'radial', far: 0.3 },
    hammer_1: { mode: 'radial' }, hammer_2: { mode: 'radial' },
    staff_1: { mode: 'line', far: 0.25 }, staff_2: { mode: 'line', far: 0.25 },
    spear_1: { mode: 'line', far: 0.9 }, spear_2: { mode: 'line', far: 0.9 },
    // 한 손 소품: 오른어깨 → 오른손 쪽으로(톱날·국자가 앞·아래를 본다)
    saw: { mode: 'arm' }, ladle: { mode: 'arm' }, knife: { mode: 'arm', tilt: 0.5 },
  };
  const gripL = new THREE.Vector3(-grip[0], grip[1], grip[2]);
  const gripRv = new THREE.Vector3(grip[0], grip[1], grip[2]);
  const _pR = new THREE.Vector3();
  const _pL = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const _d = new THREE.Vector3();
  const _x = new THREE.Vector3();
  const _z = new THREE.Vector3();
  const _m = new THREE.Matrix4();
  const _qw = new THREE.Quaternion();
  const _qp = new THREE.Quaternion();
  const _q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  const _o = new THREE.Vector3();
  const _t = new THREE.Vector3();
  // radial: 손잡이 = 두 어깨 가운데 → 두 손 가운데 방향(내려찍을 때 날이 앞·아래로, 들 때 머리 위로)
  // line: 손잡이 = 오른손 → 왼손(창처럼 두 손이 길게 벌어진 경우)
  // over: 동작 묶음이 정한 자루 방향 { dir: [x,y,z](뿌리 공간), up: 날 면 방향, at: 'R'|'L'|'mid' }
  function aimHeld(over = null) {
    let g = null;
    let key = null;
    if (shownProp) {
      g = props[shownProp];
      key = shownProp;
    }
    if (!g) for (const [k, t] of Object.entries(tools)) if (t.visible) { g = t; key = k; }
    if (!g) for (const [k, t] of Object.entries(weapons)) if (t.visible) { g = t; key = k; }
    if (!g) return;
    const cfg = TWO[key];
    if (!cfg && !over) return;
    root.updateMatrixWorld(true);
    _pR.copy(gripRv).applyMatrix4(armR.hand.matrixWorld);
    _pL.copy(gripL).applyMatrix4(armL.hand.matrixWorld);
    if (over) {
      _d.set(over.dir[0], over.dir[1], over.dir[2]).applyQuaternion(root.quaternion);
      if (over.at === 'mid') _o.addVectors(_pR, _pL).multiplyScalar(0.5).addScaledVector(_d, -0.12);
      else _o.copy(over.at === 'L' ? _pL : _pR);
      const up = over.up || [1, 0, 0];
      _x.set(up[0], up[1], up[2]).applyQuaternion(root.quaternion);
      _x.addScaledVector(_d, -_x.dot(_d));
      if (_x.lengthSq() < 1e-6) _x.set(0, 0, 1).applyQuaternion(root.quaternion);
      _x.normalize();
      _z.crossVectors(_x, _d);
      _m.makeBasis(_x, _d, _z);
      _qw.setFromRotationMatrix(_m);
      armR.hand.getWorldQuaternion(_qp).invert();
      g.quaternion.copy(_qw.premultiply(_qp));
      armR.hand.worldToLocal(_o);
      g.position.copy(_o);
      return;
    }
    if (cfg.mode === 'arm') {
      // 아래팔 방향을 따라 앞으로 뻗게(손목을 곧게 편 모양), tilt만큼 아래로
      armR.el.getWorldPosition(_s);
      _d.subVectors(_pR, _s).normalize();
      _t.set(0, -1, 0);
      _d.addScaledVector(_t, cfg.tilt ?? 0.25).normalize();
      _o.copy(_pR);
      _x.set(1, 0, 0).applyQuaternion(root.quaternion);
      _x.addScaledVector(_d, -_x.dot(_d));
      if (_x.lengthSq() < 1e-6) _x.set(0, 0, 1).applyQuaternion(root.quaternion);
      _x.normalize();
      _z.crossVectors(_x, _d);
      _m.makeBasis(_x, _d, _z);
      _qw.setFromRotationMatrix(_m);
      armR.hand.getWorldQuaternion(_qp).invert();
      g.quaternion.copy(_qw.premultiply(_qp));
      armR.hand.worldToLocal(_o);
      g.position.copy(_o);
      return;
    }
    const dist = _pR.distanceTo(_pL);
    let k;
    if (cfg.mode === 'line') k = 1; // 창은 늘 겨눈다: 두 손이 붙어 있으면 몸 앞쪽 수평으로
    else k = Math.min(1, Math.max(0, ((cfg.far ?? 0.45) + 0.15 - dist) / 0.15));
    if (k <= 0.001) {
      g.quaternion.copy(_q0);
      g.position.copy(gripRv);
      return;
    }
    if (cfg.mode === 'line') {
      const kl = Math.min(1, Math.max(0, (dist - 0.22) / 0.16)) * Math.min(1, Math.max(0, (cfg.far + 0.3 - dist) / 0.3));
      _t.set(0, -0.05, 1).applyQuaternion(root.quaternion).normalize();
      _d.subVectors(_pL, _pR).normalize().multiplyScalar(kl).addScaledVector(_t, 1 - kl).normalize();
      _o.copy(_pR);
    } else {
      armR.sh.getWorldPosition(_s);
      armL.sh.getWorldPosition(_t);
      _s.add(_t).multiplyScalar(0.5);
      _o.addVectors(_pR, _pL).multiplyScalar(0.5);
      _d.subVectors(_o, _s).normalize();
      _o.addScaledVector(_d, -0.12);
    }
    _x.set(1, 0, 0).applyQuaternion(root.quaternion);
    _x.addScaledVector(_d, -_x.dot(_d));
    if (_x.lengthSq() < 1e-6) _x.set(0, 0, 1).applyQuaternion(root.quaternion);
    _x.normalize();
    _z.crossVectors(_x, _d);
    _m.makeBasis(_x, _d, _z);
    _qw.setFromRotationMatrix(_m);
    armR.hand.getWorldQuaternion(_qp).invert();
    _qw.premultiply(_qp); // 오른손 기준으로
    g.quaternion.copy(_q0).slerp(_qw, k);
    armR.hand.worldToLocal(_o);
    g.position.copy(gripRv).lerp(_o, k);
  }

  // 옷 칸 색 바꾸기(v0.5: 약탈단·NPC): { vest: '#1e1b1a', scarf: '#7a1a14', ... } — 칸 이름은 묶음의 gid
  const GID = meta.extra.gid || {};
  function setTints(map) {
    if (QT) {
      // 약탈단·NPC 색: 조끼·겉옷 색을 옷 질감에 더 짙게 섞는다
      // 약탈단·NPC 색(v3.61): 정해 둔 칸 색을 칸 지도대로 칠한다(예전엔 옷 전체에 한 색을 섞었다)
      const m = map || {};
      if (!qtM.dye?.qpeasant) {
        const hex = m.vest || m.shirt || m.robe;
        if (hex) for (const k of ['qpeasant', 'qranger']) qtM[k].color.setRGB(1, 1, 1).lerp(new THREE.Color(hex).multiplyScalar(2.2), 0.45);
        return;
      }
      npcTint = m;
      dyeSet('qpeasant', m.shirt || m.linen || baseShirt(), m.vest || m.trousers || m.robe || trousers, null); // 바지·장화 칸은 로브 색보다 바지 색을 먼저
      dyeOuter();
      return;
    }
    for (const [name, hex] of Object.entries(map || {})) {
      const i = GID[name];
      if (i != null && tints[i]) tints[i].set(hex);
    }
  }

  return {
    root, hips: by.hips, spine: by.spine, chest: by.chest, neck: by.neck, head: by.head,
    armL, armR, legL, legR, tools, weapons, shields, props, aimOff, showProp, materials: M, eyes, setMorph, hasExpression: !!HD, setFace, hairWait: () => hairWait, kind, lod, setOutfit, aimHeld, setTints,
    get outfit() { return { ...want }; },
    hipsY: by.hips.position.y, hipsRest: by.hips.position.clone(), bones: by, buildMs: BASE.ms,
    tris: Object.fromEntries(Object.entries(pk.meshes).map(([k, m]) => [k, m.geometry.index.count / 3])),
  };
}
