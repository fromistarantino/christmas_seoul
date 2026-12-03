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
  { keys: ['Shift'], label: '달리기' },
  { keys: ['클릭'], label: '그곳으로 가기' },
  { keys: ['←', '→', '↑', '↓'], label: '둘러보기' },
  { keys: ['Q'], label: '손 흔들기' },
  { keys: ['E'], label: '인사' },
  { keys: ['F'], label: '눈사람', needsSnow: true },
]

/** 자리를 쓰고 있을 때, 다시 누르면 무엇을 하게 되는지 */
const LEAVE_LABEL = { seat: '일어나기', warm: '그만 쬐기', instrument: '연주 그만하기', stall: '' } as const

export function KeyHints() {
  // 눈이 그친 지 오래되면 눈사람 안내가 흐려진다.
  const [canBuild, setCanBuild] = useState(true)
  // 가까이에 쓸 수 있는 자리가 있으면 그 안내가 뜬다(앉기, 손 쬐기, 음식 받기, 연주하기).
  const [spotLabel, setSpotLabel] = useState('')
  useEffect(() => {
    const id = window.setInterval(() => {
      setCanBuild(world.canBuildSnowman())
      const using = world.getLocalSpot()
      setSpotLabel(using ? LEAVE_LABEL[using.kind] : (world.getNearbySpot()?.label ?? ''))
    }, 250)
    return () => window.clearInterval(id)
  }, [])

  return (
    <>
      {spotLabel && (
        <div className="spot-hint" aria-live="polite">
          <kbd>스페이스</kbd>
          {spotLabel}
        </div>
      )}
      <KeyHintBar canBuild={canBuild} />
    </>
  )
}

function KeyHintBar({ canBuild }: { canBuild: boolean }) {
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
