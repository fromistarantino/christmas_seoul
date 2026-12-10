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
import { ACTIVE_MAP, mapFile } from '../maps'
import type { RoadMeta } from './roads'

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
  /** 처음부터 받는 구역의 이름 (입장하는 자리가 있는 곳) */
  home: string
  /** 걷는 구역을 감싼 네모 [minX, maxX, minZ, maxZ] */
  land: [number, number, number, number]
  /**
   * 에셋의 땅 전체를 감싼 네모 [minX, maxX, minZ, maxZ]. 바깥 눈밭과 물이 이 범위를 기준으로 깔린다.
   * 에셋이 걷는 구역보다 훨씬 넓은 맵(한강처럼 건너편까지 보이는 곳)에서만 land와 다르다
   */
  outer: [number, number, number, number]
  /** 모델 밑에 까는 눈밭 판의 네모들 [minX, maxX, minZ, maxZ]. 물길 자리만 비어 있다 */
  under: [number, number, number, number][]
  /** 제설한 도로 지도(road.png)의 정보. 차도가 없는 맵에는 없다 (scene/roadMap.ts가 읽는다) */
  road?: RoadMeta
}

export const walkMeta: WalkMeta = { stairs: [], crosswalks: [], districts: {}, channel: [0, 0, 0, 0], home: '', land: [0, 0, 0, 0], outer: [0, 0, 0, 0], under: [] }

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
  heightCode: Uint16Array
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
  /**
   * 칸마다: 가장 가까운 '막힌 칸'까지의 거리. 3이 한 칸(대각선은 4)이고, 255에서 멈춘다.
   * 막힌 칸은 걸을 수 없는 칸과 나무·소품 같은 고정 장애물이 차지한 칸이다.
   * 몸이 그 자리에 들어가는지를 둘레의 점 몇 개가 아니라 이 거리로 판단한다.
   */
  clearance: Uint8Array
}

let grid: WalkGrid | null = null
/** 항상 그 자리에 있는 둥근 장애물(나무, 큰 트리) */
let fixedObstacles: RoundObstacle[] = []

/** 처음 들어오는 자리와 그때 바라보는 방향. 자리는 지도를 읽으면 실제 값으로 바뀐다. */
export const SPAWN_POINT = { x: 0, z: 0, heading: ACTIVE_MAP.startHeading }

/** 격자 지도를 읽어 들인다. 3D 화면을 띄우기 전에 한 번 부른다. */
export async function loadWalkArea(): Promise<void> {
  const meta = await (await fetch(mapFile('walk.json'))).json()
  // 그림의 색 값을 숫자 그대로 읽어야 하므로, 색 보정과 투명도 처리를 끄고 푼다.
  const blob = await (await fetch(mapFile('walk.png'))).blob()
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
  const heightCode = new Uint16Array(cells)
  let openCount = 0
  for (let i = 0; i < cells; i++) {
    // 높이는 빨강(아래 8비트)과 파랑(위 8비트)에 나뉘어 있다. 언덕이 있어서 255를 넘는다.
    heightCode[i] = pixels[i * 4] | (pixels[i * 4 + 2] << 8)
    const flags = pixels[i * 4 + 1]
    mask[i] = flags & 1
    solid[i] = (flags >> 1) & 1
    hasGround[i] = (flags >> 2) & 1
  }
  // 코드로 놓은 바닥(얼음판, 경사로, 눈 언덕)을 덧댄다.
  for (const floor of ACTIVE_MAP.floors ?? []) {
    const [west, east, north, south] = floor.rect
    const ix0 = Math.max(Math.floor((west - meta.minX) / meta.cell), 0)
    const ix1 = Math.min(Math.ceil((east - meta.minX) / meta.cell), meta.width)
    const iz0 = Math.max(Math.floor((north - meta.minZ) / meta.cell), 0)
    const iz1 = Math.min(Math.ceil((south - meta.minZ) / meta.cell), meta.height)
    for (let iz = iz0; iz < iz1; iz++) {
      for (let ix = ix0; ix < ix1; ix++) {
        const i = iz * meta.width + ix
        // 물 위에 여는 바닥은 원래 걸을 수 있던 칸(강변의 단)을 건드리지 않고, 언덕은 땅이 있는 칸만 높인다.
        if (floor.open ? mask[i] === 1 : hasGround[i] === 0) continue
        const h = floor.height(meta.minX + (ix + 0.5) * meta.cell, meta.minZ + (iz + 0.5) * meta.cell)
        if (h === null) continue
        heightCode[i] = Math.max(Math.round((h - meta.heightBase) / meta.heightStep), 0)
        if (floor.open || floor.clear) {
          mask[i] = 1
          hasGround[i] = 1
        }
      }
    }
  }
  for (let i = 0; i < cells; i++) openCount += mask[i]
  const openCells = new Uint32Array(openCount)
  for (let i = 0, n = 0; i < cells; i++) if (mask[i]) openCells[n++] = i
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
    openCells,
    clearance: new Uint8Array(cells),
  }
  rebuildClearance()
  SPAWN_POINT.x = meta.spawn[0]
  SPAWN_POINT.z = meta.spawn[1]
  walkMeta.stairs = meta.stairs ?? []
  walkMeta.crosswalks = meta.crosswalks ?? []
  walkMeta.districts = meta.districts ?? {}
  walkMeta.channel = meta.channel ?? [0, 0, 0, 0]
  walkMeta.home = meta.home ?? Object.keys(walkMeta.districts)[0] ?? ''
  walkMeta.land = meta.land ?? walkBounds()
  walkMeta.outer = meta.outer ?? walkMeta.land
  walkMeta.under = meta.under ?? []
  walkMeta.road = meta.road
}

