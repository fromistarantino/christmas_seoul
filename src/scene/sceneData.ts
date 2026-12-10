/**
 * 3D 화면을 띄우기 전에 준비하는 자료.
 *  - 읽어 오는 것: 걷는 구역 지도, 모델에 있던 나무 자리와 가로등 불빛 자리
 *  - 여기서 정하는 것: 더 세울 가로등과 나무의 자리 (걷는 구역 지도를 보고 고른다)
 */
import { STREET_NPCS, streetObstacles } from '../world/streetNpc'
import {
  canStand,
  clearLine,
  forEachOpenCell,
  groundHeight,
  isOpenAround,
  isPassage,
  isSolid,
  isWalkable,
  loadWalkArea,
  setFixedObstacles,
  snapToWalkable,
  SPAWN_POINT,
  walkableArea,
  walkMeta,
  type RoundObstacle,
} from '../world/walkArea'
import { BIG_TREES, bigTreeRadius, BONFIRES, busArrival, HUB_DECOR, hubClearZones, hubObstacles, STAGES, STALLS, STOVES } from '../world/places'
import { ACTIVE_MAP, arrivedByBus, mapFile } from '../maps'
import { seededRandom } from './layout'
import { loadRoadMap } from './roadMap'
import { snowUniforms } from './snowMaterial'
import { LAMP_COLOR, refreshWarmMap, setWarmMapArea, warmSources } from './warmLight'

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

/** 가게 문 앞: 건물 벽 바로 앞의 자리와, 벽에서 길 쪽으로 나오는 방향 */
export interface DoorSpot {
  x: number
  y: number
  z: number
  /** 벽에서 바깥(길)으로 향하는 방향 */
  nx: number
  nz: number
}

/** 길 위를 건너가는 전구줄 하나: 양 끝의 자리 */
export interface StringSpan {
  from: [number, number, number]
  to: [number, number, number]
}

/** 김이 올라오는 자리 */
export interface SteamSource {
  x: number
  y: number
  z: number
  /** 김 덩어리의 크기(m)와 올라가는 높이(m) */
  size: number
  rise: number
}

/** 소품 하나를 놓는 자리 */
export interface PropSpot {
  x: number
  y: number
  z: number
  /** 돌린 각도(라디안)와 크기 배율 */
  turn: number
  scale: number
}

export const sceneData = {
  trees: [] as TreeSpot[],
  lights: [] as LightSpot[],
  lampPosts: [] as LampPost[],
  doors: [] as DoorSpot[],
  strings: [] as StringSpan[],
  /** 맨홀과 환풍구에서 올라오는 김 */
  steam: [] as SteamSource[],
  /** 포장마차의 솥과 불판에서 올라오는 김 */
  stallSteam: [] as SteamSource[],
  /** 소품 자리: 이름은 props/Decor.tsx의 모델 목록과 짝을 이룬다 */
  decor: {} as Record<string, PropSpot[]>,
  /** 소품 가운데 스스로 빛나는 것(작은 트리의 전구, 등불)의 자리 */
  decorGlows: [] as { x: number; y: number; z: number; size: number; color: [number, number, number] }[],
  /** 따뜻한 빛 지도에 그릴 빛의 자리 (warmLight.ts의 목록과 같은 것) */
  warmSources,
  /** 통과할 수 없는 둥근 장애물. 거점이 생기면 여기에 더하고 applyObstacles()를 부른다 */
  obstacles: [] as RoundObstacle[],
}

/** 장애물 목록이 바뀌었을 때 걷는 구역에 알린다. */
export function applyObstacles() {
  setFixedObstacles(sceneData.obstacles)
}

/** 소품 자리를 하나 더한다. */
export function addDecor(name: string, x: number, z: number, turn = 0, scale = 1, lift = 0) {
  ;(sceneData.decor[name] ??= []).push({ x, y: groundHeight(x, z) + lift, z, turn, scale })
}

/** (x, z)에서 사방을 둘러봐 더 트인 쪽의 방향(라디안, 0 = +z)을 돌려준다. */
export function openDirection(x: number, z: number, reach = 2.5): number {
  let sx = 0
  let sz = 0
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    for (let r = 0.75; r <= reach; r += 0.75) {
      if (!isWalkable(x + Math.sin(a) * r, z + Math.cos(a) * r)) break
      sx += Math.sin(a)
      sz += Math.cos(a)
    }
  }
  return Math.atan2(sx, sz)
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

