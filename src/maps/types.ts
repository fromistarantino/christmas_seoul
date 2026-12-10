/**
 * 맵 묶음: 맵 하나를 이루는 것을 한데 모은 틀.
 * 새 맵은 이 틀을 채운 묶음 하나를 src/maps/index.ts의 목록에 더해서 만든다(docs/맵-추가-안내.md).
 *
 * 방향 약속: 북쪽 = -z, 동쪽 = +x. heading은 0이면 +z(남쪽)를 본다.
 */
import type { MapPlaces, WindowSpot } from '../world/placeTypes'

export interface MapBundle {
  /** 맵의 이름표. 영어 소문자, 숫자, 붙임표만 쓴다. 주소(?map=이름표)와 서버의 방을 가르는 데 쓴다 */
  id: string
  /** 맵을 고르는 판에 나오는 이름과 한 줄 설명 */
  name: string
  note: string
  /**
   * 이 맵의 파일이 든 폴더(public 안, 끝에 /). 다음 파일이 들어 있어야 한다:
   * city-base.glb, city-district-<구역>.glb들, walk.json, walk.png, trees.json, lights.json
   * (모두 scripts/build_model.py가 만든다)
   */
  dir: string
  /** 머무는 자리(트리, 모닥불, 포장마차, 벤치 등)의 목록 */
  places: MapPlaces
  /**
   * 버스가 다니는 길 [x, z]. 차도의 가운데 선이며, 양쪽 방향으로 오른쪽 차로를 달린다.
   * 택시와 승용차도 이 길의 안쪽 차로를 함께 쓴다. 없으면 빈 목록
   */
  busRoutes: [number, number][][]
  /** 승용차와 택시만 다니는 한 방향 길 [x, z]. 적힌 순서대로 달린다. 없으면 빈 목록 */
  carRoutes: [number, number][][]
  /** 차가 달리는 도로의 높이(m) */
  roadHeight: number
  /** 물의 높이(m). 물이 없는 맵은 null */
  waterHeight: number | null
  /**
   * 가까이에서만 정밀하게 그리는 상징 건물의 자리 [x, z] (city-base.glb 안의 'gate' 묶음).
   * 그런 건물이 없는 맵은 null
   */
  landmark: [number, number] | null
  /**
   * 버스 정류장: 서 있는 버스의 한가운데와, 버스의 앞이 보는 방향.
   * 버스는 차도 위(걷지 못하는 곳)에 세우고, 문이 있는 오른쪽이 보도를 향하게 한다.
   * 다른 맵에서 버스를 타고 오면 이 버스의 문 앞에서 시작한다.
   */
  busStop: { x: number; z: number; heading: number }
  /** 처음 들어왔을 때 캐릭터가 바라보는 방향 (그 맵의 상징이 보이는 쪽) */
  startHeading: number
  /** 폭이 좁아서 가로등이나 장식을 세우면 안 되는 곳(걷는 다리 등) [서쪽 x, 동쪽 x, 북쪽 z, 남쪽 z] */
  keepClear?: [number, number, number, number][]
  /** 고양이가 사는 곳 [구역 가운데 x, z, 돌아다니는 반지름]. 적지 않으면 앞쪽 모닥불 다섯 곳의 둘레에 산다 */
  catHomes?: [number, number, number][]
  /** 창문 속 풍경을 붙이는 벽의 자리(그 맵의 windows.ts). 적지 않으면 없다 */
  windows?: WindowSpot[]
  /** true면 밝고 푸른 그림이 붙은 벽(하늘이 비친 유리 건물)에도 밤에 창문 불빛을 켠다 */
  skyGlass?: boolean
  /** true면 맵을 고르는 판에 ?debug=1 일 때만 나온다(시험용) */
  debugOnly?: boolean
}
