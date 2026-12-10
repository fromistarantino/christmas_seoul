/**
 * 버스의 실내: 바닥, 벽과 창틀, 김 서린 유리, 좌석 12개, 손잡이, 따뜻한 천장 조명, 운전석, 문.
 * 전부 상자와 원기둥 같은 단순한 도형으로 만든다(받은 에셋이 아니다).
 * 버스는 장면의 원점에 서 있고 +z가 앞, -x가 문이 있는 오른쪽이다. 크기는 rideState.ts에 있다.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  MathUtils,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  SRGBColorSpace,
  TorusGeometry,
  type Group,
  type InstancedMesh,
  type PointLight,
} from 'three'
import { env } from '../scene/env'
import { stopName } from '../world/busTrip'
import { CEILING_Y, FLOOR_Y, HALF_LENGTH, HALF_WIDTH, RIDE_SPEED, SEATS, SEAT_HEIGHT, ride } from './rideState'

/** 창의 아래쪽과 위쪽 높이(m) */
const SILL_Y = FLOOR_Y + 0.82
const HEAD_Y = CEILING_Y - 0.32
/** 문의 자리(앞뒤)와 폭(m): 정류장의 문 자리(places.ts의 doorForward)와 같다 */
const DOOR_Z = 3.6
const DOOR_WIDTH = 1.2
/** 창 사이의 기둥이 서는 자리(앞뒤) */
const PILLARS_LEFT = [-5.45, -3.8, -2.2, -0.6, 1.0, 2.6, 4.0, 5.45]
const PILLARS_RIGHT = [-5.45, -3.8, -2.2, -0.6, 1.0, 2.6, DOOR_Z - DOOR_WIDTH / 2 - 0.05, DOOR_Z + DOOR_WIDTH / 2 + 0.05, 5.45]

function hash(n: number): number {
  const s = Math.sin(n * 91.7 + 13.3) * 43758.5453
  return s - Math.floor(s)
}

