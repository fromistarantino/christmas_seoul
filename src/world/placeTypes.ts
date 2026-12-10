/**
 * 머무는 자리(거점)의 모양을 적는 틀. 어느 맵이든 같은 틀로 자리를 적는다.
 * 맵마다의 실제 자리는 src/maps/<맵 이름>/places.ts에 있고, 그것을 읽어 쓰는 쪽은 world/places.ts다.
 *
 * 방향 약속: 북쪽 = -z, 동쪽 = +x. heading은 0이면 +z(남쪽), 파이면 -z(북쪽)를 본다.
 */

/** 받아 드는 음식. ramen은 편의점 앞 조리기에서 끓여 받는 한강 라면이다(앉아서 먹는다) */
export type FoodKind = 'bungeoppang' | 'eomuk' | 'ramen'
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
 * 자전거 대여소: 거치대에 1인용 자전거 몇 대와 2인용 자전거 한 대가 서 있다.
 * 스페이스로 빌려 타고, 내리면 자전거는 그 자리에 1분 서 있다가 사라진다. heading은 세워 둔 자전거의 앞바퀴가 향하는 방향
 */
export interface BikeRackPlace {
  x: number
  z: number
  heading: number
}

/**
 * 그네 벤치: 나무 틀에 매단 2인용 의자. heading은 앉아서 바라보는 방향(강 쪽)
 * 스페이스로 앉으면 천천히 흔들리고, X로 발을 구르면 잠깐 더 크게 흔들린다.
 */
export interface SwingPlace {
  x: number
  z: number
  heading: number
}

/**
 * 작은 편의점: 불 켜진 가게와 그 앞의 라면 조리기. heading은 가게 앞면이 보는 방향
 * 조리기 앞에서 스페이스를 누르면 5초 뒤 라면 그릇을 받는다. 먹을 탁자는 tables에 따로 적는다.
 */
export interface StorePlace {
  x: number
  z: number
  heading: number
}

/** 빛 축제 조형물의 모양 */
export type LightShape = 'star' | 'moon' | 'snowflake' | 'deer' | 'gift' | 'lantern'

/**
 * 빛 축제: 물길을 따라 물 위에 띄운 조형물들과, 물가 통로에 세운 빛의 터널.
 * 조형물은 목록의 순서대로(상류에서 하류로) 초저녁에 하나씩 켜진다.
 */
export interface LightFestivalPlace {
  sculptures: { shape: LightShape; x: number; z: number }[]
  /** 빛의 터널: 동서로 놓인 통로 위. x0에서 x1까지, 가운데 줄이 z */
  tunnel?: { x0: number; x1: number; z: number }
}

/** 얼음 조각 공원: 조각들이 (x, z)를 가운데로 반달 모양으로 늘어선다. heading은 조각들이 바라보는 방향 */
export interface IceGardenPlace {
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
  /** 전망 좋은 그네 (없는 맵도 있다) */
  swings?: SwingPlace[]
  /** 편의점과 라면 조리기 (없는 맵도 있다) */
  stores?: StorePlace[]
  /** 빛 축제 조형물 (청계천에만 있다) */
  lightFestival?: LightFestivalPlace
  /** 얼음 조각 공원 (없는 맵도 있다) */
  iceGarden?: IceGardenPlace
  /** 스노우볼: 눈에 잘 띄지 않는 곳에 하나. 들여다보면 지금 맵의 작은 모형이 들어 있다 */
  snowGlobe?: { x: number; z: number }
}
