/**
 * 월드 상태의 일부: 스케이트장.
 *
 * 얼음 위에 있는지는 자리만 보고 안다(따로 타고 내리는 키가 없다). 그래서 다른 접속자가 얼음 위에 있는지도
 * 전해 받은 위치만으로 알 수 있고, 서버에 새로 알릴 것이 거의 없다.
 *
 * 같이 타기: 얼음 위의 두 사람이 가까이서 비슷한 방향으로 2초 넘게 나란히 가면 손을 잡는다. 멀어지면 풀린다.
 * 손을 잡았는지는 저마다의 화면이 위치를 보고 따로 셈한다(같은 규칙이라 거의 같은 때에 잡힌다).
 */
import { ACTIVE_MAP } from '../maps'
import { activeGesture, listCharacters, type CharacterState } from './characters'
import { registerInteractableProvider } from './interact'
import { worldNow } from './time'
import { groundHeight } from './walkArea'

/** 이 맵의 스케이트장. 없는 맵은 null */
export const RINK = ACTIVE_MAP.rink ?? null

/** 스케이트의 빠르기(m/s): 보통과, Shift를 눌러 힘껏 밀 때 */
export const SKATE_SPEED = 4.0
export const SKATE_FAST_SPEED = 5.4
/** 빨라지는 정도와 저절로 느려지는 정도(초당 비율). 작을수록 오래 미끄러진다 */
export const SKATE_PUSH = 0.95
export const SKATE_GLIDE = 0.32
/** 손을 잡기까지 나란히 가야 하는 시간(초), 잡히는 거리와 풀리는 거리(m), 나란하다고 보는 방향 차이(라디안) */
const PAIR_SECONDS = 2
const PAIR_NEAR = 1.8
const PAIR_FAR = 2.8
const PAIR_ANGLE = 0.7
/** 같이 돌기: 한 바퀴 반쯤 도는 시간(초)과 도는 빠르기(라디안/초) */
export const SPIN_SECONDS = 3.6
export const SPIN_RATE = 2.6

/** (x, z)가 얼음 위인지 (경사로는 얼음이 아니다) */
export function isOnIce(x: number, z: number): boolean {
  if (!RINK) return false
  const [west, east, north, south] = RINK.rect
  return x > west && x < east && z > north && z < south && Math.abs(groundHeight(x, z) - RINK.y) < 0.06
}

/** (x, z)가 스케이트장(얼음과 경사로)의 네모 안인지: 자전거가 들어오지 못하게 하는 데 쓴다 */
export function inRinkArea(x: number, z: number): boolean {
  if (!RINK) return false
  const [west, east, north, south] = RINK.rect
  return x > west && x < east && z > north && z < south && groundHeight(x, z) < RINK.ramp.topY - 0.1
}

interface Track {
  x: number
  z: number
  /** 어림한 빠르기(m/s) */
  speed: number
  seen: number
}

const tracks = new Map<string, Track>()
/** 나란히 간 시간(초). 열쇠는 두 이름표를 이은 것 */
const together = new Map<string, number>()
/** 손을 잡은 짝: 이름표 → 짝의 이름표 */
const partners = new Map<string, string>()
let sampleClock = 0

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

/** 손을 잡은 짝의 이름표. 없으면 undefined */
export function skatePartner(id: string): string | undefined {
  return partners.get(id)
}

/**
 * 프레임마다 한 번 부른다: 얼음 위의 사람들을 보고 누가 누구와 손을 잡았는지 고친다.
 */
export function tickSkatePairs(characters: readonly CharacterState[], dt: number) {
  if (!RINK) return
  sampleClock += dt
  const sample = sampleClock >= 0.25
  const onIce: CharacterState[] = []
  for (const c of characters) {
    if (!isOnIce(c.x, c.z)) {
      tracks.delete(c.id)
      continue
    }
    onIce.push(c)
    let track = tracks.get(c.id)
    if (!track) tracks.set(c.id, (track = { x: c.x, z: c.z, speed: 0, seen: 0 }))
    if (sample) {
      // 위치는 띄엄띄엄 오므로 0.25초마다 견주어 빠르기를 어림한다.
      const speed = Math.hypot(c.x - track.x, c.z - track.z) / sampleClock
      track.speed += (speed - track.speed) * 0.6
      track.x = c.x
      track.z = c.z
    }
    track.seen = 1
  }
  if (sample) sampleClock = 0

  // 풀기: 짝이 나갔거나, 얼음 밖으로 나갔거나, 멀어졌다.
  for (const [id, other] of partners) {
    const a = onIce.find((c) => c.id === id)
    const b = onIce.find((c) => c.id === other)
    if (!a || !b || Math.hypot(a.x - b.x, a.z - b.z) > PAIR_FAR) {
      partners.delete(id)
      partners.delete(other)
    }
  }
  // 잡기: 가까이서 비슷한 쪽으로 함께 움직이는 두 사람
  const seen = new Set<string>()
  for (let i = 0; i < onIce.length; i++) {
    for (let j = i + 1; j < onIce.length; j++) {
      const a = onIce[i]
      const b = onIce[j]
      if (partners.has(a.id) || partners.has(b.id)) continue
      // 혼자 접속했을 때 돌아다니는 캐릭터(NPC)는 사람과 손을 잡지 않는다(같이 돌기를 따라 하지 못하므로).
      if (a.id.startsWith('npc-') !== b.id.startsWith('npc-')) continue
      const key = pairKey(a.id, b.id)
      const turn = Math.abs(Math.atan2(Math.sin(a.heading - b.heading), Math.cos(a.heading - b.heading)))
      const moving = (tracks.get(a.id)?.speed ?? 0) > 0.8 && (tracks.get(b.id)?.speed ?? 0) > 0.8
      if (Math.hypot(a.x - b.x, a.z - b.z) < PAIR_NEAR && turn < PAIR_ANGLE && moving) {
        seen.add(key)
        const time = (together.get(key) ?? 0) + dt
        if (time >= PAIR_SECONDS) {
          partners.set(a.id, b.id)
          partners.set(b.id, a.id)
          together.delete(key)
        } else {
          together.set(key, time)
        }
      }
    }
  }
  for (const key of together.keys()) if (!seen.has(key)) together.delete(key)
}

/**
 * 손을 잡은 짝이 어느 쪽에 있는지: 왼쪽이면 -1, 오른쪽이면 +1, 짝이 없으면 0.
 * (캐릭터가 그쪽 손을 내민다)
 */
export function handSide(c: CharacterState, partner: CharacterState | undefined): number {
  if (!partner) return 0
  // 캐릭터의 오른손 쪽은 세계에서 (cos h, -sin h) 방향이다.
  const right = (partner.x - c.x) * Math.cos(c.heading) - (partner.z - c.z) * Math.sin(c.heading)
  return right >= 0 ? 1 : -1
}

// 손을 잡고 있는 동안에는 스페이스로 '같이 돌기'를 할 수 있다(화면 아래에 안내가 뜬다).
if (RINK) {
  registerInteractableProvider(() => {
    const me = listCharacters().find((c) => c.isLocal)
    if (!me || !partners.has(me.id) || activeGesture(me, worldNow())) return []
    return [{ id: 'skate-spin', kind: 'spin', x: me.x, z: me.z, reach: 2, label: '같이 돌기', index: 0 }]
  })
}