/** 김 서린 유리의 그림: 아래와 가장자리가 뿌옇고, 가운데는 손으로 닦은 듯 맑다 */
function frostTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, 256, 256)
  // 전체에 아주 옅은 김
  ctx.fillStyle = 'rgba(235, 242, 250, 0.03)'
  ctx.fillRect(0, 0, 256, 256)
  // 아래에서 올라오는 김
  const rise = ctx.createLinearGradient(0, 256, 0, 60)
  rise.addColorStop(0, 'rgba(240, 246, 252, 0.5)')
  rise.addColorStop(0.4, 'rgba(240, 246, 252, 0.1)')
  rise.addColorStop(1, 'rgba(240, 246, 252, 0)')
  ctx.fillStyle = rise
  ctx.fillRect(0, 0, 256, 256)
  // 네 귀퉁이의 성에
  for (const [cx, cy] of [[0, 0], [256, 0], [0, 256], [256, 256]]) {
    const corner = ctx.createRadialGradient(cx, cy, 0, cx, cy, 120)
    corner.addColorStop(0, 'rgba(245, 250, 255, 0.45)')
    corner.addColorStop(1, 'rgba(245, 250, 255, 0)')
    ctx.fillStyle = corner
    ctx.fillRect(0, 0, 256, 256)
  }
  // 물방울이 흘러내린 자국: 김이 걷힌 가는 줄
  ctx.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 9; i++) {
    const x = 20 + hash(i) * 216
    const top = 90 + hash(i + 20) * 90
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'
    ctx.fillRect(x, top, 2, 256 - top)
    ctx.beginPath()
    ctx.arc(x + 1, top, 3, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalCompositeOperation = 'source-over'
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** 앞 유리 위의 안내판: 다음 정류장의 이름 */
function nextStopTexture(to: string): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 80
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#0b0d10'
  ctx.fillRect(0, 0, 512, 80)
  ctx.font = "600 30px system-ui, 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif"
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#ffb347'
  ctx.textAlign = 'center'
  ctx.fillText(`다음 정류장  ${stopName(to)}`, 256, 42)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

interface BusInteriorProps {
  /** 가는 곳(맵의 이름표) */
  to: string
  /** 사람이 앉아 있지 않은 자리를 눌렀을 때 */
  onPickSeat: (seat: number) => void
  /** 그 자리가 비어 있는지 */
  isFree: (seat: number) => boolean
}

export function BusInterior({ to, onPickSeat, isFree }: BusInteriorProps) {
  const lights = useRef<[PointLight | null, PointLight | null]>([null, null])
  const doorA = useRef<Group>(null)
  const doorB = useRef<Group>(null)
  const wiperA = useRef<Group>(null)
  const wiperB = useRef<Group>(null)
  const handles = useRef<(Group | null)[]>([])
  const bulbs = useRef<InstancedMesh>(null)
  const sway = useRef(0)

  const m = useMemo(() => {
    const frost = frostTexture()
    return {
      frost,
      floor: new MeshStandardMaterial({ color: '#4a4f5a', roughness: 0.85 }),
      aisle: new MeshStandardMaterial({ color: '#6b5a48', roughness: 0.8 }),
      wall: new MeshStandardMaterial({ color: '#e7e1d6', roughness: 0.9 }),
      trim: new MeshStandardMaterial({ color: '#39404d', roughness: 0.6 }),
      ceiling: new MeshStandardMaterial({ color: '#f1ece2', roughness: 0.95 }),
      seatRed: new MeshStandardMaterial({ color: '#b5453c', roughness: 0.95 }),
      seatGreen: new MeshStandardMaterial({ color: '#2f7d5c', roughness: 0.95 }),
      seatBase: new MeshStandardMaterial({ color: '#555b66', roughness: 0.7 }),
      metal: new MeshStandardMaterial({ color: '#c9ccd2', roughness: 0.5, metalness: 0.2 }),
      strap: new MeshStandardMaterial({ color: '#e9e2d0', roughness: 0.8 }),
      ring: new MeshStandardMaterial({ color: '#d6453c', roughness: 0.6 }),
      glass: new MeshBasicMaterial({ map: frost, transparent: true, depthWrite: false, side: DoubleSide }),
      lamp: new MeshBasicMaterial({ color: '#ffe2b0' }),
      sign: new MeshBasicMaterial({ map: nextStopTexture(to) }),
      bulb: new MeshBasicMaterial(),
      tree: new MeshStandardMaterial({ color: '#2f6b4a', roughness: 1 }),
      star: new MeshBasicMaterial({ color: '#ffd86a' }),
      dash: new MeshStandardMaterial({ color: '#2b2f38', roughness: 0.7 }),
    }
  }, [to])
  const g = useMemo(
    () => ({
      box: new BoxGeometry(1, 1, 1),
      rail: new CylinderGeometry(0.018, 0.018, 1, 8),
      ring: new TorusGeometry(0.065, 0.014, 8, 16),
    }),
    [],
  )
  useEffect(
    () => () => {
      for (const material of Object.values(m)) material.dispose()
      for (const geometry of Object.values(g)) geometry.dispose()
    },
    [m, g],
  )

  const BULB_COLORS = useMemo(() => [new Color('#ff6b5e'), new Color('#ffd45e'), new Color('#6ee08a'), new Color('#6fb8ff')], [])
  const BULBS_PER_SIDE = 16
  const scratch = useMemo(() => new Object3D(), [])
  const color = useMemo(() => new Color(), [])

  useEffect(() => {
    // 창 위를 따라 걸린 작은 전구들
    const mesh = bulbs.current
    if (!mesh) return
    let n = 0
    for (const side of [-1, 1]) {
      for (let i = 0; i < BULBS_PER_SIDE; i++) {
        const z = -5.1 + (i / (BULBS_PER_SIDE - 1)) * 8.1
        scratch.position.set(side * (HALF_WIDTH - 0.09), HEAD_Y - 0.05 - Math.abs(Math.sin(i * 1.57)) * 0.05, z)
        scratch.scale.setScalar(1)
        scratch.updateMatrix()
        mesh.setMatrixAt(n, scratch.matrix)
        mesh.setColorAt(n, BULB_COLORS[n % BULB_COLORS.length])
        n++
      }
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [BULB_COLORS, scratch])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const night = env.lampLevel
    // 실내등: 밤에는 따뜻하게 켜지고, 가로등 밑을 지날 때 잠깐 더 밝아진다.
    const glow = 3.2 - night * 1.4 + ride.lampFlash * 1.2
    for (const light of lights.current) if (light) light.intensity = glow
    m.lamp.color.setRGB(1.0 + night * 0.25, 0.86 + night * 0.1, 0.62)
    // 유리에 서린 김: 밤에는 실내등을 받아 어슴푸레하게만 보인다
    m.glass.color.setScalar(1 - night * 0.62)
    // 전구가 저마다의 박자로 반짝인다
    const mesh = bulbs.current
    if (mesh) {
      for (let i = 0; i < BULBS_PER_SIDE * 2; i++) {
        const twinkle = 0.65 + 0.35 * Math.sin(t * (1.3 + hash(i) * 1.6) + i * 2.1)
        color.copy(BULB_COLORS[i % BULB_COLORS.length]).multiplyScalar((0.7 + night * 1.5) * twinkle)
        mesh.setColorAt(i, color)
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
    // 문: 두 짝이 앞뒤로 갈라지며 열린다
    const open = MathUtils.smoothstep(ride.door, 0, 1) * (DOOR_WIDTH / 2 - 0.04)
    if (doorA.current) doorA.current.position.z = DOOR_Z - DOOR_WIDTH / 4 - open
    if (doorB.current) doorB.current.position.z = DOOR_Z + DOOR_WIDTH / 4 + open
    // 와이퍼: 눈을 쓸며 천천히 오간다
    const wipe = Math.sin(t * 2.1) * 0.75
    if (wiperA.current) wiperA.current.rotation.z = wipe
    if (wiperB.current) wiperB.current.rotation.z = wipe
    // 손잡이: 떠나고 설 때 앞뒤로 쏠리고, 달릴 때는 조금씩 흔들린다
    sway.current = MathUtils.damp(sway.current, MathUtils.clamp(-ride.accel * 0.09, -0.5, 0.5), 3, dt)
    const run = ride.speed / RIDE_SPEED
    handles.current.forEach((handle, i) => {
      if (!handle) return
      handle.rotation.x = sway.current + Math.sin(t * 2.6 + i * 1.3) * 0.05 * run
      handle.rotation.z = Math.sin(t * 1.9 + i * 0.7) * 0.06 * run
    })
  })

  const wallHeight = SILL_Y - FLOOR_Y
  const over = (e: ThreeEvent<PointerEvent>, seat: number) => {
    e.stopPropagation()
    document.body.style.cursor = isFree(seat) ? 'pointer' : ''
  }
  const out = () => {
    document.body.style.cursor = ''
  }
  useEffect(() => out, [])

  return (
    <group>
      {/* 실내등 두 개: 그림자는 만들지 않는다 */}
      <pointLight ref={(light) => void (lights.current[0] = light)} position={[0, CEILING_Y - 0.25, 2.4]} color="#ffd9a8" distance={9} decay={1.5} />
      <pointLight ref={(light) => void (lights.current[1] = light)} position={[0, CEILING_Y - 0.25, -2.6]} color="#ffd9a8" distance={9} decay={1.5} />

      {/* 바닥과 가운데 통로 */}
      <mesh geometry={g.box} material={m.floor} position={[0, FLOOR_Y - 0.06, 0]} scale={[HALF_WIDTH * 2, 0.12, HALF_LENGTH * 2]} />
      <mesh geometry={g.box} material={m.aisle} position={[0, FLOOR_Y + 0.004, -0.3]} scale={[0.62, 0.01, HALF_LENGTH * 2 - 1.2]} />
      {/* 천장 */}
      <mesh geometry={g.box} material={m.ceiling} position={[0, CEILING_Y + 0.05, 0]} scale={[HALF_WIDTH * 2 + 0.2, 0.1, HALF_LENGTH * 2 + 0.2]} />
      {/* 천장의 긴 등 두 줄 */}
      {[-0.75, 0.75].map((x) => (
        <mesh key={x} geometry={g.box} material={m.lamp} position={[x, CEILING_Y - 0.02, -0.4]} scale={[0.14, 0.03, 8.4]} />
      ))}

      {/* 왼쪽 벽(+x): 창 아래의 벽, 창 위의 띠, 기둥, 유리 */}
      <mesh geometry={g.box} material={m.wall} position={[HALF_WIDTH + 0.05, FLOOR_Y + wallHeight / 2, 0]} scale={[0.1, wallHeight, HALF_LENGTH * 2]} />
      <mesh geometry={g.box} material={m.wall} position={[HALF_WIDTH + 0.05, (HEAD_Y + CEILING_Y) / 2, 0]} scale={[0.1, CEILING_Y - HEAD_Y, HALF_LENGTH * 2]} />
      {PILLARS_LEFT.map((z) => (
        <mesh key={z} geometry={g.box} material={m.trim} position={[HALF_WIDTH + 0.04, (SILL_Y + HEAD_Y) / 2, z]} scale={[0.1, HEAD_Y - SILL_Y, 0.12]} />
      ))}
      <mesh material={m.glass} position={[HALF_WIDTH + 0.06, (SILL_Y + HEAD_Y) / 2, 0]} rotation-y={-Math.PI / 2}>
        <planeGeometry args={[HALF_LENGTH * 2, HEAD_Y - SILL_Y]} />
      </mesh>

      {/* 오른쪽 벽(-x): 문 자리만 비워 둔다 */}
      {[
        [-HALF_LENGTH, DOOR_Z - DOOR_WIDTH / 2],
        [DOOR_Z + DOOR_WIDTH / 2, HALF_LENGTH],
      ].map(([from, to2]) => (
        <group key={from}>
          <mesh geometry={g.box} material={m.wall} position={[-HALF_WIDTH - 0.05, FLOOR_Y + wallHeight / 2, (from + to2) / 2]} scale={[0.1, wallHeight, to2 - from]} />
          <mesh material={m.glass} position={[-HALF_WIDTH - 0.06, (SILL_Y + HEAD_Y) / 2, (from + to2) / 2]} rotation-y={Math.PI / 2}>
            <planeGeometry args={[to2 - from, HEAD_Y - SILL_Y]} />
          </mesh>
        </group>
      ))}
      <mesh geometry={g.box} material={m.wall} position={[-HALF_WIDTH - 0.05, (HEAD_Y + CEILING_Y) / 2, 0]} scale={[0.1, CEILING_Y - HEAD_Y, HALF_LENGTH * 2]} />
      {PILLARS_RIGHT.map((z) => (
        <mesh key={z} geometry={g.box} material={m.trim} position={[-HALF_WIDTH - 0.04, (SILL_Y + HEAD_Y) / 2, z]} scale={[0.1, HEAD_Y - SILL_Y, 0.12]} />
      ))}
      {/* 문 두 짝: 아래는 판, 위는 유리 */}
      {[doorA, doorB].map((ref, i) => (
        <group key={i} ref={ref} position={[-HALF_WIDTH - 0.05, 0, DOOR_Z]}>
          <mesh geometry={g.box} material={m.trim} position={[0, FLOOR_Y + 0.42, 0]} scale={[0.06, 0.84, DOOR_WIDTH / 2 - 0.02]} />
          <mesh geometry={g.box} material={m.trim} position={[0, HEAD_Y - 0.03, 0]} scale={[0.06, 0.06, DOOR_WIDTH / 2 - 0.02]} />
          <mesh material={m.glass} position={[0, (SILL_Y + HEAD_Y) / 2, 0]} rotation-y={Math.PI / 2}>
            <planeGeometry args={[DOOR_WIDTH / 2 - 0.02, HEAD_Y - SILL_Y]} />
          </mesh>
        </group>
      ))}

      {/* 뒷벽과 뒷유리 */}
      <mesh geometry={g.box} material={m.wall} position={[0, FLOOR_Y + wallHeight / 2 + 0.15, -HALF_LENGTH - 0.05]} scale={[HALF_WIDTH * 2, wallHeight + 0.3, 0.1]} />
      <mesh geometry={g.box} material={m.wall} position={[0, (HEAD_Y + CEILING_Y) / 2, -HALF_LENGTH - 0.05]} scale={[HALF_WIDTH * 2, CEILING_Y - HEAD_Y, 0.1]} />
      <mesh material={m.glass} position={[0, (SILL_Y + HEAD_Y) / 2 + 0.15, -HALF_LENGTH - 0.06]}>
        <planeGeometry args={[HALF_WIDTH * 2, HEAD_Y - SILL_Y - 0.3]} />
      </mesh>

      {/* 앞: 계기판, 앞 유리, 그 위의 안내판, 와이퍼 */}
      <mesh geometry={g.box} material={m.dash} position={[0, FLOOR_Y + 0.42, HALF_LENGTH - 0.12]} scale={[HALF_WIDTH * 2, 0.84, 0.36]} />
      <mesh geometry={g.box} material={m.wall} position={[0, (HEAD_Y + CEILING_Y) / 2, HALF_LENGTH + 0.05]} scale={[HALF_WIDTH * 2, CEILING_Y - HEAD_Y, 0.1]} />
      {[-HALF_WIDTH, HALF_WIDTH].map((x) => (
        <mesh key={x} geometry={g.box} material={m.trim} position={[x, (SILL_Y + HEAD_Y) / 2, HALF_LENGTH + 0.04]} scale={[0.14, HEAD_Y - SILL_Y, 0.12]} />
      ))}
      <mesh material={m.glass} position={[0, (SILL_Y + HEAD_Y) / 2, HALF_LENGTH + 0.06]}>
        <planeGeometry args={[HALF_WIDTH * 2, HEAD_Y - SILL_Y]} />
      </mesh>
      <mesh material={m.sign} position={[0, CEILING_Y - 0.14, HALF_LENGTH - 0.02]} rotation-y={Math.PI}>
        <planeGeometry args={[1.5, 0.23]} />
      </mesh>
      {[
        [wiperA, -0.55],
        [wiperB, 0.55],
      ].map(([ref, x]) => (
        <group key={x as number} ref={ref as React.RefObject<Group>} position={[x as number, SILL_Y + 0.04, HALF_LENGTH + 0.1]}>
          <mesh geometry={g.box} material={m.dash} position={[0, 0.42, 0]} scale={[0.03, 0.84, 0.02]} />
        </group>
      ))}
      {/* 운전대 */}
      <group position={[0.8, FLOOR_Y + 1.02, HALF_LENGTH - 0.42]} rotation-x={-1.05}>
        <mesh material={m.dash}>
          <torusGeometry args={[0.2, 0.022, 8, 20]} />
        </mesh>
        <mesh geometry={g.rail} material={m.dash} rotation-z={Math.PI / 2} scale={[1, 0.38, 1]} />
      </group>
      {/* 운전석과 객실 사이의 낮은 칸막이 */}
      <mesh geometry={g.box} material={m.trim} position={[0.82, FLOOR_Y + 0.55, 3.55]} scale={[1.05, 1.1, 0.05]} />

      {/* 좌석: 앉는 판, 등받이, 받침. 누르면 그 자리로 옮겨 앉는다 */}
      {SEATS.map((seat, i) => {
        const fabric = Math.floor(i / 2) % 2 === 0 ? m.seatRed : m.seatGreen
        return (
          <group key={i} position={[seat.x, FLOOR_Y, seat.z]}>
            <mesh geometry={g.box} material={m.seatBase} position={[0, (SEAT_HEIGHT - 0.1) / 2, -0.02]} scale={[0.4, SEAT_HEIGHT - 0.1, 0.36]} />
            <mesh geometry={g.box} material={fabric} position={[0, SEAT_HEIGHT - 0.05, 0]} scale={[0.62, 0.1, 0.52]} />
            <mesh geometry={g.box} material={fabric} position={[0, SEAT_HEIGHT + 0.33, -0.31]} scale={[0.62, 0.72, 0.1]} />
            {/* 등받이 위의 손잡이 */}
            <mesh geometry={g.rail} material={m.metal} position={[0, SEAT_HEIGHT + 0.73, -0.31]} rotation-z={Math.PI / 2} scale={[1, 0.56, 1]} />
            {/* 누르는 자리(보이지 않는다) */}
            <mesh
              position={[0, SEAT_HEIGHT + 0.35, -0.05]}
              scale={[0.66, 0.9, 0.62]}
              geometry={g.box}
              visible={false}
              onPointerOver={(e) => over(e, i)}
              onPointerOut={out}
              onClick={(e) => {
                e.stopPropagation()
                // 끌어서 둘러본 것은 누른 것으로 치지 않는다
                if (e.delta < 6 && isFree(i)) onPickSeat(i)
              }}
            />
          </group>
        )
      })}

      {/* 손잡이: 천장의 긴 봉 두 줄에 매달려 있다 */}
      {[-0.36, 0.36].map((x, row) => (
        <group key={x}>
          <mesh geometry={g.rail} material={m.metal} position={[x, CEILING_Y - 0.16, -0.6]} rotation-x={Math.PI / 2} scale={[1, 8.4, 1]} />
          {Array.from({ length: 7 }, (_, i) => (
            <group key={i} ref={(node) => void (handles.current[row * 7 + i] = node)} position={[x, CEILING_Y - 0.16, -4.2 + i * 1.2]}>
              <mesh geometry={g.box} material={m.strap} position={[0, -0.13, 0]} scale={[0.03, 0.24, 0.012]} />
              <mesh geometry={g.ring} material={m.ring} position={[0, -0.31, 0]} rotation-y={Math.PI / 2} />
            </group>
          ))}
        </group>
      ))}

      {/* 창 위의 색 전구 */}
      <instancedMesh ref={bulbs} args={[undefined, m.bulb, BULBS_PER_SIDE * 2]} frustumCulled={false}>
        <sphereGeometry args={[0.035, 8, 6]} />
      </instancedMesh>

      {/* 맨 뒤의 작은 트리 */}
      <group position={[0, FLOOR_Y, -HALF_LENGTH + 0.55]}>
        <mesh geometry={g.box} material={m.seatBase} position={[0, 0.12, 0]} scale={[0.3, 0.24, 0.3]} />
        {[0, 1, 2].map((i) => (
          <mesh key={i} material={m.tree} position={[0, 0.5 + i * 0.3, 0]}>
            <coneGeometry args={[0.42 - i * 0.1, 0.5, 9]} />
          </mesh>
        ))}
        <mesh material={m.star} position={[0, 1.42, 0]}>
          <octahedronGeometry args={[0.08]} />
        </mesh>
      </group>
    </group>
  )
}
