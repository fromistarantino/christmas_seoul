/**
 * 도로를 지나가는 택시와 승용차.
 * 받은 에셋의 택시 모델(Quaternius) 하나를 색만 바꿔서 쓴다: 서울의 주황 택시와 은색 택시,
 * 그리고 지붕 표시등을 뗀 승용차 몇 대. 로고나 글자는 넣지 않는다.
 * 큰길에서는 버스 안쪽 차로를, 청계천 강가 도로와 섬 동쪽 도로에서는 한 방향으로 달린다.
 * 사람이 횡단보도를 건너는 동안에는 그 앞에서 멈춰 기다린다(움직임은 traffic.ts가 계산한다).
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  CanvasTexture,
  MeshBasicMaterial,
  NearestFilter,
  SRGBColorSpace,
  type Group,
  type MeshStandardMaterial,
  type Texture,
} from 'three'
import { env } from '../env'
import { ROAD_HEIGHT } from '../layout'
import { addSnow } from '../snowMaterial'
import { usePropParts, type Part } from './PropModel'
import { getVehicles, type Vehicle } from './traffic'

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

function Car({ vehicle, parts, lights }: { vehicle: Vehicle; parts: Part[]; lights: { head: MeshBasicMaterial; tail: MeshBasicMaterial; sign: MeshBasicMaterial } }) {
  const group = useRef<Group>(null)
  const kind = KINDS[vehicle.variant % KINDS.length]

  useFrame(() => {
    if (!group.current) return
    // 어디에 있는지는 traffic.ts가 계산해 둔다(횡단보도 앞에서 멈추는 것도 거기서 한다).
    group.current.visible = vehicle.visible
    if (!vehicle.visible) return
    group.current.position.set(vehicle.x, ROAD_HEIGHT, vehicle.z)
    group.current.rotation.y = vehicle.heading
    group.current.scale.setScalar(vehicle.scale)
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

  const cars = useMemo(() => getVehicles('car'), [])

  useFrame(() => {
    // 낮에는 불 꺼진 등, 밤에는 따뜻한 전조등과 붉은 후미등 (1보다 큰 값은 블룸으로 번진다)
    const on = env.lampLevel
    lights.head.color.setRGB(0.85 + on * 2.2, 0.85 + on * 1.7, 0.8 + on * 0.75)
    lights.tail.color.setRGB(0.5 + on * 1.9, 0.08 + on * 0.14, 0.06 + on * 0.08)
    lights.sign.color.setRGB(0.9 + on * 1.4, 0.88 + on * 0.9, 0.8 + on * 0.1)
  })

  return (
    <group>
      {cars.map((vehicle) => (
        <Car key={vehicle.id} vehicle={vehicle} parts={partsByKind[vehicle.variant % KINDS.length]} lights={lights} />
      ))}
    </group>
  )
}
