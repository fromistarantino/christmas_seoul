/**
 * 가로등: 기둥, 따뜻한 색 등, 빛 번짐, 바닥에 떨어지는 빛 웅덩이.
 * 초저녁에 하나씩 켜지고 새벽에 꺼진다.
 */
import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, Color, Object3D, type InstancedMesh } from 'three'
import { env, lampOn } from '../env'
import { LAMP_HEIGHT, LAMP_POSITIONS, seededRandom } from '../layout'
import { createPoolTexture } from '../textures'
import { GlowPoints, type GlowPoint } from './GlowPoints'

/** 2700K대의 따뜻한 전구색 */
const WARM: [number, number, number] = [1.0, 0.72, 0.42]
const WARM_COLOR = new Color(...WARM)

export function StreetLamps() {
  const count = LAMP_POSITIONS.length
  const poles = useRef<InstancedMesh>(null)
  const heads = useRef<InstancedMesh>(null)
  const pools = useRef<InstancedMesh>(null)

  // 가로등마다 켜지는 순서를 다르게 준다.
  const orders = useMemo(() => {
    const rand = seededRandom(7)
    return LAMP_POSITIONS.map(() => rand())
  }, [])

  const poolTexture = useMemo(createPoolTexture, [])

  const halos = useMemo<GlowPoint[]>(
    () =>
      LAMP_POSITIONS.map(([x, z], i) => ({
        position: [x, LAMP_HEIGHT, z],
        color: WARM,
        size: 5.5,
        order: orders[i],
      })),
    [orders],
  )

  // 자리 잡기는 처음 한 번만 한다.
  useLayoutEffect(() => {
    const dummy = new Object3D()
    LAMP_POSITIONS.forEach(([x, z], i) => {
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.position.set(x, LAMP_HEIGHT / 2, z)
      dummy.updateMatrix()
      poles.current!.setMatrixAt(i, dummy.matrix)

      dummy.position.set(x, LAMP_HEIGHT, z)
      dummy.updateMatrix()
      heads.current!.setMatrixAt(i, dummy.matrix)

      // 빛 웅덩이는 바닥에 눕힌다.
      dummy.position.set(x, 0.07, z)
      dummy.rotation.set(-Math.PI / 2, 0, 0)
      dummy.updateMatrix()
      pools.current!.setMatrixAt(i, dummy.matrix)
    })
    poles.current!.instanceMatrix.needsUpdate = true
    heads.current!.instanceMatrix.needsUpdate = true
    pools.current!.instanceMatrix.needsUpdate = true
  }, [])

  const color = useMemo(() => new Color(), [])

  useFrame(() => {
    if (!heads.current || !pools.current) return
    for (let i = 0; i < count; i++) {
      const on = lampOn(env.lampLevel, orders[i])
      // 꺼져 있을 때도 등갓이 희미하게 보이도록 조금 남긴다. 1보다 큰 값은 블룸으로 번진다.
      heads.current.setColorAt(i, color.copy(WARM_COLOR).multiplyScalar(0.12 + on * 3.2))
      pools.current.setColorAt(i, color.copy(WARM_COLOR).multiplyScalar(on * 0.8))
    }
    heads.current.instanceColor!.needsUpdate = true
    pools.current.instanceColor!.needsUpdate = true
    pools.current.visible = env.lampLevel > 0.001
  })

  return (
    <group>
      <instancedMesh ref={poles} args={[undefined, undefined, count]} castShadow>
        <cylinderGeometry args={[0.07, 0.11, LAMP_HEIGHT, 8]} />
        <meshStandardMaterial color="#2b2f3a" roughness={0.8} />
      </instancedMesh>

      <instancedMesh ref={heads} args={[undefined, undefined, count]}>
        <sphereGeometry args={[0.3, 16, 12]} />
        <meshBasicMaterial />
      </instancedMesh>

      <instancedMesh ref={pools} args={[undefined, undefined, count]} renderOrder={2}>
        <planeGeometry args={[22, 22]} />
        <meshBasicMaterial
          map={poolTexture}
          blending={AdditiveBlending}
          transparent
          depthWrite={false}
          fog={false}
        />
      </instancedMesh>

      <GlowPoints points={halos} intensity={0.75} twinkle={0.05} core={0.16} snowSpread={0.9} />
    </group>
  )
}
