/**
 * 걸어 다닐 수 있는 구역과 충돌 처리.
 *
 * 구역은 0.25m 칸으로 나눈 격자 지도다(public/models/walk.png).
 * 칸마다 '걸을 수 있는지'와 '바닥 높이'가 들어 있고, 모델을 만들 때 함께 계산해 둔 것이다.
 * 건물 안, 성벽, 차도, 큰 소품이 있는 칸은 걸을 수 없다. 차도는 횡단보도 자리만 건널 수 있다.
 *
 * 지도는 그림 파일 한 장이다: 빨강 = 바닥 높이, 초록 = 표시(1 걸을 수 있음, 2 단단한 덩어리, 4 바닥이 있음).
 * 그림으로 담으면 잘 줄어들어서, 넓은 구역도 100KB 남짓이면 된다.
 * 청계천 물가처럼 길보다 낮은 곳도 있어서, 옆 칸과 높이 차가 크면(축대) 넘어갈 수 없고 계단으로만 오르내린다.
 */

/** 걷는 구역 지도에 함께 적혀 있는 자리들 (모델을 만들 때 정한 것) */
export interface WalkMeta {
  /** 새로 놓은 계단: 사이트의 코드가 모양을 만든다 */
  stairs: {
    name: string
    topX: number
    bottomX: number
    minZ: number
    maxZ: number
    yTop: number
    yBottom: number
    landing: number
    landingMinZ: number
    /** 난간 모델에서 그리지 않을 틈 [minX, maxX, minZ, maxZ] */
    railGap: [number, number, number, number]
  }[]
  /** 횡단보도: 네 귀퉁이 [x, z] */
  crosswalks: { name: string; corners: [number, number][] }[]
  /** 모델을 나눠 담은 구역의 네모들 [minX, maxX, minZ, maxZ] */
  districts: Record<string, [number, number, number, number][]>
  /** 청계천 물길의 네모 [minX, maxX, minZ, maxZ] */
  channel: [number, number, number, number]
}

export const walkMeta: WalkMeta = { stairs: [], crosswalks: [], districts: {}, channel: [0, 0, 0, 0] }

/** 움직이는 장애물(눈사람 등)과 나무 같은 둥근 장애물 하나 */
export interface RoundObstacle {
  x: number
  z: number
  radius: number
}

interface WalkGrid {
  minX: number
  minZ: number
  cell: number
  width: number
  height: number
  /** 칸마다: 1이면 걸을 수 있다 */
  mask: Uint8Array
  /** 칸마다: 바닥 높이를 적은 수. 높이(m) = heightBase + 수 x heightStep */
  heightCode: Uint8Array
  heightBase: number
  heightStep: number
  /** 옆 칸과의 높이 차가 이보다 크면(m) 넘어갈 수 없다 */
  maxStep: number
  /** 칸마다: 1이면 바닥이 있다(걸을 수 없는 차도나 물 위도 포함. 카메라가 땅속으로 들어가지 않게 하는 데 쓴다) */
  hasGround: Uint8Array
  /** 칸마다: 1이면 건물 안이나 두꺼운 벽 (카메라가 들어가면 안 되는 곳) */
  solid: Uint8Array
  /** 걸을 수 있는 칸의 번호 목록 (아무 자리나 고를 때 쓴다) */
  openCells: Uint32Array
}

let grid: WalkGrid | null = null
/** 항상 그 자리에 있는 둥근 장애물(나무, 큰 트리) */
let fixedObstacles: RoundObstacle[] = []

/** 처음 들어오는 자리. 지도를 읽으면 실제 값으로 바뀐다. */
export const SPAWN_POINT = { x: 0, z: 0 }

/** 격자 지도를 읽어 들인다. 3D 화면을 띄우기 전에 한 번 부른다. */
export async function loadWalkArea(baseUrl: string): Promise<void> {
  const meta = await (await fetch(`${baseUrl}models/walk.json`)).json()
  // 그림의 색 값을 숫자 그대로 읽어야 하므로, 색 보정과 투명도 처리를 끄고 푼다.
  const blob = await (await fetch(`${baseUrl}models/walk.png`)).blob()
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const canvas = document.createElement('canvas')
  canvas.width = meta.width
  canvas.height = meta.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bitmap, 0, 0)
  const pixels = ctx.getImageData(0, 0, meta.width, meta.height).data
  const cells = meta.width * meta.height
  const mask = new Uint8Array(cells)
  const solid = new Uint8Array(cells)
  const hasGround = new Uint8Array(cells)
  const heightCode = new Uint8Array(cells)
  const open: number[] = []
  for (let i = 0; i < cells; i++) {
    heightCode[i] = pixels[i * 4]
    const flags = pixels[i * 4 + 1]
    mask[i] = flags & 1
    solid[i] = (flags >> 1) & 1
    hasGround[i] = (flags >> 2) & 1
    if (mask[i]) open.push(i)
  }
  grid = {
    minX: meta.minX,
    minZ: meta.minZ,
    cell: meta.cell,
    width: meta.width,
    height: meta.height,
    mask,
    heightCode,
    heightBase: meta.heightBase,
    heightStep: meta.heightStep,
    maxStep: meta.maxStep ?? 0.5,
    hasGround,
    solid,
    openCells: Uint32Array.from(open),
  }
  SPAWN_POINT.x = meta.spawn[0]
  SPAWN_POINT.z = meta.spawn[1]
  walkMeta.stairs = meta.stairs ?? []
  walkMeta.crosswalks = meta.crosswalks ?? []
  walkMeta.districts = meta.districts ?? {}
  walkMeta.channel = meta.channel ?? [0, 0, 0, 0]
}

