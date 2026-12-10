/**
 * 빛 축제 조형물: 청계천 물 위에 띄운 별, 달, 눈꽃, 사슴, 선물 상자, 큰 등과 물가 통로의 빛의 터널.
 *
 * - 낮에는 불이 꺼진 뽀얀 구조물로 서 있고, 초저녁에 상류(서쪽)에서 하류(동쪽)로 하나씩 켜진다.
 * - 진짜 조명은 쓰지 않는다. 스스로 빛나는 재질과 전구 점, 물 위의 빛 웅덩이, 가짜 조명(requestSpot)으로 만든다.
 * - 별, 눈꽃, 선물 상자는 누가 가까이 오면 색이 바뀌고, 내가 다가갔을 때는 작은 유리 소리가 난다.
 * - 빛의 터널 안은 색이 천천히 바뀌어서, 지나가는 캐릭터가 그 색으로 물든다.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, CanvasTexture, Color, MeshBasicMaterial, MeshStandardMaterial, type Group, type Mesh } from 'three'
import { audioEngine } from '../../audio/audioEngine'
import { ACTIVE_MAP } from '../../maps'
import { listCharacters } from '../../world/characters'
import type { LightShape } from '../../world/placeTypes'
import { LIGHT_FESTIVAL, LIGHT_TUNNEL } from '../../world/places'
import { worldNow } from '../../world/time'
import { viewPoint } from '../../world/viewPoint'
import { groundHeight } from '../../world/walkArea'
import { env, lampOn } from '../env'
import { addSnow } from '../snowMaterial'
import { requestSpot } from '../warmLight'
import { Baked, DeerFigure, MoonFigure, SnowflakeFigure, StarFigure } from './figureShapes'
import { GlowPoints, type GlowPoint } from './GlowPoints'

/** 이 거리(m) 안에 누가 있으면 색이 바뀐다 */
const NEAR = 11
/** 이보다 먼 조형물은 몸체를 그리지 않는다(전구와 물 위의 빛만 남는다) */
const SHOW_WITHIN = 190

type RGB = [number, number, number]
const LOOKS: Record<LightShape, { main: string; accent: string; alt?: string; bulb: RGB }> = {
  star: { main: '#ffcf5a', accent: '#fff1c4', alt: '#ff9ec4', bulb: [1.0, 0.9, 0.62] },
  moon: { main: '#ffeeb0', accent: '#ffd46a', bulb: [1.0, 0.94, 0.74] },
  snowflake: { main: '#8fd0ff', accent: '#e6f5ff', alt: '#c7a4ff', bulb: [0.8, 0.92, 1.0] },
  deer: { main: '#ffdca0', accent: '#ffb46b', bulb: [1.0, 0.86, 0.6] },
  gift: { main: '#ff6058', accent: '#ffd46a', alt: '#62dc98', bulb: [1.0, 0.86, 0.6] },
  lantern: { main: '#ff8444', accent: '#ffe0a8', bulb: [1.0, 0.72, 0.42] },
}

/** 불이 꺼졌을 때의 색: 뽀얀 아크릴에 제 색이 옅게 비친다 */
function glowMaterial(color: string): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    color: new Color('#ecebe6').lerp(new Color(color), 0.22),
    roughness: 0.55,
    emissive: new Color(color),
    emissiveIntensity: 0,
  })
  addSnow(material, { snowAmount: 0.35, warmth: 0.4 })
  return material
}

let poolTexture: CanvasTexture | null = null
/** 물 위에 번지는 빛: 가운데가 밝고 가장자리로 사라지는 둥근 무늬 */
function getPoolTexture(): CanvasTexture {
  if (poolTexture) return poolTexture
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const c = canvas.getContext('2d')!
  const gradient = c.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.45)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = gradient
  c.fillRect(0, 0, 64, 64)
  poolTexture = new CanvasTexture(canvas)
  return poolTexture
}

