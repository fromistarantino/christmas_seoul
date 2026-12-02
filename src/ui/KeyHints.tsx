/**
 * 화면 아래의 작은 조작 안내.
 */
import { useEffect, useState } from 'react'
import { world } from '../world/worldState'

interface Hint {
  keys: string[]
  label: string
  /** 눈이 쌓여 있을 때만 쓸 수 있는 키인지 */
  needsSnow?: boolean
}

const HINTS: Hint[] = [
  { keys: ['W', 'A', 'S', 'D'], label: '걷기' },
  { keys: ['클릭'], label: '그곳으로 가기' },
  { keys: ['←', '→', '↑', '↓'], label: '둘러보기' },
  { keys: ['Q'], label: '손 흔들기' },
  { keys: ['E'], label: '인사' },
  { keys: ['F'], label: '눈사람', needsSnow: true },
]

export function KeyHints() {
  // 눈이 그친 지 오래되면 눈사람 안내가 흐려진다.
  const [canBuild, setCanBuild] = useState(true)
  useEffect(() => {
    const id = window.setInterval(() => setCanBuild(world.canBuildSnowman()), 500)
    return () => window.clearInterval(id)
  }, [])

  return (
    <div className="key-hints" aria-label="조작 안내">
      {HINTS.map((hint) => (
        <span
          className={hint.needsSnow && !canBuild ? 'key-hint key-hint-off' : 'key-hint'}
          key={hint.label}
        >
          {hint.keys.map((key) => (
            <kbd key={key}>{key}</kbd>
          ))}
          {hint.label}
        </span>
      ))}
    </div>
  )
}
