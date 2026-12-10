/**
 * 월드 상태의 일부: 달빛무지개분수가 켜져 있는 정도.
 *
 * 정해진 시각(world/schedule.ts)에 2분씩 켜진다. 세계의 시계만 보고 정하므로 모든 접속자에게 같은 때에 켜지고 꺼진다.
 * 시작과 끝은 서서히 오르내린다. 관리자가 바로 시작할 수도 있다(그때는 시작한 실제 시각을 서버가 알려 준다).
 * 불꽃놀이 중에는 켜지지 않는다(두 행사가 겹치지 않게).
 */
import { wrapCycle } from './clock'
import { SCHEDULE } from './schedule'

/** 관리자가 바로 시작한 시각(ms). 없으면 null */
let startedAtMs: number | null = null

export function setFountainStart(atMs: number | null) {
  startedAtMs = atMs
}

export function startFountainNow(nowMs: number) {
  startedAtMs = nowMs
}

/** 시작한 뒤 지난 시간(초)으로 켜진 정도(0~1)를 구한다: 서서히 오르고, 끝에서 서서히 내린다 */
function envelope(elapsed: number): number {
  const { seconds, fadeSeconds } = SCHEDULE.fountain
  if (elapsed < 0 || elapsed > seconds) return 0
  return Math.min(1, elapsed / fadeSeconds, (seconds - elapsed) / fadeSeconds)
}

/**
 * 분수가 켜진 정도 (0 = 꺼짐, 1 = 다 켜짐).
 * @param cycleSeconds 하루 안 시각(초)
 * @param fireworks 지금 불꽃놀이 중인지
 */
export function fountainLevel(nowMs: number, cycleSeconds: number, fireworks: boolean): number {
  if (fireworks) return 0
  let level = 0
  for (const minute of SCHEDULE.fountain.startMinutes) level = Math.max(level, envelope(wrapCycle(cycleSeconds - minute * 60)))
  if (startedAtMs !== null) level = Math.max(level, envelope((nowMs - startedAtMs) / 1000))
  return level
}

/** 다음 분수가 시작할 때까지 남은 시간(하루 안 시각, 초) */
export function secondsUntilFountain(cycleSeconds: number): number {
  let best = Infinity
  for (const minute of SCHEDULE.fountain.startMinutes) best = Math.min(best, wrapCycle(minute * 60 - cycleSeconds))
  return best
}
