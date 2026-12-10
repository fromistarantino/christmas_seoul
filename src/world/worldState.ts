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
  emitSparkle,
  SMILE_SECONDS,
  startGesture,
  startSmile,
  subscribeCharacters,
  type CharacterLook,
  type CharacterState,
  type GestureType,
} from './characters'
import {
  addFootprint,
  enterSpot,
  getFootprints,
  getFootprintSerial,
  leaveSpot,
  nearestSpot,
  spotOf,
  tickActivities,
} from './activity'
import { initCats, listCats, onMeow, tickCats } from './cats'
import { CYCLE_SECONDS, phaseAt, wrapCycle, type PhaseInfo } from './clock'
import { fountainLevel, fountainNow, secondsUntilFountain, setFountainStart, startFountainNow, type FountainNow } from './fountain'
import { BUS_STOP, type Spot } from './places'
import {
  fireworksOn,
  midnightElapsed,
  NOTICE_SECONDS,
  secondsUntilMidnight,
  setMidnightStart,
  startMidnightNow,
  tickMidnight,
} from './midnight'
import { initNpcs, setNpcsPresent, tickNpcs } from './npcSim'
import {
  chooseBusDestination,
  closeMapSelect,
  getBoarding,
  getBusDestination,
  isMapSelectOpen,
  openMapSelect,
  subscribeMapSelect,
  tickBusBoarding,
} from './mapTravel'
import { afterRide, isRiding } from './busTrip'
import { closeLetter, drawLetter, getLetter, GIFT_OPEN_SECONDS, giftOpenedAt, markGiftOpened, subscribeLetter } from './gifts'
import { interactableOnRay, nearestInteractable, type Interactable } from './interact'
import { SLED_HEADING, sledRearSeat } from './sled'
import { tickStreetNpcs } from './streetNpc'
import { addAngel, angelSpot, angelsVersion, listAngels, pruneAngels, setLie } from './angels'
import { closeSnowGlobe, isSnowGlobeOpen, openSnowGlobe, subscribeSnowGlobe } from './snowGlobe'
import { tickSwings } from './swing'
import { forgetRider, getLeftBikes, getShown, leftBikeIdOf, passengerOf, rearSeatOf, ringBell, setRide, tickRiders } from './bikes'
import { isOnRoad } from './roads'
import { groundHeight } from './walkArea'
import { remote, type WorldSnapshot } from './remote'
import {
  listSnowmen,
  pruneSnowmen,
  changeSnowmen,
  replaceSnowmen,
  snowmanObstacles,
  snowmanSpot,
  startSnowman,
  subscribeSnowmen,
} from './snowmen'
import { worldNow } from './time'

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

/** '펑펑'일 때 눈송이를 몇 배로 내릴지 (1 = 보통의 펑펑, 3 = 가장 많이) */
export type SnowBoost = 1 | 2 | 3
export const MAX_SNOW_BOOST = 3

interface Weather {
  /** 지금 목표로 하는 단계 */
  level: SnowLevel
  /** 단계를 바꾼 순간의 눈의 양 */
  fromAmount: number
  /** 단계를 바꾼 실제 시각(밀리초) */
  changedAtMs: number
  /** 눈송이 배수의 목표값. 없으면 1 (예전 서버는 이 값을 보내지 않는다) */
  boost?: number
  /** 단계를 바꾼 순간의 눈송이 배수 */
  fromBoost?: number
}

let weather: Weather = { level: 'light', fromAmount: SNOW_AMOUNT.light, changedAtMs: 0 }

function snowAmountAt(nowMs: number): number {
  const f = Math.min(Math.max((nowMs - weather.changedAtMs) / (SNOW_TRANSITION_SECONDS * 1000), 0), 1)
  // 처음과 끝이 부드럽게 이어지도록 S자 곡선으로 섞는다.
  const eased = f * f * (3 - 2 * f)
  return weather.fromAmount + (SNOW_AMOUNT[weather.level] - weather.fromAmount) * eased
}

