/**
 * 월드 상태의 일부: 그네 벤치의 흔들림.
 *
 * 그네는 누가 앉아 있을 때만 천천히 앞뒤로 흔들린다. 박자는 모두가 같이 쓰는 시계에서 나오므로,
 * 두 사람이 같이 앉으면 흔들림이 저절로 맞고 다른 사람의 화면에서도 같은 박자로 보인다.
 * 앉은 사람이 X로 발을 구르면(몸짓 'swing') 잠깐 더 크게 흔들린다. 몸짓은 모두에게 전해지므로 이것도 함께 보인다.
 */
import { activeGesture, listCharacters } from './characters'
import { getSpot, SWING_ANGLE, SWING_PERIOD, SWINGS } from './places'

interface SwingState {
  /** 앉은 사람 수 */
  riders: number
  /** 지금의 흔들림 크기(라디안). 서서히 따라간다 */
  amplitude: number
  /** 마지막으로 발을 구른 시각 */
  kickedMs: number
  /** 지금의 각도(라디안). 양수면 앞으로 나간 것이다 */
  angle: number
}

const swings: SwingState[] = SWINGS.map(() => ({ riders: 0, amplitude: 0, kickedMs: -1e9, angle: 0 }))

/** 발을 구른 힘이 남아 있는 시간(초) */
const KICK_SECONDS = 7

/** 매 프레임: 누가 앉았는지, 발을 굴렀는지 보고 각도를 정한다. */
export function tickSwings(nowMs: number, dt: number) {
  if (swings.length === 0) return
  for (const swing of swings) swing.riders = 0
  for (const c of listCharacters()) {
    const index = getSpot(c.spotId)?.swing
    if (index === undefined) continue
    const swing = swings[index]
    swing.riders++
    if (activeGesture(c, nowMs) === 'swing') swing.kickedMs = Math.max(swing.kickedMs, c.gestureStartedMs)
  }
  for (const swing of swings) {
    const since = (nowMs - swing.kickedMs) / 1000
    const kick = since >= 0 && since < KICK_SECONDS ? Math.min(since / 0.8, 1) * (1 - since / KICK_SECONDS) : 0
    const target = swing.riders > 0 ? SWING_ANGLE.idle + (SWING_ANGLE.kicked - SWING_ANGLE.idle) * kick : 0.012
    swing.amplitude += (target - swing.amplitude) * Math.min(dt * 1.6, 1)
    swing.angle = Math.sin((nowMs / 1000 / SWING_PERIOD) * Math.PI * 2) * swing.amplitude
  }
}

/** 그 그네의 지금 각도(라디안) */
export function swingAngle(index: number): number {
  return swings[index]?.angle ?? 0
}

/** 그 그네에 앉은 사람 수 */
export function swingRiders(index: number): number {
  return swings[index]?.riders ?? 0
}
