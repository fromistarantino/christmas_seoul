/**
 * 월드 상태의 일부: 스페이스 키로 '쓰는 것'들 가운데 머무는 자리(벤치, 불가, 악기)가 아닌 것.
 * 선물 상자, 자전거 대여 구역, 서 있는 자전거, 버스 정류장, 스케이트장의 같이 돌기, 눈썰매가 여기에 등록된다.
 * 가까이 가면 화면 아래에 안내가 뜨고, 스페이스를 누르면 종류에 맞는 일이 일어난다.
 */
import { groundHeight } from './walkArea'

export type InteractKind = 'gift' | 'bike' | 'tandem' | 'ride' | 'bus' | 'spin' | 'sled' | 'sledback' | 'donate' | 'globe'

export interface Interactable {
  id: string
  kind: InteractKind
  x: number
  z: number
  /** 이 거리(m) 안으로 다가오면 쓸 수 있다 */
  reach: number
  /** 화면 아래 안내에 나오는 말 */
  label: string
  /** 종류마다 쓰는 번호 (몇 번째 상자인지 등) */
  index: number
  /** 종류마다 쓰는 이름표 (뒷자리에 탈 때: 운전하는 캐릭터) */
  ref?: string
}

const fixed: Interactable[] = []
/** 그때그때 달라지는 것(누가 세워 둔 2인용 자전거의 뒷자리 등)을 내놓는 함수들 */
const providers: (() => Interactable[])[] = []

/** 늘 그 자리에 있는 것을 등록한다. */
export function registerInteractables(items: Interactable[]) {
  fixed.push(...items)
}

/** 그때그때 달라지는 것을 내놓는 함수를 등록한다. */
export function registerInteractableProvider(provider: () => Interactable[]) {
  providers.push(provider)
}

/**
 * (x, z)에서 쓸 수 있는 가장 가까운 것. 없으면 null.
 * score는 '거리 / 닿는 거리'로, 머무는 자리와 견줄 때 쓴다(작을수록 가깝다).
 */
export function nearestInteractable(x: number, z: number): { item: Interactable; score: number } | null {
  let best: Interactable | null = null
  let bestScore = Infinity
  const here = groundHeight(x, z)
  const consider = (item: Interactable) => {
    const distance = Math.hypot(item.x - x, item.z - z)
    if (distance > item.reach) return
    // 청계천의 물가처럼 높이가 다른 단에 있는 것은 쓸 수 없다.
    if (Math.abs(groundHeight(item.x, item.z) - here) > 1) return
    const score = distance / item.reach
    if (score < bestScore) {
      best = item
      bestScore = score
    }
  }
  for (const item of fixed) consider(item)
  for (const provider of providers) for (const item of provider()) consider(item)
  return best ? { item: best, score: bestScore } : null
}

/**
 * 화면에서 클릭한 방향(카메라에서 나가는 반직선)이 가리키는 것. 없으면 null.
 * 물건의 가운데(바닥에서 0.5m 위)를 반직선이 0.7m 안으로 스쳐 지나가면 가리킨 것으로 본다.
 */
export function interactableOnRay(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
): Interactable | null {
  let best: Interactable | null = null
  let bestAlong = Infinity
  const consider = (item: Interactable) => {
    const cx = item.x - ox
    const cy = groundHeight(item.x, item.z) + 0.5 - oy
    const cz = item.z - oz
    const along = cx * dx + cy * dy + cz * dz
    if (along <= 0 || along >= bestAlong) return
    const off = Math.hypot(cx - dx * along, cy - dy * along, cz - dz * along)
    if (off < 0.7) {
      best = item
      bestAlong = along
    }
  }
  for (const item of fixed) consider(item)
  for (const provider of providers) for (const item of provider()) consider(item)
  return best
}
