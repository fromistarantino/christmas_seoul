/**
 * 월드 상태의 일부: 스노우볼.
 *
 * 맵마다 눈에 잘 띄지 않는 곳에 하나씩 놓여 있다. 가까이 가면 은은하게 빛나고,
 * 스페이스를 누르면 유리 안을 들여다보는 화면(ui/SnowGlobeView.tsx)이 열린다.
 * 안에는 지금 맵을 아주 단순하게 줄인 모형이 들어 있고, 사람들은 작은 점으로 보인다.
 * 혼자 보는 것이라 서버에는 아무것도 보내지 않는다.
 */
import { registerInteractables } from './interact'
import { SNOW_GLOBE } from './places'

let open = false
const listeners = new Set<() => void>()

if (SNOW_GLOBE) {
  registerInteractables([
    { id: 'snow-globe', kind: 'globe', x: SNOW_GLOBE.x, z: SNOW_GLOBE.z, reach: 1.9, label: '스노우볼 들여다보기', index: 0 },
  ])
}

function notify() {
  for (const listener of listeners) listener()
}

export function openSnowGlobe() {
  if (open) return
  open = true
  notify()
}

export function closeSnowGlobe() {
  if (!open) return
  open = false
  notify()
}

export function isSnowGlobeOpen(): boolean {
  return open
}

export function subscribeSnowGlobe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
