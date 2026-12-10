/**
 * 월드 상태의 일부: 눈썰매 (눈 언덕이 있는 맵에만 있다).
 *
 * 언덕 꼭대기에 놓인 썰매 옆에서 스페이스를 누르면 앉는다. 앞으로 가는 키를 누르면 출발해서 비탈을 미끄러져 내려간다.
 * 내려가는 동안에는 좌우로만 조금 방향을 잡을 수 있고, 끝의 눈 더미에 박히면 눈을 털고 일어난다.
 * 썰매는 잠시 뒤 꼭대기로 돌아간다(꼭대기에는 늘 썰매가 놓여 있다).
 *  - 같이 타기: 다른 사람이 앉아서 아직 출발하지 않은 썰매 뒤에서 스페이스를 누르면 뒤에 탄다. 둘이 타면 조금 더 빠르다.
 *
 * 타는 모습은 자전거와 같은 길로 전한다(ride: 'sled' = 앞, 'sledback' = 뒤).
 */
import { ACTIVE_MAP } from '../maps'
import { getShown, onRideChange, passengerOf } from './bikes'
import { listCharacters } from './characters'
import { registerInteractableProvider, type Interactable } from './interact'

/** 이 맵의 눈썰매 언덕. 없는 맵은 null */
export const SLED = ACTIVE_MAP.sledHill ?? null

/** 가장 빠를 때의 빠르기(m/s): 혼자 / 둘이. 예전 판 서버에 이어졌을 때는 달리기보다 빠를 수 없다 */
export const SLED_SPEED = 6.4
export const SLED_PAIR_SPEED = 7
export const OLD_SERVER_SLED_SPEED = 4.2
/** 비탈이 썰매를 끄는 세기와, 눈이 썰매를 붙잡는 세기. 평지에서도 이 빠르기(m/s) 아래로는 느려지지 않는다 */
export const SLED_PULL = 9
export const SLED_DRAG = 0.14
export const SLED_MIN_SPEED = 1.4
/** 좌우로 방향을 잡는 빠르기(m/s)와, 가운데에서 벗어날 수 있는 거리(m) */
export const SLED_STEER_SPEED = 1.7
export const SLED_STEER_HALF = 4.4
/** 썰매가 향하는 쪽(서쪽), 앉는 높이(m), 뒷자리가 앞자리에서 떨어진 거리(m) */
export const SLED_HEADING = -Math.PI / 2
export const SLED_SEAT_HEIGHT = 0.24
export const SLED_REAR_BACK = 0.5
/** 눈 더미에 박힌 썰매가 그 자리에 남아 있는 시간(초) */
export const LEFT_SLED_SECONDS = 2.4

/** 꼭대기에 썰매가 놓인 자리 */
export const SLED_STARTS: readonly { x: number; z: number }[] = SLED ? [-3.2, 0, 3.2].map((dz) => ({ x: SLED.topWest + 1.6, z: SLED.z + dz })) : []

/** 서쪽으로 갈 때 내리막인 정도(높이/거리). 평지는 0 */
export function sledSlope(x: number, z: number): number {
  if (!SLED) return 0
  return Math.max((SLED.rise(x + 0.4, z) - SLED.rise(x - 0.4, z)) / 0.8, 0)
}

/** 썰매가 아직 꼭대기에서 출발하지 않았는지 */
export function sledWaiting(at: { x: number }): boolean {
  return !!SLED && at.x > SLED.topWest + 0.9
}

/** 눈 더미에 닿았는지 */
export function sledAtPile(x: number): boolean {
  return !!SLED && x <= SLED.pileX + 1
}

/** (x, z)가 눈 언덕 위인지: 자전거는 올라갈 수 없다 */
export function onSledHill(x: number, z: number): boolean {
  return !!SLED && SLED.rise(x, z) > 0.2
}

/** (x, z)가 썰매가 지나는 길(언덕과 그 앞의 평지) 안인지 */
export function inSledRun(x: number, z: number): boolean {
  if (!SLED) return false
  return x > SLED.pileX - 2 && x < SLED.topEast + 14 && Math.abs(z - SLED.z) < SLED.halfWidth + 1
}

/** 썰매의 뒷자리가 있는 곳 */
export function sledRearSeat(driver: { x: number; z: number; heading: number }): { x: number; z: number } {
  return {
    x: driver.x - Math.sin(driver.heading) * SLED_REAR_BACK,
    z: driver.z - Math.cos(driver.heading) * SLED_REAR_BACK,
  }
}

// ---------- 눈 더미에 남은 썰매 ----------

export interface LeftSled {
  id: number
  x: number
  z: number
  heading: number
  leftAtMs: number
}

const leftSleds: LeftSled[] = []
let serial = 0

/** 눈 더미에 박힌 뒤 잠깐 남아 있는 썰매들 (다 사라진 것은 여기서 지운다) */
export function getLeftSleds(nowMs: number): readonly LeftSled[] {
  while (leftSleds.length > 0 && nowMs - leftSleds[0].leftAtMs > LEFT_SLED_SECONDS * 1000) leftSleds.shift()
  return leftSleds
}

// 썰매를 몰던 사람이 내리면(눈 더미에 닿으면) 썰매가 그 자리에 잠깐 남는다. 꼭대기에서 그냥 내렸을 때는 남기지 않는다.
onRideChange((c, before, ride, nowMs) => {
  if (before !== 'sled' || ride === 'sled') return
  const at = getShown(c.id) ?? c
  if (sledWaiting(at)) return
  leftSleds.push({ id: ++serial, x: at.x, z: at.z, heading: at.heading, leftAtMs: nowMs })
  if (leftSleds.length > 12) leftSleds.shift()
})

// ---------- 스페이스로 쓰는 것들 ----------

if (SLED) {
  // 꼭대기의 썰매: 누가 앉아 있지 않은 것만 탈 수 있다
  registerInteractableProvider(() => {
    const items: Interactable[] = []
    const sitting = listCharacters().filter((c) => c.ride === 'sled')
    SLED_STARTS.forEach((start, index) => {
      if (sitting.some((c) => Math.hypot(c.x - start.x, c.z - start.z) < 0.9)) return
      items.push({ id: `sled-${index}`, kind: 'sled', x: start.x, z: start.z, reach: 1.7, label: '눈썰매 타기', index })
    })
    return items
  })

  // 다른 사람이 앉아서 아직 출발하지 않은 썰매의 빈 뒷자리
  registerInteractableProvider(() => {
    const items: Interactable[] = []
    for (const c of listCharacters()) {
      if (c.ride !== 'sled' || c.isLocal || passengerOf(c.id)) continue
      const at = getShown(c.id) ?? c
      if (!sledWaiting(at)) continue
      const seat = sledRearSeat(at)
      items.push({ id: `sledback-${c.id}`, kind: 'sledback', x: seat.x, z: seat.z, reach: 2, label: '뒤에 같이 타기', index: 0, ref: c.id })
    }
    return items
  })
}
