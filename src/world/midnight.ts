/**
 * 월드 상태의 일부: 자정 이벤트(종소리, 큰 트리, 불꽃놀이).
 *
 * 하루(30분)에 한 번, 밤 한가운데(시계로 0:00, 하루의 20분째)에 시작한다. 때와 길이는 world/schedule.ts에서 정한다.
 *   0초    낮고 긴 종소리. 큰 트리가 꺼진다
 *   5초    트리가 평소보다 밝게 다시 켜진다
 *   6초~   불꽃놀이 90초 (world/fireworksShow.ts의 시간표대로)
 *   100초  끝. 트리가 평소 밝기로 돌아온다
 * 진행은 실제 시간(초)을 따른다. 그래서 관리자가 시간을 멈춰 두어도 되풀이되지 않고,
 * 시계가 '흐르다가' 자정을 넘을 때만 시작한다. 모두가 같은 시계를 쓰므로 모두에게 같은 순간에 시작된다.
 */
import { CYCLE_SECONDS, wrapCycle } from './clock'
import { FIREWORKS_EVENT_SECONDS, SCHEDULE } from './schedule'

/** 자정의 하루 안 시각(초) */
export const MIDNIGHT_CYCLE = SCHEDULE.fireworks.startMinute * 60
/** 이벤트 전체 길이(초)와, 그 안에서 불꽃놀이가 시작하고 끝나는 때 */
export const EVENT_SECONDS = FIREWORKS_EVENT_SECONDS
export const FIREWORKS_FROM = SCHEDULE.fireworks.introSeconds
export const FIREWORKS_TO = SCHEDULE.fireworks.introSeconds + SCHEDULE.fireworks.seconds - 8
/** 자정 몇 초(하루 안 시각) 전부터 화면 구석에 예고를 띄우는지: 2분 */
export const NOTICE_SECONDS = 120

let startedAtMs: number | null = null
let lastCycle: number | null = null

/**
 * 매 프레임 부른다. 시계가 흐르다가 자정을 넘으면 이벤트를 시작한다.
 * @param frozen 관리자가 시간을 멈춰 두었는지 (멈춘 동안에는 시작하지 않는다)
 */
export function tickMidnight(nowMs: number, cycleSeconds: number, frozen: boolean) {
  if (startedAtMs !== null && nowMs - startedAtMs > EVENT_SECONDS * 1000) startedAtMs = null
  const before = lastCycle
  lastCycle = cycleSeconds
  if (frozen || before === null || startedAtMs !== null) return
  // 지난 프레임부터 지금까지 흐른 시간(하루 안 시각). 뒤로 가거나 크게 건너뛴 것은 '넘어간 것'으로 치지 않는다.
  const advanced = wrapCycle(cycleSeconds - before)
  if (advanced <= 0 || advanced > CYCLE_SECONDS / 4) return
  if (wrapCycle(MIDNIGHT_CYCLE - before) <= advanced) startedAtMs = nowMs
}

/** 이벤트가 진행 중이면 시작한 뒤 지난 시간(초), 아니면 null */
export function midnightElapsed(nowMs: number): number | null {
  if (startedAtMs === null) return null
  const elapsed = (nowMs - startedAtMs) / 1000
  return elapsed >= 0 && elapsed < EVENT_SECONDS ? elapsed : null
}

/** 지금 불꽃놀이 중인지 (사람들이 하늘을 올려다보는 동안) */
export function fireworksOn(nowMs: number): boolean {
  const elapsed = midnightElapsed(nowMs)
  return elapsed !== null && elapsed > FIREWORKS_FROM - 1 && elapsed < FIREWORKS_TO + 3
}

/** 자정까지 남은 시간(하루 안 시각, 초). 예고를 띄우는 데 쓴다 */
export function secondsUntilMidnight(cycleSeconds: number): number {
  return wrapCycle(MIDNIGHT_CYCLE - cycleSeconds)
}

/** 동시 접속: 서버가 알려 준 시작 시각을 그대로 쓴다(진행 중이 아니면 null). */
export function setMidnightStart(atMs: number | null, nowMs: number = Date.now()) {
  // 예전 서버는 이벤트를 75초로 알고 있어서 불꽃이 끝나기 전에 '끝났다'고 알려 올 수 있다. 진행 중이면 끝까지 둔다.
  if (atMs === null && startedAtMs !== null && nowMs - startedAtMs < EVENT_SECONDS * 1000) return
  startedAtMs = atMs
}

/** 테스트용: 지금 바로 이벤트를 시작한다(관리자 패널의 버튼). */
export function startMidnightNow(nowMs: number) {
  startedAtMs = nowMs
}
