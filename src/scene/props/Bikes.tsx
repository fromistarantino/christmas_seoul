/**
 * 자전거: 1인용과 2인용, 대여소의 거치대, 내린 뒤 사라지는 자전거.
 * 바깥 모델을 쓰지 않고 원통, 도넛, 상자 같은 도형으로 만든다.
 * 그리는 횟수를 줄이려고, 같은 재질의 부품은 한 덩어리로 합쳐 둔다.
 * 자리와 규칙은 world/places.ts(BIKE_RACKS)와 world/bikes.ts에 있다.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Euler,
  MathUtils,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Group,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RIDE_POSE } from '../../character/Character'
import { getLeftBikes, getShown, LEFT_BIKE_SECONDS, LEFT_BIKE_STAY_SECONDS, onBell, REAR_SEAT_BACK, subscribeLeftBikes, type LeftBike } from '../../world/bikes'
import { emitSparkle, type CharacterState } from '../../world/characters'
import { audioEngine } from '../../audio/audioEngine'
import { BIKE_RACK, BIKE_RACKS, type BikeRackPlace } from '../../world/places'
import { worldNow } from '../../world/time'
import { groundHeight } from '../../world/walkArea'
import { env } from '../env'
import { addSnow } from '../snowMaterial'
import { requestSpot } from '../warmLight'
import { viewPoint } from '../../world/viewPoint'

type BikeKind = 'solo' | 'tandem'
type MaterialKey = 'frame' | 'tire' | 'metal' | 'saddle' | 'basket' | 'lamp'
/** 부품이 달린 곳: 몸체, 앞바퀴, 뒷바퀴, 페달(자리마다 하나) */
type PartGroup = 'body' | 'wheelFront' | 'wheelRear' | 'crank0' | 'crank1'

/** 바퀴의 반지름(m) */
const WHEEL_RADIUS = 0.27
/** 거치대는 이 거리(m) 안에서만 그린다 */
const SHOW_WITHIN = 90
const SIGN_GLOW = new Color('#ffd9a0')
const LAMP_GLOW = new Color('#ffe2b0')

/** 자전거의 치수: 뒷바퀴와 앞바퀴 축의 자리(앞뒤), 안장들의 자리(운전하는 사람이 0) */
const SHAPES: Record<BikeKind, { rearZ: number; frontZ: number; seats: number[] }> = {
  solo: { rearZ: -0.56, frontZ: 0.64, seats: [0] },
  tandem: { rearZ: -0.56 - REAR_SEAT_BACK, frontZ: 0.64, seats: [0, -REAR_SEAT_BACK] },
}

const UP = new Vector3(0, 1, 0)

/** 두 점을 잇는 가는 원통 */
function tube(from: [number, number, number], to: [number, number, number], radius = 0.022): BufferGeometry {
  const a = new Vector3(...from)
  const b = new Vector3(...to)
  const direction = b.clone().sub(a)
  const length = direction.length()
  const turn = new Quaternion().setFromUnitVectors(UP, direction.normalize())
  const middle = a.add(b).multiplyScalar(0.5)
  return new CylinderGeometry(radius, radius, length, 7).applyMatrix4(new Matrix4().compose(middle, turn, new Vector3(1, 1, 1)))
}

function placed(geometry: BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): BufferGeometry {
  return geometry.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(1, 1, 1)))
}

interface Part {
  group: PartGroup
  material: MaterialKey
  geometry: BufferGeometry
}

