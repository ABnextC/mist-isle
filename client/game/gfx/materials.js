// 물건 재질. 구운 텍스처(A: 색+높이, N: 노멀xy+거칠기+그늘)를 three의 물리 재질에 연결한다.
//  - box: 물체 공간 3면 투영(UV 없이 건물·상자에 무늬를 입힌다. 물체를 돌려도 무늬가 따라 돈다)
//  - uv: 원통(나무줄기·통나무)처럼 UV가 있는 모양
// 바람에 흔들리는 잎·갈대는 같은 시계(G.uTime)를 쓴다.

import * as THREE from 'three';
import { REAL, REAL_OBJECTS } from './real.js';
import { NOISE } from './glsl.js';
import { crystalMaterial } from './crystal.js';

export const G = { uTime: { value: 0 }, uWind: { value: 1 }, uDay: { value: 1 }, uSeason: { value: new THREE.Vector4(1, 1, 1, 0) }, uFrost: { value: 0 }, uRecolor: { value: 0 }, uNearFade: { value: new THREE.Vector4(3.5, 6.0, 1.6, 3.2) }, uFocus: { value: new THREE.Vector4(0, 0, 0, 0) } };
// 계절 색(v1.8): 초록빛을 계절 색으로 옮긴다. green=1이면 초록 여부를 묻지 않고 다 옮긴다(땅 풀빛)
export const SEASON_GLSL = `
  uniform vec4 uSeason;
  uniform float uFrost;
  uniform float uRecolor;
  vec3 seasonize(vec3 c, float green) {
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float gr = max(green, clamp((c.g - max(c.r, c.b)) / max(c.g, 1e-3) * 4.0, 0.0, 1.0));
    // 곱하기(봄·여름 빛깔 조정)와 다시 칠하기(가을: 밝기는 두고 빛깔만 바꾼다, v2.1)
    vec3 tint = uSeason.rgb / max(dot(uSeason.rgb, vec3(0.2126, 0.7152, 0.0722)), 1e-3);
    vec3 re = l * tint * 0.95;
    c = mix(c, mix(c * uSeason.rgb, re, uRecolor), gr * uSeason.a);
    c = mix(c, mix(vec3(l * 1.6 + 0.05), vec3(0.8, 0.85, 0.95) * (l * 1.4 + 0.12), 0.45), gr * uFrost);
    return c;
  }`;
export const seasonUniforms = (sh) => {
  sh.uniforms.uSeason = G.uSeason;
  sh.uniforms.uFrost = G.uFrost;
  sh.uniforms.uRecolor = G.uRecolor;
};

const PACKED_N = `
  vec4 pkN = texture2D( normalMap, vNormalMapUv );
  vec3 mapN = vec3( pkN.xy * 2.0 - 1.0, 0.0 );
  mapN.z = sqrt( max( 0.0, 1.0 - dot( mapN.xy, mapN.xy ) ) );`;

