/**
 * 가로등 불빛: 모델에 표시되어 있던 조명 자리마다 빛 번짐과 바닥의 빛 웅덩이를 놓는다.
 * 초저녁에 하나씩 켜지고 새벽에 꺼진다.
 */
import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, Color, Object3D, type InstancedMesh } from 'three'
import { groundHeight } from '../../world/walkArea'
import { env, lampOn } from '../env'
import { seededRandom } from '../layout'
import { sceneData } from '../sceneData'
import { createPoolTexture } from '../textures'
import { GlowPoints, type GlowPoint } from './GlowPoints'

/** 2700K대의 따뜻한 전구색 */
const WARM: [number, number, number] = [1.0, 0.72, 0.42]
const WARM_COLOR = new Color(...WARM)
/** 이 높이(m)보다 높은 조명은 넓게 비추는 큰 조명으로 본다 */
const TALL = 8

export function CityLights() {
  const lights = sceneData.lights
  const pools = useRef<InstancedMesh>(null)
  const poolTexture = useMemo(createPoolTexture, [])

  const orders = useMemo(() => {
    const rand = seededRandom(7)
    return lights.map(() => rand())
  }, [lights])

  const halos = useMemo<GlowPoint[]>(
    () =>
      lights.map((light, i) => ({
        position: [light.x, light.y, light.z],
        color: WARM,
        size: light.y > TALL ? 9 : 5.5,
        order: orders[i],
      })),
    [lights, orders],
  )

  useLayoutEffect(() => {
    const dummy = new Object3D()
    lights.forEach((light, i) => {
      // 빛 웅덩이는 조명 바로 아래 바닥에 눕힌다. 높은 조명일수록 넓게 퍼진다.
      const size = light.y > TALL ? 40 : 22
      dummy.position.set(light.x, groundHeight(light.x, light.z) + 0.28, light.z)
      dummy.rotation.set(-Math.PI / 2, 0, 0)
      dummy.scale.set(size, size, 1)
      dummy.updateMatrix()
      pools.current!.setMatrixAt(i, dummy.matrix)
    })
    pools.current!.instanceMatrix.needsUpdate = true
  }, [lights])

  const color = useMemo(() => new Color(), [])
  useFrame(() => {
    if (!pools.current) return
    for (let i = 0; i < lights.length; i++) {
      const on = lampOn(env.lampLevel, orders[i])
      pools.current.setColorAt(i, color.copy(WARM_COLOR).multiplyScalar(on * (lights[i].y > TALL ? 0.4 : 0.75)))
    }
    pools.current.instanceColor!.needsUpdate = true
    pools.current.visible = env.lampLevel > 0.001
  })

  if (lights.length === 0) return null
  return (
    <group>
      <instancedMesh ref={pools} args={[undefined, undefined, lights.length]} renderOrder={2} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={poolTexture}
          blending={AdditiveBlending}
          transparent
          depthWrite={false}
          fog={false}
          polygonOffset
          polygonOffsetFactor={-4}
        />
      </instancedMesh>
      <GlowPoints points={halos} intensity={0.8} twinkle={0.05} core={0.14} snowSpread={0.9} />
    </group>
  )
}
