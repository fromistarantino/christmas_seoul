/**
 * 캐릭터: 둥근 몸 + 큰 머리의 2등신. 목도리와 털모자를 썼다.
 * 전부 공, 도넛 같은 단순한 도형으로 만든다.
 *
 * 움직임(걷기, 대기, 몸짓, 앉기, 손 쬐기, 연주)과 추위·온기의 표현(볼, 눈, 쌓인 눈)은
 * 바깥에서 넘겨준 motion 값을 읽어 표현한다. 같은 부품을 내 캐릭터와 NPC가 함께 쓴다.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, MathUtils, MeshStandardMaterial, type Group, type Mesh, type MeshBasicMaterial } from 'three'
import { env } from '../scene/env'
import { addSnow } from '../scene/snowMaterial'
import { GESTURE_SECONDS, type CharacterLook, type GestureType } from '../world/characters'
import { nicknameText } from '../world/nicknames'
import { worldNow } from '../world/time'
import type { FoodKind, InstrumentKind } from '../world/places'
import { NameTag } from './NameTag'
import { SCARF_KNOT, scarfTailGeometry, scarfWrapGeometry } from './scarfShape'

/** 머무는 자리에서의 자세 */
export type Pose = 'none' | 'sit' | 'warm' | 'play'

/** 캐릭터가 지금 어떻게 움직이고 있는지. 이 값을 바꾸면 모습이 따라온다. */
export interface CharacterMotion {
  /** 걷는 정도 (0 = 서 있음, 1 = 걷는 중) */
  walk: number
  /** 걸음 박자. 한 걸음에 파이(약 3.14)만큼 늘어난다. */
  stride: number
  /** 달리는 정도 (0 = 걷기, 1 = 달리기): 몸이 더 기울고 팔다리를 크게 흔든다 */
  run: number
  /** 지금 하고 있는 몸짓 (없으면 null) */
  gesture: GestureType | null
  /** 몸짓을 시작한 뒤 지난 시간(초) */
  gestureTime: number
  /** 머무는 자리에서의 자세 */
  pose: Pose
  /** 앉은 자리의 높이(m). 0이면 서 있는 자세다 */
  seatHeight: number
  /** 연주하고 있는 악기 */
  instrument: InstrumentKind | null
  /** 합주의 박자(박 단위로 계속 늘어나는 수). 연주하는 손이 박자에 맞춰 움직인다 */
  beat: number
  /** 손에 든 음식 */
  holding: FoodKind | null
  /** 추운 정도 (0~1): 밖에 오래 있으면 볼이 붉어진다 */
  cold: number
  /** 따뜻한 정도 (0~1): 불가에서는 눈을 가늘게 뜨고 편안한 표정이 된다 */
  cozy: number
  /** 모자와 어깨에 쌓인 눈 (0~1) */
  snowy: number
  /** 하늘을 올려다보는 정도 (0~1): 불꽃놀이 때 */
  lookUp: number
  /** 웃는 정도 (0 또는 1): 손을 흔들 때와 웃기 키를 눌렀을 때 */
  smile: number
  /** 자전거를 타고 있는지 (0 또는 1): 안장에 앉아 손잡이를 잡고, stride에 맞춰 페달을 밟는다 */
  ride: number
  /** 자전거 바퀴가 굴러간 거리(m)와, 돌 때 몸이 기우는 정도(라디안). 자전거 모델이 읽는다 */
  roll: number
  lean: number
  /** 스케이트를 타고 있는지 (0 또는 1): 발을 들지 않고 번갈아 옆으로 밀며 미끄러진다 */
  skate: number
  /** 손을 잡은 짝이 있는 쪽 (-1 왼쪽, +1 오른쪽, 0 없음): 그쪽 손을 내민다 */
  hand: number
  /** 쪼그려 앉았는지 (0 또는 1): 몸을 낮추고 한 손을 앞으로 내민다 */
  crouch: number
  /** 거리에 서 있는 사람이 하는 일: 색소폰 불기(sax), 손종 흔들기(ring). 보통의 캐릭터는 null */
  act: 'sax' | 'ring' | null
  /** 그네: 지금의 각도(라디안, 양수면 앞으로 나간 것)와 흔들리는 축의 높이(m). 그네에 앉지 않았으면 0 */
  swing: number
  swingPivot: number
  /** 눈 위에 누웠는지 (0 또는 1)와, 누워서 팔다리를 휘젓는지 (0 또는 1) */
  lie: number
  flap: number
  /** 앉아서 라면을 먹는 중인지 (0 또는 1) */
  eat: number
  /** 볼이 발그레한 정도 (0~1): 라면을 다 먹은 뒤 잠깐 */
  flush: number
}

export function createMotion(): CharacterMotion {
  return {
    walk: 0,
    stride: 0,
    run: 0,
    gesture: null,
    gestureTime: 0,
    pose: 'none',
    seatHeight: 0,
    instrument: null,
    beat: 0,
    holding: null,
    cold: 0,
    cozy: 0,
    snowy: 0,
    lookUp: 0,
    smile: 0,
    ride: 0,
    roll: 0,
    lean: 0,
    skate: 0,
    hand: 0,
    crouch: 0,
    act: null,
    swing: 0,
    swingPivot: 0,
    lie: 0,
    flap: 0,
    eat: 0,
    flush: 0,
  }
}

/** 자전거를 탔을 때: 몸이 올라가는 높이(m), 페달 축의 자리(높이, 앞뒤)와 페달이 도는 반지름, 손잡이의 자리 */
export const RIDE_POSE = { lift: 0.3, crankY: 0.3, crankZ: 0.06, pedal: 0.1, pedalSide: 0.15, barY: 0.76, barZ: 0.4, barSide: 0.21 }

/** 몸짓이 부드럽게 시작하고 끝나도록 하는 세기 (0 → 1 → 0) */
function gestureStrength(time: number, duration: number): number {
  return MathUtils.smoothstep(time, 0, 0.25) * (1 - MathUtils.smoothstep(time, duration - 0.3, duration))
}

const COAT = '#c99f76' // 외투
const SKIN = '#ffe1c6' // 얼굴
const FLUFF = '#fbf8f2' // 모자의 털
const BOOTS = '#5a3d2e' // 신발
const FACE = '#3a2a25' // 눈
const CHEEK_WARM = new Color('#ffb3a6') // 평소의 볼
const CHEEK_COLD = new Color('#f2705f') // 추울 때의 볼

interface CharacterProps {
  look: CharacterLook
  motion: CharacterMotion
  /** 닉네임을 띄우지 않는다 (사람이 몰려 있을 때, 멀리 있는 캐릭터) */
  hideName?: boolean
}

