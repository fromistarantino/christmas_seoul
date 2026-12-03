/**
 * 나무: 모델에서 나무가 있던 자리에 코드로 만든 단순한 겨울 나무를 세운다.
 * (원래 모델의 나무는 잎 하나하나가 그려져 있어 웹에는 너무 무겁다)
 * 눈 재질을 써서 가지 위에 눈이 얹힌다.
 */
import { useLayoutEffect, useMemo, useRef } from 'react'
import { CylinderGeometry, IcosahedronGeometry, MeshStandardMaterial, Object3D, type InstancedMesh } from 'three'
import { NearChunk, splitIntoChunks } from '../chunks'
import { walkBounds } from '../../world/walkArea'
import { seededRandom } from '../layout'
import { sceneData, type TreeSpot } from '../sceneData'
import { addSnow } from '../snowMaterial'
import { GlowPoints, type GlowPoint } from './GlowPoints'

/** 걷는 구역에서 이 거리(m) 안의 나무에만 전구를 두른다 */
const LIGHTS_WITHIN = 30
/** 나무 한 그루에 다는 전구 수 */
const BULBS_PER_TREE = 36

const BULB_COLORS: [number, number, number][] = [
  [1.0, 0.8, 0.52],
  [1.0, 0.8, 0.52],
  [1.0, 0.72, 0.4],
  [1.0, 0.86, 0.66],
]

// 모든 칸이 같은 도형과 줄기 재질을 함께 쓴다.
const TRUNK = new CylinderGeometry(0.7, 1, 1, 7)
const CROWN = new IcosahedronGeometry(1, 1)
const BARK = new MeshStandardMaterial({ color: '#4a3a30', roughness: 1 })

/** 한 칸의 나무들 (맵이 넓어서 칸별로 나눠 가까운 칸만 그린다. scene/chunks.tsx) */
function TreeChunk({ trees, leafMaterial }: { trees: TreeSpot[]; leafMaterial: MeshStandardMaterial }) {
  const trunks = useRef<InstancedMesh>(null)
  const lower = useRef<InstancedMesh>(null)
  const upper = useRef<InstancedMesh>(null)

  useLayoutEffect(() => {
    const dummy = new Object3D()
    trees.forEach((tree, i) => {
      // 나무마다 자리에서 정해지는 난수(칸을 어떻게 나누든 같은 모양이 된다)
      const rand = seededRandom(Math.round(tree.x * 31 + tree.z * 17) + 404)
      rand()
      const height = Math.min(tree.height, 11)
      const crown = Math.min(Math.max(tree.radius, 1.3), 3.6)
      const turn = rand() * Math.PI
      // 줄기
      dummy.rotation.set(0, turn, 0)
      dummy.position.set(tree.x, tree.y + height * 0.25, tree.z)
      dummy.scale.set(0.16 + crown * 0.05, height * 0.5, 0.16 + crown * 0.05)
      dummy.updateMatrix()
      trunks.current!.setMatrixAt(i, dummy.matrix)
      // 아래쪽 큰 덩어리와 위쪽 작은 덩어리
      dummy.position.set(tree.x, tree.y + height * 0.58, tree.z)
      dummy.scale.set(crown, height * 0.3, crown)
      dummy.updateMatrix()
      lower.current!.setMatrixAt(i, dummy.matrix)
      dummy.position.set(tree.x + (rand() - 0.5) * 0.5, tree.y + height * 0.84, tree.z + (rand() - 0.5) * 0.5)
      dummy.scale.set(crown * 0.66, height * 0.2, crown * 0.66)
      dummy.updateMatrix()
      upper.current!.setMatrixAt(i, dummy.matrix)
    })
    for (const mesh of [trunks.current!, lower.current!, upper.current!]) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }, [trees])

  return (
    <>
      <instancedMesh ref={trunks} args={[TRUNK, BARK, trees.length]} castShadow />
      <instancedMesh ref={lower} args={[CROWN, leafMaterial, trees.length]} castShadow />
      <instancedMesh ref={upper} args={[CROWN, leafMaterial, trees.length]} castShadow />
    </>
  )
}

export function CityTrees() {
  const trees = sceneData.trees
  const chunks = useMemo(() => splitIntoChunks(trees), [trees])

  const leafMaterial = useMemo(() => {
    const material = new MeshStandardMaterial({ color: '#3a5d4a', roughness: 1, flatShading: true })
    // 밤에 나무가 검은 덩어리로 보이지 않게, 전구 빛을 받은 것처럼 따뜻하게 떠오르게 한다.
    addSnow(material, { warmth: 1.4 })
    return material
  }, [])

  // 나무 전구: 잎 덩어리의 겉면에 점점이 박는다.
  const bulbs = useMemo<GlowPoint[]>(() => {
    const rand = seededRandom(909)
    const points: GlowPoint[] = []
    const bounds = walkBounds()
    for (const tree of trees) {
      // 걷는 구역 지도가 덮는 범위와 그 둘레의 나무에만 전구를 두른다.
      if (tree.x < bounds[0] - LIGHTS_WITHIN || tree.x > bounds[1] + LIGHTS_WITHIN || tree.z < bounds[2] - LIGHTS_WITHIN || tree.z > bounds[3] + LIGHTS_WITHIN) continue
      const height = Math.min(tree.height, 11)
      const crown = Math.min(Math.max(tree.radius, 1.3), 3.6)
      const order = rand()
      // 한 나무의 전구는 같은 박자로 숨 쉰다
      const phase = rand()
      for (let i = 0; i < BULBS_PER_TREE; i++) {
        // 덩어리의 위쪽 반구에서 고르게 뽑는다(아래쪽은 잎에 가려 안 보인다).
        const upper = i % 3 === 0
        const up = 0.1 + rand() * 0.85
        const ring = Math.sqrt(1 - up * up)
        const angle = rand() * Math.PI * 2
        const rx = (upper ? crown * 0.66 : crown) * 1.03
        const ry = (upper ? height * 0.2 : height * 0.3) * 1.03
        const cy = tree.y + height * (upper ? 0.84 : 0.58)
        points.push({
          position: [tree.x + Math.cos(angle) * ring * rx, cy + up * ry, tree.z + Math.sin(angle) * ring * rx],
          color: BULB_COLORS[Math.floor(rand() * BULB_COLORS.length)],
          size: 0.62,
          order: Math.min(Math.max(order + (rand() - 0.5) * 0.2, 0), 1),
          phase,
        })
      }
    }
    return points
  }, [trees])

  if (trees.length === 0) return null
  return (
    <group>
      {/* 깜빡이지 않고, 나무마다 다른 박자로 숨 쉬듯 천천히 밝아졌다 어두워진다 */}
      <GlowPoints points={bulbs} intensity={1.5} twinkle={0.08} breathe={0.42} core={0.42} snowSpread={1.1} />
      {chunks.map((chunk) => (
        <NearChunk key={chunk.key} x={chunk.x} z={chunk.z}>
          <TreeChunk trees={chunk.items} leafMaterial={leafMaterial} />
        </NearChunk>
      ))}
    </group>
  )
}
