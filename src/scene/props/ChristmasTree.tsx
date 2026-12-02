/**
 * 대형 크리스마스 트리: 원뿔을 쌓은 나무, 색색 전구, 꼭대기의 별.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, MeshStandardMaterial, type MeshBasicMaterial } from 'three'
import { groundHeight } from '../../world/walkArea'
import { env } from '../env'
import { TREE_HEIGHT, TREE_POSITION, seededRandom } from '../layout'
import { createPoolTexture } from '../textures'
import { GlowPoints, type GlowPoint } from './GlowPoints'

/** 나무를 이루는 원뿔 층: [바닥 높이 비율, 높이 비율, 반지름 비율] */
const TIERS: [number, number, number][] = [
  [0.1, 0.42, 0.36],
  [0.3, 0.38, 0.29],
  [0.5, 0.32, 0.22],
  [0.68, 0.3, 0.15],
]

const BULB_COLORS: [number, number, number][] = [
  [1.0, 0.8, 0.5], // 따뜻한 흰색
  [1.0, 0.8, 0.5],
  [1.0, 0.62, 0.25], // 금색
  [1.0, 0.25, 0.2], // 빨강
  [0.45, 0.9, 0.55], // 초록
  [0.5, 0.7, 1.0], // 하늘색
]

export function ChristmasTree() {
  const [x, z] = TREE_POSITION
  const H = TREE_HEIGHT
  const leaves = useMemo(
    () =>
      new MeshStandardMaterial({
        color: '#1f5140',
        emissive: '#3b7a4c',
        emissiveIntensity: 0,
        roughness: 1,
        flatShading: true,
      }),
    [],
  )
  const star = useRef<MeshBasicMaterial>(null)
  const pool = useRef<MeshBasicMaterial>(null)
  const poolTexture = useMemo(createPoolTexture, [])

  const { bulbs, starGlow } = useMemo(() => {
    const rand = seededRandom(2412)
    const bulbs: GlowPoint[] = []
    // 나무 겉면을 따라 나선으로 전구를 두른다.
    const count = 260
    for (let i = 0; i < count; i++) {
      const f = i / count // 0 = 아래, 1 = 위
      const y = H * (0.13 + f * 0.8)
      const radius = H * 0.36 * (1 - f) * 0.92 + 0.15
      const angle = f * Math.PI * 2 * 9 + rand() * 0.5
      bulbs.push({
        position: [Math.cos(angle) * radius, y + (rand() - 0.5) * 0.4, Math.sin(angle) * radius],
        color: BULB_COLORS[Math.floor(rand() * BULB_COLORS.length)],
        size: 0.6 + rand() * 0.3,
        order: 0.15 + f * 0.5 + rand() * 0.1, // 아래에서 위로 켜진다
      })
    }
    // 별의 빛 번짐과, 나무 전체를 감싸는 은은한 빛
    const starGlow: GlowPoint[] = [
      { position: [0, H + 0.5, 0], color: [1.0, 0.85, 0.5], size: 7, order: 0.8 },
      { position: [0, H * 0.5, 0], color: [1.0, 0.7, 0.4], size: 30, order: 0.5 },
    ]
    return { bulbs, starGlow }
  }, [H])

  useFrame(() => {
    const on = env.lampLevel
    // 밤에 나무가 검은 덩어리로 보이지 않게, 전구 빛을 받은 것처럼 살짝 빛나게 한다.
    leaves.emissiveIntensity = on * 0.35
    if (star.current) star.current.color.setRGB(1.0, 0.8, 0.4).multiplyScalar(0.5 + on * 3.5)
    if (pool.current) {
      pool.current.color.setRGB(1.0, 0.7, 0.42).multiplyScalar(on * 0.5)
      pool.current.visible = on > 0.001
    }
  })

  return (
    <group position={[x, groundHeight(x, z), z]}>
      {/* 줄기 */}
      <mesh position={[0, H * 0.07, 0]} castShadow>
        <cylinderGeometry args={[H * 0.035, H * 0.045, H * 0.14, 10]} />
        <meshStandardMaterial color="#4a3426" roughness={1} />
      </mesh>

      {/* 잎: 원뿔 네 층이 하나의 재질을 같이 쓴다 */}
      {TIERS.map(([base, height, radius], i) => (
        <mesh
          key={i}
          position={[0, H * (base + height / 2), 0]}
          material={leaves}
          castShadow
          receiveShadow
        >
          <coneGeometry args={[H * radius, H * height, 12]} />
        </mesh>
      ))}

      {/* 꼭대기의 별 */}
      <mesh position={[0, H + 0.5, 0]} rotation={[0, 0.4, 0]}>
        <octahedronGeometry args={[0.75, 0]} />
        <meshBasicMaterial ref={star} />
      </mesh>

      {/* 바닥에 떨어지는 빛 */}
      <mesh position={[0, 0.08, 0]} rotation-x={-Math.PI / 2} renderOrder={2}>
        <planeGeometry args={[H * 3, H * 3]} />
        <meshBasicMaterial
          ref={pool}
          map={poolTexture}
          blending={AdditiveBlending}
          transparent
          depthWrite={false}
          fog={false}
        />
      </mesh>

      <GlowPoints points={bulbs} intensity={1.7} twinkle={0.6} core={0.45} snowSpread={1.0} />
      <GlowPoints points={starGlow} intensity={0.3} twinkle={0.1} core={0.1} snowSpread={0.5} />
    </group>
  )
}
