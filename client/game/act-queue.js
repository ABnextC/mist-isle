// 동작 예약(v3.97): 휘두르거나 구르는 중에 누른 공격·스킬을 버리지 않고 하나만 기억했다가, 끝나는 즉시 이어서 낸다.
// 그 전에는 코어가 'busy'로 돌려보내 연타가 헛눌림이 됐다. 코어 규칙은 그대로고 화면만 기다렸다가 명령한다.
const KEEP = 1.5; // 초. 이보다 오래 묵은 예약은 버린다(뒤늦은 헛손질 막기)

export const swinging = (a, t) => !!(a?.cb && (a.cb.dodge || (a.cb.act && t < a.cb.act.endAt)));

export function createActQueue() {
  let held = null; // { act, at }
  return {
    // 지금 못 내면 예약하고 true. 마지막에 누른 것이 이긴다
    hold(act, a, t, now) {
      if (!swinging(a, t)) return false;
      held = { act, at: now };
      return true;
    },
    // 낼 때가 됐으면 돌려주고 비운다
    take(a, t, now) {
      if (!held) return null;
      if (!a?.cb || a.cb.downUntil > 0 || now - held.at > KEEP) {
        held = null;
        return null;
      }
      if (swinging(a, t)) return null;
      const { act } = held;
      held = null;
      return act;
    },
    clear() { held = null; },
  };
}
