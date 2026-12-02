/**
 * 머무는 자리(거점)의 배치.
 *
 * 걷다가 30~40걸음(20m 남짓)마다 하나씩 만나도록 놓았다:
 *   큰 트리 → 모닥불 자리 → 포장마차 골목(드럼통 난로) → 거리 합주 자리
 * 좌표는 걷는 구역 지도에서 넓게 트인 곳을 골라 손으로 정한 것이다(docs/거점-배치도.png).
 * 맵을 넓히면 이 파일에 거점을 더하면 된다. 화면(scene/props/Hubs.tsx), 상호작용(worldState),
 * NPC가 모두 이 파일을 본다.
 *
 * 방향 약속: 북쪽 = -z, 동쪽 = +x. heading은 0이면 +z(남쪽), 파이면 -z(북쪽)를 본다.
 */

export type FoodKind = 'bungeoppang' | 'eomuk'
export type InstrumentKind = 'piano' | 'guitar' | 'bells' | 'drum'
export type HubId = 'bonfire' | 'stalls' | 'stove' | 'stage' | 'bench'

/** 벤치 하나: 가운데 자리, 앉아서 보는 방향, 모양 */
export interface BenchPlace {
  x: number
  z: number
  heading: number
  /** wood: 등받이가 있는 나무 벤치(받은 에셋), kenney: Holiday Kit의 벤치 */
  model: 'wood' | 'kenney'
  hub: HubId
}

export interface StallPlace {
  x: number
  z: number
  /** 손님 쪽(앞)을 보는 방향 */
  heading: number
  food: FoodKind
}

export interface InstrumentPlace {
  kind: InstrumentKind
  /** 연주자가 서는(앉는) 자리 */
  x: number
  z: number
  /** 연주자가 보는 방향 (악기와 관객 쪽) */
  heading: number
}

// ---------- 모닥불 자리: 처음 들어오는 둥근 광장의 한가운데 ----------
export const BONFIRE = { x: -15, z: -8 }
/** 모닥불 옆의 눈사람(받은 에셋) */
export const BONFIRE_SNOWMAN = { x: -18.1, z: -9.7 }

// ---------- 포장마차 골목: 광장 남쪽, 두 잔디밭 사이의 넓은 길목 ----------
export const STALLS: StallPlace[] = [
  { x: -26, z: 16.3, heading: Math.PI, food: 'bungeoppang' },
  { x: -21.5, z: 16.3, heading: Math.PI, food: 'eomuk' },
  { x: -17, z: 16.3, heading: Math.PI, food: 'bungeoppang' },
]
/** 드럼통 난로: 포장마차 줄의 동쪽 끝 */
export const STOVE = { x: -13.2, z: 15.4 }
/** 포장마차 앞의 나무 탁자(받은 에셋). heading은 긴 변의 방향 */
export const TABLE = { x: -22.6, z: 11.4, heading: Math.PI / 2 }

// ---------- 거리 합주 자리: 남쪽 잔디밭의 북쪽 끝 ----------
export const STAGE = {
  x: -35,
  z: 31,
  /** 관객 쪽(포장마차와 광장이 있는 북동쪽)을 보는 방향 */
  heading: Math.atan2(0.66, -0.75),
}

function stageInstruments(): InstrumentPlace[] {
  const kinds: InstrumentKind[] = ['piano', 'guitar', 'bells', 'drum']
  const fx = Math.sin(STAGE.heading)
  const fz = Math.cos(STAGE.heading)
  // 반원의 중심(관객이 서는 쪽)
  const cx = STAGE.x + fx * 1.2
  const cz = STAGE.z + fz * 1.2
  return kinds.map((kind, i) => {
    // 관객을 향해 벌어진 반원 위에 네 자리를 고르게 놓는다.
    const angle = ((i - 1.5) / 3) * 2.1
    const dx = -(Math.cos(angle) * fx + Math.sin(angle) * fz)
    const dz = -(Math.cos(angle) * fz - Math.sin(angle) * fx)
    const x = cx + dx * 3.0
    const z = cz + dz * 3.0
    return { kind, x, z, heading: Math.atan2(cx - x, cz - z) }
  })
}
export const INSTRUMENTS: InstrumentPlace[] = stageInstruments()

