/**
 * 월드 상태의 일부: 지금 이 공간에 있는 캐릭터들.
 * 내 캐릭터와 다른 캐릭터(지금은 NPC, 나중에는 다른 접속자)가 같은 형태로 들어 있다.
 */

import { randomNameCode, type NameCode } from './nicknames'
import type { FoodKind } from './places'

/** 캐릭터의 차림 */
export interface CharacterLook {
  scarfColor: string
  hatColor: string
  /** 외투의 색. 없으면 늘 입는 갈색 외투다 (거리의 악사와 산타가 쓴다) */
  coatColor?: string
  /** 흰 수염을 다는지 (산타) */
  beard?: boolean
  /** 머리 위에 보이는 닉네임의 번호 (nicknames.ts). 없으면 닉네임 표를 그리지 않는다 */
  name?: NameCode
}

/**
 * 몸짓의 종류: 손 흔들기, 인사(꾸벅), 눈사람 만들기.
 * 스케이트장에서: 비틀거리기(wobble), 엉덩방아(fall), 손잡고 같이 돌기(spin). 눈썰매: 눈 더미에 박히기(crash)
 * 박수(clap): 거리의 악사 앞에서 치면 악사가 인사한다.
 * 그네 구르기(swing): 그네에 앉아 발을 구르면 그네가 잠깐 더 크게 흔들린다.
 */
export type GestureType = 'wave' | 'bow' | 'build' | 'wobble' | 'fall' | 'spin' | 'crash' | 'clap' | 'swing'

/** 타는 모습: 자전거 1인용 / 2인용의 앞자리(운전) / 2인용의 뒷자리 / 눈썰매의 앞자리 / 눈썰매의 뒷자리 */
export type RideKind = 'solo' | 'tandem' | 'back' | 'sled' | 'sledback'

/** 각 몸짓이 이어지는 시간(초) */
export const GESTURE_SECONDS: Record<GestureType, number> = { wave: 1.8, bow: 1.5, build: 3, wobble: 0.9, fall: 2, spin: 3.6, crash: 2.2, clap: 1.7, swing: 1.3 }

/** 웃기 키를 한 번 누르면 웃는 시간(초) */
export const SMILE_SECONDS = 3

/** 같은 몸짓을 한 캐릭터가 이 거리(m) 안에 있으면 반짝임이 생긴다 */
const SPARKLE_DISTANCE = 4.5

export interface CharacterState {
  id: string
  /** 이 브라우저에서 직접 조종하는 캐릭터인지 */
  isLocal: boolean
  look: CharacterLook
  x: number
  z: number
  /** 바라보는 방향. 0이면 +z(남쪽), 파이면 -z(북쪽) */
  heading: number
  /** 마지막으로 한 몸짓과 시작한 시각 */
  gesture: GestureType | null
  gestureStartedMs: number
  /** 지금 쓰고 있는 자리(벤치, 불가, 악기 등)의 이름표. 없으면 null (places.ts의 Spot.id) */
  spotId: string | null
  /** 손에 든 음식과, 그것을 다 먹는 시각 */
  holding: FoodKind | null
  holdingUntilMs: number
  /** 음식이 손에 들리는 시각(라면은 끓는 5초 뒤). 없거나 0이면 받자마자 든다 */
  holdingFromMs?: number
  /** 라면을 앉아서 먹기 시작한 시각 (먹고 있지 않으면 0이거나 없다) */
  eatingSinceMs?: number
  /** 이 시각까지 볼이 발그레하다 (라면을 다 먹은 뒤 잠깐) */
  flushUntilMs?: number
  /** 눈 위에 누워 있는지 (X 키, 눈 천사): 0 아님, 1 누움, 2 누워서 팔다리를 휘젓는 중 */
  lie?: 0 | 1 | 2
  /** 눕기 시작한 시각과, 누워서 팔다리를 휘저은 시간(초) */
  lieSinceMs?: number
  /** 이 시각까지 웃는다 (R 키). 없거나 지났으면 웃지 않는다. 손을 흔드는 동안에도 웃는다 */
  smileUntilMs?: number
  /** 자전거를 타고 있으면 그 모습. 타고 있지 않으면 없거나 null */
  ride?: RideKind | null
  /** 2인용 자전거나 눈썰매의 뒷자리에 탔을 때: 앞에 탄 캐릭터의 이름표 */
  rideWith?: string | null
  /** 쪼그려 앉아 있는지 (C 키): 고양이가 다가온다 */
  crouch?: boolean
  /** 동시 접속: 이 사람의 위치를 마지막으로 받은 시각과, 그 앞의 것과의 간격(ms). 먼 사람은 위치가 드물게 온다 */
  netAtMs?: number
  netGapMs?: number
}

/** 목도리와 모자에 쓰는 색 */
export const OUTFIT_COLORS = [
  '#d9534f', // 빨강
  '#2f8f6b', // 초록
  '#e8b23a', // 겨자색
  '#4477c4', // 파랑
  '#f4f1ea', // 흰색
  '#d86a9a', // 분홍
  '#8257c2', // 보라
  '#ef8a3c', // 주황
]

