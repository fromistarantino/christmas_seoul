/**
 * 스노우볼 안을 들여다보는 화면.
 *
 * 길가의 스노우볼 앞에서 스페이스를 누르면 열린다. 카메라가 유리 밖에서 안으로 들어가고,
 * 안에는 지금 맵을 아주 단순하게 줄인 모형(눈 덮인 땅, 길, 물, 건물 덩어리, 나무)이 있다.
 * 지금 맵에 있는 사람들은 작은 점으로 보인다(나는 붉은 점).
 * 마우스로 끌면 돌려 볼 수 있고, 스페이스를 누르면 유리 공을 흔들어 눈이 소용돌이친다. ESC로 나간다.
 *
 * 큰 화면과는 따로 떨어진 작은 3D 장면이라, 여기서만 쓰는 조명 둘을 둔다(그림자는 없다).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { FrameCap, useFrameloop } from '../scene/FrameCap'
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  MathUtils,
  Object3D,
  ShaderMaterial,
  type Group,
  type InstancedMesh,
} from 'three'
import { audioEngine } from '../audio/audioEngine'
import { setInputCovered } from '../input/input'
import { ACTIVE_MAP } from '../maps'
import { env } from '../scene/env'
import { sceneData } from '../scene/sceneData'
import { BIG_TREES, BONFIRES, LIGHT_FESTIVAL } from '../world/places'
import { isOnRoad } from '../world/roads'
import { groundHeight, isSolid, isWalkable, walkBounds } from '../world/walkArea'
import { world } from '../world/worldState'

/** 유리 공의 반지름과, 그 안에 놓인 모형의 반지름·바닥 높이 */
const GLASS = 2
const MINI = 1.8
const FLOOR = -0.7
/** 모형을 나누는 칸의 수(가로세로) */
const CELLS = 60
/** 모형에서 땅의 높낮이를 과장하는 배수 */
const HEIGHT_GAIN = 2.5
const SNOW_COUNT = 520
const MAX_PEOPLE = 96

type Kind = 'field' | 'path' | 'road' | 'water' | 'building'
interface Box {
  x: number
  y: number
  z: number
  width: number
  height: number
  color: string
}

/** 자리에서 계산하는 가짜 무작위 수(0~1): 볼 때마다 같은 모형이 나오게 한다 */
function hash(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return s - Math.floor(s)
}

const BUILDING_COLORS = ['#cdbcab', '#b8a596', '#a9b4c4', '#d8c9b2', '#9ba8ba', '#c4a99a']