/** 걷는 구역 지도가 덮는 네모 [minX, maxX, minZ, maxZ] */
export function walkBounds(): [number, number, number, number] {
  if (!grid) return [0, 0, 0, 0]
  return [grid.minX, grid.minX + grid.width * grid.cell, grid.minZ, grid.minZ + grid.height * grid.cell]
}

/** 나무처럼 늘 그 자리에 있는 장애물을 등록한다. */
export function setFixedObstacles(obstacles: RoundObstacle[]) {
  fixedObstacles = obstacles
}

function cellIndex(x: number, z: number): number {
  if (!grid) return -1
  const ix = Math.floor((x - grid.minX) / grid.cell)
  const iz = Math.floor((z - grid.minZ) / grid.cell)
  if (ix < 0 || iz < 0 || ix >= grid.width || iz >= grid.height) return -1
  return iz * grid.width + ix
}

/** 그 자리의 칸이 걸을 수 있는 칸인지 */
export function isWalkable(x: number, z: number): boolean {
  const i = cellIndex(x, z)
  return i >= 0 && grid!.mask[i] === 1
}

/** 그 자리가 건물 안이나 두꺼운 벽인지 (카메라가 뚫고 들어가지 않게 하는 데 쓴다) */
export function isSolid(x: number, z: number): boolean {
  const i = cellIndex(x, z)
  return i >= 0 && grid!.solid[i] === 1
}

/** 그 자리의 바닥 높이(m). 길은 0 근처, 청계천 물가는 -4.5m와 -6.5m다 */
export function groundHeight(x: number, z: number): number {
  const i = cellIndex(x, z)
  return i >= 0 ? grid!.heightBase + grid!.heightCode[i] * grid!.heightStep : 0
}

/**
 * 그 자리의 땅이 주어진 높이보다 위에 있는지 (카메라가 땅속이나 축대 속으로 들어가지 않게 하는 데 쓴다).
 * 물가에 내려가 있을 때, 머리 위의 길은 카메라에게는 벽이다.
 */
export function terrainAbove(x: number, z: number, y: number): boolean {
  const i = cellIndex(x, z)
  return i >= 0 && grid!.hasGround[i] === 1 && grid!.heightBase + grid!.heightCode[i] * grid!.heightStep > y
}

/** 점이 볼록한 네모(귀퉁이 넷, 차례대로) 안에 있는지 */
export function insideQuad(x: number, z: number, corners: readonly (readonly [number, number])[]): boolean {
  let sign = 0
  for (let i = 0; i < corners.length; i++) {
    const [ax, az] = corners[i]
    const [bx, bz] = corners[(i + 1) % corners.length]
    const cross = (bx - ax) * (z - az) - (bz - az) * (x - ax)
    if (cross !== 0) {
      if (sign !== 0 && Math.sign(cross) !== sign) return false
      sign = Math.sign(cross)
    }
  }
  return true
}

/** 소품을 세우면 안 되는 자리인지: 횡단보도, 계단, 다리처럼 지나다니는 좁은 길목 */
export function isPassage(x: number, z: number): boolean {
  for (const crosswalk of walkMeta.crosswalks) if (insideQuad(x, z, crosswalk.corners)) return true
  for (const stair of walkMeta.stairs) {
    const minX = Math.min(stair.topX + stair.landing, stair.bottomX) - 1
    const maxX = Math.max(stair.topX + stair.landing, stair.bottomX) + 1
    if (x > minX && x < maxX && z > stair.landingMinZ - 1 && z < stair.maxZ + 1) return true
  }
  return false
}

const RING = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)])

/** 반지름이 radius인 몸이 그 자리에 설 수 있는지 (가운데와 둘레 여덟 점을 모두 본다) */
function fitsGrid(x: number, z: number, radius: number): boolean {
  if (!isWalkable(x, z)) return false
  for (const [cx, cz] of RING) {
    if (!isWalkable(x + cx * radius, z + cz * radius)) return false
  }
  return true
}

