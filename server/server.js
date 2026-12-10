/**
 * 크리스마스 서울: 동시 접속용 방 서버.
 *
 * 하는 일
 *  - 접속자를 방에 넣는다. 방은 맵마다 따로 있고, 방 하나에 최대 300명(모두가 한 공간에서 서로 보인다), 넘치면 새 방을 만든다.
 *  - 모두가 함께 보는 세계의 상태(시간, 날씨, 음악, 눈사람, 자정 이벤트)를 갖고 있다가 알려 준다.
 *  - 접속자의 위치(가장 가까운 사람들은 1초에 10번, 나머지는 드물게), 몸짓, 앉기·연주, 손에 든 음식, 자전거 타기를 같은 방의 다른 사람에게 전한다.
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
 *  ROOM_CAPACITY    방 하나의 최대 인원 (기본 300, 가장 많게는 500)
 *  MAX_PER_SOURCE   같은 인터넷 주소에서 동시에 접속할 수 있는 수 (기본 6)
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { CAT_MOODS, createCats, tickCats } from './catBrain.js'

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

/**
 * 방 하나의 최대 인원. 같은 방의 사람들은 모두 서로 보인다. 환경 변수 ROOM_CAPACITY로 바꿀 수 있다.
 * 짧은 위치 신호가 방 안의 자리 번호를 9비트로 적기 때문에 500을 넘길 수 없다.
 */
const ROOM_CAPACITY = Math.min(envCount('ROOM_CAPACITY', 300), 500)
/** 방 하나에 남겨 두는 눈사람의 수. 넘치면 가장 오래된 것부터 사라진다(300명이 저마다 하나씩 지으면 화면이 버겁다) */
const MAX_SNOWMEN = 40

// ---------- 정해 둔 값 (화면 쪽 코드와 같아야 한다) ----------
/** 하루의 길이(초). src/world/clock.ts의 CYCLE_SECONDS */
const CYCLE_SECONDS = 1800
/** 자정(불꽃놀이)의 하루 안 시각(초). src/world/schedule.ts의 fireworks.startMinute × 60 */
const MIDNIGHT_CYCLE = 1200
/** 자정 이벤트의 길이(초). src/world/schedule.ts의 FIREWORKS_EVENT_SECONDS (종소리 6 + 불꽃 90 + 4) */
const EVENT_SECONDS = 100
/** 관리자가 바로 시작한 분수가 이어지는 시간(초). src/world/schedule.ts의 fountain.seconds */
const FOUNTAIN_SECONDS = 120
/** 가장 빠른 이동 속도(m/s): 달리기. src/player/Player.tsx의 RUN_SPEED */
const RUN_SPEED = 3.2
/** 자전거를 탔을 때의 가장 빠른 속도(m/s). src/world/bikes.ts의 TANDEM_PAIR_SPEED */
const BIKE_SPEED = 5.4
/** 서버의 판 번호: 화면이 '무엇을 아는 서버인지' 가리는 데 쓴다 (2 = 자전거, 3 = 맵마다 다른 방, 4 = 관리자가 날다가 내려서기, 5 = 짧은 위치 신호와 전체 정원, 6 = 한 방에 300명, 7 = 펑펑의 2배·3배 눈, 10 = 자전거 벨, 11 = 버스 방, 12 = 불꽃놀이 시간표와 분수, 13 = 스케이트장과 눈썰매, 14 = 고양이와 쪼그려 앉기, 15 = 박수, 16 = 라면·그네 구르기·눈 천사) */
const SERVER_VERSION = 16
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
/** 라면: 끓는 시간(초)과, 받은 뒤 들고 있을 수 있는 시간(초). src/world/activity.ts의 RAMEN_COOK_SECONDS, RAMEN_HOLD_SECONDS */
const RAMEN_COOK_SECONDS = 5
const RAMEN_HOLD_SECONDS = 90
/** 눈 천사 자국: 남아 있는 시간(초)과 한 방에 남기는 개수. src/world/angels.ts와 같은 값 */
const ANGEL_SECONDS = 180
const MAX_ANGELS = 15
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
  { id: 'banpo', dir: 'maps/banpo', mask: 'masks/banpo.bin' },
  // extra: 모델에는 없지만 화면이 따로 깔아 둔 바닥 [서쪽 x, 동쪽 x, 북쪽 z, 남쪽 z]. src/maps/yeouido/play.ts와 같아야 한다 (스케이트장의 얼음과 내려가는 길, 눈썰매 언덕)
  { id: 'yeouido', dir: 'maps/yeouido', mask: 'masks/yeouido.bin', extra: [[-125, -95, -105, -83], [-148, -76, -14.5, 4.5]] },
]
const DEFAULT_MAP = MAPS[0].id

