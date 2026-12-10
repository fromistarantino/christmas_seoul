/**
 * 길고양이 흉내.
 * 두세 마리가 제 구역을 돌아다니며 걷고, 앉고, 털을 고른다. 사람이 다가오면 쳐다보다가
 * 너무 가까워지면 조금 달아난다. 모닥불이 가까우면 불가에 웅크려 잔다. 심야에 더 활발하다.
 *
 * NPC처럼 브라우저 안에서 혼자 계산한다. 동시 접속으로 바꿀 때는 서버가 고양이의 위치를 정해 주어야
 * 모두가 같은 고양이를 보게 된다(docs/배포-안내.md 참고).
 */
import { listCharacters } from './characters'
import { ACTIVE_MAP } from '../maps'
import { BONFIRES } from './places'
import { moveWithCollision, snapToWalkable } from './walkArea'
import { worldNow } from './time'

export type CatMood = 'walk' | 'sit' | 'groom' | 'curl' | 'flee'

export interface CatState {
  id: string
  /** 털 무늬: 치즈(주황), 고등어(회색 줄무늬), 턱시도(검정과 흰색) */
  coat: 'cheese' | 'mackerel' | 'tuxedo'
  x: number
  z: number
  heading: number
  mood: CatMood
  /** 쳐다보고 있는 자리 (없으면 null) */
  lookAt: { x: number; z: number } | null
  /** 지금 기분이 시작된 시각 */
  moodStartedMs: number
}

interface Cat {
  state: CatState
  /** 돌아다니는 구역의 가운데와 반지름 */
  home: { x: number; z: number; radius: number }
  targetX: number
  targetZ: number
  /** 이 시각까지 지금 하던 일을 계속한다 */
  untilMs: number
  stuckSeconds: number
}

const CAT_RADIUS = 0.2
const WALK_SPEED = 0.95
const FLEE_SPEED = 3.4
/** 이 거리(m) 안에 사람이 들어오면 쳐다본다 / 달아난다 */
const NOTICE_DISTANCE = 5
const FLEE_DISTANCE = 1.5

const cats: Cat[] = []
let list: readonly CatState[] = []

export function listCats(): readonly CatState[] {
  return list
}

function setMood(cat: Cat, mood: CatMood, nowMs: number, seconds: number) {
  cat.state.mood = mood
  cat.state.moodStartedMs = nowMs
  cat.untilMs = nowMs + seconds * 1000
}

/** (x, z)에서 가장 가까운 모닥불 */
function nearestFire(x: number, z: number): { x: number; z: number } {
  // 모닥불이 없는 맵에서는 아주 먼 곳을 돌려준다(불가로 가는 일이 생기지 않는다)
  let best: { x: number; z: number } = BONFIRES[0] ?? { x: 1e9, z: 1e9 }
  for (const fire of BONFIRES) {
    if (Math.hypot(fire.x - x, fire.z - z) < Math.hypot(best.x - x, best.z - z)) best = fire
  }
  return best
}

function pickTarget(cat: Cat) {
  for (let tries = 0; tries < 6; tries++) {
    const angle = Math.random() * Math.PI * 2
    const distance = 2 + Math.random() * cat.home.radius
    const spot = { x: cat.home.x + Math.cos(angle) * distance, z: cat.home.z + Math.sin(angle) * distance }
    if (snapToWalkable(spot, CAT_RADIUS) && Math.hypot(spot.x - cat.home.x, spot.z - cat.home.z) < cat.home.radius + 6) {
      cat.targetX = spot.x
      cat.targetZ = spot.z
      return
    }
  }
}

/** 고양이들을 만든다. 걷는 구역 지도를 읽은 뒤에 한 번 부른다. */
export function initCats() {
  if (cats.length > 0) return
  // 고양이가 사는 곳 [구역 가운데 x, z, 반지름]: 맵 묶음에 적혀 있으면 그대로, 없으면 앞쪽 모닥불 다섯 곳의 둘레
  const spots: [number, number, number][] = ACTIVE_MAP.catHomes ?? BONFIRES.slice(0, 5).map((fire) => [fire.x - 2, fire.z + 2, 11])
  const coats: CatState['coat'][] = ['cheese', 'mackerel', 'tuxedo', 'cheese', 'tuxedo']
  const homes = spots.map(([x, z, radius], i) => [coats[i % coats.length], x, z, radius] as const)
  homes.forEach(([coat, x, z, radius], i) => {
    const start = { x: x + 3, z: z + 3 }
    snapToWalkable(start, CAT_RADIUS)
    const cat: Cat = {
      state: { id: `cat-${i + 1}`, coat, x: start.x, z: start.z, heading: Math.random() * 6.28, mood: 'sit', lookAt: null, moodStartedMs: worldNow() },
      home: { x, z, radius },
      targetX: start.x,
      targetZ: start.z,
      untilMs: worldNow() + 2000 + Math.random() * 5000,
      stuckSeconds: 0,
    }
    cats.push(cat)
  })
  list = cats.map((c) => c.state)
}