/** 놓는 개수의 배율: 맵의 넓이에 따라 loadSceneData가 정한다 */
let placeScale = 1

function shuffle<T>(list: T[], rand: () => number): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

/** 비워 두는 곳인지(걷는 다리, 스케이트장, 눈 언덕): 가로등이나 장식, 나무를 세우지 않는다 */
function onFootbridge(x: number, z: number): boolean {
  return (ACTIVE_MAP.keepClear ?? []).some(([west, east, north, south]) => x > west && x < east && z > north && z < south)
}

export async function loadSceneData(): Promise<void> {
  const [trees, lights] = await Promise.all([
    fetch(mapFile('trees.json')).then((r) => r.json()) as Promise<number[][]>,
    fetch(mapFile('lights.json')).then((r) => r.json()) as Promise<number[][]>,
    loadWalkArea(),
  ])
  // 머무는 자리(모닥불, 포장마차 등)의 둘레에는 나무도 가로등도 장식도 세우지 않는다.
  const keepClear = hubClearZones()
  const inHub = (p: { x: number; z: number }, gap = 0) =>
    keepClear.some((k) => Math.hypot(k.x - p.x, k.z - p.z) < k.radius + gap)
  // 코드로 놓은 놀 거리(스케이트장, 눈 언덕)의 자리에 있던 나무도 치운다.
  sceneData.trees = trees.map(([x, y, z, height, radius]) => ({ x, y, z, height, radius })).filter((t) => !inHub(t) && !onFootbridge(t.x, t.z))
  // 넷째 값이 1인 줄은 불빛이 아니라 '여기에 가로등을 세운다'는 자리다(모델의 가로등을 빼고 넘겨받은 자리).
  sceneData.lights = lights.filter((l) => l[3] !== 1).map(([x, y, z]) => ({ x, y, z }))
  const modelPosts: LampPost[] = lights
    .filter((l) => l[3] === 1)
    .map(([x, y, z]) => ({ x, y: isWalkable(x, z) ? groundHeight(x, z) : y, z }))
    .filter((post) => !inHub(post) && !onFootbridge(post.x, post.z))
  // 거리의 악사는 가로등 아래에 선다: 그 자리에 가로등을 하나 세운다.
  for (const npc of STREET_NPCS) if (npc.lamp) modelPosts.push({ x: npc.lamp.x, y: groundHeight(npc.lamp.x, npc.lamp.z), z: npc.lamp.z })

  // 제설한 도로 지도: 차도가 있는 맵에서만 읽는다(walk.json에 정보가 있어서 걷는 구역 지도 다음에 읽는다).
  await loadRoadMap(walkMeta.road)

  // 새로 놓은 계단이 강가의 난간을 지나는 틈: 도시 모델의 재질이 이 상자 안을 그리지 않는다.
  const gap = walkMeta.stairs[0]?.railGap
  if (gap) snowUniforms.uCutBox.value.set(gap[0], gap[1], gap[2], gap[3])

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

  // 다른 맵에서 버스를 타고 왔으면 버스 정류장의 문 앞에서 시작한다.
  if (arrivedByBus() && !spawnParam) {
    const arrival = busArrival()
    const spot = { x: arrival.x, z: arrival.z }
    if (snapToWalkable(spot, 0.5)) {
      SPAWN_POINT.x = spot.x
      SPAWN_POINT.z = spot.z
      SPAWN_POINT.heading = arrival.heading
    }
  }

  const rand = seededRandom(1224)
  // 따뜻한 빛 지도가 이 맵의 땅 전체를 덮게 한다.
  setWarmMapArea(walkMeta.land)
  // 놓는 개수는 걷는 곳의 넓이에 맞춘다. 처음 만든 구역(약 18,000m2)에서 고른 개수가 기준이다.
  // 넓은 맵에서는 조금 성기게 놓아서(0.7배) 한 화면의 물건 수가 지나치게 늘지 않게 한다.
  const areaScale = Math.max(1, (walkableArea() / 18000) * 0.7)
  placeScale = areaScale

  // 가로등: 길 가장자리(벽이나 경계에서 1~2m 떨어진 곳)를 따라 13m쯤마다 하나씩 세운다.
  const lampCandidates: LampPost[] = []
  forEachOpenCell(4, (x, z, y) => {
    // 횡단보도, 계단, 다리 위처럼 지나다니는 좁은 길목에는 세우지 않는다.
    if (isOpenAround(x, z, 0.9) && !isOpenAround(x, z, 2.2) && !inHub({ x, z }) && !isPassage(x, z) && !onFootbridge(x, z)) {
      lampCandidates.push({ x, y, z })
    }
  })
  const lampTaken = [
    ...sceneData.lights.filter((l) => l.y < 8),
    ...modelPosts,
    ...BIG_TREES.map((t) => ({ x: t.x, z: t.z })),
    { x: SPAWN_POINT.x, z: SPAWN_POINT.z },
  ]
  sceneData.lampPosts = [...modelPosts, ...pickSpaced(shuffle(lampCandidates, rand), 13, Math.round(150 * areaScale), lampTaken)]
  for (const post of sceneData.lampPosts) {
    sceneData.lights.push({ x: post.x, y: post.y + LAMP_POST_HEIGHT, z: post.z })
  }

  // 나무: 잔디(포장 바닥보다 한 턱 높은 곳)의 넓은 자리에 더 심는다.
  const treeCandidates: TreeSpot[] = []
  forEachOpenCell(6, (x, z, y) => {
    if (y >= 0.15 && isOpenAround(x, z, 2.5) && !inHub({ x, z }, 1.5) && !onFootbridge(x, z)) {
      treeCandidates.push({ x, y, z, height: 5.5 + rand() * 3.5, radius: 1.8 + rand() * 1.0 })
    }
  })
  const treeTaken = [
    ...sceneData.trees,
    ...sceneData.lampPosts,
    { x: SPAWN_POINT.x, z: SPAWN_POINT.z },
    // 큰 트리 둘레는 넉넉히 비워 둔다
    ...BIG_TREES.flatMap((t) => [
      { x: t.x, z: t.z }, { x: t.x + 5, z: t.z }, { x: t.x - 5, z: t.z }, { x: t.x, z: t.z + 5 }, { x: t.x, z: t.z - 5 },
    ]),
  ]
  sceneData.trees.push(...pickSpaced(shuffle(treeCandidates, rand), 9, Math.round(60 * areaScale), treeTaken))

  // 나무 줄기와 가로등 기둥은 통과할 수 없다. (큰 트리와 거점의 물건은 planHubs가 더한다)
  const obstacles = sceneData.obstacles
  obstacles.length = 0
  for (const t of sceneData.trees) obstacles.push({ x: t.x, z: t.z, radius: 0.35 })
  for (const post of sceneData.lampPosts) obstacles.push({ x: post.x, z: post.z, radius: 0.22 })
  // 거리에 서 있는 사람(악사, 산타)과 그 앞의 물건
  obstacles.push(...streetObstacles())

  // 따뜻한 빛 지도: 가로등마다 둥근 빛을 그린다. 높은 조명일수록 넓고 옅게 퍼진다.
  warmSources.length = 0
  for (const light of sceneData.lights) {
    warmSources.push(
      light.y > 8
        ? { x: light.x, z: light.z, radius: 24, color: LAMP_COLOR, strength: 0.5 }
        : { x: light.x, z: light.z, radius: 12, color: LAMP_COLOR, strength: 0.8 },
    )
  }

  // 머무는 자리의 물건과 불빛을 등록하고, 그 둘레를 피해 장식을 놓는다.
  planHubs()
  planDoors(rand, keepClear)
  planStrings()
  planSteam(rand, keepClear)
  planDecor(rand, keepClear)

  applyObstacles()
  refreshWarmMap()

  // 여러 사람이 같은 한 점에 겹쳐 서지 않도록, 시작 자리의 둘레에 흩어 세운다.
  // (가로등과 나무의 자리는 위에서 원래의 시작 자리를 기준으로 이미 정했으므로, 모든 사람의 화면에서 같다)
  if (!spawnParam) scatterSpawn(arrivedByBus() ? 2.5 : 7)
}