// ---------- 벤치 ----------
export const BENCHES: BenchPlace[] = [
  // 모닥불을 사이에 두고 마주 보는 두 개
  { x: BONFIRE.x, z: BONFIRE.z - 2.7, heading: 0, model: 'wood', hub: 'bonfire' },
  { x: BONFIRE.x, z: BONFIRE.z + 2.7, heading: Math.PI, model: 'wood', hub: 'bonfire' },
  // 큰 트리를 바라보는 자리
  { x: -26, z: -18, heading: Math.atan2(-6, -6), model: 'kenney', hub: 'bench' },
  // 합주를 듣는 자리
  { x: -31.2, z: 27.2, heading: Math.atan2(STAGE.x + 31.2, STAGE.z - 27.2), model: 'kenney', hub: 'bench' },
]

/** 캐릭터가 '쓸 수 있는 자리' 하나. 앉기, 손 쬐기, 음식 받기, 연주하기가 모두 이 형태다 */
export interface Spot {
  id: string
  kind: 'seat' | 'warm' | 'stall' | 'instrument'
  hub: HubId
  /** 자리에 들어갔을 때 캐릭터가 놓이는 곳과 보는 방향 */
  x: number
  z: number
  heading: number
  /** 이 거리(m) 안으로 다가오면 쓸 수 있다 */
  reach: number
  /** 동시에 쓸 수 있는 사람 수 */
  capacity: number
  /** 화면 아래 안내에 나오는 말 */
  label: string
  /** 앉는 자리의 높이(m) */
  seatHeight?: number
  food?: FoodKind
  instrument?: InstrumentKind
}

const INSTRUMENT_LABEL: Record<InstrumentKind, string> = {
  piano: '피아노 치기',
  guitar: '기타 치기',
  bells: '종 치기',
  drum: '북 치기',
}
const FOOD_LABEL: Record<FoodKind, string> = { bungeoppang: '붕어빵 받기', eomuk: '어묵 받기' }

function buildSpots(): Spot[] {
  const spots: Spot[] = []
  // 벤치마다 두 자리
  BENCHES.forEach((bench, b) => {
    const sideX = Math.cos(bench.heading)
    const sideZ = -Math.sin(bench.heading)
    for (const offset of [-0.4, 0.4]) {
      spots.push({
        id: `seat-${b}-${offset < 0 ? 'a' : 'b'}`,
        kind: 'seat',
        hub: bench.hub,
        x: bench.x + sideX * offset,
        z: bench.z + sideZ * offset,
        heading: bench.heading,
        reach: 1.5,
        capacity: 1,
        label: '앉기',
        seatHeight: bench.model === 'wood' ? 0.4 : 0.36,
      })
    }
  })
  // 나무 탁자: 양쪽에 한 자리씩 마주 앉는다
  for (const side of [-1, 1]) {
    spots.push({
      id: `seat-table-${side < 0 ? 'a' : 'b'}`,
      kind: 'seat',
      hub: 'stalls',
      x: TABLE.x + Math.cos(TABLE.heading) * side * 0.95,
      z: TABLE.z - Math.sin(TABLE.heading) * side * 0.95,
      heading: TABLE.heading + (side < 0 ? Math.PI / 2 : -Math.PI / 2),
      reach: 1.5,
      capacity: 1,
      label: '앉기',
      seatHeight: 0.42,
    })
  }
  // 불가: 가까이 있으면 그 자리에서 불을 보고 손을 쬔다
  spots.push({ id: 'warm-bonfire', kind: 'warm', hub: 'bonfire', ...BONFIRE, heading: 0, reach: 2.7, capacity: 12, label: '손 쬐기' })
  spots.push({ id: 'warm-stove', kind: 'warm', hub: 'stove', ...STOVE, heading: 0, reach: 2.1, capacity: 8, label: '손 쬐기' })
  // 포장마차: 앞에 서면 음식을 받는다
  STALLS.forEach((stall, i) => {
    spots.push({
      id: `stall-${i}`,
      kind: 'stall',
      hub: 'stalls',
      x: stall.x + Math.sin(stall.heading) * 1.55,
      z: stall.z + Math.cos(stall.heading) * 1.55,
      heading: stall.heading + Math.PI,
      reach: 1.4,
      capacity: 6,
      label: FOOD_LABEL[stall.food],
      food: stall.food,
    })
  })
  // 악기
  for (const instrument of INSTRUMENTS) {
    spots.push({
      id: `play-${instrument.kind}`,
      kind: 'instrument',
      hub: 'stage',
      x: instrument.x,
      z: instrument.z,
      heading: instrument.heading,
      reach: 1.4,
      capacity: 1,
      label: INSTRUMENT_LABEL[instrument.kind],
      instrument: instrument.kind,
      // 피아노와 북은 앉아서, 기타와 종은 서서 연주한다
      seatHeight: instrument.kind === 'piano' || instrument.kind === 'drum' ? 0.34 : undefined,
    })
  }
  return spots
}

