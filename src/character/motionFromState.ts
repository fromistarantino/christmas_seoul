/**
 * 월드 상태의 캐릭터 정보를 '화면에 보이는 움직임'으로 옮긴다.
 * 내 캐릭터와 다른 캐릭터가 같은 규칙을 쓰도록 한곳에 모았다.
 */
import { isBikeRide } from '../world/bikes'
import { SLED_SEAT_HEIGHT } from '../world/sled'
import { MathUtils } from 'three'
import { env } from '../scene/env'
import { cosinessAt, heldFood, isEating } from '../world/activity'
import { isSmiling } from '../world/characters'
import { ensembleTimeAt } from '../world/ensemble'
import { getSpot, SWING } from '../world/places'
import { swingAngle, swingRiders } from '../world/swing'
import { handSide, isOnIce, skatePartner } from '../world/skate'
import { world, type CharacterState } from '../world/worldState'
import type { CharacterMotion } from './Character'

/** 추위와 쌓인 눈처럼 화면에서만 쓰는, 캐릭터마다 따로 기억하는 값 */
export interface CharacterFeel {
  /** 밖에서 떨고 있던 시간에 따라 오르는 추위 (0~1) */
  cold: number
  /** 모자와 어깨에 쌓인 눈 (0~1) */
  snowy: number
}

export function createFeel(): CharacterFeel {
  return { cold: 0.25, snowy: 0 }
}

/** 추위가 다 오르는 데 걸리는 시간(초)과, 불가에서 다 녹는 데 걸리는 시간(초) */
const COLD_SECONDS = 150
const WARM_UP_SECONDS = 12
/** 가만히 서 있을 때 눈이 다 쌓이는 시간(초, 펑펑 올 때) */
const SNOW_PILE_SECONDS = 45

/**
 * 매 프레임 부른다: 몸짓, 자세, 손에 든 것, 추위와 온기를 motion에 채운다.
 * @param moving 지금 걷고 있는지 (움직이면 쌓인 눈이 털린다)
 */
export function syncMotion(
  motion: CharacterMotion,
  feel: CharacterFeel,
  character: CharacterState,
  nowMs: number,
  dt: number,
  moving: boolean,
) {
  motion.gesture = world.getActiveGesture(character, nowMs)
  motion.gestureTime = motion.gesture ? (nowMs - character.gestureStartedMs) / 1000 : 0
  motion.smile = isSmiling(character, nowMs) ? 1 : 0
  // 자전거: 안장에 앉아 손잡이를 잡는다.
  motion.ride = isBikeRide(character.ride) ? 1 : 0
  // 스케이트장: 얼음 위에 있으면 스케이트 자세가 된다. 손을 잡은 짝이 있으면 그쪽 손을 내민다.
  motion.skate = !character.ride && isOnIce(character.x, character.z) ? 1 : 0
  const partnerId = motion.skate ? skatePartner(character.id) : undefined
  motion.hand = partnerId ? handSide(character, world.getCharacter(partnerId)) : 0
  motion.crouch = character.crouch && !character.ride && !character.spotId ? 1 : 0
  // 눈 천사: 눈 위에 눕고, 팔다리를 휘젓는다.
  motion.lie = character.lie ? 1 : 0
  motion.flap = character.lie === 2 ? 1 : 0

  const spot = getSpot(character.spotId)
  motion.pose = !spot || spot.kind === 'pose' ? 'none' : spot.kind === 'seat' ? 'sit' : spot.kind === 'warm' ? 'warm' : 'play'
  motion.seatHeight = spot?.seatHeight ?? 0
  // 눈썰매: 썰매 위에 앉는다.
  if (character.ride === 'sled' || character.ride === 'sledback') {
    motion.pose = 'sit'
    motion.seatHeight = SLED_SEAT_HEIGHT
  }
  motion.instrument = spot?.instrument ?? null
  // 라면은 다 끓은 뒤에 손에 들린다. 앉으면 먹는다. 다 먹으면 볼이 잠깐 발그레하다.
  motion.holding = heldFood(character, nowMs)
  motion.eat = isEating(character, nowMs) ? 1 : 0
  motion.flush = nowMs < (character.flushUntilMs ?? 0) ? 1 : 0
  // 그네: 앉은 자리가 그네와 함께 흔들린다.
  motion.swing = spot?.swing !== undefined ? swingAngle(spot.swing) : 0
  motion.swingPivot = spot?.swing !== undefined ? SWING.pivot : 0
  motion.beat = ensembleTimeAt(nowMs).beat

  // 불꽃놀이 중에는 하늘을 올려다본다.
  motion.lookUp = world.isFireworksOn(nowMs) && !moving ? 1 : 0

  // 온기: 모닥불, 난로, 포장마차 가까이에서는 표정이 풀리고 추위가 빠르게 가신다.
  // 그네에 둘이 같이 앉으면 표정이 풀린다(작은 온기).
  const together = spot?.swing !== undefined && swingRiders(spot.swing) >= 2
  const cozy = Math.max(cosinessAt(character.x, character.z), together ? 1 : 0, motion.flush * 0.7)
  motion.cozy = cozy
  // 밤과 눈 오는 날에 더 빨리 추워진다.
  const chill = (0.5 + 0.5 * env.lampLevel) * (0.7 + 0.5 * env.snow)
  feel.cold = MathUtils.clamp(feel.cold + (cozy > 0.3 ? -dt / WARM_UP_SECONDS : (dt / COLD_SECONDS) * chill), 0, 1)
  motion.cold = feel.cold

  // 눈: 가만히 있으면 모자와 어깨에 쌓이고, 걸으면 금세 털린다. 불가에서는 녹는다.
  const pile = moving ? -dt / 2.5 : cozy > 0.5 ? -dt / 8 : (dt / SNOW_PILE_SECONDS) * env.snow
  feel.snowy = MathUtils.clamp(feel.snowy + pile, 0, 1)
  motion.snowy = feel.snowy
}
