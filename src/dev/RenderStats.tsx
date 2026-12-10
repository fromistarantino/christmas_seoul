/**
 * 확인용: 한 장을 그리는 데 든 일의 양을 잰다 (?debug=1 일 때만 켜진다).
 *
 * 개발자 도구에서 window.__stats 를 보면 방금 그린 한 장의 '그리기 횟수(calls)'와 '삼각형 수(triangles)'가 나온다.
 * 그리기 횟수는 화면에 보이는 물건 덩어리의 수와 비슷하다. 이 숫자가 크면 느려지기 쉽다.
 * 기기의 빠르기와 상관없이 같은 숫자가 나오므로, 무엇을 더했을 때 얼마나 무거워졌는지 견줄 수 있다.
 */
import { useEffect } from 'react'
import { useFrame, useThree } from '@react-three/fiber'

export const STATS_ON = new URLSearchParams(window.location.search).has('debug')

export function RenderStats() {
  const gl = useThree((state) => state.gl)
  useEffect(() => {
    // 빛 번짐 같은 후처리가 화면을 여러 번 그리므로, 한 장이 끝날 때까지 숫자를 모은다.
    gl.info.autoReset = false
    return () => {
      gl.info.autoReset = true
    }
  }, [gl])
  // 다른 것들보다 먼저 돈다: 지난 장에서 모인 숫자를 적어 두고 0으로 되돌린다.
  useFrame(() => {
    const target = window as unknown as { __stats: Record<string, number> }
    target.__stats = {
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      points: gl.info.render.points,
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
      programs: gl.info.programs?.length ?? 0,
    }
    gl.info.reset()
  }, -1000)
  return null
}