/** 자전거 한 대의 부품들과, 돌아가는 부품(바퀴, 페달)의 축이 있는 자리 */
function bikeParts(kind: BikeKind): { parts: Part[]; pivots: Record<PartGroup, [number, number, number]> } {
  const shape = SHAPES[kind]
  const parts: Part[] = []
  const add = (group: PartGroup, material: MaterialKey, geometry: BufferGeometry) => parts.push({ group, material, geometry })
  const pivots: Record<PartGroup, [number, number, number]> = {
    body: [0, 0, 0],
    wheelFront: [0, WHEEL_RADIUS, shape.frontZ],
    wheelRear: [0, WHEEL_RADIUS, shape.rearZ],
    crank0: [0, RIDE_POSE.crankY, RIDE_POSE.crankZ],
    crank1: [0, RIDE_POSE.crankY, RIDE_POSE.crankZ - REAR_SEAT_BACK],
  }

  // 바퀴: 타이어(도넛), 살 세 개, 가운데 축
  for (const group of ['wheelFront', 'wheelRear'] as const) {
    add(group, 'tire', placed(new TorusGeometry(WHEEL_RADIUS - 0.035, 0.035, 8, 22), 0, 0, 0, 0, Math.PI / 2, 0))
    for (let i = 0; i < 3; i++) add(group, 'metal', placed(new BoxGeometry(0.012, (WHEEL_RADIUS - 0.04) * 2, 0.012), 0, 0, 0, (i * Math.PI) / 3, 0, 0))
    add(group, 'metal', placed(new CylinderGeometry(0.03, 0.03, 0.09, 8), 0, 0, 0, 0, 0, Math.PI / 2))
  }

  // 자리마다: 안장, 안장 기둥, 페달
  shape.seats.forEach((seatZ, index) => {
    const crankZ = seatZ + RIDE_POSE.crankZ
    add('body', 'saddle', placed(new BoxGeometry(0.17, 0.055, 0.25), 0, 0.43, seatZ - 0.07))
    add('body', 'frame', tube([0, RIDE_POSE.crankY, crankZ], [0, 0.42, seatZ - 0.07], 0.024))
    const group = index === 0 ? 'crank0' : 'crank1'
    const p = RIDE_POSE.pedal
    add(group, 'metal', placed(new CylinderGeometry(0.018, 0.018, 0.26, 6), 0, 0, 0, 0, 0, Math.PI / 2))
    add(group, 'metal', tube([-0.12, 0, 0], [-0.12, p, 0], 0.013))
    add(group, 'metal', tube([0.12, 0, 0], [0.12, -p, 0], 0.013))
    add(group, 'tire', placed(new BoxGeometry(0.09, 0.022, 0.07), -RIDE_POSE.pedalSide, p, 0))
    add(group, 'tire', placed(new BoxGeometry(0.09, 0.022, 0.07), RIDE_POSE.pedalSide, -p, 0))
  })

  // 몸체: 낮게 휘어 타기 쉬운 틀
  const lastSeat = shape.seats[shape.seats.length - 1]
  const rearAxle: [number, number, number] = [0, WHEEL_RADIUS, shape.rearZ]
  const head: [number, number, number] = [0, 0.48, 0.45]
  add('body', 'frame', tube(rearAxle, [0, RIDE_POSE.crankY, lastSeat + RIDE_POSE.crankZ]))
  add('body', 'frame', tube(rearAxle, [0, 0.42, lastSeat - 0.07], 0.018))
  add('body', 'frame', tube([0, RIDE_POSE.crankY, RIDE_POSE.crankZ], head, 0.028))
  add('body', 'frame', tube([0, 0.4, -0.06], [0, 0.56, 0.43], 0.02))
  if (kind === 'tandem') {
    // 두 자리를 잇는 틀과, 뒷사람의 손잡이
    add('body', 'frame', tube([0, RIDE_POSE.crankY, lastSeat + RIDE_POSE.crankZ], [0, RIDE_POSE.crankY, RIDE_POSE.crankZ], 0.028))
    add('body', 'frame', tube([0, 0.4, lastSeat - 0.06], [0, 0.36, RIDE_POSE.crankZ - 0.1], 0.02))
    add('body', 'metal', tube([0, 0.42, -0.07], [0, RIDE_POSE.barY, lastSeat + RIDE_POSE.barZ], 0.016))
    add('body', 'metal', tube([-0.25, RIDE_POSE.barY, lastSeat + RIDE_POSE.barZ], [0.25, RIDE_POSE.barY, lastSeat + RIDE_POSE.barZ], 0.016))
    for (const side of [-1, 1]) add('body', 'tire', tube([side * 0.17, RIDE_POSE.barY, lastSeat + RIDE_POSE.barZ], [side * 0.27, RIDE_POSE.barY, lastSeat + RIDE_POSE.barZ], 0.024))
  }
  // 앞: 앞바퀴를 잡는 포크, 손잡이 기둥, 손잡이
  add('body', 'frame', tube([0, 0.58, 0.42], [0, WHEEL_RADIUS, shape.frontZ], 0.024))
  add('body', 'metal', tube([0, 0.56, 0.425], [0, RIDE_POSE.barY, RIDE_POSE.barZ], 0.018))
  add('body', 'metal', tube([-0.25, RIDE_POSE.barY, RIDE_POSE.barZ], [0.25, RIDE_POSE.barY, RIDE_POSE.barZ], 0.016))
  for (const side of [-1, 1]) add('body', 'tire', tube([side * 0.17, RIDE_POSE.barY, RIDE_POSE.barZ], [side * 0.27, RIDE_POSE.barY, RIDE_POSE.barZ], 0.024))
  // 앞 바구니와 작은 등, 뒷바퀴 위의 짐받이
  add('body', 'basket', placed(new BoxGeometry(0.32, 0.19, 0.22), 0, 0.62, 0.6))
  add('body', 'lamp', placed(new SphereGeometry(0.035, 8, 6), 0, 0.5, 0.74))
  add('body', 'metal', placed(new BoxGeometry(0.1, 0.018, 0.36), 0, WHEEL_RADIUS * 2 + 0.05, shape.rearZ + 0.04))
  add('body', 'metal', tube([0, WHEEL_RADIUS * 2 + 0.05, shape.rearZ - 0.1], rearAxle, 0.01))
  return { parts, pivots }
}

