/**
 * 월드 상태의 일부: 자전거.
 *
 * 대여소(places.ts의 BIKE_RACKS)에서 스페이스로 빌려 타고, 다시 스페이스를 누르면 내린다.
 * 내리면 자전거는 그 자리에서 사라진다(세워 두지 않는다). 이동을 위한 것이라 계단은 오르내릴 수 없다.
 *  - 1인용: 혼자 탄다.
 *  - 2인용: 빌린 사람이 앞에서 운전하고, 다른 사람이 가까이에서 스페이스를 누르면 뒷자리에 탄다.
 *           뒷사람은 언제든 내릴 수 있고, 앞사람이 내리면 자전거가 사라져 둘 다 내린다.
 * 타고 있는 동안에는 앉기, 연주, 눈사람 만들기를 할 수 없다. 손 흔들기와 웃기는 된다.
 */
import { emitSparkle, getCharacter, listCharacters, type CharacterState, type RideKind } from './characters'
import { registerInteractableProvider, registerInteractables, type Interactable } from './interact'
import { BIKE_RACK, BIKE_RACKS, bikeRackPoint } from './places'
import { groundHeight } from './walkArea'

/** 자전거의 빠르기(m/s): 1인용 / 2인용에 혼자 / 2인용에 둘이. 달리기(3.2)보다 빠르지만 차보다는 느리다 */
export const BIKE_SPEED = 5
export const TANDEM_SPEED = 4.6
export const TANDEM_PAIR_SPEED = 5.4
/** 2인용의 뒷자리가 앞자리에서 뒤로 떨어진 거리(m) */
export const REAR_SEAT_BACK = 0.85
/** 페달을 한 바퀴 돌릴 때 가는 거리(m) */
export const PEDAL_TURN_METERS = 3.2
/** 간 거리(m)를 페달이 돈 각도(라디안)로 바꾼다 */
export function pedalTurn(meters: number): number {
  return (meters / PEDAL_TURN_METERS) * Math.PI * 2
}
/** 자전거가 방향을 트는 빠르기(라디안/초)와, 예전 서버에 이어졌을 때 낼 수 있는 빠르기(m/s) */
export const BIKE_TURN_SPEED = 3.4
export const OLD_SERVER_BIKE_SPEED = 4
/** 내린 자전거가 사라지는 데 걸리는 시간(초) */
export const LEFT_BIKE_SECONDS = 0.8

// ---------- 화면에 보이는 자리 ----------
// 뒷자리에 탄 사람은 '운전하는 사람이 화면에 보이는 자리'를 그대로 따라가야 둘이 어긋나지 않는다.
// 그래서 캐릭터를 그리는 쪽(Player, OtherCharacters)이 매 프레임 여기에 적어 둔다.

export interface ShownPose {
  x: number
  z: number
  heading: number
  /** 페달이 돈 정도(라디안), 바퀴가 굴러간 거리(m), 몸이 기운 정도(라디안) */
  stride: number
  roll: number
  lean: number
}

const shown = new Map<string, ShownPose>()

export function setShown(id: string, x: number, z: number, heading: number, stride: number, roll: number, lean: number) {
  const pose = shown.get(id)
  if (pose) {
    pose.x = x
    pose.z = z
    pose.heading = heading
    pose.stride = stride
    pose.roll = roll
    pose.lean = lean
  } else {
    shown.set(id, { x, z, heading, stride, roll, lean })
  }
}

export function getShown(id: string): ShownPose | undefined {
  return shown.get(id)
}

export function clearShown(id: string) {
  shown.delete(id)
}

/** 2인용 자전거의 뒷자리가 있는 곳 */
export function rearSeatOf(driver: { x: number; z: number; heading: number }): { x: number; z: number } {
  return {
    x: driver.x - Math.sin(driver.heading) * REAR_SEAT_BACK,
    z: driver.z - Math.cos(driver.heading) * REAR_SEAT_BACK,
  }
}

/** 그 사람이 운전하는 2인용 자전거의 뒷자리에 탄 캐릭터. 없으면 null */
export function passengerOf(driverId: string): CharacterState | null {
  for (const c of listCharacters()) if (c.ride === 'back' && c.rideWith === driverId) return c
  return null
}

// ---------- 내린 뒤 사라지는 자전거 ----------

