/**
 * 화면이 버거운지 지켜보다가 화질 단계를 낮춘다(quality.ts).
 * 들어온 직후(모델을 올리느라 느린 때)와 다른 창을 보고 있을 때는 재지 않는다.
 */
import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { frameRate } from './frameRate'
import { quality } from './quality'

/** 이 시간(초) 동안의 평균으로 판단한다 */
const WINDOW_SECONDS = 4
/** 평균이 1초에 이 장수보다 적으면 한 단계 낮춘다 (절전으로 30장까지만 그릴 때는 그 80%인 24장) */
const LOW_FPS = 38
const LOW_SHARE_OF_LIMIT = 0.8
/** 들어온 뒤 이 시간(초)은 재지 않는다 */
const WARM_UP_SECONDS = 8

export function QualityMonitor() {
  const setDpr = useThree((state) => state.setDpr)
  const measure = useRef({ elapsed: 0, frames: 0, time: 0 })
  // 테스트용(?debug=1): 개발자 도구에서 window.__gl.info 로 한 장에 그리는 양(삼각형 수, 그리기 횟수)을 볼 수 있다.
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('debug')) return
    const debug = window as unknown as { __gl: typeof gl; __three: typeof scene }
    debug.__gl = gl
    debug.__three = scene
  }, [gl, scene])

  // 단계가 바뀌면 화면의 점 배율을 맞춘다.
  useEffect(() => {
    const apply = () => setDpr(quality.pixelRatio())
    apply()
    return quality.subscribe(apply)
  }, [setDpr])

  useFrame((_, delta) => {
    if (quality.isFixed() || quality.getLevel() >= 2) return
    const m = measure.current
    m.elapsed += delta
    // 다른 창을 보다 돌아왔을 때처럼 한 장이 아주 오래 걸린 경우는 빼고 센다.
    if (m.elapsed < WARM_UP_SECONDS || delta > 0.5 || document.hidden) return
    m.frames++
    m.time += delta
    if (m.time < WINDOW_SECONDS) return
    const fps = m.frames / m.time
    m.frames = 0
    m.time = 0
    const limit = frameRate.limit()
    if (fps < (limit ? Math.min(LOW_FPS, limit * LOW_SHARE_OF_LIMIT) : LOW_FPS)) {
      quality.lower()
      // 낮춘 뒤에는 잠깐 쉬었다가 다시 잰다.
      m.elapsed = WARM_UP_SECONDS - 3
    }
  })
  return null
}
