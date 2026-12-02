/**
 * 나무: 모델에서 나무가 있던 자리에 코드로 만든 단순한 겨울 나무를 세운다.
 * (원래 모델의 나무는 잎 하나하나가 그려져 있어 웹에는 너무 무겁다)
 * 눈 재질을 써서 가지 위에 눈이 얹힌다.
 */
import { useLayoutEffect, useMemo, useRef } from 'react'
import { MeshStandardMaterial, Object3D, type InstancedMesh } from 'three'
import { seededRandom } from '../layout'
import { sceneData } from '../sceneData'
import { addSnow } from '../snowMaterial'

export function CityTrees() {
  const trees = sceneData.trees
  const trunks = useRef<InstancedMesh>(null)
  const lower = useRef<InstancedMesh>(null)
  const upper = useRef<InstancedMesh>(null)

  const leafMaterial = useMemo(() => {
    const material = new MeshStandardMaterial({ color: '#3a5d4a', roughness: 1, flatShading: true })
    addSnow(material)
    return material
  }, [])

  useLayoutEffect(() => {
    const dummy = new Object3D()
    const rand = seededRandom(404)
    trees.forEach((tree, i) => {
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

  if (trees.length === 0) return null
  return (
    <group>
      <instancedMesh ref={trunks} args={[undefined, undefined, trees.length]} castShadow>
        <cylinderGeometry args={[0.7, 1, 1, 7]} />
        <meshStandardMaterial color="#4a3a30" roughness={1} />
      </instancedMesh>
      <instancedMesh ref={lower} args={[undefined, undefined, trees.length]} material={leafMaterial} castShadow>
        <icosahedronGeometry args={[1, 1]} />
      </instancedMesh>
      <instancedMesh ref={upper} args={[undefined, undefined, trees.length]} material={leafMaterial} castShadow>
        <icosahedronGeometry args={[1, 1]} />
      </instancedMesh>
    </group>
  )
}
