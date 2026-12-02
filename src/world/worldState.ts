/**
 * 월드 상태: 모든 접속자가 똑같이 보는 '세계의 상태'를 한곳에 모은 모듈.
 *
 * 화면 코드는 이 모듈만 바라본다. 지금은 브라우저 안에서 혼자 계산하지만,
 * 나중에 이 파일 내부를 서버 연결로 바꾸면 화면 코드를 고치지 않고 동시 접속이 된다.
 *
 * 들어 있는 것: 시간, 날씨(눈), 캐릭터들의 위치와 몸짓, 눈사람.
 * (캐릭터는 characters.ts, 눈사람은 snowmen.ts에 나눠 두고 여기서 하나로 묶는다)
 */
import {
  activeGesture,
  addCharacter,
  countAtSpot,
  getCharacter,
  listCharacters,
  onSparkle,
  removeCharacter,
  startGesture,
  subscribeCharacters,
  type CharacterLook,
  type CharacterState,
  type GestureType,
} from './characters'
import {
  addFootprint,
  enterSpot,
  footprintSeconds,
  getFootprints,
  getFootprintSerial,
  leaveSpot,
  nearestSpot,
  spotOf,
  tickActivities,
} from './activity'
import { initCats, listCats, tickCats } from './cats'
import { CYCLE_SECONDS, phaseAt, wrapCycle, type PhaseInfo } from './clock'
import type { Spot } from './places'
import {
  fireworksOn,
  midnightElapsed,
  NOTICE_SECONDS,
  secondsUntilMidnight,
  startMidnightNow,
  tickMidnight,
} from './midnight'
import { initNpcs, tickNpcs } from './npcSim'
import {
  listSnowmen,
  pruneSnowmen,
  snowmanObstacles,
  startSnowman,
  subscribeSnowmen,
} from './snowmen'

/** 내 캐릭터의 이름표(화면에는 보이지 않는다) */
const LOCAL_ID = 'me'

/** 눈이 그친 뒤 쌓인 눈이 다 사라지기까지 걸리는 시간(초). 거의 사라지면 눈사람을 만들 수 없다 */
export const SNOW_COVER_SECONDS = 5 * 60

interface TimeControl {
  /** 기준이 되는 실제 시각(밀리초) */
  anchorRealMs: number
  /** 기준 시각에 하루 안 시각이 몇 초였는지 */
  anchorCycleSec: number
  /** 시간이 흐르는 배속 (1 = 30분에 하루) */
  speed: number
  /** true면 시간이 멈춰 있다 */
  frozen: boolean
}

// 처음 값: 실제 시계에 맞춰 흐른다.
// 서버가 없어도 모든 접속자의 시계가 같으므로 같은 하늘을 보게 된다.
let time: TimeControl = { anchorRealMs: 0, anchorCycleSec: 0, speed: 1, frozen: false }

/** 눈의 3단계: 그침 / 조금 / 펑펑 */
export type SnowLevel = 'none' | 'light' | 'heavy'

/** 각 단계에서 눈이 내리는 양 (0 = 안 옴, 1 = 펑펑) */
const SNOW_AMOUNT: Record<SnowLevel, number> = { none: 0, light: 0.35, heavy: 1 }

/** 눈의 단계가 바뀔 때 서서히 넘어가는 시간(초) */
export const SNOW_TRANSITION_SECONDS = 10

interface Weather {
  /** 지금 목표로 하는 단계 */
  level: SnowLevel
  /** 단계를 바꾼 순간의 눈의 양 */
  fromAmount: number
  /** 단계를 바꾼 실제 시각(밀리초) */
  changedAtMs: number
}

let weather: Weather = { level: 'light', fromAmount: SNOW_AMOUNT.light, changedAtMs: 0 }

function snowAmountAt(nowMs: number): number {
  const f = Math.min(Math.max((nowMs - weather.changedAtMs) / (SNOW_TRANSITION_SECONDS * 1000), 0), 1)
  // 처음과 끝이 부드럽게 이어지도록 S자 곡선으로 섞는다.
  const eased = f * f * (3 - 2 * f)
  return weather.fromAmount + (SNOW_AMOUNT[weather.level] - weather.fromAmount) * eased
}

