/**
 * 눈썰매 언덕(여의도 맵): 잔디밭에 쌓은 눈 언덕과 썰매.
 *
 * 그리는 것
 *  - 언덕: 맵 묶음의 sledHill.rise(x, z)를 그대로 따라 만든 눈 덩어리. 같은 모양이 걷는 구역 지도에도 덧대져 있어 걸어 올라갈 수 있다.
 *  - 끝의 눈 더미, 꼭대기의 출발 깃발과 "눈썰매" 푯말, 꼭대기에 놓인 썰매 세 대.
 *  - 내려가는 길 양옆의 낮은 말뚝과 세모 깃발, 밤에 켜지는 전구(흰 눈밭에서 흰 언덕의 모양이 읽히게 한다).
 *  - 타고 있는 썰매(RiddenSled: 캐릭터와 같은 묶음 안에 넣는다)와, 눈 더미에 박힌 뒤 잠깐 남는 썰매.
 *
 * 타는 규칙은 world/sled.ts와 player/Player.tsx에 있다.
 */
import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, MathUtils, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, type Group } from 'three'
import { getShown } from '../../world/bikes'
import type { CharacterState } from '../../world/characters'
import { getLeftSleds, LEFT_SLED_SECONDS, SLED, SLED_HEADING, SLED_STARTS, sledSlope } from '../../world/sled'
import { worldNow } from '../../world/time'
import { groundHeight } from '../../world/walkArea'
import { world } from '../../world/worldState'
import { addSnow } from '../snowMaterial'
import { GlowPoints, type GlowPoint } from './GlowPoints'

/** 길 양옆 말뚝 사이의 거리(m)와 말뚝의 높이(m) */
const STAKE_GAP = 6.5
const STAKE_HEIGHT = 1.15
/** 깃발과 전구의 색(빨강, 노랑, 파랑, 초록) */
const FLAG_COLORS = ['#d8453b', '#f0b93a', '#3f7fc4', '#3f9d63']
const BULB_COLORS: [number, number, number][] = [
  [1, 0.4, 0.32],
  [1, 0.8, 0.4],
  [0.5, 0.75, 1],
  [0.5, 0.95, 0.6],
]
/** 눈 더미에 남는 썰매를 그릴 자리의 수 */
const LEFT_SLOTS = 6

function makeMaterial(color: string, roughness: number, snow = false): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color, roughness })
  addSnow(m, { snow, warmth: 1.1 })
  return m
}

// 썰매의 재질은 모든 썰매가 함께 쓴다.
let sledMaterials: { runner: MeshStandardMaterial; deck: MeshStandardMaterial; rope: MeshStandardMaterial } | null = null
function getSledMaterials() {
  sledMaterials ??= { runner: makeMaterial('#c8372f', 0.6), deck: makeMaterial('#b98552', 0.85), rope: makeMaterial('#e9dcc0', 0.9) }
  return sledMaterials
}

/**
 * 썰매 한 대. 앞이 +z이고, 앞에 앉는 사람의 자리가 원점이다(뒤로 길어서 한 명이 더 앉을 수 있다).
 * 나무 널을 댄 빨간 썰매: 날 두 개, 널 네 장, 앞의 가로대와 끈.
 */
export function SledModel() {
  const m = getSledMaterials()
  return (
    <group position={[0, 0, -0.22]}>
      {[-0.2, 0.2].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          {/* 날: 앞이 살짝 들려 있다 */}
          <mesh material={m.runner} position={[0, 0.03, -0.04]} castShadow>
            <boxGeometry args={[0.05, 0.05, 1.22]} />
          </mesh>
          <mesh material={m.runner} position={[0, 0.1, 0.64]} rotation-x={-0.75} castShadow>
            <boxGeometry args={[0.05, 0.05, 0.26]} />
          </mesh>
          {/* 날과 널을 잇는 다리 */}
          {[-0.42, 0.34].map((z) => (
            <mesh key={z} material={m.runner} position={[0, 0.1, z]}>
              <boxGeometry args={[0.04, 0.12, 0.05]} />
            </mesh>
          ))}
        </group>
      ))}
      {/* 앉는 널 */}
      {[-0.15, -0.05, 0.05, 0.15].map((x) => (
        <mesh key={x} material={m.deck} position={[x, 0.175, -0.04]} castShadow>
          <boxGeometry args={[0.085, 0.03, 1.12]} />
        </mesh>
      ))}
      {/* 앞의 가로대와 끄는 끈 */}
      <mesh material={m.runner} position={[0, 0.19, 0.7]}>
        <boxGeometry args={[0.5, 0.045, 0.045]} />
      </mesh>
      <mesh material={m.rope} position={[0, 0.2, 0.55]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.16, 0.012, 5, 12, Math.PI]} />
      </mesh>
    </group>
  )
}

