/**
 * 새로 세운 가로등의 기둥과 등.
 * 불빛(빛 번짐, 바닥의 빛 웅덩이)은 CityLights가 다른 조명과 함께 그린다.
 */
import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, Object3D, type InstancedMesh } from 'three'
import { env } from '../env'
import { LAMP_POST_HEIGHT, sceneData } from '../sceneData'

const WARM = new Color(1.0, 0.74, 0.45)

export function LampPosts() {
  const posts = sceneData.lampPosts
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

  const color = useMemo(() => new Color(), [])
  useFrame(() => {
    if (!heads.current) return
    // 꺼져 있을 때도 등이 희미하게 보이게 조금 남긴다. 1보다 큰 값은 블룸으로 번진다.
    color.copy(WARM).multiplyScalar(0.25 + env.lampLevel * 3.0)
    for (let i = 0; i < posts.length; i++) heads.current.setColorAt(i, color)
    if (heads.current.instanceColor) heads.current.instanceColor.needsUpdate = true
  })

  if (posts.length === 0) return null
  return (
    <group>
      <instancedMesh ref={poles} args={[undefined, undefined, posts.length]} castShadow>
        <cylinderGeometry args={[0.055, 0.09, LAMP_POST_HEIGHT, 8]} />
        <meshStandardMaterial color="#262a36" roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={heads} args={[undefined, undefined, posts.length]}>
        <sphereGeometry args={[0.26, 14, 10]} />
        <meshBasicMaterial />
      </instancedMesh>
      <instancedMesh ref={caps} args={[undefined, undefined, posts.length]}>
        <coneGeometry args={[0.34, 0.22, 10]} />
        <meshStandardMaterial color="#262a36" roughness={0.7} />
      </instancedMesh>
    </group>
  )
}
