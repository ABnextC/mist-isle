// 촛불과 벽난로 불길(v3.91): 카메라 쪽으로 도는 세로 판 하나에 불꽃을 식으로 그린다. 모두 한 번에 그린다.
// town.candles = [{ p }], town.hearths = [{ p, s, ry, k 크기 배율, w 벌어짐, far 보이는 거리, off 꺼짐 }]. 가까운 것만 채운다(멀면 화소 하나도 안 된다).
import * as THREE from 'three';
import { G } from './materials.js';

const MAX = 110;
const FAR = 22; // m. 이보다 먼 불꽃은 그리지 않는다
const TONGUES = [[-0.26, 0.0, 0.72], [0.02, -0.1, 1.0], [0.25, 0.02, 0.8], [-0.08, 0.12, 0.62]]; // 벽난로 불길 갈래 [옆, 앞뒤, 크기]

const VERT = `
attribute vec4 iPos; // xyz, 크기
attribute vec2 iKind; // 0 촛불 / 1 불길, 씨앗
varying vec2 vUv;
varying vec2 vKind;
void main() {
  vUv = uv;
  vKind = iKind;
  // 세로축은 세운 채 카메라 쪽으로만 돈다
  vec3 toCam = cameraPosition - iPos.xyz;
  vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x) + vec3(1e-5, 0.0, 0.0));
  vec3 wp = iPos.xyz + right * position.x * iPos.w + vec3(0.0, position.y * iPos.w, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const FRAG = `
uniform float uTime;
uniform float uDay;
varying vec2 vUv;
varying vec2 vKind;
float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { return n2(p) * 0.55 + n2(p * 2.1 + 7.3) * 0.3 + n2(p * 4.3 + 2.1) * 0.15; }
void main() {
  float sd = vKind.y * 37.0;
  vec3 col;
  if (vKind.x < 0.5) {
    // 촛불: 판은 0.3m, 불꽃은 가운데 0.045m. 둘레는 옅은 빛무리
    vec2 q = (vUv - 0.5) * 0.3;
    float fl = n2(vec2(uTime * 2.6 + sd, sd)) - 0.5;
    float H = 0.043 * (1.0 + 0.22 * fl);
    float y = (q.y + 0.004) / H;
    float x = q.x - fl * 0.006 * max(y, 0.0) * y;
    float w = 0.0068 * sqrt(clamp(y * 3.2, 0.0, 1.0)) * pow(clamp(1.0 - y, 0.0, 1.0), 0.62) * 1.25;
    float body = step(0.0, y) * step(y, 1.0) * (1.0 - smoothstep(w * 0.55, w + 0.0006, abs(x)));
    vec3 hot = mix(vec3(1.0, 0.62, 0.2), vec3(1.0, 0.86, 0.55), smoothstep(1.0, 0.35, y));
    hot = mix(vec3(0.12, 0.22, 0.75), hot, smoothstep(0.04, 0.3, y)); // 심지 언저리는 푸르다
    float r = length(q - vec2(0.0, 0.018));
    float halo = pow(clamp(1.0 - r / 0.145, 0.0, 1.0), 2.6);
    col = hot * body * 3.6 + vec3(1.0, 0.5, 0.17) * halo * mix(0.42, 0.12, uDay) * (1.0 + 0.3 * fl);
  } else {
    // 불길: 위로 흐르는 잡음으로 가장자리를 갉고, 아래는 밝고 위는 붉게
    vec2 q = vec2(vUv.x * 2.0 - 1.0, vUv.y);
    float t = uTime * 1.55;
    float bend = (fbm(vec2(sd, q.y * 1.3 - t * 0.8)) - 0.5) * 0.9 * q.y;
    float n = fbm(vec2(q.x * 2.3 + sd, q.y * 2.0 - t * 1.6));
    float width = 0.62 * pow(clamp(1.0 - q.y, 0.0, 1.0), 0.7) * smoothstep(-0.12, 0.16, q.y);
    float d = width - abs(q.x + bend) - (n - 0.32) * (0.25 + q.y * 0.95);
    float body = smoothstep(0.0, 0.2, d) * smoothstep(1.0, 0.8, vUv.y);
    float heat = clamp(d * 2.2 + 0.28 - q.y * 0.35, 0.0, 1.0);
    vec3 c = mix(vec3(0.75, 0.1, 0.012), vec3(1.0, 0.36, 0.05), smoothstep(0.05, 0.45, heat));
    c = mix(c, vec3(1.0, 0.6, 0.17), smoothstep(0.55, 1.0, heat));
    col = c * body * 1.1;
  }
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

export function createFlames(scene) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  geo.setAttribute('uv', quad.attributes.uv);
  const pos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const kind = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPos', pos);
  geo.setAttribute('iKind', kind);
  geo.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTime: { value: 0 }, uDay: G.uDay },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'flames';
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  scene.add(mesh);
  let wait = 0;
  // 불꽃 자리는 움직이지 않으므로 0.25초마다만 다시 고른다
  // movers = [{ p, s, id }]: 움직이는 몸에 붙은 불길(불 파수꾼의 갈기, v3.92). 매번 맨 뒤에 다시 적는다
  let n = 0;
  let fixed = 0;
  function update(dt, t, focus, { candles = [], hearths = [], movers = [] } = {}) {
    mat.uniforms.uTime.value = t;
    wait -= dt;
    if (!focus || (wait > 0 && !movers.length && n === fixed)) return;
    const put = (x, y, z, s, k, seed) => {
      if (n >= MAX) return;
      pos.setXYZW(n, x, y, z, s);
      kind.setXY(n, k, seed);
      n++;
    };
    if (wait > 0) {
      n = fixed;
      for (const m of movers) put(m.p.x, m.p.y + m.s * 0.42, m.p.z, m.s, 1, m.id);
      return flush();
    }
    wait = 0.25;
    n = 0;
    const near = (p, far = FAR) => (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2 < far * far;
    for (const h of hearths) {
      if (h.off || !near(h.p, h.far)) continue;
      const S = h.s * (h.k || 1);
      const W = S * (h.w || 1); // 갈래가 벌어지는 폭: 모닥불은 가운데로 모인다
      const c = Math.cos(h.ry || 0);
      const s = Math.sin(h.ry || 0);
      TONGUES.forEach(([a, b, k], i) => {
        const size = 0.62 * S * k;
        put(h.p.x + (a * c + b * s) * W, h.p.y + size * 0.47, h.p.z + (b * c - a * s) * W, size, 1, ((h.p.x + i * 1.37) * 0.171) % 1);
      });
    }
    for (const c of candles) if (near(c.p) && (!c.show || c.show())) put(c.p.x, c.p.y, c.p.z, 0.3, 0, Math.abs((c.p.x * 1.71 + c.p.z * 2.93) % 1));
    fixed = n;
    for (const m of movers) put(m.p.x, m.p.y + m.s * 0.42, m.p.z, m.s, 1, m.id);
    flush();
  }
  function flush() {
    geo.instanceCount = n;
    pos.needsUpdate = true;
    kind.needsUpdate = true;
  }
  return { update, mesh };
}
