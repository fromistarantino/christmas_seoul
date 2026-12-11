/**
 * 동시 접속: 방 서버(server/server.js)와의 연결.
 *
 * 빌드할 때 서버 주소(VITE_SERVER_URL)를 주면 동시 접속으로 동작하고, 주지 않으면 지금까지처럼 혼자 접속한다.
 * 이 파일은 월드 상태의 안쪽에서만 쓴다. 화면 코드는 여전히 worldState만 바라본다.
 *
 * 주고받는 것
 *  - 보내기: 내 위치(1초에 10번, 바뀌었을 때만), 몸짓, 눈사람 짓기, 자리 쓰기, 음식 받기, 자전거 타기와 내리기
 *  - 받기: 같은 방 사람들(최대 300명)의 위치(가까운 사람들은 1초에 10번, 나머지는 드물게)와 가까운 사람의 몸짓, 눈사람 목록, 세계의 상태(시간, 날씨, 음악, 자정 이벤트)
 * 채팅과 계정이 없고 개인정보를 보내지 않는다. 서버가 붙여 주는 이름표는 접속 순서의 번호일 뿐이다.
 * 닉네임은 글자가 아니라 낱말의 번호 두 개로 오간다(nicknames.ts). 직접 지은 글자는 보낼 수 없다.
 */
import {
  addCharacter,
  getCharacter,
  listCharacters,
  removeCharacter,
  startGesture,
  startSmile,
  type CharacterLook,
  type CharacterState,
  type GestureType,
  type RideKind,
} from './characters'
import { forgetRider, isBackSeat, ringBell, setRide } from './bikes'
import { addAngel, setAngels, setLie } from './angels'
import { applyServedCats, meow, stopServedCats } from './cats'
import { markGiftOpened } from './gifts'
import { toNameCode } from './nicknames'
import { ACTIVE_MAP, DEFAULT_MAP } from '../maps'
import { isRiding, rideRoomId } from './busTrip'
import type { FoodKind } from './places'
import type { Snowman } from './snowmen'
import { setClockOffset, worldNow } from './time'

const SERVER_URL = ((import.meta.env.VITE_SERVER_URL as string | undefined) ?? '').trim()

/** 서버가 알려 주는 세계의 상태 */
export interface WorldSnapshot {
  time: { anchorRealMs: number; anchorCycleSec: number; speed: number; frozen: boolean }
  weather: { level: 'none' | 'light' | 'heavy'; fromAmount: number; changedAtMs: number; boost?: number; fromBoost?: number }
  snowCover: { amount: number; atMs: number }
  music: { trackIndex: number; serial: number }
  midnightStartedAt: number | null
  /** 관리자가 분수를 바로 시작한 시각 (예전 서버는 알려 주지 않는다) */
  fountainStartedAt?: number | null
}

interface NetCharacter {
  id: string
  /** 방 안의 자리 번호. 짧은 위치 신호는 이름표 대신 이 번호로 사람을 가리킨다 */
  slot?: number
  look: CharacterLook
  x: number
  z: number
  heading: number
  gesture: GestureType | null
  gestureStartedMs: number
  spotId: string | null
  holding: FoodKind | null
  holdingUntilMs: number
  smileUntilMs?: number
  ride?: RideKind | null
  rideWith?: string | null
  crouch?: boolean
  lie?: 0 | 1 | 2
  holdingFromMs?: number
}

export interface RemoteHandlers {
  /** 세계의 상태가 왔다 (처음 접속했을 때와 관리자가 바꿨을 때) */
  onWorld(snapshot: WorldSnapshot): void
  onSnowmen(list: Snowman[]): void
  /** 눈사람이 하나 생겼고, 몇 개는 일찍 사라지게 되었다 (달라진 것만 온다) */
  onSnowmanChange(added: Snowman | null, ends: [number, number][]): void
  /** 서버가 내 위치를 받아들이지 않았다: 이 자리로 돌아가야 한다 */
  onCorrection(x: number, z: number): void
  /** 앉으려던 자리가 이미 찼다 */
  onSpotDenied(): void
  /** 타려던 자전거의 뒷자리가 이미 찼다 */
  onRideDenied(): void
  /** 연결 상태나 관리자 권한이 바뀌었다 */
  onStatus(): void
}