// ---------- 버스 (달리는 동안에만 있는 임시 방) ----------
/**
 * 버스의 방 이름: 'bus:출발맵>도착맵:버스번호'. 같은 버스를 탄 사람끼리 같은 방에 들어가 서로 보인다.
 * 버스 안에서는 걷지 않는다. 위치의 x 칸에 앉은 자리의 번호(0~11)를 넣어 전한다.
 */
const BUS_ROOM = new RegExp(`^bus:(${MAPS.map((map) => map.id).join('|')})>(${MAPS.map((map) => map.id).join('|')}):\\d{1,12}$`)
/** 버스 한 대의 정원. 넘치면 같은 이름의 버스가 한 대 더 생긴다 */
const BUS_CAPACITY = 12
/** 버스 안에서 받아 주는 신호 */
const BUS_ALLOWED = new Set(['gesture', 'smile', 'seat', 'ping', 'login', 'admin'])

// ---------- 걷는 구역 지도 (이동 검사에 쓴다) ----------
const here = dirname(fileURLToPath(import.meta.url))
/** 맵의 이름표 → 걷는 구역 지도. 지도를 못 읽은 맵은 null(위치는 속도만 검사한다) */
const walks = new Map()
for (const map of MAPS) {
  try {
    // 지도의 크기는 사이트와 같은 파일(walk.json)에서, 걸을 수 있는지는 칸 하나에 1비트인 파일에서 읽는다.
    const meta = JSON.parse(readFileSync(join(here, '../public', map.dir, 'walk.json'), 'utf8'))
    walks.set(map.id, { ...meta, bits: readFileSync(join(here, map.mask)), extra: map.extra ?? [] })
  } catch {
    walks.set(map.id, null)
    console.warn(`걷는 구역 지도를 읽지 못했습니다(${map.id}). 위치는 속도만 검사합니다.`)
  }
}

