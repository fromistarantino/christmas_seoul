/**
 * 도로를 지나가는 택시와 승용차.
 * 받은 에셋의 택시 모델(Quaternius) 하나를 색만 바꿔서 쓴다: 서울의 주황 택시와 은색 택시,
 * 그리고 지붕 표시등을 뗀 승용차 몇 대. 로고나 글자는 넣지 않는다.
 * 버스와 같은 길을 달리되 안쪽 차로를 쓰고, 조금 더 빠르다. 차가 다니는 간격은 시간대별 분위기 표를 따른다.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  CanvasTexture,
  CatmullRomCurve3,
  MeshBasicMaterial,
  NearestFilter,
  SRGBColorSpace,
  Vector3,
  type Group,
  type MeshStandardMaterial,
  type Texture,
} from 'three'
import { env } from '../env'
import { reportMovingSound } from '../../audio/soundField'
import { BUS_ROUTES, ROAD_HEIGHT } from '../layout'
import { addSnow } from '../snowMaterial'
import { usePropParts, type Part } from './PropModel'

/** 길 가운데에서 안쪽 차로까지의 거리(m). 버스는 바깥 차로(3.3m)로 다닌다 */
const LANE_OFFSET = 1.25
const FADE_DISTANCE = 30
/** 차의 길이(m) */
const CAR_LENGTH = 4.4

interface CarKind {
  /** 차체 색 */
  body: string
  /** 택시인지 (지붕 표시등이 있고 밤에 불이 켜진다) */
  taxi: boolean
}

const KINDS: CarKind[] = [
  { body: '#ee8a2a', taxi: true }, // 주황 택시
  { body: '#c3c7ce', taxi: true }, // 은색 택시
  { body: '#ebe8e1', taxi: false }, // 흰 승용차
  { body: '#2d3d60', taxi: false }, // 남색 승용차
  { body: '#6c7079', taxi: false }, // 회색 승용차
]

/** 모델의 색 그림(작은 색 견본)에서 차체의 노란색만 다른 색으로 바꾼 그림을 만든다. */
function recolor(source: Texture, body: string): Texture {
  const image = source.image as HTMLImageElement
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image, 0, 0)
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const target = [parseInt(body.slice(1, 3), 16), parseInt(body.slice(3, 5), 16), parseInt(body.slice(5, 7), 16)]
  for (let i = 0; i < pixels.data.length; i += 4) {
    const [r, g, b] = [pixels.data[i], pixels.data[i + 1], pixels.data[i + 2]]
    // 노란 차체: 빨강과 초록이 높고 파랑이 낮은 칸
    if (r > 200 && g > 190 && b < 160) {
      pixels.data[i] = target[0]
      pixels.data[i + 1] = target[1]
      pixels.data[i + 2] = target[2]
    }
  }
  ctx.putImageData(pixels, 0, 0)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.flipY = source.flipY
  texture.magFilter = texture.minFilter = NearestFilter
  texture.generateMipmaps = false
  return texture
}

interface CarPlan {
  route: CatmullRomCurve3
  length: number
  direction: 1 | -1
  startAt: number
  speed: number
  kind: number
}

