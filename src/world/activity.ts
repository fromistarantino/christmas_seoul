/**
 * 월드 상태의 일부: 캐릭터가 머무는 자리를 쓰는 일(앉기, 손 쬐기, 음식 받기, 연주하기)과 눈 발자국.
 * 내 캐릭터와 NPC(나중에는 다른 접속자)가 같은 함수를 쓴다.
 */
import { countAtSpot, listCharacters, type CharacterState } from './characters'
import { getSpot, SPOTS, type Spot } from './places'
import { groundHeight } from './walkArea'

/** 받은 음식을 들고 있는 시간(초) */
export const FOOD_SECONDS = 50
/** 라면: 끓는 시간(초), 받은 뒤 들고 있을 수 있는 시간(초), 앉아서 다 먹는 데 걸리는 시간(초), 다 먹고 볼이 발그레한 시간(초) */
export const RAMEN_COOK_SECONDS = 5
export const RAMEN_HOLD_SECONDS = 90
export const RAMEN_EAT_SECONDS = 16
export const RAMEN_FLUSH_SECONDS = 12

/** 지금 손에 들고 있는 음식 (라면이 아직 끓는 중이면 null) */
export function heldFood(c: CharacterState, nowMs: number): CharacterState['holding'] {
  return c.holding && nowMs >= (c.holdingFromMs ?? 0) ? c.holding : null
}

/** 라면이 끓기를 기다리는 중인지 */
export function isCooking(c: CharacterState, nowMs: number): boolean {
  return c.holding === 'ramen' && nowMs < (c.holdingFromMs ?? 0)
}

/** 앉아서 라면을 먹는 중인지 */
export function isEating(c: CharacterState, nowMs: number): boolean {
  return !!c.eatingSinceMs && c.holding === 'ramen' && nowMs < c.holdingUntilMs
}

/** 그 자리에 빈 곳이 있는지 */
function hasRoom(spot: Spot): boolean {
  return countAtSpot(spot.id) < spot.capacity
}

/** 캐릭터가 지금 쓸 수 있는 가장 가까운 자리. 없으면 null */
export function nearestSpot(c: CharacterState, nowMs: number): Spot | null {
  let best: Spot | null = null
  let bestScore = Infinity
  for (const spot of SPOTS) {
    const distance = Math.hypot(spot.x - c.x, spot.z - c.z)
    if (distance > spot.reach || !hasRoom(spot)) continue
    // 청계천의 물가처럼 높이가 다른 단에 있는 자리는 쓸 수 없다.
    if (Math.abs(groundHeight(spot.x, spot.z) - groundHeight(c.x, c.z)) > 1) continue
    // 이미 같은 음식을 들고 있으면 그 포장마차는 건너뛴다.
    if (spot.kind === 'stall' && c.holding === spot.food && nowMs < c.holdingUntilMs - 5000) continue
    // 벤치와 악기처럼 딱 한 자리인 것을, 둘레가 넓은 불가보다 먼저 고른다.
    const score = distance / spot.reach + (spot.kind === 'warm' ? 0.35 : 0)
    if (score < bestScore) {
      best = spot
      bestScore = score
    }
  }
  return best
}

/**
 * 자리를 쓴다. 쓰지 못했으면 false.
 *  - 앉기, 연주: 그 자리로 옮겨 앉는다(선다).
 *  - 손 쬐기: 선 자리에서 불을 바라본다.
 *  - 포장마차: 음식을 받아 든다. 자리를 차지하지는 않는다.
 */
export function enterSpot(c: CharacterState, spot: Spot, nowMs: number): boolean {
  if (!hasRoom(spot)) return false
  if (spot.kind === 'stall') {
    c.holding = spot.food ?? null
    // 라면은 5초 끓인 뒤에 손에 들린다.
    c.holdingFromMs = spot.food === 'ramen' ? nowMs + RAMEN_COOK_SECONDS * 1000 : 0
    c.holdingUntilMs = spot.food === 'ramen' ? c.holdingFromMs + RAMEN_HOLD_SECONDS * 1000 : nowMs + FOOD_SECONDS * 1000
    c.eatingSinceMs = 0
    c.heading = Math.atan2(spot.x - c.x, spot.z - c.z) + Math.PI
    // 받는 순간 꾸벅 인사한다.
    c.gesture = 'bow'
    c.gestureStartedMs = nowMs
    return true
  }
  c.spotId = spot.id
  if (spot.kind === 'warm') {
    c.heading = Math.atan2(spot.x - c.x, spot.z - c.z)
  } else {
    c.x = spot.x
    c.z = spot.z
    c.heading = spot.heading
  }
  return true
}

