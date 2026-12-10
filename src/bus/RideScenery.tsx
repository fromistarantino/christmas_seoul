/**
 * 버스 창밖의 풍경. 버스는 원점에 서 있고(+z가 앞), 풍경이 달려온 거리(ride.dist)만큼 뒤로 흘러간다.
 *
 * 두 가지 길이 있다(rideState.ts의 planRoute).
 *  - bridge: 정류장 앞길 → 반포대교(실제 다리 모델의 한 토막을 이어 붙인다) → 건너편 정류장.
 *    다리 위에서는 양쪽이 강이고, 앞뒤의 강가에 불 켜진 건물들이 늘어서 있다.
 *  - riverside: 한강변 도로. 한쪽은 강(그 위를 다리들이 지나간다), 다른 쪽은 길가의 건물들이다.
 * 건물과 강은 텍스처 없이 셰이더로 그린다(창문 불빛, 물비늘). 건물은 그리기 한 번으로 묶어 그린다(인스턴싱).
 * 시간과 날씨는 세계의 것 그대로다(env): 낮에는 낮의 하늘, 밤에는 불 켜진 도시가 보인다.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Fog,
  InstancedBufferAttribute,
  MathUtils,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  RepeatWrapping,
  ShaderMaterial,
  SRGBColorSpace,
  type Group,
  type InstancedMesh,
  type Mesh,
} from 'three'
import { env } from '../scene/env'
import { Fireworks } from '../scene/Fireworks'
import { RainbowFountain } from '../scene/props/RainbowFountain'
import type { FountainShape } from '../world/fountain'
import { world } from '../world/worldState'
import { BRIDGE_START, ride } from './rideState'

const BRIDGE_URL = `${import.meta.env.BASE_URL}bus/bridge.glb`
useGLTF.preload(BRIDGE_URL)
/** 다리 토막의 길이(m)와, 토막을 옆으로 옮기는 거리(m): 버스가 다리의 오른쪽 차로를 달리게 한다 */
const PIECE_LENGTH = 120
const PIECE_SHIFT = 6.3
/** 다리의 양쪽 가장자리(m)와 차도의 가운데 */
const DECK_RIGHT = -10
const DECK_LEFT = 18
/** 강물의 높이(m): 다리 위에서 볼 때와 강변도로에서 볼 때 */
const RIVER_Y_BRIDGE = -15
const RIVER_Y_ROAD = -5
/** 가로등의 간격(m) */
const LAMP_GAP = 32

/** 0~1 사이의 정해진 값: 번호가 같으면 늘 같은 값 */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

const scratch = new Object3D()
const matrix = new Matrix4()

// ---------------------------------------------------------------- 함께 쓰는 값 (하늘색, 안개, 밤의 정도)

const shared = {
  uFog: { value: new Color() },
  uFogNear: { value: 60 },
  uFogFar: { value: 700 },
  uNight: { value: 0 },
  uLight: { value: new Color() },
  uSnow: { value: 0.7 },
  uTime: { value: 0 },
  uDist: { value: 0 },
}

const FOG_GLSL = /* glsl */ `
  uniform vec3 uFog;
  uniform float uFogNear;
  uniform float uFogFar;
  vec3 applyFog(vec3 color, float depth) {
    return mix(color, uFog, smoothstep(uFogNear, uFogFar, depth));
  }
`

// ---------------------------------------------------------------- 건물 (창문 불빛을 셰이더로 그린다)

function buildingMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uFog: shared.uFog, uFogNear: shared.uFogNear, uFogFar: shared.uFogFar, uNight: shared.uNight, uLight: shared.uLight, uSnow: shared.uSnow },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      varying vec2 vFace;
      varying float vSeed;
      varying float vTop;
      varying float vDepth;
      void main() {
        vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vec3 p = position * size;
        vFace = abs(normal.x) > 0.5 ? vec2(p.z, p.y) : vec2(p.x, p.y);
        vTop = normal.y;
        vSeed = aSeed;
        vec4 view = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vDepth = -view.z;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      uniform vec3 uLight;
      uniform float uSnow;
      varying vec2 vFace;
      varying float vSeed;
      varying float vTop;
      varying float vDepth;
      ${FOG_GLSL}
      float hash21(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      void main() {
        vec3 wall = mix(vec3(0.62, 0.63, 0.67), vec3(0.5, 0.46, 0.44), fract(vSeed * 7.31));
        vec3 color = wall * uLight;
        if (vTop > 0.5) {
          // 지붕에는 눈이 쌓여 있다
          color = mix(color, vec3(0.92, 0.94, 0.97) * uLight, uSnow);
        } else {
          vec2 grid = vFace / vec2(3.4, 3.6);
          vec2 cell = floor(grid);
          vec2 f = fract(grid);
          float window = step(0.2, f.x) * step(f.x, 0.8) * step(0.28, f.y) * step(f.y, 0.78);
          // 건물마다 다른 무늬가 되게 하는 수. 화소마다 조금씩 달라지지 않게 정수로 맞춘다
          float seed = floor(vSeed * 997.0 + 0.5);
          float lit = step(0.5, hash21(cell + seed));
          vec3 warm = mix(vec3(1.0, 0.76, 0.42), vec3(0.78, 0.88, 1.0), step(0.86, hash21(cell * 1.7 + seed)));
          vec3 glass = mix(wall * uLight * 0.5, warm * 1.7, lit * uNight);
          color = mix(color, glass, window);
        }
        gl_FragColor = vec4(applyFog(color, vDepth), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

interface Block {
  x: number
  z: number
  width: number
  depth: number
  height: number
  seed: number
}

/** 건물 무리를 묶어 그리는 틀. place가 매 프레임 자리를 정하면(달라지는 무리) 그대로 옮긴다 */
function Blocks({ count, fill, frame }: { count: number; fill?: (i: number) => Block; frame?: (set: (i: number, block: Block | null) => void) => void }) {
  const mesh = useRef<InstancedMesh>(null)
  const material = useMemo(buildingMaterial, [])
  const geometry = useMemo(() => {
    const box = new BoxGeometry(1, 1, 1)
    box.translate(0, 0.5, 0)
    box.setAttribute('aSeed', new InstancedBufferAttribute(new Float32Array(count), 1))
    return box
  }, [count])
  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  const set = (i: number, block: Block | null) => {
    const target = mesh.current
    if (!target) return
    if (!block) {
      scratch.position.set(0, -500, 0)
      scratch.scale.setScalar(0.001)
    } else {
      scratch.position.set(block.x, -1, block.z)
      scratch.scale.set(block.width, block.height + 1, block.depth)
      ;(geometry.getAttribute('aSeed') as InstancedBufferAttribute).setX(i, block.seed)
    }
    scratch.updateMatrix()
    target.setMatrixAt(i, scratch.matrix)
  }

  useEffect(() => {
    if (!fill || !mesh.current) return
    for (let i = 0; i < count; i++) set(i, fill(i))
    mesh.current.instanceMatrix.needsUpdate = true
    geometry.getAttribute('aSeed').needsUpdate = true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fill, count])

  useFrame(() => {
    if (!frame || !mesh.current) return
    frame(set)
    mesh.current.instanceMatrix.needsUpdate = true
    geometry.getAttribute('aSeed').needsUpdate = true
  })

  return <instancedMesh ref={mesh} args={[geometry, material, count]} frustumCulled={false} />
}

/** 강 건너의 도시: 강가를 따라 길게 늘어선 건물들. along은 강가를 따라가는 쪽, away는 강에서 멀어지는 쪽 */
function bankBlock(i: number, salt: number): { along: number; away: number; width: number; depth: number; height: number; seed: number } {
  const r = (k: number) => hash(i * 7.13 + k + salt)
  const tall = r(1) > 0.8
  return {
    along: (r(2) - 0.5) * 3000,
    away: 25 + r(3) * 520,
    width: 22 + r(4) * 40,
    depth: 20 + r(5) * 30,
    height: tall ? 70 + r(6) * 90 : 18 + r(6) * 45,
    seed: r(7),
  }
}

// ---------------------------------------------------------------- 하늘, 강, 땅, 길

function Sky() {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        uniforms: { uZenith: { value: new Color() }, uHorizon: { value: new Color() } },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uZenith;
          uniform vec3 uHorizon;
          varying vec3 vDir;
          void main() {
            float up = clamp(vDir.y * 1.6, 0.0, 1.0);
            gl_FragColor = vec4(mix(uHorizon, uZenith, pow(up, 0.7)), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      }),
    [],
  )
  useFrame(() => {
    material.uniforms.uZenith.value.copy(env.look.zenith)
    material.uniforms.uHorizon.value.copy(env.look.horizon)
  })
  return (
    <mesh material={material} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[1800, 24, 12]} />
    </mesh>
  )
}

function River({ y }: { y: number }) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          uFog: shared.uFog,
          uFogNear: shared.uFogNear,
          uFogFar: shared.uFogFar,
          uNight: shared.uNight,
          uTime: shared.uTime,
          uDist: shared.uDist,
          uSky: { value: new Color() },
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorld;
          varying float vDepth;
          void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            vWorld = world.xyz;
            vec4 view = viewMatrix * world;
            vDepth = -view.z;
            gl_Position = projectionMatrix * view;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uNight;
          uniform float uTime;
          uniform float uDist;
          uniform vec3 uSky;
          varying vec3 vWorld;
          varying float vDepth;
          ${FOG_GLSL}
          float hash21(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }
          float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
          }
          void main() {
            // 강물은 세계에 붙어 있다: 버스가 달린 만큼 무늬가 뒤로 흐른다
            vec2 w = vWorld.xz + vec2(0.0, uDist);
            float ripple = noise(w * 0.07 + uTime * 0.15) * 0.6 + noise(w * 0.23 - uTime * 0.22) * 0.4;
            vec3 deep = mix(vec3(0.05, 0.09, 0.16), uSky * 0.55, 0.45);
            vec3 color = mix(deep, uSky * 0.85, 0.18 + ripple * 0.25);
            // 도시 불빛이 물비늘에 길게 비친다(밤에만)
            float streak = noise(vec2(w.x * 0.045, w.y * 0.012));
            float glint = smoothstep(0.62, 0.95, noise(vec2(w.x * 0.05, w.y * 0.9 + uTime * 0.7)));
            vec3 warm = mix(vec3(1.0, 0.72, 0.38), vec3(0.6, 0.8, 1.0), step(0.72, streak));
            color += warm * glint * smoothstep(0.35, 0.8, streak) * uNight * 0.9;
            gl_FragColor = vec4(applyFog(color, vDepth), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      }),
    [],
  )
  useFrame(() => {
    material.uniforms.uSky.value.copy(env.look.horizon)
  })
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, y, 0]} material={material} frustumCulled={false}>
      <planeGeometry args={[4200, 4200]} />
    </mesh>
  )
}

