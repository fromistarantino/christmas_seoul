/**
 * 월드 상태의 일부: 자전거(따릉이).
 *
 * 대여소(places.ts의 BIKE_RACKS)에서 스페이스로 빌려 타고, 다시 스페이스를 누르면 내린다.
 * 내리면 자전거는 그 자리에 1분 서 있다가 거치대로 돌아간다(사라진다). 서 있는 동안에는 누구든 다시 탈 수 있다.
 * 이동을 위한 것이라 계단은 오르내릴 수 없다. 타고 있는 동안 B를 누르면 벨이 울린다.
 *  - 1인용: 혼자 탄다.
 *  - 2인용: 빌린 사람이 앞에서 운전하고, 다른 사람이 가까이에서 스페이스를 누르면 뒷자리에 탄다.
 *           뒷사람은 언제든 내릴 수 있고, 앞사람이 내리면 자전거가 사라져 둘 다 내린다.
 * 타고 있는 동안에는 앉기, 연주, 눈사람 만들기를 할 수 없다. 손 흔들기와 웃기는 된다.
 */
import { getCharacter, listCharacters, type CharacterState, type RideKind } from './characters'
import { registerInteractableProvider, registerInteractables, type Interactable } from './interact'
import { BIKE_RACK, BIKE_RACKS, bikeRackPoint } from './places'
import { worldNow } from './time'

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
export const BIKE_TURN_SPEED = 3.0
export const OLD_SERVER_BIKE_SPEED = 4
/** 눈길에서 미끄러질 때, 나아가는 쪽이 몸이 향한 쪽에서 벗어나는 가장 큰 각도(라디안) */
export const BIKE_SLIP_MAX = 0.32
/** 내린 자전거가 그 자리에 서 있는 시간(초)과, 그 뒤 사라지는 데 걸리는 시간(초) */
export const LEFT_BIKE_STAY_SECONDS = 60
export const LEFT_BIKE_SECONDS = 0.8
/** 벨을 다시 울릴 수 있을 때까지의 시간(초) */
export const BELL_GAP_SECONDS = 0.6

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

/** 그 사람이 모는 2인용 자전거(또는 눈썰매)의 뒷자리에 탄 캐릭터. 없으면 null */
export function passengerOf(driverId: string): CharacterState | null {
  for (const c of listCharacters()) if (isBackSeat(c.ride) && c.rideWith === driverId) return c
  return null
}

/** 뒷자리에 탄 모습인지 (2인용 자전거의 뒤, 눈썰매의 뒤) */
export function isBackSeat(ride: RideKind | null | undefined): boolean {
  return ride === 'back' || ride === 'sledback'
}

/** 자전거를 타는 모습인지 (눈썰매는 아니다) */
export function isBikeRide(ride: RideKind | null | undefined): boolean {
  return ride === 'solo' || ride === 'tandem' || ride === 'back'
}

// 타는 모습이 바뀔 때 알림을 받는다(눈썰매 쪽이 쓴다): (캐릭터, 전의 모습, 새 모습, 시각)
const rideListeners = new Set<(c: CharacterState, before: RideKind | null, ride: RideKind | null, nowMs: number) => void>()
export function onRideChange(listener: (c: CharacterState, before: RideKind | null, ride: RideKind | null, nowMs: number) => void): () => void {
  rideListeners.add(listener)
  return () => rideListeners.delete(listener)
}

// ---------- 내린 뒤 서 있는 자전거 ----------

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
  const alive = leftBikes.filter((b) => nowMs - b.leftAtMs < (LEFT_BIKE_STAY_SECONDS + LEFT_BIKE_SECONDS) * 1000 + 200)
  if (alive.length !== leftBikes.length) setLeftBikes(alive)
}

/** 서 있는 자전거 한 대를 목록에서 뺀다(누가 다시 탔을 때) */
export function takeLeftBike(id: number) {
  if (leftBikes.some((b) => b.id === id)) setLeftBikes(leftBikes.filter((b) => b.id !== id))
}

/** 서 있는 자전거의 이름표(스페이스로 쓰는 것의 ref)에서 번호를 읽는다. 아니면 null */
export function leftBikeIdOf(ref: string | undefined): number | null {
  return ref?.startsWith('left-') ? Number(ref.slice(5)) : null
}

// ---------- 벨 ----------

const bellListeners = new Set<(c: CharacterState) => void>()
const lastBellMs = new Map<string, number>()

/**
 * 자전거를 운전하는 캐릭터가 벨을 울린다. 내 캐릭터도, 전해 받은 다른 사람도 이 함수를 거친다.
 * 너무 잦으면(BELL_GAP_SECONDS) 울리지 않고 false를 돌려준다.
 */