/** 시작 자리를 반지름 radius(m) 안의 설 수 있는 곳으로 무작위로 옮긴다. 벽 너머나 높이가 다른 곳으로는 가지 않는다. */
function scatterSpawn(radius: number) {
  const baseX = SPAWN_POINT.x
  const baseZ = SPAWN_POINT.z
  const baseY = groundHeight(baseX, baseZ)
  for (let i = 0; i < 24; i++) {
    const angle = Math.random() * Math.PI * 2
    const reach = radius * Math.sqrt(Math.random())
    const x = baseX + Math.cos(angle) * reach
    const z = baseZ + Math.sin(angle) * reach
    if (!canStand(x, z, 0.5) || Math.abs(groundHeight(x, z) - baseY) > 0.3 || !clearLine(baseX, baseZ, x, z, 0.4)) continue
    SPAWN_POINT.x = x
    SPAWN_POINT.z = z
    return
  }
}

/** 가게 문 앞의 빛: 문에서 길 쪽으로 길게 쏟아지는 따뜻한 빛 */
const SHOP_LIGHT = '#ffc07c'

/**
 * 가게 문 앞 자리를 찾는다: 건물 벽에 붙어 있고 앞이 트인 자리를 6.5m쯤마다 하나씩.
 * 그 자리마다 문에서 쏟아지는 빛을 빛 지도에 더한다.
 */
