/**
 * 지금 맵의 머무는 자리(거점)와, 거기서 만들어지는 '쓸 수 있는 자리'.
 *
 * 자리의 목록은 맵마다 따로 있다(src/maps/<맵 이름>/places.ts). 여기서는 지금 고른 맵의 목록을 꺼내 놓고,
 * 그 목록으로 앉는 자리·불 쬐는 자리·연주 자리와 길을 막는 물건의 자리를 만든다.
 * 화면(scene/props/Hubs.tsx), 상호작용(worldState), 소리(audio), NPC가 모두 이 파일을 본다.
 *
 * 방향 약속: 북쪽 = -z, 동쪽 = +x. heading은 0이면 +z(남쪽), 파이면 -z(북쪽)를 본다.
 */
import { ACTIVE_MAP } from '../maps'
import type { BigTreePlace, BikeRackPlace, FoodKind, InstrumentKind, PhotoZonePlace, StorePlace } from './placeTypes'

export * from './placeTypes'

const here = ACTIVE_MAP.places
export const BIG_TREES = here.bigTrees
export const BONFIRES = here.bonfires
export const STALLS = here.stalls
export const STOVES = here.stoves
export const TABLES = here.tables
export const STAGES = here.stages
export const BENCHES = here.benches
export const HUB_DECOR = here.hubDecor
export const GIFT_BOXES = here.giftBoxes
export const PHOTO_ZONES = here.photoZones
export const BIKE_RACKS = here.bikeRacks
export const SWINGS = here.swings ?? []
export const STORES = here.stores ?? []
export const LIGHT_FESTIVAL = here.lightFestival ?? null
export const ICE_GARDEN = here.iceGarden ?? null
export const SNOW_GLOBE = here.snowGlobe ?? null

/** 빛의 터널: 아치의 반지름과 아치 사이의 간격(m) */
export const LIGHT_TUNNEL = { radius: 1.5, gap: 2 }

/** 얼음 조각의 종류. 가운데에 궁궐 문이 서고, 나머지 여섯이 둘레에 둥글게 선다 */
export type IceShape = 'gate' | 'deer' | 'snowflake' | 'star' | 'tree' | 'bear' | 'cat'
export const ICE_RING_RADIUS = 5.6
const ICE_RING: IceShape[] = ['deer', 'snowflake', 'tree', 'bear', 'star', 'cat']

/** 얼음 조각들의 자리. heading은 조각의 앞이 보는 방향(둘레의 조각은 바깥을 본다) */
export const ICE_SCULPTURES: { shape: IceShape; x: number; z: number; heading: number }[] = ICE_GARDEN
  ? [
      { shape: 'gate' as IceShape, x: ICE_GARDEN.x, z: ICE_GARDEN.z, heading: ICE_GARDEN.heading },
      ...ICE_RING.map((shape, i) => {
        const angle = ICE_GARDEN.heading + (i / ICE_RING.length) * Math.PI * 2 + Math.PI / 6
        return {
          shape,
          x: ICE_GARDEN.x + Math.sin(angle) * ICE_RING_RADIUS,
          z: ICE_GARDEN.z + Math.cos(angle) * ICE_RING_RADIUS,
          heading: angle,
        }
      }),
    ]
  : []

/** 포장마차 줄마다의 가운데 자리 */
export const STALL_GROUPS: { x: number; z: number; count: number }[] = (() => {
  const groups: { x: number; z: number; count: number }[] = []
  for (const stall of STALLS) {
    const g = (groups[stall.group] ??= { x: 0, z: 0, count: 0 })
    g.x += stall.x
    g.z += stall.z
    g.count++
  }
  for (const g of groups) {
    g.x /= g.count
    g.z /= g.count
  }
  return groups
})()

/** 포토존 안의 한 점(옆으로 side, 앞으로 forward)을 세계의 자리로 옮긴다 */
export function photoZonePoint(zone: PhotoZonePlace, side: number, forward: number): { x: number; z: number } {
  return {
    x: zone.x + Math.cos(zone.heading) * side + Math.sin(zone.heading) * forward,
    z: zone.z - Math.sin(zone.heading) * side + Math.cos(zone.heading) * forward,
  }
}

