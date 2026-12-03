/**
 * 포토존: 빛 터널, 초승달 벤치, 큰 리스. 사진을 찍고 싶어지는 상징물이다.
 * 자리는 world/places.ts의 PHOTO_ZONES에 있고, 여기서는 모습을 도형으로 만든다.
 * 밤에 가장 예쁘도록 전구와 스스로 빛나는 재질을 쓴다(실제 조명은 쓰지 않는다).
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, ExtrudeGeometry, MeshStandardMaterial, Shape, type Group } from 'three'
import { PHOTO_ZONES, TUNNEL, type PhotoZonePlace } from '../../world/places'
import { groundHeight } from '../../world/walkArea'
import { world } from '../../world/worldState'
import { env } from '../env'
import { addSnow } from '../snowMaterial'
import { requestSpot } from '../warmLight'
import { GlowPoints, type GlowPoint } from './GlowPoints'

/** 이 거리(m) 안에서만 그린다 */
const SHOW_WITHIN = 150
const WARM_WHITE: [number, number, number] = [1.0, 0.84, 0.56]
const GOLD: [number, number, number] = [1.0, 0.72, 0.3]
const RED: [number, number, number] = [1.0, 0.25, 0.2]
const TUNNEL_COLOR = new Color('#ffd9a0')
const MOON_COLOR = new Color('#ffe7a6')
const WREATH_COLOR = new Color('#ffcf8f')

function sceneMaterial(color: string, options: Parameters<typeof addSnow>[1] = {}, roughness = 0.85) {
  const material = new MeshStandardMaterial({ color, roughness })
  addSnow(material, options)
  return material
}

/** 멀리 있으면 그리지 않는다. */
function useNearOnly(x: number, z: number) {
  const group = useRef<Group>(null)
  useFrame(() => {
    const me = world.getLocalCharacter()
    if (group.current && me) group.current.visible = Math.hypot(me.x - x, me.z - z) < SHOW_WITHIN
  })
  return group
}

// ---------------------------------------------------------------- 빛 터널
function LightTunnel({ zone }: { zone: PhotoZonePlace }) {
  const group = useNearOnly(zone.x, zone.z)
  const y = groundHeight(zone.x, zone.z)
  const frame = useMemo(() => sceneMaterial('#efe6d2', { snowAmount: 0.5 }, 0.6), [])
  const { arches, gap, radius, legHeight } = TUNNEL
  const offsets = useMemo(() => Array.from({ length: arches }, (_, i) => (i - (arches - 1) / 2) * gap), [arches, gap])

  // 전구: 아치마다 줄지어 달고, 아치 사이를 잇는 줄 세 가닥에도 단다.
  const bulbs = useMemo(() => {
    const points: GlowPoint[] = []
    offsets.forEach((forward, a) => {
      for (let i = 0; i <= 14; i++) {
        const angle = (i / 14) * Math.PI
        points.push({
          position: [Math.cos(angle) * radius, legHeight + Math.sin(angle) * radius, forward],
          color: i % 4 === 0 ? GOLD : WARM_WHITE,
          size: 0.34,
          order: (a / arches) * 0.6 + (i % 3) * 0.1,
        })
      }
      for (const side of [-1, 1]) {
        for (const h of [0.25, 0.6]) points.push({ position: [side * radius, h, forward], color: WARM_WHITE, size: 0.3, order: (a / arches) * 0.6 })
      }
    })
    for (let i = 0; i < offsets.length - 1; i++) {
      for (const angle of [Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75]) {
        for (const t of [0.33, 0.66]) {
          points.push({
            position: [Math.cos(angle) * radius, legHeight + Math.sin(angle) * radius - 0.07, offsets[i] + gap * t],
            color: WARM_WHITE,
            size: 0.24,
            order: 0.3 + (i / arches) * 0.6,
          })
        }
      }
    }
    return points
  }, [offsets, arches, gap, radius, legHeight])

  useFrame(() => {
    requestSpot(zone.x, y + 1.6, zone.z, 11, TUNNEL_COLOR, env.lampLevel * 1.1)
  })

  return (
    <group ref={group} position={[zone.x, y, zone.z]} rotation-y={zone.heading}>
      {offsets.map((forward) => (
        <group key={forward} position={[0, 0, forward]}>
          {/* 아치: 위쪽 반원과 두 기둥 */}
          <mesh position={[0, legHeight, 0]} material={frame} castShadow>
            <torusGeometry args={[radius, 0.045, 6, 28, Math.PI]} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * radius, legHeight / 2, 0]} material={frame}>
              <cylinderGeometry args={[0.045, 0.06, legHeight, 8]} />
            </mesh>
          ))}
        </group>
      ))}
      <GlowPoints points={bulbs} intensity={1.35} twinkle={0.12} breathe={0.3} core={0.42} snowSpread={0.8} />
    </group>
  )
}

