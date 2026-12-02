/**
 * 눈 더미: 가로등 밑과 광장 가장자리에 쌓인 둥근 눈.
 */
import { useLayoutEffect, useMemo, useRef } from 'react'
import { Object3D, type InstancedMesh } from 'three'
import { LAMP_POSITIONS, TREE_POSITION, seededRandom } from '../layout'

interface Pile {
  x: number
  z: number
  /** 가로 크기(m) */
  width: number
  /** 높이(m) */
  height: number
}

export function SnowPiles() {
  const mesh = useRef<InstancedMesh>(null)

  const piles = useMemo<Pile[]>(() => {
    const rand = seededRandom(99)
    const list: Pile[] = []
    // 가로등 밑마다 작은 더미
    for (const [x, z] of LAMP_POSITIONS) {
      list.push({ x: x + Math.sign(x) * 0.5, z: z + (rand() - 0.5), width: 1.6 + rand(), height: 0.5 + rand() * 0.4 })
    }
    // 광장 양쪽 가장자리를 따라 치워 놓은 눈
    for (const side of [-1, 1]) {
      for (let z = -50; z < 70; z += 4 + rand() * 5) {
        list.push({ x: side * (23 + rand() * 2.5), z, width: 2.5 + rand() * 3, height: 0.6 + rand() * 0.9 })
      }
    }
    // 광화문 석축과 담장 밑
    for (let x = -80; x <= 80; x += 6 + rand() * 6) {
      if (Math.abs(x) < 16) continue // 문 앞은 비운다
      list.push({ x, z: -52.2 - rand(), width: 3 + rand() * 3, height: 0.7 + rand() * 0.8 })
    }
    // 광장 남쪽 끝: 구역의 경계를 눈 더미로 가린다
    for (let x = -24; x <= 24; x += 2.5 + rand() * 2.5) {
      list.push({ x, z: 73 + rand() * 1.5, width: 3 + rand() * 2.5, height: 0.8 + rand() * 0.9 })
    }
    // 트리 둘레
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rand()
      list.push({ x: TREE_POSITION[0] + Math.cos(a) * 5.5, z: TREE_POSITION[1] + Math.sin(a) * 5.5, width: 1.5 + rand() * 1.5, height: 0.4 + rand() * 0.4 })
    }
    return list
  }, [])

  useLayoutEffect(() => {
    const dummy = new Object3D()
    const rand = seededRandom(5)
    piles.forEach((p, i) => {
      // 공을 납작하게 눌러 반쯤 땅에 묻는다.
      dummy.position.set(p.x, p.height * 0.15, p.z)
      dummy.scale.set(p.width / 2, p.height, (p.width / 2) * (0.7 + rand() * 0.5))
      dummy.rotation.set(0, rand() * Math.PI, 0)
      dummy.updateMatrix()
      mesh.current!.setMatrixAt(i, dummy.matrix)
    })
    mesh.current!.instanceMatrix.needsUpdate = true
  }, [piles])

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, piles.length]} castShadow receiveShadow>
      <icosahedronGeometry args={[1, 2]} />
      <meshStandardMaterial color="#f4f7fb" roughness={1} />
    </instancedMesh>
  )
}
