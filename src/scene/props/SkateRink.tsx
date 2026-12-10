/**
 * 스케이트장(여의도 맵): 강가에 붙은 얼음판.
 *
 * 그리는 것
 *  - 얼음: 강물보다 밝고 매끈한 판. 둘레 전구의 빛이 얼음에 길게 비친다(전구 밑에 놓은 빛 얼룩으로 흉내 낸다).
 *  - 둘레: 낮은 눈 둔덕과, 기둥 사이에 늘어뜨린 전구 줄. 강변의 단에서 내려오는 나무 경사로와 "스케이트장" 푯말.
 *  - 스케이트 자국: 얼음 위를 지나간 자리마다 가는 줄이 남았다가 20초에 걸쳐 사라진다(내 것도, 다른 사람 것도).
 *
 * 프레임마다 하는 일: 누가 누구와 손을 잡았는지 고친다(world/skate.ts).
 * 자리와 모양은 맵 묶음의 rink(maps/yeouido/play.ts)에 있다.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  InstancedBufferAttribute,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  type InstancedMesh,
} from 'three'
import { getShown } from '../../world/bikes'
import { isOnIce, RINK, tickSkatePairs } from '../../world/skate'
import { worldNow } from '../../world/time'
import { world } from '../../world/worldState'
import { env } from '../env'
import { addSnow } from '../snowMaterial'
import { GlowPoints, type GlowPoint } from './GlowPoints'

/** 전구 줄의 기둥 사이 거리(m)와 기둥의 높이(m) */
const POST_GAP = 7.5
const POST_HEIGHT = 2.7
/** 스케이트 자국: 칸의 수, 한 줄의 길이(m), 또렷한 시간과 흐려지는 시간(초) */
const MARKS = 600
const MARK_LENGTH = 0.55
const MARK_HOLD = 8
const MARK_FADE = 12
/** 전구의 색(따뜻한 흰색, 빨강, 초록, 금색) */
const BULB_COLORS: [number, number, number][] = [
  [1, 0.86, 0.6],
  [1, 0.35, 0.3],
  [0.4, 0.95, 0.5],
  [1, 0.72, 0.3],
]

const markVertex = /* glsl */ `
  attribute float aBorn;
  uniform float uNow;
  varying float vFade;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    float age = uNow - aBorn;
    vFade = aBorn < 0.0 ? 0.0 : (1.0 - smoothstep(${MARK_HOLD.toFixed(1)}, ${(MARK_HOLD + MARK_FADE).toFixed(1)}, age));
    gl_Position = vFade <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`
const markFragment = /* glsl */ `
  uniform float uLight;
  varying float vFade;
  varying vec2 vUv;
  void main() {
    // 양 끝이 가늘어지는 흰 줄(얼음이 긁힌 자국)
    float ends = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
    float across = 1.0 - abs(vUv.x - 0.5) * 2.0;
    float a = ends * across * vFade * 0.55;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vec3(0.92, 0.96, 1.0) * uLight, a);
  }
`

/** 푯말의 글자 그림 */
function signTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 160
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#2f5f8a'
  ctx.fillRect(0, 0, 512, 160)
  ctx.strokeStyle = '#f4f7fb'
  ctx.lineWidth = 8
  ctx.strokeRect(10, 10, 492, 140)
  ctx.font = "700 76px system-ui, 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif"
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#ffffff'
  ctx.fillText('스케이트장', 256, 86)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

export function SkateRink() {
  if (!RINK) return null
  return <Rink />
}

