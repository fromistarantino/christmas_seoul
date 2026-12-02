/**
 * 대형 크리스마스 트리: 이 공간의 상징.
 * 여러 층으로 쌓은 나무에 색색 전구, 반짝이는 장식 구슬, 금빛 띠, 꼭대기의 큰 별, 밑동의 선물 상자가 달려 있다.
 * 전부 코드로 만든 도형이다. 나중에 트리 모델 파일을 구하면 이 부품만 바꿔 끼우면 된다.
 */
import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AdditiveBlending,
  Color,
  MeshStandardMaterial,
  Object3D,
  type InstancedMesh,
  type Mesh,
  type MeshBasicMaterial,
} from 'three'
import { groundHeight } from '../../world/walkArea'
import { env } from '../env'
import { TREE_HEIGHT, TREE_POSITION, seededRandom } from '../layout'
import { addSnow } from '../snowMaterial'
import { createPoolTexture } from '../textures'
import { GlowPoints, type GlowPoint } from './GlowPoints'

/** 나무를 이루는 층의 수 */
const TIER_COUNT = 7

/** 높이 비율 f(0 = 맨 아래 가지, 1 = 꼭대기)에서의 나무 반지름 */
function radiusAt(f: number, height: number): number {
  return height * 0.3 * (1 - f) + 0.12
}

const BULB_COLORS: [number, number, number][] = [
  [1.0, 0.82, 0.52], // 따뜻한 흰색
  [1.0, 0.82, 0.52],
  [1.0, 0.82, 0.52],
  [1.0, 0.62, 0.25], // 금색
  [1.0, 0.25, 0.2], // 빨강
  [0.45, 0.9, 0.55], // 초록
  [0.5, 0.72, 1.0], // 하늘색
]

const ORNAMENT_COLORS = ['#d8343a', '#e9b23c', '#f0ece2', '#3f7fd0', '#c9457e', '#e07a2d']
const PRESENT_COLORS = ['#c8343a', '#2f8f6b', '#e9b23c', '#3f6fd0', '#f0ece2', '#b0528f']