/** 거치대의 생김새: 1인용 자전거가 서는 자리(옆으로 몇 m), 2인용이 서는 자리, 안내판의 자리 */
export const BIKE_RACK = { soloSides: [-1.5, -0.9, -0.3], tandemSide: 0.75, signSide: 1.8, halfWidth: 2.05 }

/** 대여소 안의 한 점(옆으로 side, 앞으로 forward)을 세계의 자리로 옮긴다 */
export function bikeRackPoint(rack: BikeRackPlace, side: number, forward: number): { x: number; z: number } {
  return {
    x: rack.x + Math.cos(rack.heading) * side + Math.sin(rack.heading) * forward,
    z: rack.z - Math.sin(rack.heading) * side + Math.cos(rack.heading) * forward,
  }
}

/** 빛 터널의 생김새: 아치의 수, 간격(m), 안쪽 반지름(m), 기둥의 높이(m) */
export const TUNNEL = { arches: 9, gap: 1.25, radius: 1.75, legHeight: 0.85 }
/** 초승달에 앉는 자리의 높이(m) */
export const MOON_SEAT_HEIGHT = 0.93

// ---------------------------------------------------------------- 버스 정류장
/** 버스 정류장: 버스가 서는 자리의 한가운데와 버스의 앞이 보는 방향 (맵 묶음에 적혀 있다) */
export const BUS_STOP = ACTIVE_MAP.busStop

/**
 * 정류장의 생김새. 모두 버스를 기준으로 잰 거리(m)다: forward는 버스의 앞쪽, right는 문이 있는 오른쪽(보도 쪽).
 * 버스는 길이 11m, 폭 2.5m다.
 */
export const BUS_STOP_SHAPE = {
  /** 앞문의 자리 */
  doorForward: 3.6,
  /** 문 앞: 버스에 오를 때 걸어가는 자리 */
  board: { forward: 3.6, right: 3.0 },
  /** 대기소 뒷벽의 노선도 판(대기소의 한가운데에서 앞쪽으로 along)과, 그 앞에 서는 자리(여기서 스페이스를 누른다) */
  routeBoard: { along: 1.45, width: 1.1 },
  routeMap: { forward: 0.65, right: 3.75 },
  /** 대기소 안의 온열 의자: 대기소의 한가운데에서 뒤쪽으로 치우쳐 있다(along은 의자의 가운데, length는 길이) */
  bench: { along: -0.75, length: 2.5 },
  /** 대기소 옆의 작은 눈사람(장식) */
  snowman: { forward: -3.75, right: 4.55 },
  /** 정류장 표지판 */
  sign: { forward: 5.7, right: 2.9 },
  /** 지붕이 있는 대기소의 한가운데, 길이(버스와 나란한 쪽), 깊이 */
  shelter: { forward: -0.8, right: 4.3, length: 4.4, depth: 1.5 },
  /** 다른 맵에서 버스를 타고 왔을 때 서는 자리 */
  arrive: { forward: 3.6, right: 3.5 },
}

/** 정류장 안의 한 점(버스의 앞쪽으로 forward, 오른쪽으로 right)을 세계의 자리로 옮긴다 */
export function busStopPoint(forward: number, right: number): { x: number; z: number } {
  const h = BUS_STOP.heading
  return {
    x: BUS_STOP.x + Math.sin(h) * forward - Math.cos(h) * right,
    z: BUS_STOP.z + Math.cos(h) * forward + Math.sin(h) * right,
  }
}

/** 버스를 타고 왔을 때 서는 자리와 보는 방향: 문 앞에서, 버스의 뒤쪽(보도를 따라)을 본다 */
export function busArrival(): { x: number; z: number; heading: number } {
  return { ...busStopPoint(BUS_STOP_SHAPE.arrive.forward, BUS_STOP_SHAPE.arrive.right), heading: BUS_STOP.heading + Math.PI }
}

/** 그네의 모양: 가로대의 높이(흔들리는 축), 의자의 높이, 두 자리의 옆 간격, 틀의 반 너비와 다리가 벌어진 정도(m) */
export const SWING = { pivot: 2.35, seat: 0.5, seatSide: 0.36, halfWidth: 1.15, legSpread: 0.95 }
/** 그네가 한 번 갔다 오는 시간(초)과, 가만히 있을 때 / 발을 굴렀을 때의 흔들림(라디안) */
export const SWING_PERIOD = 3.1
export const SWING_ANGLE = { idle: 0.1, kicked: 0.3 }

