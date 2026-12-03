/**
 * 대형 크리스마스 트리: 이 공간의 상징.
 * 여러 층으로 쌓은 나무에 색색 전구, 반짝이는 장식 구슬, 금빛 띠, 꼭대기의 큰 별, 밑동의 선물 상자가 달려 있다.
 * 전부 코드로 만든 도형이다. 나중에 트리 모델 파일을 구하면 이 부품만 바꿔 끼우면 된다.
 * 어디에 몇 그루를 세울지는 world/places.ts의 BIG_TREES가 정한다. 작은 트리는 전구와 장식의 수도 줄어든다.
 */
import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, MathUtils, MeshStandardMaterial, Object3D, type InstancedMesh, type Mesh, type MeshBasicMaterial } from 'three'
import { groundHeight } from '../../world/walkArea'
import { audioEngine } from '../../audio/audioEngine'
import { BIG_TREES, type BigTreePlace } from '../../world/places'
import { world } from '../../world/worldState'
import { seededRandom } from '../layout'
import { addSnow } from '../snowMaterial'
import { treeLight } from '../treeLight'
import { requestSpot } from '../warmLight'
import { GlowPoints, type GlowPoint } from './GlowPoints'

/** 나무를 이루는 층의 수 */
const TIER_COUNT = 7

const treeLevel = () => treeLight.level
const treeGain = () => treeLight.boost

/** 높이 비율 f(0 = 맨 아래 가지, 1 = 꼭대기)에서의 나무 반지름 */
function radiusAt(f: number, height: number): number {
  return height * 0.3 * (1 - f) + 0.12
}

// 기준 사진의 트리: 짙은 초록에 따뜻한 노란 전구, 금색 장식 구슬, 노란 별.
// 색을 여러 가지로 섞으면 밤에 희게 뭉쳐 보여서, 노란 전구를 주로 쓰고 빨강을 조금만 섞는다.
const BULB_COLORS: [number, number, number][] = [
  [1.0, 0.76, 0.38], // 따뜻한 노랑
  [1.0, 0.76, 0.38],
  [1.0, 0.76, 0.38],
  [1.0, 0.82, 0.5],
  [1.0, 0.62, 0.24], // 금색
  [1.0, 0.62, 0.24],
  [1.0, 0.28, 0.2], // 빨강
]

const ORNAMENT_COLORS = ['#e2a62e', '#e2a62e', '#f0c355', '#c9902a', '#d8343a', '#b02a30', '#f0ece2']
const PRESENT_COLORS = ['#c8343a', '#2f8f6b', '#e9b23c', '#3f6fd0', '#f0ece2', '#b0528f']

/** 가장 큰 트리의 높이. 다른 트리의 전구 수와 빛의 크기를 이 높이에 견주어 줄인다 */
const FULL_HEIGHT = 15