/** 눈 덮인 땅과 찻길이 쓰는 재질: 빛의 색을 따라가고 안개에 묻힌다 */
function useGroundMaterials() {
  return useMemo(() => {
    const snow = new MeshStandardMaterial({ color: '#eef1f6', roughness: 1 })
    // 찻길: 눈이 얇게 깔린 아스팔트에 바퀴 자국 두 줄과 흰 점선. 달리는 만큼 무늬가 흐른다
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 512
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#c9ced6'
    ctx.fillRect(0, 0, 256, 512)
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = hash(i) > 0.5 ? 'rgba(255,255,255,0.35)' : 'rgba(90,96,108,0.18)'
      ctx.fillRect(hash(i + 1000) * 256, hash(i + 2000) * 512, 2 + hash(i + 3000) * 5, 2 + hash(i + 4000) * 9)
    }
    // 차로마다 바퀴 자국: 눈이 눌려 아스팔트가 비친다
    for (const lane of [0.16, 0.5, 0.84]) {
      for (const side of [-0.055, 0.055]) {
        ctx.fillStyle = 'rgba(58, 62, 72, 0.6)'
        ctx.fillRect((lane + side) * 256 - 7, 0, 14, 512)
      }
    }
    ctx.fillStyle = 'rgba(250, 250, 250, 0.85)'
    for (const line of [0.33, 0.67]) for (let y = 0; y < 512; y += 256) ctx.fillRect(line * 256 - 2, y + 40, 4, 120)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.wrapS = texture.wrapT = RepeatWrapping
    texture.repeat.set(1, 30)
    texture.anisotropy = 8
    const road = new MeshStandardMaterial({ map: texture, roughness: 0.95 })
    return { snow, road, texture }
  }, [])
}

// ---------------------------------------------------------------- 반포대교

function BridgeDeck() {
  const gltf = useGLTF(BRIDGE_URL)
  const mesh = useRef<InstancedMesh>(null)
  const { geometry, material } = useMemo(() => {
    let found: Mesh | null = null
    gltf.scene.traverse((child) => {
      if ((child as Mesh).isMesh && !found) found = child as Mesh
    })
    const source = found as Mesh | null
    const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
    return { geometry: source ? source.geometry : new BufferGeometry(), material: mat }
  }, [gltf])
  const COUNT = 8

  useFrame(() => {
    const target = mesh.current
    if (!target) return
    // 버스 뒤 240m부터 앞으로 토막을 이어 붙인다. 다리의 구간(시작 ~ 끝) 밖의 토막은 숨긴다.
    const first = Math.floor((ride.dist - 2 * PIECE_LENGTH) / PIECE_LENGTH)
    for (let k = 0; k < COUNT; k++) {
      const at = (first + k) * PIECE_LENGTH
      const visible = at + PIECE_LENGTH > BRIDGE_START && at < ride.bridgeEnd
      // 토막이 다리의 구간을 넘으면 그만큼 잘라 낸 듯이 길이를 줄인다
      const from = Math.max(at, BRIDGE_START)
      const to = Math.min(at + PIECE_LENGTH, ride.bridgeEnd)
      if (!visible || to - from < 1) {
        matrix.makeScale(0.001, 0.001, 0.001).setPosition(0, -500, 0)
      } else {
        const scale = (to - from) / PIECE_LENGTH
        matrix.makeScale(1, 1, scale).setPosition(PIECE_SHIFT, 0, from - ride.dist)
      }
      target.setMatrixAt(k, matrix)
    }
    target.instanceMatrix.needsUpdate = true
  })

  return <instancedMesh ref={mesh} args={[geometry, material, COUNT]} frustumCulled={false} />
}