/**
 * 캐릭터가 타고 있는 썰매. 캐릭터와 같은 묶음 안에 넣는다.
 * 앞에 앉은 사람 쪽에서만 그린다(뒤에 탄 사람은 그 썰매에 함께 앉는다). 비탈에서는 비탈을 따라 기운다.
 */
export function RiddenSled({ character }: { character: () => CharacterState | undefined }) {
  const group = useRef<Group>(null)
  const [on, setOn] = useState(false)

  useFrame((_, delta) => {
    const c = character()
    const now = c?.ride === 'sled'
    if (now !== on) setOn(now)
    if (!now || !c || !group.current) return
    const at = getShown(c.id) ?? c
    // 서쪽으로 내려가는 비탈: 앞(+z)이 아래로 기운다.
    const tilt = Math.atan(sledSlope(at.x, at.z))
    group.current.rotation.x = MathUtils.damp(group.current.rotation.x, tilt, 8, Math.min(delta, 0.05))
  })

  if (!on) return null
  return (
    <group ref={group}>
      <SledModel />
    </group>
  )
}

/** 푯말의 글자 그림 */
function signTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 160
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#b8443a'
  ctx.fillRect(0, 0, 512, 160)
  ctx.strokeStyle = '#f4f7fb'
  ctx.lineWidth = 8
  ctx.strokeRect(10, 10, 492, 140)
  ctx.font = "700 84px system-ui, 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif"
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#ffffff'
  ctx.fillText('눈썰매', 256, 86)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

export function SledHill() {
  if (!SLED) return null
  return <Hill />
}

