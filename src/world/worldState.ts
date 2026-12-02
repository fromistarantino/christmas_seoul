/**
 * 월드 상태: 모든 접속자가 똑같이 보는 '세계의 상태'를 한곳에 모은 모듈.
 *
 * 화면 코드는 이 모듈만 바라본다. 지금은 브라우저 안에서 혼자 계산하지만,
 * 나중에 이 파일 내부를 서버 연결로 바꾸면 화면 코드를 고치지 않고 동시 접속이 된다.
 *
 * 지금 들어 있는 것: 시간, 날씨(눈).
 * 앞으로 추가될 것: 눈사람 목록, 다른 캐릭터의 위치와 몸짓.
 */
import { CYCLE_SECONDS, phaseAt, wrapCycle, type PhaseInfo } from './clock'

interface TimeControl {
  /** 기준이 되는 실제 시각(밀리초) */
  anchorRealMs: number
  /** 기준 시각에 하루 안 시각이 몇 초였는지 */
  anchorCycleSec: number
  /** 시간이 흐르는 배속 (1 = 30분에 하루) */
  speed: number
  /** true면 시간이 멈춰 있다 */
  frozen: boolean
}

// 처음 값: 실제 시계에 맞춰 흐른다.
// 서버가 없어도 모든 접속자의 시계가 같으므로 같은 하늘을 보게 된다.
let time: TimeControl = { anchorRealMs: 0, anchorCycleSec: 0, speed: 1, frozen: false }

/** 눈의 3단계: 그침 / 조금 / 펑펑 */
export type SnowLevel = 'none' | 'light' | 'heavy'

/** 각 단계에서 눈이 내리는 양 (0 = 안 옴, 1 = 펑펑) */
const SNOW_AMOUNT: Record<SnowLevel, number> = { none: 0, light: 0.35, heavy: 1 }

/** 눈의 단계가 바뀔 때 서서히 넘어가는 시간(초) */
export const SNOW_TRANSITION_SECONDS = 10

interface Weather {
  /** 지금 목표로 하는 단계 */
  level: SnowLevel
  /** 단계를 바꾼 순간의 눈의 양 */
  fromAmount: number
  /** 단계를 바꾼 실제 시각(밀리초) */
  changedAtMs: number
}

let weather: Weather = { level: 'light', fromAmount: SNOW_AMOUNT.light, changedAtMs: 0 }

function snowAmountAt(nowMs: number): number {
  const f = Math.min(Math.max((nowMs - weather.changedAtMs) / (SNOW_TRANSITION_SECONDS * 1000), 0), 1)
  // 처음과 끝이 부드럽게 이어지도록 S자 곡선으로 섞는다.
  const eased = f * f * (3 - 2 * f)
  return weather.fromAmount + (SNOW_AMOUNT[weather.level] - weather.fromAmount) * eased
}

const listeners = new Set<() => void>()

function notify() {
  for (const fn of listeners) fn()
}

function cycleSecondsAt(nowMs: number): number {
  if (time.frozen) return time.anchorCycleSec
  const elapsedSec = ((nowMs - time.anchorRealMs) / 1000) * time.speed
  return wrapCycle(time.anchorCycleSec + elapsedSec)
}

export const world = {
  /** 하루 전체 길이(초) */
  cycleSeconds: CYCLE_SECONDS,

  /** 지금이 하루 중 몇 초인지 (0 이상 1800 미만). 매 프레임 읽어도 된다. */
  getCycleSeconds(nowMs: number = Date.now()): number {
    return cycleSecondsAt(nowMs)
  },

  /** 지금이 어느 시간대(낮/초저녁/밤/새벽)인지 */
  getPhase(nowMs: number = Date.now()): PhaseInfo {
    return phaseAt(cycleSecondsAt(nowMs))
  },

  /** 시간이 멈춰 있는지 */
  isTimeFrozen(): boolean {
    return time.frozen
  },

  /** 시간을 특정 시각에 고정한다. (관리자 기능) */
  freezeTimeAt(cycleSeconds: number) {
    time = { ...time, anchorCycleSec: wrapCycle(cycleSeconds), frozen: true }
    notify()
  },

  /** 멈춘 시각에서부터 시간을 다시 흐르게 한다. (관리자 기능) */
  resumeTime() {
    if (!time.frozen) return
    time = { ...time, anchorRealMs: Date.now(), frozen: false }
    notify()
  },

  /** 시간이 흐르는 배속을 바꾼다. 지금 시각은 그대로 두고 속도만 바뀐다. (테스트용) */
  setTimeSpeed(speed: number) {
    const now = Date.now()
    time = { ...time, anchorCycleSec: cycleSecondsAt(now), anchorRealMs: now, speed }
    notify()
  },

  /** 지금 목표로 하는 눈의 단계 */
  getSnowLevel(): SnowLevel {
    return weather.level
  },

  /** 지금 눈이 내리는 양 (0~1). 단계가 바뀌면 10초에 걸쳐 서서히 변한다. */
  getSnowAmount(nowMs: number = Date.now()): number {
    return snowAmountAt(nowMs)
  },

  /**
   * 눈의 단계를 바꾼다. (관리자 기능)
   * instant가 true면 서서히 넘어가지 않고 바로 바뀐다.
   */
  setSnowLevel(level: SnowLevel, instant = false) {
    if (level === weather.level) return
    const now = Date.now()
    weather = {
      level,
      fromAmount: instant ? SNOW_AMOUNT[level] : snowAmountAt(now),
      changedAtMs: now,
    }
    notify()
  },

  /** 상태가 바뀔 때 알림을 받는다. 돌려받은 함수를 부르면 알림이 해제된다. */
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}
