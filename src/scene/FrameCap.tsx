/**
 * 1초에 그리는 장수를 제한한다(frameRate.ts의 '절전').
 *
 * 3D 화면(Canvas)은 보통 화면이 새로 고쳐질 때마다(1초에 60번) 한 장씩 그린다.
 * 절전일 때는 Canvas를 '시킬 때만 그리기'로 두고, 여기서 정해진 간격마다 한 장씩 그리라고 시킨다.
 *
 * 쓰는 법: <Canvas frameloop={useFrameloop()}> 안에 <FrameCap /> 을 넣는다.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { useThree } from '@react-three/fiber'
import { frameRate } from './frameRate'

/** Canvas에 줄 그리기 방식: 제한이 있으면 '시킬 때만'(demand), 없으면 '늘'(always) */
export function useFrameloop(): 'always' | 'demand' {
  const mode = useSyncExternalStore(frameRate.subscribe, frameRate.getMode)
  return mode === 'save' ? 'demand' : 'always'
}

export function FrameCap() {
  const invalidate = useThree((state) => state.invalidate)
  const mode = useSyncExternalStore(frameRate.subscribe, frameRate.getMode)

  useEffect(() => {
    const limit = frameRate.limit()
    if (!limit) return
    // 화면이 새로 고쳐지는 박자에 맞추되, 정해진 간격이 지났을 때만 그리라고 시킨다.
    // (간격에서 조금 빼 주는 것은, 박자가 1~2밀리초 어긋나도 한 박자를 통째로 건너뛰지 않게 하려는 것이다)
    const interval = 1000 / limit - 4
    let last = -Infinity
    let id = 0
    const tick = (time: number) => {
      id = window.requestAnimationFrame(tick)
      if (time - last < interval) return
      last = time
      invalidate()
    }
    id = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(id)
  }, [invalidate, mode])

  return null
}