/** 지금의 눈송이 배수 (1~3). 눈의 양과 같은 10초에 걸쳐 서서히 바뀐다. */
function snowBoostAt(nowMs: number): number {
  const f = Math.min(Math.max((nowMs - weather.changedAtMs) / (SNOW_TRANSITION_SECONDS * 1000), 0), 1)
  const eased = f * f * (3 - 2 * f)
  const from = weather.fromBoost ?? 1
  const boost = from + ((weather.boost ?? 1) - from) * eased
  return Math.min(Math.max(boost, 1), MAX_SNOW_BOOST)
}

/** 쌓인 눈의 양(0~1)과 그 값을 마지막으로 계산한 시각 */
let snowCover = { amount: 0.7, atMs: worldNow() }

/**
 * 쌓인 눈의 양. 눈이 오는 동안 서서히 늘고(펑펑 오면 1분 반, 조금 오면 4분쯤에 가득),
 * 그친 뒤에는 SNOW_COVER_SECONDS에 걸쳐 서서히 줄어든다.
 */
function snowCoverAt(nowMs: number): number {
  const dt = Math.min(Math.max((nowMs - snowCover.atMs) / 1000, 0), 60)
  if (dt > 0) {
    // 눈송이가 몇 배로 내리면 그만큼 빨리 쌓인다.
    const falling = snowAmountAt(nowMs) * snowBoostAt(nowMs)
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

/** 서버가 내 위치를 받아들이지 않았을 때 돌아가야 할 자리. 내 캐릭터가 한 번 읽어 가면 비워진다 */
let correction: { x: number; z: number } | null = null

/** 동시 접속: 서버가 알려 준 세계의 상태를 그대로 받아들인다. */
function applySnapshot(snapshot: WorldSnapshot) {
  time = { ...snapshot.time }
  weather = { ...snapshot.weather }
  snowCover = { ...snapshot.snowCover }
  music = { ...snapshot.music }
  setMidnightStart(snapshot.midnightStartedAt)
  setFountainStart(snapshot.fountainStartedAt ?? null)
  notify()
}

function cycleSecondsAt(nowMs: number): number {
  if (time.frozen) return time.anchorCycleSec
  const elapsedSec = ((nowMs - time.anchorRealMs) / 1000) * time.speed
  return wrapCycle(time.anchorCycleSec + elapsedSec)
}

let rideHooked = false
function afterRideOnce() {
  if (rideHooked || !isRiding()) return
  rideHooked = true
  afterRide(() => {
    remote.rejoin()
    notify()
  })
}

export const world = {
  /** 하루 전체 길이(초) */
  cycleSeconds: CYCLE_SECONDS,

  /** 지금이 하루 중 몇 초인지 (0 이상 1800 미만). 매 프레임 읽어도 된다. */
  getCycleSeconds(nowMs: number = worldNow()): number {
    return cycleSecondsAt(nowMs)
  },

  /** 지금이 어느 시간대(낮/초저녁/밤/새벽)인지 */
  getPhase(nowMs: number = worldNow()): PhaseInfo {
    return phaseAt(cycleSecondsAt(nowMs))
  },

  /** 시간이 멈춰 있는지 */
  isTimeFrozen(): boolean {
    return time.frozen
  },

  /** 시간을 특정 시각에 고정한다. (관리자 기능) */
  freezeTimeAt(cycleSeconds: number) {
    // 동시 접속에서는 서버에 부탁하고, 서버가 모두에게 알려 준 값을 받아 쓴다(관리자만 받아들여진다).
    if (remote.isOnline()) {
      remote.sendAdmin('freeze', { cycle: cycleSeconds })
      return
    }
    time = { ...time, anchorCycleSec: wrapCycle(cycleSeconds), frozen: true }
    notify()
  },

  /** 멈춘 시각에서부터 시간을 다시 흐르게 한다. (관리자 기능) */
  resumeTime() {
    if (remote.isOnline()) {
      remote.sendAdmin('resume')
      return
    }
    if (!time.frozen) return
    time = { ...time, anchorRealMs: worldNow(), frozen: false }
    notify()
  },

  /** 시간이 흐르는 배속을 바꾼다. 지금 시각은 그대로 두고 속도만 바뀐다. (테스트용) */
  setTimeSpeed(speed: number) {
    const now = worldNow()
    time = { ...time, anchorCycleSec: cycleSecondsAt(now), anchorRealMs: now, speed }
    notify()
  },

  /** 지금 목표로 하는 눈의 단계 */
  getSnowLevel(): SnowLevel {
    return weather.level
  },

  /** 지금 눈이 내리는 양 (0~1). 단계가 바뀌면 10초에 걸쳐 서서히 변한다. */
  getSnowAmount(nowMs: number = worldNow()): number {
    return snowAmountAt(nowMs)
  },

  /** 지금 목표로 하는 눈송이 배수 ('펑펑'일 때만 1보다 크다) */
  getSnowBoost(): SnowBoost {
    const boost = weather.level === 'heavy' ? Math.round(weather.boost ?? 1) : 1
    return boost >= 3 ? 3 : boost === 2 ? 2 : 1
  },

  /**
   * 내리는 눈송이의 양 (0~3): 눈의 양에 배수를 곱한 값.
   * 눈송이 수와 떨어지는 빠르기에만 쓴다. 안개나 빛처럼 0~1을 바라는 곳은 getSnowAmount를 쓴다.
   */
  getSnowFlakes(nowMs: number = worldNow()): number {
    return snowAmountAt(nowMs) * snowBoostAt(nowMs)
  },

  /** 바닥과 지붕에 쌓인 눈의 양 (0~1). 눈이 오면 늘고 그치면 서서히 준다. */
  getSnowCover(nowMs: number = worldNow()): number {
    return snowCoverAt(nowMs)
  },

  /**
   * 눈의 단계를 바꾼다. (관리자 기능)
   * instant가 true면 서서히 넘어가지 않고 바로 바뀐다.
   * boost는 '펑펑'일 때 눈송이를 몇 배로 내릴지(2, 3)이고, 다른 단계에서는 늘 1이다.
   */
  setSnowLevel(level: SnowLevel, instant = false, boost: SnowBoost = 1) {
    const nextBoost = level === 'heavy' ? boost : 1
    if (remote.isOnline()) {
      remote.sendAdmin('snow', { level, boost: nextBoost })
      return
    }
    if (level === weather.level && nextBoost === (weather.boost ?? 1)) return
    const now = worldNow()
    // 쌓인 눈은 바꾸기 전의 양으로 지금까지를 먼저 셈해 둔다.
    snowCoverAt(now)
    weather = {
      level,
      fromAmount: instant ? SNOW_AMOUNT[level] : snowAmountAt(now),
      changedAtMs: now,
      boost: nextBoost,
      fromBoost: instant ? nextBoost : snowBoostAt(now),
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
    if (remote.isOnline()) {
      remote.sendAdmin('track', { index: trackIndex })
      return
    }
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
    // 버스를 타고 왔으면, 내릴 때 버스의 방에서 나와 이 맵의 방으로 들어간다.
    afterRideOnce()
    // 서버 주소가 정해져 있으면 방 서버에 들어간다(없으면 혼자 접속한 채로 있는다).
    remote.connect(state, {
      onWorld: applySnapshot,
      onSnowmen: replaceSnowmen,
      onSnowmanChange: changeSnowmen,
      onCorrection: (cx, cz) => {
        correction = { x: cx, z: cz }
      },
      onSpotDenied: () => {
        // 앉으려던 자리에 다른 사람이 먼저 앉았다: 일어나 의자 앞으로 물러난다.
        const exit = leaveSpot(state)
        if (exit) correction = exit
      },
      onRideDenied: () => {
        // 타려던 뒷자리에 다른 사람이 먼저 탔다: 다시 내린다.
        setRide(state, null, null, worldNow())
      },
      onStatus: notify,
    })
    return state
  },

  /** 내 캐릭터를 세계에서 내보낸다. */
  leaveLocalCharacter() {
    remote.disconnect()
    forgetRider(LOCAL_ID, worldNow())
    removeCharacter(LOCAL_ID)
  },

  /** 내 캐릭터의 위치와 방향을 알린다. (동시 접속에서는 이 값이 서버로 간다) */
  moveLocalCharacter(x: number, z: number, heading: number) {
    const me = getCharacter(LOCAL_ID)
    if (!me) return
    me.x = x
    me.z = z
    me.heading = heading
    remote.reportMove(x, z, heading)
  },

  /** 관리자가 날아다니다 내려설 때: 내 캐릭터를 먼 자리로 한 번에 옮긴다. */
  jumpLocalCharacter(x: number, z: number, heading: number) {
    const me = getCharacter(LOCAL_ID)
    if (!me) return
    me.x = x
    me.z = z
    me.heading = heading
    remote.reportJump(x, z, heading)
  },

  /** 지금 서버가 관리자의 먼 자리 옮기기를 받아 주는지 (혼자 접속했을 때는 언제나 된다) */
  allowsAdminJump(): boolean {
    return remote.allowsAdminJump()
  },

  /** 서버가 내 위치를 고쳐 주었으면 그 자리를 돌려준다(한 번만). 내 캐릭터가 매 프레임 확인한다. */
  consumeCorrection(): { x: number; z: number } | null {
    const taken = correction
    correction = null
    return taken
  },

  /** 내 캐릭터가 몸짓(손 흔들기, 인사)을 한다. 다른 몸짓을 하는 중이면 무시된다. */
  gestureLocalCharacter(type: Exclude<GestureType, 'build'>, force = false): boolean {
    if (!startGesture(LOCAL_ID, type, worldNow(), force)) return false
    remote.sendGesture(type)
    return true
  },

  /** 내 캐릭터가 3초 동안 웃는다. 누를 때마다 3초가 다시 시작된다. */
  smileLocalCharacter() {
    const now = worldNow()
    startSmile(LOCAL_ID, now, now + SMILE_SECONDS * 1000)
    remote.sendSmile()
  },

  /**
   * 눈 위에 눕거나(1), 누운 채 팔다리를 휘젓거나(2), 일어난다(0). 바뀌었으면 true.
   * 눈이 쌓인 곳(차도가 아닌 곳)에서만 누울 수 있다. 충분히 휘젓고 일어나면 그 자리에 눈 천사 자국이 남는다.
   */
  setLocalLie(mode: 0 | 1 | 2): boolean {
    const now = worldNow()
    const me = getCharacter(LOCAL_ID)
    if (!me || (me.lie ?? 0) === mode) return false
    if (mode !== 0 && !me.lie) {
      if (me.spotId || me.ride || activeGesture(me, now)) return false
      if (snowCoverAt(now) < 0.3 || isOnRoad(me.x, me.z, groundHeight(me.x, me.z))) return false
      if (me.crouch) {
        me.crouch = false
        remote.sendCrouch(false)
      }
    }
    const angel = setLie(me, mode, now)
    remote.sendLie(mode)
    if (angel) {
      const spot = angelSpot(me)
      addAngel(spot.x, spot.z, me.heading, now)
      remote.sendAngel(spot.x, spot.z, me.heading)
    }
    return true
  },
  /** 지금 눈 위에 누울 수 있는지 (안내 글에 쓴다) */
  canLieDown(nowMs: number = worldNow()): boolean {
    const me = getCharacter(LOCAL_ID)
    return !!me && !me.spotId && !me.ride && snowCoverAt(nowMs) >= 0.3 && !isOnRoad(me.x, me.z, groundHeight(me.x, me.z))
  },
  getAngels: listAngels,
  getAngelsVersion: angelsVersion,

  /** 쪼그려 앉거나(true) 일어난다(false). 자리에 앉아 있거나 무엇을 타고 있으면 쪼그려 앉지 않는다. 바뀌었으면 true */
  setLocalCrouch(on: boolean): boolean {
    const me = getCharacter(LOCAL_ID)
    if (!me) return false
    const next = on && !me.spotId && !me.ride
    if ((me.crouch ?? false) === next) return false
    me.crouch = next
    remote.sendCrouch(next)
    return true
  },

  /** 지금 이 공간에 있는 모든 캐릭터 */
  getCharacters: listCharacters,
  /** 내 캐릭터 (아직 없으면 undefined) */
  getLocalCharacter(): CharacterState | undefined {
    return getCharacter(LOCAL_ID)
  },
  subscribeCharacters,

  /** 캐릭터가 지금 하고 있는 몸짓 (없으면 null) */
  getActiveGesture(character: CharacterState, nowMs: number = worldNow()): GestureType | null {
    return activeGesture(character, nowMs)
  },

  /** 두 캐릭터가 같은 몸짓을 해서 반짝임이 생길 때 알림을 받는다. */
  onSparkle,

  /** 어떤 자리(벤치, 불가, 악기)를 지금 몇 명이 쓰고 있는지 */
  countAtSpot,

  // ---------- 머무는 자리 ----------

  /** 내 캐릭터가 지금 쓸 수 있는 가장 가까운 자리 (없으면 null). 화면 아래 안내에 쓴다 */
  getNearbySpot(nowMs: number = worldNow()): Spot | null {
    const me = getCharacter(LOCAL_ID)
    if (!me || me.spotId || me.ride || activeGesture(me, nowMs)) return null
    return nearestSpot(me, nowMs)
  },

  /**
   * 스페이스 키로 지금 쓸 수 있는 것: 머무는 자리(벤치, 불가, 악기, 포장마차)나 그 밖의 것(선물 상자 등).
   * 둘 다 가까이 있으면 더 가까운 쪽을 고른다. 없으면 null.
   */
  getNearbyUse(nowMs: number = worldNow()): { spot: Spot } | { item: Interactable } | null {
    const me = getCharacter(LOCAL_ID)
    // 자전거를 타고 있을 때는 스페이스가 '내리기'다.
    if (!me || me.spotId || me.ride || activeGesture(me, nowMs)) return null
    const spot = nearestSpot(me, nowMs)
    const other = nearestInteractable(me.x, me.z)
    if (!spot) return other ? { item: other.item } : null
    if (!other) return { spot }
    const spotScore = Math.hypot(spot.x - me.x, spot.z - me.z) / spot.reach + (spot.kind === 'warm' ? 0.35 : 0)
    return other.score < spotScore ? { item: other.item } : { spot }
  },

  /** 머무는 자리가 아닌 것을 쓴다: 선물 상자를 열거나, 자전거에 탄다. 썼으면 true */
  useInteractable(item: Interactable): boolean {
    const now = worldNow()
    const me = getCharacter(LOCAL_ID)
    if (!me) return false
    if (item.kind === 'gift') {
      // 뚜껑이 닫힌 뒤에야 다시 열 수 있다.
      if (now - giftOpenedAt(item.index) < GIFT_OPEN_SECONDS * 1000) return false
      markGiftOpened(item.index, now)
      emitSparkle({ x: item.x, y: groundHeight(item.x, item.z) + 1.0, z: item.z })
      drawLetter()
      me.heading = Math.atan2(item.x - me.x, item.z - me.z)
      remote.sendGift(item.index)
      return true
    }
    if (item.kind === 'bus') {
      // 버스 정류장: 노선도를 연다. 노선도 판 쪽을 돌아본다.
      me.heading = BUS_STOP.heading - Math.PI / 2
      openMapSelect()
      return true
    }
    if (item.kind === 'globe') {
      // 스노우볼: 그쪽을 돌아보고, 유리 안을 들여다보는 화면을 연다.
      me.heading = Math.atan2(item.x - me.x, item.z - me.z)
      openSnowGlobe()
      return true
    }
    if (item.kind === 'donate') {
      // 모금 냄비: 동전을 넣고 꾸벅 인사한다. 냄비 위에 작은 반짝임. (산타의 답례는 streetNpc.ts가 이 인사를 보고 한다)
      if (!startGesture(LOCAL_ID, 'bow', now)) return false
      remote.sendGesture('bow')
      me.heading = Math.atan2(item.x - me.x, item.z - me.z)
      emitSparkle({ x: item.x, y: groundHeight(item.x, item.z) + 1.05, z: item.z })
      return true
    }
    if (item.kind === 'spin') {
      // 스케이트장: 손을 잡은 짝과 같이 돈다(짝의 화면도 이 몸짓을 보고 함께 돈다).
      if (!startGesture(LOCAL_ID, 'spin', now)) return false
      remote.sendGesture('spin')
      return true
    }
    // 자전거: 이미 타고 있거나, 자리에 앉아 있거나, 몸짓을 하는 중이면 탈 수 없다.
    if (me.ride || me.spotId || activeGesture(me, now) === 'build') return false
    if (item.kind === 'bike' || item.kind === 'tandem') {
      // 누가 세워 둔 자전거라면 그 자전거가 향한 쪽을 보고 올라탄다(서 있던 것은 setRide가 치운다).
      const left = getLeftBikes().find((b) => b.id === leftBikeIdOf(item.ref))
      if (left) me.heading = left.heading
      setRide(me, item.kind === 'bike' ? 'solo' : 'tandem', null, now)
      remote.sendRide(me.ride ?? null, null)
      return true
    }
    if (item.kind === 'sled') {
      // 눈썰매: 꼭대기의 썰매에 앉는다(자리까지는 Player가 옮겨 준다). 앞으로 가는 키를 누르면 출발한다.
      me.heading = SLED_HEADING
      setRide(me, 'sled', null, now)
      remote.sendRide('sled', null)
      return true
    }
    if (item.kind === 'sledback' && item.ref) {
      const driver = getCharacter(item.ref)
      if (!driver || driver.ride !== 'sled' || passengerOf(driver.id)) return false
      setRide(me, 'sledback', driver.id, now)
      const seat = sledRearSeat(getShown(driver.id) ?? driver)
      me.x = seat.x
      me.z = seat.z
      me.heading = driver.heading
      remote.sendRide('sledback', driver.id)
      return true
    }
    if (item.kind === 'ride' && item.ref) {
      const driver = getCharacter(item.ref)
      if (!driver || driver.ride !== 'tandem' || passengerOf(driver.id)) return false
      setRide(me, 'back', driver.id, now)
      const seat = rearSeatOf(getShown(driver.id) ?? driver)
      me.x = seat.x
      me.z = seat.z
      me.heading = driver.heading
      remote.sendRide('back', driver.id)
      return true
    }
    return false
  },

  // ---------- 자전거 ----------

  /** 자전거에서 내린다. 운전하던 자전거는 그 자리에 1분 서 있다가 거치대로 돌아간다. 타고 있지 않았으면 false */
  leaveRide(): boolean {
    const me = getCharacter(LOCAL_ID)
    if (!me || !me.ride) return false
    setRide(me, null, null, worldNow())
    remote.sendRide(null, null)
    return true
  },

  /** 자전거의 벨을 울린다(운전하는 사람만). 울렸으면 true */
  ringLocalBell(): boolean {
    const me = getCharacter(LOCAL_ID)
    if (!me || !ringBell(me, worldNow())) return false
    remote.sendBell()
    return true
  },

  /** 이어진 서버가 스케이트장과 눈썰매를 아는지 */
  knowsPlayAreas(): boolean {
    return remote.knowsPlayAreas()
  },

  /** 이어진 서버가 자전거의 빠르기를 받아 주는지 */
  allowsBikeSpeed(): boolean {
    return remote.allowsBikeSpeed()
  },

  /** 내가 운전하는 2인용 자전거의 뒷자리에 누가 타고 있는지 */
  hasPassenger(): boolean {
    return !!passengerOf(LOCAL_ID)
  },

  /** 이름표로 캐릭터를 찾는다 (없으면 undefined) */
  getCharacter,

  /** 화면에서 클릭한 방향이 가리키는 것 (선물 상자 등). 없으면 null */
  getInteractableOnRay: interactableOnRay,

  // ---------- 선물 상자의 편지 ----------
  getLetter,
  closeLetter,
  subscribeLetter,

  // ---------- 버스 정류장 (맵 고르기) ----------
  isMapSelectOpen,
  closeMapSelect,
  subscribeMapSelect,
  isSnowGlobeOpen,
  closeSnowGlobe,
  subscribeSnowGlobe,
  /** 버스 안에서 내가 앉은 자리(서버가 정해 준 번호, 없으면 -1)와 자리 옮기기 */
  getBusSeat: () => remote.getBusSeat(),
  subscribeBusSeat: (listener: () => void) => remote.subscribeBusSeat(listener),
  sendBusSeat: (seat: number) => remote.sendBusSeat(seat),
  /** 같은 버스에 탄 다른 사람들 (버스를 타고 있을 때만 뜻이 있다) */
  getBusPassengers(): CharacterState[] {
    return listCharacters().filter((c) => remote.isRemoteId(c.id))
  },
  /** 맵마다 지금 있는 사람 수를 서버에 물어본다. 혼자 접속했거나 예전 서버면 빈 값 */
  fetchPeopleByMap: () => remote.fetchPeopleByMap(),
  /** 버스의 목적지: 고른 곳(없으면 null), 고르기(null이면 취소), 올라타는 중인 곳 */
  getBusDestination,
  chooseBusDestination,
  getBoarding,
  getGiftOpenedAt: giftOpenedAt,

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
    const now = worldNow()
    const me = getCharacter(LOCAL_ID)
    if (!me || me.spotId || me.ride || activeGesture(me, now)) return null
    const spot = nearestSpot(me, now)
    if (!spot || !enterSpot(me, spot, now)) return null
    // 같은 방 사람들에게 알린다. 자리가 이미 찼으면 서버가 거절하고, 그러면 다시 일어난다.
    if (spot.kind === 'stall') {
      if (spot.food) remote.sendFood(spot.food)
      remote.sendGesture('bow')
    } else {
      remote.sendSpot(spot.id, me.x, me.z, me.heading)
    }
    return spot
  },

  /** 쓰던 자리에서 나온다. 앉아 있었다면 일어설 자리를 돌려준다. */
  leaveLocalSpot(): { x: number; z: number } | null {
    const me = getCharacter(LOCAL_ID)
    if (!me) return null
    const exit = leaveSpot(me)
    remote.sendSpot(null, exit?.x ?? me.x, exit?.z ?? me.z, me.heading)
    return exit
  },

  // ---------- 눈 발자국 ----------

  /** 눈 위에 발자국을 하나 찍는다. 눈이 쌓여 있지 않거나 눈을 치운 차도 위이면 찍히지 않는다. */
  addFootprint(x: number, z: number, heading: number) {
    const now = worldNow()
    if (snowCoverAt(now) < 0.12) return
    if (isOnRoad(x, z, groundHeight(x, z))) return
    addFootprint(x, z, heading, now)
  },
  getFootprints,
  getFootprintSerial,

  // ---------- 눈사람 ----------

  /** 지금 눈사람을 만들 수 있는지: 눈이 쌓여 있고, 다른 몸짓을 하는 중이 아니어야 한다. */
  canBuildSnowman(nowMs: number = worldNow()): boolean {
    const me = getCharacter(LOCAL_ID)
    return !!me && !me.ride && hasSnowCover(nowMs) && !activeGesture(me, nowMs)
  },

  /** 내 캐릭터 앞에 눈사람을 짓기 시작한다. 전에 지은 눈사람은 새것이 완성되면 사라진다. */
  buildSnowman(): boolean {
    const now = worldNow()
    const me = getCharacter(LOCAL_ID)
    if (!me || me.ride || !hasSnowCover(now) || !startGesture(LOCAL_ID, 'build', now)) return false
    if (remote.isOnline()) {
      // 동시 접속: 서버가 눈사람을 만들어 모두에게 알려 준다(한 사람에 하나만 남기는 것도 서버가 한다).
      const spot = snowmanSpot(me)
      remote.sendBuild(spot.x, spot.z, me.heading + Math.PI)
    } else {
      startSnowman(me, now)
    }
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
  getMidnightElapsed(nowMs: number = worldNow()): number | null {
    return midnightElapsed(nowMs)
  },

  /** 지금 불꽃놀이 중인지 */
  isFireworksOn(nowMs: number = worldNow()): boolean {
    return fireworksOn(nowMs)
  },

  /** 곧 자정인지: 자정 2분 전부터 true. 시간이 멈춰 있으면 예고하지 않는다 */
  isMidnightSoon(nowMs: number = worldNow()): boolean {
    if (time.frozen || midnightElapsed(nowMs) !== null) return false
    return secondsUntilMidnight(cycleSecondsAt(nowMs)) <= NOTICE_SECONDS
  },

  /** 자정(불꽃놀이)까지 남은 시간(하루 안 시각, 초) */
  getSecondsUntilMidnight(nowMs: number = worldNow()): number {
    return secondsUntilMidnight(cycleSecondsAt(nowMs))
  },

  /** 달빛무지개분수가 켜진 정도(0~1)와, 다음 분수까지 남은 시간(초) */
  getFountainLevel(nowMs: number = worldNow()): number {
    return fountainLevel(nowMs, cycleSecondsAt(nowMs), midnightElapsed(nowMs) !== null)
  },
  getSecondsUntilFountain(nowMs: number = worldNow()): number {
    return secondsUntilFountain(cycleSecondsAt(nowMs))
  },
  /** 분수의 지금 모습(켜진 정도와 이번 회차가 시작한 뒤 지난 시간). 늘 같은 객체를 돌려준다 */
  getFountainNow(nowMs: number = worldNow()): FountainNow {
    return fountainNow(nowMs, cycleSecondsAt(nowMs), midnightElapsed(nowMs) !== null)
  },
  /**
   * 관리자: 분수를 지금 바로 켠다(2분).
   * @param skipSeconds 확인용: 이만큼 지난 장면부터 본다(서버 없이 볼 때만)
   */
  startFountain(skipSeconds = 0) {
    if (remote.isOnline()) {
      remote.sendAdmin('fountain')
      return
    }
    startFountainNow(worldNow() - skipSeconds * 1000)
  },

  /** 자정 이벤트를 지금 바로 시작한다. (관리자 기능, 확인용) */
  startMidnightEvent() {
    if (remote.isOnline()) {
      remote.sendAdmin('midnight')
      return
    }
    startMidnightNow(worldNow())
    notify()
  },

  // ---------- 동시 접속 ----------

  /** 동시 접속으로 빌드되었는지 (서버 주소가 정해져 있는지) */
  isOnlineBuild(): boolean {
    return remote.enabled
  },

  /** 연결 상태의 자세한 기록 (원인을 찾을 때 쓴다) */
  getConnectionTrace() {
    return remote.getTrace()
  },

  /** 지금 방 서버에 이어져 있는지 */
  isOnline(): boolean {
    return remote.isOnline()
  },

  /** 관리자 권한이 있는지: 혼자 접속하는 테스트 버전에서는 누구나, 동시 접속에서는 비밀번호를 맞힌 사람만 */
  isAdmin(): boolean {
    return remote.enabled ? remote.isAdmin() : true
  },

  /** 관리자 비밀번호를 서버에 물어본다. 결과는 getAdminAnswer()로 읽는다 */
  adminLogin(password: string) {
    remote.adminLogin(password)
  },

  /** 비밀번호 확인의 마지막 결과: 'none'(아직 안 물어봄), 'ok', 'wrong', 'wait'(잠시 뒤에 다시) */
  getAdminAnswer() {
    return remote.getAdminAnswer()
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
    tickCats(worldNow(), dt, activity, fireOn, weather.level === 'heavy')
  },
  /** 고양이가 울 때 알림을 받는다 */
  onMeow,

  /** 매 프레임 한 번 불러서 세계를 조금 진행시킨다. */
  tick(dt: number) {
    const now = worldNow()
    tickStreetNpcs(now)
    tickSwings(now, dt)
    // 자정 이벤트는 혼자 접속할 때만 여기서 시작한다. 동시 접속에서는 서버가 시작을 알려 준다.
    if (!remote.isOnline()) tickMidnight(now, cycleSecondsAt(now), time.frozen)
    // 같은 방에 다른 사람이 있으면 NPC는 자리를 비킨다(NPC는 내 화면에만 있기 때문이다).
    setNpcsPresent(!remote.hasOthers())
    tickNpcs(now, dt, getCharacter(LOCAL_ID))
    tickActivities(now)
    tickRiders(now)
    // 고른 버스가 서 있고 정류장 가까이에 있으면 올라탄다(자전거를 탄 채로는 탈 수 없다).
    const me = getCharacter(LOCAL_ID)
    if (!isRiding()) tickBusBoarding(me, now, !!me?.ride)
    pruneSnowmen(now)
    pruneAngels(now)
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
export type { Interactable } from './interact'
export type { CatState } from './cats'
