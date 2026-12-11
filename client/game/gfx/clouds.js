// 입체 구름(v3.62): 하늘 셰이더의 납작한 구름 대신, 높이 900m 구름 층을 카메라 둘레 반구에 그린다.
// 한 점마다 해 쪽으로 두 번 더 재어(자기 그늘) 아랫면은 어둡고 해 쪽 가장자리는 밝게 빛난다(은빛 테두리).
// 같은 밀도 함수(CLOUD_GLSL)를 후처리가 써서 땅에 구름 그림자를 드리운다. 바람에 천천히 흘러간다.

import * as THREE from 'three';

export const CLOUD_GLSL = `
uniform float uCloudScale; uniform float uCloudCov; uniform vec2 uCloudWind; uniform float uCloudH;
float cH2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float cVn(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(cH2(i), cH2(i + vec2(1.0, 0.0)), u.x), mix(cH2(i + vec2(0.0, 1.0)), cH2(i + 1.0), u.x), u.y);
}
float cFbm(vec2 p, int oct) {
  float a = 0.5; float s = 0.0; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 6; i++) { if (i >= oct) break; s += a * cVn(p); p = m * p; a *= 0.5; }
  return s;
}
// q: 세계 xz(미터) → 구름 밀도 0~1. 큰 덩어리를 비튼 뒤 잔 결을 얹는다
float cloudDensity(vec2 q, int oct) {
  vec2 p = q * uCloudScale + uCloudWind;
  float w = cFbm(p * 0.45 + 3.1, 3);
  float n = cFbm(p + vec2(w * 0.9, w * 0.6), oct);
  return smoothstep(uCloudCov, uCloudCov + 0.26, n);
}
`;

const VERT = `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = `
${CLOUD_GLSL}
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uAmb; uniform vec3 uFogC; uniform float uOpacity; uniform vec3 uCamOff;
varying vec3 vW;
void main() {
  vec3 d = normalize(vW - cameraPosition);
  if (d.y < 0.01) discard;
  vec3 cp = cameraPosition + uCamOff; // 반사광 장면은 원점에서 찍으니 실제 카메라 자리를 더한다
  float t = (uCloudH - cp.y) / d.y;
  vec2 q = cp.xz + d.xz * t;
  float fade = 1.0 - smoothstep(8000.0, 24000.0, t);
  float den = cloudDensity(q, 5) * fade;
  if (den < 0.004) discard;
  // 자기 그늘: 해 쪽으로 120m·320m 옮겨 잰 밀도가 짙으면 그 점은 그늘 속이다
  vec2 toSun = uSunDir.xz / max(uSunDir.y, 0.18);
  float s1 = cloudDensity(q + toSun * 120.0, 3);
  float s2 = cloudDensity(q + toSun * 320.0, 3);
  float occl = clamp(s1 * 0.65 + s2 * 0.45 - den * 0.2, 0.0, 1.2);
  float lit = exp(-2.4 * occl);
  // 두꺼운 속은 아래에서 보면 어둡다
  lit *= mix(1.0, 0.58, smoothstep(0.45, 1.0, den));
  float mu = max(dot(d, uSunDir), 0.0);
  float silver = pow(mu, 10.0) * (1.0 - den) * 2.2 + pow(mu, 3.0) * 0.25;
  vec3 col = uAmb * (0.75 + 0.25 * (1.0 - den)) + uSunCol * (lit * 0.85 + silver);
  // v3.64: 먼 구름은 지평선 안개빛으로 녹인다(밤에 지평선 위 검은 띠가 지던 것)
  col = mix(col, uFogC, smoothstep(2500.0, 14000.0, t) * 0.9);
  gl_FragColor = vec4(col, min(1.0, den * 1.15) * uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createClouds(scene, envScene) {
  const u = {
    uCloudScale: { value: 1 / 650 },
    uCloudCov: { value: 0.5 },
    uCloudWind: { value: new THREE.Vector2(0, 0) },
    uCloudH: { value: 900 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: { value: new THREE.Color(1, 1, 1) },
    uAmb: { value: new THREE.Color(0.5, 0.55, 0.6) },
    uFogC: { value: new THREE.Color(0.6, 0.69, 0.78) },
    uOpacity: { value: 1 },
    uCloudDay: { value: 1 }, // 후처리 그림자 세기(밤엔 0)
    uCamOff: { value: new THREE.Vector3() },
  };
  const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.BackSide, fog: false });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(5600, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), mat);
  mesh.renderOrder = -8;
  // 반구는 카메라 먼 면(6000m) 바로 안쪽에 둔다. 가까이(2.8km) 두었더니 그보다 먼 산 위에 구름이 덧그려져 밤에 산줄기가 희게 떴다
  mesh.frustumCulled = false;
  scene.add(mesh);
  // 반사광 하늘에도 같은 구름(물에 비치는 구름이 하늘 구름과 맞는다). 값은 같은 객체를 나눠 쓰고 카메라 자리만 따로
  let envMesh = null;
  const envOff = { value: new THREE.Vector3() };
  if (envScene) {
    const em = new THREE.ShaderMaterial({ uniforms: { ...u, uCamOff: envOff }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.BackSide, fog: false });
    envMesh = new THREE.Mesh(mesh.geometry, em);
    envMesh.scale.setScalar(0.065); // 반사광 카메라 먼 면(400m) 안쪽
    envMesh.renderOrder = 1;
    envMesh.frustumCulled = false;
    envScene.add(envMesh);
  }
  const WIND = new THREE.Vector2(0.0042, 0.0016); // 구름 무늬 칸/초(약 3m/s)
  const tmp = new THREE.Color();
  function update(camera, sunDir, sunColor, fogColor, st, t) {
    mesh.position.copy(camera.position);
    envOff.value.copy(camera.position);
    u.uCloudWind.value.copy(WIND).multiplyScalar(t);
    // 해가 지면 해 빛은 0이 되고, 하늘보다 조금 어두운 덩어리로 남는다
    u.uSunDir.value.copy(sunDir);
    u.uSunCol.value.copy(sunColor).multiplyScalar(1.5 * st.day);
    // 그늘 쪽 빛: 낮엔 지평선 하늘빛, 밤엔 하늘보다 아주 조금 밝은 달빛 회색(구름이 밤하늘에 하얗게 뜨지 않게)
    tmp.copy(fogColor);
    u.uAmb.value.copy(tmp).multiplyScalar(0.3 + 0.85 * st.day + 0.35 * (st.twi || 0));
    // 박명: 해가 지평선 밑이어도 구름 아랫면은 노을빛을 받는다
    if (st.twi > 0) u.uSunCol.value.add(tmp.setRGB(0.55, 0.26, 0.14).multiplyScalar(st.twi * 0.8 * (1 - st.day)));
    u.uFogC.value.copy(fogColor);
    u.uCloudDay.value = st.day;
  }
  return { mesh, u, update };
}
