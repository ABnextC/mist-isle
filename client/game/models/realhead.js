// 실사 사람 머리(2026-12-27): 사진으로 만든 살갗 20장(나이·생김새), 눈썹·속눈썹·눈·머리 모양. 모두 MakeHuman CC0 자료다.
// 굽기는 tools/realforge/heads.py. 몸·손·동작은 예전 묶음(assets/char/pioneer_*) 그대로 쓰고 머리만 바꾼다.
import * as THREE from 'three';
import { loadPack } from './charpack.js';

const DIR = new URL('../../assets/real/', import.meta.url).href;
export const RACES = ['rOld', 'rAsian', 'rAfrican']; // 얼굴 모프에 더하는 축
// 머리 모양: 데이터(NPC look.hair)가 쓰는 예전 이름을 실사 이름으로 옮긴다
const STYLE = {
  m: { crop: 'short', buzz: 'short', swept: 'side', mtail: 'mtail', mlong: 'mlong' },
  f: { bob: 'bob', flong: 'flong', ftail: 'ftail', fbun: 'fbun', pixie: 'pixie' },
};
const PICK = { m: ['short', 'side', 'wild', 'short', 'curly', 'curly', 'mtail', 'mlong'], f: ['bob', 'flong', 'bobcut', 'ftail', 'fbun', 'braid', 'pixie', 'flong'] };
const IRIS = ['brown', 'darkbrown', 'brownlight', 'blue', 'green', 'grey'];

const hash = (seed, k) => {
  const x = Math.sin(seed * 12.9898 + k * 78.233 + 0.5) * 43758.5453;
  return x - Math.floor(x);
};

const texs = {};
function tex(name, srgb = true) {
  return (texs[name] ||= new Promise((res, rej) => {
    const l = new THREE.ImageBitmapLoader();
    l.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    l.load(DIR + name + '.webp', (b) => {
      const t = new THREE.Texture(b);
      t.flipY = false;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = 8;
      t.needsUpdate = true;
      res(t);
    }, undefined, rej);
  }));
}

/** 두 몸의 머리 묶음과 바로 필요한 그림. 못 읽으면 null(예전 머리로 그린다) */
export async function loadHeads(kinds) {
  const out = {};
  await Promise.all(kinds.map(async (k) => {
    try {
      const pk = await loadPack(DIR + 'hd_' + k);
      const n = Object.keys(pk.meshes).filter((x) => x.startsWith('brow')).length;
      const brows = k === 'm' ? ['eyebrow009', 'eyebrow003', 'eyebrow001'] : ['eyebrow001', 'eyebrow003', 'eyebrow006'];
      const [skin, lash, eye, teeth, ...bt] = await Promise.all([tex(`hd_${k}_s0`), tex(k === 'f' ? 'hl_2' : 'hl_1'), tex('he_brown'), tex('ht_teeth'), ...brows.slice(0, n).map((b) => tex('hb_' + b))]);
      out[k] = { pk, skin, lash, eye, teeth, brows: bt };
    } catch (e) {
      console.warn('실사 머리를 못 읽음', k, e);
    }
  }));
  return out;
}

/** 씨앗마다 정해지는 생김새: 살갗 사진, 나이·생김새 모프, 머리 모양, 눈동자, 눈썹, 수염 자국 */
export function personOf(seed, kind, age, style) {
  const r = hash(seed, 41);
  const race = r < 0.5 ? 0 : r < 0.84 ? 1 : 2; // 0 서쪽, 1 동쪽, 2 남쪽 뭍에서 온 사람
  const a = age ?? 0.12 + 0.36 * hash(seed, 42);
  const old = Math.max(0, Math.min(1, (a - 0.2) / 0.75));
  const step = a > 0.68 ? 2 : a > 0.42 ? 1 : 0;
  const skin = race === 0 ? (step ? step + 1 : hash(seed, 43) < 0.5 ? 0 : 1) : race === 1 ? 4 + step : 7 + step;
  const mix = 0.75 + 0.25 * hash(seed, 44);
  const eye = race ? hash(seed, 45) * 2 | 0 : hash(seed, 45) * 6 | 0;
  return {
    race, skin, age: a, eye: IRIS[eye],
    morph: { rOld: old * 0.85, rAsian: race === 1 ? mix : 0, rAfrican: race === 2 ? mix : 0 },
    style: (PICK[kind].includes(style) ? style : STYLE[kind][style]) || PICK[kind][hash(seed, 46) * PICK[kind].length | 0],
    brow: hash(seed, 47) * 3 | 0,
    stub: kind === 'm' ? Math.max(0, hash(seed, 48) * 1.3 - 0.35) : 0,
    tone: 0.94 + 0.1 * hash(seed, 49),
    // 머리색: 동쪽·남쪽은 검거나 짙은 밤색
    dark: race > 0,
  };
}

