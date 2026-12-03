/**
 * NPC(컴퓨터가 움직이는 캐릭터) 흉내.
 * 혼자 접속하는 테스트 버전에서 '다른 사람이 있는 느낌'을 미리 보기 위한 것이다.
 * 동시 접속으로 바꿀 때 이 파일은 없어지고, 서버가 보내 주는 다른 접속자들이 그 자리를 채운다.
 */
import {
  addCharacter,
  activeGesture,
  onGesture,
  randomLook,
  removeCharacter,
  startGesture,
  type CharacterState,
  type GestureType,
} from './characters'
import { enterSpot, leaveSpot } from './activity'
import { fireworksOn } from './midnight'
import { SPOTS, type Spot } from './places'
import { snowmanObstacles } from './snowmen'
import { moveWithCollision, randomWalkablePoint, randomWalkablePointNear, snapToWalkable, SPAWN_POINT } from './walkArea'
import { worldNow } from './time'

const NPC_RADIUS = 0.4
/** NPC가 처음 서는 곳: 입장 자리에서 이 거리(m) 안 */
const START_WITHIN = 80
/**
 * 맵이 넓어서, 내가 멀리 걸어가면 NPC가 모두 뒤에 남는다.
 * 나에게서 FAR_AWAY(m)보다 멀어진 NPC는 내 둘레의 MOVE_NEAR[0]~[1]m 떨어진 곳으로 옮겨 온다
 * (눈에 띄지 않게 조금 떨어진 곳으로. 다른 곳에서 걸어온 사람처럼 보인다).
 */
const FAR_AWAY = 150
const MOVE_NEAR: [number, number] = [55, 100]

/** 이 거리 안에서 내가 몸짓을 하면 NPC가 따라 한다(m) */
const REPLY_DISTANCE = 6
/** 내가 이 거리 안으로 다가오면 NPC가 먼저 손을 흔든다(m) */
const GREET_DISTANCE = 4

interface Npc {
  state: CharacterState
  speed: number
  targetX: number
  targetZ: number
  /** 이 시각까지 제자리에 서 있는다 */
  pauseUntilMs: number
  /** 예약해 둔 몸짓 (조금 뒤에 따라 하기) */
  pending: { type: GestureType; atMs: number; faceX: number; faceZ: number } | null
  /** 이 시각 전에는 먼저 인사하지 않는다 */
  greetAfterMs: number
  /** 제자리걸음을 알아채기 위한 값 */
  stuckSeconds: number
  /** 가서 쓰려고 마음먹은 자리 (벤치, 불가, 포장마차, 악기) */
  wantSpot: Spot | null
  /** 자리를 쓰고 있을 때: 이 시각에 일어난다 */
  leaveAtMs: number
}

/** 자리에 머무는 시간(초): [가장 짧게, 가장 길게] */
const STAY_SECONDS: Record<Spot['kind'], [number, number]> = {
  seat: [12, 35],
  warm: [10, 25],
  instrument: [20, 50],
  stall: [1.5, 3],
  pose: [6, 14],
}

/** 자리로 걸어갈 때 목표로 삼는 지점: 의자는 앞, 악기는 뒤, 불가는 지금 오는 방향의 둘레 */
function approachPoint(spot: Spot, from: { x: number; z: number }): { x: number; z: number } {
  if (spot.kind === 'warm') {
    const dx = from.x - spot.x
    const dz = from.z - spot.z
    const d = Math.hypot(dx, dz) || 1
    return { x: spot.x + (dx / d) * (spot.reach - 0.9), z: spot.z + (dz / d) * (spot.reach - 0.9) }
  }
  const step = spot.kind === 'seat' ? 0.9 : spot.kind === 'instrument' ? -0.75 : 0
  return { x: spot.x + Math.sin(spot.heading) * step, z: spot.z + Math.cos(spot.heading) * step }
}

const npcs: Npc[] = []

function randomSpot() {
  return randomWalkablePoint(NPC_RADIUS)
}