/** 지금 맵의 걷는 구역 지도를 읽어 모형을 만든다. */
function buildMiniature() {
  const [minX, maxX, minZ, maxZ] = walkBounds()
  const centerX = (minX + maxX) / 2
  const centerZ = (minZ + maxZ) / 2
  const span = Math.max(maxX - minX, maxZ - minZ, 1)
  // 지도 1m가 모형에서 몇 칸인지. 둥근 유리에 맞추느라 네 귀퉁이는 조금 잘린다.
  const scale = (MINI * 2 * 1.04) / span
  const cellWorld = span / CELLS
  const cell = cellWorld * scale
  const water = ACTIVE_MAP.waterHeight
  const baseHeight = groundHeight(0, 0)
  const toMini = (x: number, z: number) => ({ x: (x - centerX) * scale, z: (z - centerZ) * scale })
  const heightAt = (x: number, z: number) => MathUtils.clamp((groundHeight(x, z) - baseHeight) * scale * HEIGHT_GAIN, -0.1, 0.16)

  const ground: Box[] = []
  const buildings: Box[] = []
  for (let iz = 0; iz < CELLS; iz++) {
    for (let ix = 0; ix < CELLS; ix++) {
      const x = centerX + (ix + 0.5 - CELLS / 2) * cellWorld
      const z = centerZ + (iz + 0.5 - CELLS / 2) * cellWorld
      const mini = toMini(x, z)
      if (Math.hypot(mini.x, mini.z) > MINI - cell * 0.6) continue
      // 칸 안의 아홉 군데를 보고 가장 많은 것으로 정한다.
      const count: Record<Kind, number> = { field: 0, path: 0, road: 0, water: 0, building: 0 }
      for (const dz of [-0.33, 0, 0.33]) {
        for (const dx of [-0.33, 0, 0.33]) {
          const px = x + dx * cellWorld
          const pz = z + dz * cellWorld
          if (px < minX || px > maxX || pz < minZ || pz > maxZ) count.field++
          else if (isWalkable(px, pz)) count.path++
          else if (isSolid(px, pz)) count.building++
          else if (water !== null && groundHeight(px, pz) < water + 1) count.water++
          else if (isOnRoad(px, pz)) count.road++
          else count.field++
        }
      }
      const kind: Kind =
        count.building >= 4 ? 'building' : count.water >= 5 ? 'water' : count.road >= 4 ? 'road' : count.path >= 3 ? 'path' : count.field >= count.road ? 'field' : 'road'
      const y = kind === 'water' ? -0.06 : heightAt(x, z)
      if (kind === 'building') {
        const height = 0.07 + hash(ix, iz) * hash(ix * 0.37, iz * 0.91) * 0.2
        const color = BUILDING_COLORS[Math.floor(hash(ix * 1.7, iz * 2.3) * BUILDING_COLORS.length)]
        buildings.push({ x: mini.x, y, z: mini.z, width: cell * 0.86, height, color })
        // 지붕에 쌓인 눈
        ground.push({ x: mini.x, y: y + height, z: mini.z, width: cell * 0.9, height: 0.012, color: '#ffffff' })
        ground.push({ x: mini.x, y: y - 0.02, z: mini.z, width: cell, height: 0.02, color: '#e6ecf4' })
      } else {
        const color = kind === 'path' ? '#fffaf0' : kind === 'road' ? '#8f99aa' : kind === 'water' ? '#3d6f9f' : '#e6ecf4'
        const lift = kind === 'path' ? 0.006 : kind === 'road' ? -0.004 : 0
        ground.push({ x: mini.x, y: y - 0.03 + lift, z: mini.z, width: cell * 1.02, height: 0.03, color })
      }
    }
  }

  // 나무: 너무 많으면 띄엄띄엄 고른다
  const trees: { x: number; y: number; z: number; size: number }[] = []
  const every = Math.max(1, Math.ceil(sceneData.trees.length / 260))
  sceneData.trees.forEach((tree, i) => {
    if (i % every !== 0) return
    const mini = toMini(tree.x, tree.z)
    if (Math.hypot(mini.x, mini.z) > MINI - 0.08) return
    trees.push({ x: mini.x, y: heightAt(tree.x, tree.z), z: mini.z, size: 0.75 + hash(tree.x, tree.z) * 0.5 })
  })

  // 눈에 띄는 것들: 큰 트리(노란 별), 모닥불(주황 점), 빛 조형물(색 점)
  const marks: { x: number; y: number; z: number; size: number; color: string; lampOnly: boolean }[] = []
  const bigTrees: { x: number; y: number; z: number }[] = []
  for (const tree of BIG_TREES) {
    const mini = toMini(tree.x, tree.z)
    if (Math.hypot(mini.x, mini.z) > MINI - 0.1) continue
    const y = heightAt(tree.x, tree.z)
    bigTrees.push({ x: mini.x, y, z: mini.z })
    marks.push({ x: mini.x, y: y + 0.2, z: mini.z, size: 0.022, color: '#ffe27a', lampOnly: false })
  }
  for (const fire of BONFIRES) {
    const mini = toMini(fire.x, fire.z)
    if (Math.hypot(mini.x, mini.z) > MINI - 0.05) continue
    marks.push({ x: mini.x, y: heightAt(fire.x, fire.z) + 0.02, z: mini.z, size: 0.02, color: '#ff9a4a', lampOnly: false })
  }
  if (LIGHT_FESTIVAL) {
    const colors = ['#ffd46a', '#fff0b8', '#9ed4ff', '#ffe2a8', '#ff7a70', '#ff9a5a']
    LIGHT_FESTIVAL.sculptures.forEach((s, i) => {
      const mini = toMini(s.x, s.z)
      if (Math.hypot(mini.x, mini.z) > MINI - 0.05) return
      marks.push({ x: mini.x, y: -0.03, z: mini.z, size: 0.016, color: colors[i % colors.length], lampOnly: true })
    })
  }
  return { ground, buildings, trees, bigTrees, marks, toMini, heightAt }
}

type Miniature = ReturnType<typeof buildMiniature>

