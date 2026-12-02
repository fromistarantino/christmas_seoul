/**
 * 캐릭터: 둥근 몸 + 큰 머리의 2등신. 목도리와 털모자를 썼다.
 * 전부 공, 도넛 같은 단순한 도형으로 만든다.
 *
 * 움직임(걷기, 대기)은 바깥에서 넘겨준 motion 값을 읽어 표현한다.
 * 같은 부품을 내 캐릭터와 NPC가 함께 쓴다.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, MathUtils, MeshStandardMaterial, type Group, type Mesh } from 'three'
import { env } from '../scene/env'
import { addSnow } from '../scene/snowMaterial'
import { GESTURE_SECONDS, type CharacterLook, type GestureType } from '../world/characters'

/** 캐릭터가 지금 어떻게 움직이고 있는지. 이 값을 바꾸면 모습이 따라온다. */
export interface CharacterMotion {
  /** 걷는 정도 (0 = 서 있음, 1 = 걷는 중) */
  walk: number
  /** 걸음 박자. 한 걸음에 파이(약 3.14)만큼 늘어난다. */
  stride: number
  /** 지금 하고 있는 몸짓 (없으면 null) */
  gesture: GestureType | null
  /** 몸짓을 시작한 뒤 지난 시간(초) */
  gestureTime: number
}

export function createMotion(): CharacterMotion {
  return { walk: 0, stride: 0, gesture: null, gestureTime: 0 }
}

/** 몸짓이 부드럽게 시작하고 끝나도록 하는 세기 (0 → 1 → 0) */
function gestureStrength(time: number, duration: number): number {
  return MathUtils.smoothstep(time, 0, 0.25) * (1 - MathUtils.smoothstep(time, duration - 0.3, duration))
}

const COAT = '#c99f76' // 외투
const SKIN = '#ffe1c6' // 얼굴
const FLUFF = '#fbf8f2' // 모자의 털
const BOOTS = '#5a3d2e' // 신발
const FACE = '#3a2a25' // 눈

interface CharacterProps {
  look: CharacterLook
  motion: CharacterMotion
}