/** 쌓인 눈의 양(0~1)과 그 값을 마지막으로 계산한 시각 */
let snowCover = { amount: 0.7, atMs: Date.now() }

/**
 * 쌓인 눈의 양. 눈이 오는 동안 서서히 늘고(펑펑 오면 1분 반, 조금 오면 4분쯤에 가득),
 * 그친 뒤에는 SNOW_COVER_SECONDS에 걸쳐 서서히 줄어든다.
 */
function snowCoverAt(nowMs: number): number {
  const dt = Math.min(Math.max((nowMs - snowCover.atMs) / 1000, 0), 60)
  if (dt > 0) {
    const falling = snowAmountAt(nowMs)
    const rate = falling > 0.02 ? falling / 90 : -1 / SNOW_COVER_SECONDS
    snowCover = { amount: Math.min(Math.max(snowCover.amount + rate * dt, 0), 1), atMs: nowMs }
  }
  return snowCover.amount
}

/** 눈사람을 만들 만큼 눈이 쌓여 있는지 */
function hasSnowCover(nowMs: number): boolean {
  return snowCoverAt(nowMs) > 0.12
}

/** 관리자가 고른 음악. serial은 고를 때마다 1씩 늘어서, 같은 곡을 다시 골라도 알아챌 수 있다. */
let music = { trackIndex: 0, serial: 0 }

const listeners = new Set<() => void>()
/** 상태가 바뀐 횟수. 화면이 '무언가 바뀌었는지' 알아채는 데 쓴다. */
let version = 0

function notify() {
  version++
  for (const fn of listeners) fn()
}

function cycleSecondsAt(nowMs: number): number {
  if (time.frozen) return time.anchorCycleSec
  const elapsedSec = ((nowMs - time.anchorRealMs) / 1000) * time.speed
  return wrapCycle(time.anchorCycleSec + elapsedSec)
}

