// 얼굴 변주(v3.31): 시드마다 얼굴 모프 24축의 값(−1~+1)을 정한다. 같은 시드는 늘 같은 얼굴이다.
// 모프 표적은 tools/charforge/facemorph.py가 몸 묶음에 넣고, actor.js의 setFace가 입힌다.
export const FACE_KEYS = ['fFaceLen', 'fJaw', 'fChin', 'fCheekFull', 'fCheekBone', 'fNoseW', 'fNoseL', 'fNoseProj', 'fNoseTip', 'fNoseBridge',
  'fMouthW', 'fLips', 'fMouthY', 'fMouthTilt', 'fBrow', 'fBrowAngle', 'fForehead', 'fEyeSize', 'fEyeSpace', 'fEyeTilt', 'fEyeOpen', 'fEar',
  'fAge', 'fHeadW', 'fHeadShape'];

const hash01 = (seed, k) => {
  const x = Math.sin(seed * 12.9898 + k * 78.233 + 0.5) * 43758.5453;
  return x - Math.floor(x);
};

// 성별마다 조금 다른 쏠림(남: 턱·눈썹 뚜렷, 여: 입술·눈 크게). 값은 한 축의 평균 치우침.
const BIAS = {
  m: { fJaw: 0.4, fBrow: -0.1, fChin: 0.3, fLips: -0.3, fCheekFull: -0.15, fEyeSize: 0.15, fEyeOpen: 0.25, fForehead: -0.3, fMouthW: 0.25, fFaceLen: 0.1, fEar: -0.4 },
  f: { fJaw: -0.05, fLips: -0.35, fEyeSize: 0.25, fEyeOpen: 0.15, fChin: 0.0, fNoseW: -0.1, fBrow: 0.1, fForehead: -0.3, fMouthW: 0.2, fCheekFull: -0.05, fEar: -0.4 },
};

/** seed → { fFaceLen: 0.3, ... }. opt.age(0~1)는 fAge를, opt.set은 축 값을 덮어쓴다 */
export function faceOf(seed, female, opt = {}) {
  const out = {};
  const bias = BIAS[female ? 'f' : 'm'];
  FACE_KEYS.forEach((k, i) => {
    const u = hash01(seed, i + 1) + hash01(seed, i + 101) - 1; // 삼각 분포(−1~1): 가운데가 흔하다
    out[k] = Math.max(-1, Math.min(1, u * 0.8 + (bias[k] || 0)));
  });
  // 나이는 따로: 기본은 젊은 쪽에 몰린다
  out.fAge = opt.age !== undefined ? opt.age * 2 - 1 : Math.max(-0.35, Math.min(0.45, out.fAge * 0.5 + 0.05));
  out.fEyeSize = Math.max(-0.4, Math.min(0.5, out.fEyeSize)); // 눈이 너무 작아 감겨 보이지 않게
  out.fFaceLen = Math.max(-0.7, out.fFaceLen);
  if (opt.set) Object.assign(out, opt.set);
  return out;
}