/** 목도리와 모자 색, 닉네임을 무작위로 고른다. 목도리와 모자는 서로 다른 색이 된다. */
export function randomLook(random: () => number = Math.random): CharacterLook {
  const scarf = Math.floor(random() * OUTFIT_COLORS.length)
  let hat = Math.floor(random() * (OUTFIT_COLORS.length - 1))
  if (hat >= scarf) hat++
  return { scarfColor: OUTFIT_COLORS[scarf], hatColor: OUTFIT_COLORS[hat], name: randomNameCode(random) }
}

const characters = new Map<string, CharacterState>()
/** 화면이 구독하는 목록. 캐릭터가 들어오거나 나갈 때만 새로 만든다. */
let list: readonly CharacterState[] = []
const listListeners = new Set<() => void>()

export interface SparkleEvent {
  x: number
  y: number
  z: number
}
const sparkleListeners = new Set<(e: SparkleEvent) => void>()
const gestureListeners = new Set<(c: CharacterState, type: GestureType) => void>()

function refreshList() {
  list = [...characters.values()]
  for (const fn of listListeners) fn()
}

export function addCharacter(state: CharacterState) {
  characters.set(state.id, state)
  refreshList()
}

export function removeCharacter(id: string) {
  if (characters.delete(id)) refreshList()
}

export function getCharacter(id: string): CharacterState | undefined {
  return characters.get(id)
}

export function listCharacters(): readonly CharacterState[] {
  return list
}

export function subscribeCharacters(listener: () => void): () => void {
  listListeners.add(listener)
  return () => listListeners.delete(listener)
}

/** 캐릭터가 지금 하고 있는 몸짓. 끝났거나 없으면 null */
export function activeGesture(c: CharacterState, nowMs: number): GestureType | null {
  if (!c.gesture) return null
  return nowMs - c.gestureStartedMs < GESTURE_SECONDS[c.gesture] * 1000 ? c.gesture : null
}

/**
 * 몸짓을 시작한다. 이미 다른 몸짓을 하는 중이면 시작하지 않고 false를 돌려준다.
 * 가까운 캐릭터가 같은 몸짓(손 흔들기, 인사, 같이 돌기)을 하고 있으면 둘 사이에 반짝임이 생긴다.
 */
export function startGesture(id: string, type: GestureType, nowMs: number, force = false): boolean {
  const c = characters.get(id)
  // force: 하던 몸짓을 끊고 시작한다(비틀거리다 넘어질 때)
  if (!c || (!force && activeGesture(c, nowMs))) return false
  c.gesture = type
  c.gestureStartedMs = nowMs

  if (type === 'wave' || type === 'bow' || type === 'spin') {
    for (const other of characters.values()) {
      if (other === c || activeGesture(other, nowMs) !== type) continue
      if (Math.hypot(other.x - c.x, other.z - c.z) > SPARKLE_DISTANCE) continue
      const event = { x: (c.x + other.x) / 2, y: 1.5, z: (c.z + other.z) / 2 }
      for (const fn of sparkleListeners) fn(event)
    }
  }
  for (const fn of gestureListeners) fn(c, type)
  return true
}

/** 캐릭터가 지금 웃고 있는지: 웃기 키를 눌렀거나, 손을 흔드는 중이다 */
export function isSmiling(c: CharacterState, nowMs: number): boolean {
  const gesture = activeGesture(c, nowMs)
  return nowMs < (c.smileUntilMs ?? 0) || gesture === 'wave' || gesture === 'spin'
}

/**
 * 웃기 시작한다(untilMs까지). 가까운 캐릭터가 이미 웃고 있으면 둘 사이에 반짝임이 생긴다.
 * 웃는 중에 다시 부르면 시간만 늘어난다(반짝임은 새로 웃기 시작할 때만).
 */
export function startSmile(id: string, nowMs: number, untilMs: number) {
  const c = characters.get(id)
  if (!c) return
  const wasSmiling = nowMs < (c.smileUntilMs ?? 0)
  c.smileUntilMs = untilMs
  if (wasSmiling) return
  for (const other of characters.values()) {
    if (other === c || nowMs >= (other.smileUntilMs ?? 0)) continue
    if (Math.hypot(other.x - c.x, other.z - c.z) > SPARKLE_DISTANCE) continue
    const event = { x: (c.x + other.x) / 2, y: 1.5, z: (c.z + other.z) / 2 }
    for (const fn of sparkleListeners) fn(event)
  }
}

/** 어떤 자리를 지금 몇 명이 쓰고 있는지 */
export function countAtSpot(spotId: string): number {
  let count = 0
  for (const c of characters.values()) if (c.spotId === spotId) count++
  return count
}

/** 반짝임을 하나 터뜨린다 (선물 상자가 열릴 때 등). */
export function emitSparkle(event: SparkleEvent) {
  for (const fn of sparkleListeners) fn(event)
}

/** 반짝임이 생길 때 알림을 받는다. */
export function onSparkle(listener: (e: SparkleEvent) => void): () => void {
  sparkleListeners.add(listener)
  return () => sparkleListeners.delete(listener)
}

/** 누군가 몸짓을 시작할 때 알림을 받는다. */
export function onGesture(listener: (c: CharacterState, type: GestureType) => void): () => void {
  gestureListeners.add(listener)
  return () => gestureListeners.delete(listener)
}