export interface LeftBike {
  id: number
  kind: 'solo' | 'tandem'
  x: number
  z: number
  heading: number
  leftAtMs: number
}

let leftBikes: readonly LeftBike[] = []
let leftSerial = 0
const leftListeners = new Set<() => void>()

function setLeftBikes(next: readonly LeftBike[]) {
  leftBikes = next
  for (const fn of leftListeners) fn()
}

export function getLeftBikes(): readonly LeftBike[] {
  return leftBikes
}

export function subscribeLeftBikes(listener: () => void): () => void {
  leftListeners.add(listener)
  return () => leftListeners.delete(listener)
}

/** 다 사라진 자전거를 목록에서 지운다. 매 프레임 불러도 된다 */
export function pruneLeftBikes(nowMs: number) {
  if (leftBikes.length === 0) return
  const alive = leftBikes.filter((b) => nowMs - b.leftAtMs < LEFT_BIKE_SECONDS * 1000 + 200)
  if (alive.length !== leftBikes.length) setLeftBikes(alive)
}

/**
 * 캐릭터가 자전거에 타거나 내린다. 내 캐릭터도, 전해 받은 다른 사람도 모두 이 함수를 거친다.
 * 운전하던 자전거에서 내리면 그 자리에 '사라지는 자전거'가 잠깐 남는다.
 */
export function setRide(c: CharacterState, ride: RideKind | null, withId: string | null, nowMs: number) {
  const before = c.ride ?? null
  if (before === ride && (c.rideWith ?? null) === withId) return
  if ((before === 'solo' || before === 'tandem') && before !== ride) {
    const at = shown.get(c.id) ?? c
    setLeftBikes([...leftBikes, { id: ++leftSerial, kind: before, x: at.x, z: at.z, heading: at.heading, leftAtMs: nowMs }])
    emitSparkle({ x: at.x, y: groundHeight(at.x, at.z) + 0.7, z: at.z })
  }
  c.ride = ride
  c.rideWith = ride === 'back' ? withId : null
  // 자전거에 타면 쓰던 자리(불가 등)에서는 나온 것이 된다.
  if (ride) c.spotId = null
}

/** 캐릭터가 세계에서 나갈 때: 그 사람의 자전거도 함께 사라진다 */
export function forgetRider(id: string, nowMs: number) {
  const c = getCharacter(id)
  if (c && c.ride) setRide(c, null, null, nowMs)
  shown.delete(id)
}

/** 운전하는 사람이 있는지 살펴서, 운전자가 사라졌거나 내렸으면 뒷자리의 사람도 내리게 한다 (내 캐릭터는 Player가 따로 본다) */
export function tickRiders(nowMs: number) {
  pruneLeftBikes(nowMs)
  for (const c of listCharacters()) {
    if (c.ride !== 'back' || c.isLocal) continue
    const driver = c.rideWith ? getCharacter(c.rideWith) : undefined
    if (!driver || driver.ride !== 'tandem') setRide(c, null, null, nowMs)
  }
}

// ---------- 스페이스로 쓰는 것들 ----------

// 대여소마다: 1인용 자전거를 빌리는 자리와 2인용을 빌리는 자리
registerInteractables(
  BIKE_RACKS.flatMap((rack, index): Interactable[] => [
    { id: `bike-${index}`, kind: 'bike', ...bikeRackPoint(rack, BIKE_RACK.soloSides[1], 1.0), reach: 1.9, label: '자전거 타기', index },
    { id: `tandem-${index}`, kind: 'tandem', ...bikeRackPoint(rack, BIKE_RACK.tandemSide, 1.15), reach: 1.5, label: '2인용 자전거 타기', index },
  ]),
)

// 다른 사람이 운전하는 2인용 자전거의 빈 뒷자리
registerInteractableProvider(() => {
  const items: Interactable[] = []
  for (const c of listCharacters()) {
    if (c.ride !== 'tandem' || c.isLocal || passengerOf(c.id)) continue
    const seat = rearSeatOf(shown.get(c.id) ?? c)
    items.push({ id: `ride-${c.id}`, kind: 'ride', x: seat.x, z: seat.z, reach: 2.1, label: '뒷자리에 타기', index: 0, ref: c.id })
  }
  return items
})