/** 길가의 가로등: 다리 위에서는 양쪽 가장자리에, 강변도로에서는 강 쪽 가장자리에 선다. 지나갈 때 불빛이 버스 안을 스친다 */
function RoadLamps({ onBridgeOnly, xs }: { onBridgeOnly: boolean; xs: number[] }) {
  const poles = useRef<InstancedMesh>(null)
  const heads = useRef<InstancedMesh>(null)
  const PER_SIDE = 16
  const count = PER_SIDE * xs.length
  const materials = useMemo(() => ({ pole: new MeshStandardMaterial({ color: '#4a505c', roughness: 0.6 }), head: new MeshBasicMaterial() }), [])

  useFrame(() => {
    if (!poles.current || !heads.current) return
    const on = env.lampLevel
    materials.head.color.setRGB(0.6 + on * 2.6, 0.55 + on * 1.9, 0.45 + on * 0.9)
    const first = Math.floor((ride.dist - 120) / LAMP_GAP)
    let flash = 0
    let n = 0
    for (const x of xs) {
      for (let k = 0; k < PER_SIDE; k++) {
        const at = (first + k) * LAMP_GAP + (x > 0 ? LAMP_GAP / 2 : 0)
        const z = at - ride.dist
        const visible = !onBridgeOnly || (at > BRIDGE_START + 6 && at < ride.bridgeEnd - 6)
        if (!visible) {
          matrix.makeScale(0.001, 0.001, 0.001).setPosition(0, -500, 0)
          poles.current.setMatrixAt(n, matrix)
          heads.current.setMatrixAt(n, matrix)
        } else {
          const lean = x > 0 ? -1 : 1
          matrix.makeScale(1, 1, 1).setPosition(x, 3.6, z)
          poles.current.setMatrixAt(n, matrix)
          matrix.makeScale(1, 1, 1).setPosition(x + lean * 1.4, 7.1, z)
          heads.current.setMatrixAt(n, matrix)
          // 가까운 쪽 가로등이 옆을 지나가는 순간 버스 안이 밝아진다
          flash = Math.max(flash, Math.exp(-(z * z) / 50) * (Math.abs(x) < 14 ? 1 : 0.5))
        }
        n++
      }
    }
    poles.current.instanceMatrix.needsUpdate = true
    heads.current.instanceMatrix.needsUpdate = true
    ride.lampFlash = flash * on
  })

  return (
    <>
      <instancedMesh ref={poles} args={[undefined, materials.pole, count]} frustumCulled={false}>
        <boxGeometry args={[0.18, 7.2, 0.18]} />
      </instancedMesh>
      <instancedMesh ref={heads} args={[undefined, materials.head, count]} frustumCulled={false}>
        <sphereGeometry args={[0.34, 10, 8]} />
      </instancedMesh>
    </>
  )
}

// ---------------------------------------------------------------- 멀리 보이는 것: 남산의 탑, 물 위의 섬

function TowerHill({ groupRef }: { groupRef?: React.Ref<Group> }) {
  const light = useRef<MeshBasicMaterial>(null)
  const hill = useMemo(() => new MeshStandardMaterial({ color: '#3b4a45', roughness: 1 }), [])
  const body = useMemo(() => new MeshStandardMaterial({ color: '#d9dde4', roughness: 0.6 }), [])
  useFrame((state) => {
    if (!light.current) return
    const on = env.lampLevel
    const pulse = 0.85 + 0.15 * Math.sin(state.clock.elapsedTime * 0.8)
    light.current.color.setRGB(0.5 + on * 1.8 * pulse, 0.45 + on * 1.0 * pulse, 0.5 + on * 1.4 * pulse)
  })
  return (
    <group ref={groupRef}>
      {/* 눈 덮인 낮은 산 */}
      <mesh position={[0, -40, 0]} scale={[420, 150, 300]} material={hill}>
        <sphereGeometry args={[1, 20, 12]} />
      </mesh>
      {/* 탑: 가는 기둥, 둥근 전망대, 뾰족한 끝 */}
      <mesh position={[0, 160, 0]} material={body}>
        <cylinderGeometry args={[3.2, 5, 110, 10]} />
      </mesh>
      <mesh position={[0, 216, 0]}>
        <cylinderGeometry args={[11, 8, 12, 14]} />
        <meshBasicMaterial ref={light} />
      </mesh>
      <mesh position={[0, 252, 0]} material={body}>
        <coneGeometry args={[2.4, 62, 8]} />
      </mesh>
    </group>
  )
}