export function Character({ look, motion }: CharacterProps) {
  const root = useRef<Group>(null)
  const upper = useRef<Group>(null)
  const head = useRef<Group>(null)
  const footL = useRef<Mesh>(null)
  const footR = useRef<Mesh>(null)
  const handL = useRef<Mesh>(null)
  const handR = useRef<Mesh>(null)

  // 재질: 밤에도 캐릭터가 묻히지 않게, 주변 조명을 받은 것처럼 제 색으로 살짝 빛나게 한다.
  const materials = useMemo(() => {
    const make = (color: string, roughness = 0.9) => {
      const material = new MeshStandardMaterial({ color, roughness, emissive: new Color(color), emissiveIntensity: 0 })
      // 눈은 쌓이지 않고, 가로등과 트리의 따뜻한 빛은 조금 넉넉히 받는다.
      addSnow(material, { snow: false, warmth: 1.25 })
      return material
    }
    return {
      coat: make(COAT),
      skin: make(SKIN, 0.8),
      fluff: make(FLUFF, 1),
      boots: make(BOOTS),
      face: make(FACE, 0.5),
      cheek: make('#ffb3a6', 1),
      scarf: make(look.scarfColor),
      hat: make(look.hatColor),
    }
  }, [look.scarfColor, look.hatColor])

  useFrame((state) => {
    const t = state.clock.elapsedTime
    const w = motion.walk
    const s = motion.stride

    // 빛이 닿지 않는 어둠 속에서도 형태가 읽히도록 제 색을 아주 조금 남긴다.
    const glow = env.lampLevel * 0.07
    for (const m of Object.values(materials)) m.emissiveIntensity = glow

    // 걸을 때: 한 걸음마다 통통 튄다. 서 있을 때: 숨 쉬듯 살짝 오르내린다.
    const hop = Math.abs(Math.sin(s)) * 0.13 * w
    const breathe = Math.sin(t * 2.2) * 0.012 * (1 - w)
    if (upper.current) {
      upper.current.position.y = hop + breathe
      // 착지할 때 살짝 눌렸다가 튀어 오를 때 늘어난다.
      const squash = 1 + (Math.abs(Math.sin(s)) - 0.5) * 0.09 * w + breathe * 1.5
      upper.current.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash))
      // 걸을 때 몸이 앞으로 살짝 기울고 좌우로 흔들린다.
      upper.current.rotation.x = 0.1 * w
      upper.current.rotation.z = Math.sin(s) * 0.07 * w
    }
    if (head.current) {
      // 머리는 몸과 반대로 살짝 까딱인다.
      head.current.rotation.z = -Math.sin(s) * 0.05 * w + Math.sin(t * 0.9) * 0.02 * (1 - w)
    }

    // 발: 번갈아 들었다 놓는다.
    const stepL = Math.sin(s)
    if (footL.current && footR.current) {
      footL.current.position.y = 0.08 + Math.max(stepL, 0) * 0.13 * w
      footR.current.position.y = 0.08 + Math.max(-stepL, 0) * 0.13 * w
      footL.current.position.z = Math.cos(s) * 0.11 * w
      footR.current.position.z = -Math.cos(s) * 0.11 * w
    }
    // 손: 발과 엇갈려 앞뒤로 흔든다.
    if (handL.current && handR.current) {
      handL.current.position.z = -Math.cos(s) * 0.14 * w
      handR.current.position.z = Math.cos(s) * 0.14 * w
      handL.current.position.y = handR.current.position.y = 0.42 + MathUtils.lerp(breathe, hop * 0.6, w)
      handL.current.position.x = -0.37
      handR.current.position.x = 0.37
    }
    if (head.current) head.current.rotation.x = 0

    // 몸짓: 위에서 잡은 기본 자세 위에 덧입힌다.
    const g = motion.gesture
    if (!g || !upper.current || !head.current || !handL.current || !handR.current) return
    const gt = motion.gestureTime
    const k = gestureStrength(gt, GESTURE_SECONDS[g])

    if (g === 'wave') {
      // 손 흔들기: 오른손을 머리 옆으로 들어 좌우로 흔든다.
      const swing = Math.sin(gt * 13)
      handR.current.position.x = MathUtils.lerp(handR.current.position.x, 0.5 + swing * 0.1, k)
      handR.current.position.y = MathUtils.lerp(handR.current.position.y, 1.12 + Math.abs(swing) * 0.04, k)
      handR.current.position.z = MathUtils.lerp(handR.current.position.z, 0.08, k)
      upper.current.rotation.z += -0.06 * k
      head.current.rotation.z += 0.1 * k
    } else if (g === 'bow') {
      // 인사(꾸벅): 허리와 고개를 숙였다가 든다.
      const dip = Math.sin(MathUtils.clamp(gt / GESTURE_SECONDS.bow, 0, 1) * Math.PI)
      upper.current.rotation.x += dip * 0.38
      head.current.rotation.x = dip * 0.55
      handL.current.position.z += dip * 0.2
      handR.current.position.z += dip * 0.2
      handL.current.position.y -= dip * 0.06
      handR.current.position.y -= dip * 0.06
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
      {/* 발밑의 둥근 그림자: 진짜 그림자 계산 없이 가볍게 흉내 낸다 */}
      <mesh position={[0, 0.03, 0]} rotation-x={-Math.PI / 2} renderOrder={1}>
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

      <group ref={upper}>
        {/* 몸 */}
        <mesh position={[0, 0.4, 0]} scale={[1, 0.95, 0.95]} material={materials.coat}>
          <sphereGeometry args={[0.33, 20, 16]} />
        </mesh>

        {/* 목도리: 목에 두른 도넛과 앞으로 늘어진 끝자락 */}
        <mesh position={[0, 0.66, 0]} rotation-x={Math.PI / 2} material={materials.scarf}>
          <torusGeometry args={[0.2, 0.085, 10, 20]} />
        </mesh>
        <mesh position={[0.13, 0.5, 0.26]} rotation={[0.25, 0, -0.15]} material={materials.scarf}>
          <boxGeometry args={[0.13, 0.3, 0.06]} />
        </mesh>

        <group ref={head} position={[0, 0.98, 0]}>
          {/* 머리 */}
          <mesh material={materials.skin}>
            <sphereGeometry args={[0.36, 24, 18]} />
          </mesh>
          {/* 눈 */}
          <mesh position={[-0.13, 0.0, 0.325]} scale={[1, 1.25, 0.6]} material={materials.face}>
            <sphereGeometry args={[0.038, 10, 8]} />
          </mesh>
          <mesh position={[0.13, 0.0, 0.325]} scale={[1, 1.25, 0.6]} material={materials.face}>
            <sphereGeometry args={[0.038, 10, 8]} />
          </mesh>
          {/* 발그레한 볼 */}
          <mesh position={[-0.22, -0.09, 0.27]} scale={[1, 0.7, 0.4]} material={materials.cheek}>
            <sphereGeometry args={[0.055, 10, 8]} />
          </mesh>
          <mesh position={[0.22, -0.09, 0.27]} scale={[1, 0.7, 0.4]} material={materials.cheek}>
            <sphereGeometry args={[0.055, 10, 8]} />
          </mesh>

          {/* 털모자: 반구 + 털 테두리 + 방울 */}
          <mesh position={[0, 0.13, -0.02]} material={materials.hat}>
            <sphereGeometry args={[0.385, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          </mesh>
          <mesh position={[0, 0.15, -0.02]} rotation-x={Math.PI / 2} material={materials.fluff}>
            <torusGeometry args={[0.365, 0.075, 10, 24]} />
          </mesh>
          <mesh position={[0, 0.55, -0.02]} material={materials.fluff}>
            <sphereGeometry args={[0.11, 12, 10]} />
          </mesh>
        </group>
      </group>
    </group>
  )
}