function pickTarget(npc: Npc) {
  npc.wantSpot = null
  // 절반쯤은 머무는 자리로 간다: 벤치에 앉거나, 불을 쬐거나, 붕어빵을 사거나, 악기를 친다.
  if (Math.random() < 0.55) {
    const near = SPOTS.filter((spot) => Math.hypot(spot.x - npc.state.x, spot.z - npc.state.z) < 70)
    const spot = near[Math.floor(Math.random() * near.length)]
    // 방금 음식을 받았으면 포장마차에는 다시 가지 않는다.
    if (spot && !(spot.kind === 'stall' && npc.state.holding)) {
      const point = approachPoint(spot, npc.state)
      if (snapToWalkable(point, NPC_RADIUS)) {
        npc.wantSpot = spot
        npc.targetX = point.x
        npc.targetZ = point.z
        return
      }
    }
  }
  // 너무 멀리 가지 않게, 지금 자리에서 35m 안쪽의 자리를 고른다.
  const spot = randomWalkablePointNear(npc.state.x, npc.state.z, 4, 35, NPC_RADIUS) ?? randomSpot()
  npc.targetX = spot.x
  npc.targetZ = spot.z
}

function faceToward(state: CharacterState, x: number, z: number) {
  state.heading = Math.atan2(x - state.x, z - state.z)
}

/** NPC를 count명 만든다. */
export function initNpcs(count: number) {
  if (npcs.length > 0) return
  for (let i = 0; i < count; i++) {
    const spot = randomWalkablePointNear(SPAWN_POINT.x, SPAWN_POINT.z, 6, START_WITHIN, NPC_RADIUS) ?? randomSpot()
    const npc: Npc = {
      state: {
        id: `npc-${i + 1}`,
        isLocal: false,
        look: randomLook(),
        x: spot.x,
        z: spot.z,
        heading: Math.random() * Math.PI * 2,
        gesture: null,
        gestureStartedMs: 0,
        spotId: null,
        holding: null,
        holdingUntilMs: 0,
      },
      speed: 1.3 + Math.random() * 0.5,
      targetX: spot.x,
      targetZ: spot.z,
      pauseUntilMs: worldNow() + Math.random() * 4000,
      pending: null,
      greetAfterMs: 0,
      stuckSeconds: 0,
      wantSpot: null,
      leaveAtMs: 0,
    }
    pickTarget(npc)
    npcs.push(npc)
    addCharacter(npc.state)
  }

  // 내가 가까이에서 손을 흔들거나 인사하면, 조금 뒤에 나를 보고 따라 한다.
  onGesture((who, type) => {
    if (!who.isLocal || type === 'build') return
    const now = worldNow()
    for (const npc of npcs) {
      if (Math.hypot(npc.state.x - who.x, npc.state.z - who.z) > REPLY_DISTANCE) continue
      npc.pending = { type, atMs: now + 350 + Math.random() * 500, faceX: who.x, faceZ: who.z }
    }
  })
}

let present = true

/**
 * NPC를 세계에 두거나 뺀다.
 * 동시 접속에서 같은 방에 다른 사람이 있으면 NPC는 자리를 비키고, 혼자 남으면 다시 나타난다.
 * (NPC는 내 브라우저에서만 움직이므로, 다른 사람에게는 보이지 않기 때문이다)
 */
export function setNpcsPresent(next: boolean) {
  if (next === present) return
  present = next
  for (const npc of npcs) {
    if (next) addCharacter(npc.state)
    else {
      npc.state.spotId = null
      removeCharacter(npc.state.id)
    }
  }
}