function Islands({ groupRef }: { groupRef?: React.Ref<Group> }) {
  const materials = useMemo(() => [new MeshBasicMaterial(), new MeshBasicMaterial(), new MeshBasicMaterial()], [])
  const colors = useMemo(() => [new Color('#ff7fb8'), new Color('#6fd8ff'), new Color('#b28cff')], [])
  useFrame((state) => {
    const on = 0.25 + env.lampLevel * 1.5
    materials.forEach((material, i) => {
      // 색이 천천히 서로 넘어간다
      const a = colors[i]
      const b = colors[(i + 1) % colors.length]
      material.color.copy(a).lerp(b, 0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 0.3 + i * 2.1)).multiplyScalar(on)
    })
  })
  return (
    <group ref={groupRef}>
      {[[0, 0, 34], [70, 30, 26], [-60, 44, 20]].map(([x, z, r], i) => (
        <mesh key={i} position={[x, 0, z]} scale={[r, r * 0.42, r]} material={materials[i]}>
          <sphereGeometry args={[1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
      ))}
    </group>
  )
}

// ---------------------------------------------------------------- 정류장 (떠나는 곳과 내리는 곳에 보이는 작은 대기소)

function StopShelter({ groupRef }: { groupRef: React.Ref<Group> }) {
  const lamp = useRef<MeshBasicMaterial>(null)
  const metal = useMemo(() => new MeshStandardMaterial({ color: '#39404d', roughness: 0.6 }), [])
  const roof = useMemo(() => new MeshStandardMaterial({ color: '#eef1f6', roughness: 1 }), [])
  const glass = useMemo(() => new MeshStandardMaterial({ color: '#bcd6e6', transparent: true, opacity: 0.3, depthWrite: false }), [])
  useFrame(() => {
    const on = env.lampLevel
    lamp.current?.color.setRGB(0.5 + on * 2.0, 0.45 + on * 1.3, 0.38 + on * 0.5)
  })
  return (
    <group ref={groupRef}>
      {[-2.1, 2.1].map((pz) =>
        [-0.7, 0.7].map((px) => (
          <mesh key={`${pz}${px}`} position={[px, 1.2, pz]} material={metal}>
            <boxGeometry args={[0.09, 2.4, 0.09]} />
          </mesh>
        )),
      )}
      <mesh position={[0, 2.48, 0]} material={roof}>
        <boxGeometry args={[2.0, 0.16, 4.7]} />
      </mesh>
      <mesh position={[0, 2.36, 0]}>
        <boxGeometry args={[0.18, 0.04, 3.5]} />
        <meshBasicMaterial ref={lamp} />
      </mesh>
      <mesh position={[-0.7, 1.3, 0]} material={glass}>
        <boxGeometry args={[0.04, 1.9, 4.15]} />
      </mesh>
      <mesh position={[-0.36, 0.46, -0.75]}>
        <boxGeometry args={[0.46, 0.07, 2.5]} />
        <meshStandardMaterial color="#9a6a40" roughness={0.85} />
      </mesh>
    </group>
  )
}

// ---------------------------------------------------------------- 창밖을 스치는 눈

function SnowStreaks() {
  const COUNT = 900
  const { geometry, material } = useMemo(() => {
    const base = new Float32Array(COUNT * 3)
    const seed = new Float32Array(COUNT)
    for (let i = 0; i < COUNT; i++) {
      base[i * 3] = (hash(i) - 0.5) * 70
      base[i * 3 + 1] = hash(i + 500) * 16
      base[i * 3 + 2] = hash(i + 900) * 90
      seed[i] = hash(i + 1300)
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(base, 3))
    geo.setAttribute('aSeed', new BufferAttribute(seed, 1))
    const mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: shared.uTime, uDist: shared.uDist, uAmount: { value: 0.4 }, uTint: { value: new Color(1, 1, 1) }, uScale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        uniform float uDist;
        uniform float uAmount;
        uniform float uScale;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.y = mod(position.y - uTime * (1.3 + aSeed * 1.2), 16.0) - 1.0;
          p.z = mod(position.z - uDist, 90.0) - 35.0;
          p.x += sin(uTime * 0.7 + aSeed * 30.0) * 0.5;
          vec4 view = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * view;
          // 버스 안으로는 눈이 들어오지 않는다
          float inside = step(abs(p.x), 1.5) * step(abs(p.z), 5.6) * step(p.y, 3.6);
          vAlpha = (1.0 - inside) * step(aSeed, uAmount) * smoothstep(60.0, 20.0, -view.z);
          gl_PointSize = uScale * (4.0 + aSeed * 5.0) / max(-view.z, 0.6);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTint;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.1, d) * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uTint, a * 0.9);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
    return { geometry: geo, material: mat }
  }, [])
  const size = useThree((state) => state.size)
  useFrame(() => {
    // 눈의 양은 세계의 날씨 그대로다. 밤에는 가로등 빛을 받아 따뜻한 색이 돈다.
    material.uniforms.uAmount.value = MathUtils.clamp(env.snowFlakes / 2.2, 0, 1)
    material.uniforms.uScale.value = size.height / 9
    material.uniforms.uTint.value.setRGB(1, 1 - env.lampLevel * 0.06, 1 - env.lampLevel * 0.16)
  })
  return <points geometry={geometry} material={material} frustumCulled={false} />
}

// ---------------------------------------------------------------- 길 하나하나

/** 정류장 앞길의 가로수: 떠나는 곳과 내리는 곳의 땅 위에만 선다 */
function Trees({ side, onLand }: { side: number[]; onLand: (at: number) => boolean }) {
  const trunks = useRef<InstancedMesh>(null)
  const crowns = useRef<InstancedMesh>(null)
  const GAP = 14
  const PER = 14
  const count = PER * side.length
  const materials = useMemo(
    () => ({ trunk: new MeshStandardMaterial({ color: '#5b4636', roughness: 1 }), crown: new MeshStandardMaterial({ color: '#e9eef4', roughness: 1 }) }),
    [],
  )
  useFrame(() => {
    if (!trunks.current || !crowns.current) return
    const first = Math.floor((ride.dist - 60) / GAP)
    let n = 0
    for (const x of side) {
      for (let k = 0; k < PER; k++) {
        const at = (first + k) * GAP + 5
        if (!onLand(at)) {
          matrix.makeScale(0.001, 0.001, 0.001).setPosition(0, -500, 0)
          trunks.current.setMatrixAt(n, matrix)
          crowns.current.setMatrixAt(n, matrix)
        } else {
          const size = 0.8 + hash(first + k + x) * 0.5
          matrix.makeScale(1, size, 1).setPosition(x, 1.1 * size, at - ride.dist)
          trunks.current.setMatrixAt(n, matrix)
          matrix.makeScale(size, size, size).setPosition(x, 3.6 * size, at - ride.dist)
          crowns.current.setMatrixAt(n, matrix)
        }
        n++
      }
    }
    trunks.current.instanceMatrix.needsUpdate = true
    crowns.current.instanceMatrix.needsUpdate = true
  })
  return (
    <>
      <instancedMesh ref={trunks} args={[undefined, materials.trunk, count]} frustumCulled={false}>
        <cylinderGeometry args={[0.16, 0.22, 2.2, 6]} />
      </instancedMesh>
      <instancedMesh ref={crowns} args={[undefined, materials.crown, count]} frustumCulled={false}>
        <coneGeometry args={[1.5, 3.6, 7]} />
      </instancedMesh>
    </>
  )
}

