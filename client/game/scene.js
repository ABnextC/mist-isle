// 렌더러·카메라·빛·하늘·안개·후처리를 묶는다. 화질 단계에 따라 그림자·후처리·해상도가 바뀐다.

import * as THREE from 'three';
import { installHeightFog } from './gfx/fog.js';
import { createSky } from './gfx/sky.js';
import { createPost } from './gfx/post.js';
import { pixelRatioFor } from './gfx/quality.js';

const lerp = THREE.MathUtils.lerp;

export function createScene(canvas, { tier, textures }) {
  installHeightFog();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x9fb0c0, 0.003);
  let fogMul = 1;
  let fogNow = 1;
  let indoorTo = 0; // 집 안이면 1: 하늘빛·안개·해 빛내림을 죽이고 따뜻한 약한 빛으로(v3.24)
  let indoor = 0;
  let mapD = 0; // 큰 지도(M)를 볼 때 카메라 높이(m). 0이면 평소
  const sunNdc = new THREE.Vector3();
  const raysCol = new THREE.Color();
  const camera = new THREE.PerspectiveCamera(52, 1, 0.12, 6000);

  // 해(낮)와 달(밤)을 번갈아 맡는 주광 하나. 그림자는 이 빛만 드리운다.
  const key = new THREE.DirectionalLight(0xffffff, 3);
  key.castShadow = true;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.035;
  key.shadow.radius = 2;
  scene.add(key, key.target);
  const fill = new THREE.HemisphereLight(0x5a6c90, 0x161a1e, 0);
  scene.add(fill);

  const sky = createSky(renderer, scene, { tier, textures });
  const post = createPost(renderer, scene, camera);
  post.setClouds(sky.clouds.u, 0.42); // 구름 그림자(v3.62)
  let current = tier;

  function applyTier(t) {
    current = t;
    const sm = Math.min(t.shadow, renderer.capabilities.maxTextureSize || 4096); // 8192를 못 받는 GPU는 줄인다(v3.59)
    key.shadow.mapSize.set(sm, sm);
    key.shadow.radius = t.shadowRadius ?? 2;
    if (key.shadow.map) {
      key.shadow.map.dispose();
      key.shadow.map = null;
    }
    shadowNow = 0;
    fitShadow();
    resize();
    post.configure(t);
  }

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // 그릴 배율은 창 크기에 따라 다시 정한다(픽셀 수 상한)
    renderer.setPixelRatio(pixelRatioFor(current, w, h));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    post.setSize();
  }
  window.addEventListener('resize', resize);

  // 그림자 지도가 움직일 때 떨리지 않게 빛 공간의 텍셀 단위로 맞춘다
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const snapped = new THREE.Vector3();
  // 그림자가 덮는 반지름: 지도에서는 보이는 땅만큼 넓힌다
  const shadowR = () => Math.max(current.shadowRange, Math.min(300, mapD * 0.75));
  let shadowNow = 0;
  function fitShadow() {
    const r = shadowR();
    if (Math.abs(r - shadowNow) < shadowNow * 0.04) return;
    shadowNow = r;
    Object.assign(key.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: Math.max(420, 2.2 * r + 200) });
    key.shadow.camera.updateProjectionMatrix();
  }
  function placeKey(dir, focus) {
    fitShadow();
    fwd.copy(dir).negate();
    right.crossVectors(Math.abs(fwd.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : THREE.Object3D.DEFAULT_UP, fwd).normalize();
    up.crossVectors(fwd, right);
    const texel = (2 * shadowNow) / current.shadow;
    const a = Math.round(focus.dot(right) / texel) * texel;
    const b = Math.round(focus.dot(up) / texel) * texel;
    const c = focus.dot(fwd);
    snapped.copy(right).multiplyScalar(a).addScaledVector(up, b).addScaledVector(fwd, c);
    key.target.position.copy(snapped);
    key.position.copy(snapped).addScaledVector(dir, Math.max(200, shadowNow * 1.1 + 60));
    key.target.updateMatrixWorld();
  }

  // f: 하루 안 위치(0~1). 낮·밤·노을 정도를 돌려준다.
  function setTime(f, dayFrac, focus, t, nowMs) {
    const st = sky.update(f, dayFrac, t, camera, nowMs);
    const night = st.night;
    if (st.sunElev > -0.02) {
      key.color.copy(sky.sunColor);
      key.intensity = 4.2 * st.day;
      placeKey(sky.sunDir, focus);
    } else {
      key.color.setRGB(0.62, 0.72, 1.0);
      key.intensity = 0.9 * night;
      placeKey(sky.moonDir, focus);
    }
    indoor += (indoorTo - indoor) * 0.08;
    if (indoor < 0.002) indoor = 0;
    fill.intensity = Math.max(0.55 * night, 1.05 * indoor);
    if (indoor > 0) {
      fill.color.setRGB(0.62, 0.5, 0.38).lerp(raysCol.setRGB(0.35, 0.42, 0.6), night * (1 - indoor));
      fill.groundColor.setRGB(0.12, 0.08, 0.05);
    } else {
      fill.color.setHex(0x5a6c90);
      fill.groundColor.setHex(0x161a1e);
    }
    post.setNight(night);
    // 빛내림(v2.0): 해가 화면 앞쪽에 있고 낮을수록 짙다(안개가 짙으면 더)
    {
      sunNdc.copy(camera.position).addScaledVector(sky.sunDir, 1000).project(camera);
      const front = sunNdc.z < 1 ? 1 : 0;
      const onScreen = 1 - THREE.MathUtils.smoothstep(Math.max(Math.abs(sunNdc.x), Math.abs(sunNdc.y)), 1.1, 1.9);
      const low = 0.45 + 0.55 * (1 - THREE.MathUtils.smoothstep(st.sunElev, 0.15, 0.8));
      const k = (1 - indoor) * front * onScreen * low * Math.max(0, 1 - night * 1.4) * THREE.MathUtils.smoothstep(st.sunElev, -0.02, 0.06) * (0.32 + 0.22 * fogNow);
      raysCol.copy(sky.sunColor).multiplyScalar(0.55);
      post.setRays(sunNdc.x * 0.5 + 0.5, sunNdc.y * 0.5 + 0.5, k, raysCol, t);
    }
    // 해가 낮을수록 그림자 여드름이 생기니 띄움을 키운다
    const lowSun = 1 - THREE.MathUtils.smoothstep(Math.abs(st.sunElev), 0.08, 0.45);
    key.shadow.normalBias = 0.035 + 0.12 * lowSun;
    key.shadow.bias = -0.0004 - 0.0012 * lowSun;
    scene.fog.color.copy(sky.fogColor);
    // 늪(v0.6)에선 안개가 짙다: fogMul을 천천히 따라간다
    fogNow += (fogMul - fogNow) * 0.02;
    scene.fog.density = lerp(lerp(0.0013, 0.0028, st.gold), 0.0085, night) * fogNow * (1 - 0.85 * indoor) * (mapD ? 0.12 : 1);
    scene.environmentIntensity = lerp(lerp(0.7, 1.0, st.gold), 1.2, night) * (1 - 0.7 * indoor);
    renderer.toneMappingExposure = lerp(lerp(0.66, 1.1, st.gold), 1.3, night) * (1 + 0.45 * indoor) * (mapD ? 1 + 0.9 * night : 1); // 밤 지도는 읽히게 밝힌다
    return st;
  }

  applyTier(tier);
  // 미리 데우기(v0.4.5). 처음 보는 물체가 화면에 들어올 때 멈칫하지 않게 로딩 화면 안에서 끝낸다.
  // 1) 모든 재질 셰이더를 병렬로 컴파일한다(KHR_parallel_shader_compile가 있으면 기다리는 동안 화면이 멈추지 않는다).
  // 2) 장면의 모든 물체를 화면 밖·먼 곳·꺼 둔 것까지 한 번 실제로 그린다(그림자·후처리 포함).
  //    compile()은 재질마다 한 번, 처음 만난 물체 종류로만 만든다. 같은 재질을 쓰는 인스턴스·뼈대 물체 변형,
  //    그림자 깊이 셰이더, Windows(ANGLE→D3D)가 첫 그리기 때 따로 만드는 실행 파일, 텍스처·정점 올리기는 2에서 끝난다.
  async function warm({ extra = [], say = null } = {}) {
    const t0 = performance.now();
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(post.target());
    for (const o of extra) scene.add(o);
    try {
      await renderer.compileAsync(scene, camera);
    } catch { /* 아래에서 그리며 컴파일된다 */ }
    renderer.setRenderTarget(prev);
    const t1 = performance.now();
    if (say) await say();
    const saved = [];
    scene.traverse((o) => {
      if (o.isLight || o.isCamera) return; // 빛 개수가 바뀌면 다른 셰이더가 되니 건드리지 않는다
      saved.push([o, o.visible, o.frustumCulled, o.isInstancedMesh ? o.count : -1]);
      o.visible = true;
      o.frustumCulled = false;
      if (o.isInstancedMesh && o.count === 0) o.count = Math.min(1, o.instanceMatrix.count);
    });
    const gl = renderer.getContext();
    const px = new Uint8Array(4);
    try {
      for (let i = 0; i < 2; i++) {
        post.render();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // GPU가 다 끝낼 때까지 여기서 기다린다
      }
    } finally {
      for (const [o, vis, fc, cnt] of saved) {
        o.visible = vis;
        o.frustumCulled = fc;
        if (cnt >= 0) o.count = cnt;
      }
      for (const o of extra) scene.remove(o);
    }
    post.render();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const t2 = performance.now();
    return { compileMs: Math.round(t1 - t0), drawMs: Math.round(t2 - t1), programs: renderer.info.programs.length };
  }
  // 초상화(v2.0): 얼굴 앞에 작은 카메라를 두고 화면 구석에 한 번 그린 뒤 2D 캔버스로 떠 온다.
  // 바로 뒤에 본 장면을 그리므로 화면에는 남지 않는다. 화면 출력(톤 매핑·색 공간)이 그대로 적용된다.
  const pcam = new THREE.PerspectiveCamera(26, 1, 0.05, 80);
  function portrait(head, from, size = 160) {
    const S = Math.min(size, renderer.domElement.width, renderer.domElement.height);
    pcam.position.copy(from);
    pcam.lookAt(head);
    pcam.updateMatrixWorld();
    return post.snapshot(pcam, S).toDataURL('image/jpeg', 0.86);
  }
  return {
    renderer, scene, camera, key, setTime, applyTier, resize, warm, portrait,
    setFog(m) { fogMul = m; },
    setIndoor(k) { indoorTo = k; },
    setMap(d) { mapD = d; },
    post,
    render: () => post.render(),
    get tier() { return current; },
  };
}
