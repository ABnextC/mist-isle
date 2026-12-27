// 캐릭터 재질(v0.5): 피부(감싸는 빛으로 살 속 산란 흉내, 털 가면으로 머리색), 옷(꼭짓점 색·재질 칸·삼면 투영 결),
// 눈(투명 코팅, 홍채 색), 속눈썹·머리카락(알파 자르기 + 결 따라 반짝임).
import * as THREE from 'three';
import { REAL } from '../gfx/real.js';

const SK_NOISE = `
#define REAL_SKIN
float skHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float skNoise( vec3 x ) {
  vec3 i = floor( x ), f = fract( x );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( skHash( i ), skHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( skHash( i + vec3( 0, 1, 0 ) ), skHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
    mix( mix( skHash( i + vec3( 0, 0, 1 ) ), skHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( skHash( i + vec3( 0, 1, 1 ) ), skHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
`;

// 피부: skinA(RGB 바탕색 sRGB, A 주변 가림), skinB(RG 법선, B 거칠기, A 털 가면: 0.5↑ 정수리·눈썹, 0.5↓ 수염)
export function skinMaterial(A, B, micro, Mk) {
  const m = new THREE.MeshStandardMaterial({ map: A, normalMap: B, roughness: 1, metalness: 0 });
  m.normalScale.set(1, 1);
  const U = { uTone: { value: new THREE.Color(1, 1, 1) }, uHair: { value: new THREE.Color(0.08, 0.05, 0.035) }, uSkinB: { value: B }, uMicro: { value: micro || B }, uMkTex: { value: Mk || null }, uMkOn: { value: Mk ? 1 : 0 },
    uLip: { value: new THREE.Color(0.7, 0.3, 0.3) }, uBlush: { value: new THREE.Color(0.9, 0.5, 0.45) }, uShadow: { value: new THREE.Color(0.5, 0.35, 0.35) }, uMkAmt: { value: new THREE.Vector4(0, 0, 0, 0) }, uStub: { value: 0 }, uSat: { value: 1 }, uScalp: { value: 0.6 }, uEyeY: { value: 1.65 } };
  m.userData.u = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSP;\nvarying vec3 vSN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSP = position;\nvSN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSP;\nvarying vec3 vSN;\nuniform sampler2D uMicro;\nfloat gMic = 0.0;\nfloat gMicF = 0.0;\nuniform vec3 uTone;\nuniform vec3 uHair;\nuniform sampler2D uSkinB;\nuniform sampler2D uMkTex;\nuniform float uMkOn;\nuniform vec3 uLip;\nuniform vec3 uBlush;\nuniform vec3 uShadow;\nuniform vec4 uMkAmt;\nfloat gSkinAO = 1.0;' + (REAL ? 'float gPhotoH = 0.0;\nuniform float uStub;\nuniform float uSat;\nuniform float uScalp;\nuniform float uEyeY;\n' + SK_NOISE : ''))
      .replace('#include <map_fragment>', `
        vec4 sA = texture2D( map, vMapUv );
        vec4 sB = texture2D( uSkinB, vMapUv );
        gSkinAO = sA.a;
        vec3 skinC = sA.rgb * uTone;
        float scalp = clamp( sB.a * 2.0 - 1.0, 0.0, 1.0 );
        float stub = clamp( 1.0 - sB.a * 2.0, 0.0, 1.0 );
#ifdef REAL_SKIN
        {
          // 사진 살갗(models/realhead.js): 두피는 짧은 머리털 결을 남기고 머리색으로, 수염 자국은 사람마다 세기를 달리한다
          float pl = dot( sA.rgb, vec3( 0.3, 0.59, 0.11 ) );
          float pm = dot( texture2D( map, vMapUv, 5.0 ).rgb, vec3( 0.3, 0.59, 0.11 ) );
          gPhotoH = clamp( ( pl - pm ) * 3.2, -0.5, 0.5 );
          vec3 root = uHair * 1.5 * ( 0.55 + 0.9 * clamp( pl / max( pm, 0.02 ) - 0.3, 0.0, 1.4 ) );
          skinC = mix( skinC, mix( skinC * 0.3, root, 0.82 ), smoothstep( 0.68, 1.0, texture2D( uSkinB, vMapUv, 5.0 ).a ) * smoothstep( uEyeY + 0.075, uEyeY + 0.1, vSP.y + max( 0.0, 0.05 - vSP.z ) * 1.5 ) * uScalp );
          float face = smoothstep( uEyeY - 0.022, uEyeY - 0.04, vSP.y );
          float hairs = smoothstep( 0.55, 0.8, skNoise( vSP * vec3( 3600.0, 2300.0, 3600.0 ) ) );
          float fadeS = clamp( length( fwidth( vSP ) ) * 2600.0 - 0.6, 0.0, 1.0 );
          float st = smoothstep( 0.01, 0.12, stub ) * face * uStub;
          skinC = mix( skinC, uHair * 0.9 + vec3( 0.012 ), st * mix( hairs * 0.8, 0.26, fadeS ) );
          skinC = mix( vec3( dot( skinC, vec3( 0.3, 0.59, 0.11 ) ) ), skinC, uSat );
          skinC *= mix( vec3( 1.0 ), vec3( 0.84, 0.735, 0.665 ), smoothstep( 0.08, 0.4, pl ) ); // 볕에 그을린 낯빛: 흰 살갗이 하늘빛에 잿빛으로 떴다
          stub = 0.0;
          scalp = 0.0;
        }
#endif
        skinC = mix( skinC, uHair * 1.2, scalp * 0.95 );
        if ( uMkOn > 0.5 ) {
          // v3.41 화장: R 입술, G 볼, B 눈꺼풀 음영, A 아이라인. 색·세기는 캐릭터마다 다르다
          vec4 mk = texture2D( uMkTex, vMapUv );
          float sk = dot( skinC, vec3( 0.3, 0.59, 0.11 ) );
          skinC = mix( skinC, uBlush * ( 0.75 + sk * 0.6 ), mk.g * uMkAmt.y );
          skinC = mix( skinC, uShadow * ( 0.7 + sk * 0.7 ), mk.b * uMkAmt.z );
          skinC = mix( skinC, uLip * ( 0.8 + sk * 0.4 ), mk.r * uMkAmt.x );
          skinC *= 1.0 - 0.75 * mk.a * uMkAmt.w;
        }
        float skL = dot( skinC, vec3( 0.3, 0.59, 0.11 ) );
        skinC = mix( skinC, vec3( skL ) * clamp( uHair * 2.0 + 0.06, 0.0, 0.9 ) * vec3( 1.0, 0.92, 0.86 ), stub * 0.92 );
        {
          vec3 mw = pow( abs( normalize( vSN ) ), vec3( 4.0 ) );
          mw /= ( mw.x + mw.y + mw.z );
          float mf = 26.0;
          vec4 mt = texture2D( uMicro, vSP.zy * mf ) * mw.x + texture2D( uMicro, vSP.xz * mf ) * mw.y + texture2D( uMicro, vSP.xy * mf ) * mw.z;
          float mpx = length( fwidth( vSP ) ) * mf * 512.0;
          gMicF = clamp( 2.0 - mpx * 0.12, 0.0, 1.0 ) * clamp( 1.0 - 3.0 * stub, 0.25, 1.0 );
          gMic = mix( 0.5, mt.r, gMicF );
          skinC *= 1.0 - 0.3 * mt.g * gMicF * ( 1.0 - scalp );
          skinC *= 1.0 + ( mt.b - 0.5 ) * 0.05 * gMicF;
        }
        diffuseColor.rgb *= skinC;`)
      .replace('#include <roughnessmap_fragment>', REAL ? 'float roughnessFactor = clamp( sB.b * ( 0.86 + 0.3 * skNoise( vSP * 420.0 ) ) - gPhotoH * 0.25, 0.3, 1.0 );' : 'float roughnessFactor = sB.b;')
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = vec3( sB.rg * 2.0 - 1.0, 0.0 );
        mapN.z = sqrt( saturate( 1.0 - dot( mapN.xy, mapN.xy ) ) );
        mapN.xy *= normalScale;
        normal = normalize( tbn * mapN );
        {
          vec2 dH = vec2( dFdx( gMic ), dFdy( gMic ) ) * ${REAL ? '0.8 + vec2( dFdx( gPhotoH ), dFdy( gPhotoH ) ) * 0.8' : '1.4'};
          vec3 sX = normalize( dFdx( -vViewPosition ) + vec3( 1e-9 ) );
          vec3 sY = normalize( dFdy( -vViewPosition ) + vec3( 1e-9 ) );
          vec3 R1 = cross( sY, normal );
          vec3 R2 = cross( normal, sX );
          float det = dot( sX, R1 ) * faceDirection;
          vec3 grad = sign( det ) * ( dH.x * R1 + dH.y * R2 );
          normal = normalize( ( abs( det ) + 1e-6 ) * normal - grad );
        }`)
      .replace('#include <aomap_fragment>', `
        reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.22 * gSkinAO;
        reflectedLight.indirectDiffuse *= gSkinAO;
        reflectedLight.indirectSpecular *= gSkinAO * gSkinAO;
        reflectedLight.directDiffuse *= mix( 1.0, gSkinAO, 0.45 );`)
      .replace('reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );', `
        float nlW = dot( geometryNormal, directLight.direction );
        vec3 wrapW = vec3( saturate( ( nlW + 0.32 ) / 1.32 ), saturate( ( nlW + 0.13 ) / 1.13 ), saturate( ( nlW + 0.09 ) / 1.09 ) );
        reflectedLight.directDiffuse += directLight.color * wrapW * diffuseBRDF * ( 1.0 - F );`);
  };
  m.customProgramCacheKey = () => (REAL ? 'char-skinR7' : 'char-skin4');
  return m;
}

// 옷 재질 칸(파이썬 pieces.SLOT과 같은 번호). 칸마다 [거칠기, 결 종류, 결 크기, 금속성]
// 결: 0 리넨(평직), 1 모직(능직), 2 가죽, 3 금속판, 4 사슬(고리), 5 누빔(마름모 솔기)
const SLOT = [
  [0.88, 0, 1.0, 0.0], // 0 셔츠
  [0.82, 1, 1.0, 0.0], // 1 조끼
  [0.86, 1, 0.8, 0.0], // 2 바지
  [0.55, 2, 1.0, 0.0], // 3 장화
  [0.5, 2, 1.2, 0.0], // 4 허리띠
  [0.9, 0, 1.3, 0.0], // 5 목수건
  [0.55, 2, 1.0, 0.0], // 6 끈
  [0.92, 0, 0.7, 0.0], // 7 배낭(캔버스)
  [0.32, 3, 1.0, 1.0], // 8 놋쇠(단추·버클·징)
  [0.75, 2, 2.0, 0.0], // 9 밑창
  [0.5, 2, 1.4, 0.0], // 10 가죽 테두리
  [0.84, 1, 0.9, 0.0], // 11 로브(모직, 수 띠)
  [0.8, 0, 1.2, 0.0], // 12 로브 허리띠
  [0.86, 1, 0.9, 0.0], // 13 두건
  [0.6, 2, 1.6, 0.0], // 14 무두질한 가죽 갑옷
  [0.9, 0, 1.1, 0.0], // 15 리넨 속옷
  [0.5, 4, 1.0, 0.75], // 16 사슬
  [0.28, 3, 1.0, 1.0], // 17 강철판
  [0.9, 5, 1.0, 0.0], // 18 누빔
  [0.34, 3, 1.5, 1.0], // 19 강철 리벳
  [0.85, 0, 2.2, 0.0], // 20 끈(꼰 실)
];
// 칸마다 [수 띠 폭 m, 무늬, 바느질선(테두리에서 m), 실 밝음]
const BAND = [
  [0, 0, 0.005, 0], [0, 0, 0.006, 0], [0, 0, 0.0, 0], [0, 0, 0.008, 1], [0, 0, 0.004, 1], [0, 0, 0, 0], [0, 0, 0.003, 1], [0, 0, 0.006, 0],
  [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0.0035, 1],
  [0.034, 1, 0.0, 0], [0, 0, 0.004, 1], [0.022, 1, 0.0, 0], [0, 0, 0.007, 1], [0, 0, 0.005, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0],
];
export const CLOTH_SLOTS = SLOT.length;
const NT = 24; // uTint 크기(21 수실, 22 수 띠 바탕)

// 실사 옷감: 올 그림의 기울기(물체 공간)와 옷 주름. 주름은 비스듬히 당기는 골과 잔주름 두 겹이다
const FOLD_GLSL = `
        vec3 gFabG = vec3( 0.0 );
        vec3 gBumpG = vec3( 0.0 );
        float fabR( vec2 q, int fi ) { return fi == 0 ? texture2D( uFab0, q ).r : fi == 1 ? texture2D( uFab1, q ).r : fi == 2 ? texture2D( uFab2, q ).r : texture2D( uFab3, q ).r; }
        vec2 fabD( vec2 q, float f, int fi ) {
          const float e = 1.0 / 1024.0;
          return vec2( fabR( q + vec2( e, 0.0 ), fi ) - fabR( q - vec2( e, 0.0 ), fi ), fabR( q + vec2( 0.0, e ), fi ) - fabR( q - vec2( 0.0, e ), fi ) ) * f / ( 2.0 * e );
        }
        vec3 fabGrad( vec3 p, vec3 w, float f, int fi ) {
          vec2 a = fabD( p.zy * f, f, fi ), b = fabD( p.xz * f, f, fi ), c = fabD( p.xy * f, f, fi );
          return vec3( 0.0, a.y, a.x ) * w.x + vec3( b.x, 0.0, b.y ) * w.y + vec3( c.xy, 0.0 ) * w.z;
        }
        float foldH( vec3 p ) {
          // 당기는 방향이 자리마다 달라지게 비틀고, 골은 부드럽게, 허리·팔꿈치 높이에서 더 잘게 접힌다
          float n0 = skNoise( p * 4.3 + 3.1 ), n1 = skNoise( p * 6.1 + 17.0 );
          vec3 q = p + vec3( ( n1 - 0.5 ) * 0.1, ( n0 - 0.5 ) * 0.26 + p.x * 0.7 * ( n1 - 0.5 ) * 2.0 + p.z * 0.4, 0.0 );
          float a = skNoise( q * vec3( 8.0, 26.0, 8.0 ) );
          float b = skNoise( q * vec3( 15.0, 52.0, 15.0 ) + 9.0 );
          float c = skNoise( q.yxz * vec3( 40.0, 60.0, 40.0 ) + 21.0 );
          float k = smoothstep( 0.35, 0.65, n0 );
          a = 0.5 - 0.5 * cos( a * 9.0 );
          return a * mix( 0.2, 0.5, k ) + b * mix( 0.34, 0.16, k ) + c * 0.09;
        }
        vec4 foldG( vec3 p, vec3 n ) {
          const float e = 0.0016;
          float h = foldH( p );
          vec3 g = vec3( foldH( p + vec3( e, 0.0, 0.0 ) ), foldH( p + vec3( 0.0, e, 0.0 ) ), foldH( p + vec3( 0.0, 0.0, e ) ) ) - h;
          return vec4( g / e * 0.0065, smoothstep( 0.05, 0.6, h ) );
        }`;

export function clothMaterial(detail, detail2, fabs) {
  const fb = (i) => (fabs && fabs[i]) || detail;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: REAL ? THREE.DoubleSide : THREE.FrontSide, shadowSide: THREE.BackSide }); // 실사: 두건 안감이 비어 하늘이 비치지 않게 양면
  const tints = [];
  for (let i = 0; i < NT; i++) tints.push(new THREE.Color(1, 1, 1));
  const pad = (arr) => { const out = arr.map((s) => new THREE.Vector4(...s)); while (out.length < NT) out.push(new THREE.Vector4(0.9, 0, 1, 0)); return out; };
  const U = { uTint: { value: tints }, uDetail: { value: detail }, uDetail2: { value: detail2 || detail }, uFab0: { value: fb(0) }, uFab1: { value: fb(1) }, uFab2: { value: fb(2) }, uFab3: { value: fb(3) }, uSlot: { value: pad(SLOT) }, uBand: { value: pad(BAND) },
    uSway: { value: new THREE.Vector3() }, uSwayT: { value: 0 }, uFlutter: { value: 0 } };
  m.userData.u = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aMat;\nattribute float aEdge;\nattribute float aRim;\nuniform vec3 uSway;\nuniform float uSwayT;\nuniform float uFlutter;\nvarying float vMat;\nvarying float vEdgeM;\nvarying float vRimM;\nvarying vec3 vRest;\nvarying vec3 vRestN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat;\nvEdgeM = aEdge * 0.25;\nvRimM = aRim * 8.0;\nvRest = position;\nvRestN = normal;')
      // 옷자락 관성(v0.4.6): 뼈대 변형 뒤 액터 공간에서 헐렁한 곳(색 B)만 민다. 달릴 때는 잔물결이 인다
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        {
          float lz = pow( clamp( color.b, 0.0, 1.0 ), 1.4 );
          transformed += uSway * lz;
          float ph = uSwayT * 9.0 + position.y * 11.0 + position.x * 7.0;
          transformed.xz += vec2( sin( ph ), cos( ph * 0.8 ) ) * 0.006 * lz * uFlutter;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uTint[${NT}];
        uniform vec4 uSlot[${NT}];
        uniform vec4 uBand[${NT}];
        uniform sampler2D uDetail;
        uniform sampler2D uDetail2;
        uniform sampler2D uFab0;
        uniform sampler2D uFab1;
        uniform sampler2D uFab2;
        uniform sampler2D uFab3;
        vec4 gFab = vec4( 0.5, 0.5, 0.7, 1.0 );
        int gFabI = -1;
        varying float vMat;
        varying float vEdgeM;
        varying float vRimM;
        varying vec3 vRest;
        varying vec3 vRestN;
        const float FABK[4] = float[4]( ${REAL ? '0.77, 1.0, 0.67, 1.0' : '0.14, 0.13, 0.19, 0.22'} ); // 실사: 실 한 올이 0.8~1.2mm
        ${REAL ? SK_NOISE + FOLD_GLSL : ''}
        float gClothH = 0.0;
        float gClothAO = 1.0;
        float gGap = 1.0;
        float gWear = 0.0;
        float gDirt = 0.0;
        float gGrime = 0.0;
        // 사슬: 엇갈린 줄의 작은 고리(높이 0~1)
        float mailP( vec2 p ) {
          vec2 q = p;
          q.x += 0.5 * mod( floor( q.y ), 2.0 );
          vec2 f = fract( q ) - 0.5;
          float d = length( f * vec2( 1.0, 1.25 ) );
          return smoothstep( 0.17, 0.25, d ) * ( 1.0 - smoothstep( 0.37, 0.46, d ) );
        }
        // 누빔: 마름모 솔기(솔기 0, 가운데 1)
        float quiltP( vec2 p ) {
          vec2 a = abs( fract( vec2( p.x + p.y, p.x - p.y ) ) - 0.5 ) * 2.0;
          return smoothstep( 0.0, 0.3, min( a.x, a.y ) );
        }
        vec4 fabTri( vec3 p, vec3 w, float f, int fi ) {
          vec2 a = p.zy * f;
          vec2 b = p.xz * f;
          vec2 c = p.xy * f;
          if ( fi == 0 ) return texture2D( uFab0, a ) * w.x + texture2D( uFab0, b ) * w.y + texture2D( uFab0, c ) * w.z;
          if ( fi == 1 ) return texture2D( uFab1, a ) * w.x + texture2D( uFab1, b ) * w.y + texture2D( uFab1, c ) * w.z;
          if ( fi == 2 ) return texture2D( uFab2, a ) * w.x + texture2D( uFab2, b ) * w.y + texture2D( uFab2, c ) * w.z;
          return texture2D( uFab3, a ) * w.x + texture2D( uFab3, b ) * w.y + texture2D( uFab3, c ) * w.z;
        }
        float detailH( vec3 p, vec3 n, int kind, float sc ) {
          vec3 w = pow( abs( n ), vec3( 4.0 ) );
          w /= ( w.x + w.y + w.z );
          if ( kind == 4 ) {
            float f = 160.0 * sc;
            return mailP( p.zy * f ) * w.x + mailP( p.xz * f ) * w.y + mailP( p.xy * f ) * w.z;
          }
          if ( kind == 5 ) {
            float f = 24.0 * sc;
            float q = quiltP( p.zy * f ) * w.x + quiltP( p.xz * f ) * w.y + quiltP( p.xy * f ) * w.z;
            vec4 t = texture2D( uDetail, p.zy * 26.0 ) * w.x + texture2D( uDetail, p.xz * 26.0 ) * w.y + texture2D( uDetail, p.xy * 26.0 ) * w.z;
            return 0.25 + 0.6 * q + 0.15 * t.r;
          }
          float f = ( kind == 0 ) ? 6.5 : ( kind == 1 ) ? 6.0 : ( kind == 2 ) ? 9.0 : 4.0;
          f *= sc;
          if ( gFabI >= 0 ) {
            gFab = fabTri( p, w, f * FABK[ gFabI ], gFabI );
            ${REAL ? 'gFabG = fabGrad( p, w, f * FABK[ gFabI ], gFabI );' : ''}
            return gFab.r;
          }
          vec4 a = texture2D( uDetail, p.zy * f );
          vec4 b = texture2D( uDetail, p.xz * f );
          vec4 c = texture2D( uDetail, p.xy * f );
          vec4 t = a * w.x + b * w.y + c * w.z;
          if ( kind == 3 ) {
            float g2 = texture2D( uDetail2, p.zy * f * 0.6 ).g * w.x + texture2D( uDetail2, p.xz * f * 0.6 ).g * w.y + texture2D( uDetail2, p.xy * f * 0.6 ).g * w.z;
            return 0.35 + 0.5 * g2 + 0.15 * t.a;
          }
          if ( kind == 2 ) {
            float cr = texture2D( uDetail2, p.zy * f * 0.35 ).a * w.x + texture2D( uDetail2, p.xz * f * 0.35 ).a * w.y + texture2D( uDetail2, p.xy * f * 0.35 ).a * w.z;
            return t.b * mix( 0.55, 1.0, cr );
          }
          return ( kind == 0 ) ? t.r : t.g;
        }`)
      .replace('#include <color_fragment>', `
        int slot = int( vMat + 0.5 );
        vec4 sp = uSlot[ slot ];
        vec4 bd = uBand[ slot ];
        int kind = int( sp.y + 0.5 );
        gClothAO = vColor.a;
        vec3 cBase = uTint[ slot ] * vColor.r * 1.4;
        gFabI = ( kind == 0 ) ? ( slot == 7 ? 3 : 0 ) : ( kind == 1 ) ? 1 : ( kind == 2 && slot != 8 ) ? 2 : -1;
        gClothH = detailH( vRest, normalize( vRestN ), kind, sp.z );
        float dFq = ( kind == 4 ) ? 160.0 : ( kind == 5 ) ? 24.0 : ( kind == 0 ) ? 6.5 : ( kind == 1 ) ? 6.0 : ( kind == 2 ) ? 9.0 : 4.0;
        float texPerPx = length( fwidth( vRest ) ) * dFq * sp.z * ( gFabI >= 0 ? 1024.0 * FABK[ gFabI ] : 512.0 );
        float dFade = clamp( 1.6 - texPerPx * ( kind == 4 ? 2.2 : 0.6 ), 0.0, 1.0 );
        // 직물: 명암·틈 그늘·거칠기는 밉맵이 알아서 평균내므로 그대로 쓰고, 요철(화면 미분)만 멀리서 지운다
        float fabBump = clamp( 2.4 - texPerPx * 0.09, 0.0, 1.0 );
        if ( kind == 4 ) {
          // 가까이: 고리 하나하나, 멀리: 고리 줄(가로 줄무늬)과 반짝이는 결
          vec3 nn4 = abs( normalize( vRestN ) );
          float rowc = ( nn4.y > 0.7 ) ? vRest.x : vRest.y;
          float rows = 0.5 + 0.5 * cos( rowc * 6.2832 * 70.0 );
          float rowFade = clamp( 1.6 - length( fwidth( vRest ) ) * 70.0 * 512.0 * 0.35, 0.0, 1.0 );
          float far4 = mix( 0.78, 0.6 + 0.4 * rows, rowFade );
          gGap = mix( far4, 0.3 + 0.7 * gClothH, dFade );
          cBase *= gGap;
        }
        ${REAL ? `if ( gFabI >= 0 ) {
          // 올의 요철은 그림의 기울기로(화면 미분은 2×2 화소씩 뭉쳐 네모나게 깨졌다), 주름은 자리로 계산한다
          float fk = gFabI == 2 ? 0.45 : gFabI == 3 ? 0.35 : slot == 11 || slot == 13 ? 1.15 : slot == 5 ? 0.7 : 1.0;
          vec4 fo = foldG( vRest, normalize( vRestN ) );
          gBumpG = gFabG * ( gFabI == 0 ? 0.00016 : gFabI == 1 ? 0.00028 : 0.0002 ) + fo.xyz * fk;
          // 실 굵기가 고르지 않은 얼룩결(멀리서도 읽히는 큰 결), 가죽은 굵은 잔금까지
          vec3 wf = pow( abs( normalize( vRestN ) ), vec3( 4.0 ) );
          wf /= wf.x + wf.y + wf.z;
          float f2 = gFabI == 2 ? 1.9 : 1.35;
          vec4 big2 = fabTri( vRest.zxy, wf.zxy, f2, gFabI );
          cBase *= mix( 1.0, big2.g + 0.5, gFabI == 2 ? 0.9 : 0.55 );
          if ( gFabI == 2 ) gBumpG += fabGrad( vRest, wf, f2, 2 ) * 0.00045;
          cBase *= mix( 1.0, 0.72 + 0.42 * fo.w, min( fk, 1.0 ) );
          gClothAO *= mix( 1.0, 0.7 + 0.3 * fo.w, min( fk, 1.0 ) );
          gClothH = 0.5;
        }` : ''}
        gClothH = mix( kind == 4 ? gGap : 0.5, gClothH, gFabI >= 0 ? fabBump : dFade );
        if ( gFabI >= 0 ) {
          float fl = mix( 1.0, gFab.g + 0.5, 0.9 );
          float fa = mix( 1.0, gFab.a, 0.6 );
          cBase *= fl * fa;
        } else cBase *= 0.85 + 0.3 * gClothH;
        // 쓰던 흔적(v0.4.6): 볼록한 모서리는 닳고, 오목한 골엔 때, 땅에 가까울수록 먼지·흙. 큰 얼룩으로 고르지 않게
        {
          float conv = vColor.g;
          float big = texture2D( uDetail2, vRest.xz * 1.3 + vRest.yy * 0.7 ).r;
          float mid = texture2D( uDetail2, vRest.zy * 4.1 + vRest.xx * 2.3 ).b;
          bool metal = sp.w > 0.5;
          gWear = smoothstep( 0.57, 0.8, conv ) * smoothstep( 0.32, 0.72, mid );
          gGrime = ( 1.0 - smoothstep( 0.22, 0.47, conv ) ) * ( 0.55 + 0.45 * big );
          gDirt = ( 1.0 - smoothstep( 0.03, 0.5, vRest.y ) ) * ( 0.45 + 0.55 * big ) * ( metal ? 0.45 : 1.0 );
          if ( kind == 2 ) {
            cBase = mix( cBase, cBase * 1.5 + vec3( 0.02, 0.015, 0.01 ), gWear * 0.55 );
          } else if ( metal ) {
            cBase = mix( cBase, cBase * 1.3 + 0.03, gWear * 0.6 );
            cBase = mix( cBase, vec3( 0.2, 0.11, 0.05 ), gGrime * 0.4 * ( slot == 8 ? 0.4 : 1.0 ) );
          } else {
            float l = dot( cBase, vec3( 0.3, 0.59, 0.11 ) );
            cBase = mix( cBase, mix( cBase, vec3( l ), 0.35 ) * 1.22, gWear * 0.4 );
          }
          cBase *= 1.0 - gGrime * 0.22;
          cBase = mix( cBase, vec3( 0.27, 0.22, 0.16 ) * ( 0.85 + 0.3 * mid ), gDirt * 0.5 );
          cBase *= 0.9 + 0.2 * big;
        }
        // v3.44 로브 비단 무늬: 가슴·소매·치마 전체에 엇갈린 마름모 문양(가까이서만, 멀리선 색만 읽힌다)
        if ( slot == 11 ) {
          vec3 nr = abs( normalize( vRestN ) );
          vec2 q0 = ( nr.z > 0.5 ) ? vRest.xy : ( nr.x > 0.5 ) ? vRest.zy : vRest.xz;
          vec2 q = q0 * vec2( 15.0, 12.5 )${REAL ? ' * 1.7' : ''};
          q.x += 0.5 * mod( floor( q.y ), 2.0 );
          vec2 fq = fract( q ) - 0.5;
          float dd = abs( fq.x ) + abs( fq.y );
          float ring = smoothstep( 0.36, 0.32, dd ) - smoothstep( 0.22, 0.18, dd );
          float dot0 = smoothstep( 0.09, 0.05, dd );
          float motif = clamp( ring + dot0, 0.0, 1.0 );
          float pf = clamp( 1.7 - length( fwidth( q0 * 15.0 ) ) * 3.2, 0.0, 1.0 )${REAL ? ' * 0.7 * smoothstep( 0.02, 0.2, min( abs( nr.z - 0.5 ), abs( nr.x - 0.5 ) ) )' : ''};
          vec3 thr = uTint[ 21 ] * vColor.r * 1.25;
          cBase = mix( cBase, mix( cBase * 1.55, thr, 0.6 ), motif * pf * 0.62 );
          cBase *= mix( 1.0, 0.9 + 0.2 * smoothstep( 0.0, 1.2, vRest.y ), 0.5 );
          gClothH = mix( gClothH, 0.7, motif * pf * 0.35 );
        }
        // 수 띠(테두리를 따라 마름모 사슬 무늬)
        if ( bd.x > 0.0 && vEdgeM < bd.x ) {
          float bt = vEdgeM / bd.x;
          float bs = vRimM / ( bd.x * 1.15 );
          float border = smoothstep( 0.05, 0.09, bt ) * ( 1.0 - smoothstep( 0.13, 0.17, bt ) ) + smoothstep( 0.83, 0.87, bt ) * ( 1.0 - smoothstep( 0.91, 0.95, bt ) );
          float dm = abs( fract( bs ) - 0.5 ) * 2.0 + abs( bt - 0.5 ) * 2.7;
          float mid = step( 0.2, bt ) * step( bt, 0.8 );
          float dia = ( 1.0 - smoothstep( 0.6, 0.68, dm ) ) * mid;
          float hole = ( 1.0 - smoothstep( 0.26, 0.32, dm ) ) * mid;
          float th = clamp( border + dia - hole, 0.0, 1.0 );
          float bandK = 1.0 - smoothstep( 0.96, 0.99, bt );
          vec3 ground = uTint[ 22 ] * vColor.r * 1.4;
          vec3 thread = uTint[ 21 ] * mix( 0.8, 1.15, gClothH );
          cBase = mix( cBase, ground, bandK );
          cBase = mix( cBase, thread, th * bandK * dFade + th * bandK * ( 1.0 - dFade ) * 0.5 );
          gClothH = mix( gClothH, 0.35 + 0.45 * th, 0.75 * bandK );
        }
        // 바느질선(테두리에서 일정한 거리의 점선)
        if ( bd.z > 0.0 ) {
          float sd = abs( vEdgeM - bd.z );
          float line = 1.0 - smoothstep( 0.00045, 0.001, sd );
          float dash = smoothstep( 0.35, 0.45, fract( vRimM / 0.0065 ) ) * ( 1.0 - smoothstep( 0.9, 1.0, fract( vRimM / 0.0065 ) ) );
          float st = line * dash * clamp( 1.8 - texPerPx * 0.3, 0.0, 1.0 );
          cBase = mix( cBase, cBase * ( bd.w > 0.5 ? 1.7 : 0.42 ) + ( bd.w > 0.5 ? vec3( 0.04 ) : vec3( 0.0 ) ), st * 0.85 );
          gClothH = mix( gClothH, 0.95, st * 0.5 );
        }
        diffuseColor.rgb *= cBase;
        float edgeW = 1.0 - smoothstep( 0.0, 0.004, vEdgeM );
        diffuseColor.rgb *= 1.0 - 0.14 * edgeW;
        if ( !gl_FrontFacing ) diffuseColor.rgb *= 0.45;`)
      .replace('#include <roughnessmap_fragment>', (REAL ? 'if ( ! gl_FrontFacing ) diffuseColor.rgb *= 0.35;\n' : '') + 'float roughnessFactor = clamp( sp.x + ( gFabI >= 0 ? ( gFab.b - ( gFabI == 0 ? 0.72 : gFabI == 1 ? 0.86 : gFabI == 2 ? 0.66 : 0.59 ) ) * 0.6 : ( gClothH - 0.5 ) * 0.12 ) + ( kind == 4 ? ( 1.0 - gGap ) * 0.4 : 0.0 ) + gDirt * 0.25 + gGrime * 0.15 - ( sp.w > 0.5 ? gWear * 0.14 : -gWear * 0.06 ), 0.05, 1.0 );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sp.w;')
      .replace('#include <normal_fragment_maps>', `
        {
          vec2 dH = vec2( dFdx( gClothH ), dFdy( gClothH ) ) * ( kind == 2 ? 1.5 : kind == 4 ? 1.6 : kind == 5 ? 1.4 : gFabI >= 0 ? 2.0 : 2.8 );
          vec3 sX = normalize( dFdx( -vViewPosition ) + vec3( 1e-9 ) );
          vec3 sY = normalize( dFdy( -vViewPosition ) + vec3( 1e-9 ) );
          vec3 R1 = cross( sY, normal );
          vec3 R2 = cross( normal, sX );
          float det = dot( sX, R1 ) * faceDirection;
          vec3 grad = sign( det ) * ( dH.x * R1 + dH.y * R2 );
          normal = normalize( ( abs( det ) + 1e-6 ) * normal - grad );
          ${REAL ? `if ( gFabI >= 0 ) {
            vec3 q0 = dFdx( -vViewPosition ), q1 = dFdy( -vViewPosition );
            vec3 S1 = cross( q1, normal ), S2 = cross( normal, q0 );
            float dt = dot( q0, S1 ) * faceDirection;
            vec3 g2 = sign( dt ) * ( dot( gBumpG, dFdx( vRest ) ) * S1 + dot( gBumpG, dFdy( vRest ) ) * S2 );
            normal = normalize( ( abs( dt ) + 1e-12 ) * normal - g2 );
          }` : ''}
        }`)
      .replace('#include <aomap_fragment>', `
        reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.16 * gClothAO;
        reflectedLight.indirectDiffuse *= gClothAO;
        reflectedLight.indirectSpecular *= gClothAO * ( kind == 4 ? gGap : 1.0 );
        if ( kind < 2 || kind == 5 ) {
          float fr = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 3.0 );
          reflectedLight.indirectDiffuse += diffuseColor.rgb * fr * 0.35 * gClothAO;
        }`);
  };
  m.customProgramCacheKey = () => (REAL ? 'char-clothR2' : 'char-cloth6');
  return m;
}