// ---------------------------------------------------------------- 초승달
/**
 * 달의 생김새: 바깥 원과, 그것을 파내는 안쪽 원 (달의 좌표, m).
 * 앉는 자리의 높이(places.ts의 MOON_SEAT_HEIGHT)는 여기서 나온다: outer + base + innerY - sqrt(inner² - 0.32²) = 0.93
 */
const MOON = { outer: 1.9, inner: 1.6, innerX: 0.75, innerY: 0.45, depth: 0.55, base: 0.15 }

/** 초승달의 옆모습. 앉는 자리(안쪽 원의 가장 낮은 곳)가 x = 0에 오도록 옮겨 둔다. */
function moonShape(): Shape {
  const { outer, inner, innerX, innerY } = MOON
  const toward = Math.atan2(innerY, innerX)
  const apart = Math.hypot(innerX, innerY)
  // 두 원이 만나는 점까지의 각도: 바깥 원의 가운데에서, 안쪽 원의 가운데에서
  const outerHalf = Math.acos((apart * apart + outer * outer - inner * inner) / (2 * apart * outer))
  const innerHalf = Math.acos((apart * apart + inner * inner - outer * outer) / (2 * apart * inner))
  const shape = new Shape()
  const steps = 48
  // 바깥 원을 따라 크게 돈 다음, 안쪽 원을 따라 되돌아온다.
  for (let i = 0; i <= steps; i++) {
    const angle = toward + outerHalf + ((Math.PI * 2 - outerHalf * 2) * i) / steps
    const px = Math.cos(angle) * outer - innerX
    const py = Math.sin(angle) * outer
    if (i === 0) shape.moveTo(px, py)
    else shape.lineTo(px, py)
  }
  for (let i = 0; i <= steps; i++) {
    const angle = toward + Math.PI + innerHalf - (innerHalf * 2 * i) / steps
    shape.lineTo(Math.cos(angle) * inner, innerY + Math.sin(angle) * inner)
  }
  shape.closePath()
  return shape
}

function MoonBench({ zone, index }: { zone: PhotoZonePlace; index: number }) {
  const group = useNearOnly(zone.x, zone.z)
  const y = groundHeight(zone.x, zone.z)
  const lift = MOON.outer + MOON.base
  const geometry = useMemo(() => {
    const g = new ExtrudeGeometry(moonShape(), { depth: MOON.depth, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 8 })
    g.translate(0, 0, -MOON.depth / 2)
    return g
  }, [])
  const moon = useMemo(() => {
    const material = new MeshStandardMaterial({ color: '#f3d98a', roughness: 0.55, emissive: new Color('#ffcf66'), emissiveIntensity: 0 })
    addSnow(material, { snowAmount: 0.25, warmth: 0.6 })
    return material
  }, [])
  const base = useMemo(() => sceneMaterial('#54463c', {}, 0.8), [])
  const star = useMemo(() => new MeshStandardMaterial({ color: '#fff3c4', emissive: new Color('#ffd76a'), emissiveIntensity: 0, roughness: 0.4 }), [])
  // 달 둘레에 매달린 작은 별들 [x, y, z, 크기]
  const stars: [number, number, number, number][] = useMemo(
    () => [
      [1.25, 3.25, 0.1, 0.16],
      [1.9, 2.55, -0.15, 0.11],
      [0.55, 2.7, 0.2, 0.09],
      [2.15, 3.45, 0.05, 0.08],
      [-2.75, 3.4, 0, 0.1],
    ],
    [],
  )
  const glows = useMemo<GlowPoint[]>(
    () => stars.map(([sx, sy, sz, size], i) => ({ position: [sx, sy, sz], color: WARM_WHITE, size: size * 5, order: 0.2 + i * 0.12 })),
    [stars],
  )

  useFrame((state) => {
    const night = env.lampLevel
    const breath = 0.92 + 0.08 * Math.sin(state.clock.elapsedTime * 0.8 + index)
    // 밤에는 달 전체가 은은히 빛난다(1을 넘는 밝기는 블룸으로 번진다).
    moon.emissiveIntensity = (0.12 + 0.95 * night) * breath
    star.emissiveIntensity = (0.2 + 1.6 * night) * breath
    requestSpot(zone.x, y + 2.2, zone.z, 9, MOON_COLOR, night * 0.95 * breath)
  })

  return (
    <group ref={group} position={[zone.x, y, zone.z]} rotation-y={zone.heading}>
      <mesh geometry={geometry} material={moon} position={[0, lift, 0]} castShadow />
      {/* 받침 */}
      <mesh position={[-MOON.innerX, MOON.base / 2, 0]} material={base}>
        <cylinderGeometry args={[1.05, 1.2, MOON.base, 20]} />
      </mesh>
      {stars.map(([sx, sy, sz, size], i) => (
        <mesh key={i} position={[sx, sy, sz]} rotation={[0.3, i, 0.2]} material={star}>
          <octahedronGeometry args={[size, 0]} />
        </mesh>
      ))}
      <GlowPoints points={glows} intensity={1.1} twinkle={0.4} core={0.3} />
    </group>
  )
}

