/**
 * 월드 상태의 일부: 눈 천사.
 *
 * 눈이 쌓인 곳에서 X를 누르면 뒤로 눕고, 누운 채로 X를 누르고 있으면 팔다리를 휘젓는다.
 * 일어나면 그 자리에 천사 모양의 자국이 남는다. 자국은 3분 뒤 서서히 사라지고(눈이 펑펑 오면 더 빨리 덮인다),
 * 같은 맵(방)의 사람들에게도 보인다. 맵마다 가장 새것 15개만 남긴다.
 *
 * 누운 모습은 characters의 lie 값(0 아님, 1 누움, 2 휘젓는 중)으로 전해진다.
 */
import type { CharacterState } from './characters'

/** 자국이 남아 있는 시간(초)과 한 맵에 남기는 개수. server/server.js의 ANGEL_SECONDS, MAX_ANGELS와 같은 값 */
export const ANGEL_SECONDS = 180
export const MAX_ANGELS = 15
/** 사라질 때 흐려지는 시간(초) */
export const ANGEL_FADE_SECONDS = 25
/** 이만큼(초)은 휘저어야 천사 자국이 남는다 */
export const ANGEL_MIN_FLAP_SECONDS = 1
/** 눕는 데 걸리는 시간(초) */
export const LIE_DOWN_SECONDS = 0.7
/** 누웠을 때 몸의 가운데가 발에서 뒤로 떨어진 거리(m): 자국의 가운데가 된다 */
export const ANGEL_BACK = 0.62

export interface SnowAngel {
  x: number
  z: number
  /** 머리가 향한 쪽의 반대(= 눕기 전에 보던 방향) */
  heading: number
  /** 생긴 시각(모두가 같이 쓰는 시계, ms) */
  bornMs: number
}

const angels: SnowAngel[] = []
let version = 0

export function listAngels(): readonly SnowAngel[] {
  return angels
}

/** 자국 목록이 바뀐 횟수 */
export function angelsVersion(): number {
  return version
}

/** 자국 하나를 더한다. 같은 자리(0.3m 안)에 이미 있으면 새것으로 바꾼다. */
export function addAngel(x: number, z: number, heading: number, bornMs: number) {
  const same = angels.findIndex((a) => Math.hypot(a.x - x, a.z - z) < 0.3)
  if (same >= 0) angels.splice(same, 1)
  angels.push({ x, z, heading, bornMs })
  while (angels.length > MAX_ANGELS) angels.shift()
  version++
}

/** 서버가 알려 준 목록으로 바꾼다(방에 들어갈 때). */
export function setAngels(list: unknown) {
  angels.length = 0
  if (Array.isArray(list)) {
    for (const a of list.slice(-MAX_ANGELS)) {
      if (a && [a.x, a.z, a.h, a.at].every(Number.isFinite)) angels.push({ x: a.x, z: a.z, heading: a.h, bornMs: a.at })
    }
  }
  version++
}

/** 다 사라진 자국을 치운다(가끔 부른다). */
export function pruneAngels(nowMs: number) {
  const before = angels.length
  for (let i = angels.length - 1; i >= 0; i--) {
    if (nowMs - angels[i].bornMs > ANGEL_SECONDS * 1000) angels.splice(i, 1)
  }
  if (angels.length !== before) version++
}

/** 화면에서만 쓰는 값: 캐릭터마다 누워서 휘저은 시간(ms)과, 지금 휘젓고 있다면 시작한 시각 */
const flapped = new Map<string, number>()
const flapSince = new Map<string, number>()

/**
 * 누운 모습을 바꾼다. 일어날 때(→ 0) 충분히 휘저었으면 true를 돌려준다(부른 쪽이 자국을 남긴다).
 */
export function setLie(c: CharacterState, mode: 0 | 1 | 2, nowMs: number): boolean {
  const was = c.lie ?? 0
  if (was === mode) return false
  if (!was) {
    c.lieSinceMs = nowMs
    flapped.set(c.id, 0)
  }
  // 휘젓던 것을 멈추면 그동안의 시간을 더해 둔다.
  if (was === 2) flapped.set(c.id, (flapped.get(c.id) ?? 0) + nowMs - (flapSince.get(c.id) ?? nowMs))
  if (mode === 2) flapSince.set(c.id, nowMs)
  c.lie = mode
  if (mode !== 0) return false
  const enough = (flapped.get(c.id) ?? 0) >= ANGEL_MIN_FLAP_SECONDS * 1000
  flapped.delete(c.id)
  flapSince.delete(c.id)
  return enough
}

/** 눈 천사 자국이 놓일 자리: 누운 몸의 가운데 */
export function angelSpot(c: { x: number; z: number; heading: number }): { x: number; z: number } {
  return { x: c.x - Math.sin(c.heading) * ANGEL_BACK, z: c.z - Math.cos(c.heading) * ANGEL_BACK }
}