/** 길가의 건물: 길을 따라 늘어서 있고, 달리는 만큼 뒤로 흘러간다 */
function roadsideBlocks(set: (i: number, block: Block | null) => void, xs: number[], per: number, onLand: (at: number) => boolean) {
  const GAP = 26
  const first = Math.floor((ride.dist - 130) / GAP)
  let n = 0
  for (const x of xs) {
    for (let k = 0; k < per; k++) {
      const index = first + k
      const at = index * GAP
      const r = (salt: number) => hash(index * 3.7 + x * 0.31 + salt)
      if (!onLand(at)) set(n, null)
      else {
        const depth = 14 + r(1) * 12
        set(n, { x: x + Math.sign(x) * depth * 0.5, z: at - ride.dist, width: depth, depth: 16 + r(2) * 8, height: 9 + r(3) * 26, seed: r(4) })
      }
      n++
    }
  }
}

function BridgeRoute() {
  const ground = useGroundMaterials()
  const landA = useRef<Mesh>(null)
  const landB = useRef<Mesh>(null)
  const bankA = useRef<Group>(null)
  const bankB = useRef<Group>(null)
  const tower = useRef<Group>(null)
  const islands = useRef<Group>(null)
  const stopA = useRef<Group>(null)
  const stopB = useRef<Group>(null)
  const onLand = (at: number) => at < BRIDGE_START - 12 || at > ride.bridgeEnd + 12
  // 강가의 도시: 앞(건너편)과 뒤(떠나온 쪽)에 한 무리씩. 버스가 다니는 길은 비워 둔다
  const fillAhead = useMemo(
    () => (i: number) => {
      const b = bankBlock(i, 11)
      const x = Math.abs(b.along) < 34 ? b.along + Math.sign(b.along || 1) * 60 : b.along
      return { x, z: b.away, width: b.width, depth: b.depth, height: b.height, seed: b.seed }
    },
    [],
  )
  const fillBehind = useMemo(
    () => (i: number) => {
      const b = bankBlock(i, 57)
      const x = Math.abs(b.along) < 34 ? b.along + Math.sign(b.along || 1) * 60 : b.along
      return { x, z: -b.away, width: b.width, depth: b.depth, height: b.height, seed: b.seed }
    },
    [],
  )

  useFrame(() => {
    ground.texture.offset.y = ride.dist / 24
    const start = BRIDGE_START - ride.dist
    const end = ride.bridgeEnd - ride.dist
    // 땅: 다리의 앞뒤. 넓은 판의 한쪽 끝이 강가에 오도록 놓는다
    landA.current?.position.set(0, -0.06, start - 1000)
    landB.current?.position.set(0, -0.06, end + 1000)
    bankA.current?.position.set(0, 0, start)
    bankB.current?.position.set(0, 0, end)
    tower.current?.position.set(330, 0, end + 900)
    islands.current?.position.set(-170, RIVER_Y_BRIDGE, end - 70)
    stopA.current?.position.set(-4.3, 0.12, -0.8 - ride.dist)
    if (stopB.current) {
      stopB.current.visible = ride.stopDist !== null
      if (ride.stopDist !== null) stopB.current.position.set(-4.3, 0.12, ride.stopDist - ride.dist - 0.8)
    }
  })

  return (
    <>
      <River y={RIVER_Y_BRIDGE} />
      <mesh ref={landA} rotation-x={-Math.PI / 2} material={ground.snow} frustumCulled={false}>
        <planeGeometry args={[4200, 2000]} />
      </mesh>
      <mesh ref={landB} rotation-x={-Math.PI / 2} material={ground.snow} frustumCulled={false}>
        <planeGeometry args={[4200, 2000]} />
      </mesh>
      {/* 찻길: 버스 밑으로 늘 이어져 있다(다리 위에서는 다리의 윗면 바로 위에 얹힌다) */}
      <mesh rotation-x={-Math.PI / 2} position={[4, 0.03, 180]} material={ground.road} frustumCulled={false}>
        <planeGeometry args={[21, 720]} />
      </mesh>
      <BridgeDeck />
      <RoadLamps onBridgeOnly xs={[DECK_RIGHT + 0.6, DECK_LEFT - 0.6]} />
      {/* 무지개분수 시간에 다리를 건너면 난간 너머로 물줄기가 쏟아진다 */}
      <RainbowFountain shape={rideFountainShape} now={rideFountainNow} />
      <group ref={bankA}>
        <Blocks count={150} fill={fillBehind} />
      </group>
      <group ref={bankB}>
        <Blocks count={170} fill={fillAhead} />
      </group>
      <Blocks count={2 * 12} frame={(set) => roadsideBlocks(set, [-16, 26], 12, onLand)} />
      <Trees side={[-8.5, 17]} onLand={onLand} />
      {ride.plan.towerAhead && <TowerHill groupRef={tower} />}
      {ride.plan.islandsAhead && <Islands groupRef={islands} />}
      <StopShelter groupRef={stopA} />
      <StopShelter groupRef={stopB} />
    </>
  )
}

