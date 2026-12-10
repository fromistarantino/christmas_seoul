// 창문 속 풍경을 붙이는 벽의 자리. scripts/map_tools/window_spots.py가 만든다(손으로 고치지 않는다).
// 모델을 다시 만들면 이 파일도 다시 만든다. x, y, z는 창 가운데의 벽 위 자리, nx, nz는 벽에서 길 쪽으로 나오는 방향,
// kind는 장면의 종류(0 트리, 1 벽난로, 2 식탁의 가족, 3 창가의 고양이, 4 TV, 5 눈꽃 장식)다.
import type { WindowSpot } from '../../world/placeTypes'

export const WINDOW_SPOTS: WindowSpot[] = [
  { x: -30.41, y: 0.09, z: -101.51, nx: 0.791, nz: 0.612, kind: 1 },
  { x: -64.11, y: 0.09, z: -111.56, nx: -0.907, nz: -0.421, kind: 5 },
  { x: -133.40, y: 0.09, z: -24.01, nx: -0.299, nz: 0.954, kind: 2 },
  { x: 332.68, y: 1.57, z: -100.53, nx: -0.495, nz: -0.869, kind: 4 },
  { x: -275.33, y: 1.57, z: 231.58, nx: -0.897, nz: 0.442, kind: 3 },
]