/** 그 맵의 그 자리(와 그 둘레 반 미터)가 걸을 수 있는 곳인지. 지도를 못 읽었으면 늘 true */
function nearWalkable(mapId, x, z) {
  const walk = walks.get(mapId)
  if (!walk) return true
  for (const [x0, x1, z0, z1] of walk.extra) if (x >= x0 - 0.5 && x <= x1 + 0.5 && z >= z0 - 0.5 && z <= z1 + 0.5) return true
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

/** 그 맵의 바로 그 칸이 걸을 수 있는 곳인지 (고양이가 쓴다). 지도를 못 읽었으면 늘 true */
function walkableAt(mapId, x, z) {
  const walk = walks.get(mapId)
  if (!walk) return true
  for (const [x0, x1, z0, z1] of walk.extra) if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return true
  const cx = Math.floor((x - walk.minX) / walk.cell)
  const cz = Math.floor((z - walk.minZ) / walk.cell)
  if (cx < 0 || cz < 0 || cx >= walk.width || cz >= walk.height) return false
  const cell = cz * walk.width + cx
  return ((walk.bits[cell >> 3] >> (7 - (cell & 7))) & 1) === 1
}

/** 자리를 가장 가까운 걸을 수 있는 칸으로 옮긴다(6m 안에서 찾는다) */
function snapToWalk(mapId, p) {
  for (let r = 0; r <= 6; r += 0.5) {
    for (let a = 0; a < 12; a++) {
      const x = p.x + Math.cos((a / 12) * Math.PI * 2) * r
      const z = p.z + Math.sin((a / 12) * Math.PI * 2) * r
      if (walkableAt(mapId, x, z)) {
        p.x = x
        p.z = z
        return
      }
    }
  }
}

// ---------- 세계의 상태 (모든 방이 함께 쓴다) ----------
const world = {
  // 처음 값은 화면 쪽과 같다: 실제 시계를 30분으로 나눈 나머지가 하루 안 시각이 된다.
  time: { anchorRealMs: 0, anchorCycleSec: 0, speed: 1, frozen: false },
  weather: { level: 'light', fromAmount: SNOW_AMOUNT.light, changedAtMs: 0, boost: 1, fromBoost: 1 },
  snowCover: { amount: 0.7, atMs: Date.now() },
  music: { trackIndex: 0, serial: 0 },
  /** 자정 이벤트가 시작한 시각(밀리초). 진행 중이 아니면 null */
  midnightStartedAt: null,
  /** 관리자가 분수를 바로 시작한 시각(정해진 시각의 분수는 화면이 시계를 보고 스스로 켠다) */
  fountainStartedAt: null,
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

/** 눈송이 배수(1~3): '펑펑'의 2배, 3배. 눈의 양과 같은 시간에 걸쳐 서서히 바뀐다. */
function snowBoostAt(nowMs) {
  const w = world.weather
  const f = Math.min(Math.max((nowMs - w.changedAtMs) / (SNOW_TRANSITION_SECONDS * 1000), 0), 1)
  return w.fromBoost + (w.boost - w.fromBoost) * (f * f * (3 - 2 * f))
}

function updateSnowCover(nowMs) {
  const dt = Math.min(Math.max((nowMs - world.snowCover.atMs) / 1000, 0), 60)
  if (dt <= 0) return
  const falling = snowAmountAt(nowMs) * snowBoostAt(nowMs)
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
    fountainStartedAt: world.fountainStartedAt,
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
  const bus = BUS_ROOM.test(mapId)
  const capacity = bus ? BUS_CAPACITY : ROOM_CAPACITY
  let best = null
  for (const room of rooms.values()) {
    if (room.map !== mapId || room.clients.size >= capacity) continue
    if (!best || room.clients.size > best.clients.size) best = room
  }
  if (best) return best
  const room = {
    id: `room-${++roomSerial}`,
    map: mapId,
    /** 버스의 방인지 */
    bus,
    clients: new Map(),
    snowmen: [],
    /** 눈 위에 남은 눈 천사 자국: { x, z, h, at } */
    angels: [],
    nextSnowmanId: 1,
    /** 길고양이(버스에는 없다)와, 마지막으로 전한 고양이들의 모습 */
    cats: bus ? [] : createCats(mapId, Date.now(), Math.random, (p) => snapToWalk(mapId, p)),
    catsText: '',
    /** 방 안의 자리 번호 → 접속자 (빈 자리는 null). 위치를 전할 때 이름표 대신 이 번호를 쓴다 */
    slots: new Array(ROOM_CAPACITY).fill(null),
    /** [받는 사람의 자리 * 정원 + 보낸 사람의 자리] → 얼마나 자주 전할지의 단계, 마지막으로 전한 박자 */
    tier: new Uint8Array(ROOM_CAPACITY * ROOM_CAPACITY),
    sent: new Uint32Array(ROOM_CAPACITY * ROOM_CAPACITY),
    movedTick: 0,
  }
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

/**
 * 잠깐 보이고 마는 것(몸짓, 웃기, 선물 상자 열기)은 그 사람을 가까이에서 보고 있는 사람들에게만 전한다.
 * 멀리 있는 사람의 화면에서는 그 캐릭터가 작고 단순하게 그려져서, 전해도 보이지 않는다.
 */
function broadcastNear(room, from, message) {
  const text = JSON.stringify(message)
  for (const other of room.clients.values()) {
    if (other === from || other.ws.readyState !== 1) continue
    if (room.tier[other.slot * ROOM_CAPACITY + from.slot] <= NEAR_TIER) other.ws.send(text)
  }
}

function broadcastAll(message) {
  for (const room of rooms.values()) broadcast(room, message)
}

function publicCharacter(client) {
  return {
    id: client.id,
    slot: client.slot,
    look: client.look,
    x: client.x,
    z: client.z,
    heading: client.heading,
    gesture: client.gesture,
    gestureStartedMs: client.gestureStartedMs,
    spotId: client.spotId,
    holding: client.holding,
    holdingUntilMs: client.holdingUntilMs,
    holdingFromMs: client.holdingFromMs ?? 0,
    lie: client.lie ?? 0,
    smileUntilMs: client.smileUntilMs,
    ride: client.ride,
    rideWith: client.rideWith,
    crouch: client.crouch,
  }
}

/** 고양이들의 모습을 전하는 꼴로 바꾼다: [x, z, 방향, 기분의 번호, 따르는 사람의 이름표(없으면 0)] */
function catList(room) {
  return room.cats.map(({ state: c }) => [
    Math.round(c.x * 100) / 100,
    Math.round(c.z * 100) / 100,
    Math.round(c.heading * 100) / 100,
    CAT_MOODS.indexOf(c.mood),
    c.friend ?? 0,
  ])
}

/** 그 사람이 모는 2인용 자전거(또는 눈썰매)의 뒷자리에 탄 사람. 없으면 null */
function passengerOf(driver) {
  for (const other of driver.room.clients.values()) {
    if ((other.ride === 'back' || other.ride === 'sledback') && other.rideWith === driver.id) return other
  }
  return null
}

/** 자전거에서 내리게 한다. 운전하던 사람이면 뒷자리의 사람도 함께 내린다(자전거가 사라지므로). 모두에게 알린다 */
function endRide(client, tellSelf) {
  if (!client.ride) return
  const passenger = client.ride === 'tandem' || client.ride === 'sled' ? passengerOf(client) : null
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

/** 놀다가 저절로 나오는 몸짓: 스케이트장의 휘청·엉덩방아·같이 돌기, 눈썰매 끝의 눈더미 */
const PLAY_GESTURES = new Set(['wobble', 'fall', 'spin', 'crash', 'swing'])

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
    // 빠르기를 어림해 둔다(고양이가 뛰어오는 사람을 알아본다). 움직이면 쪼그려 앉기는 풀린다.
    const moved = Math.hypot(x - client.x, z - client.z)
    client.speed = dt > 0.03 ? moved / dt : client.speed
    if (client.crouch && moved > 0.3) {
      client.crouch = false
      broadcast(client.room, { type: 'crouch', id: client.id, on: false }, client)
    }
    if (client.lie && moved > 0.3) {
      client.lie = 0
      broadcast(client.room, { type: 'lie', id: client.id, mode: 0 }, client)
    }
    client.x = x
    client.z = z
    client.heading = h
    client.movedAt = now
    client.dirty = true
  },

  /** 쪼그려 앉기(고양이를 부를 때). 켜고 끄는 것만 전한다 */
  crouch(client, message, now) {
    const on = message.on === true
    if (client.crouch === on || !allowEvery(client, 'crouch', 150, now)) return
    client.crouch = on && !client.ride && !client.spotId
    broadcast(client.room, { type: 'crouch', id: client.id, on: client.crouch }, client)
  },

  /** 눈 위에 눕기(눈 천사). mode: 0 일어남, 1 누움, 2 누워서 팔다리를 휘젓는 중 */
  lie(client, message, now) {
    const mode = message.mode === 1 || message.mode === 2 ? message.mode : 0
    if ((client.lie ?? 0) === mode || !allowEvery(client, 'lie', 120, now)) return
    client.lie = client.ride || client.spotId ? 0 : mode
    if (client.lie) client.crouch = false
    broadcast(client.room, { type: 'lie', id: client.id, mode: client.lie }, client)
  },

  /** 눈 천사 자국을 남긴다: 내가 있는 자리 가까이에만, 4초에 한 번까지. 방마다 가장 새것 15개만 둔다 */
  angel(client, message, now) {
    const { x, z, h } = message
    if (![x, z, h].every(Number.isFinite) || Math.hypot(x - client.x, z - client.z) > 3) return
    if (!allowEvery(client, 'angel', 4000, now)) return
    const room = client.room
    room.angels = room.angels.filter((a) => now - a.at < ANGEL_SECONDS * 1000)
    room.angels.push({ x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, h: Math.round(h * 100) / 100, at: now })
    while (room.angels.length > MAX_ANGELS) room.angels.shift()
    broadcast(room, { type: 'angel', ...room.angels[room.angels.length - 1] }, client)
  },

  /** 버스 안에서 다른 빈 자리로 옮겨 앉는다. 0.4초에 한 번까지 */
  seat(client, message, now) {
    const room = client.room
    if (!room.bus || !Number.isInteger(message.seat) || message.seat < 0 || message.seat >= BUS_CAPACITY) return
    if (!allowEvery(client, 'seat', 400, now)) return
    for (const other of room.clients.values()) if (other !== client && other.x === message.seat) return
    client.x = message.seat
    client.dirty = true
  },

  /** 몸짓: 손 흔들기와 인사, 박수는 1.2초에 한 번까지. 놀다가 나오는 몸짓(휘청, 엉덩방아, 같이 돌기, 눈더미에 박히기, 그네 구르기)은 0.5초에 한 번까지 */
  gesture(client, message, now) {
    if (PLAY_GESTURES.has(message.kind)) {
      if (!allowEvery(client, 'play-gesture', 500, now)) return
    } else {
      if (message.kind !== 'wave' && message.kind !== 'bow' && message.kind !== 'clap') return
      if (!allowEvery(client, 'gesture', 1200, now)) return
    }
    client.gesture = message.kind
    client.gestureStartedMs = now
    broadcastNear(client.room, client, { type: 'gesture', id: client.id, kind: message.kind, at: now })
  },

  /** 웃기: 3초 동안 웃는다. 0.4초에 한 번까지 */
  smile(client, message, now) {
    if (!allowEvery(client, 'smile', 400, now)) return
    client.smileUntilMs = now + SMILE_SECONDS * 1000
    broadcastNear(client.room, client, { type: 'smile', id: client.id, until: client.smileUntilMs })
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
    // 방에 눈사람이 너무 많으면 가장 오래된 것도 그때 함께 사라진다.
    const ends = []
    let standing = 0
    for (let i = room.snowmen.length - 1; i >= 0; i--) {
      const snowman = room.snowmen[i]
      const lasting = snowman.removeAtMs > now + buildMs
      if (lasting && (snowman.ownerId === client.id || ++standing >= MAX_SNOWMEN)) {
        snowman.removeAtMs = now + buildMs
        ends.push([snowman.id, snowman.removeAtMs])
      }
    }
    const added = {
      id: room.nextSnowmanId++,
      ownerId: client.id,
      x,
      z,
      heading: h,
      scarfColor: client.look.scarfColor,
      startedMs: now,
      removeAtMs: now + buildMs + SNOWMAN_LIFETIME_SECONDS * 1000,
    }
    room.snowmen.push(added)
    client.gesture = 'build'
    client.gestureStartedMs = now
    broadcastNear(room, client, { type: 'gesture', id: client.id, kind: 'build', at: now })
    // 새 화면에는 달라진 것만(새 눈사람과, 일찍 사라지게 된 것들) 알린다. 예전 화면에는 전처럼 목록을 통째로 보낸다.
    const change = JSON.stringify({ type: 'snowman', add: added, ends })
    let whole = null
    for (const other of room.clients.values()) {
      if (other.ws.readyState !== 1) continue
      if (other.proto >= 2) other.ws.send(change)
      else other.ws.send((whole ??= JSON.stringify({ type: 'snowmen', list: room.snowmen })))
    }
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
    if (message.kind !== 'bungeoppang' && message.kind !== 'eomuk' && message.kind !== 'ramen') return
    if (!allowEvery(client, 'food', 2000, now)) return
    client.holding = message.kind
    // 라면은 5초 끓인 뒤에 손에 들린다(from). 앉아서 먹기 시작하면 화면들이 알아서 줄여 센다.
    client.holdingFromMs = message.kind === 'ramen' ? now + RAMEN_COOK_SECONDS * 1000 : 0
    client.holdingUntilMs = message.kind === 'ramen' ? client.holdingFromMs + RAMEN_HOLD_SECONDS * 1000 : now + FOOD_SECONDS * 1000
    broadcast(client.room, { type: 'hold', id: client.id, kind: client.holding, until: client.holdingUntilMs, from: client.holdingFromMs }, client)
  },

  /** 선물 상자 열기: 뚜껑이 열리는 모습을 같은 방 사람들에게 전한다. 편지의 글은 오가지 않는다. 1.5초에 한 번까지 */
  gift(client, message, now) {
    if (!Number.isInteger(message.index) || message.index < 0 || message.index > 255) return
    if (!allowEvery(client, 'gift', 1500, now)) return
    broadcastNear(client.room, client, { type: 'gift', index: message.index, at: now })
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
    if (kind !== 'solo' && kind !== 'tandem' && kind !== 'back' && kind !== 'sled' && kind !== 'sledback') return
    if (client.ride) endRide(client, false)
    let driver = null
    if (kind === 'back' || kind === 'sledback') {
      // 뒷자리: 2인용 자전거의 뒤, 또는 다른 사람이 앉은 눈썰매의 뒤
      const front = kind === 'back' ? 'tandem' : 'sled'
      driver = typeof message.with === 'string' ? client.room.clients.get(message.with) : null
      const ok =
        driver && driver !== client && driver.ride === front && !passengerOf(driver) && Math.hypot(driver.x - client.x, driver.z - client.z) < 6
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

  /** 자전거의 벨: 운전하는 사람만, 0.5초에 한 번까지. 가까운 사람들에게 전한다 */
  bell(client, message, now) {
    if (client.ride !== 'solo' && client.ride !== 'tandem') return
    if (!allowEvery(client, 'bell', 500, now)) return
    broadcastNear(client.room, client, { type: 'bell', id: client.id })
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
      // boost: '펑펑'일 때만 2배, 3배가 된다. 이 값을 모르는 예전 화면은 보통의 펑펑으로 보인다.
      const boost = message.level === 'heavy' && (message.boost === 2 || message.boost === 3) ? message.boost : 1
      world.weather = {
        level: message.level,
        fromAmount: snowAmountAt(now),
        changedAtMs: now,
        boost,
        fromBoost: snowBoostAt(now),
      }
    } else if (message.action === 'freeze' && isNumber(message.cycle)) {
      world.time = { ...world.time, anchorCycleSec: wrapCycle(message.cycle), frozen: true }
    } else if (message.action === 'resume') {
      if (world.time.frozen) world.time = { ...world.time, anchorRealMs: now, frozen: false }
    } else if (message.action === 'track' && Number.isInteger(message.index) && message.index >= 0 && message.index < 200) {
      world.music = { trackIndex: message.index, serial: world.music.serial + 1 }
    } else if (message.action === 'midnight') {
      world.midnightStartedAt = now
      world.fountainStartedAt = null
    } else if (message.action === 'fountain') {
      world.fountainStartedAt = now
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
  // 맵마다 지금 있는 사람 수(버스 노선도에 보여 준다). 버스를 타고 있는 사람은 세지 않는다.
  const byMap = Object.fromEntries(MAPS.map((map) => [map.id, 0]))
  for (const room of rooms.values()) if (!room.bus) byMap[room.map] += room.clients.size
  response.end(JSON.stringify({ ok: true, v: SERVER_VERSION, maps: MAPS.map((map) => map.id), rooms: rooms.size, people, byMap, max: MAX_PEOPLE }))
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
      const onBus = typeof mapId === 'string' && BUS_ROOM.test(mapId)
      if (typeof mapId !== 'string' || (!onBus && !walks.has(mapId))) {
        ws.close(4004, 'unknown map')
        return
      }
      if (!onBus && (!isNumber(message.x) || !isNumber(message.z) || !nearWalkable(mapId, message.x, message.z))) return
      // 정원이 다 찼으면 받지 않는다. 화면은 혼자 접속한 채로 있다가 30초마다 다시 물어본다.
      if (peopleCount >= MAX_PEOPLE) {
        ws.close(4005, 'full')
        return
      }
      const name = readName(look.name)
      clearTimeout(helloTimer)
      const room = pickRoom(mapId)
      const serial = ++clientSerial
      // 버스에서는 빈 자리 가운데 번호가 가장 작은 자리에 앉힌다.
      let seat = -1
      if (room.bus) {
        const taken = new Set([...room.clients.values()].map((other) => other.x))
        seat = 0
        while (taken.has(seat)) seat++
      }
      // 방 안의 빈 자리 번호를 하나 받는다. 전에 그 번호를 쓰던 사람의 기록은 지운다.
      const slot = room.slots.indexOf(null)
      for (let other = 0; other < ROOM_CAPACITY; other++) {
        room.tier[slot * ROOM_CAPACITY + other] = room.tier[other * ROOM_CAPACITY + slot] = FAR_TIER
        room.sent[slot * ROOM_CAPACITY + other] = room.sent[other * ROOM_CAPACITY + slot] = 0
      }
      client = {
        // 이름표는 접속 순서로 붙인 번호일 뿐, 사람을 알아볼 수 있는 정보가 아니다.
        id: `p${serial.toString(36)}`,
        serial,
        slot,
        ws,
        room,
        look: { scarfColor: look.scarfColor, hatColor: look.hatColor, ...(name && { name }) },
        x: room.bus ? seat : message.x,
        z: room.bus ? 0 : message.z,
        heading: !room.bus && isNumber(message.h) ? message.h : 0,
        gesture: null,
        gestureStartedMs: 0,
        spotId: null,
        holding: null,
        holdingUntilMs: 0,
        smileUntilMs: 0,
        ride: null,
        rideWith: null,
        crouch: false,
        speed: 0,
        movedAt: now,
        jumpAllowedUntil: 0,
        dirty: false,
        /** 마지막으로 움직인 박자 */
        movedTick: 0,
        /** 화면이 읽을 줄 아는 신호의 판: 0 = 글자만(예전 화면), 1 = 짧은 위치 신호, 2 = 더 짧은 위치 신호와 눈사람의 달라진 것만 */
        proto: message.bin === 2 ? 2 : message.bin === 1 ? 1 : 0,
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
        ...(room.bus && { seat }),
        now,
        world: worldSnapshot(),
        characters: [...room.clients.values()].map(publicCharacter),
        snowmen: room.snowmen,
        angels: room.angels.filter((a) => now - a.at < ANGEL_SECONDS * 1000),
        cats: catList(room),
      })
      room.clients.set(client.id, client)
      room.slots[slot] = client
      peopleCount++
      // 들어오자마자 가까운 사람들과 서로 보이도록, 1초를 기다리지 않고 단계를 바로 매긴다.
      rankFor(room, client)
      for (const other of room.clients.values()) {
        if (other !== client) room.tier[other.slot * ROOM_CAPACITY + slot] = room.tier[slot * ROOM_CAPACITY + other.slot]
      }
      broadcast(room, { type: 'join', character: publicCharacter(client) }, client)
      return
    }

    // 버스 안에서는 앉은 채로 할 수 있는 것만 받는다.
    if (client.room.bus && !BUS_ALLOWED.has(message.type)) return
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
    room.slots[client.slot] = null
    peopleCount--
    broadcast(room, { type: 'leave', id: client.id })
    if (room.clients.size === 0) rooms.delete(room.id)
  })

  ws.on('error', () => ws.close())
})

