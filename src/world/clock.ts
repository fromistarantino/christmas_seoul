/**
 * 하루(30분)의 구성.
 * 하루는 '낮'의 시작을 0초로 해서 1800초 동안 한 바퀴 돈다.
 */

export type PhaseId = 'day' | 'dusk' | 'night' | 'dawn'

export interface PhaseDef {
  id: PhaseId
  label: string
  /** 이 시간대의 길이(초) */
  seconds: number
}

/** 시간대 순서와 길이: 낮 8분 → 초저녁 5분 → 밤 14분 → 새벽 3분 */
export const PHASES: readonly PhaseDef[] = [
  { id: 'day', label: '낮', seconds: 8 * 60 },
  { id: 'dusk', label: '초저녁', seconds: 5 * 60 },
  { id: 'night', label: '밤', seconds: 14 * 60 },
  { id: 'dawn', label: '새벽', seconds: 3 * 60 },
]

/** 하루 전체 길이(초) = 1800 */
export const CYCLE_SECONDS = PHASES.reduce((sum, p) => sum + p.seconds, 0)

/** 각 시간대가 시작하는 시각(초) */
export const PHASE_START: Record<PhaseId, number> = (() => {
  const starts = {} as Record<PhaseId, number>
  let t = 0
  for (const p of PHASES) {
    starts[p.id] = t
    t += p.seconds
  }
  return starts
})()

/** 어떤 숫자든 0 이상 1800 미만의 하루 안 시각으로 바꾼다. */
export function wrapCycle(seconds: number): number {
  return ((seconds % CYCLE_SECONDS) + CYCLE_SECONDS) % CYCLE_SECONDS
}

export interface PhaseInfo {
  id: PhaseId
  label: string
  /** 이 시간대 안에서 얼마나 지났는지 (0~1) */
  progress: number
}

/** 하루 안 시각(초)이 어느 시간대에 속하는지 알려 준다. */
export function phaseAt(cycleSeconds: number): PhaseInfo {
  let t = wrapCycle(cycleSeconds)
  for (const p of PHASES) {
    if (t < p.seconds) return { id: p.id, label: p.label, progress: t / p.seconds }
    t -= p.seconds
  }
  const first = PHASES[0]
  return { id: first.id, label: first.label, progress: 0 }
}