export function Character({ look, motion, hideName = false }: CharacterProps) {
  const root = useRef<Group>(null)
  const upper = useRef<Group>(null)
  const head = useRef<Group>(null)
  const footL = useRef<Mesh>(null)
  const footR = useRef<Mesh>(null)
  const handL = useRef<Mesh>(null)
  const handR = useRef<Mesh>(null)
  const eyeL = useRef<Mesh>(null)
  const eyeR = useRef<Mesh>(null)
  const mouth = useRef<Mesh>(null)
  const grin = useRef<Mesh>(null)
  const shineL = useRef<Mesh>(null)
  const shineR = useRef<Mesh>(null)
  const arcL = useRef<Mesh>(null)
  const arcR = useRef<Mesh>(null)
  const cheekL = useRef<Mesh>(null)
  const cheekR = useRef<Mesh>(null)
  const pom = useRef<Mesh>(null)
  const scarfTail = useRef<Mesh>(null)
  const hatSnow = useRef<Mesh>(null)
  const shoulderSnow = useRef<Group>(null)
  const food = useRef<Group>(null)
  const snack = useRef<Group>(null)
  const skewer = useRef<Group>(null)
  const bowl = useRef<Group>(null)
  const steam = useRef<Group>(null)
  const fog = useRef<Mesh>(null)
  const guitar = useRef<Group>(null)
  const bell = useRef<Group>(null)
  const shadow = useRef<Mesh>(null)

  // 목도리: 목에 감긴 부분과, 매듭을 축으로 흔들리는 자락 (scarfShape.ts)
  const wrapGeometry = useMemo(() => scarfWrapGeometry(true), [])
  const tailGeometry = useMemo(() => scarfTailGeometry(true), [])
  // 캐릭터마다 조금씩 다른 박자(눈 깜빡임, 숨)를 갖게 하는 값
  const seed = useMemo(() => Math.random() * 100, [])
  // 자세가 바뀔 때 뚝 끊기지 않도록 서서히 따라가는 값들
  const blend = useRef({ sit: 0, warm: 0, play: 0, hold: 0, seat: 0, cozy: 0, lookUp: 0, smile: 0, ride: 0, skate: 0, hand: 0, crouch: 0, lie: 0, flap: 0, eat: 0, flush: 0 })

  // 재질: 밤에도 캐릭터가 묻히지 않게, 주변 조명을 받은 것처럼 제 색으로 살짝 빛나게 한다.
  const materials = useMemo(() => {
    const make = (color: string, roughness = 0.9, rim = 0.9) => {
      const material = new MeshStandardMaterial({ color, roughness, emissive: new Color(color), emissiveIntensity: 0 })
      // 눈은 쌓이지 않고, 가로등과 트리의 따뜻한 빛은 조금 넉넉히 받는다.
      // 가장자리에 약한 빛이 돌아 어두운 배경에서 떨어져 보인다.
      addSnow(material, { snow: false, warmth: 1.25, rim })
      return material
    }
    return {
      coat: make(look.coatColor ?? COAT),
      brass: make('#d9a93f', 0.35, 0.6),
      skin: make(SKIN, 0.8),
      fluff: make(FLUFF, 1),
      boots: make(BOOTS),
      face: make(FACE, 0.5, 0),
      shine: make('#ffffff', 0.3, 0),
      grin: make('#5a2420', 0.6, 0),
      tongue: make('#f0483e', 0.6, 0),
      cheek: make('#ffb3a6', 1, 0),
      scarf: make(look.scarfColor),
      hat: make(look.hatColor),
      snow: make('#f4f7fb', 1, 0.5),
      bread: make('#c88a3a', 0.8, 0),
      fishcake: make('#dcb886', 0.8, 0),
      stick: make('#c9a777', 0.9, 0),
      guitar: make('#c58a4c', 0.6, 0.4),
      guitarNeck: make('#3b2620', 0.6, 0),
    }
  }, [look.scarfColor, look.hatColor, look.coatColor])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime + seed
    const w = motion.walk
    const s = motion.stride
    const r = motion.run * w
    const b = blend.current

    // 자세의 세기를 서서히 따라간다.
    b.sit = MathUtils.damp(b.sit, motion.pose === 'sit' || (motion.pose === 'play' && motion.seatHeight > 0) ? 1 : 0, 9, dt)
    b.warm = MathUtils.damp(b.warm, motion.pose === 'warm' ? 1 : 0, 7, dt)
    b.play = MathUtils.damp(b.play, motion.pose === 'play' ? 1 : 0, 8, dt)
    b.hold = MathUtils.damp(b.hold, motion.holding ? 1 : 0, 8, dt)
    b.cozy = MathUtils.damp(b.cozy, motion.cozy, 2.5, dt)
    b.lookUp = MathUtils.damp(b.lookUp, motion.lookUp, 3, dt)
    b.smile = MathUtils.damp(b.smile, motion.smile, 12, dt)
    b.ride = MathUtils.damp(b.ride, motion.ride, 10, dt)
    b.skate = MathUtils.damp(b.skate, motion.skate, 8, dt)
    b.hand = MathUtils.damp(b.hand, motion.hand, 8, dt)
    b.crouch = MathUtils.damp(b.crouch, motion.crouch, 9, dt)
    b.lie = MathUtils.damp(b.lie, motion.lie, 5, dt)
    b.flap = MathUtils.damp(b.flap, motion.flap, 6, dt)
    b.eat = MathUtils.damp(b.eat, motion.eat, 6, dt)
    b.flush = MathUtils.damp(b.flush, motion.flush, 1.5, dt)
    if (motion.seatHeight > 0) b.seat = motion.seatHeight
    // 앉으면 엉덩이가 의자 높이에 오도록 몸 전체가 올라간다. 자전거를 타면 안장 높이로 올라간다.
    const lift = b.sit * Math.max(b.seat - 0.1, 0) + b.ride * RIDE_POSE.lift

    // 빛이 닿지 않는 어둠 속에서도 형태가 읽히도록 제 색을 아주 조금 남긴다.
    const glow = env.lampLevel * 0.07
    for (const m of Object.values(materials)) m.emissiveIntensity = glow

    // 걸을 때: 한 걸음마다 통통 튄다. 서 있을 때: 숨 쉬듯 살짝 오르내린다.
    // 스케이트를 탈 때는 튀지 않고 미끄러진다.
    const hop = Math.abs(Math.sin(s)) * (0.13 + 0.05 * r) * w * (1 - 0.9 * b.skate)
    const breathe = Math.sin(t * 2.2) * 0.012 * (1 - w)
    if (upper.current) {
      upper.current.position.y = hop + breathe + lift
      upper.current.position.z = 0
      // 착지할 때 살짝 눌렸다가 튀어 오를 때 늘어난다.
      const squash = 1 + (Math.abs(Math.sin(s)) - 0.5) * 0.09 * w + breathe * 1.5
      upper.current.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash))
      // 걸을 때 몸이 앞으로 살짝 기울고 좌우로 흔들린다. 불을 쬘 때는 불 쪽으로 조금 숙인다.
      upper.current.rotation.x = 0.1 * w + 0.16 * r + 0.12 * b.warm - 0.05 * b.sit + 0.14 * b.ride + 0.1 * b.skate * w
      upper.current.rotation.z = Math.sin(s) * (0.07 + 0.06 * b.skate) * w
    }
    if (head.current) {
      // 머리는 몸과 반대로 살짝 까딱인다. 편안할 때는 고개가 느리게 좌우로 기운다.
      head.current.rotation.z = -Math.sin(s) * 0.05 * w + Math.sin(t * 0.9) * (0.02 + 0.03 * b.cozy) * (1 - w)
      head.current.rotation.x = -0.55 * b.lookUp
    }
    if (shadow.current) shadow.current.scale.set(1 + b.sit * 0.15 - b.ride * 0.2, 1 + b.sit * 0.15 + b.ride * 0.9, 1).multiplyScalar(1 - b.lie)

    // 발: 번갈아 들었다 놓는다. 앉으면 앞으로 내밀고 가볍게 흔든다.
    const stepL = Math.sin(s)
    if (footL.current && footR.current) {
      const dangle = Math.sin(t * 1.6) * 0.035 * b.sit
      const kick = 0.13 + 0.07 * r
      const reach = 0.11 + 0.08 * r
      footL.current.position.y = 0.08 + Math.max(stepL, 0) * kick * w + lift * 0.92 + dangle
      footR.current.position.y = 0.08 + Math.max(-stepL, 0) * kick * w + lift * 0.92 - dangle
      footL.current.position.z = Math.cos(s) * reach * w + 0.3 * b.sit
      footR.current.position.z = -Math.cos(s) * reach * w + 0.3 * b.sit
      footL.current.position.x = -0.15
      footR.current.position.x = 0.15
      // 스케이트: 발을 들지 않고, 번갈아 옆 뒤로 길게 밀어낸다.
      if (b.skate > 0.01) {
        const pushL = Math.max(stepL, 0) * w
        const pushR = Math.max(-stepL, 0) * w
        footL.current.position.y = MathUtils.lerp(footL.current.position.y, 0.08 + lift * 0.92, b.skate)
        footR.current.position.y = MathUtils.lerp(footR.current.position.y, 0.08 + lift * 0.92, b.skate)
        footL.current.position.x = MathUtils.lerp(-0.15, -0.15 - pushL * 0.13, b.skate)
        footR.current.position.x = MathUtils.lerp(0.15, 0.15 + pushR * 0.13, b.skate)
        footL.current.position.z = MathUtils.lerp(footL.current.position.z, 0.05 - pushL * 0.2, b.skate)
        footR.current.position.z = MathUtils.lerp(footR.current.position.z, 0.05 - pushR * 0.2, b.skate)
      }
      // 자전거: 두 발이 페달을 따라 엇갈려 둥글게 돈다.
      if (b.ride > 0.01) {
        for (const [foot, side] of [[footL.current, -1], [footR.current, 1]] as const) {
          const turn = s + (side > 0 ? Math.PI : 0)
          foot.position.x = MathUtils.lerp(foot.position.x, side * RIDE_POSE.pedalSide, b.ride)
          // turn이 0일 때 페달이 맨 위에 있고, 늘어나면 앞으로 넘어가 내려간다(앞으로 밟는 방향).
          foot.position.y = MathUtils.lerp(foot.position.y, RIDE_POSE.crankY + 0.05 + Math.cos(turn) * RIDE_POSE.pedal, b.ride)
          foot.position.z = MathUtils.lerp(foot.position.z, RIDE_POSE.crankZ + Math.sin(turn) * RIDE_POSE.pedal, b.ride)
        }
      }
    }
    // 손: 발과 엇갈려 앞뒤로 흔든다.
    if (handL.current && handR.current) {
      handL.current.position.z = -Math.cos(s) * (0.14 + 0.12 * r) * w
      handR.current.position.z = Math.cos(s) * (0.14 + 0.12 * r) * w
      handL.current.position.y = handR.current.position.y = 0.42 + MathUtils.lerp(breathe, hop * 0.6, w) + lift
      handL.current.position.x = -0.37
      handR.current.position.x = 0.37

      // 스케이트: 두 팔을 옆으로 조금 벌려 균형을 잡는다.
      if (b.skate > 0.01) {
        handL.current.position.x = MathUtils.lerp(handL.current.position.x, -0.47, b.skate)
        handR.current.position.x = MathUtils.lerp(handR.current.position.x, 0.47, b.skate)
        handL.current.position.y += 0.08 * b.skate
        handR.current.position.y += 0.08 * b.skate
      }
      // 손잡기: 짝이 있는 쪽 손을 옆으로 내민다.
      if (Math.abs(b.hand) > 0.01) {
        const hand = b.hand > 0 ? handR.current : handL.current
        const k = Math.abs(b.hand)
        hand.position.x = MathUtils.lerp(hand.position.x, Math.sign(b.hand) * 0.64, k)
        hand.position.y = MathUtils.lerp(hand.position.y, 0.6 + lift, k)
        hand.position.z = MathUtils.lerp(hand.position.z, 0.02, k)
      }
      // 자전거: 두 손으로 손잡이를 잡는다.
      if (b.ride > 0.01) {
        for (const [hand, side] of [[handL.current, -1], [handR.current, 1]] as const) {
          hand.position.x = MathUtils.lerp(hand.position.x, side * RIDE_POSE.barSide, b.ride)
          hand.position.y = MathUtils.lerp(hand.position.y, RIDE_POSE.barY + 0.03, b.ride)
          hand.position.z = MathUtils.lerp(hand.position.z, RIDE_POSE.barZ, b.ride)
        }
      }
      // 앉아 있을 때: 두 손을 무릎 위에 모은다.
      if (b.sit > 0.01) {
        for (const [hand, side] of [[handL.current, -1], [handR.current, 1]] as const) {
          hand.position.x = MathUtils.lerp(hand.position.x, side * 0.2, b.sit)
          hand.position.z = MathUtils.lerp(hand.position.z, 0.26, b.sit)
        }
      }
      // 손 쬐기: 두 손을 불 쪽으로 내밀고 가끔 비빈다.
      if (b.warm > 0.01) {
        const rub = Math.sin(t * 7) * 0.025 * MathUtils.smoothstep(Math.sin(t * 0.7), 0.3, 0.9)
        for (const [hand, side] of [[handL.current, -1], [handR.current, 1]] as const) {
          hand.position.x = MathUtils.lerp(hand.position.x, side * (0.15 + rub * side), b.warm)
          hand.position.y = MathUtils.lerp(hand.position.y, 0.62 + lift + Math.sin(t * 1.3 + side) * 0.012, b.warm)
          hand.position.z = MathUtils.lerp(hand.position.z, 0.42, b.warm)
        }
      }
      // 연주: 악기마다 손이 박자에 맞춰 움직인다.
      if (b.play > 0.01 && motion.instrument) {
        const beat = motion.beat
        const hit = (phase: number, sharp = 6) => Math.pow(Math.max(Math.cos((beat + phase) * Math.PI * 2), 0), sharp)
        const L = handL.current.position
        const R = handR.current.position
        const k = b.play
        if (motion.instrument === 'piano') {
          L.set(MathUtils.lerp(L.x, -0.2 + Math.sin(beat * 0.9) * 0.08, k), MathUtils.lerp(L.y, 0.74 + lift * 0 - hit(0, 3) * 0.05, k), MathUtils.lerp(L.z, 0.44, k))
          R.set(MathUtils.lerp(R.x, 0.2 + Math.sin(beat * 1.3 + 1) * 0.1, k), MathUtils.lerp(R.y, 0.74 - hit(0.5, 3) * 0.05, k), MathUtils.lerp(R.z, 0.44, k))
        } else if (motion.instrument === 'guitar') {
          // 왼손은 목을 잡고, 오른손은 줄을 쓸어내린다.
          L.set(MathUtils.lerp(L.x, -0.36, k), MathUtils.lerp(L.y, 0.74, k), MathUtils.lerp(L.z, 0.24, k))
          R.set(MathUtils.lerp(R.x, 0.1, k), MathUtils.lerp(R.y, 0.5 + Math.sin(beat * Math.PI * 2) * 0.07, k), MathUtils.lerp(R.z, 0.36, k))
        } else if (motion.instrument === 'bells') {
          // 한 손으로 종을 톡톡 친다.
          L.set(MathUtils.lerp(L.x, -0.3, k), MathUtils.lerp(L.y, 0.5, k), MathUtils.lerp(L.z, 0.12, k))
          R.set(MathUtils.lerp(R.x, 0.12 + Math.sin(beat * 0.7) * 0.2, k), MathUtils.lerp(R.y, 0.98 - hit(0, 4) * 0.12, k), MathUtils.lerp(R.z, 0.36 + hit(0, 4) * 0.12, k))
        } else {
          // 북: 두 손이 번갈아 내려친다.
          L.set(MathUtils.lerp(L.x, -0.2, k), MathUtils.lerp(L.y, 0.86 - hit(0.5) * 0.2, k), MathUtils.lerp(L.z, 0.42, k))
          R.set(MathUtils.lerp(R.x, 0.2, k), MathUtils.lerp(R.y, 0.86 - hit(0) * 0.2, k), MathUtils.lerp(R.z, 0.42, k))
        }
        if (upper.current) upper.current.rotation.z += Math.sin(beat * Math.PI) * 0.03 * k
        if (head.current) head.current.rotation.z += Math.sin(beat * Math.PI) * 0.06 * k
      }
      // 라면: 두 손으로 그릇을 들고, 앉으면 왼손에 그릇을 받치고 오른손(젓가락)으로 떠먹는다.
      // 먹는 박자는 모두가 같이 쓰는 시계에서 나온다(후루룩 소리와 맞춘다).
      if (b.hold > 0.01 && b.play < 0.5 && motion.holding === 'ramen') {
        const L = handL.current.position
        const R = handR.current.position
        const p = (worldNow() / 2400) % 1
        const sip = MathUtils.smoothstep(p, 0.08, 0.3) * (1 - MathUtils.smoothstep(p, 0.5, 0.72)) * b.eat
        L.set(MathUtils.lerp(L.x, -0.13, b.hold), MathUtils.lerp(L.y, 0.58 + lift, b.hold), MathUtils.lerp(L.z, 0.33, b.hold))
        R.set(
          MathUtils.lerp(R.x, MathUtils.lerp(0.13, 0.05, sip), b.hold),
          MathUtils.lerp(R.y, MathUtils.lerp(0.58 + b.eat * 0.1, 0.86, sip) + lift, b.hold),
          MathUtils.lerp(R.z, MathUtils.lerp(0.33, 0.37, sip), b.hold),
        )
        if (head.current) head.current.rotation.x += 0.2 * b.eat * (1 - sip * 0.6)
        if (fog.current) (fog.current.material as MeshBasicMaterial).opacity = b.eat * (0.12 + 0.42 * sip)
      } else if (b.hold > 0.01 && b.play < 0.5) {
        const bite = MathUtils.smoothstep(Math.sin(t * 0.9), 0.82, 0.97)
        const R = handR.current.position
        R.x = MathUtils.lerp(R.x, MathUtils.lerp(0.27, 0.1, bite), b.hold)
        R.y = MathUtils.lerp(R.y, MathUtils.lerp(0.6, 0.84, bite) + lift, b.hold)
        R.z = MathUtils.lerp(R.z, MathUtils.lerp(0.3, 0.36, bite), b.hold)
      }
    }
    // 손에 든 것은 오른손을 따라다닌다. 라면 그릇은 두 손 사이(먹을 때는 왼손 위)에 있다.
    const ramen = motion.holding === 'ramen'
    if (food.current && handR.current) {
      food.current.visible = b.hold > 0.05 && b.play < 0.5 && !ramen
      food.current.position.copy(handR.current.position)
      food.current.scale.setScalar(b.hold)
      if (snack.current) snack.current.visible = motion.holding !== 'eomuk'
      if (skewer.current) skewer.current.visible = motion.holding === 'eomuk'
    }
    if (bowl.current && handL.current) {
      bowl.current.visible = b.hold > 0.05 && b.play < 0.5 && ramen
      bowl.current.position.set(MathUtils.lerp(0, handL.current.position.x + 0.1, b.eat), handL.current.position.y + 0.03, handL.current.position.z + 0.02)
      bowl.current.scale.setScalar(b.hold)
      // 그릇에서 김이 피어오른다.
      steam.current?.children.forEach((puff, i) => {
        const rise = (t * 0.55 + i / 3) % 1
        puff.position.set(Math.sin(t * 1.3 + i * 2.1) * 0.03, 0.08 + rise * 0.3, Math.cos(t * 1.1 + i) * 0.02)
        puff.scale.setScalar((0.5 + rise * 0.9) * (1 - rise))
      })
    }
    if (fog.current) {
      fog.current.visible = b.eat > 0.02 && ramen
      if (!fog.current.visible) (fog.current.material as MeshBasicMaterial).opacity = 0
    }
    if (guitar.current) {
      guitar.current.visible = b.play > 0.3 && motion.instrument === 'guitar'
      guitar.current.position.y = lift
    }
    // 거리의 악사: 두 손으로 색소폰을 들고, 가락에 맞춰 몸을 느리게 흔든다.
    if (motion.act === 'sax' && upper.current && handL.current && handR.current) {
      upper.current.rotation.z += Math.sin(t * 1.5) * 0.07
      upper.current.rotation.x += -0.05 + Math.sin(t * 0.75) * 0.04
      handL.current.position.set(-0.13, 0.7, 0.3)
      handR.current.position.set(0.14, 0.5, 0.33)
    }
    // 산타: 오른손의 작은 종을 박자에 맞춰 흔든다(2.4초마다 1.1초 동안).
    if (motion.act === 'ring' && handR.current) {
      const phase = (worldNow() % 2400) / 2400
      const shake = phase < 0.46 ? Math.sin(phase * 2400 * 0.021) : 0
      handR.current.position.set(0.44, 0.74 + shake * 0.07, 0.22)
      if (bell.current) {
        bell.current.position.copy(handR.current.position)
        bell.current.rotation.z = shake * 0.5
      }
    }

    // 얼굴: 눈 깜빡임, 편안한 눈, 볼의 색
    const blinkPhase = (t * 0.27 + seed) % 1
    const blink = blinkPhase > 0.965 ? 0.12 : 1
    // 불가에서는 눈을 가늘게 떠 웃는 눈이 된다.
    // 웃을 때는 눈이 초승달처럼 가늘고 넓어지며 살짝 올라간다.
    // 웃을 때는 동그란 눈이 사라지고, 위로 둥근 반달 눈(⌒)이 나타난다.
    const eyeOpen = blink * MathUtils.lerp(1.25, 0.5, b.cozy)
    const round = 1 - b.smile
    if (eyeL.current && eyeR.current) {
      eyeL.current.scale.set(round, eyeOpen * round, 0.6 * round)
      eyeR.current.scale.set(round, eyeOpen * round, 0.6 * round)
    }
    if (shineL.current && shineR.current) {
      shineL.current.scale.setScalar(round)
      shineR.current.scale.setScalar(round)
    }
    if (arcL.current && arcR.current) {
      arcL.current.visible = arcR.current.visible = b.smile > 0.03
      arcL.current.scale.setScalar(b.smile)
      arcR.current.scale.setScalar(b.smile)
    }
    // 웃는 입: 작은 점 같던 입이 사라지고, 활짝 벌어진 입(위는 반듯하고 아래는 둥글다)과 혀가 나타난다.
    if (mouth.current) mouth.current.scale.set(1 + b.cozy * 1.3, 1 - b.cozy * 0.35, 0.5).multiplyScalar(1 - b.smile)
    if (grin.current) {
      grin.current.visible = b.smile > 0.03
      grin.current.scale.set(b.smile, b.smile, 1)
    }
    materials.cheek.color.copy(CHEEK_WARM).lerp(CHEEK_COLD, Math.max(motion.cold, b.smile * 0.6, b.flush))
    if (cheekL.current && cheekR.current) {
      const cheek = 1 + Math.max(motion.cold * 0.25, b.flush * 0.4) + b.smile * 0.22
      cheekL.current.scale.set(cheek, 0.7 * cheek, 0.4)
      cheekR.current.scale.set(cheek, 0.7 * cheek, 0.4)
    }

    // 털모자의 방울과 목도리 끝자락은 몸보다 한 박자 늦게 흔들린다.
    if (pom.current) {
      pom.current.position.x = Math.sin(s - 0.7) * 0.045 * w + Math.sin(t * 1.1) * 0.006
      pom.current.position.z = -0.02 - 0.035 * w - 0.04 * r
      pom.current.position.y = 0.55 - Math.abs(Math.sin(s - 0.5)) * 0.02 * w
    }
    if (scarfTail.current) {
      // 자락은 평소에 배를 따라 늘어져 있다. 걸으면 걸음에 맞춰 살짝 들썩이고, 달리면 앞으로 들려 날린다.
      // (몸속으로 파고들지 않도록 늘 바깥쪽으로만 들린다)
      scarfTail.current.rotation.x = -0.02 - 0.1 * w - 0.4 * r + Math.sin(t * 1.4) * 0.02 + Math.sin(s * 2) * 0.05 * w
      scarfTail.current.rotation.z = Math.sin(s - 0.6) * 0.14 * w + Math.sin(t * 1.1) * 0.025
    }

    // 쌓인 눈: 모자 꼭대기와 어깨에 하얗게 얹힌다.
    if (hatSnow.current) {
      hatSnow.current.visible = motion.snowy > 0.03
      hatSnow.current.scale.set(1, 0.3 + motion.snowy * 0.5, 1).multiplyScalar(0.55 + motion.snowy * 0.45)
    }
    if (shoulderSnow.current) {
      shoulderSnow.current.visible = motion.snowy > 0.25
      shoulderSnow.current.scale.setScalar(MathUtils.smoothstep(motion.snowy, 0.25, 0.9))
    }

    // 몸짓: 위에서 잡은 기본 자세 위에 덧입힌다.
    // 쪼그려 앉기: 몸을 낮추고 한 손을 앞으로 내밀어 고양이를 부른다.
    if (b.crouch > 0.01 && upper.current && head.current && handL.current && handR.current) {
      const c = b.crouch
      upper.current.position.y -= 0.2 * c
      upper.current.rotation.x += 0.16 * c
      upper.current.scale.x *= 1 + 0.07 * c
      upper.current.scale.y *= 1 - 0.1 * c
      upper.current.scale.z *= 1 + 0.07 * c
      head.current.rotation.x += 0.1 * c
      const beckon = Math.sin(t * 3.2) * 0.025
      handR.current.position.set(MathUtils.lerp(handR.current.position.x, 0.2, c), MathUtils.lerp(handR.current.position.y, 0.3 + beckon, c), MathUtils.lerp(handR.current.position.z, 0.4, c))
      handL.current.position.set(MathUtils.lerp(handL.current.position.x, -0.24, c), MathUtils.lerp(handL.current.position.y, 0.34, c), MathUtils.lerp(handL.current.position.z, 0.22, c))
      if (footL.current && footR.current) {
        footL.current.position.x = MathUtils.lerp(footL.current.position.x, -0.19, c)
        footR.current.position.x = MathUtils.lerp(footR.current.position.x, 0.19, c)
      }
    }

    // 그네와 눈 천사: 몸 전체를 옮기고 눕힌다.
    if (root.current) {
      const a = motion.swing
      const H = motion.swingPivot
      // 그네: 가로대를 축으로 앞뒤로 흔들린다(앉은 자리가 원을 그리며 움직인다).
      root.current.position.set(0, H * (1 - Math.cos(a)) + 0.27 * b.lie, H * Math.sin(a))
      // 눈 천사: 뒤로 넘어가 하늘을 보고 눕는다.
      root.current.rotation.x = -a - (Math.PI / 2) * b.lie
    }
    if (b.lie > 0.01 && handL.current && handR.current && footL.current && footR.current) {
      // 누운 자세: 팔을 옆으로 벌리고, 휘저으면 팔은 위아래로 다리는 벌렸다 모았다 한다(눈 위에 천사의 날개와 치마가 그려진다).
      const sweep = 0.5 - 0.5 * Math.cos(t * 5.2)
      const angle = MathUtils.lerp(-0.55, MathUtils.lerp(-0.75, 0.95, sweep), b.flap)
      const legs = MathUtils.lerp(0.19, MathUtils.lerp(0.15, 0.4, sweep), b.flap)
      for (const [hand, side] of [[handL.current, -1], [handR.current, 1]] as const) {
        hand.position.x = MathUtils.lerp(hand.position.x, side * (0.22 + Math.cos(angle) * 0.4), b.lie)
        hand.position.y = MathUtils.lerp(hand.position.y, 0.62 + Math.sin(angle) * 0.4, b.lie)
        hand.position.z = MathUtils.lerp(hand.position.z, -0.14, b.lie)
      }
      for (const [foot, side] of [[footL.current, -1], [footR.current, 1]] as const) {
        foot.position.x = MathUtils.lerp(foot.position.x, side * legs, b.lie)
        foot.position.y = MathUtils.lerp(foot.position.y, 0.06, b.lie)
        foot.position.z = MathUtils.lerp(foot.position.z, -0.1, b.lie)
      }
    }

    const g = motion.gesture
    if (!g || !upper.current || !head.current || !handL.current || !handR.current) return
    const gt = motion.gestureTime
    const k = gestureStrength(gt, GESTURE_SECONDS[g])

    if (g === 'wave') {
      // 손 흔들기: 오른손을 머리 옆으로 들어 좌우로 흔든다. (음식을 들었으면 왼손으로 흔든다)
      const swing = Math.sin(gt * 13)
      const hand = motion.holding ? handL.current : handR.current
      const side = motion.holding ? -1 : 1
      hand.position.x = MathUtils.lerp(hand.position.x, side * (0.5 + swing * 0.1), k)
      hand.position.y = MathUtils.lerp(hand.position.y, 1.12 + lift + Math.abs(swing) * 0.04, k)
      hand.position.z = MathUtils.lerp(hand.position.z, 0.08, k)
      upper.current.rotation.z += -0.06 * k * side
      head.current.rotation.z += 0.1 * k * side
    } else if (g === 'bow') {
      // 인사(목례): 고개를 가볍게 숙였다가 든다.
      const dip = Math.sin(MathUtils.clamp(gt / GESTURE_SECONDS.bow, 0, 1) * Math.PI)
      // 허리는 거의 그대로 두고 고개만 숙인다(상체까지 숙이면 엎드리는 것처럼 보였다).
      upper.current.rotation.x += dip * 0.05
      head.current.rotation.x += dip * 0.42
      handL.current.position.z += dip * 0.05
      handR.current.position.z += dip * 0.05
    } else if (g === 'clap') {
      // 박수: 두 손을 가슴 앞에 모아 빠르게 마주친다.
      const beat = Math.abs(Math.sin(gt * 13))
      handL.current.position.x = MathUtils.lerp(handL.current.position.x, -0.05 - beat * 0.13, k)
      handR.current.position.x = MathUtils.lerp(handR.current.position.x, 0.05 + beat * 0.13, k)
      handL.current.position.y = MathUtils.lerp(handL.current.position.y, 0.74 + lift, k)
      handR.current.position.y = MathUtils.lerp(handR.current.position.y, 0.74 + lift, k)
      handL.current.position.z = MathUtils.lerp(handL.current.position.z, 0.34, k)
      handR.current.position.z = MathUtils.lerp(handR.current.position.z, 0.34, k)
      upper.current.position.y += (1 - beat) * 0.015 * k
    } else if (g === 'swing') {
      // 그네 구르기: 두 발을 앞으로 쭉 뻗었다 접고, 몸을 살짝 뒤로 젖힌다.
      const kick = Math.sin(MathUtils.clamp(gt / GESTURE_SECONDS.swing, 0, 1) * Math.PI)
      if (footL.current && footR.current) {
        footL.current.position.z += 0.22 * kick
        footR.current.position.z += 0.22 * kick
        footL.current.position.y += 0.12 * kick
        footR.current.position.y += 0.12 * kick
      }
      upper.current.rotation.x -= 0.14 * kick
      handL.current.position.x = MathUtils.lerp(handL.current.position.x, -0.42, k)
      handR.current.position.x = MathUtils.lerp(handR.current.position.x, 0.42, k)
      handL.current.position.y = MathUtils.lerp(handL.current.position.y, 0.66 + lift, k)
      handR.current.position.y = MathUtils.lerp(handR.current.position.y, 0.66 + lift, k)
    } else if (g === 'wobble') {
      // 비틀거리기: 두 팔을 엇갈려 휘저으며 몸이 좌우로 흔들린다.
      const flail = Math.sin(gt * 19)
      handL.current.position.x = MathUtils.lerp(handL.current.position.x, -0.56, k)
      handR.current.position.x = MathUtils.lerp(handR.current.position.x, 0.56, k)
      handL.current.position.y = MathUtils.lerp(handL.current.position.y, 0.85 + flail * 0.24, k)
      handR.current.position.y = MathUtils.lerp(handR.current.position.y, 0.85 - flail * 0.24, k)
      upper.current.rotation.z += flail * 0.17 * k
      upper.current.rotation.x -= 0.14 * k
    } else if (g === 'fall' || g === 'crash') {
      // 엉덩방아(스케이트)와 눈 더미에 박히기(썰매): 주저앉았다가 일어난다. 일어날 때 몸을 털듯 살짝 흔든다.
      const total = GESTURE_SECONDS[g]
      const down = MathUtils.smoothstep(gt, 0, 0.26) * (1 - MathUtils.smoothstep(gt, total - 0.5, total))
      const shake = Math.sin(gt * 24) * MathUtils.smoothstep(gt, total - 0.75, total - 0.4) * (1 - MathUtils.smoothstep(gt, total - 0.2, total))
      upper.current.position.y -= 0.36 * down
      upper.current.rotation.x -= (g === 'fall' ? 0.4 : -0.3) * down
      upper.current.rotation.z += shake * 0.1
      head.current.rotation.x += 0.2 * down
      handL.current.position.x = MathUtils.lerp(handL.current.position.x, -0.44, down)
      handR.current.position.x = MathUtils.lerp(handR.current.position.x, 0.44, down)
      handL.current.position.y = MathUtils.lerp(handL.current.position.y, 0.14, down)
      handR.current.position.y = MathUtils.lerp(handR.current.position.y, 0.14, down)
      handL.current.position.z = MathUtils.lerp(handL.current.position.z, g === 'fall' ? -0.2 : 0.3, down)
      handR.current.position.z = MathUtils.lerp(handR.current.position.z, g === 'fall' ? -0.2 : 0.3, down)
      if (footL.current && footR.current) {
        footL.current.position.z += 0.34 * down
        footR.current.position.z += 0.34 * down
        footL.current.position.y = MathUtils.lerp(footL.current.position.y, 0.1, down)
        footR.current.position.y = MathUtils.lerp(footR.current.position.y, 0.1, down)
      }
    } else if (g === 'spin') {
      // 같이 돌기: 잡은 손의 반대쪽으로 몸을 살짝 젖히고, 남은 손을 든다.
      const side = Math.sign(b.hand) || 1
      upper.current.rotation.z += side * 0.16 * k
      head.current.rotation.z += side * 0.08 * k
      const free = side > 0 ? handL.current : handR.current
      free.position.y = MathUtils.lerp(free.position.y, 0.95 + lift, k)
      free.position.x = MathUtils.lerp(free.position.x, -side * 0.55, k)
    } else {
      // 눈사람 만들기: 몸을 숙이고 두 손으로 번갈아 눈을 토닥인다.
      // 눈사람이 아래에서 위로 올라가므로 손도 점점 높은 곳을 다진다.
      const stage = MathUtils.clamp(gt / GESTURE_SECONDS.build, 0, 1)
      const reach = 0.3 + stage * 0.45
      const pat = Math.sin(gt * 11)
      upper.current.rotation.x += 0.3 * k
      upper.current.position.y -= 0.05 * k * (1 - stage)
      head.current.rotation.x = 0.2 * k
      handL.current.position.z = MathUtils.lerp(handL.current.position.z, 0.42, k)
      handR.current.position.z = MathUtils.lerp(handR.current.position.z, 0.42, k)
      handL.current.position.x = MathUtils.lerp(-0.37, -0.2, k)
      handR.current.position.x = MathUtils.lerp(0.37, 0.2, k)
      handL.current.position.y = MathUtils.lerp(handL.current.position.y, reach + Math.max(pat, 0) * 0.14, k)
      handR.current.position.y = MathUtils.lerp(handR.current.position.y, reach + Math.max(-pat, 0) * 0.14, k)
    }
  })

  return (
    // 캐릭터는 +z 방향을 바라본다. 기준점은 발밑이다.
    <group ref={root}>
      {/* 머리 위의 닉네임 */}
      {look.name && !hideName && <NameTag text={nicknameText(look.name)} />}
      {/* 발밑의 둥근 그림자: 진짜 그림자 계산 없이 가볍게 흉내 낸다 */}
      <mesh ref={shadow} position={[0, 0.03, 0]} rotation-x={-Math.PI / 2} renderOrder={1}>
        <circleGeometry args={[0.46, 20]} />
        <meshBasicMaterial color="#0a1026" transparent opacity={0.28} depthWrite={false} />
      </mesh>
      {/* 발 */}
      <mesh ref={footL} position={[-0.15, 0.08, 0]} scale={[1, 0.7, 1.3]} material={materials.boots}>
        <sphereGeometry args={[0.11, 12, 10]} />
      </mesh>
      <mesh ref={footR} position={[0.15, 0.08, 0]} scale={[1, 0.7, 1.3]} material={materials.boots}>
        <sphereGeometry args={[0.11, 12, 10]} />
      </mesh>

      {/* 손 (벙어리장갑) */}
      <mesh ref={handL} position={[-0.37, 0.42, 0]} material={materials.hat}>
        <sphereGeometry args={[0.09, 12, 10]} />
      </mesh>
      <mesh ref={handR} position={[0.37, 0.42, 0]} material={materials.hat}>
        <sphereGeometry args={[0.09, 12, 10]} />
      </mesh>

      {/* 손에 든 음식: 붕어빵, 또는 꼬치 어묵 */}
      <group ref={food} visible={false}>
        <group ref={snack}>
          <group position={[0, 0.1, 0.02]} rotation={[0, 0.4, 1.2]}>
            <mesh scale={[1, 0.42, 0.62]} material={materials.bread}>
              <sphereGeometry args={[0.1, 10, 8]} />
            </mesh>
            <mesh position={[-0.11, 0, 0]} rotation-z={Math.PI / 2} scale={[0.5, 1, 1]} material={materials.bread}>
              <coneGeometry args={[0.07, 0.09, 4]} />
            </mesh>
          </group>
        </group>
        <group ref={skewer} visible={false}>
          <group position={[0, 0.06, 0.02]} rotation-z={-0.15}>
            <mesh position={[0, 0.12, 0]} material={materials.stick}>
              <cylinderGeometry args={[0.008, 0.008, 0.4, 5]} />
            </mesh>
            <mesh position={[0, 0.2, 0]} scale={[1, 1, 0.45]} material={materials.fishcake}>
              <cylinderGeometry args={[0.04, 0.04, 0.2, 8]} />
            </mesh>
          </group>
        </group>
      </group>

      {/* 라면 그릇: 은박 그릇에 면과 국물, 걸쳐 놓은 젓가락, 피어오르는 김 */}
      <group ref={bowl} visible={false}>
        <mesh position={[0, 0.02, 0]} material={materials.shine}>
          <cylinderGeometry args={[0.105, 0.075, 0.075, 14]} />
        </mesh>
        <mesh position={[0, 0.06, 0]} rotation-x={-Math.PI / 2} material={materials.bread}>
          <circleGeometry args={[0.097, 14]} />
        </mesh>
        <mesh position={[0.02, 0.068, 0.01]} scale={[1, 0.35, 1]} material={materials.fishcake}>
          <sphereGeometry args={[0.06, 10, 6]} />
        </mesh>
        <group position={[0.06, 0.075, 0]} rotation={[0, 0.5, 0.12]}>
          <mesh position={[0, 0, -0.008]} rotation-z={Math.PI / 2} material={materials.stick}>
            <cylinderGeometry args={[0.005, 0.005, 0.22, 4]} />
          </mesh>
          <mesh position={[0, 0, 0.008]} rotation-z={Math.PI / 2} material={materials.stick}>
            <cylinderGeometry args={[0.005, 0.005, 0.22, 4]} />
          </mesh>
        </group>
        <group ref={steam}>
          {[0, 1, 2].map((i) => (
            <mesh key={i}>
              <sphereGeometry args={[0.05, 8, 6]} />
              <meshBasicMaterial color="#ffffff" transparent opacity={0.32} depthWrite={false} />
            </mesh>
          ))}
        </group>
      </group>

      {/* 산타의 손종 */}
      {motion.act === 'ring' && (
        <group ref={bell}>
          <mesh position={[0, 0.13, 0]} material={materials.stick}>
            <cylinderGeometry args={[0.014, 0.014, 0.12, 6]} />
          </mesh>
          <mesh position={[0, 0.03, 0]} material={materials.brass}>
            <coneGeometry args={[0.075, 0.12, 12, 1, true]} />
          </mesh>
        </group>
      )}

      {/* 연주할 때 안고 있는 기타 */}
      <group ref={guitar} visible={false}>
        <group position={[0.02, 0.5, 0.33]} rotation={[0.1, 0, 1.2]}>
          <mesh scale={[1, 1.15, 0.36]} material={materials.guitar}>
            <sphereGeometry args={[0.17, 12, 10]} />
          </mesh>
          <mesh position={[0, 0.22, 0]} scale={[1, 1, 0.42]} material={materials.guitar}>
            <sphereGeometry args={[0.125, 12, 10]} />
          </mesh>
          <mesh position={[0, 0.52, 0]} material={materials.guitarNeck}>
            <boxGeometry args={[0.042, 0.5, 0.03]} />
          </mesh>
        </group>
      </group>

      <group ref={upper}>
        {/* 몸: 아래가 조금 통통한 외투 */}
        <mesh position={[0, 0.4, 0]} scale={[1.02, 0.96, 0.95]} material={materials.coat}>
          <sphereGeometry args={[0.33, 20, 16]} />
        </mesh>
        {/* 어깨에 쌓인 눈 */}
        <group ref={shoulderSnow} visible={false}>
          <mesh position={[-0.2, 0.67, -0.03]} scale={[1, 0.45, 0.9]} material={materials.snow}>
            <sphereGeometry args={[0.1, 10, 8]} />
          </mesh>
          <mesh position={[0.2, 0.67, -0.03]} scale={[1, 0.45, 0.9]} material={materials.snow}>
            <sphereGeometry args={[0.1, 10, 8]} />
          </mesh>
        </group>

        {/* 악사의 색소폰: 입에서 배 앞으로 내려와 끝이 위로 휜다 */}
        {motion.act === 'sax' && (
          <group position={[0.02, 0.62, 0.34]} rotation={[0.25, 0, -0.12]}>
            <mesh position={[0, 0.12, -0.04]} rotation-x={-0.5} material={materials.brass}>
              <cylinderGeometry args={[0.012, 0.016, 0.2, 6]} />
            </mesh>
            <mesh position={[0, -0.08, 0]} material={materials.brass}>
              <cylinderGeometry args={[0.022, 0.04, 0.4, 8]} />
            </mesh>
            <mesh position={[0, -0.3, 0.05]} rotation-x={Math.PI / 2} material={materials.brass}>
              <torusGeometry args={[0.06, 0.04, 6, 10, Math.PI]} />
            </mesh>
            <mesh position={[0, -0.22, 0.12]} rotation-x={0.25} material={materials.brass}>
              <coneGeometry args={[0.075, 0.16, 10, 1, true]} />
            </mesh>
          </group>
        )}

        {/* 목도리: 목에 두 번 감아 앞쪽 옆에서 묶고, 자락 둘이 배를 따라 늘어진다 */}
        <mesh material={materials.scarf} geometry={wrapGeometry} />
        <mesh ref={scarfTail} position={SCARF_KNOT} material={materials.scarf} geometry={tailGeometry} />

        <group ref={head} position={[0, 0.98, 0]}>
          {/* 머리: 옆으로 조금 넓적하다 */}
          <mesh scale={[1.05, 1, 1]} material={materials.skin}>
            <sphereGeometry args={[0.36, 24, 18]} />
          </mesh>
          {/* 눈: 얼굴 아래쪽에 넓게 벌려 놓고, 작은 반짝임 점을 찍는다 */}
          <mesh ref={eyeL} position={[-0.155, -0.06, 0.318]} scale={[1, 1.25, 0.6]} material={materials.face}>
            <sphereGeometry args={[0.042, 10, 8]} />
          </mesh>
          <mesh ref={eyeR} position={[0.155, -0.06, 0.318]} scale={[1, 1.25, 0.6]} material={materials.face}>
            <sphereGeometry args={[0.042, 10, 8]} />
          </mesh>
          <mesh ref={shineL} position={[-0.142, -0.04, 0.345]} material={materials.shine}>
            <sphereGeometry args={[0.011, 6, 6]} />
          </mesh>
          <mesh ref={shineR} position={[0.168, -0.04, 0.345]} material={materials.shine}>
            <sphereGeometry args={[0.011, 6, 6]} />
          </mesh>
          {/* 웃는 눈: 위로 둥근 반달(⌒). 평소에는 보이지 않는다 */}
          <mesh ref={arcL} position={[-0.155, -0.075, 0.326]} rotation={[0.1, -0.42, 0]} visible={false} material={materials.face}>
            <torusGeometry args={[0.05, 0.0105, 8, 18, Math.PI]} />
          </mesh>
          <mesh ref={arcR} position={[0.155, -0.075, 0.326]} rotation={[0.1, 0.42, 0]} visible={false} material={materials.face}>
            <torusGeometry args={[0.05, 0.0105, 8, 18, Math.PI]} />
          </mesh>
          {/* 작은 입 */}
          <mesh ref={mouth} position={[0, -0.15, 0.335]} scale={[1, 1, 0.5]} material={materials.face}>
            <sphereGeometry args={[0.018, 8, 6]} />
          </mesh>
          {/* 웃는 입: 아래로 둥근 반달. 평소에는 보이지 않는다 */}
          <mesh ref={grin} position={[0, -0.135, 0.337]} rotation-x={0.42} visible={false} material={materials.grin}>
            <circleGeometry args={[0.09, 22, Math.PI, Math.PI]} />
            {/* 혀: 입 안 아래쪽의 둥근 빨간 덩어리 */}
            <mesh position={[0, -0.058, 0.003]} scale={[1, 0.66, 1]} material={materials.tongue}>
              <circleGeometry args={[0.043, 18]} />
            </mesh>
          </mesh>
          {/* 발그레한 볼 */}
          <mesh ref={cheekL} position={[-0.24, -0.14, 0.258]} scale={[1, 0.7, 0.4]} material={materials.cheek}>
            <sphereGeometry args={[0.058, 10, 8]} />
          </mesh>
          <mesh ref={cheekR} position={[0.24, -0.14, 0.258]} scale={[1, 0.7, 0.4]} material={materials.cheek}>
            <sphereGeometry args={[0.058, 10, 8]} />
          </mesh>

          {/* 라면의 김이 얼굴에 서린다: 눈앞이 뿌옇게 흐려졌다 맑아진다 */}
          <mesh ref={fog} position={[0, -0.05, 0.372]} scale={[1.75, 0.8, 1]} visible={false}>
            <circleGeometry args={[0.15, 18]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0} depthWrite={false} />
          </mesh>

          {/* 산타의 흰 수염 */}
          {look.beard && (
            <mesh position={[0, -0.24, 0.2]} scale={[1.2, 0.85, 0.7]} material={materials.fluff}>
              <sphereGeometry args={[0.2, 12, 10]} />
            </mesh>
          )}
          {/* 털모자: 반구 + 털 테두리 + 방울 */}
          <mesh position={[0, 0.13, -0.02]} scale={[1.04, 1, 1]} material={materials.hat}>
            <sphereGeometry args={[0.385, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          </mesh>
          <mesh position={[0, 0.15, -0.02]} rotation-x={Math.PI / 2} scale={[1.04, 1, 1]} material={materials.fluff}>
            <torusGeometry args={[0.365, 0.075, 10, 24]} />
          </mesh>
          <mesh ref={pom} position={[0, 0.55, -0.02]} material={materials.fluff}>
            <sphereGeometry args={[0.11, 12, 10]} />
          </mesh>
          {/* 모자 위에 쌓인 눈 */}
          <mesh ref={hatSnow} position={[0, 0.39, -0.02]} visible={false} material={materials.snow}>
            <sphereGeometry args={[0.27, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          </mesh>
        </group>
      </group>
    </group>
  )
}