export function ringBell(c: CharacterState, nowMs: number): boolean {
  if (c.ride !== 'solo' && c.ride !== 'tandem') return false
  if (nowMs - (lastBellMs.get(c.id) ?? -Infinity) < BELL_GAP_SECONDS * 1000) return false
  lastBellMs.set(c.id, nowMs)
  for (const fn of bellListeners) fn(c)
  return true
}

/** 벨이 울릴 때 알림을 받는다(소리를 내는 쪽이 쓴다). */
export function onBell(listener: (c: CharacterState) => void): () => void {
  bellListeners.add(listener)
  return () => bellListeners.delete(listener)
}

/**
 * 캐릭터가 자전거에 타거나 내린다. 내 캐릭터도, 전해 받은 다른 사람도 모두 이 함수를 거친다.
 * 운전하던 자전거에서 내리면 그 자리에 자전거가 서 있게 된다(1분 뒤 거치대로 돌아간다).
 * 서 있는 자전거 바로 옆에서 같은 종류를 타기 시작하면, 그 자전거에 올라탄 것으로 보고 서 있던 것을 치운다.
 */
export function setRide(c: CharacterState, ride: RideKind | null, withId: string | null, nowMs: number) {
  const before = c.ride ?? null
  if (before === ride && (c.rideWith ?? null) === withId) return
  if ((before === 'solo' || before === 'tandem') && before !== ride) {
    const at = shown.get(c.id) ?? c
    setLeftBikes([...leftBikes, { id: ++leftSerial, kind: before, x: at.x, z: at.z, heading: at.heading, leftAtMs: nowMs }])
  }
  if ((ride === 'solo' || ride === 'tandem') && before !== ride) {
    const at = shown.get(c.id) ?? c
    const taken = leftBikes.find((b) => b.kind === ride && Math.hypot(b.x - at.x, b.z - at.z) < LEFT_BIKE_REACH + 0.4)
    if (taken) takeLeftBike(taken.id)
  }
  for (const fn of rideListeners) fn(c, before, ride, nowMs)
  c.ride = ride
  c.rideWith = isBackSeat(ride) ? withId : null
  // 자전거에 타면 쓰던 자리(불가 등)에서는 나온 것이 된다.
  if (ride) c.spotId = null
}

/** 캐릭터가 세계에서 나갈 때: 그 사람의 자전거도 함께 사라진다 */
export function forgetRider(id: string, nowMs: number) {
  const c = getCharacter(id)
  if (c && c.ride) setRide(c, null, null, nowMs)
  shown.delete(id)
  lastBellMs.delete(id)
}

/** 운전하는 사람이 있는지 살펴서, 운전자가 사라졌거나 내렸으면 뒷자리의 사람도 내리게 한다 (내 캐릭터는 Player가 따로 본다) */
export function tickRiders(nowMs: number) {
  pruneLeftBikes(nowMs)
  for (const c of listCharacters()) {
    if (!isBackSeat(c.ride) || c.isLocal) continue
    const driver = c.rideWith ? getCharacter(c.rideWith) : undefined
    if (!driver || driver.ride !== (c.ride === 'back' ? 'tandem' : 'sled')) setRide(c, null, null, nowMs)
  }
}

// ---------- 스페이스로 쓰는 것들 ----------

/** 서 있는 자전거에 이 거리(m) 안으로 다가가면 탈 수 있다 */
const LEFT_BIKE_REACH = 1.6

// 대여소마다: 1인용 자전거를 빌리는 자리와 2인용을 빌리는 자리
registerInteractables(
  BIKE_RACKS.flatMap((rack, index): Interactable[] => [
    { id: `bike-${index}`, kind: 'bike', ...bikeRackPoint(rack, BIKE_RACK.soloSides[1], 1.0), reach: 1.9, label: '따릉이 타기', index },
    { id: `tandem-${index}`, kind: 'tandem', ...bikeRackPoint(rack, BIKE_RACK.tandemSide, 1.15), reach: 1.5, label: '2인용 따릉이 타기', index },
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

// 누가 내려서 세워 둔 자전거: 거치대로 돌아가기 전까지는 누구든 다시 탈 수 있다
registerInteractableProvider(() => {
  const items: Interactable[] = []
  const now = worldNow()
  for (const b of leftBikes) {
    if (now - b.leftAtMs > LEFT_BIKE_STAY_SECONDS * 1000) continue
    items.push({
      id: `left-${b.id}`,
      kind: b.kind === 'solo' ? 'bike' : 'tandem',
      x: b.x,
      z: b.z,
      reach: LEFT_BIKE_REACH,
      label: b.kind === 'solo' ? '따릉이 타기' : '2인용 따릉이 타기',
      index: 0,
      ref: `left-${b.id}`,
    })
  }
  return items
})