function hitsObstacle(x: number, z: number, radius: number, extra?: readonly RoundObstacle[]): boolean {
  for (const o of fixedObstacles) {
    if (Math.hypot(x - o.x, z - o.z) < o.radius + radius) return true
  }
  if (extra) {
    for (const o of extra) {
      if (Math.hypot(x - o.x, z - o.z) < o.radius + radius) return true
    }
  }
  return false
}

/** 그 자리에 설 수 있는지: 격자와 둥근 장애물을 모두 본다 */
export function canStand(x: number, z: number, radius: number, extra?: readonly RoundObstacle[]): boolean {
  return fitsGrid(x, z, radius) && !hitsObstacle(x, z, radius, extra)
}

/**
 * pos에서 (dx, dz)만큼 움직이려 할 때 실제로 갈 수 있는 만큼만 움직인다.
 * 막히면 벽을 따라 미끄러지듯 한 방향으로만 움직인다. 움직였으면 true를 돌려준다.
 */
export function moveWithCollision(
  pos: { x: number; z: number },
  dx: number,
  dz: number,
  radius: number,
  extra?: readonly RoundObstacle[],
): boolean {
  // 계단은 오르내릴 수 있지만, 축대처럼 높이 차가 큰 곳은 넘어갈 수 없다.
  const here = groundHeight(pos.x, pos.z)
  const limit = grid ? grid.maxStep : 0.5
  const reachable = (x: number, z: number) =>
    Math.abs(groundHeight(x, z) - here) <= limit && canStand(x, z, radius, extra)
  if (reachable(pos.x + dx, pos.z + dz)) {
    pos.x += dx
    pos.z += dz
    return true
  }
  if (dx !== 0 && reachable(pos.x + dx, pos.z)) {
    pos.x += dx
    return true
  }
  if (dz !== 0 && reachable(pos.x, pos.z + dz)) {
    pos.z += dz
    return true
  }
  // 이미 장애물과 겹쳐 있으면(눈사람이 바로 옆에 생긴 경우 등) 빠져나오는 방향으로는 움직이게 한다.
  if (!canStand(pos.x, pos.z, radius, extra) && fitsGrid(pos.x + dx, pos.z + dz, radius)) {
    pos.x += dx
    pos.z += dz
    return true
  }
  return false
}

/**
 * 설 수 없는 자리를 가장 가까운 설 수 있는 자리로 고친다.
 * 클릭한 목적지나 눈사람 자리를 정할 때 쓴다. 찾지 못하면 false.
 */
export function snapToWalkable(pos: { x: number; z: number }, radius: number): boolean {
  if (!grid) return false
  if (canStand(pos.x, pos.z, radius)) return true
  // 둘레를 점점 넓혀 가며 찾는다(최대 12m).
  for (let r = grid.cell; r <= 12; r += grid.cell) {
    const steps = Math.max(8, Math.ceil((2 * Math.PI * r) / grid.cell))
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2
      const x = pos.x + Math.cos(a) * r
      const z = pos.z + Math.sin(a) * r
      if (canStand(x, z, radius)) {
        pos.x = x
        pos.z = z
        return true
      }
    }
  }
  return false
}

/**
 * 걸을 수 있는 칸을 띄엄띄엄 훑으며 (x, z, 바닥 높이)를 넘겨준다.
 * 가로등이나 나무를 세울 자리를 고를 때 쓴다. stride는 몇 칸마다 하나씩 볼지.
 */
export function forEachOpenCell(stride: number, visit: (x: number, z: number, height: number) => void) {
  if (!grid) return
  for (let iz = 0; iz < grid.height; iz += stride) {
    for (let ix = 0; ix < grid.width; ix += stride) {
      const i = iz * grid.width + ix
      if (grid.mask[i] !== 1) continue
      visit(grid.minX + (ix + 0.5) * grid.cell, grid.minZ + (iz + 0.5) * grid.cell, grid.heightBase + grid.heightCode[i] * grid.heightStep)
    }
  }
}

/** 그 자리에서 사방 radius 안이 모두 걸을 수 있는 칸인지 (격자만 본다) */
export function isOpenAround(x: number, z: number, radius: number): boolean {
  return fitsGrid(x, z, radius)
}

/** 걸을 수 있는 아무 자리나 하나 고른다. */
export function randomWalkablePoint(radius: number): { x: number; z: number } {
  if (!grid || grid.openCells.length === 0) return { x: SPAWN_POINT.x, z: SPAWN_POINT.z }
  for (let tries = 0; tries < 40; tries++) {
    const i = grid.openCells[Math.floor(Math.random() * grid.openCells.length)]
    const x = grid.minX + ((i % grid.width) + 0.5) * grid.cell
    const z = grid.minZ + (Math.floor(i / grid.width) + 0.5) * grid.cell
    if (canStand(x, z, radius)) return { x, z }
  }
  return { x: SPAWN_POINT.x, z: SPAWN_POINT.z }
}
