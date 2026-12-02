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
  startGesture,
  type CharacterState,
  type GestureType,
} from './characters'
import { snowmanObstacles } from './snowmen'
import { resolveCollision, WALK_BOUNDS } from './walkArea'

const NPC_RADIUS = 0.4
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
}

const npcs: Npc[] = []

function randomSpot() {
  return {
    x: WALK_BOUNDS.minX + 2 + Math.random() * (WALK_BOUNDS.maxX - WALK_BOUNDS.minX - 4),
    z: WALK_BOUNDS.minZ + 4 + Math.random() * (WALK_BOUNDS.maxZ - WALK_BOUNDS.minZ - 8),
  }
}

function pickTarget(npc: Npc) {
  const spot = randomSpot()
  // 너무 멀리 가지 않게, 지금 자리에서 30m 안쪽으로 고른다.
  const dx = spot.x - npc.state.x
  const dz = spot.z - npc.state.z
  const dist = Math.hypot(dx, dz)
  const scale = dist > 30 ? 30 / dist : 1
  npc.targetX = npc.state.x + dx * scale
  npc.targetZ = npc.state.z + dz * scale
}

function faceToward(state: CharacterState, x: number, z: number) {
  state.heading = Math.atan2(x - state.x, z - state.z)
}

/** NPC를 count명 만든다. */
export function initNpcs(count: number) {
  if (npcs.length > 0) return
  for (let i = 0; i < count; i++) {
    const spot = randomSpot()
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
      },
      speed: 1.3 + Math.random() * 0.5,
      targetX: spot.x,
      targetZ: spot.z,
      pauseUntilMs: Date.now() + Math.random() * 4000,
      pending: null,
      greetAfterMs: 0,
      stuckSeconds: 0,
    }
    resolveCollision(npc.state, NPC_RADIUS)
    pickTarget(npc)
    npcs.push(npc)
    addCharacter(npc.state)
  }

  // 내가 가까이에서 손을 흔들거나 인사하면, 조금 뒤에 나를 보고 따라 한다.
  onGesture((who, type) => {
    if (!who.isLocal || type === 'build') return
    const now = Date.now()
    for (const npc of npcs) {
      if (Math.hypot(npc.state.x - who.x, npc.state.z - who.z) > REPLY_DISTANCE) continue
      npc.pending = { type, atMs: now + 350 + Math.random() * 500, faceX: who.x, faceZ: who.z }
    }
  })
}

/** 매 프레임 NPC를 움직인다. */
export function tickNpcs(nowMs: number, dt: number, local: CharacterState | undefined) {
  for (const npc of npcs) {
    const s = npc.state

    // 예약해 둔 몸짓을 할 때가 됐다.
    if (npc.pending && nowMs >= npc.pending.atMs) {
      faceToward(s, npc.pending.faceX, npc.pending.faceZ)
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

    // 몸짓을 하는 동안과 쉬는 동안은 서 있는다.
    if (activeGesture(s, nowMs) || nowMs < npc.pauseUntilMs) continue

    const dx = npc.targetX - s.x
    const dz = npc.targetZ - s.z
    const dist = Math.hypot(dx, dz)
    if (dist < 0.3 || npc.stuckSeconds > 1.2) {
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
    s.x += (dx / dist) * step
    s.z += (dz / dist) * step
    resolveCollision(s, NPC_RADIUS, snowmanObstacles())
    s.heading = Math.atan2(dx, dz)

    // 장애물에 막혀 거의 못 움직였으면 시간을 센다.
    const moved = Math.hypot(s.x - beforeX, s.z - beforeZ)
    npc.stuckSeconds = moved < step * 0.3 ? npc.stuckSeconds + dt : 0
  }
}