function BigTree({ place, index }: { place: BigTreePlace; index: number }) {
  const { x, z } = place
  const H = place.height
  // 높이의 비율과, 겉넓이의 비율(전구와 구슬의 수에 쓴다)
  const k = H / FULL_HEIGHT
  const k2 = k * k
  const trunkTop = H * 0.1
  const ornaments = useRef<InstancedMesh>(null)
  const presents = useRef<InstancedMesh>(null)
  const ribbons = useRef<InstancedMesh>(null)
  const star = useRef<Mesh>(null)
  const starMaterial = useRef<MeshBasicMaterial>(null)
  const starInner = useRef<MeshBasicMaterial>(null)
  const treeGlow = useMemo(() => new Color('#ffb060'), [])

  const leaves = useMemo(() => {
    const material = new MeshStandardMaterial({
      color: '#174a31',
      emissive: '#2c6a3e',
      emissiveIntensity: 0,
      roughness: 1,
      flatShading: true,
    })
    // 가지 위의 눈은 조금만: 하얗게 덮이면 트리가 아니라 눈 더미로 보인다.
    addSnow(material, { snowAmount: 0.16, warmth: 0.5 })
    return material
  }, [])
  const ornamentMaterial = useMemo(
    () => {
      // 구슬은 스스로 빛나지 않고, 트리의 불빛을 넉넉히 받아 제 색(금색, 빨강)으로 빛난다.
      const material = new MeshStandardMaterial({ roughness: 0.35, metalness: 0.2 })
      addSnow(material, { snow: false, warmth: 1.7 })
      return material
    },
    [],
  )
  const presentMaterial = useMemo(() => {
    const material = new MeshStandardMaterial({ roughness: 0.7 })
    addSnow(material, { snowAmount: 0.5 })
    return material
  }, [])
  const ribbonMaterial = useMemo(() => {
    const material = new MeshStandardMaterial({ color: '#f4e2a0', roughness: 0.5 })
    addSnow(material, { snowAmount: 0.5 })
    return material
  }, [])

  // 층: 아래로 갈수록 넓고, 서로 조금씩 겹친다.
  const tiers = useMemo(() => {
    const list: { y: number; height: number; radius: number }[] = []
    for (let i = 0; i < TIER_COUNT; i++) {
      const f = i / TIER_COUNT
      const tierHeight = (H - trunkTop) / TIER_COUNT * 1.9
      list.push({
        y: trunkTop + (H - trunkTop) * f + tierHeight / 2,
        height: tierHeight,
        radius: radiusAt(f, H) * 1.12,
      })
    }
    return list
  }, [H, trunkTop])

  const { bulbs, glows, ornamentSpots } = useMemo(() => {
    const rand = seededRandom(2412 + index * 97)
    const bulbs: GlowPoint[] = []
    // 전구 줄: 나선으로 여러 바퀴 감는다.
    const count = Math.round(460 * k2)
    for (let i = 0; i < count; i++) {
      const f = i / count
      const radius = radiusAt(f, H) * 1.02
      const angle = f * Math.PI * 2 * 13 + rand() * 0.35
      bulbs.push({
        position: [
          Math.cos(angle) * radius,
          trunkTop + (H - trunkTop) * f + (rand() - 0.5) * 0.35,
          Math.sin(angle) * radius,
        ],
        color: BULB_COLORS[Math.floor(rand() * BULB_COLORS.length)],
        size: 0.34 + rand() * 0.18,
        order: 0.1 + f * 0.45 + rand() * 0.1, // 아래에서 위로 켜진다
      })
    }
    // 금빛 띠: 전구와 반대 방향으로 감기는 촘촘한 작은 불빛
    const bandCount = Math.round(320 * k2)
    for (let i = 0; i < bandCount; i++) {
      const f = i / bandCount
      const radius = radiusAt(f, H) * 1.05
      const angle = -f * Math.PI * 2 * 6 + 1.3
      bulbs.push({
        position: [Math.cos(angle) * radius, trunkTop + (H - trunkTop) * f, Math.sin(angle) * radius],
        color: [1.0, 0.68, 0.26],
        size: 0.24,
        order: 0.2 + f * 0.4,
      })
    }
    // 장식 구슬 자리
    const ornamentSpots: { position: [number, number, number]; scale: number; color: string }[] = []
    const ornamentCount = Math.round(210 * k2)
    for (let i = 0; i < ornamentCount; i++) {
      const f = Math.pow(rand(), 0.8) * 0.94
      const radius = radiusAt(f, H) * 1.0
      const angle = rand() * Math.PI * 2
      ornamentSpots.push({
        position: [Math.cos(angle) * radius, trunkTop + (H - trunkTop) * f - 0.15, Math.sin(angle) * radius],
        scale: 0.16 + rand() * 0.14,
        color: ORNAMENT_COLORS[Math.floor(rand() * ORNAMENT_COLORS.length)],
      })
    }
    // 별의 빛 번짐과, 나무 전체를 감싸는 은은한 빛
    const glows: GlowPoint[] = [
      { position: [0, H + 0.9 * k, 0], color: [1.0, 0.86, 0.5], size: 13 * k, order: 0.75 },
      { position: [0, H * 0.55, 0], color: [1.0, 0.7, 0.36], size: 30 * k, order: 0.4 },
      { position: [0, H * 0.2, 0], color: [1.0, 0.68, 0.34], size: 22 * k, order: 0.3 },
    ]
    return { bulbs, glows, ornamentSpots }
  }, [H, trunkTop, index, k, k2])

  // 선물 상자: 밑동 둘레에 흩어 놓는다.
  const presentSpots = useMemo(() => {
    const rand = seededRandom(77 + index * 31)
    const list: { position: [number, number, number]; size: [number, number, number]; turn: number; color: string }[] = []
    const presentCount = Math.max(Math.round(16 * k), 6)
    for (let i = 0; i < presentCount; i++) {
      const angle = (i / presentCount) * Math.PI * 2 + rand() * 0.3
      const distance = H * 0.2 + rand() * 1.6
      const w = 0.5 + rand() * 0.7
      const h = 0.4 + rand() * 0.6
      list.push({
        position: [Math.cos(angle) * distance, h / 2, Math.sin(angle) * distance],
        size: [w, h, 0.5 + rand() * 0.6],
        turn: rand() * Math.PI,
        color: PRESENT_COLORS[Math.floor(rand() * PRESENT_COLORS.length)],
      })
    }
    return list
  }, [H, index, k])

  useLayoutEffect(() => {
    const dummy = new Object3D()
    const color = new Color()
    ornamentSpots.forEach((spot, i) => {
      dummy.position.set(...spot.position)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.setScalar(spot.scale)
      dummy.updateMatrix()
      ornaments.current!.setMatrixAt(i, dummy.matrix)
      ornaments.current!.setColorAt(i, color.set(spot.color))
    })
    ornaments.current!.instanceMatrix.needsUpdate = true
    ornaments.current!.instanceColor!.needsUpdate = true

    presentSpots.forEach((spot, i) => {
      dummy.position.set(...spot.position)
      dummy.rotation.set(0, spot.turn, 0)
      dummy.scale.set(...spot.size)
      dummy.updateMatrix()
      presents.current!.setMatrixAt(i, dummy.matrix)
      presents.current!.setColorAt(i, color.set(spot.color))
      // 리본: 상자를 한 바퀴 두른 얇은 띠
      dummy.scale.set(spot.size[0] * 1.03, spot.size[1] * 1.03, spot.size[2] * 0.18)
      dummy.updateMatrix()
      ribbons.current!.setMatrixAt(i, dummy.matrix)
    })
    presents.current!.instanceMatrix.needsUpdate = true
    presents.current!.instanceColor!.needsUpdate = true
    ribbons.current!.instanceMatrix.needsUpdate = true
  }, [ornamentSpots, presentSpots])

  useFrame((state) => {
    // 트리의 불은 가로등과 따로 움직인다(treeLight.ts): 초저녁의 맨 마지막에 아래에서 위로 한꺼번에 켜진다.
    const level = treeLight.level
    const boost = treeLight.boost
    // 켜지는 순간 작은 종소리가 난다(여러 그루가 함께 켜지므로, 나와 가장 가까운 트리만 소리를 낸다).
    if (treeLight.justLit && isNearestTree(index)) audioEngine.chime()
    const on = MathUtils.smoothstep(level, 0.15, 0.85) * boost
    // 밤에 나무가 검은 덩어리로 보이지 않게, 전구 빛을 받은 것처럼 살짝 빛나게 한다.
    leaves.emissiveIntensity = on * 0.22
    // 별은 전구가 다 올라간 뒤 마지막에 켜진다.
    const starOn = MathUtils.smoothstep(level, 0.72, 0.95) * boost
    if (starMaterial.current) starMaterial.current.color.setRGB(1.0, 0.8, 0.36).multiplyScalar(0.6 + starOn * 4.5)
    if (starInner.current) starInner.current.color.setRGB(1.0, 0.82, 0.4).multiplyScalar(0.5 + starOn * 1.8)
    // 별은 천천히 돌면서 숨 쉬듯 커졌다 작아진다.
    if (star.current) {
      star.current.rotation.y = state.clock.elapsedTime * 0.4
      star.current.scale.setScalar(1 + Math.sin(state.clock.elapsedTime * 2.1) * 0.06)
    }
    // 트리의 불빛이 주변 눈과 벽, 사람을 물들인다. 숨 쉬듯 아주 천천히 밝아졌다 어두워진다.
    const breathe = 1 + Math.sin(state.clock.elapsedTime * 0.9) * 0.05
    requestSpot(x, groundHeight(x, z) + H * 0.4, z, 34 * k, treeGlow, on * 1.25 * breathe)
  })

  return (
    <group position={[x, groundHeight(x, z), z]}>
      {/* 줄기 */}
      <mesh position={[0, trunkTop / 2 + 0.2, 0]} castShadow>
        <cylinderGeometry args={[H * 0.03, H * 0.04, trunkTop + 0.4, 10]} />
        <meshStandardMaterial color="#4a3426" roughness={1} />
      </mesh>

      {/* 잎: 일곱 층이 하나의 재질을 같이 쓴다 */}
      {tiers.map((tier, i) => (
        <mesh key={i} position={[0, tier.y, 0]} material={leaves} castShadow receiveShadow>
          <coneGeometry args={[tier.radius, tier.height, 14]} />
        </mesh>
      ))}

      {/* 장식 구슬 */}
      <instancedMesh ref={ornaments} args={[undefined, undefined, ornamentSpots.length]} material={ornamentMaterial}>
        <sphereGeometry args={[1, 12, 10]} />
      </instancedMesh>

      {/* 선물 상자와 리본 */}
      <instancedMesh ref={presents} args={[undefined, undefined, presentSpots.length]} material={presentMaterial} castShadow>
        <boxGeometry args={[1, 1, 1]} />
      </instancedMesh>
      <instancedMesh ref={ribbons} args={[undefined, undefined, presentSpots.length]} material={ribbonMaterial}>
        <boxGeometry args={[1, 1, 1]} />
      </instancedMesh>

      {/* 꼭대기의 별: 뾰족한 도형 둘을 엇갈려 겹쳤다 */}
      <group position={[0, H + 0.9 * k, 0]} scale={Math.pow(k, 0.8)}>
        <mesh ref={star}>
          <octahedronGeometry args={[1.15, 0]} />
          <meshBasicMaterial ref={starMaterial} />
        </mesh>
        <mesh rotation={[0, Math.PI / 4, Math.PI / 4]} scale={0.8}>
          <octahedronGeometry args={[1.15, 0]} />
          <meshBasicMaterial ref={starInner} />
        </mesh>
      </group>

      <GlowPoints points={bulbs} intensity={1.15} twinkle={0.35} breathe={0.2} core={0.45} snowSpread={1.0} level={treeLevel} gain={treeGain} />
      <GlowPoints points={glows} intensity={0.1} twinkle={0.1} core={0.08} snowSpread={0.5} level={treeLevel} gain={treeGain} />
    </group>
  )
}

/** 내 캐릭터에게 가장 가까운 큰 트리인지 */
function isNearestTree(index: number): boolean {
  const me = world.getLocalCharacter()
  if (!me) return index === 0
  let best = 0
  let bestDistance = Infinity
  BIG_TREES.forEach((tree, i) => {
    const d = Math.hypot(tree.x - me.x, tree.z - me.z)
    if (d < bestDistance) {
      bestDistance = d
      best = i
    }
  })
  return best === index
}

/** 큰 트리 전부 */
export function ChristmasTree() {
  return (
    <>
      {BIG_TREES.map((place, i) => (
        <BigTree key={i} place={place} index={i} />
      ))}
    </>
  )
}