function planDoors(rand: () => number, keepClear: RoundObstacle[]) {
  const candidates: DoorSpot[] = []
  forEachOpenCell(4, (x, z, y) => {
    if (!isOpenAround(x, z, 0.45) || isPassage(x, z)) return
    // 둘레 1.25m 안에 건물이 있는 방향을 모은다.
    let sx = 0
    let sz = 0
    let hits = 0
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      if (isSolid(x + Math.sin(a) * 1.25, z + Math.cos(a) * 1.25)) {
        sx += Math.sin(a)
        sz += Math.cos(a)
        hits++
      }
    }
    const length = Math.hypot(sx, sz)
    if (hits < 2 || length < 1.2) return
    const nx = -sx / length
    const nz = -sz / length
    // 벽 앞으로 3m는 트여 있어야 '길에 면한 가게 앞'으로 본다(좁은 틈은 건너뛴다).
    if (!isWalkable(x + nx * 1.5, z + nz * 1.5) || !isWalkable(x + nx * 3, z + nz * 3)) return
    candidates.push({ x, y, z, nx, nz })
  })
  const outside = candidates.filter((c) => !keepClear.some((k) => Math.hypot(k.x - c.x, k.z - c.z) < k.radius))
  sceneData.doors = pickSpaced(shuffle(outside, rand), 6.5, Math.round(170 * placeScale), [])
  for (const door of sceneData.doors) {
    warmSources.push({
      x: door.x + door.nx * 1.2,
      z: door.z + door.nz * 1.2,
      radius: 5.5,
      color: SHOP_LIGHT,
      strength: 0.85,
      // 지도 그림에서 +x가 0도이므로, 문이 향하는 방향으로 길게 늘인다.
      stretch: { angle: Math.atan2(door.nz, door.nx), length: 1.7 },
      group: 'shop',
    })
  }
}

/**
 * 전구줄: 서로 9~19m 떨어진 가로등 둘을 골라, 그 사이 길 위로 전구줄을 건다.
 * 가로등 하나에 줄은 둘까지만 걸어서 거미줄처럼 되지 않게 한다.
 */
function planStrings() {
  const posts = sceneData.lampPosts
  const pairs: { a: number; b: number; score: number }[] = []
  for (let a = 0; a < posts.length; a++) {
    for (let b = a + 1; b < posts.length; b++) {
      const dx = posts[b].x - posts[a].x
      const dz = posts[b].z - posts[a].z
      const length = Math.hypot(dx, dz)
      if (length < 9 || length > 19) continue
      // 줄 아래가 대부분 걸을 수 있는 길이어야 하고, 건물이나 큰 트리를 지나면 안 된다.
      let open = 0
      let blocked = false
      const steps = Math.ceil(length)
      for (let i = 1; i < steps; i++) {
        const x = posts[a].x + (dx * i) / steps
        const z = posts[a].z + (dz * i) / steps
        if (isSolid(x, z) || BIG_TREES.some((t) => Math.hypot(x - t.x, z - t.z) < bigTreeRadius(t) + 3.4)) blocked = true
        if (isWalkable(x, z)) open++
      }
      if (blocked || open < (steps - 1) * 0.85) continue
      pairs.push({ a, b, score: Math.abs(length - 13) })
    }
  }
  pairs.sort((p, q) => p.score - q.score)
  const used = new Array(posts.length).fill(0)
  sceneData.strings = []
  for (const pair of pairs) {
    if (sceneData.strings.length >= Math.round(80 * placeScale)) break
    if (used[pair.a] >= 2 || used[pair.b] >= 2) continue
    used[pair.a]++
    used[pair.b]++
    const top = LAMP_POST_HEIGHT - 0.3
    sceneData.strings.push({
      from: [posts[pair.a].x, posts[pair.a].y + top, posts[pair.a].z],
      to: [posts[pair.b].x, posts[pair.b].y + top, posts[pair.b].z],
    })
  }
}

