/**
 * 셋째 맵: 여의도 한강공원.
 * 원점은 공원 한가운데의 긴 광장이다. 한강은 북쪽(-z), 여의도의 도시는 남쪽 둑 위(5.5m 높이)에 있다.
 * 마포대교가 동쪽(x = 220쯤), 서강대교가 서쪽 끝(x = -790쯤) 위를 지나간다.
 */
import type { MapBundle } from '../types'
import { places } from './places'
import { WINDOW_SPOTS } from './windows'

export const yeouido: MapBundle = {
  id: 'yeouido',
  name: '여의도 한강공원',
  note: '눈 내리는 강변의 넓은 잔디밭과 물빛광장',
  dir: 'maps/yeouido/',
  places,
  windows: WINDOW_SPOTS,
  // 공원 높이에는 차가 다니는 길이 없다(자전거 길과 주차장뿐이다). 정류장에 서 있는 버스만 있다
  busRoutes: [],
  carRoutes: [],
  roadHeight: -0.05,
  waterHeight: -9.95,
  landmark: null,
  // 마포대교 서쪽 주차장의 서쪽 가장자리. 버스의 문(오른쪽)이 서쪽의 공원을 향한다.
  busStop: { x: 158.2, z: -2, heading: 0 },
  // 처음에는 북쪽을 본다: 물빛광장 끝의 큰 트리와 그 뒤의 한강이 보인다
  startHeading: Math.PI,
  // 처음 들어오는 광장 / 강가의 큰 트리 / 유람선 터미널 광장 / 물 위의 무대 앞 / 동쪽 잔디밭 / 동쪽 끝의 둥근 길
  catHomes: [[0, 8, 11], [0, -52, 10], [-467, 26, 11], [-640, 31, 10], [493, -76, 11], [643, -59, 11]],
}