// ---------- 주기적으로 하는 일 ----------
/**
 * 위치 전하기: 서버가 내보내는 데이터의 거의 전부가 이것이다.
 * 한 방에 300명이 있으면 한 사람에게 299명의 위치를 전해야 해서, 그대로 1초에 10번씩 보내면 감당할 수 없다.
 * 그래서 세 가지로 양을 줄인다.
 *  1) 받는 사람마다, 가까운 순서로 줄을 세워 앞쪽 사람들의 위치만 자주 전한다. 멀리 있거나 뒤쪽인 사람은 드물게 전한다.
 *     화면도 가까운 사람만 자세히 그리고 나머지는 작고 단순하게 그려서, 드물게 와도 티가 나지 않는다.
 *  2) 움직이지 않은 사람의 위치는 다시 보내지 않는다.
 *  3) 글자 대신 숫자 묶음으로 보낸다(한 사람에 6바이트). 예전 화면에는 전처럼 글자로 보낸다.
 */
/** 단계별로 박자 몇 번에 한 번 전할지. 박자는 1초에 10번이다 (1초에 10번, 5번, 2번, 2초에 1번) */
const TIER_EVERY = [1, 2, 5, 20]
/** 가까운 순서로 이 번째까지가 그 단계다: 16번째까지 0단계, 48번째까지 1단계, 112번째까지 2단계, 나머지는 3단계 */
const TIER_RANK = [16, 48, 112]
/** 줄에서 앞쪽이어도 이 거리(m)보다 멀면 그 단계까지만 올라간다 */
const TIER_DISTANCE = [18, 50, 120]
const FAR_TIER = 3
/** 몸짓 같은 잠깐의 일을 전해 받는 단계 (가까운 순서로 48번째까지, 50m 안) */
const NEAR_TIER = 1
/** 숫자 묶음에서 위치 1m를 이만큼의 정수로 적는다 (2cm 단위, ±655m까지) */
const POSITION_SCALE = 50
const TURN = Math.PI * 2
let tick = 0

