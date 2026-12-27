// 실사 그래픽: v3.85(2026-12-27 사용자 결정)부터 PC 본편의 기본이다. 설정 창에서 예전 그래픽으로 되돌릴 수 있다.
// 휴대폰·태블릿은 기본이 예전 그래픽이다(PC 기준으로 만든 무게라서). Node(테스트·도구)에서는 꺼져 있다.
// 주소로 고르면 설정보다 앞선다:
//   ?trial=real  실사 숲(스캔 나무·식물·2K 바닥). 정해진 섬의 숲에서 새로 시작하고, 저장은 하지 않는다
//   ?trial=now   같은 자리를 지금 그래픽으로(견주기용)
//   ?real=1·0    내 섬 그대로 실사로 · 예전 그래픽으로(저장 그대로)
// 자료: Poly Haven(CC0). 굽는 도구 tools/realforge
const Q = new URLSearchParams(globalThis.location?.search || '');
export const TRIAL = ['real', 'now'].includes(Q.get('trial')) ? Q.get('trial') : null;
const STYLE_KEY = 'mist-isle:style';
function chosenStyle() {
  try { return globalThis.localStorage?.getItem(STYLE_KEY) || null; } catch { return null; }
}
export function pickReal({ trial, real, style, browser, touch }) {
  if (trial) return trial === 'real';
  if (real !== null) return real !== '0';
  if (style) return style === 'real';
  return browser && !touch;
}
const BROWSER = typeof location !== 'undefined' && typeof document !== 'undefined';
export const REAL = pickReal({ trial: TRIAL, real: Q.get('real'), style: chosenStyle(), browser: BROWSER, touch: BROWSER && matchMedia('(pointer: coarse)').matches });
// 그래픽을 바꾸고 다시 연다. 주소에 붙은 real이 설정을 덮지 않게 뗀다
export function switchStyle(style) {
  if (TRIAL) return location.replace(`?trial=${style === 'real' ? 'real' : 'now'}`); // 시험판은 설정을 저장하지 않는다
  localStorage.setItem(STYLE_KEY, style);
  const u = new URL(location.href);
  u.searchParams.delete('real');
  if (u.href === location.href) location.reload();
  else location.replace(u.href);
}
export const TRIAL_SPOT = { x: 196, z: 275, yaw: 0, pitch: 0.06, dist: 4.5 };
export const TRIAL_SEED = 7;
export const REAL_BASE = new URL('../../assets/real/', import.meta.url).href;

// 나무 거리 단계(m): 잎 한 장씩 그리는 판은 무거워 가까이만, 그다음은 잎 덩어리 판
export const REAL_LOD = { full: 17, near: 58, plant: 34, big: 80 }; // plant 작은 식물, big 덤불·통나무

// 게임 모형 이름 → 실사 나무. 캘 수 있는 나무(CommonTree_1·2·4, Pine_1~3)는 단계 나누기가 없어 중간 판을 쓴다
export const REAL_TREES = {
  Pine_4: 'RSapA', Pine_5: 'RSapB', Pine_6: 'RFirA', Pine_7: 'RSapC', CommonTree_3: 'RBroadB', CommonTree_5: 'RBroadA',
  TwistedTree_1: 'RBroadC', TwistedTree_3: 'RBroadC', TwistedTree_5: 'RBroadA',
};
export const REAL_NODES = { Pine_1: 'RSapA', Pine_2: 'RSapB', Pine_3: 'RSapC', CommonTree_1: 'RBroadA', CommonTree_2: 'RBroadC', CommonTree_4: 'RBroadB' };
export const REAL_DEAD = { DeadTree_1: 'RBroadA', DeadTree_2: 'RBroadB', DeadTree_4: 'RBroadC' };

// 땅 사진(2K). 바닥 무늬 한 장이 덮는 넓이(m)를 실제 크기에 맞춰 한 점이 1mm 안팎이 된다
export const REAL_GROUND = {
  grass: { tint: [0.5, 0.64, 0.5], nStr: 1.1, tile: '2.0' },
  litter: { tint: [0.72, 0.76, 0.85], nStr: 1.1, tile: '1.5' },
  dirt: { tint: [1.0, 0.95, 0.9], nStr: 1.1, tile: '3.15' },
  sand: { tint: [1.6, 1.7, 1.85], nStr: 1.0, tile: '1.8' },
};

// 건물·소품 질감(2K). tint는 원본 사진 밝기를 예전 색에 맞춘 값, tile은 무늬 한 장이 덮는 넓이(m, 원본 실제 크기)
export const REAL_OBJECTS = {
  planks: { src: 'planks', tint: [1.45, 1.45, 1.45], nStr: 1.1, tile: 1.8 },
  plaster: { src: 'vk_plaster', tint: [2.75, 2.9, 3.6], nStr: 1.0, tile: 1.6 },
  stone: { src: 'vk_stone', tint: [0.8, 0.82, 0.86], nStr: 1.1, tile: 2.0 },
  shingle: { src: 'vk_roof', tint: [0.95, 0.95, 0.95], nStr: 1.1, tile: 2.6 },
  shingleWood: { src: 'shingle', tint: [0.62, 0.55, 0.48], nStr: 1.1, tile: 3.0 },
  barkDark: { src: 'barkDark', tint: [0.8, 0.74, 0.66], nStr: 1.1 },
  boulder: { src: 'rock', tint: [0.8, 0.82, 0.86], nStr: 1.1 },
  linen: { src: 'linen', tint: [1.35, 1.35, 1.35], nStr: 0.8, tile: 0.55 },
  hessian: { src: 'hessian', tint: [1.0, 0.98, 0.92], nStr: 1.0, tile: 0.4 },
  straw: { src: 'straw', tint: [3.4, 2.75, 1.55], nStr: 1.3, tile: 1.0 },
  leather: { src: 'leather', tint: [1.5, 1.7, 2.6], nStr: 1.0, tile: 0.5 },
};

// 시험판은 내 저장·설정을 건드리지 않는다: 이 탭에서 저장소에 쓰는 일을 통째로 막는다
export function guardTrialStorage() {
  if (!TRIAL) return;
  Storage.prototype.setItem = () => {};
  Storage.prototype.removeItem = () => {};
}

// 시험판 안내판: 초당 장수·그래픽카드와, 같은 자리 전후 바꾸기
export function trialPanel(perf) {
  if (!TRIAL) return;
  perf.toggle(true);
  const el = document.createElement('div');
  el.id = 'trialpanel';
  el.style.cssText = 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:60;background:rgba(16,20,16,.82);color:#eef2e6;padding:8px 14px;border-radius:10px;font:14px/1.5 sans-serif;text-align:center';
  const other = TRIAL === 'real' ? 'now' : 'real';
  el.innerHTML = `<b>숲 시험판 · ${TRIAL === 'real' ? '실사 숲' : '예전 그래픽'}</b> <a style="color:#bfe08a;margin-left:10px" href="?trial=${other}">${other === 'real' ? '실사 숲' : '예전 그래픽'}으로 보기</a><br><small>왼쪽 성능 창의 fps와 그래픽카드 이름을 알려 주세요. 저장은 되지 않습니다.</small>`;
  document.body.appendChild(el);
}
