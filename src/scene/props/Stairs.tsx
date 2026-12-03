/**
 * 청계천 동쪽 끝의 계단.
 * 에셋에는 물가로 내려가는 계단이 서쪽(오간수교 옆)에 하나뿐이라, 산책로 끝에서 되돌아오지 않도록 하나를 더 놓았다.
 * 자리는 걷는 구역 지도(walk.json의 stairs)에 적혀 있고, 여기서는 그 자리에 돌계단의 모습을 만든다.
 * 강가의 난간을 지나는 틈은 도시 모델 쪽에서 그리지 않는다(snowMaterial.ts의 uCutBox).
 */
import { useLayoutEffect, useMemo, useRef } from 'react'
import { MeshStandardMaterial, Object3D, type InstancedMesh } from 'three'
import { walkMeta } from '../../world/walkArea'
import { addSnow } from '../snowMaterial'

/** 디딤판 하나의 깊이(m) */
const TREAD = 0.32

function Stair({ stair }: { stair: (typeof walkMeta.stairs)[number] }) {
  const steps = useRef<InstancedMesh>(null)
  const posts = useRef<InstancedMesh>(null)
  const stone = useMemo(() => {
    const material = new MeshStandardMaterial({ color: '#b9b4ab', roughness: 0.95 })
    addSnow(material)
    return material
  }, [])
  const metal = useMemo(() => {
    const material = new MeshStandardMaterial({ color: '#2b2f3a', roughness: 0.6 })
    addSnow(material, { snow: false })
    return material
  }, [])

  const run = Math.abs(stair.topX - stair.bottomX)
  const direction = Math.sign(stair.bottomX - stair.topX) // 내려가는 방향 (+1 동쪽, -1 서쪽)
  const count = Math.round(run / TREAD)
  const tread = run / count
  const rise = (stair.yTop - stair.yBottom) / count
  const depth = stair.maxZ - stair.minZ
  const centerZ = (stair.minZ + stair.maxZ) / 2
  // 계단 바깥쪽(물 쪽) 가장자리: 난간을 세운다
  const outerZ = stair.maxZ - 0.06
  const postCount = Math.floor(count / 3) + 1

  useLayoutEffect(() => {
    const dummy = new Object3D()
    for (let i = 0; i < count; i++) {
      // 디딤판마다 바닥(화단 길)까지 이어진 돌덩이로 만든다: 옆에서 보면 속이 찬 돌계단이다.
      const top = stair.yTop - rise * (i + 1)
      const height = top - stair.yBottom + 0.3
      dummy.position.set(stair.topX + direction * tread * (i + 0.5), top - height / 2, centerZ)
      dummy.scale.set(tread, height, depth)
      dummy.updateMatrix()
      steps.current!.setMatrixAt(i, dummy.matrix)
    }
    steps.current!.instanceMatrix.needsUpdate = true
    steps.current!.computeBoundingSphere()
    for (let i = 0; i < postCount; i++) {
      const along = Math.min(i * 3 + 0.5, count - 0.5)
      dummy.position.set(stair.topX + direction * tread * along, stair.yTop - rise * along + 0.5, outerZ)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      posts.current!.setMatrixAt(i, dummy.matrix)
    }
    posts.current!.instanceMatrix.needsUpdate = true
    posts.current!.computeBoundingSphere()
  }, [stair, count, tread, rise, depth, centerZ, direction, outerZ, postCount])

  // 꼭대기의 디딤 자리: 계단 위에서 난간의 틈을 지나 강가 보도까지
  const landingX = stair.topX + stair.landing / 2
  const landingWidth = Math.abs(stair.landing)
  const landingDepth = stair.maxZ - stair.landingMinZ
  const slope = Math.atan2(stair.yTop - stair.yBottom, run)
  const railLength = Math.hypot(run, stair.yTop - stair.yBottom)

  return (
    <group>
      <instancedMesh ref={steps} args={[undefined, undefined, count]} material={stone} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
      </instancedMesh>
      {/* 꼭대기의 디딤 자리: 계단 쪽은 바닥까지 닿는 돌기둥, 보도 쪽은 얇은 판 */}
      <mesh position={[landingX, (stair.yTop + stair.yBottom) / 2 - 0.15, centerZ]} material={stone} castShadow receiveShadow>
        <boxGeometry args={[landingWidth, stair.yTop - stair.yBottom + 0.3, depth]} />
      </mesh>
      <mesh position={[landingX, stair.yTop - 0.1, stair.landingMinZ + landingDepth / 2]} material={stone} receiveShadow>
        <boxGeometry args={[landingWidth, 0.2, landingDepth]} />
      </mesh>
      {/* 물 쪽 난간: 기둥과 비스듬한 손잡이 */}
      <instancedMesh ref={posts} args={[undefined, undefined, postCount]} material={metal}>
        <cylinderGeometry args={[0.025, 0.025, 1.0, 6]} />
      </instancedMesh>
      <mesh
        position={[(stair.topX + stair.bottomX) / 2, (stair.yTop + stair.yBottom) / 2 + 1.0, outerZ]}
        rotation-z={direction * -slope}
        material={metal}
      >
        <boxGeometry args={[railLength, 0.05, 0.05]} />
      </mesh>
      <mesh position={[landingX, stair.yTop + 1.0, outerZ]} material={metal}>
        <boxGeometry args={[landingWidth, 0.05, 0.05]} />
      </mesh>
    </group>
  )
}

export function Stairs() {
  return (
    <>
      {walkMeta.stairs.map((stair) => (
        <Stair key={stair.name} stair={stair} />
      ))}
    </>
  )
}
