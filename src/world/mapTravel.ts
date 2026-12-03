/**
 * 월드 상태의 일부: 버스 정류장에서 맵을 고르는 일.
 * 서 있는 버스의 문 앞에서 스페이스를 누르면 맵을 고르는 판이 열린다(ui/MapSelect.tsx).
 * 맵을 고르면 화면이 어두워졌다가 그 맵의 버스 정류장에서 시작한다(maps/index.ts의 travelTo).
 * 버스는 움직이지 않는다. 타고 구경하는 기능은 없다.
 */
import { registerInteractables } from './interact'
import { BUS_STOP_SHAPE, busStopPoint } from './places'

let open = false
const listeners = new Set<() => void>()

const board = busStopPoint(BUS_STOP_SHAPE.board.forward, BUS_STOP_SHAPE.board.right)
registerInteractables([
  { id: 'bus-stop', kind: 'bus', x: board.x, z: board.z, reach: 2.6, label: '버스 타기 (다른 맵으로)', index: 0 },
])

function notify() {
  for (const listener of listeners) listener()
}

export function openMapSelect() {
  if (open) return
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