export const SPOTS: Spot[] = buildSpots()

export function getSpot(id: string | null | undefined): Spot | undefined {
  return id ? SPOTS.find((s) => s.id === id) : undefined
}

/** 통과할 수 없는 거점의 물건들 (둥근 장애물) */
export function hubObstacles(): { x: number; z: number; radius: number }[] {
  const list: { x: number; z: number; radius: number }[] = []
  list.push({ ...BONFIRE, radius: 0.85 })
  list.push({ ...BONFIRE_SNOWMAN, radius: 0.5 })
  list.push({ ...STOVE, radius: 0.5 })
  for (const bench of BENCHES) {
    const sideX = Math.cos(bench.heading)
    const sideZ = -Math.sin(bench.heading)
    // 벤치는 길쭉해서 작은 원 둘로 막는다
    for (const offset of [-0.42, 0.42]) list.push({ x: bench.x + sideX * offset, z: bench.z + sideZ * offset, radius: 0.42 })
  }
  for (const stall of STALLS) {
    const sideX = Math.cos(stall.heading)
    const sideZ = -Math.sin(stall.heading)
    for (const offset of [-0.9, 0, 0.9]) list.push({ x: stall.x + sideX * offset, z: stall.z + sideZ * offset, radius: 0.8 })
  }
  list.push({ x: TABLE.x, z: TABLE.z, radius: 0.55 })
  list.push({ x: TABLE.x + Math.sin(TABLE.heading) * 0.6, z: TABLE.z + Math.cos(TABLE.heading) * 0.6, radius: 0.5 })
  list.push({ x: TABLE.x - Math.sin(TABLE.heading) * 0.6, z: TABLE.z - Math.cos(TABLE.heading) * 0.6, radius: 0.5 })
  for (const instrument of INSTRUMENTS) {
    // 악기는 연주자 자리의 바로 앞에 있다
    list.push({
      x: instrument.x + Math.sin(instrument.heading) * 0.75,
      z: instrument.z + Math.cos(instrument.heading) * 0.75,
      radius: 0.42,
    })
  }
  // 합주 자리 뒤의 조명 기둥
  list.push({ x: STAGE.x - Math.sin(STAGE.heading) * 2.6, z: STAGE.z - Math.cos(STAGE.heading) * 2.6, radius: 0.2 })
  return list
}

/** 다른 장식이 들어오면 안 되는 거점의 둘레 */
export function hubClearZones(): { x: number; z: number; radius: number }[] {
  return [
    { ...BONFIRE, radius: 5 },
    { x: -21.5, z: 14.5, radius: 8.5 },
    { ...STOVE, radius: 3 },
    { x: STAGE.x, z: STAGE.z, radius: 5.5 },
    ...BENCHES.map((b) => ({ x: b.x, z: b.z, radius: 2 })),
  ]
}