/** 편의점의 모양: 가게의 너비와 깊이, 조리기가 놓인 자리(가게 가운데에서 옆으로, 앞으로) */
export const STORE = { width: 5.6, depth: 3.2, height: 2.7, cookerSide: 2.1, cookerForward: 2.25, awning: 1.5 }

/** 편의점의 한 점: 가게 가운데에서 옆(앞에서 볼 때 가게의 왼쪽이 +)과 앞으로 얼마나 떨어졌는지 */
export function storePoint(store: StorePlace, side: number, forward: number): { x: number; z: number } {
  return {
    x: store.x + Math.cos(store.heading) * side + Math.sin(store.heading) * forward,
    z: store.z - Math.sin(store.heading) * side + Math.cos(store.heading) * forward,
  }
}

export interface Spot {
  id: string
  kind: 'seat' | 'warm' | 'stall' | 'instrument' | 'pose'
  /** 딸린 거점 (예: 'bonfire-0', 'stage-1') */
  hub: string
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
  /** 그네의 자리이면 그 그네의 번호 */
  swing?: number
}

const INSTRUMENT_LABEL: Record<InstrumentKind, string> = {
  piano: '피아노 치기',
  guitar: '기타 치기',
  bells: '종 치기',
  drum: '북 치기',
}
const FOOD_LABEL: Record<FoodKind, string> = { bungeoppang: '붕어빵 받기', eomuk: '어묵 받기', ramen: '라면 끓이기' }

/** 자리의 이름. 서버(server/server.js)는 앞머리(seat, warm, play)만 보고 정원을 정한다 */
export const spotId = {
  seat: (bench: number, side: 'a' | 'b') => `seat-${bench}-${side}`,
  table: (table: number, side: 'a' | 'b') => `seat-table-${table}-${side}`,
  bonfire: (index: number) => `warm-fire-${index}`,
  stove: (index: number) => `warm-stove-${index}`,
  stall: (index: number) => `stall-${index}`,
  instrument: (stage: number, kind: InstrumentKind) => `play-${stage}-${kind}`,
}

