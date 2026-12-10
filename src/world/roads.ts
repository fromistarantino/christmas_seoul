/**
 * 눈을 치운 차도가 어디인지(코드에서 물어볼 때 쓰는 쪽).
 * 도로 지도(road.png)를 읽어 화면에 쓰는 일은 scene/roadMap.ts가 하고, 읽은 칸 값을 여기에 넘겨 준다.
 */

/** walk.json의 road 항목: 도로 지도(road.png)의 자리와 값의 뜻 */
export interface RoadMeta {
  minX: number
  minZ: number
  /** 한 칸의 크기(m) */
  cell: number
  width: number
  height: number
  /** 빨강 값이 담는 거리의 범위(m): 128이 차도 가장자리, 255가 range m 안쪽, 1이 range m 바깥 */
  range: number
  /** 초록 값이 담는 높이: y = heightBase + 값 x heightStep */
  heightBase: number
  heightStep: number
}

let meta: RoadMeta | null = null
/** 칸마다 두 값: 가장자리에서의 거리, 차도 바닥의 높이 */
let cells: Uint8Array | null = null

export function setRoadCells(roadMeta: RoadMeta, data: Uint8Array) {
  meta = roadMeta
  cells = data
}

/**
 * 이 자리가 눈을 치운 차도 위인지. 높이(y)를 주면 그 차도의 바닥 높이 근처일 때만 그렇다고 한다(육교 위는 차도가 아니다).
 * 발자국처럼 '눈 위에서만 생기는 것'을 차도에서 빼는 데 쓴다.
 */
export function isOnRoad(x: number, z: number, y?: number): boolean {
  if (!meta || !cells) return false
  const cx = Math.floor((x - meta.minX) / meta.cell)
  const cz = Math.floor((z - meta.minZ) / meta.cell)
  if (cx < 0 || cz < 0 || cx >= meta.width || cz >= meta.height) return false
  const i = (cz * meta.width + cx) * 2
  // 가장자리에서 0.3m쯤 들어온 곳부터 차도로 본다(가장자리에는 밀려난 눈이 있다).
  if (cells[i] < 128 + (0.3 / meta.range) * 127) return false
  if (y !== undefined && Math.abs(y - (meta.heightBase + cells[i + 1] * meta.heightStep)) > 0.6) return false
  return true
}
