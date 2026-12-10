// 창문 속 풍경을 붙이는 벽의 자리. scripts/map_tools/window_spots.py가 만든다(손으로 고치지 않는다).
// 모델을 다시 만들면 이 파일도 다시 만든다. x, y, z는 창 가운데의 벽 위 자리, nx, nz는 벽에서 길 쪽으로 나오는 방향,
// kind는 장면의 종류(0 트리, 1 벽난로, 2 식탁의 가족, 3 창가의 고양이, 4 TV, 5 눈꽃 장식)다.
import type { WindowSpot } from '../../world/placeTypes'

export const WINDOW_SPOTS: WindowSpot[] = [
  { x: -561.63, y: -0.67, z: 158.12, nx: 1.000, nz: 0.000, kind: 0 },
  { x: -585.63, y: -0.67, z: 157.12, nx: -1.000, nz: 0.000, kind: 4 },
]