/** 김이 올라오는 자리: 길 한가운데의 맨홀 몇 곳과, 가게 벽 아래의 환풍구 몇 곳 */
function planSteam(rand: () => number, keepClear: RoundObstacle[]) {
  const manholes: { x: number; y: number; z: number }[] = []
  forEachOpenCell(8, (x, z, y) => {
    // 맨홀은 길 높이의 포장 바닥에만 둔다(물가와 잔디는 뺀다).
    if (y >= 0.15 || y < -0.5 || !isOpenAround(x, z, 1.8) || isOpenAround(x, z, 4) || isPassage(x, z)) return
    if (keepClear.some((k) => Math.hypot(k.x - x, k.z - z) < k.radius + 2)) return
    manholes.push({ x, y, z })
  })
  const taken = [{ x: SPAWN_POINT.x, z: SPAWN_POINT.z }]
  sceneData.steam = pickSpaced(shuffle(manholes, rand), 30, Math.round(16 * placeScale), taken).map((m) => ({
    x: m.x, y: m.y + 0.05, z: m.z, size: 1.5, rise: 3.2,
  }))
  // 환풍구: 가게 문 다섯 곳에 하나꼴로, 벽에 바짝 붙은 낮은 자리
  sceneData.doors.forEach((door, i) => {
    if (i % 5 !== 2) return
    sceneData.steam.push({ x: door.x - door.nx * 0.7, y: door.y + 0.5, z: door.z - door.nz * 0.7, size: 1.1, rise: 2.6 })
  })
}

/** 작은 트리에 달린 전구색 */
const TREE_BULB: [number, number, number] = [1.0, 0.74, 0.38]

/**
 * 장식을 놓는다: 가로등 밑동의 눈 더미와 화환, 가게 앞의 작은 트리·선물·등불,
 * 큰 트리 둘레의 순록과 썰매, 길목의 트리 모델.
 */