function buildSpots(): Spot[] {
  const spots: Spot[] = []
  // 벤치마다 두 자리
  BENCHES.forEach((bench, b) => {
    const sideX = Math.cos(bench.heading)
    const sideZ = -Math.sin(bench.heading)
    for (const offset of [-0.4, 0.4]) {
      spots.push({
        id: spotId.seat(b, offset < 0 ? 'a' : 'b'),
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
  TABLES.forEach((table, t) => {
    for (const side of [-1, 1]) {
      spots.push({
        id: spotId.table(t, side < 0 ? 'a' : 'b'),
        kind: 'seat',
        hub: `table-${t}`,
        x: table.x + Math.cos(table.heading) * side * 0.95,
        z: table.z - Math.sin(table.heading) * side * 0.95,
        heading: table.heading + (side < 0 ? Math.PI / 2 : -Math.PI / 2),
        reach: 1.5,
        capacity: 1,
        label: '앉기',
        seatHeight: 0.42,
      })
    }
  })
  // 불가: 가까이 있으면 그 자리에서 불을 보고 손을 쬔다
  BONFIRES.forEach((fire, i) => {
    spots.push({ id: spotId.bonfire(i), kind: 'warm', hub: `bonfire-${i}`, x: fire.x, z: fire.z, heading: 0, reach: 2.7, capacity: 12, label: '손 쬐기' })
  })
  STOVES.forEach((stove, i) => {
    spots.push({ id: spotId.stove(i), kind: 'warm', hub: `stove-${i}`, x: stove.x, z: stove.z, heading: 0, reach: 2.1, capacity: 8, label: '손 쬐기' })
  })
  // 포장마차: 앞에 서면 음식을 받는다
  STALLS.forEach((stall, i) => {
    spots.push({
      id: spotId.stall(i),
      kind: 'stall',
      hub: `stalls-${stall.group}`,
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
  STAGES.forEach((stage, s) => {
    for (const instrument of stage.instruments) {
      spots.push({
        id: spotId.instrument(s, instrument.kind),
        kind: 'instrument',
        hub: `stage-${s}`,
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
  })
  // 그네: 두 자리. 강 쪽을 보고 나란히 앉는다
  SWINGS.forEach((swing, i) => {
    for (const side of [-1, 1]) {
      spots.push({
        id: `seat-swing-${i}-${side < 0 ? 'a' : 'b'}`,
        kind: 'seat',
        hub: `swing-${i}`,
        x: swing.x + Math.cos(swing.heading) * side * SWING.seatSide,
        z: swing.z - Math.sin(swing.heading) * side * SWING.seatSide,
        heading: swing.heading,
        reach: 1.7,
        capacity: 1,
        label: '그네에 앉기',
        seatHeight: SWING.seat,
        swing: i,
      })
    }
  })
  // 편의점의 라면 조리기: 앞에 서면 라면을 끓여 받는다(포장마차처럼 자리를 차지하지 않는다)
  STORES.forEach((store, i) => {
    spots.push({
      id: `stall-ramen-${i}`,
      kind: 'stall',
      hub: `store-${i}`,
      ...storePoint(store, STORE.cookerSide, STORE.cookerForward + 1.15),
      heading: store.heading + Math.PI,
      reach: 1.4,
      capacity: 6,
      label: FOOD_LABEL.ramen,
      food: 'ramen',
    })
  })
  // 포토존: 서거나 앉으면 정해진 쪽을 바라본다
  PHOTO_ZONES.forEach((zone, i) => {
    const sides = zone.kind === 'tunnel' ? [-0.55, 0.55] : zone.kind === 'moon' ? [-0.32, 0.32] : [-0.45, 0.45]
    sides.forEach((side, k) => {
      const at = photoZonePoint(zone, side, zone.kind === 'wreath' ? -0.65 : zone.kind === 'moon' ? 0.05 : 0)
      spots.push({
        id: `seat-photo-${i}-${k === 0 ? 'a' : 'b'}`,
        kind: zone.kind === 'moon' ? 'seat' : 'pose',
        hub: `photo-${i}`,
        x: at.x,
        z: at.z,
        heading: zone.heading,
        reach: zone.kind === 'moon' ? 1.9 : 1.3,
        capacity: 1,
        label: zone.kind === 'moon' ? '달에 앉기' : zone.kind === 'tunnel' ? '사진 자리에 서기' : '리스 뒤에 서기',
        seatHeight: zone.kind === 'moon' ? MOON_SEAT_HEIGHT : undefined,
      })
    })
  })
  return spots
}

/** 버스 정류장 온열 의자의 자리 이름 */
export const BUS_BENCH_HUB = 'bus-bench'

/** 버스 정류장의 온열 의자: 두 자리. 버스가 오는 길 쪽을 보고 앉는다 */
function busBenchSpots(): Spot[] {
  const { shelter, bench } = BUS_STOP_SHAPE
  return [-0.55, 0.55].map((offset, i) => ({
    id: `seat-bus-${i === 0 ? 'a' : 'b'}`,
    kind: 'seat' as const,
    hub: BUS_BENCH_HUB,
    ...busStopPoint(shelter.forward + bench.along + offset, shelter.right + 0.36),
    heading: BUS_STOP.heading + Math.PI / 2,
    reach: 1.4,
    capacity: 1,
    label: '따뜻한 의자에 앉기',
    seatHeight: 0.42,
  }))
}

export const SPOTS: Spot[] = [...buildSpots(), ...busBenchSpots()]

const SPOT_BY_ID = new Map(SPOTS.map((spot) => [spot.id, spot]))

export function getSpot(id: string | null | undefined): Spot | undefined {
  return id ? SPOT_BY_ID.get(id) : undefined
}

/** 한 거점에 딸린 자리들의 이름 (그 거점에 모인 사람 수를 세는 데 쓴다) */
export function spotIdsOfHub(hub: string): string[] {
  return SPOTS.filter((spot) => spot.hub === hub).map((spot) => spot.id)
}

/** 큰 트리가 길을 막는 반지름(m): 맨 아래 가지의 너비 */
export function bigTreeRadius(tree: BigTreePlace): number {
  return tree.height * 0.24
}

/** 통과할 수 없는 거점의 물건들 (둥근 장애물) */
export function hubObstacles(): { x: number; z: number; radius: number }[] {
  const list: { x: number; z: number; radius: number }[] = []
  for (const tree of BIG_TREES) list.push({ x: tree.x, z: tree.z, radius: bigTreeRadius(tree) })
  for (const fire of BONFIRES) {
    list.push({ x: fire.x, z: fire.z, radius: 0.85 })
    if (fire.snowman) list.push({ ...fire.snowman, radius: 0.5 })
  }
  for (const stove of STOVES) list.push({ ...stove, radius: 0.5 })
  // 버스 정류장: 대기소의 뒷벽과 의자, 양옆의 유리벽, 표지판, 작은 눈사람
  // (버스는 걷지 못하는 차도에 잠깐 섰다 가므로 장애물로 치지 않는다)
  const shelter = BUS_STOP_SHAPE.shelter
  for (let i = 0; i <= 5; i++) {
    const forward = shelter.forward + (i / 5 - 0.5) * (shelter.length - 0.4)
    list.push({ ...busStopPoint(forward, shelter.right + 0.45), radius: 0.42 })
  }
  // 대기소의 양옆 유리벽(앞 기둥에서 뒷벽까지)
  for (const end of [-1, 1]) {
    for (const across of [-0.7, -0.25, 0.2]) {
      list.push({ ...busStopPoint(shelter.forward + end * (shelter.length / 2 - 0.1), shelter.right + across), radius: 0.2 })
    }
  }
  list.push({ ...busStopPoint(BUS_STOP_SHAPE.snowman.forward, BUS_STOP_SHAPE.snowman.right), radius: 0.4 })
  list.push({ ...busStopPoint(BUS_STOP_SHAPE.sign.forward, BUS_STOP_SHAPE.sign.right), radius: 0.16 })
  for (const box of GIFT_BOXES) list.push({ ...box, radius: 0.55 })
  for (const zone of PHOTO_ZONES) {
    if (zone.kind === 'tunnel') {
      // 아치의 기둥들: 양옆에 줄지어 서 있고, 가운데로 걸어서 지나간다
      for (let i = 0; i < TUNNEL.arches; i++) {
        const forward = (i - (TUNNEL.arches - 1) / 2) * TUNNEL.gap
        list.push({ ...photoZonePoint(zone, -TUNNEL.radius, forward), radius: 0.16 })
        list.push({ ...photoZonePoint(zone, TUNNEL.radius, forward), radius: 0.16 })
      }
    } else if (zone.kind === 'moon') {
      for (const side of [-1.5, -0.75, 0, 0.75]) list.push({ ...photoZonePoint(zone, side, 0), radius: 0.5 })
    } else {
      for (const side of [-1.1, -0.55, 0, 0.55, 1.1]) list.push({ ...photoZonePoint(zone, side, 0), radius: 0.36 })
    }
  }
  for (const rack of BIKE_RACKS) {
    // 세워 둔 자전거들과 안내판: 줄지어 선 작은 원들로 막는다
    for (const side of [-1.55, -0.8, -0.05, 0.75, 1.75]) list.push({ ...bikeRackPoint(rack, side, 0), radius: 0.55 })
    list.push({ ...bikeRackPoint(rack, BIKE_RACK.tandemSide, -0.8), radius: 0.45 })
  }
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
  for (const table of TABLES) {
    list.push({ x: table.x, z: table.z, radius: 0.55 })
    list.push({ x: table.x + Math.sin(table.heading) * 0.6, z: table.z + Math.cos(table.heading) * 0.6, radius: 0.5 })
    list.push({ x: table.x - Math.sin(table.heading) * 0.6, z: table.z - Math.cos(table.heading) * 0.6, radius: 0.5 })
  }
  for (const swing of SWINGS) {
    // 그네의 네 다리(양옆에 둘씩). 가운데로는 걸어 들어와 앉는다
    for (const side of [-1, 1]) {
      for (const forward of [-SWING.legSpread, SWING.legSpread]) {
        list.push({
          x: swing.x + Math.cos(swing.heading) * side * (SWING.halfWidth + 0.1) + Math.sin(swing.heading) * forward,
          z: swing.z - Math.sin(swing.heading) * side * (SWING.halfWidth + 0.1) + Math.cos(swing.heading) * forward,
          radius: 0.2,
        })
      }
    }
  }
  for (const store of STORES) {
    // 가게 건물: 원을 두 줄로 깔아 막는다
    for (let side = -STORE.width / 2 + 0.6; side <= STORE.width / 2 - 0.5; side += 1.1) {
      for (const forward of [-0.75, 0.75]) list.push({ ...storePoint(store, side, forward), radius: 0.95 })
    }
    // 라면 조리기
    list.push({ ...storePoint(store, STORE.cookerSide, STORE.cookerForward), radius: 0.5 })
  }
  for (const stage of STAGES) {
    for (const instrument of stage.instruments) {
      // 악기는 연주자 자리의 바로 앞에 있다
      list.push({
        x: instrument.x + Math.sin(instrument.heading) * 0.75,
        z: instrument.z + Math.cos(instrument.heading) * 0.75,
        radius: 0.42,
      })
    }
    list.push({ ...stage.pole, radius: 0.2 })
  }
  // 얼음 조각의 받침대 (가운데의 궁궐 문은 옆으로 길어서 원 셋으로 막는다)
  for (const ice of ICE_SCULPTURES) {
    if (ice.shape === 'gate') {
      for (const side of [-1.1, 0, 1.1]) {
        list.push({ x: ice.x + Math.cos(ice.heading) * side, z: ice.z - Math.sin(ice.heading) * side, radius: 0.75 })
      }
    } else list.push({ x: ice.x, z: ice.z, radius: 0.8 })
  }
  if (SNOW_GLOBE) list.push({ ...SNOW_GLOBE, radius: 0.5 })
  return list
}

/** 다른 장식(가로등, 나무, 가게 앞 소품)이 들어오면 안 되는 거점의 둘레 */
export function hubClearZones(): { x: number; z: number; radius: number }[] {
  return [
    ...BIG_TREES.map((tree) => ({ x: tree.x, z: tree.z, radius: bigTreeRadius(tree) + 3.5 })),
    ...BONFIRES.map((fire) => ({ x: fire.x, z: fire.z, radius: 5 })),
    ...STALL_GROUPS.map((group) => ({ x: group.x, z: group.z, radius: 4 + group.count * 1.6 })),
    ...STOVES.map((stove) => ({ ...stove, radius: 3 })),
    ...GIFT_BOXES.map((box) => ({ ...box, radius: 2 })),
    ...PHOTO_ZONES.map((zone) => ({ x: zone.x, z: zone.z, radius: zone.kind === 'tunnel' ? 7.5 : 4.5 })),
    ...BIKE_RACKS.map((rack) => ({ x: rack.x, z: rack.z, radius: 4 })),
    ...TABLES.map((table) => ({ x: table.x, z: table.z, radius: 2.5 })),
    ...STAGES.map((stage) => ({ x: stage.x, z: stage.z, radius: stage.layout === 'arc' ? 5.5 : 5 })),
    ...BENCHES.map((b) => ({ x: b.x, z: b.z, radius: 2 })),
    ...HUB_DECOR.map((d) => ({ x: d.x, z: d.z, radius: 1.5 })),
    ...SWINGS.map((swing) => ({ x: swing.x, z: swing.z, radius: 4 })),
    ...STORES.map((store) => ({ ...storePoint(store, 0, 2), radius: 7.5 })),
    // 가게 뒤: 지붕 위로 나무가 솟아 보이지 않게 비워 둔다
    ...STORES.map((store) => ({ ...storePoint(store, 0, -4), radius: 6.5 })),
    ...(ICE_GARDEN ? [{ x: ICE_GARDEN.x, z: ICE_GARDEN.z, radius: ICE_RING_RADIUS + 3.5 }] : []),
    ...(SNOW_GLOBE ? [{ ...SNOW_GLOBE, radius: 2.5 }] : []),
    // 버스 정류장의 보도
    { ...busStopPoint(0, 3.6), radius: 7 },
    { ...busStopPoint(4.5, 3.2), radius: 4 },
  ]
}
