/**
 * 새로 세운 가로등의 기둥과 등.
 * 불빛(빛 번짐, 바닥의 빛 웅덩이)은 CityLights가 다른 조명과 함께 그린다.
 * 맵이 넓어 가로등이 수백 개라서, 칸별로 나눠 가까운 칸만 그린다(scene/chunks.tsx).
 */
import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, ConeGeometry, CylinderGeometry, MeshBasicMaterial, MeshStandardMaterial, Object3D, SphereGeometry, type InstancedMesh } from 'three'
import { NearChunk, splitIntoChunks } from '../chunks'
import { env } from '../env'
import { LAMP_POST_HEIGHT, sceneData, type LampPost } from '../sceneData'

const WARM = new Color(1.0, 0.74, 0.45)

// 모든 칸이 같은 도형과 재질을 함께 쓴다.
const POLE = new CylinderGeometry(0.055, 0.09, LAMP_POST_HEIGHT, 8)
const HEAD = new SphereGeometry(0.26, 12, 8)
const CAP = new ConeGeometry(0.34, 0.22, 10)
const METAL = new MeshStandardMaterial({ color: '#262a36', roughness: 0.7 })

function LampChunk({ posts, headMaterial }: { posts: LampPost[]; headMaterial: MeshBasicMaterial }) {
  const poles = useRef<InstancedMesh>(null)
  const caps = useRef<InstancedMesh>(null)
  const heads = useRef<InstancedMesh>(null)

  useLayoutEffect(() => {
    const dummy = new Object3D()
    posts.forEach((post, i) => {
      dummy.position.set(post.x, post.y + LAMP_POST_HEIGHT / 2, post.z)
      dummy.updateMatrix()
      poles.current!.setMatrixAt(i, dummy.matrix)
      dummy.position.set(post.x, post.y + LAMP_POST_HEIGHT, post.z)
      dummy.updateMatrix()
      heads.current!.setMatrixAt(i, dummy.matrix)
      dummy.position.set(post.x, post.y + LAMP_POST_HEIGHT + 0.32, post.z)
      dummy.updateMatrix()
      caps.current!.setMatrixAt(i, dummy.matrix)
    })
    for (const mesh of [poles.current!, heads.current!, caps.current!]) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }, [posts])

  return (
    <>
      <instancedMesh ref={poles} args={[POLE, METAL, posts.length]} castShadow />
      <instancedMesh ref={heads} args={[HEAD, headMaterial, posts.length]} />
      <instancedMesh ref={caps} args={[CAP, METAL, posts.length]} />
    </>
  )
}

export function LampPosts() {
  const chunks = useMemo(() => splitIntoChunks(sceneData.lampPosts), [])
  // 등의 밝기는 모두 같아서, 재질 하나의 색만 바꾼다.
  const headMaterial = useMemo(() => new MeshBasicMaterial(), [])

  useFrame(() => {
    // 꺼져 있을 때도 등이 희미하게 보이게 조금 남긴다. 1보다 큰 값은 블룸으로 번진다.
    headMaterial.color.copy(WARM).multiplyScalar(0.25 + env.lampLevel * 3.0)
  })

  return (
    <group>
      {chunks.map((chunk) => (
        <NearChunk key={chunk.key} x={chunk.x} z={chunk.z}>
          <LampChunk posts={chunk.items} headMaterial={headMaterial} />
        </NearChunk>
      ))}
    </group>
  )
}
