/**
 * 월드 상태의 일부: 버스의 시각표와, 버스를 타고 가는 길(여정).
 *
 * 시각표
 *  - 버스는 목적지마다 30초에 한 대씩 온다. 세계의 시계(worldNow)를 30초로 나눈 나머지로 정하므로,
 *    같은 정류장에 있는 사람 모두에게 같은 순간에 도착하고 같은 숫자가 보인다.
 *  - 정류장에 5초 서 있다가 떠난다. 도착 5초 전부터 멀리서 다가오는 모습이 보인다.
 *
 * 여정
 *  - 목적지를 고른 사람만 탄다. 버스가 서 있는 동안 정류장 가까이에 있으면 올라탄다.
 *  - 타는 순간 주소를 목적지 맵으로 바꿔 화면을 새로 연다(maps/index.ts). 새로 열린 화면은 로딩 화면 대신
 *    버스 안 장면(src/bus/BusRide.tsx)을 보여 주고, 그동안 뒤에서 목적지 맵을 불러온다.
 *    맵을 다 불러오고 달리는 시간도 지나면 버스가 정류장에 서고, 문 앞에서 다시 걷기 시작한다.
 *  - 화면을 새로 여는 사이에도 같은 사람으로 이어지도록, 차림(색과 닉네임 번호)과 떠난 시각을
 *    같은 탭 안에서만 남는 저장소(sessionStorage)에 적어 둔다. 개인정보가 아니고, 도착하면 지운다.
 */
import { ACTIVE_MAP, MAPS, travelTo, type MapBundle } from '../maps'
import type { CharacterLook } from './characters'
import { worldNow } from './time'

/** 버스에 관한 값. 여기 한 곳에서 바꾼다 */
export const BUS = {
  /** 배차 간격(초): 목적지마다 이 간격으로 한 대씩 온다 */
  intervalSeconds: 30,
  /** 정류장에 서 있는 시간(초) */
  stopSeconds: 5,
  /** 도착하기 이만큼 전부터 다가오는 모습이 보인다(초) */
  approachSeconds: 5,
  /** 달리는 시간(초). 맵을 불러오는 것이 늦으면 더 달린다 */
  rideSeconds: 25,
  /** 버스 한 대의 정원 */
  capacity: 12,
  /** 정류장에서 이 거리(m) 안에 있어야 올라탄다 */
  boardWithin: 16,
  /** 목적지를 고르고 이 거리(m)보다 멀어지면 고른 것이 풀린다 */
  cancelBeyond: 70,
  /** 사람이 적을 때 함께 타는 NPC 승객의 수 */
  npcPassengers: 3,
}

/** 정류장의 이름 (표지판, 전광판, 노선도에 쓴다) */
export const STOP_NAMES: Record<string, string> = {
  dongdaemun: '흥인지문·청계천',
  banpo: '세빛섬·반포대교',
  yeouido: '여의도한강공원',
}

export function stopName(mapId: string): string {
  return STOP_NAMES[mapId] ?? MAPS.find((map) => map.id === mapId)?.name ?? mapId
}

/** 이 맵의 정류장에서 갈 수 있는 곳들 (지금 맵을 뺀 나머지, 목록의 순서대로) */
export function destinationsFrom(mapId: string = ACTIVE_MAP.id): MapBundle[] {
  return MAPS.filter((map) => map.id !== mapId && !map.debugOnly)
}

/** 목적지마다 버스가 오는 때가 겹치지 않게 어긋나는 시간(초) */
function offsetSeconds(from: string, to: string): number {
  const list = destinationsFrom(from)
  const index = Math.max(0, list.findIndex((map) => map.id === to))
  return (index * BUS.intervalSeconds) / Math.max(1, list.length)
}

export interface BusPhase {
  /** coming: 오는 중(멀리 있어 보이지 않는다), approaching: 다가오는 중, boarding: 서 있다, leaving: 막 떠났다 */
  state: 'coming' | 'approaching' | 'boarding' | 'leaving'
  /** 다음 버스가 도착할 때까지 남은 시간(초). 서 있는 동안은 0 */
  secondsToArrive: number
  /** 이번(서 있거나 막 떠난) 버스가 도착한 뒤로 지난 시간(초) */
  sinceArrive: number
  /** 이번 버스의 번호: 30초마다 하나씩 늘어난다. 같은 버스를 탄 사람끼리 같은 번호다 */
  slot: number
}

/** from 맵의 정류장에서 to로 가는 버스가 지금 어디쯤인지 */
export function busPhase(to: string, nowMs: number = worldNow(), from: string = ACTIVE_MAP.id): BusPhase {
  const t = nowMs / 1000 - offsetSeconds(from, to)
  const slot = Math.floor(t / BUS.intervalSeconds)
  const since = t - slot * BUS.intervalSeconds
  const left = BUS.intervalSeconds - since
  let state: BusPhase['state'] = 'coming'
  if (since < BUS.stopSeconds) state = 'boarding'
  else if (since < BUS.stopSeconds + 4) state = 'leaving'
  else if (left <= BUS.approachSeconds) state = 'approaching'
  return { state, secondsToArrive: state === 'boarding' ? 0 : left, sinceArrive: since, slot }
}