// ---------------------------------------------------------------- 큰 리스
const WREATH = { radius: 1.5, tube: 0.27, centerY: 1.62 }

function Wreath({ zone }: { zone: PhotoZonePlace }) {
  const group = useNearOnly(zone.x, zone.z)
  const y = groundHeight(zone.x, zone.z)
  const leaves = useMemo(() => sceneMaterial('#2c6a41', { snowAmount: 0.7 }, 0.95), [])
  const ribbon = useMemo(() => sceneMaterial('#c8343a', { snow: false }, 0.6), [])
  const berry = useMemo(() => sceneMaterial('#d8403c', { snow: false }, 0.45), [])
  const stand = useMemo(() => sceneMaterial('#5a4638', {}, 0.8), [])
  const { radius, tube, centerY } = WREATH

  // 잎 덩어리: 고리 둘레에 조금씩 어긋난 공들을 붙여 폭신해 보이게 한다.
  const tufts = useMemo(
    () =>
      Array.from({ length: 30 }, (_, i) => {
        const angle = (i / 30) * Math.PI * 2
        const wobble = Math.sin(i * 7.3) * 0.07
        return { x: Math.cos(angle) * (radius + wobble), y: Math.sin(angle) * (radius + wobble), z: Math.sin(i * 3.1) * 0.09, size: 0.2 + (Math.sin(i * 5.7) + 1) * 0.045 }
      }),
    [radius],
  )
  const berries = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => {
        const angle = (i / 14) * Math.PI * 2 + 0.2
        return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, z: tube * 0.85 }
      }),
    [radius, tube],
  )
  const bulbs = useMemo<GlowPoint[]>(
    () =>
      Array.from({ length: 26 }, (_, i) => {
        const angle = (i / 26) * Math.PI * 2
        const r = radius + (i % 2 === 0 ? 0.12 : -0.12)
        return {
          position: [Math.cos(angle) * r, centerY + Math.sin(angle) * r, tube * 0.9] as [number, number, number],
          color: i % 5 === 0 ? RED : i % 2 === 0 ? GOLD : WARM_WHITE,
          size: 0.36,
          order: (i / 26) * 0.8,
        }
      }),
    [radius, tube, centerY],
  )

  useFrame(() => {
    requestSpot(zone.x, y + 1.6, zone.z, 7.5, WREATH_COLOR, env.lampLevel * 0.85)
  })

  return (
    <group ref={group} position={[zone.x, y, zone.z]} rotation-y={zone.heading}>
      <group position={[0, centerY, 0]}>
        <mesh material={leaves} castShadow>
          <torusGeometry args={[radius, tube, 10, 36]} />
        </mesh>
        {tufts.map((t, i) => (
          <mesh key={i} position={[t.x, t.y, t.z]} material={leaves}>
            <icosahedronGeometry args={[t.size, 0]} />
          </mesh>
        ))}
        {berries.map((b, i) => (
          <mesh key={i} position={[b.x, b.y, b.z]} material={berry}>
            <sphereGeometry args={[0.075, 10, 8]} />
          </mesh>
        ))}
        {/* 꼭대기의 붉은 리본: 고리 둘, 매듭, 늘어진 두 가닥 */}
        <group position={[0, radius + 0.05, tube * 0.9]}>
          <mesh position={[-0.26, 0.06, 0]} rotation-z={0.45} scale={[1, 0.6, 1]} material={ribbon}>
            <torusGeometry args={[0.2, 0.07, 8, 16]} />
          </mesh>
          <mesh position={[0.26, 0.06, 0]} rotation-z={-0.45} scale={[1, 0.6, 1]} material={ribbon}>
            <torusGeometry args={[0.2, 0.07, 8, 16]} />
          </mesh>
          <mesh material={ribbon}>
            <sphereGeometry args={[0.11, 10, 8]} />
          </mesh>
          <mesh position={[-0.14, -0.32, 0]} rotation-z={-0.22} material={ribbon}>
            <boxGeometry args={[0.13, 0.55, 0.04]} />
          </mesh>
          <mesh position={[0.14, -0.32, 0]} rotation-z={0.22} material={ribbon}>
            <boxGeometry args={[0.13, 0.55, 0.04]} />
          </mesh>
        </group>
      </group>
      {/* 받침: 리스의 아래를 잡아 주는 낮은 단 */}
      <mesh position={[0, 0.06, 0]} material={stand}>
        <boxGeometry args={[2.3, 0.12, 0.7]} />
      </mesh>
      <GlowPoints points={bulbs} intensity={1.3} twinkle={0.25} breathe={0.3} core={0.4} snowSpread={0.8} />
    </group>
  )
}

export function PhotoZones() {
  return (
    <>
      {PHOTO_ZONES.map((zone, index) =>
        zone.kind === 'tunnel' ? (
          <LightTunnel key={index} zone={zone} />
        ) : zone.kind === 'moon' ? (
          <MoonBench key={index} zone={zone} index={index} />
        ) : (
          <Wreath key={index} zone={zone} />
        ),
      )}
    </>
  )
}
