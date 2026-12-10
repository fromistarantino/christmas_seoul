/**
 * 얼음 조각 공원: 가운데에 궁궐 문, 둘레에 사슴, 눈꽃, 트리, 곰, 별, 고양이가 둥글게 서 있다.
 *
 * - 얼음은 속이 조금 비쳐 보이는 옅은 하늘색 재질이고, 가장자리에 빛이 돈다.
 * - 조각마다 발밑에 조명이 있어서 얼음이 그 색으로 물든다(진짜 조명이 아니라 스스로 빛나는 색과 가짜 조명이다).
 *   낮에는 맑은 파랑, 해 질 무렵에는 주황, 밤에는 색이 천천히 바뀐다. 조각마다 색이 조금씩 어긋나 있다.
 * - 눈이 쌓이면 조각 위에 눈이 얹힌다.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, ExtrudeGeometry, MathUtils, MeshBasicMaterial, MeshStandardMaterial, Object3D, Path, Shape, type InstancedMesh } from 'three'
import { phaseAt } from '../../world/clock'
import { ICE_SCULPTURES, type IceShape } from '../../world/places'
import { worldNow } from '../../world/time'
import { groundHeight } from '../../world/walkArea'
import { env } from '../env'
import { addSnow } from '../snowMaterial'
import { requestSpot } from '../warmLight'
import { Baked, DeerFigure, SnowflakeFigure, StarFigure } from './figureShapes'

/** 받침대의 높이(m) */
const BASE = 0.45
const DAY_BLUE = new Color('#7cc4ff')
const DUSK_ORANGE = new Color('#ff9440')
/** 밤에 색이 한 바퀴 도는 데 걸리는 시간(초) */
const HUE_SECONDS = 80

/** 눈이 얹히는 자리: [옆, 높이, 앞, 반지름] (조각의 자기 자리 기준, 받침대 위가 높이 0) */
const SNOW_CAPS: Record<IceShape, [number, number, number, number][]> = {
  gate: [[0, 3.28, 0, 0.55], [-0.85, 3.02, 0, 0.42], [0.85, 3.02, 0, 0.42], [-1.55, 2.02, 0, 0.42], [1.55, 2.02, 0, 0.42]],
  deer: [[0, 1.3, 0, 0.3], [0, 1.3, -0.35, 0.26], [0, 1.9, 0.84, 0.14]],
  snowflake: [[0, 2.08, 0, 0.14], [-0.82, 1.6, 0, 0.12], [0.82, 1.6, 0, 0.12]],
  star: [[0, 1.98, 0, 0.14], [-0.88, 1.32, 0, 0.12], [0.88, 1.32, 0, 0.12]],
  tree: [[0, 2.36, 0, 0.16], [0, 1.5, 0.3, 0.2], [-0.4, 0.95, 0.3, 0.22], [0.42, 0.95, -0.25, 0.22]],
  bear: [[0, 1.9, 0.06, 0.27], [-0.5, 1.12, 0.1, 0.15], [0.5, 1.12, 0.1, 0.15]],
  cat: [[0, 1.6, 0.07, 0.17], [0, 1.0, -0.2, 0.16]],
}

/** 궁궐 문의 아랫단: 가운데에 무지개 모양 문이 뚫린 돌벽 */
function gateWallGeometry(): ExtrudeGeometry {
  const shape = new Shape()
  shape.moveTo(-1.9, 0)
  shape.lineTo(1.9, 0)
  shape.lineTo(1.75, 1.3)
  shape.lineTo(-1.75, 1.3)
  shape.closePath()
  const door = new Path()
  door.moveTo(-0.5, 0)
  door.lineTo(-0.5, 0.5)
  door.absarc(0, 0.5, 0.5, Math.PI, 0, true)
  door.lineTo(0.5, 0)
  door.closePath()
  shape.holes.push(door)
  const geometry = new ExtrudeGeometry(shape, { depth: 1.3, bevelEnabled: false, curveSegments: 10 })
  geometry.translate(0, 0, -0.65)
  return geometry
}