interface BuiltBike {
  /** 묶음과 재질마다 합쳐 둔 도형 */
  pieces: { group: PartGroup; material: MaterialKey; geometry: BufferGeometry }[]
  pivots: Record<PartGroup, [number, number, number]>
}

/**
 * 자전거의 도형을 만든다.
 * @param moving true면 바퀴와 페달을 따로 두어 돌릴 수 있게 하고, false면 통째로 합친다(세워 둔 자전거).
 */
function buildBike(kind: BikeKind, moving: boolean): BuiltBike {
  const { parts, pivots } = bikeParts(kind)
  const buckets = new Map<string, { group: PartGroup; material: MaterialKey; list: BufferGeometry[] }>()
  for (const part of parts) {
    const group = moving ? part.group : 'body'
    if (!moving && part.group !== 'body') part.geometry.translate(...pivots[part.group])
    const key = `${group}/${part.material}`
    if (!buckets.has(key)) buckets.set(key, { group, material: part.material, list: [] })
    buckets.get(key)!.list.push(part.geometry)
  }
  const pieces = [...buckets.values()].map((bucket) => ({
    group: bucket.group,
    material: bucket.material,
    geometry: mergeGeometries(bucket.list.map((g) => (g.index ? g.toNonIndexed() : g)))!,
  }))
  return { pieces, pivots }
}

const built = new Map<string, BuiltBike>()
function getBike(kind: BikeKind, moving: boolean): BuiltBike {
  const key = `${kind}/${moving}`
  if (!built.has(key)) built.set(key, buildBike(kind, moving))
  return built.get(key)!
}

/** 재질 한 벌. parked가 true면 눈이 쌓인다(세워 둔 자전거) */
function makeMaterials(kind: BikeKind, parked: boolean) {
  const make = (color: string, roughness: number) => {
    const material = new MeshStandardMaterial({ color, roughness })
    addSnow(material, { snow: parked, warmth: 1.15, rim: 0.5 })
    return material
  }
  return {
    // 1인용은 빨강, 2인용은 초록
    frame: make(kind === 'solo' ? '#c8463d' : '#2f8463', 0.55),
    tire: make('#2b2622', 0.9),
    metal: make('#c9c2b6', 0.45),
    saddle: make('#5a3d2e', 0.8),
    basket: make('#c9a15f', 0.95),
    lamp: new MeshBasicMaterial({ color: '#000000' }),
  }
}

const materialSets = new Map<string, ReturnType<typeof makeMaterials>>()
function getMaterials(kind: BikeKind, parked: boolean) {
  const key = `${kind}/${parked}`
  if (!materialSets.has(key)) materialSets.set(key, makeMaterials(kind, parked))
  return materialSets.get(key)!
}

/** 밤이면 자전거의 작은 등이 켜진다. 프레임마다 한 번만 고치면 된다 */
function updateLamps() {
  for (const set of materialSets.values()) set.lamp.color.copy(LAMP_GLOW).multiplyScalar(env.lampLevel * 2.2)
}

/**
 * 자전거 한 대. drive를 주면 바퀴와 페달이 그 값에 맞춰 돈다.
 * 기준점은 운전하는 사람의 발밑(안장 바로 아래의 땅)이고, +z가 앞이다.
 */