/** 걷는 구역 지도가 덮는 네모 [minX, maxX, minZ, maxZ] */
export function walkBounds(): [number, number, number, number] {
  if (!grid) return [0, 0, 0, 0]
  return [grid.minX, grid.minX + grid.width * grid.cell, grid.minZ, grid.minZ + grid.height * grid.cell]
}

/** 나무처럼 늘 그 자리에 있는 장애물을 등록한다. */
export function setFixedObstacles(obstacles: RoundObstacle[]) {
  fixedObstacles = obstacles
  rebuildClearance()
}

/**
 * '막힌 칸까지의 거리' 지도를 다시 만든다. 지도를 읽었을 때와 고정 장애물이 바뀌었을 때 부른다.
 * 왼쪽 위에서 한 번, 오른쪽 아래에서 한 번 훑으며 이웃 칸의 거리에 한 칸씩 더해 가는 방법이다.
 */
function rebuildClearance() {
  if (!grid) return
  const { width, height, cell, mask, clearance, minX, minZ } = grid
  for (let i = 0; i < clearance.length; i++) clearance[i] = mask[i] === 1 ? 255 : 0
  // 고정 장애물이 차지한 칸도 막힌 칸이다.
  for (const o of fixedObstacles) {
    const reach = Math.max(o.radius - cell * 0.5, cell * 0.5)
    const x0 = Math.max(Math.floor((o.x - reach - minX) / cell), 0)
    const x1 = Math.min(Math.floor((o.x + reach - minX) / cell), width - 1)
    const z0 = Math.max(Math.floor((o.z - reach - minZ) / cell), 0)
    const z1 = Math.min(Math.floor((o.z + reach - minZ) / cell), height - 1)
    for (let iz = z0; iz <= z1; iz++) {
      for (let ix = x0; ix <= x1; ix++) {
        const cx = minX + (ix + 0.5) * cell
        const cz = minZ + (iz + 0.5) * cell
        if (Math.hypot(cx - o.x, cz - o.z) <= reach) clearance[iz * width + ix] = 0
      }
    }
  }
  // 지도의 가장자리 밖은 막힌 곳으로 본다.
  for (let ix = 0; ix < width; ix++) {
    clearance[ix] = Math.min(clearance[ix], 3)
    clearance[(height - 1) * width + ix] = Math.min(clearance[(height - 1) * width + ix], 3)
  }
  for (let iz = 0; iz < height; iz++) {
    clearance[iz * width] = Math.min(clearance[iz * width], 3)
    clearance[iz * width + width - 1] = Math.min(clearance[iz * width + width - 1], 3)
  }
  for (let iz = 0; iz < height; iz++) {
    for (let ix = 0; ix < width; ix++) {
      const i = iz * width + ix
      let d = clearance[i]
      if (d === 0) continue
      if (ix > 0) d = Math.min(d, clearance[i - 1] + 3)
      if (iz > 0) {
        d = Math.min(d, clearance[i - width] + 3)
        if (ix > 0) d = Math.min(d, clearance[i - width - 1] + 4)
        if (ix < width - 1) d = Math.min(d, clearance[i - width + 1] + 4)
      }
      clearance[i] = d
    }
  }
  for (let iz = height - 1; iz >= 0; iz--) {
    for (let ix = width - 1; ix >= 0; ix--) {
      const i = iz * width + ix
      let d = clearance[i]
      if (d === 0) continue
      if (ix < width - 1) d = Math.min(d, clearance[i + 1] + 3)
      if (iz < height - 1) {
        d = Math.min(d, clearance[i + width] + 3)
        if (ix < width - 1) d = Math.min(d, clearance[i + width + 1] + 4)
        if (ix > 0) d = Math.min(d, clearance[i + width - 1] + 4)
      }
      clearance[i] = d
    }
  }
}

