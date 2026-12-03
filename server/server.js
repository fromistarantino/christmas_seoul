/**
 * 크리스마스 서울: 동시 접속용 방 서버.
 *
 * 하는 일
 *  - 접속자를 방에 넣는다. 방은 맵마다 따로 있고, 방 하나에 최대 30명, 넘치면 새 방을 만든다.
 *  - 모두가 함께 보는 세계의 상태(시간, 날씨, 음악, 눈사람, 자정 이벤트)를 갖고 있다가 알려 준다.
 *  - 접속자의 위치(가까운 사람은 1초에 10번, 먼 사람은 드물게), 몸짓, 앉기·연주, 손에 든 음식, 자전거 타기를 같은 방의 다른 사람에게 전한다.
 *  - 이동 속도와 행동의 빈도를 검사해서 이상한 값은 버린다.
 *  - 관리자 비밀번호를 확인한다. 비밀번호는 서버의 환경 변수(ADMIN_PASSWORD)에만 있다.
 *
 * 하지 않는 일
 *  - 채팅과 로그인이 없다. 개인정보를 받지도 저장하지도 않는다.
 *  - 닉네임은 화면이 무작위로 고른 '낱말의 번호 두 개'로만 받는다. 글자는 받지 않으므로 직접 지은 이름이 오갈 수 없다.
 *  - 접속 주소(IP)는 한 곳에서 너무 많이 접속하는 것을 막는 데만 잠깐 쓰고, 기록하지 않는다.
 *
 * 환경 변수
 *  PORT             듣는 포트 (기본 8787)
 *  ADMIN_PASSWORD   관리자 비밀번호. 정하지 않으면 관리자 기능이 잠긴다
 *  ALLOWED_ORIGINS  접속을 허락할 사이트 주소(쉼표로 구분). 정하지 않으면 모두 허락한다(테스트용)
 *  MAX_PEOPLE       서버 전체의 최대 인원 (기본 300)
 *  MAX_PER_SOURCE   같은 인터넷 주소에서 동시에 접속할 수 있는 수 (기본 6)
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'

const PORT = Number(process.env.PORT ?? 8787)
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? ''
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean)

/** 환경 변수에서 1 이상의 정수를 읽는다. 없거나 잘못된 값이면 기본값을 쓴다 */
function envCount(name, fallback) {
  const value = Number(process.env[name])
  return Number.isInteger(value) && value >= 1 ? value : fallback
}
/**
 * 서버 전체의 최대 인원(모든 방을 합쳐서). 다 차면 새로 온 사람은 혼자 접속한 채로 있다가, 자리가 나면 들어온다.
 * 사람이 많을수록 서버가 내보내는 데이터(요금)가 늘어서 끝을 정해 둔다. 환경 변수 MAX_PEOPLE로 바꿀 수 있다.
 */
const MAX_PEOPLE = envCount('MAX_PEOPLE', 300)
/**
 * 한 곳(같은 인터넷 주소)에서 동시에 접속할 수 있는 수. 환경 변수 MAX_PER_SOURCE로 바꿀 수 있다.
 * 한 행사장이나 학교처럼 여러 사람이 같은 인터넷을 쓰는 곳에서 모일 때는 이 값을 올려야 한다.
 */
const MAX_CONNECTIONS_PER_SOURCE = envCount('MAX_PER_SOURCE', 6)