/** 상자 여러 개를 한 번에 그린다 */
function Boxes({ boxes, emissive }: { boxes: Box[]; emissive?: number }) {
  const mesh = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const target = mesh.current
    if (!target) return
    const dummy = new Object3D()
    const color = new Color()
    boxes.forEach((box, i) => {
      dummy.position.set(box.x, FLOOR + box.y + box.height / 2, box.z)
      dummy.scale.set(box.width, box.height, box.width)
      dummy.updateMatrix()
      target.setMatrixAt(i, dummy.matrix)
      target.setColorAt(i, color.set(box.color))
    })
    target.instanceMatrix.needsUpdate = true
    if (target.instanceColor) target.instanceColor.needsUpdate = true
  }, [boxes])
  if (boxes.length === 0) return null
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, boxes.length]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial roughness={0.9} emissive="#ffb264" emissiveIntensity={emissive ?? 0} />
    </instancedMesh>
  )
}

function Trees({ mini }: { mini: Miniature }) {
  const small = useRef<InstancedMesh>(null)
  const big = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const dummy = new Object3D()
    if (small.current) {
      mini.trees.forEach((tree, i) => {
        dummy.position.set(tree.x, FLOOR + tree.y + 0.035 * tree.size, tree.z)
        dummy.scale.set(0.024 * tree.size, 0.07 * tree.size, 0.024 * tree.size)
        dummy.updateMatrix()
        small.current!.setMatrixAt(i, dummy.matrix)
      })
      small.current.instanceMatrix.needsUpdate = true
    }
    if (big.current) {
      mini.bigTrees.forEach((tree, i) => {
        dummy.position.set(tree.x, FLOOR + tree.y + 0.09, tree.z)
        dummy.scale.set(0.055, 0.18, 0.055)
        dummy.updateMatrix()
        big.current!.setMatrixAt(i, dummy.matrix)
      })
      big.current.instanceMatrix.needsUpdate = true
    }
  }, [mini])
  return (
    <>
      {mini.trees.length > 0 && (
        <instancedMesh ref={small} args={[undefined, undefined, mini.trees.length]} frustumCulled={false}>
          <coneGeometry args={[1, 1, 6]} />
          <meshStandardMaterial color="#7fa893" roughness={0.9} />
        </instancedMesh>
      )}
      {mini.bigTrees.length > 0 && (
        <instancedMesh ref={big} args={[undefined, undefined, mini.bigTrees.length]} frustumCulled={false}>
          <coneGeometry args={[1, 1, 8]} />
          <meshStandardMaterial color="#2f6a4c" roughness={0.8} />
        </instancedMesh>
      )}
    </>
  )
}

/** 스스로 빛나는 작은 점들: 큰 트리의 별, 모닥불, 빛 조형물 */
function Marks({ mini, lamp }: { mini: Miniature; lamp: number }) {
  const mesh = useRef<InstancedMesh>(null)
  const marks = useMemo(() => mini.marks.filter((mark) => !mark.lampOnly || lamp > 0.3), [mini, lamp])
  useLayoutEffect(() => {
    const target = mesh.current
    if (!target) return
    const dummy = new Object3D()
    const color = new Color()
    marks.forEach((mark, i) => {
      dummy.position.set(mark.x, FLOOR + mark.y, mark.z)
      dummy.scale.setScalar(mark.size)
      dummy.updateMatrix()
      target.setMatrixAt(i, dummy.matrix)
      target.setColorAt(i, color.set(mark.color))
    })
    target.instanceMatrix.needsUpdate = true
    if (target.instanceColor) target.instanceColor.needsUpdate = true
  }, [marks])
  if (marks.length === 0) return null
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, marks.length]} frustumCulled={false}>
      <sphereGeometry args={[1, 8, 6]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  )
}

/** 지금 맵에 있는 사람들: 작은 점. 나는 붉은 점이고 조금 크게 숨 쉬듯 커졌다 작아진다 */
function People({ mini }: { mini: Miniature }) {
  const mesh = useRef<InstancedMesh>(null)
  const dummy = useMemo(() => new Object3D(), [])
  const colors = useMemo(() => ({ me: new Color('#ff5a4a'), other: new Color('#ffe08a') }), [])
  useFrame((frame) => {
    const target = mesh.current
    if (!target) return
    let n = 0
    for (const c of world.getCharacters()) {
      if (n >= MAX_PEOPLE) break
      const at = mini.toMini(c.x, c.z)
      if (Math.hypot(at.x, at.z) > MINI - 0.03) continue
      const pulse = c.isLocal ? 1.5 + Math.sin(frame.clock.elapsedTime * 3.2) * 0.3 : 1
      dummy.position.set(at.x, FLOOR + mini.heightAt(c.x, c.z) + 0.03, at.z)
      dummy.scale.setScalar(0.018 * pulse)
      dummy.updateMatrix()
      target.setMatrixAt(n, dummy.matrix)
      target.setColorAt(n, c.isLocal ? colors.me : colors.other)
      n++
    }
    target.count = n
    target.instanceMatrix.needsUpdate = true
    if (target.instanceColor) target.instanceColor.needsUpdate = true
  })
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, MAX_PEOPLE]} frustumCulled={false}>
      <sphereGeometry args={[1, 10, 8]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  )
}

function flakeTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 32
  const c = canvas.getContext('2d')!
  const gradient = c.createRadialGradient(16, 16, 0, 16, 16, 16)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.7)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = gradient
  c.fillRect(0, 0, 32, 32)
  return new CanvasTexture(canvas)
}

/** 유리 안에 내리는 눈. 흔들면 소용돌이치며 떠올랐다가 다시 천천히 가라앉는다 */
function GlobeSnow({ shake }: { shake: { pending: number; energy: number } }) {
  const made = useMemo(() => {
    const positions = new Float32Array(SNOW_COUNT * 3)
    const velocities = new Float32Array(SNOW_COUNT * 3)
    const falls = new Float32Array(SNOW_COUNT)
    for (let i = 0; i < SNOW_COUNT; i++) {
      // 공 안에 고르게 흩어 놓는다
      for (;;) {
        const x = (Math.random() * 2 - 1) * 1.9
        const y = FLOOR + Math.random() * (1.9 - FLOOR)
        const z = (Math.random() * 2 - 1) * 1.9
        if (x * x + y * y + z * z > 1.85 * 1.85) continue
        positions.set([x, y, z], i * 3)
        break
      }
      falls[i] = 0.1 + Math.random() * 0.16
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(positions, 3))
    return { positions, velocities, falls, geometry, texture: flakeTexture() }
  }, [])
  useEffect(() => () => {
    made.geometry.dispose()
    made.texture.dispose()
  }, [made])

  useFrame((frame, delta) => {
    const dt = Math.min(delta, 0.05)
    const { positions: p, velocities: v, falls } = made
    if (shake.pending > 0) {
      // 흔들었다: 눈송이마다 공 둘레를 도는 힘과 위로 뜨는 힘을 받는다
      shake.pending = 0
      shake.energy = 1
      const turn = Math.random() < 0.5 ? -1 : 1
      for (let i = 0; i < SNOW_COUNT; i++) {
        const k = i * 3
        const push = 1.1 + Math.random() * 1.4
        v[k] += -p[k + 2] * push * turn + (Math.random() - 0.5) * 0.9
        v[k + 1] += 0.7 + Math.random() * 1.7
        v[k + 2] += p[k] * push * turn + (Math.random() - 0.5) * 0.9
      }
    }
    shake.energy *= Math.exp(-dt * 0.8)
    const settle = Math.min(dt * 1.3, 1)
    const time = frame.clock.elapsedTime
    for (let i = 0; i < SNOW_COUNT; i++) {
      const k = i * 3
      // 속도는 '천천히 떨어지는 속도'로 서서히 돌아간다
      v[k] += (Math.sin(time * 0.4 + i) * 0.03 - v[k]) * settle
      v[k + 1] += (-falls[i] - v[k + 1]) * settle
      v[k + 2] += (Math.cos(time * 0.35 + i * 1.3) * 0.03 - v[k + 2]) * settle
      p[k] += v[k] * dt
      p[k + 1] += v[k + 1] * dt
      p[k + 2] += v[k + 2] * dt
      // 유리벽에 닿으면 안쪽으로 미끄러진다
      const r = Math.hypot(p[k], p[k + 1], p[k + 2])
      if (r > 1.88) {
        const s = 1.88 / r
        p[k] *= s
        p[k + 1] *= s
        p[k + 2] *= s
        const dot = (v[k] * p[k] + v[k + 1] * p[k + 1] + v[k + 2] * p[k + 2]) / (1.88 * 1.88)
        if (dot > 0) {
          v[k] -= p[k] * dot * 1.3
          v[k + 1] -= p[k + 1] * dot * 1.3
          v[k + 2] -= p[k + 2] * dot * 1.3
        }
      }
      // 바닥에 닿은 눈송이는 위에서 다시 내린다
      if (p[k + 1] < FLOOR + 0.01 && v[k + 1] <= 0) {
        const y = 0.9 + Math.random() * 0.85
        const reach = Math.sqrt(Math.max(1.85 * 1.85 - y * y, 0.01)) * Math.sqrt(Math.random())
        const angle = Math.random() * Math.PI * 2
        p[k] = Math.cos(angle) * reach
        p[k + 1] = y
        p[k + 2] = Math.sin(angle) * reach
        v[k] = v[k + 2] = 0
      }
    }
    made.geometry.attributes.position.needsUpdate = true
  })

  return (
    <points geometry={made.geometry} frustumCulled={false}>
      <pointsMaterial map={made.texture} size={0.05} sizeAttenuation transparent depthWrite={false} color="#ffffff" opacity={0.95} />
    </points>
  )
}

