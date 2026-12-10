/**
 * 월드 상태의 일부: 버스 정류장에서 목적지를 고르고 버스에 오르는 일.
 *
 * 정류장의 노선도 앞에서 스페이스를 누르면 노선도가 열린다(ui/MapSelect.tsx).
 * 목적지를 고르면 그 버스가 올 때까지 기다린다. 버스가 서 있는 동안 정류장 가까이에 있으면 올라탄다.
 * 고르지 않은 사람은 타지 않는다. 고른 뒤에도 노선도에서 취소할 수 있고, 정류장에서 멀리 가면 저절로 풀린다.
 * 버스가 오는 때와 여정은 world/busTrip.ts에 있다.
 */
import { BUS, boardBus, busPhase, destinationsFrom, isRiding } from './busTrip'
import type { CharacterState } from './characters'
import { registerInteractables } from './interact'
import { BUS_STOP, BUS_STOP_SHAPE, busStopPoint } from './places'

let open = false
/** 고른 목적지(맵의 이름표). 고르지 않았으면 null */
let destination: string | null = null
/** 올라타는 중이면 그 목적지: 화면이 어두워졌다가 버스 안으로 바뀐다 */
let boarding: string | null = null
const listeners = new Set<() => void>()

const board = busStopPoint(BUS_STOP_SHAPE.routeMap.forward, BUS_STOP_SHAPE.routeMap.right)
registerInteractables([
  { id: 'bus-stop', kind: 'bus', x: board.x, z: board.z, reach: 2.4, label: '노선도 보기 (버스 타기)', index: 0 },
])

function notify() {
  for (const listener of listeners) listener()
}

export function openMapSelect() {
  if (open || boarding) return
  open = true
  notify()
}

export function closeMapSelect() {
  if (!open) return
  open = false
  notify()
}

export function isMapSelectOpen(): boolean {
  return open
}

export function subscribeMapSelect(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 고른 목적지. 없으면 null */
export function getBusDestination(): string | null {
  return destination
}

/** 목적지를 고른다. null이면 취소한다 */
export function chooseBusDestination(id: string | null) {
  if (boarding) return
  if (id !== null && !destinationsFrom().some((map) => map.id === id)) return
  if (destination === id) return
  destination = id
  notify()
}

/** 올라타는 중이면 그 목적지 */
export function getBoarding(): string | null {
  return boarding
}

/** 화면이 어두워지는 데 걸리는 시간(ms). styles.css의 map-travel-fade와 같아야 한다 */
export const BOARD_FADE_MS = 900

/**
 * 매 프레임 부른다: 고른 버스가 서 있고 내가 정류장 가까이에 있으면 올라탄다.
 * @param me 내 캐릭터
 * @param blocked 자전거를 탔거나 날고 있어서 탈 수 없는 때
 */
export function tickBusBoarding(me: CharacterState | undefined, nowMs: number, blocked: boolean) {
  if (!me || !destination || boarding || isRiding()) return
  const distance = Math.hypot(me.x - BUS_STOP.x, me.z - BUS_STOP.z)
  if (distance > BUS.cancelBeyond) {
    chooseBusDestination(null)
    return
  }
  if (blocked || distance > BUS.boardWithin) return
  const phase = busPhase(destination, nowMs)
  // 문이 열린 뒤(1초)부터, 화면이 어두워질 틈(1초)이 남아 있을 때까지만 태운다.
  if (phase.state !== 'boarding' || phase.sinceArrive < 1 || phase.sinceArrive > BUS.stopSeconds - 1) return
  boarding = destination
  open = false
  notify()
  const to = destination
  const look = me.look
  window.setTimeout(() => boardBus(to, phase.slot, look), BOARD_FADE_MS)
}
