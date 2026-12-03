/**
 * 장면의 주요 자리: 지금 맵의 길과 상징 건물.
 * 값은 맵마다 다르므로 맵 묶음(src/maps/<맵 이름>/index.ts)에 적혀 있고, 여기서는 지금 맵의 것을 꺼내 놓는다.
 * 방향 약속: 북쪽 = -z, 동쪽 = +x.
 */
import { ACTIVE_MAP } from '../maps'

/** 가까이에서만 정밀하게 그리는 상징 건물(흥인지문)의 자리 [x, z]. 없는 맵은 null */
export const LANDMARK_POSITION = ACTIVE_MAP.landmark

/** 버스가 다니는 길 [x, z]. 차도의 가운데 선이며, 버스는 진행 방향의 오른쪽 차로로 달린다 */
export const BUS_ROUTES = ACTIVE_MAP.busRoutes
/** 승용차와 택시만 다니는 한 방향 길 [x, z] */
export const CAR_ROUTES = ACTIVE_MAP.carRoutes
/** 도로의 높이(m) */
export const ROAD_HEIGHT = ACTIVE_MAP.roadHeight

/** 정해진 씨앗으로 매번 같은 순서의 난수를 만든다(새로고침해도 배치가 같다). */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}