/** 유리: 가장자리일수록 밝게 보이는 얇은 막 */
function Glass() {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        uniforms: { uColor: { value: new Color('#cfe6ff') } },
        vertexShader: /* glsl */ `
          varying vec3 vNormal;
          varying vec3 vView;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vView = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          varying vec3 vNormal;
          varying vec3 vView;
          void main() {
            float edge = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.4);
            gl_FragColor = vec4(uColor * (edge * 0.75 + 0.02), 1.0);
          }
        `,
      }),
    [],
  )
  useEffect(() => () => material.dispose(), [material])
  return (
    <mesh material={material} renderOrder={5}>
      <sphereGeometry args={[GLASS, 48, 32]} />
    </mesh>
  )
}

/** 카메라: 유리 밖에서 안으로 들어간 뒤, 끌면 돌고 휠로 조금 당기고 민다 */
function CameraRig({ shake }: { shake: { pending: number; energy: number } }) {
  const { camera, gl } = useThree()
  const rig = useRef({ yaw: 0.6, pitch: 0.42, distance: 6.4, wantDistance: 1.72, wantPitch: 0.62, dragging: false, lastX: 0, lastY: 0, entered: 0 })

  useEffect(() => {
    const element = gl.domElement
    const s = rig.current
    const onDown = (e: PointerEvent) => {
      s.dragging = true
      s.lastX = e.clientX
      s.lastY = e.clientY
      element.setPointerCapture(e.pointerId)
    }
    const onMove = (e: PointerEvent) => {
      if (!s.dragging) return
      s.yaw -= (e.clientX - s.lastX) * 0.006
      s.wantPitch = MathUtils.clamp(s.wantPitch + (e.clientY - s.lastY) * 0.004, 0.24, 1.2)
      s.lastX = e.clientX
      s.lastY = e.clientY
    }
    const onUp = () => {
      s.dragging = false
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      s.wantDistance = MathUtils.clamp(s.wantDistance + e.deltaY * 0.0012, 1.0, 1.9)
    }
    element.addEventListener('pointerdown', onDown)
    element.addEventListener('pointermove', onMove)
    element.addEventListener('pointerup', onUp)
    element.addEventListener('pointercancel', onUp)
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      element.removeEventListener('pointerdown', onDown)
      element.removeEventListener('pointermove', onMove)
      element.removeEventListener('pointerup', onUp)
      element.removeEventListener('pointercancel', onUp)
      element.removeEventListener('wheel', onWheel)
    }
  }, [gl])

  useFrame((frame, delta) => {
    const s = rig.current
    const dt = Math.min(delta, 0.05)
    s.entered += dt
    // 처음 0.5초는 밖에서 바라보다가, 천천히 유리 안으로 들어간다
    const ease = s.entered < 0.5 ? 0 : Math.min(dt * 1.9, 1)
    s.distance += (s.wantDistance - s.distance) * ease
    s.pitch += (s.wantPitch - s.pitch) * Math.min(dt * 4, 1)
    if (!s.dragging) s.yaw += dt * 0.04
    // 흔들 때는 화면도 잠깐 같이 흔들린다
    const wobble = Math.sin(frame.clock.elapsedTime * 21) * 0.035 * shake.energy * shake.energy
    const flat = Math.cos(s.pitch) * s.distance
    camera.position.set(Math.sin(s.yaw) * flat, -0.4 + Math.sin(s.pitch) * s.distance, Math.cos(s.yaw) * flat)
    camera.lookAt(0, -0.4, 0)
    camera.rotateZ(wobble)
  })
  return null
}

