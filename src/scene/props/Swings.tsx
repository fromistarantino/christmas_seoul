/**
 * 전망 좋은 그네: 강을 향해 놓인 2인용 그네 벤치.
 *
 * 나무 틀(양옆의 ㅅ자 다리와 가로대)에 의자가 줄 네 가닥으로 매달려 있고, 틀에는 전구 줄이 감겨 있다.
 * 누가 앉으면 천천히 앞뒤로 흔들린다(world/swing.ts). 앉은 캐릭터도 같은 각도로 함께 흔들린다(Character의 swing).
 * 둘이 같이 앉으면 의자 둘레에 작은 온기(따뜻한 빛)가 돈다.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, MeshStandardMaterial, type Group } from 'three'
import { SWING, SWINGS, type SwingPlace } from '../../world/places'
import { swingAngle, swingRiders } from '../../world/swing'
import { groundHeight } from '../../world/walkArea'
import { env } from '../env'
import { addSnow } from '../snowMaterial'
import { requestSpot } from '../warmLight'
import { GlowPoints, type GlowPoint } from './GlowPoints'

const WARM_WHITE: [number, number, number] = [1.0, 0.84, 0.56]
const ROSE: [number, number, number] = [1.0, 0.62, 0.5]
const GLOW = new Color('#ffcf9a')

function Swing({ place, index }: { place: SwingPlace; index: number }) {
  const hanging = useRef<Group>(null)
  const together = useRef(0)
  const y = groundHeight(place.x, place.z)
  const { pivot, halfWidth, legSpread } = SWING
  // 의자 윗면의 높이: 캐릭터의 엉덩이가 놓이는 높이
  const seatTop = SWING.seat - 0.1

  const materials = useMemo(() => {
    const wood = new MeshStandardMaterial({ color: '#8a5a3a', roughness: 0.85 })
    addSnow(wood, { snowAmount: 0.7 })
    const seat = new MeshStandardMaterial({ color: '#a8764c', roughness: 0.8 })
    addSnow(seat, { snow: false })
    const rope = new MeshStandardMaterial({ color: '#d8cdb8', roughness: 1 })
    addSnow(rope, { snow: false })
    return { wood, seat, rope }
  }, [])

  // 틀에 감은 전구: 가로대를 따라, 그리고 네 다리를 따라 내려온다
  const bulbs = useMemo(() => {
    const points: GlowPoint[] = []
    for (let i = 0; i <= 8; i++) {
      points.push({ position: [(i / 8 - 0.5) * 2 * halfWidth, pivot + 0.12, (i % 2 ? 0.07 : -0.07)], color: WARM_WHITE, size: 0.34, order: 0.2 + i * 0.05 })
    }
    for (const side of [-1, 1]) {
      for (const front of [-1, 1]) {
        for (let k = 1; k <= 4; k++) {
          const t = k / 5
          points.push({ position: [side * (halfWidth + 0.08), pivot * (1 - t), front * legSpread * t], color: WARM_WHITE, size: 0.28, order: 0.5 + t * 0.4 })
        }
      }
    }
    return points
  }, [halfWidth, pivot, legSpread])

  // 둘이 앉았을 때의 온기: 의자 둘레의 따뜻한 빛
  const warmth = useMemo<GlowPoint[]>(
    () => [
      { position: [0, seatTop + 0.75, -0.1], color: ROSE, size: 1.5, order: 0, phase: 0 },
      { position: [-0.6, seatTop + 0.4, 0.1], color: WARM_WHITE, size: 0.5, order: 0, phase: 0.3 },
      { position: [0.6, seatTop + 0.4, 0.1], color: WARM_WHITE, size: 0.5, order: 0, phase: 0.6 },
    ],
    [seatTop],
  )

  useFrame((_, delta) => {
    if (hanging.current) hanging.current.rotation.x = -swingAngle(index)
    together.current += ((swingRiders(index) >= 2 ? 1 : 0) - together.current) * Math.min(delta * 1.5, 1)
    requestSpot(place.x, y + 1.8, place.z, 7, GLOW, env.lampLevel * (0.7 + together.current * 0.5))
  })

  const legLength = Math.hypot(pivot, legSpread)
  const legTilt = Math.atan2(legSpread, pivot)
  const drop = pivot - seatTop
  return (
    <group position={[place.x, y, place.z]} rotation-y={place.heading}>
      {/* 양옆의 ㅅ자 다리 */}
      {[-1, 1].map((side) =>
        [-1, 1].map((front) => (
          <mesh key={`${side}:${front}`} position={[side * (halfWidth + 0.08), pivot / 2, (front * legSpread) / 2]} rotation-x={-front * legTilt} material={materials.wood} castShadow>
            <boxGeometry args={[0.11, legLength + 0.1, 0.11]} />
          </mesh>
        )),
      )}
      {/* 가로대 */}
      <mesh position={[0, pivot + 0.02, 0]} rotation-z={Math.PI / 2} material={materials.wood} castShadow>
        <cylinderGeometry args={[0.07, 0.07, (halfWidth + 0.2) * 2, 10]} />
      </mesh>
      {/* 매달린 의자: 가로대를 축으로 흔들린다 */}
      <group ref={hanging} position={[0, pivot, 0]}>
        {[-1, 1].map((side) =>
          [-0.2, 0.2].map((z) => (
            <mesh key={`${side}:${z}`} position={[side * 0.8, -drop / 2 + 0.1, z]} material={materials.rope}>
              <cylinderGeometry args={[0.014, 0.014, drop - 0.2, 5]} />
            </mesh>
          )),
        )}
        {/* 앉는 판과 등받이, 팔걸이 */}
        <mesh position={[0, -drop - 0.03, 0.02]} material={materials.seat} castShadow>
          <boxGeometry args={[1.7, 0.06, 0.56]} />
        </mesh>
        {[0.2, 0.42].map((h) => (
          <mesh key={h} position={[0, -drop + h, -0.27]} rotation-x={-0.12} material={materials.seat}>
            <boxGeometry args={[1.7, 0.14, 0.04]} />
          </mesh>
        ))}
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * 0.82, -drop + 0.2, 0]} material={materials.seat}>
            <boxGeometry args={[0.05, 0.05, 0.56]} />
          </mesh>
        ))}
        <GlowPoints points={warmth} intensity={0.9} twinkle={0} breathe={0.45} core={0.2} level={() => env.lampLevel * 0.6 * together.current + together.current * 0.25} />
      </group>
      <GlowPoints points={bulbs} intensity={1.25} twinkle={0.15} breathe={0.3} core={0.4} snowSpread={0.8} />
    </group>
  )
}

export function Swings() {
  if (SWINGS.length === 0) return null
  return (
    <group>
      {SWINGS.map((place, i) => (
        <Swing key={i} place={place} index={i} />
      ))}
    </group>
  )
}
