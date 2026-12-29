// 수정(v3.92): 육각 기둥에 여섯 면이 어긋나게 모이는 끝. 속 금과 뿌연 결은 셰이더가 눈길을 꺾어 들여다보며 그린다.
// 안개의 심장(town.js heartCrystal)과 서리·심장 문 파수꾼의 등(realbeasts.js)이 같이 쓴다.
import * as THREE from 'three';
import { G } from './materials.js';

// 수정 한 자루(바닥 원점, +y로 자람). r 반지름, h 높이, R 난수. 꼭짓점 색 = (빛 세기, 높이 비율, 반지름 m의 절반)
export function crystalGeo(r, h, R, glow = 1) {
  const pos = [];
  const col = [];
  const tipX = (R() - 0.5) * r * 0.7;
  const tipZ = (R() - 0.5) * r * 0.7;
  const cap = Math.min(h * 0.4, r * (1.5 + R() * 0.7)); // 끝 뿔의 높이
  const flip = R() < 0.5 ? 1 : 0;
  const low = [];
  const high = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (R() - 0.5) * 0.22;
    const k = r * (0.88 + R() * 0.24);
    low.push([Math.cos(a) * k * 1.08, 0, Math.sin(a) * k * 1.08]);
    high.push([Math.cos(a) * k * 0.9, h - cap * (1 + ((i + flip) % 2 ? 0.34 : -0.16) + (R() - 0.5) * 0.22), Math.sin(a) * k * 0.9]);
  }
  const tip = [tipX, h, tipZ];
  const tri = (...v) => { for (const p of v) { pos.push(...p); col.push(glow, p[1] / h, Math.min(1, r / 2)); } };
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    tri(low[i], high[i], low[j]);
    tri(low[j], high[i], high[j]);
    tri(high[i], tip, high[j]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals(); // 색인이 없어 면마다 각진 법선이 된다
  return g;
}

// deep 두꺼운 속 색, light 얇은 가장자리와 금의 색, glow 스스로 내는 빛 세기, breath 숨 쉬는 폭
export function crystalMaterial({ deep = 0x0c4a78, light = 0xa8e8ff, glow = 1, breath = 0.18 } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0x0d1c26, roughness: 0.09, metalness: 0, ior: 1.55, clearcoat: 0.6, clearcoatRoughness: 0.04 });
  const U = { uDeep: { value: new THREE.Color(deep) }, uLight: { value: new THREE.Color(light) }, uGlow: { value: glow }, uBreath: { value: breath }, uTime: G.uTime };
  m.userData.glow = U.uGlow;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 color;\nvarying vec3 vCP;\nvarying vec3 vCN;\nvarying vec3 vCam;\nvarying vec3 vCI;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vCP = position; vCN = normal; vCI = color;
        #ifdef USE_INSTANCING
        vCam = (inverse(modelMatrix * instanceMatrix) * vec4(cameraPosition, 1.0)).xyz;
        #else
        vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCP;
        varying vec3 vCN;
        varying vec3 vCam;
        varying vec3 vCI;
        uniform vec3 uDeep;
        uniform vec3 uLight;
        uniform float uGlow;
        uniform float uBreath;
        uniform float uTime;
        float crH(vec3 p) { p = fract(p * vec3(0.1031, 0.1130, 0.1377)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
        float crN(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(crH(i), crH(i + vec3(1, 0, 0)), f.x), mix(crH(i + vec3(0, 1, 0)), crH(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(crH(i + vec3(0, 0, 1)), crH(i + vec3(1, 0, 1)), f.x), mix(crH(i + vec3(0, 1, 1)), crH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
        }`)
      .replace('#include <roughnessmap_fragment>', `
        float crS = max(vCI.b * 2.0, 0.03);
        // 자란 결: 옆면에 가로로 가는 줄
        float crLine = crN(vec3(vCP.x * 3.0 / crS, vCP.y * 26.0 / crS, vCP.z * 3.0 / crS));
        float roughnessFactor = clamp(roughness + smoothstep(0.55, 0.8, crLine) * 0.22 + (1.0 - smoothstep(0.0, 0.3, vCI.g)) * 0.35, 0.05, 1.0);`)
      .replace('#include <emissivemap_fragment>', `
        {
          vec3 N = normalize(vCN);
          vec3 V = normalize(vCam - vCP);
          vec3 R = refract(-V, N, 0.64);
          float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
          float veil = 0.0;
          float mist = 0.0;
          for (int i = 0; i < 6; i++) {
            float k = (float(i) + 0.4) / 6.0;
            vec3 p = (vCP + R * crS * 1.7 * k) / crS;
            float s = abs(crN(p * vec3(1.9, 0.42, 1.9) + p.yxx * vec3(0.5, 0.0, -0.35) + 11.0) - 0.5); // 얇은 금: 잡음의 한가운데 값이 만드는 막. 자란 쪽으로 길게 눕힌다
            veil += (1.0 - smoothstep(0.0, 0.022, s)) * smoothstep(0.5, 0.78, crN(p * vec3(5.0, 2.2, 5.0) + 3.0)) * (1.0 - k * 0.6);
            mist += crN(p * vec3(2.2, 1.1, 2.2) - vec3(0.0, uTime * 0.05, 0.0)) * (1.0 - k * 0.5);
          }
          veil = min(veil * 0.42, 1.0);
          mist = smoothstep(0.42, 0.8, mist / 4.3);
          // 뒷면에서 되비친 각: 꺾인 눈길이 닿는 뒷벽을 여섯 모로 나눠 면마다 밝기를 달리한다
          float side = floor(atan(R.x, R.z) * 1.9099 + 0.5);
          float facet = crH(vec3(side, 1.0, floor(dot(N, vec3(7.0, 3.0, 5.0)))) + 5.0);
          float foot = 1.0 - smoothstep(0.0, 0.55, vCI.g); // 뿌리는 뿌옇고 어둡다
          vec3 c = mix(uDeep * (0.22 + 0.85 * facet) * (0.75 + 0.5 * vCI.g), uLight * 0.5, mist * 0.3);
          c += uLight * (veil * 0.8 + pow(facet, 6.0) * 0.3);
          c = mix(c, uDeep * 0.55 + uLight * 0.1 * mist, foot * 0.55);
          c += uLight * fres * 0.35;
          float br = 1.0 + uBreath * sin(uTime * 0.9 - vCI.g * 1.8);
          totalEmissiveRadiance += c * uGlow * vCI.r * br;
        }`);
  };
  m.customProgramCacheKey = () => 'crystal';
  return m;
}