// ---------- 정해 둔 값 (화면 쪽 코드와 같아야 한다) ----------
/** 방 하나의 최대 인원 */
const ROOM_CAPACITY = 30
/** 하루의 길이(초). src/world/clock.ts의 CYCLE_SECONDS */
const CYCLE_SECONDS = 1800
/** 자정의 하루 안 시각(초). src/world/midnight.ts의 MIDNIGHT_CYCLE (밤 780초 시작 + 400초) */
const MIDNIGHT_CYCLE = 1180
/** 자정 이벤트의 길이(초). src/world/midnight.ts의 EVENT_SECONDS */
const EVENT_SECONDS = 75
/** 가장 빠른 이동 속도(m/s): 달리기. src/player/Player.tsx의 RUN_SPEED */
const RUN_SPEED = 3.2
/** 자전거를 탔을 때의 가장 빠른 속도(m/s). src/world/bikes.ts의 TANDEM_PAIR_SPEED */
const BIKE_SPEED = 5.4
/** 서버의 판 번호: 화면이 '무엇을 아는 서버인지' 가리는 데 쓴다 (2 = 자전거, 3 = 맵마다 다른 방, 4 = 관리자가 날다가 내려서기, 5 = 짧은 위치 신호와 전체 정원) */
const SERVER_VERSION = 5
/** 웃기 키를 한 번 누르면 웃는 시간(초). src/world/characters.ts의 SMILE_SECONDS */
const SMILE_SECONDS = 3
/** 눈: src/world/worldState.ts와 같은 값 */
const SNOW_AMOUNT = { none: 0, light: 0.35, heavy: 1 }
const SNOW_TRANSITION_SECONDS = 10
const SNOW_COVER_SECONDS = 300
/** 눈사람: src/world/snowmen.ts와 같은 값 */
const SNOWMAN_BUILD_SECONDS = 3
const SNOWMAN_LIFETIME_SECONDS = 600
const SNOWMAN_FADE_SECONDS = 0.7
/** 받은 음식을 들고 있는 시간(초). src/world/activity.ts의 FOOD_SECONDS */
const FOOD_SECONDS = 50
/** 자리의 종류별 정원: 벤치와 악기는 한 자리에 한 명, 불가는 여럿 */
const SPOT_CAPACITY = { seat: 1, play: 1, warm: 12 }

// ---------- 맵 (방은 맵마다 따로 둔다) ----------
/**
 * 서버가 아는 맵. 이름표는 화면 쪽의 src/maps/index.ts와 같아야 한다.
 *  dir:  그 맵의 walk.json이 든 폴더 (public 안)
 *  mask: 걸을 수 있는 칸을 적은 파일 (server 안). 모델을 만들 때 scripts/build_model.py가 함께 만든다
 * 첫 번째가 기본 맵이다: 맵을 알리지 않는 예전 화면은 여기로 들어온다.
 */
const MAPS = [
  { id: 'dongdaemun', dir: 'models', mask: 'walk-mask.bin' },
  // 시험용: 같은 맵의 다른 방 (src/maps/index.ts의 설명을 볼 것)
  { id: 'dongdaemun-test', dir: 'models', mask: 'walk-mask.bin' },
]
const DEFAULT_MAP = MAPS[0].id

// ---------- 걷는 구역 지도 (이동 검사에 쓴다) ----------
const here = dirname(fileURLToPath(import.meta.url))
/** 맵의 이름표 → 걷는 구역 지도. 지도를 못 읽은 맵은 null(위치는 속도만 검사한다) */
const walks = new Map()
for (const map of MAPS) {
  try {
    // 지도의 크기는 사이트와 같은 파일(walk.json)에서, 걸을 수 있는지는 칸 하나에 1비트인 파일에서 읽는다.
    const meta = JSON.parse(readFileSync(join(here, '../public', map.dir, 'walk.json'), 'utf8'))
    walks.set(map.id, { ...meta, bits: readFileSync(join(here, map.mask)) })
  } catch {
    walks.set(map.id, null)
    console.warn(`걷는 구역 지도를 읽지 못했습니다(${map.id}). 위치는 속도만 검사합니다.`)
  }
}

/** 그 맵의 그 자리(와 그 둘레 반 미터)가 걸을 수 있는 곳인지. 지도를 못 읽었으면 늘 true */
function nearWalkable(mapId, x, z) {
  const walk = walks.get(mapId)
  if (!walk) return true
  const ix = Math.floor((x - walk.minX) / walk.cell)
  const iz = Math.floor((z - walk.minZ) / walk.cell)
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const cx = ix + dx
      const cz = iz + dz
      if (cx < 0 || cz < 0 || cx >= walk.width || cz >= walk.height) continue
      const cell = cz * walk.width + cx
      if ((walk.bits[cell >> 3] >> (7 - (cell & 7))) & 1) return true
    }
  }
  return false
}

// ---------- 세계의 상태 (모든 방이 함께 쓴다) ----------
const world = {
  // 처음 값은 화면 쪽과 같다: 실제 시계를 30분으로 나눈 나머지가 하루 안 시각이 된다.
  time: { anchorRealMs: 0, anchorCycleSec: 0, speed: 1, frozen: false },
  weather: { level: 'light', fromAmount: SNOW_AMOUNT.light, changedAtMs: 0 },
  snowCover: { amount: 0.7, atMs: Date.now() },
  music: { trackIndex: 0, serial: 0 },
  /** 자정 이벤트가 시작한 시각(밀리초). 진행 중이 아니면 null */
  midnightStartedAt: null,
}