/**
 * 그 자리에서 가장 가까운 막힌 칸의 가장자리까지의 거리(m). 막힌 칸 안이면 0보다 작다.
 * 칸 가운데의 값들을 부드럽게 이어서 읽으므로, 칸의 경계에서 값이 뚝 끊기지 않는다.
 */
function clearanceAt(x: number, z: number): number {
  if (!grid) return -1
  const fx = (x - grid.minX) / grid.cell - 0.5
  const fz = (z - grid.minZ) / grid.cell - 0.5
  const ix = Math.floor(fx)
  const iz = Math.floor(fz)
  if (ix < 0 || iz < 0 || ix >= grid.width - 1 || iz >= grid.height - 1) return -1
  const tx = fx - ix
  const tz = fz - iz
  const i = iz * grid.width + ix
  const c = grid.clearance
  const top = c[i] + (c[i + 1] - c[i]) * tx
  const bottom = c[i + grid.width] + (c[i + grid.width + 1] - c[i + grid.width]) * tx
  return ((top + (bottom - top) * tz) / 3 - 0.5) * grid.cell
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

/** 새로 놓은 계단 위인지: 자전거는 계단을 오르내릴 수 없다 */
export function isOnStairs(x: number, z: number): boolean {
  for (const stair of walkMeta.stairs) {
    const minX = Math.min(stair.topX, stair.bottomX)
    const maxX = Math.max(stair.topX, stair.bottomX)
    if (x > minX && x < maxX && z > stair.minZ && z < stair.maxZ) return true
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

/** 움직이는 장애물(눈사람)과 겹치는지 */
function hitsExtra(x: number, z: number, radius: number, extra?: readonly RoundObstacle[]): boolean {
  if (extra) {
    for (const o of extra) {
      if (Math.hypot(x - o.x, z - o.z) < o.radius + radius) return true
    }
  }
  return false
}

/** 그 자리에 설 수 있는지: 걷는 구역, 고정 장애물, 움직이는 장애물을 모두 본다 */
export function canStand(x: number, z: number, radius: number, extra?: readonly RoundObstacle[]): boolean {
  return isWalkable(x, z) && clearanceAt(x, z) >= radius - 0.01 && !hitsExtra(x, z, radius, extra)
}

/** 마지막으로 완전히 막혔을 때의 이유 (원인을 찾을 때 화면에 보여 준다. ?debug=1) */
export type BlockReason = 'edge' | 'prop' | 'step' | 'snowman' | 'server' | 'stairs'
const lastBlock = { reason: null as BlockReason | null, atMs: 0 }

/** 방금 moveWithCollision이 실패한 이유 (NPC와 고양이도 같은 함수를 쓰므로, 내 캐릭터의 것만 따로 적는다) */
let moveBlock: BlockReason = 'edge'

export function lastMoveBlock(): BlockReason {
  return moveBlock
}

export function noteBlock(reason: BlockReason) {
  lastBlock.reason = reason
  lastBlock.atMs = performance.now()
}

export function getLastBlock(): { reason: BlockReason | null; atMs: number } {
  return lastBlock
}

/** 그 자리로 갈 수 없는 이유를 짚는다. */
function whyBlocked(x: number, z: number, here: number, limit: number, radius: number, extra?: readonly RoundObstacle[]): BlockReason {
  if (Math.abs(groundHeight(x, z) - here) > limit) return 'step'
  if (hitsExtra(x, z, radius, extra)) return 'snowman'
  if (fitsGrid(x, z, radius)) return 'prop'
  return 'edge'
}

/** 막혔을 때 비켜 가 볼 각도(라디안)들: 가려던 방향에서 조금씩 틀어 본다 */
const SLIDE_ANGLES = [15, 30, 45, 60, 75].map((degrees) => (degrees * Math.PI) / 180)

/**
 * pos에서 (dx, dz)만큼 움직이려 할 때 실제로 갈 수 있는 만큼만 움직인다.
 * 막히면 가려던 방향에서 조금씩 틀어 보며, 벽이나 소품을 따라 미끄러지듯 나아간다.
 * (벽이 어느 쪽으로 기울어 있든, 소품이 둥글든 같은 방식으로 비켜 간다.)
 * 정면으로 부딪혔을 때만 선다. 움직였으면 true를 돌려준다.
 */
export function moveWithCollision(
  pos: { x: number; z: number },
  dx: number,
  dz: number,
  radius: number,
  extra?: readonly RoundObstacle[],
): boolean {
  const length = Math.hypot(dx, dz)
  if (length === 0) return false
  // 한 번에 멀리 가면(달리기, 자전거) 얇은 벽을 건너뛸 수 있으므로 짧게 나누어 간다.
  if (length > 0.12) {
    const parts = Math.ceil(length / 0.12)
    let moved = false
    for (let i = 0; i < parts; i++) {
      if (!moveWithCollision(pos, dx / parts, dz / parts, radius, extra)) break
      moved = true
    }
    return moved
  }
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
  // 이미 막힌 곳과 겹쳐 있으면(눈사람이 바로 옆에 생긴 경우 등) 빠져나오는 방향으로는 움직이게 한다.
  if (!canStand(pos.x, pos.z, radius, extra)) {
    const nx = pos.x + dx
    const nz = pos.z + dz
    const escaping = clearanceAt(nx, nz) > clearanceAt(pos.x, pos.z) || hitsExtra(pos.x, pos.z, radius, extra)
    if (escaping && isWalkable(nx, nz) && Math.abs(groundHeight(nx, nz) - here) <= limit) {
      pos.x = nx
      pos.z = nz
      return true
    }
  }
  // 가려던 방향에서 조금씩 틀어 본다. 많이 틀수록 느려져서, 벽에 비스듬히 닿으면 벽을 따라 흐른다.
  for (const angle of SLIDE_ANGLES) {
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    for (const side of [1, -1]) {
      const sx = (dx * cos - dz * sin * side) * cos
      const sz = (dz * cos + dx * sin * side) * cos
      if (reachable(pos.x + sx, pos.z + sz)) {
        pos.x += sx
        pos.z += sz
        return true
      }
    }
  }
  moveBlock = whyBlocked(pos.x + dx, pos.z + dz, here, limit, radius, extra)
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

/** 걸을 수 있는 곳의 넓이(m2). 가로등이나 장식을 몇 개 놓을지 정할 때 쓴다 */
export function walkableArea(): number {
  return grid ? grid.openCells.length * grid.cell * grid.cell : 0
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

/**
 * (cx, cz)에서 nearest~farthest(m) 떨어진 곳 가운데 걸을 수 있는 자리를 하나 고른다. 못 찾으면 null.
 * 맵이 넓어서, 아무 자리나 고르면 너무 먼 곳이 뽑힌다. 사람 둘레에서 고를 때 쓴다.
 */
export function randomWalkablePointNear(
  cx: number,
  cz: number,
  nearest: number,
  farthest: number,
  radius: number,
): { x: number; z: number } | null {
  for (let tries = 0; tries < 40; tries++) {
    const angle = Math.random() * Math.PI * 2
    // 넓이에 고르게 퍼지도록 거리의 제곱을 고르게 뽑는다
    const distance = Math.sqrt(nearest * nearest + Math.random() * (farthest * farthest - nearest * nearest))
    const x = cx + Math.cos(angle) * distance
    const z = cz + Math.sin(angle) * distance
    if (canStand(x, z, radius)) return { x, z }
  }
  return null
}

// ---------- 길 찾기 (클릭해서 갈 때) ----------

/** 두 점 사이를 걸어서 곧장 갈 수 있는지: 조금씩 나아가며 설 수 있는지와 높이 차를 본다 */
export function clearLine(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  radius: number,
  extra?: readonly RoundObstacle[],
): boolean {
  const limit = grid ? grid.maxStep : 0.5
  const length = Math.hypot(bx - ax, bz - az)
  const parts = Math.max(Math.ceil(length / 0.15), 1)
  let before = groundHeight(ax, az)
  for (let i = 1; i <= parts; i++) {
    const x = ax + ((bx - ax) * i) / parts
    const z = az + ((bz - az) * i) / parts
    const h = groundHeight(x, z)
    if (Math.abs(h - before) > limit || !canStand(x, z, radius, extra)) return false
    before = h
  }
  return true
}

/**
 * 길을 찾을 때는 몸을 이만큼(m) 더 크게 본다. 몸이 겨우 끼는 틈으로는 길을 내지 않아서,
 * 찾은 길을 따라 걸을 때 벽에 스치며 서는 일이 없다.
 */
export const PATH_MARGIN = 0.07
/** 길을 찾을 때 한 번에 살펴보는 자리의 수. 이보다 먼 길은 찾지 않는다(약 100m 둘레) */
const PATH_SEARCH_LIMIT = 40000
const NEIGHBORS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
] as const

/**
 * from에서 to까지 장애물을 돌아가는 길을 찾는다. 거쳐 갈 점들을 차례대로 돌려준다(마지막이 to).
 * 0.5m 간격의 자리들을 이어 가장 짧은 길을 찾은 다음(A* 방법), 곧게 갈 수 있는 구간은 곧게 편다.
 * 끝까지 가는 길이 없거나 너무 멀면, 목적지에 가장 가까이 갈 수 있는 자리까지의 길을 돌려준다.
 * 조금도 다가갈 수 없으면 null.
 */
export function findPath(
  from: { x: number; z: number },
  to: { x: number; z: number },
  radius: number,
  extra?: readonly RoundObstacle[],
): { x: number; z: number }[] | null {
  if (!grid) return null
  const wide = radius + PATH_MARGIN
  if (clearLine(from.x, from.z, to.x, to.z, wide, extra)) return [{ x: to.x, z: to.z }]
  const g = grid
  const step = g.cell * 2
  const columns = Math.ceil(g.width / 2) + 1
  const nodeX = (id: number) => g.minX + (id % columns) * step
  const nodeZ = (id: number) => g.minZ + Math.floor(id / columns) * step
  const limit = g.maxStep
  /** 이웃한 두 자리 사이를 걸어서 건널 수 있는지 */
  const linked = (ax: number, az: number, bx: number, bz: number) => {
    const mx = (ax + bx) / 2
    const mz = (az + bz) / 2
    const ha = groundHeight(ax, az)
    const hm = groundHeight(mx, mz)
    return (
      Math.abs(hm - ha) <= limit &&
      Math.abs(groundHeight(bx, bz) - hm) <= limit &&
      canStand(mx, mz, wide, extra) &&
      canStand(bx, bz, wide, extra)
    )
  }
  /** 한 점의 둘레에 있는 자리들 가운데, 그 점과 곧게 이어지는 것들 */
  const around = (p: { x: number; z: number }) => {
    const cx = Math.round((p.x - g.minX) / step)
    const cz = Math.round((p.z - g.minZ) / step)
    const found: number[] = []
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const lx = cx + dx
        const lz = cz + dz
        if (lx < 0 || lz < 0 || lx >= columns) continue
        const id = lz * columns + lx
        // 서 있는 자리와 목적지는 벽에 붙어 있을 수 있으므로, 여기서는 몸의 실제 크기로 본다.
        if (canStand(nodeX(id), nodeZ(id), wide, extra) && clearLine(p.x, p.z, nodeX(id), nodeZ(id), radius, extra)) found.push(id)
      }
    }
    return found
  }
  const starts = around(from)
  const ends = new Set(around(to))
  if (starts.length === 0 || ends.size === 0) return null

  // 가장 유망한 자리부터 꺼내는 더미(작은 값이 위로 오는 나무 모양의 목록)
  const heapId: number[] = []
  const heapScore: number[] = []
  const push = (id: number, score: number) => {
    let i = heapId.length
    heapId.push(id)
    heapScore.push(score)
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (heapScore[parent] <= score) break
      heapId[i] = heapId[parent]
      heapScore[i] = heapScore[parent]
      i = parent
    }
    heapId[i] = id
    heapScore[i] = score
  }
  const pop = () => {
    const top = heapId[0]
    const lastId = heapId.pop()!
    const lastScore = heapScore.pop()!
    const size = heapId.length
    if (size > 0) {
      let i = 0
      for (;;) {
        let child = i * 2 + 1
        if (child >= size) break
        if (child + 1 < size && heapScore[child + 1] < heapScore[child]) child++
        if (heapScore[child] >= lastScore) break
        heapId[i] = heapId[child]
        heapScore[i] = heapScore[child]
        i = child
      }
      heapId[i] = lastId
      heapScore[i] = lastScore
    }
    return top
  }
  const cost = new Map<number, number>()
  const cameFrom = new Map<number, number>()
  const done = new Set<number>()
  const guess = (id: number) => Math.hypot(nodeX(id) - to.x, nodeZ(id) - to.z)
  for (const id of starts) {
    cost.set(id, Math.hypot(nodeX(id) - from.x, nodeZ(id) - from.z))
    push(id, cost.get(id)! + guess(id))
  }
  let reached = -1
  /** 지금까지 본 자리 가운데 목적지에 가장 가까운 곳 */
  let nearest = -1
  let nearestGuess = Infinity
  for (let looked = 0; heapId.length > 0 && looked < PATH_SEARCH_LIMIT; looked++) {
    const id = pop()
    if (done.has(id)) continue
    done.add(id)
    if (ends.has(id)) {
      reached = id
      break
    }
    const left = guess(id)
    if (left < nearestGuess) {
      nearestGuess = left
      nearest = id
    }
    const x = nodeX(id)
    const z = nodeZ(id)
    const lx = id % columns
    const base = cost.get(id)!
    for (const [dx, dz, length] of NEIGHBORS) {
      if (lx + dx < 0 || lx + dx >= columns) continue
      const next = id + dz * columns + dx
      if (next < 0 || done.has(next)) continue
      const nx = x + dx * step
      const nz = z + dz * step
      if (!linked(x, z, nx, nz)) continue
      // 모퉁이를 대각선으로 가로지르지 않는다.
      if (dx !== 0 && dz !== 0 && (!linked(x, z, nx, z) || !linked(x, z, x, nz))) continue
      const total = base + length * step
      if (total < (cost.get(next) ?? Infinity)) {
        cost.set(next, total)
        cameFrom.set(next, id)
        push(next, total + guess(next))
      }
    }
  }
  const points: { x: number; z: number }[] = []
  if (reached >= 0) points.push({ x: to.x, z: to.z })
  else if (nearest >= 0 && nearestGuess < Math.hypot(to.x - from.x, to.z - from.z) - 1) reached = nearest
  else return null
  for (let id: number | undefined = reached; id !== undefined; id = cameFrom.get(id)) points.push({ x: nodeX(id), z: nodeZ(id) })
  points.push({ x: from.x, z: from.z })
  points.reverse()
  // 곧게 갈 수 있는 구간은 사이의 점을 건너뛴다.
  const path: { x: number; z: number }[] = []
  let at = 0
  while (at < points.length - 1) {
    let far = at + 1
    for (let j = points.length - 1; j > at + 1; j--) {
      if (clearLine(points[at].x, points[at].z, points[j].x, points[j].z, wide, extra)) {
        far = j
        break
      }
    }
    path.push(points[far])
    at = far
  }
  return path
}