function RiversideRoute() {
  const ground = useGroundMaterials()
  const gltf = useGLTF(BRIDGE_URL)
  const side = ride.plan.riverSide
  const farBank = useRef<Group>(null)
  const tower = useRef<Group>(null)
  const islands = useRef<Group>(null)
  const stopA = useRef<Group>(null)
  const stopB = useRef<Group>(null)
  const crossings = useRef<InstancedMesh>(null)
  const piers = useRef<InstancedMesh>(null)
  const CROSS_GAP = 300
  const TILES = 6
  const deck = useMemo(() => {
    let found: Mesh | null = null
    gltf.scene.traverse((child) => {
      if ((child as Mesh).isMesh && !found) found = child as Mesh
    })
    const source = found as Mesh | null
    return {
      geometry: source ? source.geometry : new BufferGeometry(),
      material: new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
      pier: new MeshStandardMaterial({ color: '#8d939c', roughness: 0.9 }),
    }
  }, [gltf])
  // 강 건너의 도시: 강을 따라 길게. 세 벌을 이어 놓고 달리는 만큼 뒤로 민다
  const fillFar = useMemo(
    () => (i: number) => {
      const b = bankBlock(i, 23)
      return { x: side * (640 + b.away), z: b.along, width: b.depth, depth: b.width, height: b.height * 1.3, seed: b.seed }
    },
    [side],
  )

  useFrame(() => {
    ground.texture.offset.y = ride.dist / 24
    if (farBank.current) farBank.current.position.z = -(ride.dist % 3000)
    // 멀리 있는 것은 천천히 다가온다
    tower.current?.position.set(-side * 620, 0, 900 - ride.dist * 0.2)
    if (islands.current) {
      islands.current.visible = ride.stopDist !== null
      if (ride.stopDist !== null) islands.current.position.set(side * 150, RIVER_Y_ROAD, ride.stopDist - ride.dist + 120)
    }
    stopA.current?.position.set(-4.3, 0.12, -0.8 - ride.dist)
    if (stopB.current) {
      stopB.current.visible = ride.stopDist !== null
      if (ride.stopDist !== null) stopB.current.position.set(-4.3, 0.12, ride.stopDist - ride.dist - 0.8)
    }
    // 강을 건너는 다리들: 길 위를 지나 강 건너로 뻗는다. 정류장 가까이에는 두지 않는다
    if (crossings.current && piers.current) {
      const first = Math.floor((ride.dist - 200) / CROSS_GAP)
      let n = 0
      for (let k = 0; k < 3; k++) {
        const at = (first + k) * CROSS_GAP + 150
        const nearStop = at < 110 || (ride.stopDist !== null && Math.abs(at - ride.stopDist) < 110)
        for (let tile = 0; tile < TILES; tile++) {
          if (nearStop) {
            matrix.makeScale(0.001, 0.001, 0.001).setPosition(0, -500, 0)
            crossings.current.setMatrixAt(n, matrix)
            piers.current.setMatrixAt(n, matrix)
          } else {
            // 다리 토막의 길이 방향(z)을 옆(x)으로 돌려 강 쪽으로 이어 붙인다
            scratch.position.set(side * (-40 + tile * PIECE_LENGTH + (side > 0 ? 0 : PIECE_LENGTH)), 9.5, at - ride.dist)
            scratch.rotation.set(0, Math.PI / 2, 0)
            scratch.scale.set(1, 1, 1)
            scratch.updateMatrix()
            crossings.current.setMatrixAt(n, scratch.matrix)
            matrix.makeScale(1, 1, 1).setPosition(side * (20 + tile * PIECE_LENGTH), 1.5, at - ride.dist)
            piers.current.setMatrixAt(n, matrix)
          }
          n++
        }
      }
      crossings.current.instanceMatrix.needsUpdate = true
      piers.current.instanceMatrix.needsUpdate = true
    }
  })

  return (
    <>
      <River y={RIVER_Y_ROAD} />
      {/* 땅: 길과 길가. 강 쪽으로는 길 가장자리까지만 */}
      <mesh rotation-x={-Math.PI / 2} position={[-side * 2086, -0.06, 0]} material={ground.snow} frustumCulled={false}>
        <planeGeometry args={[4200, 4200]} />
      </mesh>
      {/* 강가의 둑: 길에서 강물까지 비스듬히 내려간다 */}
      <mesh position={[side * 18, -2.6, 0]} rotation-z={side * 0.55} material={ground.snow} frustumCulled={false}>
        <boxGeometry args={[9, 0.4, 4200]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[side * 2.5, 0.03, 180]} material={ground.road} frustumCulled={false}>
        <planeGeometry args={[21, 720]} />
      </mesh>
      <RoadLamps onBridgeOnly={false} xs={[side * 13.2]} />
      <Blocks count={12} frame={(set) => roadsideBlocks(set, [-side * 20], 12, () => true)} />
      <Trees side={[-side * 11]} onLand={() => true} />
      <group ref={farBank}>
        {[-3000, 0, 3000].map((z) => (
          <group key={z} position={[0, RIVER_Y_ROAD, z]}>
            <Blocks count={150} fill={fillFar} />
          </group>
        ))}
      </group>
      <instancedMesh ref={crossings} args={[deck.geometry, deck.material, 3 * TILES]} frustumCulled={false} />
      <instancedMesh ref={piers} args={[undefined, deck.pier, 3 * TILES]} frustumCulled={false}>
        <boxGeometry args={[5, 16, 7]} />
      </instancedMesh>
      {ride.plan.towerAhead && <TowerHill groupRef={tower} />}
      {ride.plan.islandsAhead && <Islands groupRef={islands} />}
      <StopShelter groupRef={stopA} />
      <StopShelter groupRef={stopB} />
    </>
  )
}