// 눈: 바탕(흰자·홍채 회색) + A(홍채 가면) → 홍채 색. 가장자리(눈꺼풀 그늘) 어둡게
export function eyeMaterial(tex) {
  const m = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.32, clearcoat: 0.3, clearcoatRoughness: 0.05, metalness: 0, envMapIntensity: 0.22 });
  const U = { uIris: { value: new THREE.Color(0.32, 0.2, 0.11) } };
  m.userData.u = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEyeL;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEyeL = normalize( position );');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uIris;\nvarying vec3 vEyeL;')
      .replace('#include <map_fragment>', `
        float eCatch = 0.0;
        vec4 eT = texture2D( map, vMapUv );
        vec3 eC = mix( eT.rgb, uIris * eT.r * 2.0, eT.a );
        float rim = smoothstep( 0.55, 0.15, vEyeL.z );
        eC *= ( 1.0 - 0.55 * rim ) * mix( 0.86, 1.0, eT.a );
        eC = mix( eC * vec3( 1.26, 1.2, 1.12 ), eC, eT.a );
        eC *= ${REAL ? 'vec3( 0.7, 0.68, 0.67 ) * ( 1.0 - 0.62 * smoothstep( 0.02, 0.34, vEyeL.y ) )' : '1.0 - 0.35 * smoothstep( 0.18, 0.5, vEyeL.y )'}; // 흰자는 눈꺼풀 그늘에 든다
        diffuseColor.rgb *= eC;
        // v3.41 눈빛: 눈동자 위쪽 바깥에 작은 하이라이트와 속눈썹 쪽 그늘을 넣어 생기를 준다
        eCatch = smoothstep( 0.085, 0.03, distance( vEyeL.xy, vec2( -0.2, 0.2 ) ) ) * step( 0.5, vEyeL.z )
               + 0.35 * smoothstep( 0.05, 0.015, distance( vEyeL.xy, vec2( 0.17, -0.17 ) ) ) * step( 0.5, vEyeL.z );`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3( 1.0, 0.98, 0.95 ) * eCatch * 1.1;`);
  };
  m.customProgramCacheKey = () => (REAL ? 'char-eyeR' : 'char-eye3');
  return m;
}

export function lashMaterial(tex) {
  const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.8, color: 0x2c1f17 });
  m.customProgramCacheKey = () => 'char-lash';
  return m;
}

// 머리카락 카드: 텍스처 R(가닥 밝기), G(속 그늘), B(가닥 번호), A(덮임). 2단 그리기(속 알파 자르기 + 겉 부드러운 끝)는 actor.js에서
export function hairMaterial(tex, soft = false) {
  const m = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.68, metalness: 0, vertexColors: true, envMapIntensity: 0.1 });
  if (soft) {
    m.transparent = true;
    m.depthWrite = false;
  } else {
    m.alphaTest = 0.5;
  }
  const U = { uHair: { value: new THREE.Color(0.08, 0.05, 0.035) }, uSway: { value: new THREE.Vector3() }, uTip: { value: 0 } };
  m.userData.u = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aTan;\nuniform vec3 uSway;\nvarying vec3 vTanV;')
      // 목덜미 가닥은 법선이 아래를 봐 검은 딱지처럼 보였다. 뒤쪽으로 눕혀 목과 같은 빛을 받게 한다
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize( vec3( objectNormal.x, max( objectNormal.y, -0.12 ), objectNormal.z ) );')
      // 가닥 끝(uv.y 0)일수록 머리 공간 흔들림을 받는다
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTanV = normalize( ( modelViewMatrix * vec4( aTan, 0.0 ) ).xyz + vec3( 1e-6 ) );\ntransformed += uSway * pow( clamp( 1.0 - uv.y, 0.0, 1.0 ), 1.6 );');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHair;\nuniform float uTip;\nvarying vec3 vTanV;\nfloat gHairSh = 0.5;\nfloat gHairAO = 1.0;')
      .replace('#include <map_fragment>', `
        vec4 hT = texture2D( map, vMapUv );
        float hA = hT.a;
        if ( vMapUv.y < uTip ) discard;
        ${soft ? 'if ( hA >= 0.5 || hA < 0.1 ) discard; hA = hA * 1.1;' : ''}
        gHairSh = hT.b;
        gHairAO = mix( 0.35, 1.0, hT.g ) * max( vColor.a, 0.5 );
        vec3 qHairCol = uHair * ( 0.75 + 0.5 * hT.r ) * vColor.rgb * 1.6;
        diffuseColor = vec4( qHairCol, hA );`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection; // 가닥 카드의 법선은 모두 머리 바깥을 본다. 뒷면이라고 뒤집으면 검은 얼룩이 된다')
      .replace('#include <color_fragment>', '')
      .replace('#include <alphatest_fragment>', soft ? '' : '#include <alphatest_fragment>')
      .replace('#include <aomap_fragment>', `
        reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.18 * gHairAO;
        reflectedLight.indirectDiffuse *= gHairAO;
        // 하늘빛 반사가 검은 머리를 푸르게 물들이지 않게: 약하게, 머리색으로 물들인다
        reflectedLight.indirectSpecular *= 0.3 * mix( vec3( 1.0 ), uHair * 7.0 + vec3( 0.12 ), 0.7 );
        reflectedLight.directDiffuse *= mix( 0.6, 1.0, gHairAO );
        #if NUM_DIR_LIGHTS > 0
        {
          vec3 L = directionalLights[ 0 ].direction;
          vec3 V = normalize( vViewPosition );
          vec3 T = normalize( vTanV + vec3( 1e-5 ) ); // 이웃한 두 점의 방향이 반대면 0이 되어 NaN이 났다
          vec3 H = normalize( L + V );
          float shift = ( gHairSh - 0.5 ) * 0.25;
          vec3 T1 = normalize( T + normal * ( 0.08 + shift ) );
          vec3 T2 = normalize( T + normal * ( -0.12 + shift ) );
          float th1 = dot( T1, H );
          float th2 = dot( T2, H );
          float s1 = pow( max( 0.0, sqrt( max( 0.0, 1.0 - th1 * th1 ) ) ), 90.0 );
          float s2 = pow( max( 0.0, sqrt( max( 0.0, 1.0 - th2 * th2 ) ) ), 18.0 );
          float nl = saturate( dot( normal, L ) * 0.6 + 0.4 );
          vec3 lc = directionalLights[ 0 ].color;
          reflectedLight.directSpecular += lc * nl * gHairAO * ( s1 * 0.08 * mix( vec3( 1.0 ), uHair * 6.0, 0.4 ) + s2 * 0.14 * uHair * 5.0 );
          reflectedLight.directSpecular *= 0.5;
        }
        #endif`);
  };
  m.customProgramCacheKey = () => (soft ? 'char-hair-soft5' : 'char-hair5');
  return m;
}
