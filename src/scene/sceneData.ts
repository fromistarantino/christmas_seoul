/**
 * 3D 화면을 띄우기 전에 준비하는 자료.
 *  - 읽어 오는 것: 걷는 구역 지도, 모델에 있던 나무 자리와 가로등 불빛 자리
 *  - 여기서 정하는 것: 더 세울 가로등과 나무의 자리 (걷는 구역 지도를 보고 고른다)
 */
import {
  forEachOpenCell,
  isOpenAround,
  loadWalkArea,
  setFixedObstacles,
  snapToWalkable,
  SPAWN_POINT,
  type RoundObstacle,
} from '../world/walkArea'
import { seededRandom, TREE_POSITION } from './layout'
import { drawWarmMap, LAMP_COLOR, type WarmSource } from './warmLight'

export interface TreeSpot {
  x: number
  y: number
  z: number
  height: number
  radius: number
}

export interface LightSpot {
  x: number
  y: number
  z: number
}

export interface LampPost {
  x: number
  /** 기둥이 선 바닥의 높이 */
  y: number
  z: number
}

/** 새로 세우는 가로등의 높이(m) */
export const LAMP_POST_HEIGHT = 4.2

export const sceneData = {
  trees: [] as TreeSpot[],
  lights: [] as LightSpot[],
  lampPosts: [] as LampPost[],
  /** 따뜻한 빛 지도에 그릴 빛의 자리. 거점(포장마차, 가게 문 등)이 생기면 여기에 더한다 */
  warmSources: [] as WarmSource[],
}

/** 빛의 자리가 바뀌었을 때 따뜻한 빛 지도를 다시 그린다. */
export function refreshWarmMap() {
  drawWarmMap(sceneData.warmSources)
}

/** 후보들 중에서 서로 minGap 넘게 떨어진 것만 차례로 고른다. */
function pickSpaced<T extends { x: number; z: number }>(
  candidates: T[],
  minGap: number,
  limit: number,
  taken: { x: number; z: number }[],
): T[] {
  const picked: T[] = []
  for (const c of candidates) {
    if (picked.length >= limit) break
    let ok = true
    for (const t of taken) {
      if (Math.hypot(c.x - t.x, c.z - t.z) < minGap) {
        ok = false
        break
      }
    }
    if (ok) {
      picked.push(c)
      taken.push(c)
    }
  }
  return picked
}

function shuffle<T>(list: T[], rand: () => number): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

export async function loadSceneData(): Promise<void> {
  const base = import.meta.env.BASE_URL
  const [trees, lights] = await Promise.all([
    fetch(`${base}models/trees.json`).then((r) => r.json()) as Promise<number[][]>,
    fetch(`${base}models/lights.json`).then((r) => r.json()) as Promise<number[][]>,
    loadWalkArea(base),
  ])
  sceneData.trees = trees.map(([x, y, z, height, radius]) => ({ x, y, z, height, radius }))
  sceneData.lights = lights.map(([x, y, z]) => ({ x, y, z }))

  // 테스트용: 주소에 ?spawn=x,z 를 붙이면 그 근처에서 시작한다.
  const spawnParam = new URLSearchParams(window.location.search).get('spawn')
  if (spawnParam) {
    const [sx, sz] = spawnParam.split(',').map(Number)
    const spot = { x: sx, z: sz }
    if (Number.isFinite(sx) && Number.isFinite(sz) && snapToWalkable(spot, 0.5)) {
      SPAWN_POINT.x = spot.x
      SPAWN_POINT.z = spot.z
    }
  }

  const rand = seededRandom(1224)
  const tree = { x: TREE_POSITION[0], z: TREE_POSITION[1] }

  // 가로등: 길 가장자리(벽이나 경계에서 1~2m 떨어진 곳)를 따라 13m쯤마다 하나씩 세운다.
  const lampCandidates: LampPost[] = []
  forEachOpenCell(4, (x, z, y) => {
    if (isOpenAround(x, z, 0.9) && !isOpenAround(x, z, 2.2)) lampCandidates.push({ x, y, z })
  })
  const lampTaken = [
    ...sceneData.lights.filter((l) => l.y < 8),
    { x: tree.x, z: tree.z },
    { x: SPAWN_POINT.x, z: SPAWN_POINT.z },
  ]
  sceneData.lampPosts = pickSpaced(shuffle(lampCandidates, rand), 13, 60, lampTaken)
  for (const post of sceneData.lampPosts) {
    sceneData.lights.push({ x: post.x, y: post.y + LAMP_POST_HEIGHT, z: post.z })
  }

  // 나무: 잔디(포장 바닥보다 한 턱 높은 곳)의 넓은 자리에 더 심는다.
  const treeCandidates: TreeSpot[] = []
  forEachOpenCell(6, (x, z, y) => {
    if (y >= 0.15 && isOpenAround(x, z, 2.5)) {
      treeCandidates.push({ x, y, z, height: 5.5 + rand() * 3.5, radius: 1.8 + rand() * 1.0 })
    }
  })
  const treeTaken = [
    ...sceneData.trees,
    ...sceneData.lampPosts,
    { x: SPAWN_POINT.x, z: SPAWN_POINT.z },
    // 큰 트리 둘레는 넉넉히 비워 둔다
    { x: tree.x, z: tree.z }, { x: tree.x + 5, z: tree.z }, { x: tree.x - 5, z: tree.z },
    { x: tree.x, z: tree.z + 5 }, { x: tree.x, z: tree.z - 5 },
  ]
  sceneData.trees.push(...pickSpaced(shuffle(treeCandidates, rand), 9, 34, treeTaken))

  // 나무 줄기, 가로등 기둥, 큰 크리스마스 트리는 통과할 수 없다.
  const obstacles: RoundObstacle[] = sceneData.trees.map((t) => ({ x: t.x, z: t.z, radius: 0.35 }))
  for (const post of sceneData.lampPosts) obstacles.push({ x: post.x, z: post.z, radius: 0.22 })
  obstacles.push({ x: tree.x, z: tree.z, radius: 3.6 })
  setFixedObstacles(obstacles)

  // 따뜻한 빛 지도: 가로등마다 둥근 빛을 그린다. 높은 조명일수록 넓고 옅게 퍼진다.
  sceneData.warmSources = sceneData.lights.map((light) =>
    light.y > 8
      ? { x: light.x, z: light.z, radius: 24, color: LAMP_COLOR, strength: 0.5 }
      : { x: light.x, z: light.z, radius: 12, color: LAMP_COLOR, strength: 0.8 },
  )
  refreshWarmMap()
}
