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

export interface CharacterLook {
  scarfColor: string
  hatColor: string
}

/** 캐릭터가 지금 어떻게 움직이고 있는지. 이 값을 바꾸면 모습이 따라온다. */
export interface CharacterMotion {
  /** 걷는 정도 (0 = 서 있음, 1 = 걷는 중) */
  walk: number
  /** 걸음 박자. 한 걸음에 파이(약 3.14)만큼 늘어난다. */
  stride: number
}

export function createMotion(): CharacterMotion {
  return { walk: 0, stride: 0 }
}

/** 목도리와 모자에 쓰는 색 */
export const OUTFIT_COLORS = [
  '#d9534f', // 빨강
  '#2f8f6b', // 초록
  '#e8b23a', // 겨자색
  '#4477c4', // 파랑
  '#f4f1ea', // 흰색
  '#d86a9a', // 분홍
  '#8257c2', // 보라
  '#ef8a3c', // 주황
]

/** 목도리와 모자 색을 무작위로 고른다. 둘은 서로 다른 색이 된다. */
export function randomLook(random: () => number = Math.random): CharacterLook {
  const scarf = Math.floor(random() * OUTFIT_COLORS.length)
  let hat = Math.floor(random() * (OUTFIT_COLORS.length - 1))
  if (hat >= scarf) hat++
  return { scarfColor: OUTFIT_COLORS[scarf], hatColor: OUTFIT_COLORS[hat] }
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
    const make = (color: string, roughness = 0.9) =>
      new MeshStandardMaterial({ color, roughness, emissive: new Color(color), emissiveIntensity: 0 })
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

    const glow = env.lampLevel * 0.22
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
    }
  })

  return (
    // 캐릭터는 +z 방향을 바라본다. 기준점은 발밑이다.
    <group ref={root}>
      {/* 발 */}
      <mesh ref={footL} position={[-0.15, 0.08, 0]} scale={[1, 0.7, 1.3]} material={materials.boots} castShadow>
        <sphereGeometry args={[0.11, 12, 10]} />
      </mesh>
      <mesh ref={footR} position={[0.15, 0.08, 0]} scale={[1, 0.7, 1.3]} material={materials.boots} castShadow>
        <sphereGeometry args={[0.11, 12, 10]} />
      </mesh>

      {/* 손 (벙어리장갑) */}
      <mesh ref={handL} position={[-0.37, 0.42, 0]} material={materials.hat} castShadow>
        <sphereGeometry args={[0.09, 12, 10]} />
      </mesh>
      <mesh ref={handR} position={[0.37, 0.42, 0]} material={materials.hat} castShadow>
        <sphereGeometry args={[0.09, 12, 10]} />
      </mesh>

      <group ref={upper}>
        {/* 몸 */}
        <mesh position={[0, 0.4, 0]} scale={[1, 0.95, 0.95]} material={materials.coat} castShadow>
          <sphereGeometry args={[0.33, 20, 16]} />
        </mesh>

        {/* 목도리: 목에 두른 도넛과 앞으로 늘어진 끝자락 */}
        <mesh position={[0, 0.66, 0]} rotation-x={Math.PI / 2} material={materials.scarf} castShadow>
          <torusGeometry args={[0.2, 0.085, 10, 20]} />
        </mesh>
        <mesh position={[0.13, 0.5, 0.26]} rotation={[0.25, 0, -0.15]} material={materials.scarf} castShadow>
          <boxGeometry args={[0.13, 0.3, 0.06]} />
        </mesh>

        <group ref={head} position={[0, 0.98, 0]}>
          {/* 머리 */}
          <mesh material={materials.skin} castShadow>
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
          <mesh position={[0, 0.13, -0.02]} material={materials.hat} castShadow>
            <sphereGeometry args={[0.385, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          </mesh>
          <mesh position={[0, 0.15, -0.02]} rotation-x={Math.PI / 2} material={materials.fluff} castShadow>
            <torusGeometry args={[0.365, 0.075, 10, 24]} />
          </mesh>
          <mesh position={[0, 0.55, -0.02]} material={materials.fluff} castShadow>
            <sphereGeometry args={[0.11, 12, 10]} />
          </mesh>
        </group>
      </group>
    </group>
  )
}