/** 받는 사람 한 명의 단계를 다시 매긴다: 방의 다른 사람들을 가까운 순서로 줄 세운다. 한 사람당 1초에 한 번 한다 */
const ranking = []
function rankFor(room, to) {
  ranking.length = 0
  for (const client of room.clients.values()) {
    if (client === to) continue
    const dx = client.x - to.x
    const dz = client.z - to.z
    ranking.push({ slot: client.slot, d2: dx * dx + dz * dz })
  }
  ranking.sort((a, b) => a.d2 - b.d2)
  const row = to.slot * ROOM_CAPACITY
  for (let i = 0; i < ranking.length; i++) {
    const { slot, d2 } = ranking[i]
    let tier = i < TIER_RANK[0] ? 0 : i < TIER_RANK[1] ? 1 : i < TIER_RANK[2] ? 2 : FAR_TIER
    while (tier < FAR_TIER && d2 > TIER_DISTANCE[tier] * TIER_DISTANCE[tier]) tier++
    room.tier[row + slot] = tier
  }
}

const toShort = (meters) => Math.max(-32768, Math.min(32767, Math.round(meters * POSITION_SCALE)))
const turnShare = (heading) => (((heading % TURN) + TURN) % TURN) / TURN

/**
 * 숫자 묶음 2판: 첫 바이트는 종류(2 = 위치들). 그 뒤로 한 사람에 6바이트씩
 * [방 안의 자리 번호 9비트 + 방향 7비트(한 바퀴를 128로 나눈 값)][x 2바이트][z 2바이트]
 */