function planDecor(rand: () => number, keepClear: RoundObstacle[]) {
  sceneData.decor = {}
  sceneData.decorGlows = []
  const blocked = (x: number, z: number, gap: number) =>
    keepClear.some((k) => Math.hypot(k.x - x, k.z - z) < k.radius + gap)

  // 가로등: 밑동마다 눈 더미, 두 개에 하나꼴로 기둥에 화환을 건다.
  sceneData.lampPosts.forEach((post, i) => {
    addDecor('snowPile', post.x, post.z, rand() * Math.PI * 2, 0.9 + rand() * 0.5)
    if (i % 2 === 0) {
      const facing = openDirection(post.x, post.z)
      addDecor('wreath', post.x + Math.sin(facing) * 0.1, post.z + Math.cos(facing) * 0.1, facing, 0.95, 2.35)
    }
  })

  // 가게 앞: 문 옆 벽 가까이에 작은 트리, 선물 더미, 등불을 번갈아 놓는다.
  sceneData.doors.forEach((door, i) => {
    // 벽을 따라 옆으로 조금 비켜난 자리 (문을 막지 않게). 한쪽이 막혀 있으면 반대쪽, 그다음엔 조금 앞쪽을 본다.
    let x = 0
    let z = 0
    let found = false
    for (const [side, back] of [[1, 0.55], [-1, 0.55], [1, 0.25], [-1, 0.25], [0, 0.4]]) {
      x = door.x - door.nx * back - door.nz * side * 1.3
      z = door.z - door.nz * back + door.nx * side * 1.3
      if (isOpenAround(x, z, 0.3) && !blocked(x, z, 1)) {
        found = true
        break
      }
    }
    if (!found) return
    const facing = Math.atan2(door.nx, door.nz)
    const kind = i % 4
    if (kind === 0 || kind === 2) {
      const scale = 0.72 + rand() * 0.2
      addDecor(kind === 0 ? 'treeDecorated' : 'treeDecoratedSnow', x, z, rand() * Math.PI * 2, scale)
      sceneData.obstacles.push({ x, z, radius: 0.4 })
      // 작은 트리의 전구 몇 개
      const y = groundHeight(x, z)
      for (let b = 0; b < 7; b++) {
        const up = 0.25 + (b / 7) * 0.65
        const ring = (1 - up) * 0.62 * scale + 0.05
        const a = b * 2.4
        sceneData.decorGlows.push({
          x: x + Math.cos(a) * ring, y: y + up * 2.29 * scale, z: z + Math.sin(a) * ring, size: 0.3, color: TREE_BULB,
        })
      }
    } else if (kind === 1) {
      const names = ['presentA', 'presentB', 'presentC']
      for (let k = 0; k < 3; k++) {
        const px = x + (rand() - 0.5) * 0.9
        const pz = z + (rand() - 0.5) * 0.9
        if (isOpenAround(px, pz, 0.15)) addDecor(names[k], px, pz, rand() * Math.PI, 0.8 + rand() * 0.5)
      }
    } else {
      addDecor('lantern', x, z, facing, 1.15)
      sceneData.obstacles.push({ x, z, radius: 0.25 })
      sceneData.decorGlows.push({ x, y: groundHeight(x, z) + 1.62, z, size: 2.2, color: [1.0, 0.72, 0.42] })
      warmSources.push({ x, z, radius: 5, color: LAMP_COLOR, strength: 0.6 })
    }
  })

  // 큰 트리 둘레: 순록과 썰매, 호두까기 인형, 지팡이 사탕, 선물. 작은 트리에는 가짓수를 줄인다.
  const around: [string, number, number, number][] = [
    // [이름, 트리에서 본 각도, 거리(15m 트리 기준), 크기]
    ['reindeer', 0.5, 5.3, 1.25],
    ['sled', 0.82, 5.6, 1.5],
    ['nutcracker', 2.0, 5.0, 1.5],
    ['nutcracker', 2.9, 5.0, 1.5],
    ['candyCane', 1.3, 4.7, 2.2],
    ['candyCane', 1.55, 4.7, 2.2],
    ['candyCane', 3.6, 4.7, 2.2],
    ['presentA', 2.4, 4.6, 1.3],
    ['presentB', 2.55, 5.0, 1.1],
    ['presentC', 0.15, 4.8, 1.2],
    ['snowmanHat', 4.3, 5.4, 1.2],
  ]
  BIG_TREES.forEach((tree, t) => {
    const reach = bigTreeRadius(tree) / 3.6
    around.forEach(([name, baseAngle, distance, scale], i) => {
      // 트리마다 놓는 방향을 돌려서 똑같아 보이지 않게 한다.
      if (tree.height < 10 && i % 2 === 1) return
      const angle = baseAngle + t * 2.2
      const x = tree.x + Math.sin(angle) * (distance * reach + (1 - reach) * 1.2)
      const z = tree.z + Math.cos(angle) * (distance * reach + (1 - reach) * 1.2)
      if (!isOpenAround(x, z, 0.35) || blockedByHubThing(x, z)) return
      // 트리를 등지고 바깥을 보게 놓는다.
      addDecor(name, x, z, angle, scale * (0.7 + 0.3 * reach))
      if (name === 'reindeer' || name === 'sled' || name === 'nutcracker' || name === 'snowmanHat') {
        sceneData.obstacles.push({ x, z, radius: 0.4 })
      }
    })
  })

  // 거점 옆에 손으로 놓은 장식과 길목의 트리 모델 (world/places.ts의 HUB_DECOR)
  for (const item of HUB_DECOR) {
    const scale = item.scale ?? 1
    if (item.name === 'modelTree' || item.name === 'modelScene') {
      // 자리가 막혀 있으면 가까운 트인 곳으로 옮긴다.
      const radius = item.name === 'modelTree' ? 1.3 : 1.5
      const spot = { x: item.x, z: item.z }
      if (!snapToWalkable(spot, radius)) continue
      addDecor(item.name, spot.x, spot.z, openDirection(spot.x, spot.z, 6), scale)
      sceneData.obstacles.push({ x: spot.x, z: spot.z, radius })
      warmSources.push({ x: spot.x, z: spot.z, radius: 9, color: '#ffbf70', strength: 0.5 })
      if (item.name === 'modelTree') {
        // 트리 모델을 감싸는 전구
        const y = groundHeight(spot.x, spot.z)
        for (let b = 0; b < 26; b++) {
          const up = 0.12 + (b / 26) * 0.8
          const ring = (1 - up) * 1.55 + 0.1
          const a = b * 2.4
          sceneData.decorGlows.push({
            x: spot.x + Math.cos(a) * ring, y: y + up * 4.4, z: spot.z + Math.sin(a) * ring, size: 0.26, color: TREE_BULB,
          })
        }
      }
      continue
    }
    if (!isOpenAround(item.x, item.z, 0.2)) continue
    const y = groundHeight(item.x, item.z)
    if (item.name === 'lantern') {
      addDecor('lantern', item.x, item.z, openDirection(item.x, item.z), 1.15 * scale)
      sceneData.obstacles.push({ x: item.x, z: item.z, radius: 0.25 })
      sceneData.decorGlows.push({ x: item.x, y: y + 1.62, z: item.z, size: 2.2, color: [1.0, 0.72, 0.42] })
      warmSources.push({ x: item.x, z: item.z, radius: 6, color: LAMP_COLOR, strength: 0.7 })
    } else if (item.name === 'treeDecorated' || item.name === 'treeDecoratedSnow') {
      addDecor(item.name, item.x, item.z, 0, scale)
      sceneData.obstacles.push({ x: item.x, z: item.z, radius: 0.4 })
      for (let b = 0; b < 7; b++) {
        const up = 0.25 + (b / 7) * 0.65
        const ring = (1 - up) * 0.62 * scale + 0.05
        const a = b * 2.4
        sceneData.decorGlows.push({
          x: item.x + Math.cos(a) * ring, y: y + up * 2.29 * scale, z: item.z + Math.sin(a) * ring, size: 0.3, color: TREE_BULB,
        })
      }
    } else {
      addDecor(item.name, item.x, item.z, 0, scale)
    }
  }
}

