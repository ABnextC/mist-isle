// 강·개울(v3.16): 코어가 판 물길(terrain.rivers)을 따라 물띠를 깐다.
// 바다는 높이 0의 큰 판이지만 강은 땅 위에서 흐르므로, 물띠가 물길 가운데 선을 따라 내려가며 높이(surf)가 하류로 낮아진다.
// 물띠 반폭은 코어가 판 평평한 바닥(w/2+1)보다 조금 좁게 잡아 바깥으로 삐져나가지 않는다.
import * as THREE from 'three';
import { NOISE } from './glsl.js';


function ribbon(pts) {
  const pos = [];
  const across = [];
  const along = [];
  const fade = [];
  const idx = [];
  let run = 0;
  const total = pts.length;
  let len = 0;
  for (let n = 1; n < total; n++) len += Math.hypot(pts[n][0] - pts[n - 1][0], pts[n][1] - pts[n - 1][1]);
  for (let n = 0; n < total; n++) {
    const a = pts[Math.max(0, n - 1)];
    const b = pts[Math.min(total - 1, n + 1)];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / L;
    const nz = (b[0] - a[0]) / L;
    const half = pts[n][3] / 2 + 0.9;
    if (n) run += Math.hypot(pts[n][0] - pts[n - 1][0], pts[n][1] - pts[n - 1][1]);
    // 원천(위)과 바다 입구(아래) 가까이에서 옅어진다
    const f = Math.min(1, run / 6) * Math.min(1, (len - run) / 5 + 0.0001);
    for (const sgn of [-1, 1]) {
      pos.push(pts[n][0] + nx * half * sgn, pts[n][2] + 0.03, pts[n][1] + nz * half * sgn);
      across.push(sgn);
      along.push(run);
      fade.push(f);
    }
    if (n) { const k = n * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
  }
  return { pos, across, along, fade, idx };
}

export function createRivers(scene, { rivers, tex, tier }) {
  if (!rivers || !rivers.length) return { update() {}, mesh: null };
  const P = [];
  const A = [];
  const D = [];
  const F = [];
  const I = [];
  for (const rv of rivers) {
    const r = ribbon(rv.pts);
    const base = P.length / 3;
    P.push(...r.pos);
    A.push(...r.across);
    D.push(...r.along);
    F.push(...r.fade);
    for (const i of r.idx) I.push(base + i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setAttribute('aAcross', new THREE.Float32BufferAttribute(A, 1));
  geo.setAttribute('aAlong', new THREE.Float32BufferAttribute(D, 1));
  geo.setAttribute('aFade', new THREE.Float32BufferAttribute(F, 1));
  geo.setIndex(I);
  geo.computeBoundingSphere();
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x1a4a4a, roughness: 0.08, metalness: 0, ior: 1.333, transparent: true, depthWrite: false,
    specularIntensity: 1, envMapIntensity: 1.0, side: THREE.DoubleSide,
  });
  const U = { uTime: { value: 0 }, tRipple: { value: tex.water.N } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aAcross;
        attribute float aAlong;
        attribute float aFade;
        varying float vAcross;
        varying float vAlong;
        varying float vFade;
        varying vec3 vWPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAcross = aAcross; vAlong = aAlong; vFade = aFade;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        uniform sampler2D tRipple;
        varying float vAcross;
        varying float vAlong;
        varying float vFade;
        varying vec3 vWPos;
        ${NOISE}
        float gFoam;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float edge = abs(vAcross);
        vec3 mid = vec3(0.03, 0.17, 0.2);
        vec3 side = vec3(0.12, 0.34, 0.3);
        diffuseColor.rgb = mix(mid, side, smoothstep(0.1, 0.95, edge));
        float fn = fbm3(vec2(vAlong * 0.35 - uTime * 0.9, vAcross * 2.0));
        gFoam = smoothstep(0.62, 0.95, edge + fn * 0.35 - 0.1) * 0.8;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.94, 0.94), gFoam);
        // v3.79: 가장자리는 얕은 물처럼 옅게(바닥 자갈이 비친다). 칼로 자른 듯한 파란 띠로 보이던 것
        diffuseColor.a = clamp(mix(0.82, 0.25, smoothstep(0.35, 1.0, edge)) + gFoam * 0.3, 0.0, 1.0) * vFade;`)
      // v3.79: 바다(v3.74)처럼 내려다보는 물의 밝은 하늘 반사를 누른다. 개울이 하늘빛 파란 띠로 떠 보였다
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          float sl = dot(reflectedLight.indirectSpecular, vec3(0.2126, 0.7152, 0.0722));
          float down = smoothstep(0.2, 0.55, abs(dot(geometryNormal, geometryViewDir)));
          reflectedLight.indirectSpecular *= mix(1.0, 1.0 / (1.0 + max(sl - 0.015, 0.0) * 30.0), down);
          // 큰 지도(M)처럼 높은 데서 곧장 내려다볼 때: 하늘빛 대신 물빛과 흐름 결이 보이게
          float high = smoothstep(28.0, 80.0, length(vViewPosition)) * smoothstep(0.55, 0.8, abs(dot(geometryNormal, geometryViewDir)));
          float flow = fbm3(vec2(vAlong * 0.22 - uTime * 0.5, vAcross * 2.6 + 5.0));
          reflectedLight.indirectSpecular *= 1.0 - 0.85 * high;
          reflectedLight.indirectDiffuse += vec3(0.012, 0.085, 0.095) * high * (0.55 + 0.9 * flow) * (1.0 - 0.35 * abs(vAcross));
          reflectedLight.indirectDiffuse += vec3(0.16, 0.2, 0.2) * high * smoothstep(0.56, 0.8, flow);
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.7, gFoam);')
      .replace('#include <normal_fragment_maps>', `
        vec2 q1 = vec2(vAlong / 5.0 - uTime * 0.45, vAcross * 0.6);
        vec2 q2 = vec2(vAlong / 2.3 - uTime * 0.8, vAcross * 1.1 + 0.37);
        vec2 r1 = texture2D(tRipple, q1).xy * 2.0 - 1.0;
        vec2 r2 = texture2D(tRipple, q2).xy * 2.0 - 1.0;
        vec2 rr = (r1 * 0.6 + r2 * 0.4) * mix(0.7, 0.25, gFoam);
        vec3 nW = normalize(inverseTransformDirection(normal, viewMatrix) + vec3(rr.x, 0.0, rr.y));
        normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 3;
  mesh.receiveShadow = tier.id !== 'low';
  mesh.frustumCulled = false;
  scene.add(mesh);
  return { mesh, update(t) { U.uTime.value = t; } };
}