/** 다른 접속자의 이름표 앞에 붙여, 내 캐릭터('me')나 NPC와 겹치지 않게 한다 */
const PREFIX = 'net-'

let socket: WebSocket | null = null
let handlers: RemoteHandlers | null = null
let local: CharacterState | null = null
let welcomed = false
/** 서버가 지금 맵을 모른다(예전 서버이거나, 아직 그 맵이 등록되지 않았다). 다시 잇지 않고 혼자 접속한 채로 둔다 */
let wrongMap = false
/** 서버의 정원이 다 찼다. 혼자 접속한 채로 있으면서 가끔 다시 물어본다 */
let full = false
/** 버스에서 내려 맵의 방으로 옮겨 가는 중: 연결이 닫히는 대로 바로 다시 잇는다 */
let rejoining = false
/** 버스 안에서 내가 앉은 자리의 번호(서버가 정해 준다). 버스를 타고 있지 않거나 혼자 접속했으면 -1 */
let busSeat = -1
const seatListeners = new Set<() => void>()

/** 지금 들어가야 하는 방: 버스를 타고 있으면 그 버스의 방, 아니면 지금 맵의 방 */
function wantedRoom(): string {
  return rideRoomId() ?? ACTIVE_MAP.id
}

/** 정원이 찼을 때 다시 물어보는 간격(ms) */
const FULL_RETRY_MS = 30000
/** 짧은 위치 신호에서 위치 1m를 적는 정수 (server/server.js의 POSITION_SCALE과 같아야 한다) */
const POSITION_SCALE = 50
/** 방 안의 자리 번호 → 서버의 이름표 */
const slotIds = new Map<number, string>()

function rememberSlot(c: NetCharacter) {
  if (Number.isInteger(c.slot)) slotIds.set(c.slot!, c.id)
}
/** 서버가 붙여 준 내 이름표와, 서버가 알려 준 판 번호(자전거를 아는 서버인지 가리는 데 쓴다) */
let myId = ''
let serverVersion = 0
let admin = false
/** 관리자 비밀번호 확인의 마지막 결과: 아직 안 물어봄 / 맞음 / 틀림 / 잠시 뒤에 다시 */
let adminAnswer: 'none' | 'ok' | 'wrong' | 'wait' = 'none'
let retryMs = 2000
let retryTimer = 0
let pingTimer = 0
let bestRoundTrip = Infinity
const sent = { x: NaN, z: NaN, h: NaN, atMs: 0 }
/** 연결이 안 될 때 원인을 찾기 위한 기록 (주소 뒤에 ?debug=1 을 붙이면 화면에 보인다) */
const trace = {
  /** 연결을 시도한 횟수 */
  attempts: 0,
  /** 이번 시도에서 서버까지 길이 열렸는지 */
  opened: false,
  /** 마지막으로 끊겼을 때 서버(또는 브라우저)가 알려 준 번호와 이유 */
  lastClose: null as { code: number; reason: string; opened: boolean } | null,
}

function send(message: Record<string, unknown>) {
  if (socket && socket.readyState === WebSocket.OPEN && welcomed) socket.send(JSON.stringify(message))
}

function toState(c: NetCharacter): CharacterState {
  // 받은 차림은 그대로 믿지 않고, 닉네임의 번호가 맞는 값인지 한 번 더 본다.
  const name = toNameCode(c.look?.name)
  const look: CharacterLook = { scarfColor: c.look.scarfColor, hatColor: c.look.hatColor, ...(name && { name }) }
  const ride = toRide(c.ride)
  return { ...c, look, id: PREFIX + c.id, isLocal: false, ride, rideWith: isBackSeat(ride) ? toLocalId(c.rideWith) : null, crouch: c.crouch === true, lie: c.lie === 1 || c.lie === 2 ? c.lie : 0, lieSinceMs: 0 }
}

