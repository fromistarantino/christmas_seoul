/**
 * 월드 상태의 일부: 눈사람.
 * 한 사람이 눈사람을 하나만 가질 수 있다. 새로 지으면 전에 지은 것은 사라진다.
 */
import type { CharacterState } from './characters'
import { snapToWalkable, type RoundObstacle } from './walkArea'

/** 눈사람을 짓는 데 걸리는 시간(초): 아래 → 위 → 얼굴 순서로 1초씩 */
export const SNOWMAN_BUILD_SECONDS = 3
/** 다 지은 눈사람이 남아 있는 시간(초) */
export const SNOWMAN_LIFETIME_SECONDS = 10 * 60
/** 눈사람이 사라질 때 작아지는 시간(초) */
export const SNOWMAN_FADE_SECONDS = 0.7
/** 캐릭터 앞 이만큼 떨어진 곳에 짓는다(m) */
const BUILD_DISTANCE = 1.15
/** 눈사람의 몸 반지름(m). 충돌 계산에 쓴다. */
export const SNOWMAN_RADIUS = 0.45

export interface Snowman {
  id: number
  /** 지은 캐릭터 */
  ownerId: string
  x: number
  z: number
  /** 눈사람이 바라보는 방향 (지은 사람 쪽) */
  heading: number
  /** 지은 사람의 목도리 색을 따라간다 */
  scarfColor: string
  /** 짓기 시작한 시각 */
  startedMs: number
  /** 사라지기 시작하는 시각 */
  removeAtMs: number
}

let nextId = 1
let snowmen: readonly Snowman[] = []
let obstacles: readonly RoundObstacle[] = []
const listeners = new Set<() => void>()

function setSnowmen(next: Snowman[]) {
  snowmen = next
  obstacles = next.map((s) => ({ x: s.x, z: s.z, radius: SNOWMAN_RADIUS }))
  for (const fn of listeners) fn()
}

/** 동시 접속: 서버가 보내 준 눈사람 목록으로 통째로 바꾼다. */
export function replaceSnowmen(next: Snowman[]) {
  setSnowmen(next)
}

/**
 * 동시 접속: 서버가 달라진 것만 알려 왔다. 새 눈사람을 더하고, 일찍 사라지게 된 것들의 시각을 고친다.
 * (다 사라진 것은 pruneSnowmen이 시각을 보고 스스로 지운다)
 */
export function changeSnowmen(added: Snowman | null, ends: readonly [number, number][]) {
  const endAt = new Map(ends)
  const next = snowmen.map((s) => (endAt.has(s.id) ? { ...s, removeAtMs: Math.min(s.removeAtMs, endAt.get(s.id)!) } : s))
  if (added && !next.some((s) => s.id === added.id)) next.push(added)
  setSnowmen(next)
}

export function listSnowmen(): readonly Snowman[] {
  return snowmen
}

/** 눈사람들을 충돌 장애물 형태로 돌려준다. */
export function snowmanObstacles(): readonly RoundObstacle[] {
  return obstacles
}

export function subscribeSnowmen(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 눈사람이 놓일 자리: 캐릭터 바로 앞. 벽이나 트리 속이면 갈 수 있는 가까운 자리로 고친다. */
export function snowmanSpot(owner: CharacterState): { x: number; z: number } {
  const spot = {
    x: owner.x + Math.sin(owner.heading) * BUILD_DISTANCE,
    z: owner.z + Math.cos(owner.heading) * BUILD_DISTANCE,
  }
  snapToWalkable(spot, SNOWMAN_RADIUS)
  return spot
}

/** 캐릭터 바로 앞에 눈사람을 짓기 시작한다. */
export function startSnowman(owner: CharacterState, nowMs: number): Snowman {
  const buildMs = SNOWMAN_BUILD_SECONDS * 1000
  const spot = snowmanSpot(owner)

  const snowman: Snowman = {
    id: nextId++,
    ownerId: owner.id,
    x: spot.x,
    z: spot.z,
    heading: owner.heading + Math.PI,
    scarfColor: owner.look.scarfColor,
    startedMs: nowMs,
    removeAtMs: nowMs + buildMs + SNOWMAN_LIFETIME_SECONDS * 1000,
  }
  // 같은 사람이 전에 지은 눈사람은, 새 눈사람이 완성되는 순간 사라지기 시작한다.
  const others = snowmen.map((s) =>
    s.ownerId === owner.id ? { ...s, removeAtMs: Math.min(s.removeAtMs, nowMs + buildMs) } : s,
  )
  setSnowmen([...others, snowman])
  return snowman
}

/** 완전히 사라진 눈사람을 목록에서 지운다. */
export function pruneSnowmen(nowMs: number) {
  const alive = snowmen.filter((s) => nowMs < s.removeAtMs + SNOWMAN_FADE_SECONDS * 1000)
  if (alive.length !== snowmen.length) setSnowmen(alive)
}