function packMoves(list) {
  const buffer = Buffer.allocUnsafe(1 + list.length * 6)
  buffer[0] = 2
  let at = 1
  for (const c of list) {
    buffer.writeUInt16LE(c.slot | ((Math.round(turnShare(c.heading) * 128) & 127) << 9), at)
    buffer.writeInt16LE(toShort(c.x), at + 2)
    buffer.writeInt16LE(toShort(c.z), at + 4)
    at += 6
  }
  return buffer
}

/** 숫자 묶음 1판(잠깐 쓰였던 화면용): 한 사람에 9바이트 [이름표의 번호 4][x 2][z 2][방향 1] */
function packMovesV1(list) {
  const buffer = Buffer.allocUnsafe(1 + list.length * 9)
  buffer[0] = 1
  let at = 1
  for (const c of list) {
    buffer.writeUInt32LE(c.serial, at)
    buffer.writeInt16LE(toShort(c.x), at + 4)
    buffer.writeInt16LE(toShort(c.z), at + 6)
    buffer[at + 8] = Math.round(turnShare(c.heading) * 256) & 255
    at += 9
  }
  return buffer
}

const round2 = (value) => Math.round(value * 100) / 100
const moved = []

// 1초에 10번: 움직인 사람들의 위치를 같은 방 사람들에게 전한다.
setInterval(() => {
  tick++
  for (const room of rooms.values()) {
    for (const client of room.clients.values()) {
      // 한 사람당 1초에 한 번, 누가 가까운지 다시 줄 세운다(방 전체를 한 박자에 몰아서 하지 않게 나눠 한다).
      if ((client.slot + tick) % 10 === 0) rankFor(room, client)
      if (!client.dirty) continue
      client.dirty = false
      client.movedTick = tick
      room.movedTick = tick
    }
    // 한동안 아무도 움직이지 않은 방은 건너뛴다(드물게 전하는 사람들의 마지막 위치까지 다 전한 뒤다).
    if (tick - room.movedTick > TIER_EVERY[FAR_TIER]) continue
    for (const to of room.clients.values()) {
      if (to.ws.readyState !== 1) continue
      const row = to.slot * ROOM_CAPACITY
      moved.length = 0
      for (const client of room.clients.values()) {
        if (client === to) continue
        const last = room.sent[row + client.slot]
        // 마지막으로 전한 뒤로 움직이지 않았으면 다시 전하지 않는다.
        if (client.movedTick <= last) continue
        if (tick - last < TIER_EVERY[room.tier[row + client.slot]]) continue
        room.sent[row + client.slot] = tick
        moved.push(client)
      }
      if (moved.length === 0) continue
      if (to.proto === 2) to.ws.send(packMoves(moved))
      else if (to.proto === 1) to.ws.send(packMovesV1(moved))
      else to.ws.send(JSON.stringify({ type: 'moves', list: moved.map((c) => [c.id, round2(c.x), round2(c.z), round2(c.heading)]) }))
    }
  }
}, 100)