/** 조형물의 윤곽을 따라 다는 전구의 자리 (조형물의 자기 자리 기준, y = 0이 물 위) */
function bulbSpots(shape: LightShape): [number, number, number][] {
  const spots: [number, number, number][] = []
  const both = (x: number, y: number, z: number) => {
    spots.push([x, y, z], [x, y, -z])
  }
  if (shape === 'star') {
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 1.75 : 0.82
      const angle = Math.PI / 2 + (i / 10) * Math.PI * 2
      both(Math.cos(angle) * r, 3.2 + Math.sin(angle) * r, 0.2)
    }
  } else if (shape === 'moon') {
    for (let i = 0; i <= 8; i++) {
      const angle = 0.35 + Math.PI * 0.32 + (i / 8) * Math.PI * 1.36
      both(Math.cos(angle) * 1.72 - 0.3, 3.2 + Math.sin(angle) * 1.72, 0.2)
    }
    both(1.05, 3.9, 0.16)
  } else if (shape === 'snowflake') {
    for (let i = 0; i < 6; i++) {
      const angle = Math.PI / 2 + (i / 6) * Math.PI * 2
      both(Math.cos(angle) * 1.85, 3.3 + Math.sin(angle) * 1.85, 0.16)
      both(Math.cos(angle) * 1.0, 3.3 + Math.sin(angle) * 1.0, 0.16)
    }
    both(0, 3.3, 0.2)
  } else if (shape === 'deer') {
    for (const [x, y] of [[1.2, 4.35], [1.45, 3.5], [1.05, 2.75], [0.3, 2.6], [-0.5, 2.6], [-1.1, 2.3], [-0.75, 1.1], [0.75, 1.1]] as const) both(x, y, 0.55)
  } else if (shape === 'gift') {
    for (const x of [-1.12, 1.12]) for (const y of [0.4, 2.62]) both(x, y, 1.12)
    for (const x of [-1.12, 0, 1.12]) both(x, 2.62, x === 0 ? 1.12 : 0)
    both(0, 3.2, 0.2)
  } else {
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2
      spots.push([Math.cos(angle) * 1.3, 2.25, Math.sin(angle) * 1.3])
    }
    spots.push([0, 3.85, 0], [0, 0.75, 0.75], [0, 0.75, -0.75])
  }
  return spots
}

function Figure({ shape, main, accent }: { shape: LightShape; main: MeshStandardMaterial; accent: MeshStandardMaterial }) {
  if (shape === 'star') {
    return (
      <group position={[0, 3.2, 0]}>
        <StarFigure material={main} radius={1.7} depth={0.26} />
        <mesh material={accent} position={[0, -1.95, 0]}>
          <cylinderGeometry args={[0.07, 0.09, 2.3, 8]} />
        </mesh>
      </group>
    )
  }
  if (shape === 'moon') {
    return (
      <group position={[0, 3.2, 0]}>
        <MoonFigure material={main} radius={1.7} depth={0.26} />
        <group position={[1.05, 0.7, 0]} rotation-z={0.3}>
          <StarFigure material={accent} radius={0.42} depth={0.2} />
        </group>
        <mesh material={accent} position={[-0.45, -2.3, 0]}>
          <cylinderGeometry args={[0.07, 0.09, 1.8, 8]} />
        </mesh>
      </group>
    )
  }
  if (shape === 'snowflake') {
    return (
      <group position={[0, 3.3, 0]}>
        <SnowflakeFigure material={main} radius={1.8} thick={0.17} />
        <mesh material={accent} position={[0, -2.5, 0]}>
          <cylinderGeometry args={[0.07, 0.09, 1.5, 8]} />
        </mesh>
      </group>
    )
  }
  if (shape === 'deer') {
    return (
      <group position={[0, 0.28, 0]} scale={1.6}>
        <DeerFigure material={main} />
        {/* 목에 두른 리본 */}
        <mesh material={accent} position={[0.66, 1.56, 0]} rotation-z={-0.45}>
          <cylinderGeometry args={[0.2, 0.21, 0.1, 12]} />
        </mesh>
      </group>
    )
  }
  if (shape === 'gift') {
    return (
      <group position={[0, 1.4, 0]}>
        <mesh material={main}>
          <boxGeometry args={[2.2, 2.2, 2.2]} />
        </mesh>
        <mesh material={accent}>
          <boxGeometry args={[2.26, 2.26, 0.34]} />
        </mesh>
        <mesh material={accent}>
          <boxGeometry args={[0.34, 2.26, 2.26]} />
        </mesh>
        {/* 리본 매듭: 고리 둘 */}
        {[-1, 1].map((side) => (
          <mesh key={side} material={accent} position={[side * 0.36, 1.42, 0]} rotation-z={side * 0.5}>
            <torusGeometry args={[0.34, 0.09, 8, 16]} />
          </mesh>
        ))}
      </group>
    )
  }
  // 큰 등: 둥근 몸통에 위아래 마개, 세로 살 여섯
  return (
    <group position={[0, 2.25, 0]}>
      <mesh material={main} scale={[1, 1.12, 1]}>
        <sphereGeometry args={[1.25, 20, 14]} />
      </mesh>
      {[1, -1].map((side) => (
        <mesh key={side} material={accent} position={[0, side * 1.36, 0]}>
          <cylinderGeometry args={[0.62, 0.62, 0.24, 16]} />
        </mesh>
      ))}
      {[0, 1, 2].map((k) => (
        <mesh key={k} material={accent} rotation-y={(k / 3) * Math.PI} scale={[1, 1.12, 1]}>
          <torusGeometry args={[1.27, 0.035, 6, 28]} />
        </mesh>
      ))}
      <mesh material={accent} position={[0, -1.78, 0]}>
        <cylinderGeometry args={[0.1, 0.12, 0.6, 8]} />
      </mesh>
    </group>
  )
}