export function BikeModel({ kind, drive, parked = false }: { kind: BikeKind; drive?: { roll: number; stride: number }; parked?: boolean }) {
  const bike = getBike(kind, !!drive)
  const materials = getMaterials(kind, parked)
  const wheelFront = useRef<Group>(null)
  const wheelRear = useRef<Group>(null)
  const crank0 = useRef<Group>(null)
  const crank1 = useRef<Group>(null)
  const refs = { body: null, wheelFront, wheelRear, crank0, crank1 }

  useFrame(() => {
    if (!drive) return
    const spin = drive.roll / WHEEL_RADIUS
    if (wheelFront.current) wheelFront.current.rotation.x = spin
    if (wheelRear.current) wheelRear.current.rotation.x = spin
    if (crank0.current) crank0.current.rotation.x = drive.stride
    if (crank1.current) crank1.current.rotation.x = drive.stride
  })

  const groups = [...new Set(bike.pieces.map((piece) => piece.group))]
  return (
    <>
      {groups.map((group) => (
        <group key={group} ref={refs[group]} position={bike.pivots[group]}>
          {bike.pieces
            .filter((piece) => piece.group === group)
            .map((piece) => (
              <mesh key={piece.material} geometry={piece.geometry} material={materials[piece.material]} castShadow={piece.material === 'frame'} />
            ))}
        </group>
      ))}
    </>
  )
}

/**
 * 캐릭터가 타고 있는 자전거. 캐릭터와 같은 묶음 안에 넣는다.
 * 타고 있지 않으면 아무것도 그리지 않는다(뒷자리에 탄 사람도 자전거는 운전하는 사람 쪽에서 그린다).
 */
export function RiddenBike({ character, drive }: { character: () => CharacterState | undefined; drive: { roll: number; stride: number } }) {
  const group = useRef<Group>(null)
  const [kind, setKind] = useState<BikeKind | null>(null)
  const grown = useRef(0)

  useFrame((_, delta) => {
    const ride = character()?.ride
    const now: BikeKind | null = ride === 'solo' || ride === 'tandem' ? ride : null
    if (now !== kind) {
      setKind(now)
      grown.current = 0
    }
    // 타는 순간 작게 나타나서 금세 제 크기가 된다.
    grown.current = MathUtils.damp(grown.current, 1, 12, Math.min(delta, 0.05))
    if (group.current) group.current.scale.setScalar(0.5 + 0.5 * grown.current)
  })

  if (!kind) return null
  return (
    <group ref={group}>
      <BikeModel kind={kind} drive={drive} />
    </group>
  )
}

/** 내린 자리에 서 있는 자전거. 1분이 지나면 작아지며 사라진다(거치대로 돌아간다) */
function LeftBikeView({ bike }: { bike: LeftBike }) {
  const group = useRef<Group>(null)
  useFrame(() => {
    if (!group.current) return
    const f = MathUtils.clamp((worldNow() - bike.leftAtMs - LEFT_BIKE_STAY_SECONDS * 1000) / (LEFT_BIKE_SECONDS * 1000), 0, 1)
    const size = 1 - MathUtils.smoothstep(f, 0.15, 1)
    group.current.visible = size > 0.01
    group.current.scale.setScalar(size)
    group.current.position.y = groundHeight(bike.x, bike.z) + f * 0.35
    group.current.rotation.y = bike.heading + f * 1.2
  })
  return (
    <group ref={group} position={[bike.x, groundHeight(bike.x, bike.z), bike.z]} rotation-y={bike.heading}>
      <BikeModel kind={bike.kind} />
    </group>
  )
}

