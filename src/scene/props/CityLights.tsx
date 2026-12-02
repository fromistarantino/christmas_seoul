/**
 * 가로등 불빛: 조명 자리마다 빛 번짐(둥근 후광)을 놓는다. 초저녁에 하나씩 켜지고 새벽에 꺼진다.
 * 바닥과 벽에 빛이 묻는 것은 따뜻한 빛 지도(warmLight.ts)가 맡는다.
 */
import { useMemo } from 'react'
import { seededRandom } from '../layout'
import { sceneData } from '../sceneData'
import { GlowPoints, type GlowPoint } from './GlowPoints'

/** 2700K대의 따뜻한 전구색 */
const WARM: [number, number, number] = [1.0, 0.72, 0.42]
/** 이 높이(m)보다 높은 조명은 넓게 비추는 큰 조명으로 본다 */
const TALL = 8

export function CityLights() {
  const lights = sceneData.lights

  const halos = useMemo<GlowPoint[]>(() => {
    const rand = seededRandom(7)
    return lights.map((light) => ({
      position: [light.x, light.y, light.z] as [number, number, number],
      color: WARM,
      size: light.y > TALL ? 9 : 5.5,
      order: rand(),
    }))
  }, [lights])

  if (lights.length === 0) return null
  return <GlowPoints points={halos} intensity={0.8} twinkle={0.05} core={0.14} snowSpread={0.9} />
}