function wrapCycle(seconds) {
  return ((seconds % CYCLE_SECONDS) + CYCLE_SECONDS) % CYCLE_SECONDS
}

function cycleSecondsAt(nowMs) {
  const t = world.time
  if (t.frozen) return t.anchorCycleSec
  return wrapCycle(t.anchorCycleSec + ((nowMs - t.anchorRealMs) / 1000) * t.speed)
}

function snowAmountAt(nowMs) {
  const w = world.weather
  const f = Math.min(Math.max((nowMs - w.changedAtMs) / (SNOW_TRANSITION_SECONDS * 1000), 0), 1)
  return w.fromAmount + (SNOW_AMOUNT[w.level] - w.fromAmount) * (f * f * (3 - 2 * f))
}

function updateSnowCover(nowMs) {
  const dt = Math.min(Math.max((nowMs - world.snowCover.atMs) / 1000, 0), 60)
  if (dt <= 0) return
  const falling = snowAmountAt(nowMs)
  const rate = falling > 0.02 ? falling / 90 : -1 / SNOW_COVER_SECONDS
  world.snowCover = { amount: Math.min(Math.max(world.snowCover.amount + rate * dt, 0), 1), atMs: nowMs }
}

function worldSnapshot() {
  return {
    time: world.time,
    weather: world.weather,
    snowCover: world.snowCover,
    music: world.music,
    midnightStartedAt: world.midnightStartedAt,
  }
}

// ---------- 방 ----------
/** @type {Map<string, { id: string, map: string, clients: Map<string, any>, snowmen: any[], nextSnowmanId: number }>} */
const rooms = new Map()
let roomSerial = 0
let clientSerial = 0
/** 한 곳에서 동시에 접속한 수 (주소 자체가 아니라 그 지문만 메모리에 둔다) */
const connectionsPerSource = new Map()
/** 지금 방에 들어와 있는 사람의 수 (모든 방을 합쳐서) */
let peopleCount = 0

/** 그 맵의 방 가운데 사람이 가장 많으면서 자리가 남은 방을 고른다. 없으면 새 방을 만든다. */
function pickRoom(mapId) {
  let best = null
  for (const room of rooms.values()) {
    if (room.map !== mapId || room.clients.size >= ROOM_CAPACITY) continue
    if (!best || room.clients.size > best.clients.size) best = room
  }
  if (best) return best
  const room = { id: `room-${++roomSerial}`, map: mapId, clients: new Map(), snowmen: [], nextSnowmanId: 1 }
  rooms.set(room.id, room)
  return room
}

function send(client, message) {
  if (client.ws.readyState === 1) client.ws.send(JSON.stringify(message))
}

function broadcast(room, message, except = null) {
  const text = JSON.stringify(message)
  for (const other of room.clients.values()) {
    if (other !== except && other.ws.readyState === 1) other.ws.send(text)
  }
}

function broadcastAll(message) {
  for (const room of rooms.values()) broadcast(room, message)
}

function publicCharacter(client) {
  return {
    id: client.id,
    look: client.look,
    x: client.x,
    z: client.z,
    heading: client.heading,
    gesture: client.gesture,
    gestureStartedMs: client.gestureStartedMs,
    spotId: client.spotId,
    holding: client.holding,
    holdingUntilMs: client.holdingUntilMs,
    smileUntilMs: client.smileUntilMs,
    ride: client.ride,
    rideWith: client.rideWith,
  }
}

/** 그 사람이 운전하는 2인용 자전거의 뒷자리에 탄 사람. 없으면 null */
function passengerOf(driver) {
  for (const other of driver.room.clients.values()) if (other.ride === 'back' && other.rideWith === driver.id) return other
  return null
}

/** 자전거에서 내리게 한다. 운전하던 사람이면 뒷자리의 사람도 함께 내린다(자전거가 사라지므로). 모두에게 알린다 */
function endRide(client, tellSelf) {
  if (!client.ride) return
  const passenger = client.ride === 'tandem' ? passengerOf(client) : null
  client.ride = null
  client.rideWith = null
  broadcast(client.room, { type: 'ride', id: client.id, kind: null }, tellSelf ? null : client)
  if (passenger) {
    passenger.ride = null
    passenger.rideWith = null
    broadcast(client.room, { type: 'ride', id: passenger.id, kind: null })
  }
}