/** 안내판의 그림: 손으로 그린 자전거 그림과 글자 */
function signTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const c = canvas.getContext('2d')!
  c.fillStyle = '#2f6f58'
  c.fillRect(0, 0, 256, 256)
  c.strokeStyle = '#f6ecd6'
  c.lineWidth = 9
  c.lineCap = 'round'
  c.lineJoin = 'round'
  // 바퀴 둘과 틀, 손잡이, 안장
  for (const x of [78, 178]) {
    c.beginPath()
    c.arc(x, 118, 36, 0, Math.PI * 2)
    c.stroke()
  }
  c.beginPath()
  c.moveTo(78, 118)
  c.lineTo(112, 70)
  c.lineTo(160, 70)
  c.lineTo(178, 118)
  c.moveTo(112, 70)
  c.lineTo(128, 118)
  c.lineTo(160, 70)
  c.lineTo(152, 48)
  c.lineTo(170, 44)
  c.moveTo(100, 62)
  c.lineTo(124, 62)
  c.stroke()
  c.fillStyle = '#f6ecd6'
  c.font = "700 44px system-ui, 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif"
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  // 글자만 쓴다(실제 로고는 넣지 않는다).
  c.fillText('따릉이', 128, 208)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function BikeRack({ rack }: { rack: BikeRackPlace }) {
  const root = useRef<Group>(null)
  const y = groundHeight(rack.x, rack.z)
  const materials = useMemo(() => {
    const metal = new MeshStandardMaterial({ color: '#8d8a84', roughness: 0.5 })
    addSnow(metal, { warmth: 1.1 })
    const post = new MeshStandardMaterial({ color: '#3b4a45', roughness: 0.7 })
    addSnow(post, { warmth: 1.1 })
    const texture = signTexture()
    const sign = new MeshStandardMaterial({ map: texture, roughness: 0.7, emissive: new Color('#ffffff'), emissiveMap: texture, emissiveIntensity: 0 })
    addSnow(sign, { snow: false, warmth: 1.1 })
    return { metal, post, sign }
  }, [])
  // 안내판이 서 있는 곳 (빛을 드리울 자리)
  const signAt = useMemo(
    () => ({
      x: rack.x + Math.cos(rack.heading) * BIKE_RACK.signSide,
      z: rack.z - Math.sin(rack.heading) * BIKE_RACK.signSide,
    }),
    [rack],
  )

  useFrame(() => {
    const me = viewPoint
    if (!root.current) return
    root.current.visible = Math.hypot(me.x - rack.x, me.z - rack.z) < SHOW_WITHIN
    if (!root.current.visible) return
    // 밤에는 안내판이 은은하게 빛나서 멀리서도 찾을 수 있다.
    materials.sign.emissiveIntensity = env.lampLevel * 0.75
    requestSpot(signAt.x, y + 1.6, signAt.z, 5, SIGN_GLOW, env.lampLevel * 0.5)
  })

  return (
    <group ref={root} position={[rack.x, y, rack.z]} rotation-y={rack.heading}>
      {/* 거치대: 낮은 가로대와 기둥 */}
      <mesh position={[-0.3, 0.42, -0.5]} rotation-z={Math.PI / 2} material={materials.metal} castShadow>
        <cylinderGeometry args={[0.03, 0.03, 3.3, 8]} />
      </mesh>
      {[-1.95, -1.2, -0.6, 0, 0.6, 1.35].map((side) => (
        <mesh key={side} position={[side, 0.21, -0.5]} material={materials.metal}>
          <cylinderGeometry args={[0.03, 0.03, 0.42, 8]} />
        </mesh>
      ))}
      {/* 세워 둔 자전거들: 1인용 세 대와 2인용 한 대 */}
      {BIKE_RACK.soloSides.map((side) => (
        <group key={side} position={[side, 0, -0.05]} rotation-z={0.06}>
          <BikeModel kind="solo" parked />
        </group>
      ))}
      <group position={[BIKE_RACK.tandemSide, 0, 0.3]} rotation-z={0.06}>
        <BikeModel kind="tandem" parked />
      </group>
      {/* 안내판 */}
      <mesh position={[BIKE_RACK.signSide, 0.95, 0]} material={materials.post} castShadow>
        <cylinderGeometry args={[0.04, 0.05, 1.9, 8]} />
      </mesh>
      <mesh position={[BIKE_RACK.signSide, 1.75, 0.06]} material={materials.sign}>
        <boxGeometry args={[0.62, 0.62, 0.05]} />
      </mesh>
    </group>
  )
}

/** 대여소의 거치대들과, 누가 내려서 세워 둔 자전거들 */
export function Bikes() {
  const left = useSyncExternalStore(subscribeLeftBikes, getLeftBikes)
  useFrame(updateLamps)
  // 벨: 울린 자리에서 소리가 나고, 손잡이 위에 작은 반짝임이 인다(소리를 꺼 둔 사람도 알아볼 수 있게).
  useEffect(
    () =>
      onBell((c) => {
        const at = getShown(c.id) ?? c
        const x = at.x + Math.sin(at.heading) * 0.55
        const z = at.z + Math.cos(at.heading) * 0.55
        audioEngine.bikeBell(x, z)
        emitSparkle({ x, y: groundHeight(x, z) + 1.15, z })
      }),
    [],
  )
  return (
    <>
      {BIKE_RACKS.map((rack, index) => (
        <BikeRack key={index} rack={rack} />
      ))}
      {left.map((bike) => (
        <LeftBikeView key={bike.id} bike={bike} />
      ))}
    </>
  )
}
