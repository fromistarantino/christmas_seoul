/**
 * 월드 상태의 일부: 자정 이벤트.
 *
 * 하루(30분)에 한 번, 시계가 자정(0:00)을 넘어가는 순간 시작한다.
 *   0초   낮고 긴 종소리. 큰 트리가 꺼진다
 *   5초   트리가 평소보다 밝게 다시 켜진다
 *   6초~  1분 동안 불꽃놀이
 *   75초  끝. 트리가 평소 밝기로 돌아온다
 * 진행은 실제 시간(초)을 따른다. 그래서 관리자가 시간을 멈춰 두어도 되풀이되지 않고,
 * 시계가 '흐르다가' 자정을 넘을 때만 시작한다. 모두가 같은 시계를 쓰므로 모두에게 같은 순간에 시작된다.
 */
import { clockHoursToCycle, CYCLE_SECONDS, wrapCycle } from './clock'

/** 자정의 하루 안 시각(초) */
export const MIDNIGHT_CYCLE = clockHoursToCycle(0)
/** 이벤트 전체 길이(초)와, 그 안에서 트리가 다시 켜지는 때, 불꽃놀이가 시작하고 끝나는 때 */
export const EVENT_SECONDS = 75
export const TREE_RELIGHT_AT = 5
export const FIREWORKS_FROM = 6
export const FIREWORKS_TO = 66
/** 자정 몇 초(하루 안 시각) 전부터 예고를 띄우는지: 2분 */
export const NOTICE_SECONDS = 120

let startedAtMs: number | null = null
let lastCycle: number | null = null

/** 불꽃 한 발: 터지는 때(이벤트 시작 뒤 몇 초)와 자리, 색 */
export interface Shell {
  at: number
  x: number
  y: number
  z: number
  color: [number, number, number]
  /** 퍼지는 크기 (1이 기준) */
  size: number
}

const SHELL_COLORS: [number, number, number][] = [
  [1.0, 0.72, 0.3], // 금색
  [1.0, 0.35, 0.3], // 빨강
  [0.45, 1.0, 0.55], // 초록
  [0.55, 0.75, 1.0], // 하늘색
  [1.0, 0.55, 0.85], // 분홍
  [1.0, 0.9, 0.7], // 흰 금색
]

/** 0~1 사이의 정해진 값: 번호가 같으면 누구에게나 같은 값이 나온다 */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/**
 * 불꽃 일정. 미리 정해 둔 것이라 모든 접속자가 같은 불꽃을 본다.
 * 흥인지문과 큰 트리 뒤쪽(북서쪽) 하늘에서 터지고, 끝으로 갈수록 잦아진다.
 */
export const SHELLS: Shell[] = (() => {
  const list: Shell[] = []
  const count = 46
  for (let k = 0; k < count; k++) {
    // 끝으로 갈수록 간격이 좁아진다(마지막 10초는 연달아 터진다).
    const progress = Math.pow(k / (count - 1), 0.82)
    list.push({
      at: FIREWORKS_FROM + progress * (FIREWORKS_TO - FIREWORKS_FROM - 3) + hash(k) * 0.5,
      // 걷는 구역에서 100m 남짓 떨어진 높이 40~65m: 고개를 조금만 들면 화면에 들어온다.
      x: -150 + hash(k + 50) * 115,
      y: 40 + hash(k + 100) * 25,
      z: -135 + hash(k + 150) * 75,
      color: SHELL_COLORS[Math.floor(hash(k + 200) * SHELL_COLORS.length)],
      size: 0.8 + hash(k + 250) * 0.6,
    })
  }
  return list
})()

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
export function setMidnightStart(atMs: number | null) {
  startedAtMs = atMs
}

/** 테스트용: 지금 바로 이벤트를 시작한다(관리자 패널의 버튼). */
export function startMidnightNow(nowMs: number) {
  startedAtMs = nowMs
}