// UV로 입히는 재질(N 텍스처의 b = 거칠기, a = 그늘)
export function uvMaterial(t, { repeat = [1, 1], tint = 0xffffff, normalScale = 1, roughness = 1, metalness = 0, vertexColors = false } = {}) {
  // 렌더 타깃 텍스처는 복제하면 비어 버린다. 반복 횟수는 셰이더에서 uv에 곱한다.
  const m = new THREE.MeshStandardMaterial({
    map: t.A, normalMap: t.N, color: tint, roughness, metalness, vertexColors,
    normalScale: new THREE.Vector2(normalScale, normalScale),
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRepeat = { value: new THREE.Vector2(repeat[0], repeat[1]) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uRepeat;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vNormalMapUv = (uv.x > 40.0 ? uv.yx : uv) * uRepeat;');
    sh.fragmentShader = sh.fragmentShader
      .replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', PACKED_N)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness * texture2D( normalMap, vNormalMapUv ).b;`)
      .replace('#include <aomap_fragment>', `
        float pAo = texture2D( normalMap, vNormalMapUv ).a;
        reflectedLight.indirectDiffuse *= pAo;
        reflectedLight.directDiffuse *= mix( 1.0, pAo, 0.4 );`);
  };
  return m;
}

// 물체 공간 3면 투영 재질. scale = 텍스처 한 장이 덮는 m
export function boxMaterial(t, { scale = 2, tint = 0xffffff, roughness = 1, metalness = 0, vertexColors = true, world = false, extra = null, grain = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness, metalness, vertexColors });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tA = { value: t.A };
    sh.uniforms.tN = { value: t.N };
    sh.uniforms.uScale = { value: 1 / scale };
    sh.uniforms.uTime = G.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBP;\nvarying vec3 vBN;\nvarying vec3 vBX;\nvarying vec3 vBY;\nvarying vec3 vBZ;${grain ? '\nvarying vec2 vGr;' : ''}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        {
          mat3 bm = normalMatrix;
          #ifdef USE_INSTANCING
            bm = bm * mat3(instanceMatrix);
          #endif
          vBX = bm * vec3(1.0, 0.0, 0.0);
          vBY = bm * vec3(0.0, 1.0, 0.0);
          vBZ = bm * vec3(0.0, 0.0, 1.0);
        }
        ${world ? `
        vec4 bpw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          bpw = instanceMatrix * bpw;
        #endif
        vBP = (modelMatrix * bpw).xyz;
        vec3 bnw = objectNormal;
        #ifdef USE_INSTANCING
          bnw = mat3(instanceMatrix) * bnw;
        #endif
        vBN = normalize(mat3(modelMatrix) * bnw);` : 'vBP = transformed; vBN = objectNormal;'}${grain ? '\nvGr = uv;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vBP;
        varying vec3 vBN;
        varying vec3 vBX;
        varying vec3 vBY;
        varying vec3 vBZ;
        ${grain ? 'varying vec2 vGr;' : ''}
        uniform sampler2D tA;
        uniform sampler2D tN;
        uniform float uScale;
        uniform float uTime;
        ${NOISE}
        vec3 gBW;
        vec4 gBN;`)
      .replace('#include <map_fragment>', `
        vec3 bn = normalize(vBN);
        gBW = pow(abs(bn), vec3(5.0));
        gBW /= (gBW.x + gBW.y + gBW.z);
        vec3 bp = vBP * uScale;
        vec4 ax = texture2D(tA, bp.zy);
        vec4 ay = texture2D(tA, bp.xz);
        vec4 az = texture2D(tA, bp.xy);
        vec4 nx = texture2D(tN, bp.zy);
        vec4 ny = texture2D(tN, bp.xz);
        vec4 nz = texture2D(tN, bp.xy);
        vec4 boxA = ax * gBW.x + ay * gBW.y + az * gBW.z;
        gBN = nx * gBW.x + ny * gBW.y + nz * gBW.z;
        ${grain ? `// 부재마다 결 방향이 따로 있다(build.js refine이 uv에 50을 더해 적는다)
        bool gGr = vGr.x > 40.0;
        vec2 gUv = vGr * uScale;
        vec2 gDx = dFdx(gUv), gDy = dFdy(gUv);
        if (gGr) { boxA = textureGrad(tA, gUv, gDx, gDy); gBN = textureGrad(tN, gUv, gDx, gDy); }` : ''}
        diffuseColor.rgb *= boxA.rgb;
        ${extra?.color || ''}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness * gBN.b;
        ${extra?.rough || ''}`)
      .replace('#include <normal_fragment_maps>', `
        {
          vec3 tnx = vec3(nx.xy * 2.0 - 1.0, 0.0);
          vec3 tny = vec3(ny.xy * 2.0 - 1.0, 0.0);
          vec3 tnz = vec3(nz.xy * 2.0 - 1.0, 0.0);
          vec3 sgn = sign(bn);
          vec3 pert = vec3(0.0, tnx.y, tnx.x * sgn.x) * gBW.x + vec3(tny.x, 0.0, tny.y * sgn.y) * gBW.y + vec3(tnz.x * sgn.z, tnz.y, 0.0) * gBW.z;
          vec3 nObj = normalize(bn + pert * 0.9);
          ${world ? 'normal = normalize((viewMatrix * vec4(nObj, 0.0)).xyz);' : 'normal = normalize(nObj.x * vBX + nObj.y * vBY + nObj.z * vBZ);'}
          #ifdef DOUBLE_SIDED
            normal *= faceDirection; // 얇은 천의 뒷면은 뒤에서 오는 빛을 받지 않는다
          #endif
          ${grain ? `if (gGr) {
            normal = normalize(vNormal);
            vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
            vec3 c1 = cross(q1, normal), c0 = cross(normal, q0);
            vec3 gT = c1 * gDx.x + c0 * gDy.x, gB = c1 * gDx.y + c0 * gDy.y;
            float gl = max(dot(gT, gT), dot(gB, gB));
            vec2 gn = gBN.xy * 2.0 - 1.0;
            if (gl > 0.0) normal = normalize(normal + (gT * gn.x + gB * gn.y) * inversesqrt(gl) * 0.9);
          }` : ''}
        }`)
      .replace('#include <aomap_fragment>', `
        reflectedLight.indirectDiffuse *= gBN.a;
        reflectedLight.directDiffuse *= mix(1.0, gBN.a, 0.4);`);
  };
  // three는 onBeforeCompile 글자로 프로그램을 나눠 쓴다. 같은 함수에서 나온 재질도 셰이더 내용이 다르니 열쇠를 따로 준다
  const key = `box|${grain}|${world}|${extra?.color || ''}|${extra?.rough || ''}`;
  m.customProgramCacheKey = () => key;
  return m;
}

// 바위: 월드 공간 투영 + 윗면 이끼. 구리 광맥은 초록 녹과 구릿빛 금속 줄을 더한다.
export function rockMaterial(t, { moss = 0.6, copper = false, iron = false, wet = false } = {}) {
  const extra = {
    color: `
      float up = smoothstep(0.45, 0.85, bn.y + (fbm3(vBP.xz * 1.7) - 0.5) * 0.5);
      vec3 mossC = mix(vec3(0.10, 0.16, 0.04), vec3(0.22, 0.27, 0.08), fbm3(vBP.xz * 4.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, mossC, up * ${moss.toFixed(2)});
      ${copper ? `
      float vein = smoothstep(0.58, 0.64, fbm3(vBP.xz * 1.3 + vBP.y * 1.9));
      float fleck = smoothstep(0.7, 0.78, fbm3(vBP.xy * 6.0 + vBP.z * 3.0));
      vec3 verd = mix(vec3(0.10, 0.38, 0.30), vec3(0.22, 0.55, 0.45), fbm3(vBP.xz * 8.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, verd, vein * 0.85);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.40, 0.20), fleck * (1.0 - vein));
      float gMetal = fleck * (1.0 - vein);` : iron ? `
      float band = smoothstep(0.52, 0.6, fbm3(vBP.xz * 1.1 + vBP.y * 2.4));
      float spot = smoothstep(0.68, 0.76, fbm3(vBP.xy * 5.0 + vBP.z * 2.0));
      vec3 rust = mix(vec3(0.42, 0.16, 0.06), vec3(0.62, 0.30, 0.12), fbm3(vBP.xz * 7.0));
      diffuseColor.rgb = mix(diffuseColor.rgb * 0.62, rust, band * 0.8);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.31, 0.33), spot * (1.0 - band));
      float gMetal = spot * (1.0 - band) * 0.8;` : 'float gMetal = 0.0;'}
      ${wet ? `
      float wetK = smoothstep(0.9, 0.2, vBP.y);
      diffuseColor.rgb *= mix(1.0, 0.55, wetK);` : 'float wetK = 0.0;'}`,
    rough: `roughnessFactor = mix(roughnessFactor, 0.35, gMetal); roughnessFactor = mix(roughnessFactor, 0.25, wetK);`,
  };
  const m = boxMaterial(t, { scale: 3.2, world: true, roughness: 1, extra });
  if (copper || iron) {
    const prev = m.onBeforeCompile;
    const base = m.customProgramCacheKey();
    m.onBeforeCompile = (sh) => {
      prev(sh);
      sh.fragmentShader = sh.fragmentShader.replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness + gMetal * 0.85;');
    };
    m.customProgramCacheKey = () => `${base}|metal`;
  }
  return m;
}

// 잎·갈대: 알파 테스트 카드, 바람에 흔들림, 뒷면이 어두워지지 않게 한쪽 노멀을 쓴다.
// sway: 높이 1m당 흔들림(m). 키가 클수록 많이 흔들린다.
// 카메라 가까이·시선 둘레 나무 비우기(v3.66): 잎과 나무껍질이 같은 점무늬로 사라진다
const nearFadeGlsl = (t0 = '0.85', t1 = '1.0', cell = false) => `
        {
          // v3.76: 비우는 띠를 바깥쪽 끝으로 좁혀 안쪽은 깨끗이 비운다(넓은 띠에 반쯤 남은 점이 망사처럼 보였다)
          float nf = smoothstep(mix(uNearFade.x, uNearFade.y, 0.85), uNearFade.y, vCamZ);
          // 카메라 → 내 캐릭터 시선 둘레(나무 반지름 1.6~3.2m, 마을 물체는 카메라 쪽 절반만)의 잎도 4분의 3을 비운다
          if (uFocus.w > 0.5) {
            vec3 ab = uFocus.xyz - cameraPosition;
            float tl = clamp(dot(vLeafW - cameraPosition, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0);
            float dl = length(vLeafW - (cameraPosition + ab * tl));
            float lf = max(smoothstep(mix(uNearFade.z, uNearFade.w, 0.85), uNearFade.w, dl), smoothstep(mix(${t0}, ${t1}, 0.85), ${t1}, tl));
            nf = min(nf, lf); // v3.76: 남기던 10분의 1 점도 없앤다(테두리 띠만 남아 무엇이 있었는지 보인다)
            // v3.78: 양면 재질(나무껍질)은 앞면을 비우면 뒷벽 안쪽이 검게 드러났다. 뒷면은 시선 둘레를 1.5m·시선 끝 너머까지 넓혀 함께 비운다
            if (!gl_FrontFacing) {
              float lb = max(smoothstep(uNearFade.w + 1.0, uNearFade.w + 1.5, dl), step(1.12, tl));
              nf = min(nf, lb);
            }
          }
          if (!gl_FrontFacing) nf = min(nf, smoothstep(uNearFade.y + 1.0, uNearFade.y + 1.5, vCamZ));
          ${cell ? `// 잎은 화면 점무늬 대신 0.45m 덩어리로 비운다(v3.73): 반쯤 빈 곳이 망사처럼 보이지 않고 성긴 잎처럼 보인다
          vec3 cq = floor(vLeafW * 2.2);
          vec3 p3 = fract(cq * 0.1031);
          p3 += dot(p3, p3.zyx + 31.32);
          float hz = fract((p3.x + p3.y) * p3.z);` : `float hz = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));`}
          if (hz > nf) discard;
        }
`;
const NEAR_FADE_GLSL = nearFadeGlsl();
const NEAR_FADE_LEAF = nearFadeGlsl('0.85', '1.0', true);
const NEAR_FADE_VS = `
        vCamZ = -mvPosition.z;
        {
          vec4 lw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            lw = instanceMatrix * lw;
          #endif
          vLeafW = (modelMatrix * lw).xyz;
        }`;
// 나무껍질 같은 보통 재질에 붙인다
// near: [시작, 끝, 시선 반지름 안, 밖] m을 주면 그 재질만의 범위(v3.69: 마을 물체는 0.4~1.4m, 시선 둘레는 나무와 같고 카메라 쪽 절반만: 다섯째·여섯째 값이 시선 위 비율 0.45~0.7)
export function addNearFade(m, { near = null } = {}) {
  const prev = m.onBeforeCompile;
  const uNear = near ? { value: new THREE.Vector4(near[0], near[1], near[2] ?? 1.6, near[3] ?? 3.2) } : G.uNearFade;
  const glsl = near && near[4] != null ? nearFadeGlsl(near[4].toFixed(2), near[5].toFixed(2)) : NEAR_FADE_GLSL;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uNearFade = uNear;
    sh.uniforms.uFocus = G.uFocus;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vCamZ;\nvarying vec3 vLeafW;')
      .replace('#include <project_vertex>', '#include <project_vertex>' + NEAR_FADE_VS);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uNearFade;\nuniform vec4 uFocus;\nvarying float vCamZ;\nvarying vec3 vLeafW;')
      .replace('#include <alphatest_fragment>', glsl + '\n#include <alphatest_fragment>');
  };
  const key = (m.customProgramCacheKey && m.customProgramCacheKey()) || m.type;
  m.customProgramCacheKey = () => key + '|nearFade' + (near ? near.join(',') : '');
  return m;
}

export function foliageMaterial({ map = null, color = 0xffffff, sway = 0.08, alphaTest = 0.45, roughness = 0.75, translucency = 0.35, vertexColors = false, seasonal = true, nearFade = false } = {}) {
  const m = new THREE.MeshStandardMaterial({
    map, color, alphaTest: map ? alphaTest : 0, side: THREE.DoubleSide, roughness, metalness: 0, vertexColors,
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = G.uTime;
    sh.uniforms.uWind = G.uWind;
    sh.uniforms.uDay = G.uDay;
    sh.uniforms.uNearFade = G.uNearFade;
    sh.uniforms.uFocus = G.uFocus;
    seasonUniforms(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        uniform float uWind;
        varying float vCamZ;
        varying vec3 vLeafW;`)
      .replace('#include <project_vertex>', '#include <project_vertex>' + NEAR_FADE_VS)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec4 rootW = vec4(0.0, 0.0, 0.0, 1.0);
          #ifdef USE_INSTANCING
            rootW = instanceMatrix * rootW;
          #endif
          rootW = modelMatrix * rootW;
          float ph = rootW.x * 0.37 + rootW.z * 0.23;
          float hgt = max(transformed.y, 0.0);
          float k = hgt * hgt * ${sway.toFixed(3)} * 0.12 * uWind;
          vec2 w = vec2(sin(uTime * 1.25 + ph) + 0.35 * sin(uTime * 3.1 + ph * 2.0 + transformed.x * 2.0),
                        cos(uTime * 1.05 + ph * 1.3) * 0.6);
          vec3 dirW = vec3(w.x, 0.0, w.y + 0.4);
          #ifdef USE_INSTANCING
            dirW = transpose(mat3(instanceMatrix)) * dirW;
          #endif
          transformed += dirW * k;
          transformed += normal * sin(uTime * 6.0 + ph * 3.0 + transformed.y * 4.0) * 0.012 * hgt * uWind;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDay;\nuniform vec4 uNearFade;\nuniform vec4 uFocus;\nvarying float vCamZ;\nvarying vec3 vLeafW;' + SEASON_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${seasonal ? 'diffuseColor.rgb = seasonize(diffuseColor.rgb, 0.0);' : ''}`)
      // 멀리서 밉맵이 알파를 깎아 잎이 듬성해지지 않게, 밉 단계만큼 알파를 키운다
      .replace('#include <alphatest_fragment>', `
        #ifdef USE_MAP
          vec2 mipD = vec2(textureSize(map, 0));
          vec2 dxm = dFdx(vMapUv * mipD);
          vec2 dym = dFdy(vMapUv * mipD);
          float mipL = max(0.0, 0.5 * log2(max(dot(dxm, dxm), dot(dym, dym))));
          diffuseColor.a *= 1.0 + mipL * 0.28;
        #endif
        // 카메라 바로 앞 잎은 점점이 비운다(v3.66): 숲이 빽빽해져 수관이 화면을 덮지 않게(나무 잎만)
        ${nearFade ? '' : '#if 0'}
${NEAR_FADE_LEAF}
        ${nearFade ? '' : '#endif'}
        #include <alphatest_fragment>`)
      .replace('#include <normal_fragment_begin>', `
        float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
        vec3 normal = normalize(vNormal);
        vec3 nonPerturbedNormal = normal;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // 잎을 통과해 오는 빛(투과)을 흉내 낸다
        reflectedLight.indirectDiffuse += diffuseColor.rgb * ${translucency.toFixed(2)} * 0.35 * uDay;
        // 잎은 하늘을 거울처럼 비추지 않는다(멀리서 비스듬히 볼 때 하얗게 뜨는 것을 막는다)
        reflectedLight.indirectSpecular *= 0.15;
        reflectedLight.directSpecular *= 0.4;`);
  };
  const key = `leaf|${sway}|${translucency}|${map ? 1 : 0}|${seasonal ? 1 : 0}|${nearFade ? 1 : 0}`;
  m.customProgramCacheKey = () => key;
  return m;
}

export function plainMaterial(color, { roughness = 0.85, metalness = 0, emissive = 0x000000, emissiveIntensity = 1, vertexColors = false, side = THREE.FrontSide } = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity, vertexColors, side });
}