// ---------- 들어온 값 검사 ----------
const COLOR = /^#[0-9a-fA-F]{6}$/
/** 닉네임의 번호가 가질 수 있는 범위 (src/world/nicknames.ts의 NAME_LIMIT과 같아야 한다) */
const NAME_LIMIT = 100
const isNamePart = (v) => Number.isInteger(v) && v >= 0 && v < NAME_LIMIT
/** 닉네임의 번호 두 개를 꺼낸다. 맞는 값이 아니면 null (예전 화면은 닉네임을 보내지 않는다) */
function readName(value) {
  if (!Array.isArray(value) || value.length !== 2 || !value.every(isNamePart)) return null
  return [value[0], value[1]]
}
const SPOT_ID = /^(seat|play|warm)-[a-z0-9-]{1,24}$/
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v)

/** 정해진 시간(ms) 안에 한 번만 허락한다. 허락했으면 true */
function allowEvery(client, key, ms, now) {
  if (now - (client.last[key] ?? 0) < ms) return false
  client.last[key] = now
  return true
}

function samePassword(given) {
  if (!ADMIN_PASSWORD || typeof given !== 'string') return false
  // 길이가 달라도 걸리는 시간이 같도록, 둘 다 지문으로 바꾼 뒤 견준다.
  const a = createHash('sha256').update(given).digest()
  const b = createHash('sha256').update(ADMIN_PASSWORD).digest()
  return timingSafeEqual(a, b)
}