export function ChristmasTree() {
  const [x, z] = TREE_POSITION
  const H = TREE_HEIGHT
  const trunkTop = H * 0.1
  const ornaments = useRef<InstancedMesh>(null)
  const presents = useRef<InstancedMesh>(null)
  const ribbons = useRef<InstancedMesh>(null)
  const star = useRef<Mesh>(null)
  const starMaterial = useRef<MeshBasicMaterial>(null)
  const pool = useRef<MeshBasicMaterial>(null)
  const poolTexture = useMemo(createPoolTexture, [])

  const leaves = useMemo(() => {
    const material = new MeshStandardMaterial({
      color: '#1d5a40',
      emissive: '#3b7a4c',
      emissiveIntensity: 0,
      roughness: 1,
      flatShading: true,
    })
    addSnow(material)
    return material
  }, [])
  const ornamentMaterial = useMemo(
    () => new MeshStandardMaterial({ roughness: 0.25, metalness: 0.6, emissive: '#ffffff', emissiveIntensity: 0 }),
    [],
  )

  // 층: 아래로 갈수록 넓고, 서로 조금씩 겹친다.
  const tiers = useMemo(() => {
    const list: { y: number; height: number; radius: number }[] = []
    for (let i = 0; i < TIER_COUNT; i++) {
      const f = i / TIER_COUNT
      const tierHeight = (H - trunkTop) / TIER_COUNT * 1.9
      list.push({
        y: trunkTop + (H - trunkTop) * f + tierHeight / 2,
        height: tierHeight,
        radius: radiusAt(f, H) * 1.12,
      })
    }
    return list
  }, [H, trunkTop])

  const { bulbs, glows, ornamentSpots } = useMemo(() => {
    const rand = seededRandom(2412)
    const bulbs: GlowPoint[] = []
    // 전구 줄: 나선으로 여러 바퀴 감는다.
    const count = 620
    for (let i = 0; i < count; i++) {
      const f = i / count
      const radius = radiusAt(f, H) * 1.02
      const angle = f * Math.PI * 2 * 13 + rand() * 0.35
      bulbs.push({
        position: [
          Math.cos(angle) * radius,
          trunkTop + (H - trunkTop) * f + (rand() - 0.5) * 0.35,
          Math.sin(angle) * radius,
        ],
        color: BULB_COLORS[Math.floor(rand() * BULB_COLORS.length)],
        size: 0.55 + rand() * 0.35,
        order: 0.1 + f * 0.45 + rand() * 0.1, // 아래에서 위로 켜진다
      })
    }
    // 금빛 띠: 전구와 반대 방향으로 감기는 촘촘한 작은 불빛
    for (let i = 0; i < 520; i++) {
      const f = i / 520
      const radius = radiusAt(f, H) * 1.05
      const angle = -f * Math.PI * 2 * 6 + 1.3
      bulbs.push({
        position: [Math.cos(angle) * radius, trunkTop + (H - trunkTop) * f, Math.sin(angle) * radius],
        color: [1.0, 0.72, 0.3],
        size: 0.3,
        order: 0.2 + f * 0.4,
      })
    }
    // 장식 구슬 자리
    const ornamentSpots: { position: [number, number, number]; scale: number; color: string }[] = []
    for (let i = 0; i < 210; i++) {
      const f = Math.pow(rand(), 0.8) * 0.94
      const radius = radiusAt(f, H) * 1.0
      const angle = rand() * Math.PI * 2
      ornamentSpots.push({
        position: [Math.cos(angle) * radius, trunkTop + (H - trunkTop) * f - 0.15, Math.sin(angle) * radius],
        scale: 0.16 + rand() * 0.14,
        color: ORNAMENT_COLORS[Math.floor(rand() * ORNAMENT_COLORS.length)],
      })
    }
    // 별의 빛 번짐과, 나무 전체를 감싸는 은은한 빛
    const glows: GlowPoint[] = [
      { position: [0, H + 0.9, 0], color: [1.0, 0.86, 0.5], size: 13, order: 0.75 },
      { position: [0, H * 0.55, 0], color: [1.0, 0.72, 0.42], size: 42, order: 0.4 },
      { position: [0, H * 0.2, 0], color: [1.0, 0.7, 0.4], size: 26, order: 0.3 },
    ]
    return { bulbs, glows, ornamentSpots }
  }, [H, trunkTop])

  // 선물 상자: 밑동 둘레에 흩어 놓는다.
  const presentSpots = useMemo(() => {
    const rand = seededRandom(77)
    const list: { position: [number, number, number]; size: [number, number, number]; turn: number; color: string }[] = []
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2 + rand() * 0.3
      const distance = H * 0.2 + rand() * 1.6
      const w = 0.5 + rand() * 0.7
      const h = 0.4 + rand() * 0.6
      list.push({
        position: [Math.cos(angle) * distance, h / 2, Math.sin(angle) * distance],
        size: [w, h, 0.5 + rand() * 0.6],
        turn: rand() * Math.PI,
        color: PRESENT_COLORS[Math.floor(rand() * PRESENT_COLORS.length)],
      })
    }
    return list
  }, [H])

  useLayoutEffect(() => {
    const dummy = new Object3D()
    const color = new Color()
    ornamentSpots.forEach((spot, i) => {
      dummy.position.set(...spot.position)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.setScalar(spot.scale)
      dummy.updateMatrix()
      ornaments.current!.setMatrixAt(i, dummy.matrix)
      ornaments.current!.setColorAt(i, color.set(spot.color))
    })
    ornaments.current!.instanceMatrix.needsUpdate = true
    ornaments.current!.instanceColor!.needsUpdate = true

    presentSpots.forEach((spot, i) => {
      dummy.position.set(...spot.position)
      dummy.rotation.set(0, spot.turn, 0)
      dummy.scale.set(...spot.size)
      dummy.updateMatrix()
      presents.current!.setMatrixAt(i, dummy.matrix)
      presents.current!.setColorAt(i, color.set(spot.color))
      // 리본: 상자를 한 바퀴 두른 얇은 띠
      dummy.scale.set(spot.size[0] * 1.03, spot.size[1] * 1.03, spot.size[2] * 0.18)
      dummy.updateMatrix()
      ribbons.current!.setMatrixAt(i, dummy.matrix)
    })
    presents.current!.instanceMatrix.needsUpdate = true
    presents.current!.instanceColor!.needsUpdate = true
    ribbons.current!.instanceMatrix.needsUpdate = true
  }, [ornamentSpots, presentSpots])

  useFrame((state) => {
    const on = env.lampLevel
    // 밤에 나무가 검은 덩어리로 보이지 않게, 전구 빛을 받은 것처럼 살짝 빛나게 한다.
    leaves.emissiveIntensity = on * 0.45
    // 장식 구슬은 제 색으로 은은하게 빛난다.
    ornamentMaterial.emissiveIntensity = on * 0.35
    if (starMaterial.current) starMaterial.current.color.setRGB(1.0, 0.82, 0.42).multiplyScalar(0.6 + on * 4.5)
    // 별은 천천히 돌면서 숨 쉬듯 커졌다 작아진다.
    if (star.current) {
      star.current.rotation.y = state.clock.elapsedTime * 0.4
      star.current.scale.setScalar(1 + Math.sin(state.clock.elapsedTime * 2.1) * 0.06)
    }
    if (pool.current) {
      pool.current.color.setRGB(1.0, 0.72, 0.44).multiplyScalar(on * 0.75)
      pool.current.visible = on > 0.001
    }
  })

  return (
    <group position={[x, groundHeight(x, z), z]}>
      {/* 줄기 */}
      <mesh position={[0, trunkTop / 2 + 0.2, 0]} castShadow>
        <cylinderGeometry args={[H * 0.03, H * 0.04, trunkTop + 0.4, 10]} />
        <meshStandardMaterial color="#4a3426" roughness={1} />
      </mesh>

      {/* 잎: 일곱 층이 하나의 재질을 같이 쓴다 */}
      {tiers.map((tier, i) => (
        <mesh key={i} position={[0, tier.y, 0]} material={leaves} castShadow receiveShadow>
          <coneGeometry args={[tier.radius, tier.height, 14]} />
        </mesh>
      ))}

      {/* 장식 구슬 */}
      <instancedMesh ref={ornaments} args={[undefined, undefined, ornamentSpots.length]} material={ornamentMaterial}>
        <sphereGeometry args={[1, 12, 10]} />
      </instancedMesh>

      {/* 선물 상자와 리본 */}
      <instancedMesh ref={presents} args={[undefined, undefined, presentSpots.length]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={ribbons} args={[undefined, undefined, presentSpots.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#f4e2a0" roughness={0.5} />
      </instancedMesh>

      {/* 꼭대기의 별: 뾰족한 도형 둘을 엇갈려 겹쳤다 */}
      <group position={[0, H + 0.9, 0]}>
        <mesh ref={star}>
          <octahedronGeometry args={[1.15, 0]} />
          <meshBasicMaterial ref={starMaterial} />
        </mesh>
        <mesh rotation={[0, Math.PI / 4, Math.PI / 4]} scale={0.8}>
          <octahedronGeometry args={[1.15, 0]} />
          <meshBasicMaterial color={[2.2, 1.8, 0.9]} />
        </mesh>
      </group>

      {/* 바닥에 떨어지는 빛 */}
      <mesh position={[0, 0.1, 0]} rotation-x={-Math.PI / 2} renderOrder={2}>
        <planeGeometry args={[H * 3.4, H * 3.4]} />
        <meshBasicMaterial
          ref={pool}
          map={poolTexture}
          blending={AdditiveBlending}
          transparent
          depthWrite={false}
          fog={false}
          polygonOffset
          polygonOffsetFactor={-4}
        />
      </mesh>

      <GlowPoints points={bulbs} intensity={1.8} twinkle={0.6} core={0.45} snowSpread={1.0} />
      <GlowPoints points={glows} intensity={0.32} twinkle={0.1} core={0.08} snowSpread={0.5} />
    </group>
  )
}