/** 받은 값이 자전거를 타는 모습이 맞는지 본다 */
function toRide(value: unknown): RideKind | null {
  return value === 'solo' || value === 'tandem' || value === 'back' || value === 'sled' || value === 'sledback' ? value : null
}

/** 서버의 이름표를 이 화면에서 쓰는 이름표로 바꾼다 (나 자신이면 'me') */
function toLocalId(id: unknown): string | null {
  if (typeof id !== 'string' || id === '') return null
  return id === myId ? (local?.id ?? null) : PREFIX + id
}

function removeRemoteCharacters() {
  for (const c of listCharacters()) if (c.id.startsWith(PREFIX)) removeCharacter(c.id)
}

/** 다른 사람의 새 위치를 적어 둔다. 위치가 오는 간격도 함께 적어, 화면이 그 간격에 맞춰 부드럽게 따라가게 한다. */
function applyMove(id: string, x: number, z: number, heading: number) {
  const c = getCharacter(PREFIX + id)
  if (!c) return
  const now = performance.now()
  const gap = now - (c.netAtMs ?? -Infinity)
  // 한동안 서 있다가 다시 움직이기 시작한 것이면, 자주 오는 것으로 보고 바로 따라간다.
  c.netGapMs = gap > 1500 ? 100 : Math.max(gap, 100)
  c.netAtMs = now
  c.x = x
  c.z = z
  c.heading = heading
}

/**
 * 짧은 위치 신호(숫자 묶음)를 읽는다. 첫 바이트는 종류(1 = 위치들), 그 뒤로 한 사람에 9바이트씩
 * 사람을 가리키는 번호, 위치, 방향이 들어 있다. 서버의 packMoves와 짝이다.
 */
function onBinary(data: ArrayBuffer) {
  const view = new DataView(data)
  if (view.byteLength < 1) return
  const kind = view.getUint8(0)
  if (kind === 2) {
    // 2판: 한 사람에 6바이트 [자리 번호 9비트 + 방향 7비트][x 2][z 2]
    for (let at = 1; at + 6 <= view.byteLength; at += 6) {
      const head = view.getUint16(at, true)
      const id = slotIds.get(head & 511)
      if (id === undefined) continue
      applyMove(id, view.getInt16(at + 2, true) / POSITION_SCALE, view.getInt16(at + 4, true) / POSITION_SCALE, ((head >> 9) / 128) * Math.PI * 2)
    }
  } else if (kind === 1) {
    // 1판(한 방에 300명이 되기 전의 서버): 한 사람에 9바이트 [이름표의 번호 4][x 2][z 2][방향 1]
    for (let at = 1; at + 9 <= view.byteLength; at += 9) {
      const id = `p${view.getUint32(at, true).toString(36)}`
      applyMove(id, view.getInt16(at + 4, true) / POSITION_SCALE, view.getInt16(at + 6, true) / POSITION_SCALE, (view.getUint8(at + 8) / 256) * Math.PI * 2)
    }
  }
}

