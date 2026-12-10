/**
 * 월드 상태의 일부: 길고양이.
 *
 * 맵마다 세 마리가 산다. 어슬렁거리거나 따뜻한 곳에 앉아 있고, 뛰어서 다가가면 달아난다.
 * 가까이에서 쪼그려 앉아(C) 가만히 있으면 다가와 몸을 비비고, 계속 있으면 옆에 앉는다. 눈이 펑펑 오면 지붕 아래로 간다.
 *
 * 행동 규칙은 server/catBrain.js에 있고, 서버와 화면이 그 파일을 같이 쓴다.
 *  - 동시 접속(서버 14판부터): 서버가 고양이를 움직여 전해 준다. 여기서는 받은 모습을 적어 두기만 한다.
 *  - 혼자 접속(또는 예전 판 서버): 이 화면이 같은 규칙으로 직접 움직인다.
 */
import { createCats, tickCats as tickBrain, CAT_MOODS, type BrainCat, type BrainCatState, type CatMoodName } from '../../server/catBrain.js'
import { ACTIVE_MAP } from '../maps'
import { listCharacters } from './characters'
import { canStand, snapToWalkable } from './walkArea'
import { worldNow } from './time'

export type CatMood = CatMoodName

export interface CatState extends BrainCatState {
  /** 쳐다보고 있는 자리 (없으면 null) */
  lookAt: { x: number; z: number } | null
}

const CAT_RADIUS = 0.2
/** 이 거리(m) 안에 사람이 들어오면 쳐다본다 */
const NOTICE_DISTANCE = 5

let brain: BrainCat[] = []
let list: readonly CatState[] = []
/** 서버가 고양이를 움직여 주고 있는지 */
let served = false
/** 고양이를 만들기 전에 서버에서 먼저 온 모습(만든 뒤에 적는다) */
let waiting: { rows: unknown; toLocalId: (id: unknown) => string | null } | null = null
/** 사람마다 지난 장면의 자리와 어림한 빠르기 */
const tracks = new Map<string, { x: number; z: number; speed: number }>()
const meowListeners = new Set<(cat: CatState) => void>()

export function listCats(): readonly CatState[] {
  return list
}

/** 고양이가 울 때 알림을 받는다(소리를 내는 쪽이 쓴다). */
export function onMeow(listener: (cat: CatState) => void): () => void {
  meowListeners.add(listener)
  return () => meowListeners.delete(listener)
}

/** 몇 번째 고양이가 운다 */
export function meow(index: number) {
  const cat = list[index]
  if (cat) for (const fn of meowListeners) fn(cat)
}

/** 고양이들을 만든다. 걷는 구역 지도를 읽은 뒤에 한 번 부른다. */
export function initCats() {
  if (brain.length > 0) return
  brain = createCats(ACTIVE_MAP.id, worldNow(), Math.random, (p) => snapToWalkable(p, CAT_RADIUS))
  list = brain.map((cat) => Object.assign(cat.state, { lookAt: null }) as CatState)
  if (waiting) applyServedCats(waiting.rows, waiting.toLocalId)
  waiting = null
}

/**
 * 서버가 전해 준 고양이들의 모습을 적는다: [x, z, 방향, 기분의 번호, 따르는 사람의 이름표(없으면 0)]
 * @param toLocalId 서버의 이름표를 이 화면의 이름표로 바꾸는 함수
 */
export function applyServedCats(rows: unknown, toLocalId: (id: unknown) => string | null) {
  if (!Array.isArray(rows)) return
  served = true
  if (list.length === 0) {
    waiting = { rows, toLocalId }
    return
  }
  rows.forEach((row, i) => {
    const cat = list[i]
    if (!cat || !Array.isArray(row)) return
    const [x, z, heading, mood, friend] = row as [number, number, number, number, unknown]
    if (![x, z, heading].every((v) => typeof v === 'number' && Number.isFinite(v))) return
    const name = CAT_MOODS[mood] ?? 'sit'
    if (name !== cat.mood) cat.moodStartedMs = worldNow()
    cat.x = x
    cat.z = z
    cat.heading = heading
    cat.mood = name
    cat.friend = friend ? toLocalId(friend) : null
  })
}

/** 서버와 끊겼다: 다시 이 화면이 직접 움직인다 */
export function stopServedCats() {
  served = false
}

/**
 * 매 프레임 부른다.
 * @param activity 고양이가 활발한 정도 (0~1, 심야에 높다)
 * @param fireOn 모닥불이 따뜻하게 타고 있는 정도 (0~1)
 * @param heavySnow 눈이 펑펑 오는지
 */
export function tickCats(nowMs: number, dt: number, activity: number, fireOn: number, heavySnow: boolean) {
  const characters = listCharacters()
  if (!served && dt > 0) {
    // 사람들의 빠르기를 어림한다(뛰어오는 사람을 알아보려고).
    const people = characters.map((c) => {
      let track = tracks.get(c.id)
      if (!track) tracks.set(c.id, (track = { x: c.x, z: c.z, speed: 0 }))
      const speed = Math.hypot(c.x - track.x, c.z - track.z) / dt
      track.speed += (Math.min(speed, 8) - track.speed) * Math.min(dt * 6, 1)
      track.x = c.x
      track.z = c.z
      return { id: c.id, x: c.x, z: c.z, speed: track.speed, crouch: c.crouch === true }
    })
    if (tracks.size > characters.length + 40) tracks.clear()
    tickBrain(brain, {
      now: nowMs,
      dt,
      people,
      activity,
      fireOn,
      heavySnow,
      walkable: (x, z) => canStand(x, z, CAT_RADIUS),
      rand: Math.random,
      emit: (_type, index) => meow(index),
    })
  }
  // 가까운 사람을 쳐다본다(고개만 돌린다).
  for (const cat of list) {
    let nearest: { x: number; z: number } | null = null
    let nearestDistance = NOTICE_DISTANCE
    for (const person of characters) {
      const d = Math.hypot(person.x - cat.x, person.z - cat.z)
      if (d < nearestDistance) {
        nearestDistance = d
        nearest = person
      }
    }
    cat.lookAt = nearest ? { x: nearest.x, z: nearest.z } : null
  }
}