/** 매 프레임 NPC를 움직인다. */
export function tickNpcs(nowMs: number, dt: number, local: CharacterState | undefined) {
  if (!present) return
  for (const npc of npcs) {
    const s = npc.state

    // 예약해 둔 몸짓을 할 때가 됐다.
    if (npc.pending && nowMs >= npc.pending.atMs) {
      // 앉아 있거나 연주하는 중에는 몸을 돌리지 않고 손만 흔든다.
      if (!s.spotId) faceToward(s, npc.pending.faceX, npc.pending.faceZ)
      startGesture(s.id, npc.pending.type, nowMs)
      npc.pauseUntilMs = Math.max(npc.pauseUntilMs, nowMs + 2500)
      npc.greetAfterMs = nowMs + 20000
      npc.pending = null
    }

    // 내가 가까이 오면 가끔 먼저 손을 흔든다.
    if (local && !npc.pending && nowMs > npc.greetAfterMs) {
      if (Math.hypot(local.x - s.x, local.z - s.z) < GREET_DISTANCE) {
        npc.pending = { type: 'wave', atMs: nowMs + 300, faceX: local.x, faceZ: local.z }
        npc.greetAfterMs = nowMs + 25000 + Math.random() * 20000
      }
    }

    // 내가 멀리 가 버렸으면 내 둘레로 옮겨 온다(자리를 쓰는 중이면 일어난 뒤에).
    if (local && !s.spotId && Math.hypot(local.x - s.x, local.z - s.z) > FAR_AWAY) {
      const near = randomWalkablePointNear(local.x, local.z, MOVE_NEAR[0], MOVE_NEAR[1], NPC_RADIUS)
      if (near) {
        s.x = near.x
        s.z = near.z
        npc.stuckSeconds = 0
        npc.pauseUntilMs = nowMs + 500
        pickTarget(npc)
        continue
      }
    }

    // 자리를 쓰는 중: 때가 되면 일어나 다음 목적지를 정한다.
    if (s.spotId) {
      if (nowMs < npc.leaveAtMs) continue
      const exit = leaveSpot(s)
      if (exit && snapToWalkable(exit, NPC_RADIUS)) {
        s.x = exit.x
        s.z = exit.z
      }
      npc.pauseUntilMs = nowMs + 800
      pickTarget(npc)
      continue
    }

    // 몸짓을 하는 동안과 쉬는 동안은 서 있는다. 불꽃놀이 중에는 걸음을 멈추고 하늘을 본다.
    if (activeGesture(s, nowMs) || nowMs < npc.pauseUntilMs || fireworksOn(nowMs)) continue

    const dx = npc.targetX - s.x
    const dz = npc.targetZ - s.z
    const dist = Math.hypot(dx, dz)
    if (dist < 0.3 || npc.stuckSeconds > 1.2) {
      // 가려던 자리에 닿았으면 그 자리를 쓴다(누가 먼저 앉았으면 그냥 지나간다).
      const spot = npc.wantSpot
      npc.wantSpot = null
      if (spot && Math.hypot(spot.x - s.x, spot.z - s.z) < spot.reach + 0.3 && enterSpot(s, spot, nowMs)) {
        const [shortest, longest] = STAY_SECONDS[spot.kind]
        const stay = (shortest + Math.random() * (longest - shortest)) * 1000
        npc.stuckSeconds = 0
        if (spot.kind === 'stall') npc.pauseUntilMs = nowMs + stay
        else npc.leaveAtMs = nowMs + stay
        if (spot.kind === 'stall') pickTarget(npc)
        continue
      }
      // 도착했거나 막혔다: 잠깐 쉬고, 가끔 혼자 손을 흔든 뒤 다음 목적지를 정한다.
      npc.stuckSeconds = 0
      npc.pauseUntilMs = nowMs + 1500 + Math.random() * 6000
      if (Math.random() < 0.25) startGesture(s.id, 'wave', nowMs)
      pickTarget(npc)
      continue
    }

    const beforeX = s.x
    const beforeZ = s.z
    const step = Math.min(npc.speed * dt, dist)
    moveWithCollision(s, (dx / dist) * step, (dz / dist) * step, NPC_RADIUS, snowmanObstacles())
    s.heading = Math.atan2(dx, dz)

    // 장애물에 막혀 거의 못 움직였으면 시간을 센다.
    const moved = Math.hypot(s.x - beforeX, s.z - beforeZ)
    npc.stuckSeconds = moved < step * 0.3 ? npc.stuckSeconds + dt : 0
  }
}