// 1초에 5번: 사람이 있는 방의 고양이를 움직이고, 달라진 것이 있으면 그 방에 전한다.
const CAT_TICK_MS = 200
setInterval(() => {
  const now = Date.now()
  const cycle = cycleSecondsAt(now)
  // 밤에 더 활발하고, 모닥불은 저녁부터 새벽까지 탄다.
  const activity = cycle > 780 && cycle < 1620 ? 0.9 : 0.45
  const fireOn = cycle > 600 && cycle < 1700 ? 1 : 0.2
  for (const room of rooms.values()) {
    if (room.bus || room.clients.size === 0 || room.cats.length === 0) continue
    const people = []
    for (const client of room.clients.values()) {
      people.push({ id: client.id, x: client.x, z: client.z, speed: now - client.movedAt > 500 ? 0 : (client.speed ?? 0), crouch: client.crouch === true })
    }
    tickCats(room.cats, {
      now,
      dt: CAT_TICK_MS / 1000,
      people,
      activity,
      fireOn,
      heavySnow: world.weather.level === 'heavy',
      walkable: (x, z) => walkableAt(room.map, x, z),
      rand: Math.random,
      emit: (type, index) => broadcast(room, { type, i: index }),
    })
    const list = catList(room)
    const text = JSON.stringify(list)
    if (text !== room.catsText) {
      room.catsText = text
      broadcast(room, { type: 'cats', list })
    }
  }
}, CAT_TICK_MS)