function Car({ plan, parts, lights }: { plan: CarPlan; parts: Part[]; lights: { head: MeshBasicMaterial; tail: MeshBasicMaterial; sign: MeshBasicMaterial } }) {
  const group = useRef<Group>(null)
  const scratch = useMemo(() => ({ point: new Vector3(), tangent: new Vector3() }), [])
  const lapState = useRef({ lap: -1, running: true })
  const kind = KINDS[plan.kind]
  const soundId = useMemo(() => `car-${plan.startAt}-${plan.direction}`, [plan])

  useFrame((state) => {
    if (!group.current) return
    const loop = plan.length + 90
    const distance = state.clock.elapsedTime * plan.speed + plan.startAt
    const travelled = distance % loop
    // 이번 바퀴를 달릴지는 출발할 때 한 번 정한다: 차가 드문 시간대에는 건너뛰는 바퀴가 많다.
    const lap = Math.floor(distance / loop)
    if (lap !== lapState.current.lap) {
      const chance = Math.abs(Math.sin(lap * 57.3 + plan.startAt * 0.61))
      lapState.current = { lap, running: chance < env.mood.traffic }
    }
    if (travelled > plan.length || !lapState.current.running) {
      group.current.visible = false
      reportMovingSound(soundId, 0, 0, 0)
      return
    }
    group.current.visible = true
    const u = plan.direction === 1 ? travelled / plan.length : 1 - travelled / plan.length
    plan.route.getPointAt(u, scratch.point)
    plan.route.getTangentAt(u, scratch.tangent).multiplyScalar(plan.direction)
    group.current.position.set(
      scratch.point.x - scratch.tangent.z * LANE_OFFSET,
      ROAD_HEIGHT,
      scratch.point.z + scratch.tangent.x * LANE_OFFSET,
    )
    group.current.rotation.y = Math.atan2(scratch.tangent.x, scratch.tangent.z)
    reportMovingSound(soundId, group.current.position.x, group.current.position.z, 0.55)
    const edge = Math.min(travelled, plan.length - travelled)
    group.current.scale.setScalar(Math.min(edge / FADE_DISTANCE, 1) * 0.999 + 0.001)
  })

  return (
    // 차는 +z 방향이 앞이다. 기준점은 바퀴가 닿는 바닥 가운데다.
    <group ref={group} visible={false}>
      {parts.map((part, i) => (
        <mesh key={i} geometry={part.geometry} material={part.material} />
      ))}
      {/* 전조등과 후미등 */}
      {[-0.62, 0.62].map((x) => (
        <group key={x}>
          <mesh position={[x, 0.72, CAR_LENGTH / 2 - 0.02]} material={lights.head}>
            <sphereGeometry args={[0.11, 8, 6]} />
          </mesh>
          <mesh position={[x, 0.78, -CAR_LENGTH / 2 + 0.06]} material={lights.tail}>
            <sphereGeometry args={[0.09, 8, 6]} />
          </mesh>
        </group>
      ))}
      {/* 택시 지붕의 표시등: 밤에 따뜻하게 켜진다 */}
      {kind.taxi && (
        <mesh position={[0, 1.605, -0.12]} material={lights.sign}>
          <boxGeometry args={[0.84, 0.15, 0.17]} />
        </mesh>
      )}
    </group>
  )
}

export function Cars() {
  // 택시(표시등 있음)와 승용차(표시등 뗌)의 모양
  const taxiParts = usePropParts('vehicles/Taxi.glb', { width: CAR_LENGTH, saturation: 1, snowAmount: 0.45 })
  const sedanParts = usePropParts('vehicles/Taxi.glb', { width: CAR_LENGTH, saturation: 1, snowAmount: 0.45, dropAbove: 0.91 })

  // 색마다 재질을 따로 만든다(모양은 같이 쓴다).
  const partsByKind = useMemo(
    () =>
      KINDS.map((kind) =>
        (kind.taxi ? taxiParts : sedanParts).map((part) => {
          const source = part.material as MeshStandardMaterial
          const material = source.clone()
          if (source.map) material.map = recolor(source.map, kind.body)
          // 복제한 재질에는 장면 공통 효과가 따라오지 않으므로 다시 입힌다.
          material.userData = {}
          addSnow(material, { snowAmount: 0.45 })
          return { geometry: part.geometry, material }
        }),
      ),
    [taxiParts, sedanParts],
  )

  const lights = useMemo(
    () => ({ head: new MeshBasicMaterial(), tail: new MeshBasicMaterial(), sign: new MeshBasicMaterial() }),
    [],
  )

  const plans = useMemo<CarPlan[]>(() => {
    const list: CarPlan[] = []
    BUS_ROUTES.forEach((points, r) => {
      const route = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal')
      const length = route.getLength()
      // 길마다 양방향으로 다섯 대씩, 서로 다른 때에 출발한다.
      for (let i = 0; i < 5; i++) {
        list.push({
          route,
          length,
          direction: i % 2 === 0 ? 1 : -1,
          startAt: (i * (length + 90)) / 5 + r * 170 + 60,
          speed: 10.5 + ((i * 7 + r * 3) % 5) * 0.5,
          kind: (i * 2 + r) % KINDS.length,
        })
      }
    })
    return list
  }, [])

  useFrame(() => {
    // 낮에는 불 꺼진 등, 밤에는 따뜻한 전조등과 붉은 후미등 (1보다 큰 값은 블룸으로 번진다)
    const on = env.lampLevel
    lights.head.color.setRGB(0.85 + on * 2.2, 0.85 + on * 1.7, 0.8 + on * 0.75)
    lights.tail.color.setRGB(0.5 + on * 1.9, 0.08 + on * 0.14, 0.06 + on * 0.08)
    lights.sign.color.setRGB(0.9 + on * 1.4, 0.88 + on * 0.9, 0.8 + on * 0.1)
  })

  return (
    <group>
      {plans.map((plan, i) => (
        <Car key={i} plan={plan} parts={partsByKind[plan.kind]} lights={lights} />
      ))}
    </group>
  )
}
