/**
 * 맵의 목록과, 지금 고른 맵.
 *
 * 맵은 주소로 고른다: 주소 뒤에 ?map=이름표 가 붙어 있으면 그 맵이고, 없으면 첫 번째 맵이다.
 * 다른 맵으로 갈 때는 주소를 바꿔 화면을 새로 연다(버스 정류장에서 목적지를 고르고 버스에 오른다, world/busTrip.ts).
 * 화면을 새로 열기 때문에 모델, 걷는 구역 지도, 거점이 모두 새 맵의 것으로 처음부터 다시 만들어진다.
 * 새로 열린 화면은 로딩 화면 대신 버스 안 장면을 보여 주고, 그동안 뒤에서 맵을 불러온다.
 *
 * 새 맵을 더하는 방법은 docs/맵-추가-안내.md에 있다.
 */
import { banpo } from './banpo'
import { dongdaemun } from './dongdaemun'
import type { MapBundle } from './types'
import { yeouido } from './yeouido'

export type { MapBundle } from './types'

/** 갈 수 있는 맵. 첫 번째가 처음 들어오는 맵이다. */
export const MAPS: MapBundle[] = [
  dongdaemun,
  banpo,
  yeouido,
]

export const DEFAULT_MAP = MAPS[0]

const params = new URLSearchParams(window.location.search)

/** 지금 맵: 주소의 ?map= 값. 없거나 모르는 이름이면 첫 번째 맵 */
export const ACTIVE_MAP: MapBundle = MAPS.find((map) => map.id === params.get('map')) ?? DEFAULT_MAP

/** 맵을 고르는 판에 보여 줄 맵들 (시험용은 ?debug=1 일 때만) */
export function listedMaps(): MapBundle[] {
  return MAPS.filter((map) => !map.debugOnly || params.has('debug'))
}

/** 지금 맵의 파일 주소 (예: mapFile('walk.json')) */
export function mapFile(name: string): string {
  return `${import.meta.env.BASE_URL}${ACTIVE_MAP.dir}${name}`
}

// 버스를 타고 왔다는 표시. 같은 탭 안에서만 남고(sessionStorage), 읽는 순간 지운다. 개인정보가 아니다.
const ARRIVAL_KEY = 'christmas-seoul-arrived-by-bus'
let arrived = false
try {
  arrived = window.sessionStorage.getItem(ARRIVAL_KEY) === '1'
  window.sessionStorage.removeItem(ARRIVAL_KEY)
} catch {
  // 저장소를 못 쓰는 브라우저(사생활 보호 모드 등)에서는 늘 처음 자리에서 시작한다.
}

/** 버스를 타고 방금 이 맵에 왔는지. 그렇다면 버스 정류장에서 시작한다 */
export function arrivedByBus(): boolean {
  return arrived
}

/** 그 맵으로 간다: 주소를 바꿔 화면을 새로 연다. 화면을 어둡게 하는 일은 부르는 쪽(ui/MapSelect.tsx)이 한다 */
export function travelTo(id: string) {
  const target = MAPS.find((map) => map.id === id)
  if (!target || target.id === ACTIVE_MAP.id) return
  try {
    window.sessionStorage.setItem(ARRIVAL_KEY, '1')
  } catch {
    // 위와 같다
  }
  const url = new URL(window.location.href)
  if (target.id === DEFAULT_MAP.id) url.searchParams.delete('map')
  else url.searchParams.set('map', target.id)
  // 시작 자리를 정하는 시험용 옵션은 새 맵에서 뜻이 없으므로 뗀다.
  url.searchParams.delete('spawn')
  url.searchParams.delete('look')
  url.searchParams.delete('ride')
  window.location.assign(url.toString())
}