// 1초에 4번: 자정을 넘는지 살피고, 눈과 눈사람을 정리한다.
let lastCycle = null
setInterval(() => {
  const now = Date.now()
  updateSnowCover(now)

  if (world.midnightStartedAt !== null && now - world.midnightStartedAt > EVENT_SECONDS * 1000) world.midnightStartedAt = null
  if (world.fountainStartedAt !== null && now - world.fountainStartedAt > FOUNTAIN_SECONDS * 1000) world.fountainStartedAt = null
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
      // 새 화면은 사라질 시각을 이미 알고 있어 스스로 지운다. 예전 화면에만 목록을 다시 보낸다.
      let whole = null
      for (const other of room.clients.values()) {
        if (other.proto < 2 && other.ws.readyState === 1) other.ws.send((whole ??= JSON.stringify({ type: 'snowmen', list: alive })))
      }
    }
  }
}, 250)

http.listen(PORT, () => {
  console.log(`방 서버가 ${PORT}번 포트에서 듣고 있습니다. (최대 ${MAX_PEOPLE}명, 방 하나에 ${ROOM_CAPACITY}명, 같은 곳에서 ${MAX_CONNECTIONS_PER_SOURCE}명까지)`)
  if (!ADMIN_PASSWORD) console.log('ADMIN_PASSWORD가 없어 관리자 기능은 잠겨 있습니다.')
})