function Sculpture({ shape, x, z, order, index }: { shape: LightShape; x: number; z: number; order: number; index: number }) {
  const body = useRef<Group>(null)
  const pool = useRef<Mesh>(null)
  const state = useRef({ near: 0, wasMe: false })
  const look = LOOKS[shape]
  const y = ACTIVE_MAP.waterHeight ?? groundHeight(x, z)

  const made = useMemo(() => {
    const float = new MeshStandardMaterial({ color: '#4a5058', roughness: 0.9 })
    addSnow(float, { snowAmount: 0.9 })
    return {
      main: glowMaterial(look.main),
      accent: glowMaterial(look.accent),
      float,
      pool: new MeshBasicMaterial({ map: getPoolTexture(), transparent: true, blending: AdditiveBlending, depthWrite: false, color: '#000000' }),
      base: new Color(look.main),
      alt: new Color(look.alt ?? look.main),
      now: new Color(look.main),
    }
  }, [look])

  const bulbs = useMemo<GlowPoint[]>(
    () => bulbSpots(shape).map((position) => ({ position, color: look.bulb, size: 0.42, order })),
    [shape, look, order],
  )

  useFrame((frame, delta) => {
    const s = state.current
    const lit = lampOn(env.lampLevel, order)
    if (body.current) body.current.visible = Math.hypot(viewPoint.x - x, viewPoint.z - z) < SHOW_WITHIN

    // 가까이에 누가 있으면 색이 바뀐다(모두의 화면에서 같이 바뀐다). 내가 다가갔을 때만 소리가 난다.
    let someone = false
    let me = false
    if (look.alt && lit > 0.5) {
      for (const c of listCharacters()) {
        if (Math.abs(c.x - x) > NEAR || Math.hypot(c.x - x, c.z - z) > NEAR) continue
        someone = true
        if (c.isLocal) me = true
      }
    }
    s.near += ((someone ? 1 : 0) - s.near) * Math.min(delta * 2.2, 1)
    if (me && !s.wasMe) audioEngine.lightTone(index, x, z)
    s.wasMe = me

    made.now.copy(made.base).lerp(made.alt, s.near)
    const breath = 0.92 + 0.08 * Math.sin(frame.clock.elapsedTime * 0.8 + index * 1.7)
    made.main.emissive.copy(made.now)
    made.main.emissiveIntensity = lit * 0.78 * breath
    made.accent.emissiveIntensity = lit * 0.7
    made.pool.color.copy(made.now).multiplyScalar(lit * 0.42 * breath)
    if (pool.current) pool.current.visible = lit > 0.01
    requestSpot(x, y + 2.6, z, 14, made.now, lit * 1.25)
  })

  return (
    <group position={[x, y, z]}>
      <group ref={body}>
        <Baked>
          {/* 물에 띄운 받침 */}
          <mesh material={made.float} position={[0, 0.1, 0]}>
            <cylinderGeometry args={[1.55, 1.7, 0.36, 20]} />
          </mesh>
          <Figure shape={shape} main={made.main} accent={made.accent} />
        </Baked>
      </group>
      {/* 물 위에 번지는 빛 */}
      <mesh ref={pool} material={made.pool} position={[0, 0.07, 0]} rotation-x={-Math.PI / 2} scale={[7.5, 11, 1]} renderOrder={2}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      <GlowPoints points={bulbs} intensity={1.3} twinkle={0.16} breathe={0.25} core={0.42} snowSpread={0.8} />
    </group>
  )
}

const TUNNEL_LEG = 0.9

