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

/**
 * 가상의 시계.
 * 하루 30분을 실제 겨울 하루의 시각에 대응시켜 "밤 10시"처럼 말할 수 있게 한다.
 * 각 시간대가 시작하는 시계 시각(시): 낮 7:30, 초저녁 17:00, 밤 19:00, 새벽 5:00
 * (밤이 19시부터 5시까지라서, 밤의 한가운데인 하루의 20분째가 꼭 0시가 된다: 불꽃놀이가 시작하는 때다)
 */
const PHASE_CLOCK_START: Record<PhaseId, number> = { day: 7.5, dusk: 17, night: 19, dawn: 5 }

function nextPhase(index: number): PhaseDef {
  return PHASES[(index + 1) % PHASES.length]
}

/** 시간대 하나가 시계로 몇 시간에 해당하는지 */
function phaseClockHours(index: number): number {
  const from = PHASE_CLOCK_START[PHASES[index].id]
  const to = PHASE_CLOCK_START[nextPhase(index).id]
  return (to - from + 24) % 24
}

/** 하루 안 시각(초)을 시계 시각(0~24시, 소수)으로 바꾼다. */
export function cycleToClockHours(cycleSeconds: number): number {
  let t = wrapCycle(cycleSeconds)
  for (let i = 0; i < PHASES.length; i++) {
    const p = PHASES[i]
    if (t < p.seconds) {
      return (PHASE_CLOCK_START[p.id] + (t / p.seconds) * phaseClockHours(i)) % 24
    }
    t -= p.seconds
  }
  return PHASE_CLOCK_START.day
}

/** 시계 시각(0~24시)을 하루 안 시각(초)으로 바꾼다. */
export function clockHoursToCycle(hours: number): number {
  const h = ((hours % 24) + 24) % 24
  let start = 0
  for (let i = 0; i < PHASES.length; i++) {
    const p = PHASES[i]
    const offset = (h - PHASE_CLOCK_START[p.id] + 24) % 24
    const span = phaseClockHours(i)
    if (offset < span) return start + (offset / span) * p.seconds
    start += p.seconds
  }
  return 0
}

/** 시계 시각을 "오후 10:00" 같은 글자로 만든다. */
export function formatClock(hours: number): string {
  const totalMinutes = Math.round(hours * 60) % (24 * 60)
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h < 12 ? '오전' : '오후'} ${h12}:${String(m).padStart(2, '0')}`
}