function IceFigure({ shape, ice }: { shape: IceShape; ice: MeshStandardMaterial }) {
  const gateWall = useMemo(() => (shape === 'gate' ? gateWallGeometry() : null), [shape])
  if (shape === 'gate' && gateWall) {
    return (
      <group>
        <mesh geometry={gateWall} material={ice} />
        {/* 문루: 기둥이 선 단과 지붕이 두 층 */}
        <mesh material={ice} position={[0, 1.55, 0]}>
          <boxGeometry args={[3.0, 0.5, 0.75]} />
        </mesh>
        <mesh material={ice} position={[0, 1.86, 0]}>
          <boxGeometry args={[3.9, 0.12, 1.6]} />
        </mesh>
        <mesh material={ice} position={[0, 2.16, 0]} scale={[2.5, 1, 0.95]} rotation-y={Math.PI / 4}>
          <coneGeometry args={[1, 0.5, 4]} />
        </mesh>
        <mesh material={ice} position={[0, 2.55, 0]}>
          <boxGeometry args={[2.1, 0.4, 0.55]} />
        </mesh>
        <mesh material={ice} position={[0, 2.8, 0]}>
          <boxGeometry args={[3.0, 0.1, 1.25]} />
        </mesh>
        <mesh material={ice} position={[0, 3.07, 0]} scale={[1.95, 1, 0.75]} rotation-y={Math.PI / 4}>
          <coneGeometry args={[1, 0.45, 4]} />
        </mesh>
      </group>
    )
  }
  if (shape === 'deer') {
    return (
      <group rotation-y={-Math.PI / 2} scale={0.86}>
        <DeerFigure material={ice} />
      </group>
    )
  }
  if (shape === 'snowflake') {
    return (
      <group>
        <group position={[0, 1.15, 0]}>
          <SnowflakeFigure material={ice} radius={0.95} thick={0.17} />
        </group>
        <mesh material={ice} position={[0, 0.1, 0]}>
          <boxGeometry args={[0.7, 0.2, 0.4]} />
        </mesh>
      </group>
    )
  }
  if (shape === 'star') {
    return (
      <group>
        <group position={[0, 1.05, 0]}>
          <StarFigure material={ice} radius={0.95} depth={0.32} />
        </group>
        <mesh material={ice} position={[0, 0.12, 0]}>
          <boxGeometry args={[0.9, 0.24, 0.45]} />
        </mesh>
      </group>
    )
  }
  if (shape === 'tree') {
    return (
      <group>
        <mesh material={ice} position={[0, 0.15, 0]}>
          <cylinderGeometry args={[0.16, 0.2, 0.3, 8]} />
        </mesh>
        {([[0.85, 0.9, 0.7], [0.66, 0.8, 1.28], [0.46, 0.72, 1.82]] as const).map(([radius, height, y]) => (
          <mesh key={y} material={ice} position={[0, y, 0]}>
            <coneGeometry args={[radius, height, 10]} />
          </mesh>
        ))}
        <group position={[0, 2.32, 0]}>
          <StarFigure material={ice} radius={0.2} depth={0.1} />
        </group>
      </group>
    )
  }
  if (shape === 'bear') {
    return (
      <group>
        <mesh material={ice} position={[0, 0.64, 0]} scale={[1, 1.1, 0.95]}>
          <sphereGeometry args={[0.6, 16, 12]} />
        </mesh>
        <mesh material={ice} position={[0, 1.52, 0.08]}>
          <sphereGeometry args={[0.4, 16, 12]} />
        </mesh>
        {[-1, 1].map((side) => (
          <group key={side}>
            <mesh material={ice} position={[side * 0.3, 1.86, 0.05]}>
              <sphereGeometry args={[0.14, 10, 8]} />
            </mesh>
            <mesh material={ice} position={[side * 0.56, 0.9, 0.22]} rotation-z={side * 0.5} rotation-x={-0.6}>
              <capsuleGeometry args={[0.14, 0.36, 4, 8]} />
            </mesh>
            <mesh material={ice} position={[side * 0.36, 0.22, 0.5]} scale={[1, 0.9, 1.35]}>
              <sphereGeometry args={[0.24, 10, 8]} />
            </mesh>
          </group>
        ))}
        <mesh material={ice} position={[0, 1.44, 0.4]} scale={[1, 0.8, 0.9]}>
          <sphereGeometry args={[0.17, 10, 8]} />
        </mesh>
      </group>
    )
  }
  // 고양이: 앉아서 앞을 본다
  return (
    <group>
      <mesh material={ice} position={[0, 0.56, -0.05]} scale={[1, 1.35, 1]}>
        <sphereGeometry args={[0.42, 16, 12]} />
      </mesh>
      <mesh material={ice} position={[0, 1.3, 0.08]} scale={[1.08, 0.95, 0.95]}>
        <sphereGeometry args={[0.32, 16, 12]} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh material={ice} position={[side * 0.19, 1.62, 0.06]} rotation-z={side * -0.25}>
            <coneGeometry args={[0.12, 0.26, 4]} />
          </mesh>
          <mesh material={ice} position={[side * 0.15, 0.3, 0.3]}>
            <cylinderGeometry args={[0.08, 0.09, 0.6, 8]} />
          </mesh>
        </group>
      ))}
      {/* 몸을 감싼 꼬리 */}
      <mesh material={ice} position={[0.05, 0.09, 0.02]} rotation-x={Math.PI / 2} rotation-z={-0.6}>
        <torusGeometry args={[0.5, 0.075, 8, 20, Math.PI * 1.25]} />
      </mesh>
    </group>
  )
}