// 집 창유리(v3.91): 벽을 뚫은 자리에 끼우는 비치는 유리. 앞면(바깥)은 낮에 하늘을 비추고 밤에 방 불빛이 새어 나온다.
// 뒷면(안)은 맑아서 바깥이 보인다. 밤에도 안쪽에서는 빛나지 않는다. 빛 세기는 town-view가 window와 같이 맞춘다
function paneMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x20282c, roughness: 0.07, metalness: 0, emissive: 0xffb050, emissiveIntensity: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDay = G.uDay;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uDay;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (!gl_FrontFacing) totalEmissiveRadiance *= 0.0;`)
      .replace('#include <opaque_fragment>', `
        diffuseColor.a = gl_FrontFacing ? mix(0.9, 0.62, uDay) : 0.14;
        #include <opaque_fragment>`);
  };
  m.forceSinglePass = true; // 두 번 나눠 그리면 뒷면 차례에 gl_FrontFacing이 뒤집혀 안쪽 창이 빛난다
  m.customProgramCacheKey = () => 'pane';
  return m;
}
// 증류기·약병 유리(v3.95): 투명하고 스스로 빛나지 않는다. 등롱의 'glass'를 같이 쓰면 밤에 하얗게 탄다
function flaskMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xa9bfb4, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, clearcoat: 1, clearcoatRoughness: 0.05, specularIntensity: 1 });
  m.forceSinglePass = true;
  return m;
}
// 숯불(v3.91): 검은 숯덩이 틈새가 벌겋게 달아올라 숨 쉬듯 밝아졌다 어두워진다. 무늬는 자리(지역 좌표)로 정한다
function emberMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x15110f, roughness: 0.95, metalness: 0, vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = G.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEm;\nvarying float vEmY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEm = position;\nvEmY = normal.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vEm;
        varying float vEmY;
        uniform float uTime;
        float emH(vec3 p) { p = fract(p * vec3(0.1031, 0.1130, 0.1377)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
        float emN(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(emH(i), emH(i + vec3(1, 0, 0)), f.x), mix(emH(i + vec3(0, 1, 0)), emH(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(emH(i + vec3(0, 0, 1)), emH(i + vec3(1, 0, 1)), f.x), mix(emH(i + vec3(0, 1, 1)), emH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float big = emN(vEm * 17.0 + 40.0);
          float crack = 1.0 - abs(emN(vEm * 58.0 + 90.0) * 2.0 - 1.0);
          float ash = smoothstep(0.35, 0.95, vEmY) * smoothstep(0.35, 0.65, emN(vEm * 95.0 + 10.0));
          float breath = 0.8 + 0.2 * sin(uTime * 1.3 + big * 9.0) + 0.08 * sin(uTime * 7.1 + big * 23.0);
          float heat = clamp((smoothstep(0.7, 1.0, crack) * 0.55 + smoothstep(0.35, 0.85, big) * 0.6) * (1.15 - 0.55 * max(vEmY, 0.0)), 0.0, 1.0) * breath;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.32, 0.30), ash * 0.6 * (1.0 - heat)); // 위에는 흰 재가 앉는다
          totalEmissiveRadiance += (vec3(0.9, 0.09, 0.012) * smoothstep(0.05, 0.5, heat) + vec3(1.0, 0.42, 0.08) * smoothstep(0.5, 1.05, heat)) * 1.8;
        }`);
  };
  m.customProgramCacheKey = () => 'ember';
  return m;
}

// 실사(2026-12-27): 건물 질감을 실제 크기로 깔고, 민무늬였던 천·자루·가죽에 짜임과 결을 넣는다
function realObjects(m, tex) {
  const O = REAL_OBJECTS;
  m.planks = boxMaterial(tex.planks, { scale: O.planks.tile, grain: true });
  m.planksDark = boxMaterial(tex.planks, { scale: O.planks.tile, tint: 0x9a8a7a, grain: true });
  m.plaster = boxMaterial(tex.plaster, { scale: O.plaster.tile });
  m.stone = boxMaterial(tex.stone, { scale: O.stone.tile });
  m.shingle = boxMaterial(tex.shingle, { scale: O.shingle.tile });
  m.shingleWood = boxMaterial(tex.shingleWood, { scale: O.shingleWood.tile });
  const weave = (t, scale, tint, side = THREE.DoubleSide) => Object.assign(boxMaterial(t, { scale, tint }), { side });
  if (tex.linen) {
    const C = { cloth: 0xd8cfb8, clothRed: 0x7e2a22, clothDyed: 0x3e5a84, clothBlue: 0x3a68a4, clothGreen: 0x4a6636, sailBlack: 0x262425 };
    for (const [k, c] of Object.entries(C)) m[k] = weave(tex.linen, O.linen.tile, c);
  }
  if (tex.hessian) m.sack = weave(tex.hessian, O.hessian.tile, 0xffffff);
  if (tex.straw) m.straw = boxMaterial(tex.straw, { scale: O.straw.tile });
  m.fishReal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.35, side: THREE.DoubleSide });
  m.mushroom = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide });
  m.birchLeaf = foliageMaterial({ color: 0xffffff, sway: 0.012, translucency: 1.0, vertexColors: true, roughness: 0.5 });
  m.birch.normalScale?.multiplyScalar(0.4); // 자작 껍질은 매끈하다(가로 숨구멍은 그림으로만)
  m.rope.onBeforeCompile = (sh) => { // 세 가닥 꼬임. taperTube의 uv는 (둘레, 길이 m)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTw = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vTw;').replace('#include <color_fragment>', `#include <color_fragment>
      { float k = vTw.x * 3.0 + vTw.y * 13.0; float lod = clamp(1.3 - fwidth(vTw.y) * 26.0, 0.0, 1.0);
        float f = abs(fract(k) - 0.5) * 2.0; diffuseColor.rgb *= mix(1.0, 1.22 - 0.85 * f * f * f, lod) * (0.92 + 0.16 * fract(sin(floor(k) * 91.7) * 437.5) * lod); }`);
  };
  m.rope.customProgramCacheKey = () => 'realrope';
  if (tex.leather) m.leather = weave(tex.leather, O.leather.tile, 0xffffff);
}

export function makeMaterials(tex, ctex) {
  const m = {
    rock: rockMaterial(tex.rock, { moss: 0.55 }),
    rockBare: rockMaterial(tex.rock, { moss: 0.12 }),
    rockWet: rockMaterial(tex.rock, { moss: 0.0, wet: true }),
    copper: rockMaterial(tex.rock, { moss: 0.25, copper: true }),
    ironOre: rockMaterial(tex.rock, { moss: 0.35, iron: true }),
    birch: uvMaterial(tex.birch, { repeat: [1, 2], roughness: 1 }),
    barkDark: uvMaterial(tex.barkDark, { repeat: [1, 1.5], roughness: 1 }),
    driftwood: uvMaterial(tex.driftwood, { repeat: [1, 1], roughness: 1 }),
    planks: boxMaterial(tex.planks, { scale: 1.6 }),
    planksDark: boxMaterial(tex.planks, { scale: 1.6, tint: 0x8a7a6a }),
    plaster: boxMaterial(tex.plaster, { scale: 2.5 }),
    stone: boxMaterial(tex.stone, { scale: 2.6 }),
    shingle: boxMaterial(tex.shingle, { scale: 1.7 }),
    shingleWood: boxMaterial(tex.shingleWood || tex.shingle, { scale: 1.4 }), // v3.53
    woodBox: boxMaterial(tex.driftwood, { scale: 1.2, tint: 0xb59a7c }),
    birchLeaves: foliageMaterial({ map: ctex.birchLeaves, sway: 0.09, translucency: 0.45 }),
    bushLeaves: foliageMaterial({ map: ctex.bushLeaves, sway: 0.12, translucency: 0.35 }),
    pineNeedles: foliageMaterial({ map: ctex.pineNeedles, sway: 0.018, translucency: 0.2, roughness: 0.85, alphaTest: 0.4 }),
    flowers: foliageMaterial({ map: ctex.flowers, sway: 0.3, translucency: 0.3, roughness: 0.7, alphaTest: 0.5 }),
    fern: foliageMaterial({ map: ctex.fern, sway: 0.25, translucency: 0.45, roughness: 0.7, alphaTest: 0.42 }),
    reed: foliageMaterial({ color: 0xffffff, sway: 0.25, translucency: 0.3, vertexColors: true, roughness: 0.7 }),
    seaweed: foliageMaterial({ color: 0xffffff, sway: 0.35, translucency: 0.2, vertexColors: true, roughness: 0.55, seasonal: false }),
    plantSolid: foliageMaterial({ color: 0xffffff, sway: 0.06, translucency: 0.1, vertexColors: true, roughness: 0.6 }),
    metal: plainMaterial(0x8d9399, { roughness: 0.38, metalness: 0.9 }),
    iron: plainMaterial(0x3a3c40, { roughness: 0.55, metalness: 0.85, vertexColors: true }), // 꼭짓점 색 = 구운 그늘(v3.50 소품), 예전 조각은 흰색
    copperMetal: plainMaterial(0xb4643a, { roughness: 0.32, metalness: 0.95 }),
    rope: plainMaterial(0x9d8460, { roughness: 0.95, vertexColors: true }),
    cloth: plainMaterial(0xd8cfb8, { roughness: 0.95, side: THREE.DoubleSide }),
    painted: plainMaterial(0xffffff, { roughness: 0.6, vertexColors: true }),
    flask: flaskMaterial(),
    berry: plainMaterial(0xffffff, { roughness: 0.28, vertexColors: true }),
    veg: plainMaterial(0xffffff, { roughness: 0.62, vertexColors: true, side: THREE.DoubleSide }), // 채소·고추·버들 바구니(v3.94)
    mushroom: plainMaterial(0xffffff, { roughness: 0.62, vertexColors: true }),
    coal: plainMaterial(0x1a1410, { roughness: 0.9, emissive: 0xff5a10, emissiveIntensity: 1.5 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xfff1c8, roughness: 0.08, metalness: 0, transmission: 0, emissive: 0xffc56a, emissiveIntensity: 0.05 }),
    window: plainMaterial(0x1d2228, { roughness: 0.2, emissive: 0xffb050, emissiveIntensity: 0.0 }),
    pane: paneMaterial(),
    ember: emberMaterial(),
    crystal: crystalMaterial({ glow: 1.15 }),
    paper: plainMaterial(0xe3dac0, { roughness: 0.9 }),
    ash: plainMaterial(0x2a2724, { roughness: 1 }),
    waterTop: plainMaterial(0x16262a, { roughness: 0.05 }),
    leather: plainMaterial(0x4a2e1c, { roughness: 0.75 }),
    thread: plainMaterial(0xd8ccb0, { roughness: 0.9 }),
    clothDyed: plainMaterial(0x34507a, { roughness: 0.95, side: THREE.DoubleSide }),
    soup: plainMaterial(0x6a3e1a, { roughness: 0.25 }),
    clay: plainMaterial(0x8e5236, { roughness: 0.8 }),
    sack: plainMaterial(0xb09a72, { roughness: 1, vertexColors: true }),
    sawdust: plainMaterial(0xc4a474, { roughness: 1 }),
    // 검은 돛 약탈단(v0.5): 타르 먹인 검은 천, 부두목 천막의 붉은 천, 숲머리 상자에 묶은 초록 천
    sailBlack: plainMaterial(0x1d1b1c, { roughness: 0.92, side: THREE.DoubleSide }),
    clothRed: plainMaterial(0x6e1e18, { roughness: 0.95, side: THREE.DoubleSide }),
    clothGreen: plainMaterial(0x3e5a2c, { roughness: 0.95, side: THREE.DoubleSide }),
    bone: plainMaterial(0xd8ccb4, { roughness: 0.7 }),
    // 옛 등불터(v0.5.1): 벽화 돋을새김의 빛바랜 칠, 영석 빛(밝은·흐린), 등대 등명실 유리
    muralPaint: plainMaterial(0x5a6e7c, { roughness: 0.85 }),
    clothBlue: plainMaterial(0x2f5f9e, { roughness: 0.95, side: THREE.DoubleSide }),
    spirit: plainMaterial(0x9fe6ff, { roughness: 0.3, emissive: 0x5fc8ff, emissiveIntensity: 1.4 }),
    spiritDim: plainMaterial(0x6f9aae, { roughness: 0.5, emissive: 0x3f8fb8, emissiveIntensity: 0.45 }),
    // v2.4: 물고기 떼·달맞이풀
    ripple: new THREE.MeshBasicMaterial({ color: 0xe6f2f4, transparent: true, opacity: 0.42, depthWrite: false }),
    fishSilver: plainMaterial(0xb9c3c8, { roughness: 0.3, metalness: 0.55 }),
    fishEel: plainMaterial(0x3b3a2a, { roughness: 0.32 }),
    fishTrout: plainMaterial(0x8f8270, { roughness: 0.32, metalness: 0.3 }),
    moonPetal: plainMaterial(0xf3e9b4, { roughness: 0.6, emissive: 0xefd77a, emissiveIntensity: 0.4, side: THREE.DoubleSide }),
    lens: new THREE.MeshPhysicalMaterial({ color: 0xfff1c8, roughness: 0.08, metalness: 0, transmission: 0, emissive: 0xffc56a, emissiveIntensity: 0.05 }),
  };
  if (REAL) realObjects(m, tex);
  m.plasterTint = m.plaster;
  m.wreckWood = boxMaterial(tex.driftwood, { scale: 1.5, tint: 0x8a7a66 });
  // 카메라와 나 사이 마을 물체(기둥·깃발·탑·가로등·벽)를 점무늬로 비운다(v3.69). 카메라 2.8m 안(v3.72: 1.4m는 탑·큰 벽이 화면을 덮었다)은 비운다
  for (const k of ['planks', 'planksDark', 'plaster', 'stone', 'shingle', 'shingleWood', 'woodBox', 'barkDark', 'birch', 'iron', 'metal', 'copperMetal', 'cloth', 'clothRed', 'clothDyed', 'clothBlue', 'clothGreen', 'sailBlack', 'rope', 'painted', 'sack', 'leather', 'clay', 'veg', 'soup']) {
    if (m[k]) addNearFade(m[k], { near: [0.8, 2.8, 3.5, 6.0, 0.35, 0.5] });
  }
  return m;
}