/** 창밖 풍경 전체. 빛과 안개도 여기서 세계의 시간과 날씨에 맞춘다 */
export function RideScenery() {
  const scene = useThree((state) => state.scene)
  const fog = useMemo(() => new Fog('#000000', 60, 700), [])
  useEffect(() => {
    scene.fog = fog
    return () => {
      scene.fog = null
    }
  }, [scene, fog])

  useFrame((state) => {
    const look = env.look
    shared.uTime.value = state.clock.elapsedTime
    shared.uDist.value = ride.dist
    shared.uNight.value = env.lampLevel
    shared.uSnow.value = env.snowCover
    shared.uFog.value.copy(look.horizon)
    shared.uFogNear.value = Math.max(env.fogNear, 30)
    shared.uFogFar.value = Math.min(env.fogFar * 1.6, 1400)
    // 건물 벽이 받는 빛: 사방의 빛에 해(달)빛을 조금 더한다
    shared.uLight.value.copy(look.ambient).multiplyScalar(look.ambientIntensity * 0.9).add(scratchColor.copy(look.light).multiplyScalar(look.lightIntensity * 0.22))
    fog.color.copy(look.horizon)
    fog.near = shared.uFogNear.value
    fog.far = shared.uFogFar.value
  })

  return (
    <>
      <Sky />
      <OutdoorLight />
      {ride.plan.kind === 'bridge' ? <BridgeRoute /> : <RiversideRoute />}
      {/* 불꽃놀이 시간에 버스를 타면 강 위의 불꽃이 창밖으로 보인다(소리는 나지 않는다) */}
      <Fireworks silent site={rideFireworksSite} />
      <SnowStreaks />
    </>
  )
}

const scratchColor = new Color()

/** 버스 둘레의 분수: 뒤로 150m, 앞으로 420m의 노즐만 그리며 버스를 따라간다 */
const FOUNTAIN_BEHIND = 150
const FOUNTAIN_LENGTH = 570
/** 노즐 사이의 거리(m). 이 간격으로 끊어서 따라가야 노즐이 다리에 붙어 있는 것처럼 보인다 */
const FOUNTAIN_STEP = FOUNTAIN_LENGTH / 240
const fountainPlace: FountainShape = {
  origin: [(DECK_LEFT + DECK_RIGHT) / 2, 0],
  dir: [0, 1],
  start: -FOUNTAIN_BEHIND,
  length: FOUNTAIN_LENGTH,
  halfWidth: (DECK_LEFT - DECK_RIGHT) / 2 + 0.2,
  // 난간의 높이에서 쏜다(버스 안에서 보이게, 실제보다 조금 높다)
  nozzleY: 0.9,
  waterY: RIVER_Y_BRIDGE,
  shift: 0,
  clip: [0, 0],
}

function rideFountainShape(): FountainShape {
  const slide = ride.dist % FOUNTAIN_STEP
  fountainPlace.origin[1] = -slide
  fountainPlace.shift = -FOUNTAIN_BEHIND + ride.dist - slide
  // 다리 위에서만: 강가의 땅 위에는 쏘지 않는다
  fountainPlace.clip![0] = BRIDGE_START - ride.dist + 14 + slide
  fountainPlace.clip![1] = ride.bridgeEnd - ride.dist - 14 + slide
  return fountainPlace
}

function rideFountainNow() {
  return world.getFountainNow()
}

/** 버스에서 보는 불꽃놀이의 자리: 강 쪽으로 멀리. 멀리 있는 것이라 달려도 천천히 뒤로 간다 */
const fireworksPlace = { x: 0, z: 0, waterY: 0, angle: Math.PI / 2 }
function rideFireworksSite() {
  fireworksPlace.x = ride.plan.riverSide * 430
  fireworksPlace.z = 320 - ride.dist * 0.22
  fireworksPlace.waterY = ride.plan.kind === 'bridge' ? RIVER_Y_BRIDGE : RIVER_Y_ROAD
  return fireworksPlace
}

/** 바깥의 빛: 세계의 하늘빛과 해(달)빛을 그대로 쓴다 */
function OutdoorLight() {
  const ambient = useRef<import('three').AmbientLight>(null)
  const sun = useRef<import('three').DirectionalLight>(null)
  useFrame(() => {
    const look = env.look
    if (ambient.current) {
      ambient.current.color.copy(look.ambient)
      ambient.current.intensity = look.ambientIntensity
    }
    if (sun.current) {
      sun.current.color.copy(look.light)
      sun.current.intensity = look.lightIntensity
      const dir = env.lampLevel > 0.5 ? env.moonDir : env.sunDir
      sun.current.position.set(dir.x * 100, Math.max(dir.y, 0.2) * 100, dir.z * 100)
    }
  })
  return (
    <>
      <ambientLight ref={ambient} />
      <directionalLight ref={sun} />
    </>
  )
}