const handlers = {
  /** 위치: 너무 빠르거나 걸을 수 없는 곳이면 받아들이지 않고 마지막 자리로 되돌린다 */
  move(client, message, now) {
    const { x, z, h } = message
    if (!isNumber(x) || !isNumber(z) || !isNumber(h)) return
    const dt = Math.min((now - client.movedAt) / 1000, 2)
    // 자리에 앉거나 일어날 때는 몇 미터 옮겨질 수 있다.
    const jump = now < client.jumpAllowedUntil ? 4 : 0
    // 자전거를 타고 있으면 그만큼 더 빨리 갈 수 있다.
    const reach = (client.ride ? BIKE_SPEED : RUN_SPEED) * 1.4 * dt + 0.6 + jump
    // 관리자는 맵을 확인하려고 날아다니다 먼 자리에 내려설 수 있다(걸을 수 있는 곳이어야 하는 것은 같다).
    const adminJump = client.admin && message.jump === true
    if ((!adminJump && Math.hypot(x - client.x, z - client.z) > reach) || !nearWalkable(client.room.map, x, z)) {
      if (allowEvery(client, 'correct', 500, now)) send(client, { type: 'correct', x: client.x, z: client.z })
      return
    }
    client.x = x
    client.z = z
    client.heading = h
    client.movedAt = now
    client.dirty = true
  },

  /** 몸짓: 손 흔들기와 인사. 1.2초에 한 번까지 */
  gesture(client, message, now) {
    if (message.kind !== 'wave' && message.kind !== 'bow') return
    if (!allowEvery(client, 'gesture', 1200, now)) return
    client.gesture = message.kind
    client.gestureStartedMs = now
    broadcast(client.room, { type: 'gesture', id: client.id, kind: message.kind, at: now }, client)
  },

  /** 웃기: 3초 동안 웃는다. 0.4초에 한 번까지 */
  smile(client, message, now) {
    if (!allowEvery(client, 'smile', 400, now)) return
    client.smileUntilMs = now + SMILE_SECONDS * 1000
    broadcast(client.room, { type: 'smile', id: client.id, until: client.smileUntilMs }, client)
  },

  /** 눈사람: 눈이 쌓여 있어야 하고, 3초에 한 번까지. 한 사람에 하나만 남는다 */
  build(client, message, now) {
    const { x, z, h } = message
    if (!isNumber(x) || !isNumber(z) || !isNumber(h)) return
    updateSnowCover(now)
    if (world.snowCover.amount <= 0.12) return
    if (Math.hypot(x - client.x, z - client.z) > 2.5 || !nearWalkable(client.room.map, x, z)) return
    if (!allowEvery(client, 'build', SNOWMAN_BUILD_SECONDS * 1000, now)) return
    const room = client.room
    const buildMs = SNOWMAN_BUILD_SECONDS * 1000
    // 같은 사람이 전에 지은 눈사람은 새것이 완성되는 순간 사라지기 시작한다.
    for (const snowman of room.snowmen) {
      if (snowman.ownerId === client.id) snowman.removeAtMs = Math.min(snowman.removeAtMs, now + buildMs)
    }
    room.snowmen.push({
      id: room.nextSnowmanId++,
      ownerId: client.id,
      x,
      z,
      heading: h,
      scarfColor: client.look.scarfColor,
      startedMs: now,
      removeAtMs: now + buildMs + SNOWMAN_LIFETIME_SECONDS * 1000,
    })
    client.gesture = 'build'
    client.gestureStartedMs = now
    broadcast(room, { type: 'gesture', id: client.id, kind: 'build', at: now }, client)
    broadcast(room, { type: 'snowmen', list: room.snowmen })
  },

  /** 자리 쓰기(앉기, 손 쬐기, 연주)와 그만두기. 자리가 차 있으면 거절한다 */
  spot(client, message, now) {
    if (!allowEvery(client, 'spot', 200, now)) return
    const { spotId, x, z, h } = message
    if (spotId === null) {
      client.spotId = null
    } else {
      // 자전거를 탄 채로는 앉거나 연주할 수 없다.
      if (client.ride) return
      if (typeof spotId !== 'string' || !SPOT_ID.test(spotId)) return
      const capacity = SPOT_CAPACITY[spotId.split('-')[0]]
      let count = 0
      for (const other of client.room.clients.values()) if (other !== client && other.spotId === spotId) count++
      if (count >= capacity) {
        send(client, { type: 'spot-denied', spotId })
        return
      }
      client.spotId = spotId
    }
    client.jumpAllowedUntil = now + 1500
    if (isNumber(x) && isNumber(z) && isNumber(h) && Math.hypot(x - client.x, z - client.z) < 4 && nearWalkable(client.room.map, x, z)) {
      client.x = x
      client.z = z
      client.heading = h
      client.movedAt = now
    }
    broadcast(client.room, { type: 'spot', id: client.id, spotId: client.spotId, x: client.x, z: client.z, h: client.heading }, client)
  },

  /** 포장마차에서 음식 받기. 2초에 한 번까지 */
  food(client, message, now) {
    if (message.kind !== 'bungeoppang' && message.kind !== 'eomuk') return
    if (!allowEvery(client, 'food', 2000, now)) return
    client.holding = message.kind
    client.holdingUntilMs = now + FOOD_SECONDS * 1000
    broadcast(client.room, { type: 'hold', id: client.id, kind: client.holding, until: client.holdingUntilMs }, client)
  },

  /** 선물 상자 열기: 뚜껑이 열리는 모습을 같은 방 사람들에게 전한다. 편지의 글은 오가지 않는다. 1.5초에 한 번까지 */
  gift(client, message, now) {
    if (!Number.isInteger(message.index) || message.index < 0 || message.index > 255) return
    if (!allowEvery(client, 'gift', 1500, now)) return
    broadcast(client.room, { type: 'gift', index: message.index, at: now }, client)
  },

  /**
   * 자전거에 타기(1인용 solo, 2인용의 앞 tandem, 2인용의 뒷자리 back)와 내리기(null).
   * 뒷자리는 같은 방에서 가까이 있는, 뒷자리가 빈 2인용에만 탈 수 있다. 0.15초에 한 번까지
   */
  ride(client, message, now) {
    if (!allowEvery(client, 'ride', 150, now)) return
    const { kind } = message
    if (kind === null || kind === undefined) {
      endRide(client, false)
      // 뒷자리에서 내리면 자전거 옆으로 몇 걸음 옮겨진다.
      client.jumpAllowedUntil = now + 1500
      return
    }
    if (kind !== 'solo' && kind !== 'tandem' && kind !== 'back') return
    if (client.ride) endRide(client, false)
    let driver = null
    if (kind === 'back') {
      driver = typeof message.with === 'string' ? client.room.clients.get(message.with) : null
      const ok =
        driver && driver !== client && driver.ride === 'tandem' && !passengerOf(driver) && Math.hypot(driver.x - client.x, driver.z - client.z) < 6
      if (!ok) {
        send(client, { type: 'ride-denied' })
        return
      }
      client.jumpAllowedUntil = now + 1500
    }
    if (client.spotId) {
      client.spotId = null
      broadcast(client.room, { type: 'spot', id: client.id, spotId: null, x: client.x, z: client.z, h: client.heading }, client)
    }
    client.ride = kind
    client.rideWith = driver ? driver.id : null
    broadcast(client.room, { type: 'ride', id: client.id, kind, ...(driver && { with: driver.id }) }, client)
  },

  /** 시계 맞추기 */
  ping(client, message, now) {
    if (isNumber(message.t)) send(client, { type: 'pong', t: message.t, now })
  },

  /** 관리자 비밀번호 확인. 1분에 다섯 번까지만 시도할 수 있다 */
  'admin-login'(client, message, now) {
    client.loginTries = client.loginTries.filter((at) => now - at < 60000)
    if (client.loginTries.length >= 5) {
      send(client, { type: 'admin', ok: false, reason: 'wait' })
      return
    }
    client.loginTries.push(now)
    client.admin = samePassword(message.password)
    send(client, { type: 'admin', ok: client.admin })
  },

  /** 관리자 기능: 날씨, 시간 고정과 재개, 곡 선택, 자정 이벤트 */
  admin(client, message, now) {
    if (!client.admin) return
    if (message.action === 'snow' && message.level in SNOW_AMOUNT) {
      updateSnowCover(now)
      world.weather = { level: message.level, fromAmount: snowAmountAt(now), changedAtMs: now }
    } else if (message.action === 'freeze' && isNumber(message.cycle)) {
      world.time = { ...world.time, anchorCycleSec: wrapCycle(message.cycle), frozen: true }
    } else if (message.action === 'resume') {
      if (world.time.frozen) world.time = { ...world.time, anchorRealMs: now, frozen: false }
    } else if (message.action === 'track' && Number.isInteger(message.index) && message.index >= 0 && message.index < 200) {
      world.music = { trackIndex: message.index, serial: world.music.serial + 1 }
    } else if (message.action === 'midnight') {
      world.midnightStartedAt = now
    } else {
      return
    }
    lastCycle = null
    broadcastAll({ type: 'world', world: worldSnapshot(), now })
  },
}