export const world = {
  /** 하루 전체 길이(초) */
  cycleSeconds: CYCLE_SECONDS,

  /** 지금이 하루 중 몇 초인지 (0 이상 1800 미만). 매 프레임 읽어도 된다. */
  getCycleSeconds(nowMs: number = Date.now()): number {
    return cycleSecondsAt(nowMs)
  },

  /** 지금이 어느 시간대(낮/초저녁/밤/새벽)인지 */
  getPhase(nowMs: number = Date.now()): PhaseInfo {
    return phaseAt(cycleSecondsAt(nowMs))
  },

  /** 시간이 멈춰 있는지 */
  isTimeFrozen(): boolean {
    return time.frozen
  },

  /** 시간을 특정 시각에 고정한다. (관리자 기능) */
  freezeTimeAt(cycleSeconds: number) {
    time = { ...time, anchorCycleSec: wrapCycle(cycleSeconds), frozen: true }
    notify()
  },

  /** 멈춘 시각에서부터 시간을 다시 흐르게 한다. (관리자 기능) */
  resumeTime() {
    if (!time.frozen) return
    time = { ...time, anchorRealMs: Date.now(), frozen: false }
    notify()
  },

  /** 시간이 흐르는 배속을 바꾼다. 지금 시각은 그대로 두고 속도만 바뀐다. (테스트용) */
  setTimeSpeed(speed: number) {
    const now = Date.now()
    time = { ...time, anchorCycleSec: cycleSecondsAt(now), anchorRealMs: now, speed }
    notify()
  },

  /** 지금 목표로 하는 눈의 단계 */
  getSnowLevel(): SnowLevel {
    return weather.level
  },

  /** 지금 눈이 내리는 양 (0~1). 단계가 바뀌면 10초에 걸쳐 서서히 변한다. */
  getSnowAmount(nowMs: number = Date.now()): number {
    return snowAmountAt(nowMs)
  },

  /** 바닥과 지붕에 쌓인 눈의 양 (0~1). 눈이 오면 늘고 그치면 서서히 준다. */
  getSnowCover(nowMs: number = Date.now()): number {
    return snowCoverAt(nowMs)
  },

  /**
   * 눈의 단계를 바꾼다. (관리자 기능)
   * instant가 true면 서서히 넘어가지 않고 바로 바뀐다.
   */
  setSnowLevel(level: SnowLevel, instant = false) {
    if (level === weather.level) return
    const now = Date.now()
    weather = {
      level,
      fromAmount: instant ? SNOW_AMOUNT[level] : snowAmountAt(now),
      changedAtMs: now,
    }
    notify()
  },

  // ---------- 음악 ----------

  /** 관리자가 마지막으로 고른 곡 */
  getMusicSelection(): { trackIndex: number; serial: number } {
    return music
  },

  /** 재생할 곡을 고른다. (관리자 기능) */
  selectMusicTrack(trackIndex: number) {
    music = { trackIndex, serial: music.serial + 1 }
    notify()
  },

  // ---------- 캐릭터 ----------

  /** 내 캐릭터를 세계에 들여보낸다. */
  enterLocalCharacter(look: CharacterLook, x: number, z: number, heading: number): CharacterState {
    const state: CharacterState = {
      id: LOCAL_ID,
      isLocal: true,
      look,
      x,
      z,
      heading,
      gesture: null,
      gestureStartedMs: 0,
      spotId: null,
      holding: null,
      holdingUntilMs: 0,
    }
    addCharacter(state)
    return state
  },

  /** 내 캐릭터를 세계에서 내보낸다. */
  leaveLocalCharacter() {
    removeCharacter(LOCAL_ID)
  },

  /** 내 캐릭터의 위치와 방향을 알린다. (동시 접속에서는 이 값이 서버로 간다) */
  moveLocalCharacter(x: number, z: number, heading: number) {
    const me = getCharacter(LOCAL_ID)
    if (!me) return
    me.x = x
    me.z = z
    me.heading = heading
  },

  /** 내 캐릭터가 몸짓(손 흔들기, 인사)을 한다. 다른 몸짓을 하는 중이면 무시된다. */
  gestureLocalCharacter(type: Exclude<GestureType, 'build'>): boolean {
    return startGesture(LOCAL_ID, type, Date.now())
  },

  /** 지금 이 공간에 있는 모든 캐릭터 */
  getCharacters: listCharacters,
  subscribeCharacters,

  /** 캐릭터가 지금 하고 있는 몸짓 (없으면 null) */
  getActiveGesture(character: CharacterState, nowMs: number = Date.now()): GestureType | null {
    return activeGesture(character, nowMs)
  },

  /** 두 캐릭터가 같은 몸짓을 해서 반짝임이 생길 때 알림을 받는다. */
  onSparkle,

  /** 어떤 자리(벤치, 불가, 악기)를 지금 몇 명이 쓰고 있는지 */
  countAtSpot,

  // ---------- 머무는 자리 ----------

  /** 내 캐릭터가 지금 쓸 수 있는 가장 가까운 자리 (없으면 null). 화면 아래 안내에 쓴다 */
  getNearbySpot(nowMs: number = Date.now()): Spot | null {
    const me = getCharacter(LOCAL_ID)
    if (!me || me.spotId || activeGesture(me, nowMs)) return null
    return nearestSpot(me, nowMs)
  },

  /** 내 캐릭터가 지금 쓰고 있는 자리 (없으면 null) */
  getLocalSpot(): Spot | null {
    const me = getCharacter(LOCAL_ID)
    return me ? spotOf(me) : null
  },

  /**
   * 가까운 자리를 쓴다(앉기, 손 쬐기, 음식 받기, 연주하기). 쓴 자리를 돌려준다.
   * 앉거나 연주하는 자리는 캐릭터가 그 자리로 옮겨지므로, 부른 쪽에서 위치를 다시 읽어야 한다.
   */
  useNearbySpot(): Spot | null {
    const now = Date.now()
    const me = getCharacter(LOCAL_ID)
    if (!me || me.spotId || activeGesture(me, now)) return null
    const spot = nearestSpot(me, now)
    return spot && enterSpot(me, spot, now) ? spot : null
  },

  /** 쓰던 자리에서 나온다. 앉아 있었다면 일어설 자리를 돌려준다. */
  leaveLocalSpot(): { x: number; z: number } | null {
    const me = getCharacter(LOCAL_ID)
    return me ? leaveSpot(me) : null
  },

  // ---------- 눈 발자국 ----------

  /** 눈 위에 발자국을 하나 찍는다. 눈이 쌓여 있지 않으면 찍히지 않는다. */
  addFootprint(x: number, z: number, heading: number) {
    const now = Date.now()
    if (snowCoverAt(now) < 0.12) return
    addFootprint(x, z, heading, now)
  },
  getFootprints,
  getFootprintSerial,
  /** 발자국이 남아 있는 시간(초). 눈이 많이 올수록 빨리 덮인다 */
  getFootprintSeconds(nowMs: number = Date.now()): number {
    return footprintSeconds(snowAmountAt(nowMs))
  },

  // ---------- 눈사람 ----------

  /** 지금 눈사람을 만들 수 있는지: 눈이 쌓여 있고, 다른 몸짓을 하는 중이 아니어야 한다. */
  canBuildSnowman(nowMs: number = Date.now()): boolean {
    const me = getCharacter(LOCAL_ID)
    return !!me && hasSnowCover(nowMs) && !activeGesture(me, nowMs)
  },

  /** 내 캐릭터 앞에 눈사람을 짓기 시작한다. 전에 지은 눈사람은 새것이 완성되면 사라진다. */
  buildSnowman(): boolean {
    const now = Date.now()
    const me = getCharacter(LOCAL_ID)
    if (!me || !hasSnowCover(now) || !startGesture(LOCAL_ID, 'build', now)) return false
    startSnowman(me, now)
    return true
  },

  getSnowmen: listSnowmen,
  subscribeSnowmen,
  /** 눈사람들을 충돌 장애물로 돌려준다. */
  getSnowmanObstacles: snowmanObstacles,

  // ---------- 진행 ----------

  /** 테스트 버전: NPC를 돌아다니게 한다. */
  startNpcs(count: number) {
    initNpcs(count)
  },

  // ---------- 자정 이벤트 ----------

  /** 자정 이벤트가 진행 중이면 시작한 뒤 지난 시간(초), 아니면 null */
  getMidnightElapsed(nowMs: number = Date.now()): number | null {
    return midnightElapsed(nowMs)
  },

  /** 지금 불꽃놀이 중인지 */
  isFireworksOn(nowMs: number = Date.now()): boolean {
    return fireworksOn(nowMs)
  },

  /** 곧 자정인지: 자정 2분 전부터 true. 시간이 멈춰 있으면 예고하지 않는다 */
  isMidnightSoon(nowMs: number = Date.now()): boolean {
    if (time.frozen || midnightElapsed(nowMs) !== null) return false
    return secondsUntilMidnight(cycleSecondsAt(nowMs)) <= NOTICE_SECONDS
  },

  /** 자정 이벤트를 지금 바로 시작한다. (관리자 기능, 확인용) */
  startMidnightEvent() {
    startMidnightNow(Date.now())
    notify()
  },

  // ---------- 길고양이 ----------

  /** 길고양이를 풀어놓는다. */
  startCats() {
    initCats()
  },
  getCats: listCats,
  /**
   * 고양이를 조금 움직인다. 고양이는 시간대에 따라 활발함이 달라서, 그 값을 아는 화면 쪽(env)이 매 프레임 부른다.
   */
  tickCats(dt: number, activity: number, fireOn: number) {
    tickCats(Date.now(), dt, activity, fireOn)
  },

  /** 매 프레임 한 번 불러서 세계를 조금 진행시킨다. */
  tick(dt: number) {
    const now = Date.now()
    tickMidnight(now, cycleSecondsAt(now), time.frozen)
    tickNpcs(now, dt, getCharacter(LOCAL_ID))
    tickActivities(now)
    pruneSnowmen(now)
  },

  /** 상태가 바뀐 횟수 */
  getVersion(): number {
    return version
  },

  /** 상태가 바뀔 때 알림을 받는다. 돌려받은 함수를 부르면 알림이 해제된다. */
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}

export type { CharacterLook, CharacterState, GestureType } from './characters'
export type { Snowman } from './snowmen'
export type { Spot } from './places'
export type { CatState } from './cats'
