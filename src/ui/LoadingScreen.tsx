/**
 * 로딩 화면: 모델을 받는 동안 보여 주는 화면.
 * 로딩도 분위기의 일부라서, 눈이 내리는 밤과 차례로 켜지는 전구로 기다림을 채운다.
 * 다 받으면 버튼 없이 스르르 걷히며 바로 광장으로 들어간다.
 */
import { useEffect, useState } from 'react'
import { useProgress } from '@react-three/drei'
import { startIntro } from '../scene/intro'

interface LoadingScreenProps {
  /** 걷는 구역 지도 같은 준비 자료를 다 읽었는지 */
  dataReady: boolean
}

/** 눈송이 자리: 매번 같은 모양이 되도록 미리 정해 둔다 */
const FLAKES = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: ((i * 53) % 90) / 10,
  duration: 7 + ((i * 29) % 60) / 10,
  size: 3 + ((i * 17) % 4),
}))

export function LoadingScreen({ dataReady }: LoadingScreenProps) {
  // drei가 알려 주는 읽기 상태: 모델과 텍스처를 몇 개 중 몇 개 읽었는지
  const { active, loaded, total } = useProgress()
  const finished = dataReady && total > 0 && loaded >= total && !active

  const [leaving, setLeaving] = useState(false)
  const [gone, setGone] = useState(false)
  useEffect(() => {
    if (!finished) return
    // 다 읽은 뒤 첫 화면이 그려질 틈을 잠깐 주고 걷는다.
    const fade = window.setTimeout(() => {
      setLeaving(true)
      // 화면이 걷히는 순간부터 첫 접속 연출(불이 하나씩 켜짐)이 시작된다.
      startIntro()
    }, 700)
    const remove = window.setTimeout(() => setGone(true), 700 + 1600)
    return () => {
      window.clearTimeout(fade)
      window.clearTimeout(remove)
    }
  }, [finished])

  if (gone) return null
  return (
    <div className={leaving ? 'loading-screen is-leaving' : 'loading-screen'} role="status" aria-live="polite">
      <div className="loading-snow" aria-hidden="true">
        {FLAKES.map((flake, i) => (
          <span
            key={i}
            style={{
              left: `${flake.left}%`,
              width: flake.size,
              height: flake.size,
              animationDelay: `-${flake.delay}s`,
              animationDuration: `${flake.duration}s`,
            }}
          />
        ))}
      </div>
      <div className="loading-center">
        <h1>크리스마스 서울</h1>
        <div className="loading-bulbs" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <i key={i} style={{ animationDelay: `${i * 0.22}s` }} />
          ))}
        </div>
        <p>눈 내리는 밤을 준비하고 있어요</p>
      </div>
    </div>
  )
}