export const skinTexture = (kind, i) => tex(`hd_${kind}_s${i}`);
export const eyeTexture = (n) => tex('he_' + n);

const packs = {};
export function hairPack(kind, style) {
  return (packs[kind + style] ||= loadPack(DIR + `hd_${kind}-${style}`).then(async (pk) => ({ geometry: Object.assign(pk.meshes.hair.geometry, { userData: { morphs: pk.meshes.hair.morphs } }), tex: await tex('hh_' + pk.meta.extra.tex, false) })));
}

// 머리카락·눈썹: 결 사진은 밝기만 쓰고 머리색으로 물들인다. 속(딱 자르기)과 겉(반투명 끝) 두 번 그린다
export function cardMaterial(map, soft, brow = false) {
  const m = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: brow ? 0.8 : 0.52, metalness: 0, envMapIntensity: 0.25 });
  if (soft) Object.assign(m, { transparent: true, depthWrite: false });
  else m.alphaTest = 0.5;
  const U = { uHair: { value: new THREE.Color(0.08, 0.05, 0.035) }, uSway: { value: new THREE.Vector3() }, uCut: { value: new THREE.Vector4(9, 0, 0, 0) }, uCutC: { value: new THREE.Vector4(0, 0, 0.1, 0.1) } };
  m.userData.u = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSway;\nvarying vec3 vHP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHP = position;\n' + (brow ? '' : 'transformed += uSway * smoothstep( 0.02, -0.16, position.y );'));
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHair;\nuniform vec4 uCut;\nuniform vec4 uCutC;\nvarying vec3 vHP;\nfloat gL = 0.5;')
      .replace('#include <map_fragment>', `
        // 모자 속 머리를 자른다: 밑단 높이 x, 앞뒤 기울기 y, 뒤로 처짐 z, 옆 처짐 w
        { vec2 q = ( vHP.xz - uCutC.xy ) / uCutC.zw;
          if ( vHP.y > uCut.x + uCut.y * q.y - uCut.z * max( 0.0, - q.y ) - uCut.w * abs( q.x ) ) discard; }
        vec4 hT = texture2D( map, vMapUv );
        gL = hT.r;
        float hA = hT.a;
        ${soft && !brow ? 'if ( hA >= 0.5 || hA < 0.04 ) discard; hA *= 1.6;' : ''}
        diffuseColor = vec4( uHair * ( ${brow ? '0.5 + 0.6 * gL' : '0.28 + 2.1 * gL * gL + 0.5 * gL'} ), hA );`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( roughness + ( 0.5 - gL ) * 0.5, 0.3, 1.0 );')
      .replace('#include <aomap_fragment>', `
        reflectedLight.indirectDiffuse *= 0.55 + 0.6 * gL;
        reflectedLight.directSpecular *= 0.6 * gL;
        reflectedLight.indirectSpecular *= 0.5 * gL;`);
  };
  m.customProgramCacheKey = () => `real-card${+soft}${+brow}`;
  return m;
}

/** 흰자·홍채는 사진, 각막은 투명한 물기 */
export function eyeMaterials(map) {
  const eye = new THREE.MeshStandardMaterial({ map, roughness: 0.45, envMapIntensity: 0.4 });
  const u = { uShade: { value: 0.35 } };
  eye.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vE;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE = normalize( position );');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vE;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n// 눈꺼풀 그늘: 위와 양옆 끝이 어둡다\ndiffuseColor.rgb *= mix( vec3( 0.36, 0.3, 0.29 ), vec3( 0.82, 0.79, 0.77 ), ( 1.0 - smoothstep( 0.05, 0.42, vE.y ) ) * smoothstep( 0.42, 0.86, vE.z ) );');
  };
  eye.customProgramCacheKey = () => 'real-eye';
  const cornea = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.06, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, envMapIntensity: 0.7 });
  return { eye, cornea };
}

