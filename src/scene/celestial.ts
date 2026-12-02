/**
 * 해와 달이 하늘 어디에 있는지 계산한다.
 *
 * 방향 약속: 북쪽 = -z, 남쪽 = +z, 동쪽 = +x, 위 = +y.
 * 흥인지문은 서쪽에 있고, 방문자는 동쪽 광장에서 서쪽을 바라보며 들어온다.
 */
import { MathUtils, Vector3 } from 'three'
import { PHASE_START, CYCLE_SECONDS, wrapCycle } from '../world/clock'

const DEG = MathUtils.DEG2RAD

/**
 * 해의 궤도 각도(도) 시간표.
 * 0도 = 뜨는 지평선, 90도 = 가장 높은 곳, 180도 = 지는 지평선, 그 뒤는 땅 아래.
 * 시간대마다 길이가 달라서, 해가 구간별로 다른 속도로 움직인다.
 */
const SUN_ANGLE_KEYS: readonly { t: number; angle: number }[] = [
  { t: PHASE_START.day, angle: 10 }, // 낮 시작: 막 떠오른 해
  { t: PHASE_START.dusk, angle: 160 }, // 초저녁 시작: 기울어진 해
  { t: PHASE_START.night, angle: 192 }, // 밤 시작: 해는 땅 아래
  { t: PHASE_START.dawn, angle: 348 }, // 새벽 시작: 곧 뜰 해
  { t: CYCLE_SECONDS, angle: 370 }, // 한 바퀴 돌아 다시 낮 시작
]

/** 하루 안 시각(초)에 해가 궤도의 몇 도에 있는지 */
export function sunAngleDeg(cycleSeconds: number): number {
  const t = wrapCycle(cycleSeconds)
  for (let i = 0; i < SUN_ANGLE_KEYS.length - 1; i++) {
    const a = SUN_ANGLE_KEYS[i]
    const b = SUN_ANGLE_KEYS[i + 1]
    if (t >= a.t && t <= b.t) {
      return MathUtils.lerp(a.angle, b.angle, (t - a.t) / (b.t - a.t))
    }
  }
  return SUN_ANGLE_KEYS[0].angle
}

/** 달은 해의 정반대편에서 돈다. 해가 지면 달이 뜬다. */
export function moonAngleDeg(cycleSeconds: number): number {
  return sunAngleDeg(cycleSeconds) - 180
}

/**
 * 궤도 각도를 하늘의 방향(길이 1인 화살표)으로 바꾼다.
 * @param angleDeg  궤도 위 각도
 * @param maxElevationDeg  가장 높이 떴을 때의 고도
 * @param peakSide  +1이면 남쪽 하늘, -1이면 북쪽 하늘을 지난다
 * @param yawDeg  궤도 전체를 위에서 봤을 때 돌리는 각도
 */
function orbitDirection(
  angleDeg: number,
  maxElevationDeg: number,
  peakSide: 1 | -1,
  yawDeg: number,
  out: Vector3,
): Vector3 {
  const a = angleDeg * DEG
  const tilt = maxElevationDeg * DEG
  const x = Math.cos(a)
  const y = Math.sin(a) * Math.sin(tilt)
  const z = peakSide * Math.sin(a) * Math.cos(tilt)
  const yaw = yawDeg * DEG
  out.set(x * Math.cos(yaw) + z * Math.sin(yaw), y, -x * Math.sin(yaw) + z * Math.cos(yaw))
  return out.normalize()
}

/**
 * 해의 방향. 겨울 해라서 낮게 뜬다(최고 고도 35도).
 * 동북동쪽에서 떠서 남동쪽 하늘을 지나 서남서쪽으로 진다.
 * 그래서 낮 동안 흥인지문 정면(동쪽 면)에 빛이 비스듬히 닿고, 노을은 문 왼편 하늘에 걸린다.
 */
export function sunDirection(cycleSeconds: number, out: Vector3): Vector3 {
  return orbitDirection(sunAngleDeg(cycleSeconds), 35, 1, 40, out)
}

/**
 * 달의 방향. 실제와 달리 서쪽 하늘을 지나게 했다.
 * 밤에 흥인지문(서쪽)을 바라보면 달이 지붕 위를 오른쪽(북)에서 왼쪽(남)으로 건너간다.
 */
export function moonDirection(cycleSeconds: number, out: Vector3): Vector3 {
  return orbitDirection(moonAngleDeg(cycleSeconds), 30, -1, 90, out)
}