/** 쓰던 자리에서 나온다. 앉아 있었다면 일어설 자리(의자 앞)를 돌려준다. */
export function leaveSpot(c: CharacterState): { x: number; z: number } | null {
  const spot = getSpot(c.spotId)
  c.spotId = null
  // 서서 찍는 사진 자리에서는 그 자리에서 그대로 걸어 나간다.
  if (!spot || spot.kind === 'warm' || spot.kind === 'stall' || spot.kind === 'pose') return null
  // 벤치에서는 앞으로, 악기에서는 뒤로 물러나며 일어선다(악기는 연주자 앞에 놓여 있다).
  const step = spot.kind === 'instrument' ? -0.7 : 0.75
  return { x: spot.x + Math.sin(spot.heading) * step, z: spot.z + Math.cos(spot.heading) * step }
}

/** 캐릭터가 쓰고 있는 자리 */
export function spotOf(c: CharacterState): Spot | null {
  return getSpot(c.spotId) ?? null
}

/** 매 프레임: 다 먹은 음식을 치우고, 불가에서 멀어진 캐릭터는 손 쬐기를 끝낸다. */
export function tickActivities(nowMs: number) {
  for (const c of listCharacters()) {
    const spot = getSpot(c.spotId)
    if (c.holding === 'ramen') {
      // 라면: 그릇을 들고 앉으면 먹기 시작한다. 먹기 시작하면 RAMEN_EAT_SECONDS 뒤에 그릇이 빈다.
      // (누가 어디 앉았는지와 무엇을 들었는지는 모두에게 전해지므로, 화면마다 같은 때에 먹고 같은 때에 끝난다)
      const seated = spot?.kind === 'seat'
      if (seated && !c.eatingSinceMs && nowMs >= (c.holdingFromMs ?? 0)) {
        c.eatingSinceMs = nowMs
        c.holdingUntilMs = Math.min(c.holdingUntilMs, nowMs + RAMEN_EAT_SECONDS * 1000)
      } else if (!seated && c.eatingSinceMs) {
        c.eatingSinceMs = 0
      }
      // 다 먹었다: 볼이 잠깐 발그레해진다.
      if (nowMs >= c.holdingUntilMs && c.eatingSinceMs) c.flushUntilMs = nowMs + RAMEN_FLUSH_SECONDS * 1000
    }
    if (c.holding && nowMs >= c.holdingUntilMs) {
      c.holding = null
      c.eatingSinceMs = 0
    }
    if (spot?.kind === 'warm' && Math.hypot(spot.x - c.x, spot.z - c.z) > spot.reach + 0.4) c.spotId = null
  }
}

/** 따뜻한 곳(모닥불, 난로, 포장마차) 가까이에 있는지. 입김과 표정에 쓴다 (0~1) */
export function cosinessAt(x: number, z: number): number {
  let best = 0
  for (const spot of SPOTS) {
    if (spot.kind !== 'warm' && spot.kind !== 'stall') continue
    const range = spot.kind === 'warm' ? spot.reach + 1.2 : 3.2
    const d = Math.hypot(spot.x - x, spot.z - z)
    best = Math.max(best, 1 - Math.min(Math.max((d - range * 0.6) / (range * 0.4), 0), 1))
  }
  return best
}

// ---------- 눈 발자국 ----------

export interface Footprint {
  x: number
  z: number
  heading: number
  /** 찍힌 시각(밀리초) */
  bornMs: number
}

/**
 * 화면에 남겨 두는 발자국의 최대 개수. 칸을 돌려 가며 써서, 넘으면 가장 오래된 것부터 덮어쓴다(개수가 늘어도 느려지지 않는다).
 * 발자국 하나가 4.5초 남으니, 420칸이면 화면 안에서 40명쯤이 함께 걸어도 모자라지 않는다
 */
export const FOOTPRINT_CAPACITY = 420

const footprints: (Footprint | null)[] = new Array(FOOTPRINT_CAPACITY).fill(null)
let footprintNext = 0
/** 발자국이 더해진 횟수. 화면이 '새 발자국이 생겼는지' 알아채는 데 쓴다. (횟수 % 칸 수)가 다음에 쓸 칸이다 */
let footprintSerial = 0

/** 발자국 하나를 찍는다. 돌려받는 값은 저장된 칸의 번호다. */
export function addFootprint(x: number, z: number, heading: number, nowMs: number): number {
  const index = footprintNext
  footprints[index] = { x, z, heading, bornMs: nowMs }
  footprintNext = (footprintNext + 1) % FOOTPRINT_CAPACITY
  footprintSerial++
  return index
}

export function getFootprints(): readonly (Footprint | null)[] {
  return footprints
}

export function getFootprintSerial(): number {
  return footprintSerial
}

/** 발자국은 찍힌 뒤 이 시간(초) 동안 또렷하게 남아 있다가, 그 뒤 FOOTPRINT_FADE_SECONDS 동안 서서히 흐려져 사라진다 */
export const FOOTPRINT_HOLD_SECONDS = 3
export const FOOTPRINT_FADE_SECONDS = 1.5
