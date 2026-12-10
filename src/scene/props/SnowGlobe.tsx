/**
 * 길가의 스노우볼: 돌 받침 위에 놓인 작은 유리 공.
 *
 * 눈에 잘 띄지 않게 작고 어둡게 놓여 있다가, 가까이 가면 안쪽이 은은하게 빛난다.
 * 스페이스를 누르면 유리 안을 들여다보는 화면이 열린다(world/snowGlobe.ts, ui/SnowGlobeView.tsx).
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, MeshStandardMaterial } from 'three'
import { SNOW_GLOBE } from '../../world/places'
import { viewPoint } from '../../world/viewPoint'
import { groundHeight } from '../../world/walkArea'
import { env } from '../env'
import { addSnow } from '../snowMaterial'
import { requestSpot } from '../warmLight'
import { GlowPoints, type GlowPoint } from './GlowPoints'

/** 이 거리(m) 안으로 다가오면 빛나기 시작한다 */
const GLOW_WITHIN = 7
const GLOW = new Color('#ffe6b8')
const GLOW_POINTS: GlowPoint[] = [{ position: [0, 1.08, 0], color: [1.0, 0.9, 0.7], size: 1.25, order: 0, phase: 0.2 }]

function Globe({ x, z }: { x: number; z: number }) {
  const y = groundHeight(x, z)
  const near = useRef(0)
  const made = useMemo(() => {
    const stone = new MeshStandardMaterial({ color: '#9a9690', roughness: 0.9 })
    addSnow(stone, { snowAmount: 1 })
    const wood = new MeshStandardMaterial({ color: '#6e3f2c', roughness: 0.7 })
    addSnow(wood, { snow: false })
    const glass = new MeshStandardMaterial({
      color: '#dcefff',
      roughness: 0.05,
      transparent: true,
      opacity: 0.3,
      emissive: GLOW.clone(),
      emissiveIntensity: 0,
    })
    addSnow(glass, { snow: false, rim: 0.9 })
    const snow = new MeshStandardMaterial({ color: '#f6f9fc', roughness: 0.95, emissive: GLOW.clone(), emissiveIntensity: 0 })
    addSnow(snow, { snow: false })
    const tree = new MeshStandardMaterial({ color: '#2f6a4c', roughness: 0.8, emissive: new Color('#2f6a4c'), emissiveIntensity: 0 })
    addSnow(tree, { snow: false })
    return { stone, wood, glass, snow, tree }
  }, [])

  useFrame((_, delta) => {
    const target = Math.hypot(viewPoint.x - x, viewPoint.z - z) < GLOW_WITHIN ? 1 : 0
    near.current += (target - near.current) * Math.min(delta * 1.6, 1)
    const glow = near.current
    made.glass.emissiveIntensity = glow * 0.35
    made.snow.emissiveIntensity = glow * 0.55
    made.tree.emissiveIntensity = glow * 0.5
    requestSpot(x, y + 1.1, z, 4.2, GLOW, glow * (0.35 + env.lampLevel * 0.6))
  })

  return (
    <group position={[x, y, z]}>
      {/* 돌 받침과 나무 굽 */}
      <mesh material={made.stone} position={[0, 0.36, 0]} castShadow>
        <cylinderGeometry args={[0.27, 0.34, 0.72, 12]} />
      </mesh>
      <mesh material={made.wood} position={[0, 0.77, 0]}>
        <cylinderGeometry args={[0.25, 0.29, 0.1, 16]} />
      </mesh>
      {/* 유리 안: 눈 언덕과 작은 트리 */}
      <mesh material={made.snow} position={[0, 0.83, 0]} scale={[1, 0.4, 1]}>
        <sphereGeometry args={[0.24, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh material={made.tree} position={[0, 1.04, 0]}>
        <coneGeometry args={[0.09, 0.26, 8]} />
      </mesh>
      <mesh material={made.glass} position={[0, 1.08, 0]}>
        <sphereGeometry args={[0.31, 20, 14]} />
      </mesh>
      <GlowPoints points={GLOW_POINTS} intensity={0.9} twinkle={0} breathe={0.35} level={() => near.current} core={0.3} />
    </group>
  )
}

export function SnowGlobeProp() {
  if (!SNOW_GLOBE) return null
  return <Globe x={SNOW_GLOBE.x} z={SNOW_GLOBE.z} />
}