function onMessage(text: string) {
  let message: any // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    message = JSON.parse(text)
  } catch {
    return
  }
  switch (message.type) {
    case 'welcome': {
      // 서버가 넣어 준 방의 맵이 내가 있는 맵과 다르면(맵을 모르는 예전 서버는 늘 첫 맵이다) 들어가지 않는다.
      // 그대로 두면 다른 맵의 사람들이 엉뚱한 자리에 보이고, 걷는 구역 검사도 맞지 않는다.
      if ((typeof message.map === 'string' ? message.map : DEFAULT_MAP.id) !== wantedRoom()) {
        // 버스의 방을 모르는 예전 서버라면, 버스에서 내린 뒤에 맵의 방으로 다시 잇는다.
        if (!isRiding()) wrongMap = true
        socket?.close()
        break
      }
      busSeat = isRiding() && Number.isInteger(message.seat) ? message.seat : -1
      for (const listener of seatListeners) listener()
      setClockOffset(message.now - Date.now())
      myId = typeof message.id === 'string' ? message.id : ''
      serverVersion = Number.isInteger(message.v) ? message.v : 0
      welcomed = true
      full = false
      retryMs = 2000
      removeRemoteCharacters()
      slotIds.clear()
      for (const c of message.characters as NetCharacter[]) {
        rememberSlot(c)
        addCharacter(toState(c))
      }
      handlers?.onWorld(message.world)
      handlers?.onSnowmen(message.snowmen)
      setAngels(message.angels)
      // 고양이를 아는 서버(14판부터)는 고양이의 모습도 함께 준다. 그때부터는 서버가 고양이를 움직인다.
      if (!isRiding()) applyServedCats(message.cats, toLocalId)
      handlers?.onStatus()
      break
    }
    case 'join':
      rememberSlot(message.character)
      addCharacter(toState(message.character))
      break
    case 'leave':
      for (const [slot, id] of slotIds) if (id === message.id) slotIds.delete(slot)
      forgetRider(PREFIX + message.id, worldNow())
      removeCharacter(PREFIX + message.id)
      break
    case 'ride': {
      // 누군가 자전거에 타거나 내렸다. 내 이름표로 오면, 운전하던 사람이 내려서 나도 내리게 된 것이다.
      const c = message.id === myId ? local : getCharacter(PREFIX + message.id)
      if (!c) break
      const ride = toRide(message.kind)
      setRide(c, ride, isBackSeat(ride) ? toLocalId(message.with) : null, worldNow())
      break
    }
    case 'ride-denied':
      handlers?.onRideDenied()
      break
    case 'bell': {
      // 누군가 자전거의 벨을 울렸다.
      const c = getCharacter(PREFIX + message.id)
      if (c) ringBell(c, worldNow())
      break
    }
    case 'moves':
      // 예전 서버는 위치를 글자로 보낸다(새 서버는 숫자 묶음으로 보낸다: onBinary).
      for (const [id, x, z, h] of message.list as [string, number, number, number][]) applyMove(id, x, z, h)
      break
    case 'gesture':
      startGesture(PREFIX + message.id, message.kind, message.at)
      break
    case 'smile':
      startSmile(PREFIX + message.id, worldNow(), message.until)
      break
    case 'lie': {
      const c = getCharacter(PREFIX + message.id)
      if (c) setLie(c, message.mode === 1 || message.mode === 2 ? message.mode : 0, worldNow())
      break
    }
    case 'angel':
      if ([message.x, message.z, message.h, message.at].every(Number.isFinite)) addAngel(message.x, message.z, message.h, message.at)
      break
    case 'crouch': {
      const c = getCharacter(PREFIX + message.id)
      if (c) c.crouch = message.on === true
      break
    }
    case 'cats':
      // 서버가 움직이는 고양이들의 지금 모습
      applyServedCats(message.list, toLocalId)
      break
    case 'meow':
      if (Number.isInteger(message.i)) meow(message.i)
      break
    case 'gift':
      // 누군가 선물 상자를 열었다: 뚜껑이 열리는 모습만 보인다(편지는 연 사람에게만).
      if (Number.isInteger(message.index)) markGiftOpened(message.index, message.at)
      break
    case 'spot': {
      const c = getCharacter(PREFIX + message.id)
      if (!c) break
      c.spotId = message.spotId
      c.x = message.x
      c.z = message.z
      c.heading = message.h
      break
    }
    case 'hold': {
      const c = getCharacter(PREFIX + message.id)
      if (!c) break
      c.holding = message.kind
      c.holdingUntilMs = message.until
      c.holdingFromMs = typeof message.from === 'number' ? message.from : 0
      c.eatingSinceMs = 0
      break
    }
    case 'snowmen':
      handlers?.onSnowmen(message.list)
      break
    case 'snowman':
      handlers?.onSnowmanChange(message.add ?? null, Array.isArray(message.ends) ? message.ends : [])
      break
    case 'world':
      handlers?.onWorld(message.world)
      break
    case 'correct':
      handlers?.onCorrection(message.x, message.z)
      break
    case 'spot-denied':
      handlers?.onSpotDenied()
      break
    case 'admin':
      admin = !!message.ok
      adminAnswer = message.ok ? 'ok' : message.reason === 'wait' ? 'wait' : 'wrong'
      handlers?.onStatus()
      break
    case 'pong': {
      // 오가는 데 걸린 시간이 가장 짧았던 때의 값이 가장 정확하다.
      const roundTrip = Date.now() - message.t
      if (roundTrip < bestRoundTrip) {
        bestRoundTrip = roundTrip
        setClockOffset(message.now - (message.t + roundTrip / 2))
      }
      break
    }
  }
}