function GlobeScene({ shake, lamp }: { shake: { pending: number; energy: number }; lamp: number }) {
  const mini = useMemo(() => buildMiniature(), [])
  const inside = useRef<Group>(null)
  useFrame((frame) => {
    // 흔들 때 안의 모형도 살짝 기울어진다
    if (inside.current) inside.current.rotation.z = Math.sin(frame.clock.elapsedTime * 17) * 0.02 * shake.energy * shake.energy
  })
  return (
    <>
      <CameraRig shake={shake} />
      <ambientLight intensity={MathUtils.lerp(1.25, 0.85, lamp)} color={lamp > 0.5 ? '#c4ceff' : '#ffffff'} />
      <directionalLight position={[2.5, 4, 3]} intensity={MathUtils.lerp(1.7, 0.6, lamp)} color={lamp > 0.5 ? '#cfd8ff' : '#fff4e0'} />
      <group ref={inside}>
        {/* 모형 밑의 눈밭 원판 */}
        <mesh position={[0, FLOOR - 0.06, 0]}>
          <cylinderGeometry args={[Math.sqrt(GLASS * GLASS - FLOOR * FLOOR) - 0.02, 1.8, 0.08, 48]} />
          <meshStandardMaterial color="#dfe7f1" roughness={0.95} />
        </mesh>
        <Boxes boxes={mini.ground} />
        <Boxes boxes={mini.buildings} emissive={lamp * 0.42} />
        <Trees mini={mini} />
        <Marks mini={mini} lamp={lamp} />
        <People mini={mini} />
      </group>
      <GlobeSnow shake={shake} />
      <Glass />
      {/* 나무 굽과 금빛 띠 */}
      <mesh position={[0, -1.12, 0]}>
        <cylinderGeometry args={[1.93, 2.12, 0.62, 48]} />
        <meshStandardMaterial color="#6e3f2c" roughness={0.65} />
      </mesh>
      <mesh position={[0, -0.83, 0]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[1.93, 0.035, 8, 64]} />
        <meshStandardMaterial color="#d9b25a" roughness={0.35} metalness={0.6} />
      </mesh>
    </>
  )
}

export function SnowGlobeView() {
  const open = useSyncExternalStore(world.subscribeSnowGlobe, world.isSnowGlobeOpen)
  const shake = useRef({ pending: 0, energy: 0 })
  // 열 때의 밝기(낮인지 밤인지)를 그대로 쓴다
  const lamp = useMemo(() => (open ? env.lampLevel : 0), [open])

  const doShake = () => {
    shake.current.pending++
    audioEngine.globeShake()
  }

  useEffect(() => {
    if (!open) return
    setInputCovered(true)
    shake.current.pending = 0
    shake.current.energy = 0
    const onKeyDown = (e: KeyboardEvent) => {
      // 열려 있는 동안에는 어떤 키도 캐릭터에게 가지 않는다.
      e.stopPropagation()
      if (e.code === 'Escape') {
        e.preventDefault()
        world.closeSnowGlobe()
      } else if (e.code === 'Space') {
        e.preventDefault()
        if (!e.repeat) doShake()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      setInputCovered(false)
    }
  }, [open])

  // 1초에 그리는 장수: 절전이면 30장까지만(scene/frameRate.ts)
  const frameloop = useFrameloop()

  if (!open) return null
  const night = lamp > 0.5
  return (
    <div className={`globe-view ${night ? 'globe-night' : 'globe-day'}`}>
      <Canvas frameloop={frameloop} dpr={[1, 1.5]} camera={{ fov: 46, near: 0.03, far: 40, position: [3.4, 2.2, 5] }} gl={{ alpha: true, antialias: true }}>
        <FrameCap />
        <GlobeScene shake={shake.current} lamp={lamp} />
      </Canvas>
      <div className="globe-title">
        <strong>{ACTIVE_MAP.name}</strong>
        <span>스노우볼 속 · 붉은 점이 나예요</span>
      </div>
      <div className="globe-bar">
        <span className="globe-hint">끌어서 돌려 보기</span>
        <button type="button" onClick={doShake}>
          <kbd>스페이스</kbd> 흔들기
        </button>
        <button type="button" onClick={() => world.closeSnowGlobe()}>
          <kbd>ESC</kbd> 나가기
        </button>
      </div>
    </div>
  )
}