// ---------- 접속 ----------
const http = createServer((request, response) => {
  // 서버가 살아 있는지 확인하는 주소. 개인정보는 없고 방과 사람의 수만 알려 준다.
  let people = 0
  for (const room of rooms.values()) people += room.clients.size
  response.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' })
  response.end(JSON.stringify({ ok: true, v: SERVER_VERSION, maps: MAPS.map((map) => map.id), rooms: rooms.size, people, max: MAX_PEOPLE }))
})

const wss = new WebSocketServer({ server: http, maxPayload: 2048 })

wss.on('connection', (ws, request) => {
  const origin = (request.headers.origin ?? '').replace(/\/$/, '')
  if (ALLOWED_ORIGINS.length > 0 && !ALLOWED_ORIGINS.includes(origin)) {
    ws.close(1008, 'origin')
    return
  }
  // 한 곳에서 너무 많이 접속하지 못하게 한다. 주소는 지문으로만 다루고 기록하지 않는다.
  const address = String(request.headers['x-forwarded-for'] ?? request.socket.remoteAddress ?? '').split(',')[0].trim()
  const source = createHash('sha256').update(address).digest('hex').slice(0, 16)
  const sameSource = connectionsPerSource.get(source) ?? 0
  if (sameSource >= MAX_CONNECTIONS_PER_SOURCE) {
    ws.close(1008, 'too many')
    return
  }
  connectionsPerSource.set(source, sameSource + 1)

  /** 이 접속의 상태. hello를 받기 전에는 방에 들어가지 않는다 */
  let client = null
  let messageTimes = []
  const helloTimer = setTimeout(() => !client && ws.close(1008, 'hello'), 10000)

  ws.on('message', (data, isBinary) => {
    if (isBinary) return
    const now = Date.now()
    // 1초에 40개가 넘는 신호는 버린다. 계속 넘치면 끊는다.
    messageTimes = messageTimes.filter((at) => now - at < 1000)
    messageTimes.push(now)
    if (messageTimes.length > 40) {
      if (messageTimes.length > 120) ws.close(1008, 'flood')
      return
    }
    let message
    try {
      message = JSON.parse(data.toString())
    } catch {
      return
    }
    if (!message || typeof message.type !== 'string') return

    if (!client) {
      // 첫 신호: 차림(목도리와 모자 색, 닉네임의 번호)과 처음 선 자리를 알린다.
      if (message.type !== 'hello') return
      const look = message.look ?? {}
      if (!COLOR.test(look.scarfColor) || !COLOR.test(look.hatColor)) return
      // 어느 맵에 있는지. 알리지 않으면(예전 화면) 기본 맵이다. 서버가 모르는 맵이면 받지 않는다(화면은 혼자 접속한 채로 남는다).
      const mapId = message.map === undefined ? DEFAULT_MAP : message.map
      if (typeof mapId !== 'string' || !walks.has(mapId)) {
        ws.close(4004, 'unknown map')
        return
      }
      if (!isNumber(message.x) || !isNumber(message.z) || !nearWalkable(mapId, message.x, message.z)) return
      // 정원이 다 찼으면 받지 않는다. 화면은 혼자 접속한 채로 있다가 30초마다 다시 물어본다.
      if (peopleCount >= MAX_PEOPLE) {
        ws.close(4005, 'full')
        return
      }
      const name = readName(look.name)
      clearTimeout(helloTimer)
      const room = pickRoom(mapId)
      const serial = ++clientSerial
      client = {
        // 이름표는 접속 순서로 붙인 번호일 뿐, 사람을 알아볼 수 있는 정보가 아니다.
        id: `p${serial.toString(36)}`,
        serial,
        ws,
        room,
        look: { scarfColor: look.scarfColor, hatColor: look.hatColor, ...(name && { name }) },
        x: message.x,
        z: message.z,
        heading: isNumber(message.h) ? message.h : 0,
        gesture: null,
        gestureStartedMs: 0,
        spotId: null,
        holding: null,
        holdingUntilMs: 0,
        smileUntilMs: 0,
        ride: null,
        rideWith: null,
        movedAt: now,
        jumpAllowedUntil: 0,
        dirty: false,
        /** 마지막으로 움직인 박자와, 다른 사람의 위치를 이 사람에게 마지막으로 전한 박자(이름표 → 박자) */
        movedTick: 0,
        sentTick: new Map(),
        /** 짧은 위치 신호(숫자 묶음)를 읽을 줄 아는 화면인지. 예전 화면에는 글자로 보낸다 */
        compact: message.bin === 1,
        admin: false,
        loginTries: [],
        last: {},
      }
      updateSnowCover(now)
      send(client, {
        type: 'welcome',
        id: client.id,
        v: SERVER_VERSION,
        room: room.id,
        map: room.map,
        now,
        world: worldSnapshot(),
        characters: [...room.clients.values()].map(publicCharacter),
        snowmen: room.snowmen,
      })
      room.clients.set(client.id, client)
      peopleCount++
      broadcast(room, { type: 'join', character: publicCharacter(client) }, client)
      return
    }

    const handler = handlers[message.type]
    if (handler) handler(client, message, now)
  })

  ws.on('close', () => {
    clearTimeout(helloTimer)
    const left = (connectionsPerSource.get(source) ?? 1) - 1
    if (left <= 0) connectionsPerSource.delete(source)
    else connectionsPerSource.set(source, left)
    if (!client) return
    const room = client.room
    // 운전하던 사람이 나가면 뒷자리의 사람도 내리게 된다.
    endRide(client, false)
    room.clients.delete(client.id)
    peopleCount--
    for (const other of room.clients.values()) other.sentTick.delete(client.id)
    broadcast(room, { type: 'leave', id: client.id })
    if (room.clients.size === 0) rooms.delete(room.id)
  })

  ws.on('error', () => ws.close())
})