function open() {
  if (!SERVER_URL || !local) return
  trace.attempts++
  trace.opened = false
  try {
    socket = new WebSocket(SERVER_URL)
    socket.binaryType = 'arraybuffer'
  } catch {
    scheduleRetry()
    return
  }
  socket.addEventListener('open', () => {
    trace.opened = true
    // 첫 신호: 차림(색과 닉네임의 번호)과 지금 선 자리. 그 밖의 정보는 보내지 않는다.
    // bin: 2 는 '짧은 위치 신호(숫자 묶음)와, 눈사람의 달라진 것만 알리는 신호를 읽을 줄 안다'는 뜻이다.
    // 버스를 타고 있으면 맵 대신 그 버스의 방으로 들어간다(자리는 서버가 정해 준다).
    socket?.send(JSON.stringify({ type: 'hello', map: wantedRoom(), bin: 2, look: local!.look, x: local!.x, z: local!.z, h: local!.heading }))
    window.clearInterval(pingTimer)
    pingTimer = window.setInterval(() => send({ type: 'ping', t: Date.now() }), 20000)
    window.setTimeout(() => send({ type: 'ping', t: Date.now() }), 1500)
  })
  socket.addEventListener('message', (event) => {
    if (typeof event.data === 'string') onMessage(event.data)
    else if (event.data instanceof ArrayBuffer) onBinary(event.data)
  })
  socket.addEventListener('close', (event) => {
    trace.lastClose = { code: event.code, reason: event.reason, opened: trace.opened }
    // 끊겼다: 다른 사람들을 치우고 혼자 접속한 상태로 돌아간 뒤, 조금 있다가 다시 잇는다.
    window.clearInterval(pingTimer)
    const wasOnline = welcomed
    welcomed = false
    stopServedCats()
    admin = false
    adminAnswer = 'none'
    socket = null
    removeRemoteCharacters()
    if (wasOnline) setClockOffset(0)
    handlers?.onStatus()
    busSeat = -1
    // 버스에서 내렸다: 기다리지 않고 바로 맵의 방으로 잇는다.
    if (rejoining) {
      rejoining = false
      window.clearTimeout(retryTimer)
      open()
      return
    }
    // 서버가 이 맵을 모른다고 알려 왔으면(4004) 다시 잇지 않는다. (버스의 방을 모르는 예전 서버라면 내린 뒤에 다시 잇는다)
    if (event.code === 4004 && !isRiding()) wrongMap = true
    if (event.code === 4004 && isRiding()) return
    // 정원이 다 찼다고 알려 왔으면(4005) 서두르지 않고 30초마다 다시 물어본다.
    full = event.code === 4005
    if (full) retryMs = FULL_RETRY_MS
    if (!wrongMap) scheduleRetry()
  })
  socket.addEventListener('error', () => socket?.close())
}

function scheduleRetry() {
  window.clearTimeout(retryTimer)
  retryTimer = window.setTimeout(open, retryMs)
  retryMs = Math.min(retryMs * 1.7, 30000)
}