function IceSculpture({ shape, x, z, heading, index }: { shape: IceShape; x: number; z: number; heading: number; index: number }) {
  const y = groundHeight(x, z)
  const wide = shape === 'gate'
  const made = useMemo(() => {
    const ice = new MeshStandardMaterial({
      color: '#bfe2fa',
      roughness: 0.1,
      metalness: 0.05,
      transparent: true,
      opacity: 0.72,
      emissive: DAY_BLUE.clone(),
      emissiveIntensity: 0.16,
    })
    addSnow(ice, { snow: false, rim: 0.8, warmth: 0.5 })
    const block = new MeshStandardMaterial({ color: '#e4f1fa', roughness: 0.35 })
    addSnow(block, { snowAmount: 1 })
    const fixture = new MeshStandardMaterial({ color: '#2f3338', roughness: 0.7 })
    addSnow(fixture, { snow: false })
    const lens = new MeshBasicMaterial({ color: '#000000' })
    return { ice, block, fixture, lens, color: new Color(), night: new Color() }
  }, [])

  useFrame(() => {
    // 조명의 색: 낮에는 파랑, 가로등이 켜지면서 주황, 밤이 깊으면 천천히 도는 색
    const phase = phaseAt(env.t)
    const night =
      phase.id === 'night' ? 1 : phase.id === 'dusk' ? MathUtils.smoothstep(phase.progress, 0.82, 1) : phase.id === 'dawn' ? 1 - MathUtils.smoothstep(phase.progress, 0, 0.3) : 0
    made.night.setHSL((worldNow() / 1000 / HUE_SECONDS + index * 0.13) % 1, 0.78, 0.56)
    made.color.copy(DAY_BLUE).lerp(DUSK_ORANGE, env.lampLevel).lerp(made.night, night)
    made.ice.emissive.copy(made.color)
    made.ice.emissiveIntensity = 0.16 + env.lampLevel * 0.62
    made.lens.color.copy(made.color).multiplyScalar(env.lampLevel * 1.6)
    requestSpot(x, y + 0.8, z, wide ? 8.5 : 5.5, made.color, env.lampLevel * 1.15)
  })

  const half = wide ? 2.2 : 0.85
  const depth = wide ? 0.95 : 0.85
  return (
    <group position={[x, y, z]} rotation-y={heading}>
      <Baked castShadow>
        {/* 얼음 받침대 */}
        <mesh material={made.block} position={[0, BASE / 2, 0]}>
          <boxGeometry args={[half * 2, BASE, depth * 2]} />
        </mesh>
        <group position={[0, BASE, 0]}>
          <IceFigure shape={shape} ice={made.ice} />
        </group>
        {/* 발밑의 조명: 앞뒤에 하나씩 */}
        {[-1, 1].map((side) => (
          <group key={side} position={[0, 0, side * (depth + 0.32)]}>
            <mesh material={made.fixture} position={[0, 0.07, 0]}>
              <cylinderGeometry args={[0.13, 0.15, 0.14, 10]} />
            </mesh>
            <mesh material={made.lens} position={[0, 0.145, 0]}>
              <cylinderGeometry args={[0.1, 0.1, 0.02, 10]} />
            </mesh>
          </group>
        ))}
      </Baked>
    </group>
  )
}

/** 조각 위에 얹힌 눈: 납작한 눈 뭉치들을 한 번에 그린다. 눈이 쌓인 만큼 두꺼워진다 */
function SnowCaps() {
  const mesh = useRef<InstancedMesh>(null)
  const shownCover = useRef(-1)
  const caps = useMemo(() => {
    const list: { x: number; y: number; z: number; radius: number }[] = []
    for (const ice of ICE_SCULPTURES) {
      const ground = groundHeight(ice.x, ice.z)
      const sin = Math.sin(ice.heading)
      const cos = Math.cos(ice.heading)
      for (const [side, up, forward, radius] of SNOW_CAPS[ice.shape]) {
        list.push({ x: ice.x + cos * side + sin * forward, y: ground + BASE + up, z: ice.z - sin * side + cos * forward, radius })
      }
    }
    return list
  }, [])
  const material = useMemo(() => {
    const snow = new MeshStandardMaterial({ color: '#f4f8fc', roughness: 0.95 })
    addSnow(snow, { snowAmount: 1 })
    return snow
  }, [])
  const dummy = useMemo(() => new Object3D(), [])

  const layout = (cover: number) => {
    const target = mesh.current
    if (!target) return
    const thick = MathUtils.smoothstep(cover, 0.15, 0.8)
    caps.forEach((cap, i) => {
      dummy.position.set(cap.x, cap.y, cap.z)
      dummy.scale.set(cap.radius * (0.7 + thick * 0.3), cap.radius * 0.55 * thick, cap.radius * (0.7 + thick * 0.3))
      dummy.updateMatrix()
      target.setMatrixAt(i, dummy.matrix)
    })
    target.instanceMatrix.needsUpdate = true
    target.visible = thick > 0.02
    shownCover.current = cover
  }
  useEffect(() => layout(env.snowCover))
  useFrame(() => {
    if (Math.abs(env.snowCover - shownCover.current) > 0.02) layout(env.snowCover)
  })

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, caps.length]} material={material} frustumCulled={false}>
      <sphereGeometry args={[1, 10, 8]} />
    </instancedMesh>
  )
}

export function IceSculptures() {
  if (ICE_SCULPTURES.length === 0) return null
  return (
    <>
      {ICE_SCULPTURES.map((ice, index) => (
        <IceSculpture key={index} {...ice} index={index} />
      ))}
      <SnowCaps />
    </>
  )
}