/** 거점의 물건(벤치, 포장마차 등)과 겹치는 자리인지 */
function blockedByHubThing(x: number, z: number): boolean {
  return hubObstacles().some((o) => Math.hypot(o.x - x, o.z - z) < o.radius + 0.6 && o.radius < 2)
}

/**
 * 머무는 자리(거점)를 잡는다. 거점의 자리와 부품은 hubs.ts에 있다.
 * 다른 장식이 거점을 침범하지 않도록, 비워 둘 둥근 구역들을 돌려준다.
 */
function planHubs() {
  sceneData.obstacles.push(...hubObstacles())

  sceneData.stallSteam = []
  for (const stall of STALLS) {
    const fx = Math.sin(stall.heading)
    const fz = Math.cos(stall.heading)
    // 포장마차 앞으로 쏟아지는 주황빛. 'stall' 무리라서 심야에는 어둑해진다.
    warmSources.push({
      x: stall.x + fx * 1.4,
      z: stall.z + fz * 1.4,
      radius: 7,
      color: '#ff9c50',
      strength: 0.95,
      stretch: { angle: Math.atan2(fz, fx), length: 1.4 },
      group: 'stall',
    })
    // 솥과 불판 위의 김
    const y = groundHeight(stall.x, stall.z)
    for (const side of [-0.55, 0.5]) {
      sceneData.stallSteam.push({
        x: stall.x + Math.cos(stall.heading) * side + fx * 0.35,
        y: y + 1.05,
        z: stall.z - Math.sin(stall.heading) * side + fz * 0.35,
        size: 0.85,
        rise: 1.7,
      })
    }
  }
  // 합주 자리의 작은 조명
  for (const stage of STAGES) warmSources.push({ x: stage.x, z: stage.z, radius: 9, color: LAMP_COLOR, strength: 0.75 })
  // 멀리서 볼 때의 옅은 빛: 가까이 가면 따로 계산하는 빛(requestSpot)이 그 위에 일렁인다.
  for (const fire of BONFIRES) warmSources.push({ x: fire.x, z: fire.z, radius: 9, color: '#ff9440', strength: 0.4 })
  for (const stove of STOVES) warmSources.push({ x: stove.x, z: stove.z, radius: 6, color: '#ff8a3c', strength: 0.3, group: 'stall' })
  for (const tree of BIG_TREES) {
    warmSources.push({ x: tree.x, z: tree.z, radius: tree.height * 1.7, color: '#ffb060', strength: 0.4, group: 'tree' })
  }
}
