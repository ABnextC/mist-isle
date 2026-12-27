// 얼굴 변주(v3.31): 시드마다 얼굴 모프 24축의 값(−1~+1)을 정한다. 같은 시드는 늘 같은 얼굴이다.
// 모프 표적은 tools/charforge/facemorph.py가 몸 묶음에 넣고, actor.js의 setFace가 입힌다.
import { REAL } from '../gfx/real.js';

export const FACE_KEYS = ['fFaceLen', 'fJaw', 'fChin', 'fCheekFull', 'fCheekBone', 'fNoseW', 'fNoseL', 'fNoseProj', 'fNoseTip', 'fNoseBridge',
  'fMouthW', 'fLips', 'fMouthY', 'fMouthTilt', 'fBrow', 'fBrowAngle', 'fForehead', 'fEyeSize', 'fEyeSpace', 'fEyeTilt', 'fEyeOpen', 'fEar',
  'fAge', 'fHeadW', 'fHeadShape'];

const hash01 = (seed, k) => {
  const x = Math.sin(seed * 12.9898 + k * 78.233 + 0.5) * 43758.5453;
  return x - Math.floor(x);
};

// 성별마다 조금 다른 쏠림(남: 턱·눈썹 뚜렷, 여: 입술·눈 크게). 값은 한 축의 평균 치우침.
const BIAS = {
  // 미형(v3.36): 코는 작고 오뚝, 광대는 살짝 높게, 턱선은 갸름(V라인), 눈은 크고 끝이 살짝 올라감, 이마·귀는 작게
  m: { fJaw: 0.1, fBrow: -0.1, fChin: 0.2, fLips: -0.05, fCheekFull: -0.3, fCheekBone: 0.05, fEyeSize: 0.0, fEyeOpen: -0.05, fEyeTilt: 0.3, fEyeSpace: -0.1,
    fForehead: -0.4, fMouthW: 0.0, fFaceLen: -0.1, fEar: -0.5, fNoseW: -0.4, fNoseL: -0.15, fNoseProj: 0.1, fNoseTip: 0.25, fNoseBridge: -0.3, fMouthTilt: 0.2, fHeadShape: 0.2 },
  f: { fJaw: -0.5, fLips: 0.2, fCheekFull: -0.1, fCheekBone: 0.05, fEyeSize: 0.25, fEyeOpen: 0.15, fEyeTilt: 0.35, fEyeSpace: -0.1, fChin: -0.25,
    fNoseW: -0.5, fNoseL: -0.2, fNoseProj: 0.05, fNoseTip: 0.35, fNoseBridge: -0.35, fBrow: 0.15, fForehead: -0.4, fMouthW: -0.05, fFaceLen: -0.15, fEar: -0.5, fMouthTilt: 0.25, fHeadShape: 0.3 },
};

// 실사(2026-12-27): 예쁘게 다듬은 쏠림을 걷고 실제 사람 비율로. 눈은 반쯤 뜨고, 코·턱·귀는 사람마다 제 크기
const BIAS_REAL = {
  m: { fJaw: 0.2, fBrow: 0.1, fChin: 0.1, fLips: -0.1, fCheekFull: -0.35, fCheekBone: 0.15, fEyeSize: -0.3, fEyeOpen: -0.45, fForehead: -0.1, fEar: -0.2, fNoseProj: 0.15, fNoseBridge: 0.1 },
  f: { fJaw: -0.25, fLips: 0.05, fCheekFull: -0.2, fCheekBone: 0.1, fEyeSize: 0.05, fEyeOpen: 0.05, fEyeTilt: 0.1, fChin: -0.15, fNoseW: -0.15, fForehead: -0.15, fEar: -0.3 },
};

/** seed → { fFaceLen: 0.3, ... }. opt.age(0~1)는 fAge를, opt.set은 축 값을 덮어쓴다 */
export function faceOf(seed, female, opt = {}) {
  const out = {};
  const bias = (REAL ? BIAS_REAL : BIAS)[female ? 'f' : 'm'];
  FACE_KEYS.forEach((k, i) => {
    const u = hash01(seed, i + 1) + hash01(seed, i + 101) - 1; // 삼각 분포(−1~1): 가운데가 흔하다
    out[k] = Math.max(-1, Math.min(1, u * (REAL ? 0.75 : 0.5) + (bias[k] || 0)));
  });
  // 나이는 따로: 기본은 젊은 쪽에 몰린다
  out.fAge = opt.age !== undefined ? opt.age * 2 - 1 : Math.max(-0.35, Math.min(0.45, out.fAge * 0.5 + 0.05));
  out.fEyeSize = Math.max(-0.4, Math.min(0.5, out.fEyeSize)); // 눈이 너무 작아 감겨 보이지 않게
  out.fFaceLen = Math.max(-0.7, out.fFaceLen);
  if (!REAL) out.fNoseW = Math.min(0.1, out.fNoseW); out.fNoseL = Math.min(0.15, out.fNoseL); out.fJaw = Math.min(0.45, out.fJaw); // 미형: 큰 코·각진 턱 제외
  if (REAL) {
    out.fEyeOpen = female ? Math.max(-0.1, Math.min(0.25, out.fEyeOpen)) : Math.max(-0.5, Math.min(-0.1, out.fEyeOpen));
    out.fEyeSize = Math.max(-0.35, Math.min(0.2, out.fEyeSize));
  }
  if (opt.set) Object.assign(out, opt.set);
  return out;
}

// 화장(v3.41): 캐릭터마다 시드·나이·피부 밝기에 따라 입술·볼·눈 색과 진하기를 고른다. 남자는 거의 맨얼굴에 가깝게 옅다.
const LIP_F = [0xc65a5f, 0xd0707a, 0xb3424f, 0xc9806f, 0x9c3c4c, 0xd88a84];     // 장미·핑크·베리·코랄 누드·와인·살구
const LIP_M = [0xb0766c, 0xa96a64];
const BLUSH = [0xe58a80, 0xe9958f, 0xd9787a, 0xefa08a];
const SHADOW = [0x8b6a64, 0x80626f, 0x9a7658, 0x6f5a62, 0x8e6f6a]; // 토프·모브·브론즈·스모키·로즈브라운
export function makeupOf(seed, female, age = 0.4, tone = null) {
  const r = (k) => hash01(seed, 300 + k);
  const pick = (arr, k) => arr[Math.floor(r(k) * arr.length) % arr.length];
  const young = 1 - Math.max(0, Math.min(1, (age - 0.35) / 0.5)); // 나이 들수록 진한 색은 줄인다
  const bold = 0.55 + 0.45 * r(9);
  if (REAL) { // 맨얼굴에 가깝게: 입술 혈색과 볼의 붉은 기만
    return { lip: pick(LIP_M, 1), blush: pick(BLUSH, 2), shadow: pick(SHADOW, 3), amt: [(female ? 0.32 : 0.12) + 0.12 * r(4), 0.16 + 0.12 * r(5), female ? 0.1 * r(5) : 0, 0] };
  }
  if (female) {
    return { lip: pick(LIP_F, 1), blush: pick(BLUSH, 2), shadow: pick(SHADOW, 3),
      amt: [0.5 + 0.35 * bold * (0.6 + 0.4 * young), 0.28 + 0.22 * r(4), 0.2 + 0.32 * r(5) * bold, 0.3 + 0.28 * r(6)] };
  }
  return { lip: pick(LIP_M, 1), blush: pick(BLUSH, 2), shadow: pick(SHADOW, 3), amt: [0.25 + 0.15 * r(4), 0.12 + 0.1 * r(5), 0.0, 0.06 * r(6)] };
}
