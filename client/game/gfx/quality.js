// 화질 단계. PC는 최고(v3.59), 휴대폰은 중간에서 시작하고 fps가 모자라면 스스로 한 단계씩 내린다.
// 고른 단계는 브라우저에 기억한다(설정 창에서 바꿀 수 있다).

const KEY = 'mist-isle:gfx';
const AUTO_KEY = 'mist-isle:gfx-auto';

// rank: 높을수록 무겁다. maxPx: 그리는 픽셀 수 상한(창 크기·배율과 무관하게 GPU 일을 묶는다). ssaa: 이 배율보다는 크게 그린다(최고).
export const TIERS = {
  ultra: {
    // v3.59 PC 기준(모바일 접음): 그림자 8192·100m, 풀 18만 포기·95m, 숲 1.25배, 가까운 나무 140m, 먼 숲 판자 9m 칸(v3.82: 6m).
    // 주변 그늘(GTAO)은 반 해상도로 둔다: 전체 해상도는 먼 숲 비탈의 그늘이 옅어져 산이 뿌옇게 뜬다
    id: 'ultra', rank: 3, label: '최고', maxDpr: 2.5, ssaa: 1.5, maxPx: 8.4e6, shadow: 8192, shadowRange: 100, shadowRadius: 2.5,
    post: true, ao: true, aoSamples: 16, bloom: true, aa: 'smaa',
    grass: 180000, grassR: 95, terrainN: 720, water: 300, flora: 1.25, nearCrown: 140, fullCrown: 45, envSize: 512, texTerrain: 2048, texObject: 2048, charNear: 60, farForest: 6,
  },
  // 최고에서 그리는 점 수만 줄인 단계(v3.97). 풀·숲·질감은 그대로다. 설정에는 없고 자동 조절이 먼저 들른다. 아래에서 채운다
  ultraLite: null,
  high: {
    id: 'high', rank: 2, label: '높음', maxDpr: 2, maxPx: 3.7e6, shadow: 4096, shadowRange: 70, shadowRadius: 2,
    post: true, ao: true, aoSamples: 12, bloom: true, aa: 'smaa',
    grass: 75000, grassR: 62, terrainN: 560, water: 220, flora: 1, nearCrown: 90, fullCrown: 32, envSize: 256, texTerrain: 2048, texObject: 1024, charNear: 26, farForest: 8,
  },
  medium: {
    id: 'medium', rank: 1, label: '중간', maxDpr: 1.5, maxPx: 2.2e6, shadow: 2048, shadowRange: 46, shadowRadius: 2,
    post: true, ao: false, bloom: true, aa: 'fxaa',
    grass: 23000, grassR: 36, terrainN: 400, water: 160, flora: 0.75, nearCrown: 55, fullCrown: 22, envSize: 128, texTerrain: 1024, texObject: 512, charNear: 18,
  },
  low: {
    id: 'low', rank: 0, label: '낮음', maxDpr: 1.2, maxPx: 1.1e6, shadow: 1024, shadowRange: 32, shadowRadius: 2,
    post: false, ao: false, bloom: false, aa: null,
    grass: 8000, grassR: 24, terrainN: 280, water: 110, flora: 0.5, nearCrown: 40, envSize: 64, texTerrain: 512, texObject: 256, charNear: 12,
  },
};
TIERS.ultraLite = { ...TIERS.ultra, key: 'ultraLite', label: '최고(해상도 낮춤)', ssaa: 0, maxPx: 3.7e6 };
const ORDER = ['ultra', 'ultraLite', 'high', 'medium', 'low'];
const keyOf = (t) => t.key || t.id;

// 창 크기·화면 배율을 보고 실제로 그릴 배율을 정한다
export function pixelRatioFor(t, w = window.innerWidth, h = window.innerHeight) {
  const dpr = window.devicePixelRatio || 1;
  let s = Math.min(dpr, t.maxDpr);
  if (t.ssaa) s = Math.max(s, Math.min(t.ssaa, t.maxDpr));
  s = Math.min(s, Math.sqrt(t.maxPx / Math.max(1, w * h)));
  return Math.max(0.5, Math.round(s * 100) / 100);
}

function read(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key, v) {
  try {
    if (v == null) localStorage.removeItem(key);
    else localStorage.setItem(key, v);
  } catch { /* 저장 불가 */ }
}

// 'auto' 또는 단계 이름
export function chosenTier() {
  const v = read(KEY);
  return v && (v === 'auto' || TIERS[v]) ? v : 'auto';
}

export function setChosenTier(v) {
  write(KEY, v === 'auto' ? null : v);
  if (v === 'auto') write(AUTO_KEY, null);
}

// 이번 실행에서 쓸 단계
export function startTier(touch) {
  const c = chosenTier();
  if (c !== 'auto') return TIERS[c];
  const remembered = read(AUTO_KEY);
  if (remembered && TIERS[remembered]) return TIERS[remembered];
  return touch ? TIERS.medium : TIERS.ultra; // v3.59: PC는 최고에서 시작하고 느리면 스스로 내린다
}

// fps(와 잴 수 있으면 GPU 시간)를 보고 단계를 바꾼다. 처음 몇 초는 셰이더 준비로 느리니 건너뛴다.
// 내리기: 5초 평균이 최고에서 50fps, 그 아래에서 42fps 밑일 때. 최고에서는 해상도부터 낮춘다(v3.97). 올리기(높음→최고, 한 번만): 100fps 넘게 나오거나, GPU가 한 장에 5.5ms도 안 쓰면서 55fps 이상.
export function createAutoTuner(onChange) {
  let t = 0;
  let frames = 0;
  let acc = 0;
  let drops = 0;
  let ups = 0;
  let gpuAcc = 0;
  let gpuN = 0;
  const WARM = 6;
  const WINDOW = 5;
  return {
    gpu(ms) {
      if (ms > 0) {
        gpuAcc += ms;
        gpuN++;
      }
    },
    tick(dt, tier) {
      if (chosenTier() !== 'auto' || drops >= 3) return;
      if (dt > 0.2) return; // 탭을 잠시 떠났다 온 프레임은 세지 않는다
      t += dt;
      if (t < WARM) return;
      frames++;
      acc += dt;
      if (acc < WINDOW) return;
      const fps = frames / acc;
      const gpu = gpuN >= 8 ? gpuAcc / gpuN : null;
      frames = 0;
      acc = 0;
      gpuAcc = 0;
      gpuN = 0;
      const i = ORDER.indexOf(keyOf(tier));
      if (fps < (tier.id === 'ultra' ? 50 : 42) && i < ORDER.length - 1) {
        drops++;
        const next = TIERS[ORDER[i + 1]];
        write(AUTO_KEY, keyOf(next));
        onChange(next, fps, 'down');
      } else if (tier.id === 'high' && ups === 0 && drops === 0 && (fps >= 100 || (gpu !== null && gpu < 5.5 && fps >= 55))) {
        ups++;
        write(AUTO_KEY, 'ultra');
        onChange(TIERS.ultra, fps, 'up');
      }
    },
  };
}