export function lashMaterialReal(map, female) {
  return new THREE.MeshStandardMaterial({ map, color: 0x1a120d, side: THREE.DoubleSide, roughness: 0.9, transparent: true, opacity: female ? 0.85 : 0.5, alphaTest: 0.05, depthWrite: false });
}

/** 모자: 자리(모자 안 좌표)로 결을 낸다. 밀짚은 바퀴마다 엮은 띠, 펠트는 보풀, 두건은 천 올 */
export function hatMaterial(kind, color) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.3 });
  const fn = kind === 'straw' ? `
      float r = length( p.xz ) + abs( p.y - 0.12 ) * 0.7, a = atan( p.x, p.z );
      float band = r / 0.0085, row = floor( band ), f = fract( band );
      float n = floor( 40.0 + row * 9.0 ), s = a / 6.28318 * n + ( f - 0.5 ) * ( mod( row, 2.0 ) < 1.0 ? 1.4 : -1.4 );
      float fib = hN( vec3( row * 7.0, a * 60.0, f * 9.0 ) );
      return vec2( pow( abs( sin( s * 3.14159 ) ), 0.6 ) * smoothstep( 0.0, 0.22, f ) * smoothstep( 1.0, 0.8, f ) + fib * 0.25, 0.62 + 0.5 * hN( vec3( floor( s ), row, 3.0 ) ) );`
    : kind === 'brim' ? `
      float n = hN( p * 900.0 ) * 0.5 + hN( p * 380.0 ) * 0.5;
      return vec2( n * 0.55, 0.72 + 0.35 * hN( p * 45.0 ) + 0.2 * n );`
      : `
      float a = atan( p.x, p.z ) * 0.1;
      float w = sin( a * 5200.0 ) * sin( p.y * 5200.0 ), folds = hN( vec3( a * 60.0, p.y * 22.0, 1.0 ) );
      return vec2( w * 0.3 + hN( p * 500.0 ) * 0.3, 0.72 + 0.3 * folds + 0.1 * w );`;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vHP;
        float hH( vec3 p ) { p = fract( p * 0.3183 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
        float hN( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( mix( hH( i ), hH( i + vec3( 1, 0, 0 ) ), f.x ), mix( hH( i + vec3( 0, 1, 0 ) ), hH( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
            mix( mix( hH( i + vec3( 0, 0, 1 ) ), hH( i + vec3( 1, 0, 1 ) ), f.x ), mix( hH( i + vec3( 0, 1, 1 ) ), hH( i + 1.0 ), f.x ), f.y ), f.z ); }
        vec2 hatT( vec3 p ) { ${fn} }`)
      .replace('#include <map_fragment>', `
        vec2 hT = hatT( vHP );
        float hNear = 1.0 - smoothstep( ${kind === 'straw' ? '0.003, 0.012' : kind === 'brim' ? '0.0015, 0.006' : '0.0004, 0.0016'}, length( fwidth( vHP ) ) ); // 멀면 결이 뭉개져 반짝이므로 평균값으로
        diffuseColor.rgb *= mix( 0.85, hT.y * ( 0.7 + 0.35 * hT.x ), hNear );`)
      .replace('#include <normal_fragment_maps>', `
        { vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ), R1 = cross( q1, normal ), R2 = cross( normal, q0 );
          float h = hT.x * 0.0006 * hNear, d = dot( q0, R1 ) ;
          vec3 g = sign( d ) * ( dFdx( h ) * R1 + dFdy( h ) * R2 );
          normal = normalize( abs( d ) * normal - g ); }`);
  };
  m.customProgramCacheKey = () => 'real-hat-' + (kind === 'cap' ? 'wrap' : kind);
  return m;
}

/** 납작모자 앞챙: 이마를 감싸는 초승달 꼴, 가운데가 앞으로 나오고 살짝 숙는다 */
export function peakGeometry(rw, rd) {
  const pos = [], idx = [], N = 24, M = 5;
  for (const side of [0, 1]) for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
    const a = (i / N - 0.5) * 2.1, v = j / M, w = Math.pow(Math.cos(a * 1.49), 0.6) * 0.052 * v;
    const x = Math.sin(a) * (rw + w), z = Math.cos(a) * (rd + w);
    pos.push(x, -w * 0.32 - x * x * 1.2 - side * 0.004 * (v < 1 ? 1 : 0.2), z);
  }
  const K = (N + 1) * (M + 1);
  for (let s = 0; s < 2; s++) for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const p = s * K + i * (M + 1) + j, q = p + M + 1;
    if (s) idx.push(p, q, p + 1, q, q + 1, p + 1); else idx.push(p, p + 1, q, q, p + 1, q + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 두건 매듭 꼬리: 아래로 넓어지며 주름지는 천 자락. 위 끝에 매듭 */
export function tailGeometry(len, k) {
  const g = new THREE.PlaneGeometry(1, len, 6, 10), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = Math.max(0, 0.5 - p.getY(i) / len), u = p.getX(i) * 2;
    const w = 0.007 + 0.013 * Math.pow(v, 0.7);
    p.setXYZ(i, u * w + k * 0.012 * v * v, p.getY(i) + u * k * 0.012 * v, Math.cos(u * 3.4 + k) * 0.004 * (0.3 + v) - 0.012 * Math.sin(v * 2.6) + 0.004);
  }
  g.computeVertexNormals();
  return g;
}

/** 이: 입 안이라 하늘빛을 거의 받지 않는다 */
export function teethMaterial(map) {
  return new THREE.MeshStandardMaterial({ map, color: 0xe6d6c2, roughness: 0.35, envMapIntensity: 0.15, side: THREE.DoubleSide });
}

// ── 표정(v3.87) ─────────────────────────────────────
const EXPR = ['eOpen', 'eWide', 'eRound', 'eBrow', 'eFrown', 'eSad', 'ePain', 'smile'];
/** 표정 상태: 목표값을 정하면 부드럽게 따라간다. 말할 때는 음절마다 입 모양이 바뀐다 */
export function makeExpression(seed = 1) {
  const now = Object.fromEntries(EXPR.map((k) => [k, 0]));
  let t = seed * 7.3;
  let syl = 0;
  let shape = [0, 0, 0];
  let beat = 0;
  /** s: { talk 말하는 중, mood -1 언짢음 ~ 1 반가움, pain 0~1, fight 싸우는 중, down 쓰러짐 } */
  return (dt, s) => {
    t += dt;
    const goal = { eOpen: 0, eWide: 0, eRound: 0, eBrow: 0, eFrown: 0, eSad: 0, ePain: 0, smile: 0 };
    const mood = s.mood ?? 0.15;
    goal.smile = Math.max(0, mood) * 0.75;
    goal.eFrown = Math.max(0, -mood) * 0.7 + (s.fight ? 0.55 : 0);
    goal.eSad = Math.max(0, -mood) * 0.25;
    if (s.talk) {
      syl -= dt;
      if (syl <= 0) {
        // 음절 하나: 0.11~0.23초. 여섯에 하나는 숨을 고르며 다문다
        const r = hash(Math.floor(t * 97), 3), q = hash(Math.floor(t * 97), 5);
        syl = 0.11 + 0.12 * r;
        shape = q < 0.17 ? [0, 0, 0] : q < 0.5 ? [0.45 + 0.4 * r, 0.1, 0] : q < 0.76 ? [0.18 + 0.2 * r, 0.65, 0] : [0.22 + 0.15 * r, 0, 0.75];
        if (hash(Math.floor(t * 97), 7) < 0.16) beat = 0.5; // 힘주는 말에 눈썹이 들린다
      }
      [goal.eOpen, goal.eWide, goal.eRound] = shape;
      goal.smile *= 0.55;
    }
    beat = Math.max(0, beat - dt);
    goal.eBrow = beat > 0 ? 0.5 : 0;
    if (s.pain > 0) {
      goal.ePain = 0.9 * s.pain; goal.eFrown = Math.max(goal.eFrown, 0.9 * s.pain); goal.eOpen = Math.max(goal.eOpen, 0.3 * s.pain); goal.smile = 0;
    }
    if (s.down) for (const k of EXPR) goal[k] = k === 'eOpen' ? 0.12 : 0;
    const fast = 1 - Math.exp(-dt * 22), slow = 1 - Math.exp(-dt * 5);
    for (const k of EXPR) now[k] += (goal[k] - now[k]) * (s.pain > 0 || k === 'eOpen' || k === 'eWide' || k === 'eRound' ? fast : slow);
    return now;
  };
}
