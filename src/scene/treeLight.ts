/**
 * 큰 트리의 불빛을 한곳에서 다룬다.
 *
 * 평소: 초저녁에 가로등과 창문이 다 켜진 뒤, 마지막으로 트리가 아래에서 위로 한꺼번에 켜진다.
 *       새벽에 가로등이 꺼질 무렵 함께 꺼진다.
 * 행사: 자정 이벤트처럼 특별한 순간에는 setTreeShow()로 잠깐 끄거나 더 밝게 할 수 있다.
 */
import { MathUtils } from 'three'
import { phaseAt } from '../world/clock'

export const treeLight = {
  /** 켜진 정도 (0~1). 전구가 아래에서 위로 차례로 켜지는 진행도이기도 하다 */
  level: 0,
  /** 밝기에 곱하는 값 (평소 1) */
  boost: 1,
  /** 이번 프레임에 '막 켜지기 시작했는지'. 종소리를 내는 데 쓴다 */
  justLit: false,
}

/** 행사 때의 강제 값. null이면 평소대로 시간에 따라 켜지고 꺼진다 */
let show: { on: boolean; boost: number } | null = null
let initialized = false
let wasOn = false
let shownBoost = 1

/** 트리가 켜져 있어야 하는 시각인지 */
export function treeOnAt(cycleSeconds: number): boolean {
  const phase = phaseAt(cycleSeconds)
  if (phase.id === 'night') return true
  // 초저녁: 가로등이 거의 다 켜진 뒤(18:43쯤)에 켜진다.
  if (phase.id === 'dusk') return phase.progress >= 0.86
  // 새벽: 가로등이 꺼지기 시작할 때 함께 꺼진다.
  if (phase.id === 'dawn') return phase.progress < 0.62
  return false
}

/**
 * 행사용: 트리를 강제로 끄거나 켜고, 밝기를 정한다. null을 주면 평소로 돌아간다.
 */
export function setTreeShow(next: { on: boolean; boost: number } | null) {
  show = next
}

/**
 * 프레임마다 한 번 부른다.
 * @param lampGate 가로등이 켜진 정도 (0~1). 가로등이 아직 다 켜지지 않았으면 트리도 기다린다(첫 접속 연출)
 */
export function updateTreeLight(cycleSeconds: number, dt: number, lampGate: number) {
  const on = show ? show.on : treeOnAt(cycleSeconds) && lampGate > 0.9
  const boost = show ? show.boost : 1
  if (!initialized) {
    // 처음 들어왔을 때는 연출 없이 지금 상태로 시작한다.
    initialized = true
    treeLight.level = on ? 1 : 0
    wasOn = on
  }
  treeLight.justLit = on && !wasOn
  wasOn = on
  // 켜질 때는 2초 남짓에 걸쳐 아래에서 위로, 꺼질 때는 조금 더 천천히.
  const speed = on ? 1 / 2.2 : -1 / 3
  treeLight.level = MathUtils.clamp(treeLight.level + speed * dt, 0, 1)
  shownBoost = MathUtils.damp(shownBoost, boost, 3, dt)
  treeLight.boost = shownBoost
}