// 스마트폰은 다른 앱에 다녀오면 서버와의 연결이 끊겨 있다. 화면이 다시 보이면, 다시 잇기를 기다리는 중일 때
// 남은 시간을 기다리지 않고 바로 잇는다. (정원이 찼거나 이 맵을 모르는 서버라면 서두르지 않는다)
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !SERVER_URL || !local || socket || wrongMap || full) return
  retryMs = 2000
  window.clearTimeout(retryTimer)
  open()
})

export const remote = {
  /** 서버 주소가 정해져 있는지 (동시 접속으로 빌드했는지) */
  enabled: SERVER_URL !== '',

  /** 지금 서버에 이어져 있는지 */
  isOnline(): boolean {
    return welcomed
  },

  /** 같은 방에 다른 사람이 있는지 */
  hasOthers(): boolean {
    if (!welcomed) return false
    for (const c of listCharacters()) if (c.id.startsWith(PREFIX)) return true
    return false
  },

  isAdmin(): boolean {
    return admin
  },

  /** 연결 상태를 자세히 알려 준다 (원인을 찾을 때 쓴다) */
  getTrace() {
    let others = 0
    for (const c of listCharacters()) if (c.id.startsWith(PREFIX)) others++
    return { enabled: SERVER_URL !== '', online: welcomed, others, attempts: trace.attempts, opened: trace.opened, lastClose: trace.lastClose, wrongMap, full }
  },

  getAdminAnswer() {
    return adminAnswer
  },

  /** 내 캐릭터가 세계에 들어왔을 때 부른다. 서버 주소가 없으면 아무 일도 하지 않는다. */
  connect(character: CharacterState, callbacks: RemoteHandlers) {
    if (!SERVER_URL) return
    local = character
    handlers = callbacks
    open()
  },

  disconnect() {
    window.clearTimeout(retryTimer)
    local = null
    socket?.close()
  },

  /**
   * 맵마다 지금 있는 사람 수(노선도에 보여 준다). 서버의 상태 주소에 한 번 물어본다.
   * 개인정보는 오가지 않는다(맵의 이름표와 숫자뿐). 서버가 없거나 예전 서버면 빈 값을 돌려준다.
   */
  async fetchPeopleByMap(): Promise<Record<string, number>> {
    if (!SERVER_URL) return {}
    try {
      const response = await fetch(SERVER_URL.replace(/^ws/, 'http'))
      const status = await response.json()
      const counts: Record<string, number> = {}
      for (const [id, count] of Object.entries(status.byMap ?? {})) if (typeof count === 'number') counts[id] = count
      return counts
    } catch {
      return {}
    }
  },

  /** 버스에서 내렸을 때: 버스의 방에서 나와 지금 맵의 방으로 들어간다. */
  rejoin() {
    if (!SERVER_URL || !local) return
    wrongMap = false
    window.clearTimeout(retryTimer)
    if (socket) {
      rejoining = true
      socket.close()
    } else {
      open()
    }
  },

  /** 버스 안에서 내가 앉은 자리(서버가 정해 준 번호). 없으면 -1 */
  getBusSeat(): number {
    return busSeat
  },

  subscribeBusSeat(listener: () => void): () => void {
    seatListeners.add(listener)
    return () => seatListeners.delete(listener)
  },

  /** 버스 안에서 다른 빈 자리로 옮겨 앉는다. 받아들여지면 서버가 모두에게 내 새 자리를 알린다 */
  sendBusSeat(seat: number) {
    if (!welcomed || !isRiding()) return
    busSeat = seat
    send({ type: 'seat', seat })
  },

  /** 다른 접속자의 이름표인지 (NPC나 내 캐릭터가 아닌) */
  isRemoteId(id: string): boolean {
    return id.startsWith(PREFIX)
  },

  /** 내 위치를 알린다. 매 프레임 불러도 되고, 실제로는 1초에 10번까지만, 바뀌었을 때만 보낸다. */
  reportMove(x: number, z: number, h: number) {
    if (!welcomed || isRiding()) return
    const now = worldNow()
    if (now - sent.atMs < 100) return
    if (Math.abs(x - sent.x) < 0.01 && Math.abs(z - sent.z) < 0.01 && Math.abs(h - sent.h) < 0.02) return
    sent.x = x
    sent.z = z
    sent.h = h
    sent.atMs = now
    send({ type: 'move', x, z, h })
  },

  /** 관리자가 날아다니다 내려설 때: 먼 자리로 한 번에 옮겨 간다고 서버에 알린다(관리자만 받아 준다). */
  reportJump(x: number, z: number, h: number) {
    if (!welcomed) return
    sent.x = x
    sent.z = z
    sent.h = h
    sent.atMs = worldNow()
    send({ type: 'move', x, z, h, jump: true })
  },

  /** 서버가 관리자의 먼 자리 옮기기를 아는 판인지 (예전 서버는 너무 빠른 이동으로 보고 되돌린다) */
  allowsAdminJump(): boolean {
    return !welcomed || serverVersion >= 4
  },

  sendGesture(kind: Exclude<GestureType, 'build'>) {
    send({ type: 'gesture', kind })
  },

  sendGift(index: number) {
    send({ type: 'gift', index })
  },

  sendSmile() {
    send({ type: 'smile' })
  },

  /** 쪼그려 앉았다(true), 일어났다(false) */
  sendCrouch(on: boolean) {
    send({ type: 'crouch', on })
  },

  /** 자전거에 타거나(1인용, 2인용의 앞, 뒷자리) 내린다(null). 뒷자리는 운전하는 사람의 이름표를 함께 보낸다 */
  sendRide(kind: RideKind | null, withId: string | null) {
    send({ type: 'ride', kind, ...(withId && { with: withId.startsWith(PREFIX) ? withId.slice(PREFIX.length) : withId }) })
  },

  /** 자전거의 벨을 울렸다고 알린다(예전 서버는 모르는 말이라 그냥 흘려보낸다) */
  sendBell() {
    send({ type: 'bell' })
  },

  /** 이어진 서버가 자전거의 빠르기를 받아 주는지 (예전 서버는 달리기보다 빠르면 되돌린다) */
  allowsBikeSpeed(): boolean {
    return !welcomed || serverVersion >= 2
  },

  /** 이어진 서버가 스케이트장(물 위의 얼음)과 눈썰매를 아는지 (예전 서버는 얼음 위의 자리를 받아 주지 않는다) */
  knowsPlayAreas(): boolean {
    return !welcomed || serverVersion >= 13
  },

  sendBuild(x: number, z: number, h: number) {
    send({ type: 'build', x, z, h })
  },

  sendSpot(spotId: string | null, x: number, z: number, h: number) {
    // 자리로 옮겨 앉는 것은 걸어간 것이 아니므로, 마지막으로 보낸 위치도 함께 고쳐 둔다.
    sent.x = x
    sent.z = z
    sent.h = h
    send({ type: 'spot', spotId, x, z, h })
  },

  /** 눈 위에 눕기(0 일어남, 1 누움, 2 휘젓는 중)와, 일어난 자리에 남기는 눈 천사 자국 */
  sendLie(mode: 0 | 1 | 2) {
    send({ type: 'lie', mode })
  },
  sendAngel(x: number, z: number, h: number) {
    send({ type: 'angel', x, z, h })
  },

  sendFood(kind: FoodKind) {
    send({ type: 'food', kind })
  },

  /** 관리자 비밀번호를 서버에 물어본다. 비밀번호는 서버만 알고 있고, 여기에는 저장하지 않는다. */
  adminLogin(password: string) {
    send({ type: 'admin-login', password })
  },

  sendAdmin(action: 'snow' | 'freeze' | 'resume' | 'track' | 'midnight' | 'fountain', detail: Record<string, unknown> = {}) {
    send({ type: 'admin', action, ...detail })
  },
}
