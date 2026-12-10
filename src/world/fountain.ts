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

/** 분수의 지금 모습: 켜진 정도(0 = 꺼짐, 1 = 다 켜짐)와, 이번 회차가 시작한 뒤 지난 시간(초) */
export interface FountainNow {
  level: number
  elapsed: number
}

const now: FountainNow = { level: 0, elapsed: 0 }

/**
 * 분수의 지금 모습을 구한다. 돌려주는 것은 늘 같은 객체다(프레임마다 부르므로 새로 만들지 않는다).
 * 지난 시간은 세계의 시계에서 나오므로, 물줄기의 춤과 색이 모든 접속자에게 같은 순간에 같은 모습이다.
 * @param cycleSeconds 하루 안 시각(초)
 * @param fireworks 지금 불꽃놀이 중인지
 */
export function fountainNow(nowMs: number, cycleSeconds: number, fireworks: boolean): FountainNow {
  now.level = 0
  now.elapsed = 0
  if (fireworks) return now
  const consider = (elapsed: number) => {
    const level = envelope(elapsed)
    if (level > now.level) {
      now.level = level
      now.elapsed = elapsed
    }
  }
  for (const minute of SCHEDULE.fountain.startMinutes) consider(wrapCycle(cycleSeconds - minute * 60))
  if (startedAtMs !== null) consider((nowMs - startedAtMs) / 1000)
  return now
}

/** 분수가 켜진 정도 (0 = 꺼짐, 1 = 다 켜짐) */
export function fountainLevel(nowMs: number, cycleSeconds: number, fireworks: boolean): number {
  return fountainNow(nowMs, cycleSeconds, fireworks).level
}

/** 다음 분수가 시작할 때까지 남은 시간(하루 안 시각, 초) */
export function secondsUntilFountain(cycleSeconds: number): number {
  let best = Infinity
  for (const minute of SCHEDULE.fountain.startMinutes) best = Math.min(best, wrapCycle(minute * 60 - cycleSeconds))
  return best
}

/**
 * 분수가 놓인 자리: 다리의 가운데 선과 노즐이 늘어선 구간.
 * 노즐은 다리의 양쪽 가장자리에 줄지어 있고, 물줄기는 바깥쪽 강으로 쏟아진다.
 */
export interface FountainShape {
  /** 가운데 선 위의 기준점 [x, z]과, 다리가 뻗은 방향 [x, z](길이 1) */
  origin: [number, number]
  dir: [number, number]
  /** 기준점에서 첫 노즐까지의 거리와, 노즐이 늘어선 길이(m) */
  start: number
  length: number
  /** 가운데 선에서 노즐까지의 거리(m)와 노즐의 높이(m) */
  halfWidth: number
  nozzleY: number
  /** 물의 높이(m) */
  waterY: number
  /**
   * (버스 장면에서만 쓴다) 색과 춤의 무늬를 다리를 따라 이만큼(m) 밀어서 그린다.
   * 버스 장면에서는 버스 둘레의 노즐만 그리며 따라가므로, 무늬가 버스가 아니라 다리에 붙어 있게 하는 값이다
   */
  shift?: number
  /** (버스 장면에서만 쓴다) 기준점에서 잰 거리가 이 사이인 노즐만 그린다(다리가 끝나는 곳에서 자른다) */
  clip?: [number, number]
}

/**
 * 반포대교의 달빛무지개분수(세빛섬 맵).
 * 다리 윗길의 가장자리를 모델에서 재서 적었다: 남쪽 강가에서 북쪽으로 약 560m(실제 분수는 570m다).
 * 강가의 둑에 물이 떨어지지 않게, 둑에서 조금 떨어진 곳에서 시작한다.
 */
export const BANPO_FOUNTAIN: FountainShape = {
  origin: [85.62, -140.96],
  dir: [-0.3559, -0.9345],
  start: 16,
  length: 562,
  halfWidth: 12.75,
  nozzleY: 12.5,
  waterY: -3.05,
}

/** 분수가 있는 맵의 이름표 */
export const FOUNTAIN_MAP = 'banpo'

/**
 * 물줄기가 강물에 닿는 두 줄 가운데, (x, z)에서 가장 가까운 점까지의 거리와 그 점을 구한다(물소리의 자리).
 * 물줄기는 가장자리에서 16m쯤 바깥에 떨어진다.
 */
export function nearestFountainPoint(shape: FountainShape, x: number, z: number, out: { x: number; z: number }): number {
  const rx = x - shape.origin[0]
  const rz = z - shape.origin[1]
  const along = Math.min(Math.max(rx * shape.dir[0] + rz * shape.dir[1], shape.start), shape.start + shape.length)
  // 다리의 동쪽(오른쪽)을 향하는 방향
  const nx = -shape.dir[1]
  const nz = shape.dir[0]
  const side = rx * nx + rz * nz >= 0 ? 1 : -1
  const off = side * (shape.halfWidth + 16)
  out.x = shape.origin[0] + shape.dir[0] * along + nx * off
  out.z = shape.origin[1] + shape.dir[1] * along + nz * off
  return Math.hypot(out.x - x, out.z - z)
}