/**
 * 매 프레임 고양이를 움직인다.
 * @param activity 고양이가 활발한 정도 (0~1, 심야에 높다)
 * @param fireOn 모닥불이 따뜻하게 타고 있는 정도 (0~1)
 */
export function tickCats(nowMs: number, dt: number, activity: number, fireOn: number) {
  const people = listCharacters()
  for (const cat of cats) {
    const s = cat.state

    // 가장 가까운 사람을 찾는다.
    let nearest: { x: number; z: number } | null = null
    let nearestDistance = Infinity
    for (const person of people) {
      const d = Math.hypot(person.x - s.x, person.z - s.z)
      if (d < nearestDistance) {
        nearestDistance = d
        nearest = person
      }
    }
    s.lookAt = nearest && nearestDistance < NOTICE_DISTANCE ? { x: nearest.x, z: nearest.z } : null

    // 너무 가까이 오면 조금 달아난다(불가에 웅크려 잘 때는 조금 더 참는다).
    const tolerance = s.mood === 'curl' ? FLEE_DISTANCE * 0.65 : FLEE_DISTANCE
    if (nearest && nearestDistance < tolerance && s.mood !== 'flee') {
      const away = Math.atan2(s.x - nearest.x, s.z - nearest.z) + (Math.random() - 0.5) * 0.8
      const spot = { x: s.x + Math.sin(away) * 5.5, z: s.z + Math.cos(away) * 5.5 }
      if (snapToWalkable(spot, CAT_RADIUS)) {
        cat.targetX = spot.x
        cat.targetZ = spot.z
        setMood(cat, 'flee', nowMs, 2.2)
      }
    }

    if (s.mood === 'walk' || s.mood === 'flee') {
      const dx = cat.targetX - s.x
      const dz = cat.targetZ - s.z
      const dist = Math.hypot(dx, dz)
      // 사람이 다가오는 것을 알아채면 걸음을 멈추고 쳐다본다.
      const watching = s.mood === 'walk' && s.lookAt && nearestDistance < NOTICE_DISTANCE * 0.7
      if (dist < 0.25 || cat.stuckSeconds > 0.8 || nowMs > cat.untilMs + 12000 || (s.mood === 'flee' && nowMs > cat.untilMs)) {
        // 도착했다: 앉아서 쉬거나 털을 고른다. 모닥불이 가까우면 웅크려 잔다.
        cat.stuckSeconds = 0
        const fire = nearestFire(s.x, s.z)
        const nearFire = Math.hypot(s.x - fire.x, s.z - fire.z) < 3.2 && fireOn > 0.4
        const rest = (4 + Math.random() * 14) * (1.7 - activity)
        if (nearFire) setMood(cat, 'curl', nowMs, rest * 2.5)
        else setMood(cat, Math.random() < 0.4 ? 'groom' : 'sit', nowMs, rest)
        continue
      }
      if (watching) continue
      const speed = s.mood === 'flee' ? FLEE_SPEED : WALK_SPEED * (0.8 + activity * 0.4)
      const step = Math.min(speed * dt, dist)
      const beforeX = s.x
      const beforeZ = s.z
      moveWithCollision(s, (dx / dist) * step, (dz / dist) * step, CAT_RADIUS)
      // 가는 방향으로 몸을 부드럽게 돌린다.
      const want = Math.atan2(dx, dz)
      s.heading += Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading)) * Math.min(dt * 9, 1)
      const moved = Math.hypot(s.x - beforeX, s.z - beforeZ)
      cat.stuckSeconds = moved < step * 0.3 ? cat.stuckSeconds + dt : 0
      continue
    }

    // 쉬는 중: 때가 되면 다시 걷는다. 추운 밤에 모닥불이 타고 있으면 가끔 불가로 간다.
    if (nowMs >= cat.untilMs) {
      const fire = nearestFire(cat.home.x, cat.home.z)
      const fireDistance = Math.hypot(cat.home.x - fire.x, cat.home.z - fire.z)
      if (fireOn > 0.4 && fireDistance < 14 && Math.random() < 0.45 && s.mood !== 'curl') {
        const angle = Math.random() * Math.PI * 2
        cat.targetX = fire.x + Math.cos(angle) * 2.1
        cat.targetZ = fire.z + Math.sin(angle) * 2.1
      } else {
        pickTarget(cat)
      }
      setMood(cat, 'walk', nowMs, 0)
    }
  }
}
