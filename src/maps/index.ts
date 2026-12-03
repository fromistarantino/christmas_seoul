/**
 * 맵의 목록과, 지금 고른 맵.
 *
 * 맵은 주소로 고른다: 주소 뒤에 ?map=이름표 가 붙어 있으면 그 맵이고, 없으면 첫 번째 맵이다.
 * 다른 맵으로 갈 때는 주소를 바꿔 화면을 새로 연다(버스 정류장에서 고른다, ui/MapSelect.tsx).
 * 화면을 새로 열기 때문에 모델, 걷는 구역 지도, 거점이 모두 새 맵의 것으로 처음부터 다시 만들어진다.
 *
 * 새 맵을 더하는 방법은 docs/맵-추가-안내.md에 있다.
 */
import { dongdaemun } from './dongdaemun'
import type { MapBundle } from './types'

export type { MapBundle } from './types'

/** 갈 수 있는 맵. 첫 번째가 처음 들어오는 맵이다. */
export const MAPS: MapBundle[] = [
  dongdaemun,
  // 시험용: 같은 맵을 다른 이름표로 한 번 더 등록한 것. 맵을 옮기는 흐름과 서버의 방 나눔을 확인하는 데 쓴다.
  // 맵을 고르는 판에는 ?debug=1 일 때만 나온다. 진짜 둘째 맵을 더한 뒤에는 지워도 된다(server/server.js의 MAPS에서도).
  { ...dongdaemun, id: 'dongdaemun-test', name: '시험용 맵', note: '같은 곳의 다른 방 (맵 옮기기 확인용)', debugOnly: true },
]

/** 앞으로 더할 맵의 수. 맵을 고르는 판에 '준비 중'인 칸으로 나온다. 맵을 하나 더할 때마다 하나씩 줄인다. */
export const PLANNED_MAPS = 5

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
  window.location.assign(url.toString())
}