// ---------- 주기적으로 하는 일 ----------
/**
 * 위치 전하기: 서버가 내보내는 데이터의 거의 전부가 이것이라, 두 가지로 양을 줄인다.
 *  1) 가까운 사람의 위치는 자주, 먼 사람의 위치는 드물게 전한다. 멀리 있는 사람은 작게 보여서 티가 나지 않는다.
 *  2) 글자 대신 숫자 묶음으로 보낸다(한 사람에 9바이트). 예전 화면에는 전처럼 글자로 보낸다.
 */
/** [이 거리(m) 안이면, 박자 몇 번에 한 번 전할지]. 박자는 1초에 10번이다 */
const MOVE_TIERS = [
  [18, 1],
  [50, 2],
  [120, 4],
]
/** 그보다 먼 사람: 1초에 한 번 */
const MOVE_FAR_EVERY = 10
/** 숫자 묶음에서 위치 1m를 이만큼의 정수로 적는다 (2cm 단위, ±655m까지) */
const POSITION_SCALE = 50
const TURN = Math.PI * 2
let tick = 0

function moveEvery(distanceSquared) {
  for (const [within, every] of MOVE_TIERS) if (distanceSquared < within * within) return every
  return MOVE_FAR_EVERY
}

const toShort = (meters) => Math.max(-32768, Math.min(32767, Math.round(meters * POSITION_SCALE)))

