/**
 * 맵 묶음: 맵 하나를 이루는 것을 한데 모은 틀.
 * 새 맵은 이 틀을 채운 묶음 하나를 src/maps/index.ts의 목록에 더해서 만든다(docs/맵-추가-안내.md).
 *
 * 방향 약속: 북쪽 = -z, 동쪽 = +x. heading은 0이면 +z(남쪽)를 본다.
 */
import type { MapPlaces } from '../world/placeTypes'

/**
 * 걷는 구역 지도 위에 덧대는 바닥. 모델에는 없지만 코드로 놓은 것(얼음판, 경사로, 눈 언덕)을 걸을 수 있게 한다.
 * 지도를 읽은 직후에 한 번 덧댄다(world/walkArea.ts).
 */
export interface FloorPatch {
  /** 덧대는 네모 [서쪽 x, 동쪽 x, 북쪽 z, 남쪽 z] */
  rect: [number, number, number, number]
  /** 그 자리의 바닥 높이(m). null이면 그 칸은 건드리지 않는다 */
  height: (x: number, z: number) => number | null
  /**
   * true: 원래 걸을 수 없던 칸(물 위)을 걸을 수 있게 만든다. 이미 걸을 수 있는 칸은 그대로 둔다.
   * false(기본): 원래 땅이 있던 칸의 높이만 바꾼다(언덕).
   */
  open?: boolean
  /** true: 땅이 있는데 막혀 있던 칸(치운 나무의 밑동)도 걸을 수 있게 한다 */
  clear?: boolean
}

/** 스케이트장: 강가에 붙은 얼음판과, 강변의 단에서 얼음으로 내려가는 경사로 */
export interface RinkShape {
  /** 얼음판의 네모 [서쪽 x, 동쪽 x, 북쪽 z, 남쪽 z]와 얼음의 높이(m) */
  rect: [number, number, number, number]
  y: number
  /** 경사로의 네모와, 위쪽(남쪽 끝)의 높이(m). 북쪽 끝에서 얼음에 닿는다 */
  ramp: { rect: [number, number, number, number]; topY: number }
}

/** 눈썰매 언덕: 동쪽 꼭대기에서 서쪽으로 미끄러져 내려간다 */
export interface SledHillShape {
  /** 꼭대기의 평평한 자리(동쪽 x ~ 서쪽 x)와 높이(m) */
  topEast: number
  topWest: number
  height: number
  /** 비탈이 끝나는 x와, 눈 더미가 있는 x (그 사이는 평지) */
  footX: number
  pileX: number
  /** 언덕의 가운데 z와 폭의 절반(m), 둘레의 땅 높이(m) */
  z: number
  halfWidth: number
  groundY: number
  /** 언덕이 둘레의 땅에서 솟은 높이(m). 언덕 밖은 0 */
  rise: (x: number, z: number) => number
}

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
  /** 걷는 구역 지도 위에 덧대는 바닥(얼음판, 경사로, 눈 언덕) */
  floors?: FloorPatch[]
  /** 스케이트장과 눈썰매 언덕(있는 맵만) */
  rink?: RinkShape
  sledHill?: SledHillShape
  /** true면 밝고 푸른 그림이 붙은 벽(하늘이 비친 유리 건물)에도 밤에 창문 불빛을 켠다 */
  skyGlass?: boolean
  /** true면 맵을 고르는 판에 ?debug=1 일 때만 나온다(시험용) */
  debugOnly?: boolean
}