/** 빛의 터널: 통로를 따라 아치가 줄지어 서고, 아치마다 색이 조금씩 달라 무지개처럼 이어진다 */
function Tunnel({ x0, x1, z, orderAt }: { x0: number; x1: number; z: number; orderAt: (x: number) => number }) {
  const body = useRef<Group>(null)
  const { radius, gap } = LIGHT_TUNNEL
  const centerX = (x0 + x1) / 2
  const y = groundHeight(centerX, z)
  const offsets = useMemo(() => {
    const count = Math.floor((x1 - x0) / gap) + 1
    return Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * gap)
  }, [x0, x1, gap])
  const frame = useMemo(() => {
    const material = new MeshStandardMaterial({ color: '#efe9dc', roughness: 0.6 })
    addSnow(material, { snowAmount: 0.5 })
    return material
  }, [])
  const tint = useMemo(() => [new Color(), new Color()], [])

  const bulbs = useMemo(() => {
    const points: GlowPoint[] = []
    const color = new Color()
    offsets.forEach((along, a) => {
      // 아치마다 색이 조금씩 달라진다 (부드러운 파스텔 무지개)
      color.setHSL(a / offsets.length, 0.62, 0.66)
      const rgb: RGB = [color.r, color.g, color.b]
      const order = orderAt(centerX + along)
      for (let i = 0; i <= 12; i++) {
        const angle = (i / 12) * Math.PI
        points.push({ position: [along, TUNNEL_LEG + Math.sin(angle) * radius, Math.cos(angle) * radius], color: rgb, size: 0.36, order })
      }
      for (const side of [-1, 1]) {
        for (const h of [0.25, 0.6]) points.push({ position: [along, h, side * radius], color: rgb, size: 0.3, order })
      }
      // 아치 사이를 잇는 전구 줄 세 가닥
      if (a < offsets.length - 1) {
        for (const angle of [Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75]) {
          for (const t of [0.33, 0.66]) {
            points.push({
              position: [along + gap * t, TUNNEL_LEG + Math.sin(angle) * radius - 0.06, Math.cos(angle) * radius],
              color: [1.0, 0.92, 0.78],
              size: 0.22,
              order,
            })
          }
        }
      }
    })
    return points
  }, [offsets, radius, gap, centerX, orderAt])

  useFrame(() => {
    if (body.current) body.current.visible = Math.hypot(viewPoint.x - centerX, viewPoint.z - z) < SHOW_WITHIN
    // 터널 안의 빛: 앞쪽 절반과 뒤쪽 절반의 색이 다르고, 둘 다 천천히 바뀐다. 지나가는 캐릭터가 이 색으로 물든다.
    const turn = worldNow() / 1000 / 36
    const quarter = (x1 - x0) / 4
    for (let k = 0; k < 2; k++) {
      const spotX = centerX + (k === 0 ? -quarter : quarter)
      tint[k].setHSL((turn + k * 0.38) % 1, 0.85, 0.52)
      requestSpot(spotX, y + 2.7, z, 9, tint[k], lampOn(env.lampLevel, orderAt(spotX)) * 0.6)
    }
  })

  return (
    <group position={[centerX, y, z]}>
      <group ref={body}>
        <Baked>
          {offsets.map((along) => (
            <group key={along} position={[along, 0, 0]} rotation-y={Math.PI / 2}>
              <mesh position={[0, TUNNEL_LEG, 0]} material={frame}>
                <torusGeometry args={[radius, 0.045, 6, 24, Math.PI]} />
              </mesh>
              {[-1, 1].map((side) => (
                <mesh key={side} position={[side * radius, TUNNEL_LEG / 2, 0]} material={frame}>
                  <cylinderGeometry args={[0.045, 0.06, TUNNEL_LEG, 8]} />
                </mesh>
              ))}
            </group>
          ))}
        </Baked>
      </group>
      <GlowPoints points={bulbs} intensity={1.0} twinkle={0.12} breathe={0.3} core={0.36} snowSpread={0.8} />
    </group>
  )
}

export function LightFestival() {
  const festival = LIGHT_FESTIVAL
  // 켜지는 차례: 서쪽 끝(상류)이 0, 동쪽 끝(하류)이 1에 가깝다
  const orderAt = useMemo(() => {
    const xs = festival ? festival.sculptures.map((s) => s.x) : [0]
    const west = Math.min(...xs)
    const span = Math.max(Math.max(...xs) - west, 1)
    return (x: number) => Math.min(Math.max((x - west) / span, 0), 1) * 0.95
  }, [festival])
  if (!festival) return null
  return (
    <>
      {festival.sculptures.map((s, index) => (
        <Sculpture key={index} shape={s.shape} x={s.x} z={s.z} order={orderAt(s.x)} index={index} />
      ))}
      {festival.tunnel && <Tunnel {...festival.tunnel} orderAt={orderAt} />}
    </>
  )
}