function Hill() {
  const hill = SLED!
  const idle = useRef<(Group | null)[]>([])
  const left = useRef<(Group | null)[]>([])

  const materials = useMemo(
    () => ({
      flags: FLAG_COLORS.map((color) => makeMaterial(color, 0.7)),
      snow: makeMaterial('#f1f5fa', 1),
      post: makeMaterial('#4a4038', 0.8, true),
      flag: makeMaterial('#c8372f', 0.7),
      sign: new MeshBasicMaterial({ map: signTexture() }),
    }),
    [],
  )

  // 언덕: 격자의 높이를 rise()로 올린다. 가장자리(높이 0)는 땅속으로 조금 묻어 이음매가 보이지 않게 한다.
  const geometry = useMemo(() => {
    const west = hill.footX - 1.5
    const east = hill.topEast + 13.5
    const north = hill.z - hill.halfWidth - 1
    const south = hill.z + hill.halfWidth + 1
    const g = new PlaneGeometry(east - west, south - north, Math.round((east - west) / 0.5), Math.round((south - north) / 0.5))
    g.rotateX(-Math.PI / 2)
    g.translate((west + east) / 2, 0, (north + south) / 2)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const rise = hill.rise(p.getX(i), p.getZ(i))
      // 눈을 쌓은 언덕이라 겉이 아주 조금 울퉁불퉁하다.
      const bump = rise > 0.3 ? Math.sin(p.getX(i) * 1.7 + p.getZ(i) * 0.9) * Math.sin(p.getZ(i) * 1.3) * 0.025 : 0
      p.setY(i, hill.groundY + (rise > 0.005 ? rise + 0.03 + bump : -0.12))
    }
    g.computeVertexNormals()
    return g
  }, [hill])

  // 길 양옆의 말뚝: 꼭대기에서 눈 더미 앞까지. 말뚝마다 세모 깃발과 전구가 하나씩 달린다.
  const stakes = useMemo(() => {
    const list: { x: number; y: number; z: number; side: number; color: number }[] = []
    const bulbs: GlowPoint[] = []
    const from = hill.topEast - 0.5
    const count = Math.round((from - (hill.pileX + 3)) / STAKE_GAP)
    for (let i = 0; i <= count; i++) {
      const x = from - ((from - (hill.pileX + 3)) * i) / count
      for (const side of [-1, 1]) {
        const z = hill.z + side * 6.1
        const y = hill.groundY + hill.rise(x, z)
        const color = (i + (side > 0 ? 2 : 0)) % FLAG_COLORS.length
        list.push({ x, y, z, side, color })
        bulbs.push({ position: [x, y + STAKE_HEIGHT + 0.08, z], color: BULB_COLORS[color], size: 0.55, order: (i % 7) / 7 })
      }
    }
    return { list, bulbs }
  }, [hill])

  // 눈 더미: 크고 작은 눈덩이를 겹쳐 놓았다.
  const pile = useMemo(() => {
    const lumps: { x: number; z: number; r: number; h: number }[] = []
    for (let i = 0; i < 11; i++) {
      const z = hill.z + (i - 5) * 1.15
      const r = 1.5 + Math.sin(i * 2.3) * 0.3
      lumps.push({ x: hill.pileX - 0.9 + Math.sin(i * 1.7) * 0.35, z, r, h: 0.62 + Math.sin(i * 3.1 + 1) * 0.12 })
      lumps.push({ x: hill.pileX + 0.5 + Math.sin(i * 2.9) * 0.3, z: z + 0.5, r: r * 0.7, h: 0.42 })
    }
    return lumps
  }, [hill])

  useFrame(() => {
    const now = worldNow()
    // 꼭대기의 썰매: 누가 앉아 있으면 그 썰매는 캐릭터 쪽에서 그리므로 숨긴다.
    const sitting = world.getCharacters().filter((c) => c.ride === 'sled')
    SLED_STARTS.forEach((start, i) => {
      const group = idle.current[i]
      if (group) group.visible = !sitting.some((c) => Math.hypot(c.x - start.x, c.z - start.z) < 0.9)
    })
    // 눈 더미에 박힌 썰매: 잠깐 남아 있다가 작아지며 사라진다(꼭대기로 돌아간다).
    const sleds = getLeftSleds(now)
    for (let i = 0; i < LEFT_SLOTS; i++) {
      const group = left.current[i]
      if (!group) continue
      const sled = sleds[sleds.length - 1 - i]
      if (!sled) {
        group.visible = false
        continue
      }
      const f = MathUtils.clamp((now - sled.leftAtMs) / (LEFT_SLED_SECONDS * 1000), 0, 1)
      const size = 1 - MathUtils.smoothstep(f, 0.7, 1)
      group.visible = size > 0.01
      group.scale.setScalar(size)
      group.position.set(sled.x, groundHeight(sled.x, sled.z) + 0.05, sled.z)
      // 앞이 눈에 박혀 살짝 들린 채로 남는다.
      group.rotation.set(-0.22, sled.heading, 0.1, 'YXZ')
    }
  })

  const topY = hill.groundY + hill.height
  const gateX = hill.topWest + 0.3
  return (
    <group>
      <mesh geometry={geometry} material={materials.snow} receiveShadow />

      {/* 끝의 눈 더미 */}
      {pile.map((lump, i) => (
        <mesh key={i} material={materials.snow} position={[lump.x, hill.groundY, lump.z]} scale={[lump.r, lump.h, lump.r * 0.9]} receiveShadow>
          <sphereGeometry args={[1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
      ))}

      {/* 길 양옆의 말뚝과 세모 깃발, 밤의 전구 */}
      {stakes.list.map((stake, i) => (
        <group key={i} position={[stake.x, stake.y, stake.z]}>
          <mesh material={materials.post} position={[0, STAKE_HEIGHT / 2, 0]}>
            <cylinderGeometry args={[0.03, 0.035, STAKE_HEIGHT, 5]} />
          </mesh>
          <mesh material={materials.flags[stake.color]} position={[-0.2, STAKE_HEIGHT - 0.22, 0]} rotation-z={Math.PI / 2}>
            <coneGeometry args={[0.16, 0.4, 3, 1]} />
          </mesh>
        </group>
      ))}
      <GlowPoints points={stakes.bulbs} intensity={1.2} twinkle={0.2} breathe={0.25} core={0.42} snowSpread={0.8} />

      {/* 출발하는 곳의 깃발 두 개 */}
      {[-1, 1].map((side) => (
        <group key={side} position={[gateX, topY, hill.z + side * 5.4]}>
          <mesh material={materials.post} position={[0, 1.1, 0]} castShadow>
            <cylinderGeometry args={[0.04, 0.05, 2.2, 6]} />
          </mesh>
          <mesh material={materials.flag} position={[-0.3, 1.95, 0]} castShadow>
            <boxGeometry args={[0.6, 0.36, 0.02]} />
          </mesh>
        </group>
      ))}

      {/* 푯말: 걸어 올라가는 길(동쪽)의 아래에 선다 */}
      <group position={[hill.topEast + 12.6, hill.groundY, hill.z - 6.6]} rotation-y={Math.PI / 2}>
        {[-0.85, 0.85].map((x) => (
          <mesh key={x} material={materials.post} position={[x, 0.9, 0]} castShadow>
            <boxGeometry args={[0.09, 1.8, 0.09]} />
          </mesh>
        ))}
        <mesh material={materials.sign} position={[0, 1.55, 0.05]}>
          <planeGeometry args={[1.9, 0.6]} />
        </mesh>
        <mesh material={materials.post} position={[0, 1.55, 0]}>
          <boxGeometry args={[2, 0.7, 0.06]} />
        </mesh>
      </group>

      {/* 꼭대기에 놓인 썰매 */}
      {SLED_STARTS.map((start, i) => (
        <group
          key={i}
          ref={(g) => {
            idle.current[i] = g
          }}
          position={[start.x, topY + 0.03, start.z]}
          rotation-y={SLED_HEADING}
        >
          <SledModel />
        </group>
      ))}

      {/* 눈 더미에 박힌 썰매 */}
      {Array.from({ length: LEFT_SLOTS }, (_, i) => (
        <group
          key={i}
          ref={(g) => {
            left.current[i] = g
          }}
          visible={false}
        >
          <SledModel />
        </group>
      ))}
    </group>
  )
}
