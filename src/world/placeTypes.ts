/**
 * 머무는 자리(거점)의 모양을 적는 틀. 어느 맵이든 같은 틀로 자리를 적는다.
 * 맵마다의 실제 자리는 src/maps/<맵 이름>/places.ts에 있고, 그것을 읽어 쓰는 쪽은 world/places.ts다.
 *
 * 방향 약속: 북쪽 = -z, 동쪽 = +x. heading은 0이면 +z(남쪽), 파이면 -z(북쪽)를 본다.
 */

export type FoodKind = 'bungeoppang' | 'eomuk'
export type InstrumentKind = 'piano' | 'guitar' | 'bells' | 'drum'

export const NORTH = Math.PI
export const SOUTH = 0
export const EAST = Math.PI / 2
export const WEST = -Math.PI / 2

export interface BigTreePlace {
  x: number
  z: number
  /** 나무의 높이(m). 전구와 장식의 수도 높이에 맞춰 줄어든다 */
  height: number
}

export interface BonfirePlace {
  x: number
  z: number
  /** 불 옆에 세워 둔 눈사람(받은 에셋) */
  snowman?: { x: number; z: number }
}

export interface StallPlace {
  x: number
  z: number
  /** 손님 쪽(앞)을 보는 방향 */
  heading: number
  food: FoodKind
  /** 같은 줄에 선 포장마차끼리 같은 번호다 (소리와 비워 둘 둘레를 줄 단위로 다룬다) */
  group: number
}

export interface InstrumentPlace {
  kind: InstrumentKind
  /** 연주자가 서는(앉는) 자리 */
  x: number
  z: number
  /** 연주자가 보는 방향 (악기와 관객 쪽) */
  heading: number
}

export interface StagePlace {
  x: number
  z: number
  /** 관객 쪽을 보는 방향 */
  heading: number
  /** arc: 관객을 향해 벌어진 반원 / row: 벽을 등지고 한 줄 (폭이 좁은 물가용) */
  layout: 'arc' | 'row'
  instruments: InstrumentPlace[]
  /** 연주자들 뒤에 선 조명 기둥 */
  pole: { x: number; z: number }
}

const INSTRUMENT_KINDS: InstrumentKind[] = ['piano', 'guitar', 'bells', 'drum']

export function makeStage(x: number, z: number, heading: number, layout: 'arc' | 'row'): StagePlace {
  const fx = Math.sin(heading)
  const fz = Math.cos(heading)
  const sideX = Math.cos(heading)
  const sideZ = -Math.sin(heading)
  if (layout === 'row') {
    // 네 자리를 옆으로 2.1m씩 띄워 한 줄로 놓는다. 모두 관객 쪽을 본다.
    const instruments = INSTRUMENT_KINDS.map((kind, i) => ({
      kind,
      x: x + sideX * (i - 1.5) * 2.1,
      z: z + sideZ * (i - 1.5) * 2.1,
      heading,
    }))
    return { x, z, heading, layout, instruments, pole: { x: x - fx * 0.55, z: z - fz * 0.55 } }
  }
  // 반원의 중심(관객이 서는 쪽)
  const cx = x + fx * 1.2
  const cz = z + fz * 1.2
  const instruments = INSTRUMENT_KINDS.map((kind, i) => {
    // 관객을 향해 벌어진 반원 위에 네 자리를 고르게 놓는다.
    const angle = ((i - 1.5) / 3) * 2.1
    const dx = -(Math.cos(angle) * fx + Math.sin(angle) * fz)
    const dz = -(Math.cos(angle) * fz - Math.sin(angle) * fx)
    const px = cx + dx * 3.0
    const pz = cz + dz * 3.0
    return { kind, x: px, z: pz, heading: Math.atan2(cx - px, cz - pz) }
  })
  return { x, z, heading, layout, instruments, pole: { x: x - fx * 2.6, z: z - fz * 2.6 } }
}

/** 벤치 하나: 가운데 자리, 앉아서 보는 방향, 모양 */
export interface BenchPlace {
  x: number
  z: number
  heading: number
  /** wood: 등받이가 있는 나무 벤치(받은 에셋), kenney: Holiday Kit의 벤치 */
  model: 'wood' | 'kenney'
  /** 어느 거점에 딸린 벤치인지 (예: 'bonfire-0'). 불가의 사람 수를 세는 데 쓴다 */
  hub: string
}

/**
 * 포토존: 사진을 찍고 싶어지는 상징물. 모양은 scene/props/PhotoZones.tsx가 도형으로 만든다.
 *  - tunnel: 걸어서 지나가는 빛 터널 (길이 10m). heading은 터널이 뻗은 방향
 *  - moon:   안에 앉을 수 있는 큰 초승달. heading은 달의 앞면이 보는 방향
 *  - wreath: 뒤에 서면 액자처럼 둘러 주는 큰 리스. heading은 리스의 앞면이 보는 방향
 */
export interface PhotoZonePlace {
  kind: 'tunnel' | 'moon' | 'wreath'
  x: number
  z: number
  heading: number
}

/**
 * 창문 속 풍경을 붙이는 벽의 자리(scripts/map_tools/window_spots.py가 만든다).
 * x, y, z는 창 가운데의 벽 위 자리, nx, nz는 벽에서 길 쪽으로 나오는 방향,
 * kind는 장면의 종류(0 트리, 1 벽난로, 2 식탁의 가족, 3 창가의 고양이, 4 TV, 5 눈꽃 장식)
 */
export interface WindowSpot {
  x: number
  y: number
  z: number
  nx: number
  nz: number
  kind: number
}

/**
 * 자전거 대여소: 거치대에 1인용 자전거 몇 대와 2인용 자전거 한 대가 서 있다.
 * 스페이스로 빌려 타고, 내리면 자전거는 그 자리에 1분 서 있다가 사라진다. heading은 세워 둔 자전거의 앞바퀴가 향하는 방향
 */
export interface BikeRackPlace {
  x: number
  z: number
  heading: number
}

/** 맵 하나에 놓는 거점의 목록 전부. 목록의 순서가 자리의 이름(번호)이 되므로, 새 자리는 끝에 더한다. */
export interface MapPlaces {
  bigTrees: BigTreePlace[]
  bonfires: BonfirePlace[]
  stalls: StallPlace[]
  /** 드럼통 난로 */
  stoves: { x: number; z: number }[]
  /** 포장마차 앞의 나무 탁자. heading은 긴 변과 직각인 방향 */
  tables: { x: number; z: number; heading: number }[]
  stages: StagePlace[]
  benches: BenchPlace[]
  /** 거점 옆에 손으로 놓는 장식. 이름은 scene/props/Decor.tsx의 모델 목록과 짝을 이룬다 */
  hubDecor: { name: string; x: number; z: number; scale?: number }[]
  giftBoxes: { x: number; z: number }[]
  photoZones: PhotoZonePlace[]
  bikeRacks: BikeRackPlace[]
}