/** 그 버스가 정류장을 떠나는 시각(세계의 시계, ms) */
export function departureMs(to: string, slot: number, from: string = ACTIVE_MAP.id): number {
  return (slot * BUS.intervalSeconds + offsetSeconds(from, to) + BUS.stopSeconds) * 1000
}

// ---------------------------------------------------------------- 여정 (화면을 새로 여는 사이에 이어지는 것)

export interface BusTrip {
  from: string
  to: string
  /** 버스의 번호 (같이 탄 사람끼리 같다) */
  slot: number
  /** 버스가 정류장을 떠난 시각: 내 컴퓨터의 시계(Date.now)로 */
  departLocalMs: number
  /** 타기 전의 차림. 내려서도 같은 사람이다 */
  look: CharacterLook
}

const TRIP_KEY = 'christmas-seoul-bus-trip'
/** 떠난 지 이보다 오래된 여정은 버린다(ms): 탭을 한참 뒤에 되살린 경우 */
const TRIP_STALE_MS = 3 * 60 * 1000

function readTrip(): BusTrip | null {
  try {
    const text = window.sessionStorage.getItem(TRIP_KEY)
    window.sessionStorage.removeItem(TRIP_KEY)
    if (!text) return null
    const value = JSON.parse(text) as BusTrip
    if (value.to !== ACTIVE_MAP.id || !MAPS.some((map) => map.id === value.from)) return null
    if (typeof value.departLocalMs !== 'number' || Math.abs(Date.now() - value.departLocalMs) > TRIP_STALE_MS) return null
    if (!value.look || typeof value.look.scarfColor !== 'string' || typeof value.look.hatColor !== 'string') return null
    return value
  } catch {
    // 저장소를 못 쓰는 브라우저에서는 버스 안 장면 없이 바로 목적지에서 시작한다.
    return null
  }
}

/** 지금 화면이 버스를 타고 온 것이면 그 여정. 아니면 null. 시험용: ?ride=출발맵 으로도 볼 수 있다 */
function initialTrip(): BusTrip | null {
  const found = readTrip()
  if (found) return found
  const test = new URLSearchParams(window.location.search).get('ride')
  if (test && test !== ACTIVE_MAP.id && MAPS.some((map) => map.id === test)) {
    return { from: test, to: ACTIVE_MAP.id, slot: 1, departLocalMs: Date.now(), look: { scarfColor: '#d9534f', hatColor: '#2f8f6b' } }
  }
  return null
}

const trip: BusTrip | null = initialTrip()
/** 버스 안 장면이 아직 이어지고 있는지 */
let riding = trip !== null
const listeners = new Set<() => void>()
const arrivalCallbacks: (() => void)[] = []

/** 이 화면이 버스를 타고 온 것이면 그 여정 (도착한 뒤에도 남아 있다: 차림을 읽는 데 쓴다) */
export function getTrip(): BusTrip | null {
  return trip
}

/** 지금 버스를 타고 있는지 (버스 안 장면이 보이는 동안) */
export function isRiding(): boolean {
  return riding
}

/** 버스 방의 이름: 같은 버스를 탄 사람끼리 같은 방에 들어간다 */
export function rideRoomId(): string | null {
  return trip && riding ? `bus:${trip.from}>${trip.to}:${trip.slot}` : null
}

/** 버스를 탄 뒤로 지난 시간(초) */
export function rideSeconds(nowLocalMs: number = Date.now()): number {
  return trip ? (nowLocalMs - trip.departLocalMs) / 1000 : 0
}

/** 버스에서 내렸다: 맵의 방으로 들어가고, 걷기 시작한다 */
export function finishRide() {
  if (!riding) return
  riding = false
  for (const callback of arrivalCallbacks.splice(0)) callback()
  for (const listener of listeners) listener()
}

/** 버스에서 내릴 때 할 일을 맡긴다. 타고 있지 않으면 바로 한다 */
export function afterRide(callback: () => void) {
  if (riding) arrivalCallbacks.push(callback)
  else callback()
}

export function subscribeRide(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 버스에 올라탄다: 여정을 적어 두고 목적지 맵으로 화면을 새로 연다 */
export function boardBus(to: string, slot: number, look: CharacterLook) {
  const departLocalMs = departureMs(to, slot) - (worldNow() - Date.now())
  const value: BusTrip = { from: ACTIVE_MAP.id, to, slot, departLocalMs, look }
  try {
    window.sessionStorage.setItem(TRIP_KEY, JSON.stringify(value))
  } catch {
    // 위와 같다
  }
  travelTo(to)
}
