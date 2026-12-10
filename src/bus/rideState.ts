/**
 * 버스 안 장면이 함께 쓰는 값: 얼마나 달렸는지, 지금 빠르기, 어느 구간인지, 좌석의 자리.
 * 버스는 장면의 원점에 서 있고(+z가 앞), 바깥 풍경이 뒤로 흘러간다. dist는 출발한 정류장에서 달려온 거리(m)다.
 */
import { BUS, getTrip } from '../world/busTrip'

/** 달리는 빠르기(m/초): 시속 72km쯤 */
export const RIDE_SPEED = 20
/** 도착을 정한 순간부터 정류장까지 남은 거리(m)와, 그때 다리 끝(건너편 땅)까지의 거리(m) */
export const ARRIVE_DISTANCE = 250
export const BANK_AHEAD = 180
/** 출발한 정류장에서 다리가 시작되는 곳까지(m) */
export const BRIDGE_START = 60
/** 달리는 시간이 이만큼(초) 남았을 때부터, 맵을 다 불러왔으면 도착을 정한다 */
const LATCH_BEFORE = 14

/** 바닥의 높이(도로에서, m)와 실내의 크기. 캐릭터의 머리가 커서, 밖에서 보는 버스보다 실내를 조금 넉넉하게 잡았다 */
export const FLOOR_Y = 0.9
export const CEILING_Y = 3.42
export const HALF_WIDTH = 1.4
export const HALF_LENGTH = 5.5
/** 앉는 자리의 높이(바닥에서, m) */
export const SEAT_HEIGHT = 0.42

/** 좌석 12개의 자리: 짝수 번호는 왼쪽(+x), 홀수 번호는 문이 있는 오른쪽(-x). 앞줄부터 */
export const SEATS: { x: number; z: number }[] = Array.from({ length: BUS.capacity }, (_, i) => ({
  x: i % 2 === 0 ? 0.88 : -0.88,
  z: 2.2 - Math.floor(i / 2) * 1.2,
}))

export type RoutePlan = {
  /** bridge: 반포대교를 건넌다, riverside: 한강변 도로를 달린다 */
  kind: 'bridge' | 'riverside'
  /** 강이 보이는 쪽: 1 = 왼쪽(+x), -1 = 오른쪽(-x). 다리 위에서는 양쪽이 다 강이다 */
  riverSide: 1 | -1
  /** 가는 쪽에 남산의 탑이 보이는지 (북쪽으로 갈 때) */
  towerAhead: boolean
  /** 가는 쪽 강가에 물 위의 섬(색색의 불빛)이 보이는지 (세빛섬으로 갈 때) */
  islandsAhead: boolean
}

/** 출발지와 목적지로 창밖 풍경을 정한다 */
export function planRoute(from: string, to: string): RoutePlan {
  const pair = [from, to].sort().join('>')
  if (pair === 'banpo>dongdaemun') {
    // 반포대교: 세빛섬에서 타면 북쪽으로, 흥인지문에서 타면 남쪽으로 건넌다
    return { kind: 'bridge', riverSide: 1, towerAhead: to === 'dongdaemun', islandsAhead: to === 'banpo' }
  }
  if (pair === 'banpo>yeouido') {
    // 남쪽 강변도로: 동쪽(세빛섬)으로 갈 때는 강이 왼쪽, 서쪽(여의도)으로 갈 때는 오른쪽
    return { kind: 'riverside', riverSide: to === 'banpo' ? 1 : -1, towerAhead: false, islandsAhead: to === 'banpo' }
  }
  // 북쪽 강변도로(여의도 ↔ 흥인지문): 동쪽으로 갈 때는 강이 오른쪽, 서쪽으로 갈 때는 왼쪽
  return { kind: 'riverside', riverSide: to === 'dongdaemun' ? -1 : 1, towerAhead: to === 'dongdaemun', islandsAhead: false }
}

const trip = getTrip()

export const ride = {
  plan: planRoute(trip?.from ?? 'banpo', trip?.to ?? 'dongdaemun'),
  /** 출발한 뒤 지난 시간(초). 떠나기 전에는 음수다 */
  t: 0,
  /** 달려온 거리(m)와 지금 빠르기(m/초), 빠르기가 바뀌는 정도(m/초², 손잡이가 흔들리는 데 쓴다) */
  dist: 0,
  speed: 0,
  accel: 0,
  /** 정류장에 설 자리(달려온 거리로). 아직 도착을 정하지 않았으면 null */
  stopDist: null as number | null,
  /** 다리가 끝나는 곳(달려온 거리로). 도착을 정하기 전에는 늘 BANK_AHEAD만큼 앞에 있다 */
  bridgeEnd: BANK_AHEAD,
  /** 정류장에 섰는지, 문이 열린 정도(0~1) */
  stopped: false,
  door: 1,
  /** 내가 앉은 좌석의 번호 */
  seat: 0,
  /** 다리의 가로등이 버스 안을 스치는 밝기(0~1) */
  lampFlash: 0,
}

/**
 * 한 프레임만큼 달린다.
 * @param t 출발한 뒤 지난 시간(초)
 * @param mapReady 목적지 맵을 다 불러왔는지 (아직이면 버스가 더 달린다)
 */
export function stepRide(t: number, dt: number, mapReady: boolean) {
  ride.t = t
  const before = ride.speed
  if (ride.stopped) {
    ride.speed = 0
  } else if (t < 0) {
    // 아직 정류장에 서 있다: 문이 닫힌다
    ride.speed = 0
    ride.door = Math.max(0, Math.min(1, -t / 1.2 - 0.4))
  } else {
    ride.door = Math.max(0, ride.door - dt * 2)
    if (ride.stopDist === null && mapReady && t >= BUS.rideSeconds - LATCH_BEFORE) {
      ride.stopDist = ride.dist + ARRIVE_DISTANCE
      ride.bridgeEnd = ride.dist + BANK_AHEAD
    }
    let target = RIDE_SPEED * Math.min(1, 0.08 + (t / 6) * (t / 6))
    if (ride.stopDist !== null) {
      const left = ride.stopDist - ride.dist
      target = Math.min(target, Math.max(RIDE_SPEED * Math.min(1, left / 55), 1.1))
      if (left < 0.12) {
        ride.dist = ride.stopDist
        ride.stopped = true
        target = 0
      }
    } else {
      ride.bridgeEnd = ride.dist + BANK_AHEAD
    }
    ride.speed = target
    ride.dist += ride.speed * dt
    if (ride.stopDist !== null && ride.dist > ride.stopDist) ride.dist = ride.stopDist
  }
  if (ride.stopped) ride.door = Math.min(1, ride.door + dt * 1.6)
  ride.accel = dt > 0 ? (ride.speed - before) / dt : 0
}