/**
 * 숫자 묶음: 첫 바이트는 종류(1 = 위치들). 그 뒤로 한 사람에 9바이트씩
 * [이름표의 번호 4바이트][x 2바이트][z 2바이트][방향 1바이트(한 바퀴를 256으로 나눈 값)]
 */
function packMoves(list) {
  const buffer = Buffer.allocUnsafe(1 + list.length * 9)
  buffer[0] = 1
  let at = 1
  for (const c of list) {
    buffer.writeUInt32LE(c.serial, at)
    buffer.writeInt16LE(toShort(c.x), at + 4)
    buffer.writeInt16LE(toShort(c.z), at + 6)
    buffer[at + 8] = Math.round(((((c.heading % TURN) + TURN) % TURN) / TURN) * 256) & 255
    at += 9
  }
  return buffer
}

const round2 = (value) => Math.round(value * 100) / 100

// 1초에 10번: 움직인 사람들의 위치를 같은 방 사람들에게 전한다.
setInterval(() => {
  tick++
  for (const room of rooms.values()) {
    for (const client of room.clients.values()) {
      if (!client.dirty) continue
      client.dirty = false
      client.movedTick = tick
      room.movedTick = tick
    }
    // 한동안 아무도 움직이지 않은 방은 건너뛴다(드물게 전하는 먼 사람의 마지막 위치까지 다 전한 뒤다).
    if (tick - (room.movedTick ?? -Infinity) > MOVE_FAR_EVERY) continue
    for (const to of room.clients.values()) {
      if (to.ws.readyState !== 1) continue
      const list = []
      for (const client of room.clients.values()) {
        if (client === to) continue
        const last = to.sentTick.get(client.id) ?? 0
        // 마지막으로 전한 뒤로 움직이지 않았으면 다시 전하지 않는다.
        if (client.movedTick <= last) continue
        const dx = client.x - to.x
        const dz = client.z - to.z
        if (tick - last < moveEvery(dx * dx + dz * dz)) continue
        to.sentTick.set(client.id, tick)
        list.push(client)
      }
      if (list.length === 0) continue
      if (to.compact) to.ws.send(packMoves(list))
      else to.ws.send(JSON.stringify({ type: 'moves', list: list.map((c) => [c.id, round2(c.x), round2(c.z), round2(c.heading)]) }))
    }
  }
}, 100)

// 1초에 4번: 자정을 넘는지 살피고, 눈과 눈사람을 정리한다.
let lastCycle = null
setInterval(() => {
  const now = Date.now()
  updateSnowCover(now)

  if (world.midnightStartedAt !== null && now - world.midnightStartedAt > EVENT_SECONDS * 1000) world.midnightStartedAt = null
  const cycle = cycleSecondsAt(now)
  if (!world.time.frozen && lastCycle !== null && world.midnightStartedAt === null) {
    // 시계가 흐르다가 자정을 넘는 순간에만 이벤트를 시작한다(멈춘 시간에서는 시작하지 않는다).
    const advanced = wrapCycle(cycle - lastCycle)
    if (advanced > 0 && advanced < CYCLE_SECONDS / 4 && wrapCycle(MIDNIGHT_CYCLE - lastCycle) <= advanced) {
      world.midnightStartedAt = now
      broadcastAll({ type: 'world', world: worldSnapshot(), now })
    }
  }
  lastCycle = cycle

  for (const room of rooms.values()) {
    const alive = room.snowmen.filter((s) => now < s.removeAtMs + SNOWMAN_FADE_SECONDS * 1000)
    if (alive.length !== room.snowmen.length) {
      room.snowmen = alive
      broadcast(room, { type: 'snowmen', list: alive })
    }
  }
}, 250)

http.listen(PORT, () => {
  console.log(`방 서버가 ${PORT}번 포트에서 듣고 있습니다. (최대 ${MAX_PEOPLE}명, 같은 곳에서 ${MAX_CONNECTIONS_PER_SOURCE}명까지)`)
  if (!ADMIN_PASSWORD) console.log('ADMIN_PASSWORD가 없어 관리자 기능은 잠겨 있습니다.')
})