function Rink() {
  const rink = RINK!
  const [west, east, north, south] = rink.rect
  const ramp = rink.ramp
  const rampX = (ramp.rect[0] + ramp.rect[1]) / 2
  const rampWidth = ramp.rect[1] - ramp.rect[0]
  /** 경사로의 북쪽 끝(얼음에 닿는 곳)과, 6m 올라와 단의 높이가 되는 곳 */
  const rampNorth = ramp.rect[2]
  const rampTop = rampNorth + 6
  const marks = useRef<InstancedMesh>(null)
  const glow = useRef<InstancedMesh>(null)
  const dummy = useMemo(() => new Object3D(), [])
  const baseMs = useMemo(() => worldNow(), [])
  const trail = useRef({ next: 0, last: new Map<string, { x: number; z: number }>() })

  const materials = useMemo(() => {
    const make = (color: string, roughness: number, snow: boolean) => {
      const m = new MeshStandardMaterial({ color, roughness })
      addSnow(m, { snow, warmth: 1.1 })
      return m
    }
    const ice = new MeshStandardMaterial({ color: '#cfe4f1', roughness: 0.16, metalness: 0.05, emissive: new Color('#7fb4d8'), emissiveIntensity: 0.05 })
    addSnow(ice, { snow: false, warmth: 1.6 })
    return {
      ice,
      snow: make('#f1f5fa', 1, false),
      wood: make('#9a6a43', 0.85, true),
      post: make('#4a4038', 0.8, true),
      sign: new MeshBasicMaterial({ map: signTexture() }),
      marks: new ShaderMaterial({
        vertexShader: markVertex,
        fragmentShader: markFragment,
        uniforms: { uNow: { value: 0 }, uLight: { value: 1 } },
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
      glow: new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, fog: false }),
    }
  }, [])

  // 둘레의 기둥과 전구, 눈 둔덕의 자리. 경사로 앞은 비워 둔다.
  const layout = useMemo(() => {
    const posts: [number, number][] = []
    const edge = (x0: number, z0: number, x1: number, z1: number) => {
      const count = Math.max(Math.round(Math.hypot(x1 - x0, z1 - z0) / POST_GAP), 1)
      for (let i = 0; i < count; i++) posts.push([x0 + ((x1 - x0) * i) / count, z0 + ((z1 - z0) * i) / count])
    }
    // 얼음의 세 변(서, 북, 동)을 따라 한 바퀴. 남쪽은 강변의 단이라 세우지 않는다.
    const out = 0.9
    const bankZ = south - 1.5
    edge(west - out, bankZ, west - out, north - out)
    edge(west - out, north - out, east + out, north - out)
    edge(east + out, north - out, east + out, bankZ)
    posts.push([east + out, bankZ])

    const bulbs: GlowPoint[] = []
    const reflections: { x: number; z: number; color: [number, number, number] }[] = []
    let n = 0
    for (let i = 0; i < posts.length - 1; i++) {
      const [x0, z0] = posts[i]
      const [x1, z1] = posts[i + 1]
      const count = 7
      for (let k = 0; k <= count; k++) {
        const t = k / count
        // 기둥 사이에서 가운데가 처진다
        const sag = Math.sin(t * Math.PI) * 0.55
        const color = BULB_COLORS[n % BULB_COLORS.length]
        const x = x0 + (x1 - x0) * t
        const z = z0 + (z1 - z0) * t
        bulbs.push({ position: [x, rink.y + POST_HEIGHT - sag, z], color, size: 0.5, order: (n % 9) / 9 })
        // 전구의 빛이 얼음 안쪽으로 길게 비친다
        if (k % 2 === 0) {
          const inX = Math.min(Math.max(x, west + 1.6), east - 1.6)
          const inZ = Math.min(Math.max(z, north + 1.6), south - 3)
          reflections.push({ x: inX, z: inZ, color })
        }
        n++
      }
    }

    // 눈 둔덕: 얼음의 세 변을 따라 낮고 둥근 눈덩이를 촘촘히 둔다.
    const mounds: { x: number; z: number; size: number }[] = []
    const lump = (x: number, z: number, i: number) => mounds.push({ x, z, size: 0.75 + ((i * 37) % 10) / 22 })
    let m = 0
    for (let z = bankZ + 1; z > north - 0.4; z -= 1.05) {
      lump(west - 0.45, z, m++)
      lump(east + 0.45, z, m++)
    }
    for (let x = west - 0.4; x < east + 0.5; x += 1.05) lump(x, north - 0.45, m++)
    return { posts, bulbs, reflections, mounds }
  }, [west, east, north, south, rink.y])

  const mountMounds = (mesh: InstancedMesh | null) => {
    if (!mesh) return
    layout.mounds.forEach((mound, i) => {
      dummy.position.set(mound.x, rink.y - 0.05, mound.z)
      dummy.rotation.set(0, i * 1.7, 0)
      dummy.scale.set(mound.size, mound.size * 0.55, mound.size)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
  }
  const mountPosts = (mesh: InstancedMesh | null) => {
    if (!mesh) return
    layout.posts.forEach(([x, z], i) => {
      dummy.position.set(x, rink.y + POST_HEIGHT / 2 - 0.2, z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
  }
  const mountGlow = (mesh: InstancedMesh | null) => {
    ;(glow as { current: InstancedMesh | null }).current = mesh
    if (!mesh) return
    const color = new Color()
    layout.reflections.forEach((r, i) => {
      dummy.position.set(r.x, rink.y + 0.03, r.z)
      dummy.rotation.set(-Math.PI / 2, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      mesh.setColorAt(i, color.setRGB(r.color[0], r.color[1], r.color[2]))
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }

  const markGeometry = useMemo(() => {
    // 얼음에 눕힌 가는 줄. 길이 방향(+z)이 나아가는 방향이다.
    const g = new PlaneGeometry(0.07, MARK_LENGTH).rotateX(-Math.PI / 2)
    g.setAttribute('aBorn', new InstancedBufferAttribute(new Float32Array(MARKS).fill(-1), 1))
    return g
  }, [])
  /** 둥글고 가장자리가 부드러운 빛 얼룩 */
  const glowGeometry = useMemo(() => new PlaneGeometry(3.4, 3.4), [])
  const glowMap = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const ctx = canvas.getContext('2d')!
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(0.4, 'rgba(255,255,255,0.35)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 64, 64)
    return new CanvasTexture(canvas)
  }, [])
  materials.glow.map = glowMap

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const characters = world.getCharacters()
    tickSkatePairs(characters, dt)

    // 스케이트 자국: 얼음 위의 사람이 지난 자국에서 한 줄 길이만큼 나아가면 새 줄을 긋는다.
    const now = (worldNow() - baseMs) / 1000
    const born = markGeometry.getAttribute('aBorn') as InstancedBufferAttribute
    const t = trail.current
    let added = false
    for (const c of characters) {
      const pose = getShown(c.id) ?? c
      if (c.ride || !isOnIce(pose.x, pose.z)) {
        t.last.delete(c.id)
        continue
      }
      const last = t.last.get(c.id)
      if (!last) {
        t.last.set(c.id, { x: pose.x, z: pose.z })
        continue
      }
      const dx = pose.x - last.x
      const dz = pose.z - last.z
      const moved = Math.hypot(dx, dz)
      if (moved < MARK_LENGTH || !marks.current) continue
      if (moved < 3) {
        // 두 발의 자국이 번갈아 조금 옆으로 비껴 찍힌다
        const side = t.next % 2 === 0 ? 0.1 : -0.1
        dummy.position.set((pose.x + last.x) / 2 + (dz / moved) * side, rink.y + 0.025, (pose.z + last.z) / 2 - (dx / moved) * side)
        dummy.rotation.set(0, Math.atan2(dx, dz) + side * 1.2, 0)
        dummy.scale.set(1, 1, moved / MARK_LENGTH)
        dummy.updateMatrix()
        marks.current.setMatrixAt(t.next, dummy.matrix)
        born.setX(t.next, now)
        t.next = (t.next + 1) % MARKS
        added = true
      }
      last.x = pose.x
      last.z = pose.z
    }
    if (added && marks.current) {
      marks.current.instanceMatrix.needsUpdate = true
      born.needsUpdate = true
    }
    materials.marks.uniforms.uNow.value = now
    // 자국은 받는 빛만큼만 밝다(밤에는 어둡게)
    materials.marks.uniforms.uLight.value = Math.min(0.25 + env.look.ambientIntensity * 0.5 + env.look.lightIntensity * 0.35, 1)

    // 밤에는 얼음이 전구의 빛을 받아 은은하게 밝고, 전구 밑에 빛 얼룩이 비친다.
    const lamp = env.lampLevel
    materials.ice.emissiveIntensity = 0.05 + lamp * 0.16
    materials.glow.opacity = lamp * 0.3
  })

  const iceWidth = east - west
  const iceDepth = south - north
  return (
    <group>
      {/* 얼음판: 강변의 단 밑으로 조금 들어가게 깐다(틈이 보이지 않게) */}
      <mesh position={[(west + east) / 2, rink.y, (north + south) / 2 + 1.5]} rotation-x={-Math.PI / 2} material={materials.ice} receiveShadow>
        <planeGeometry args={[iceWidth + 1.2, iceDepth + 4]} />
      </mesh>
      {/* 얼음의 두께: 강물 쪽에서 보이는 옆면 */}
      <mesh position={[(west + east) / 2, rink.y - 0.3, north - 0.62]} material={materials.snow}>
        <boxGeometry args={[iceWidth + 1.4, 0.6, 0.2]} />
      </mesh>
      <mesh position={[west - 0.62, rink.y - 0.3, (north + south) / 2]} material={materials.snow}>
        <boxGeometry args={[0.2, 0.6, iceDepth + 1.4]} />
      </mesh>
      <mesh position={[east + 0.62, rink.y - 0.3, (north + south) / 2]} material={materials.snow}>
        <boxGeometry args={[0.2, 0.6, iceDepth + 1.4]} />
      </mesh>

      <instancedMesh ref={mountMounds} args={[undefined, undefined, layout.mounds.length]} material={materials.snow} frustumCulled={false}>
        <sphereGeometry args={[1, 10, 8]} />
      </instancedMesh>
      <instancedMesh ref={mountPosts} args={[undefined, undefined, layout.posts.length]} material={materials.post} frustumCulled={false}>
        <cylinderGeometry args={[0.06, 0.08, POST_HEIGHT + 0.4, 8]} />
      </instancedMesh>
      <GlowPoints points={layout.bulbs} intensity={1.3} twinkle={0.2} breathe={0.25} core={0.42} snowSpread={0.8} />
      <instancedMesh ref={mountGlow} args={[glowGeometry, materials.glow, layout.reflections.length]} frustumCulled={false} renderOrder={2} />

      {/* 경사로: 강변의 단에서 얼음까지. 양옆에 낮은 난간 */}
      <group position={[rampX, 0, 0]}>
        <mesh
          position={[0, (rink.y + ramp.topY) / 2 - 0.06, (rampNorth + rampTop) / 2]}
          rotation-x={-Math.atan2(ramp.topY - rink.y, rampTop - rampNorth)}
          material={materials.wood}
          receiveShadow
        >
          <boxGeometry args={[rampWidth, 0.12, Math.hypot(rampTop - rampNorth, ramp.topY - rink.y) + 0.3]} />
        </mesh>
        {/* 단 위로 이어지는 평평한 판(단의 가장자리까지) */}
        <mesh position={[0, ramp.topY - 0.05, rampTop + 1.6]} material={materials.wood} receiveShadow>
          <boxGeometry args={[rampWidth, 0.12, 3.4]} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh
            key={side}
            position={[(side * rampWidth) / 2, (rink.y + ramp.topY) / 2 + 0.55, (rampNorth + rampTop) / 2]}
            rotation-x={-Math.atan2(ramp.topY - rink.y, rampTop - rampNorth)}
            material={materials.post}
          >
            <boxGeometry args={[0.08, 0.08, Math.hypot(rampTop - rampNorth, ramp.topY - rink.y)]} />
          </mesh>
        ))}
        {[-1, 1].flatMap((side) =>
          [0, 0.5, 1].map((t) => (
            <mesh
              key={`${side}-${t}`}
              position={[(side * rampWidth) / 2, rink.y + (ramp.topY - rink.y) * t + 0.25, rampNorth + (rampTop - rampNorth) * t]}
              material={materials.post}
            >
              <boxGeometry args={[0.08, 0.7, 0.08]} />
            </mesh>
          )),
        )}
        {/* 입구의 푯말: 경사로 위쪽 옆에 서 있다. 남쪽(공원)에서 오는 사람이 읽는다 */}
        <group position={[rampWidth / 2 + 1.5, ramp.topY, rampTop + 2.2]}>
          <mesh position={[-0.95, 1.0, 0]} material={materials.post}>
            <boxGeometry args={[0.1, 2.0, 0.1]} />
          </mesh>
          <mesh position={[0.95, 1.0, 0]} material={materials.post}>
            <boxGeometry args={[0.1, 2.0, 0.1]} />
          </mesh>
          <mesh position={[0, 1.65, 0]} material={materials.wood}>
            <boxGeometry args={[2.2, 0.75, 0.08]} />
          </mesh>
          <mesh position={[0, 1.65, 0.045]} material={materials.sign}>
            <planeGeometry args={[2.05, 0.64]} />
          </mesh>
        </group>
      </group>

      <instancedMesh ref={marks} args={[markGeometry, materials.marks, MARKS]} frustumCulled={false} renderOrder={2} />
    </group>
  )
}
