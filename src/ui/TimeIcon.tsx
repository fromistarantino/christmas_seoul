/**
 * 화면 구석의 작은 해/달 아이콘.
 * 반원 위를 해(낮)나 달(밤)이 왼쪽에서 오른쪽으로 건너가며 지금 시각을 알려 준다.
 */
import { useEffect, useState } from 'react'
import { world } from '../world/worldState'
import { moonAngleDeg, sunAngleDeg } from '../scene/celestial'

interface IconState {
  /** 지금 떠 있는 것 */
  body: 'sun' | 'moon'
  /** 반원 위 위치 (0 = 왼쪽 끝, 1 = 오른쪽 끝) */
  along: number
  /** 시간대 이름 (낮, 초저녁, 밤, 새벽) */
  label: string
  /** 아이콘 아래에 띄우는 짧은 예고 (없으면 빈 글) */
  notice: string
}

function readIconState(): IconState {
  const t = world.getCycleSeconds()
  // 각도를 0~360으로 맞춘 뒤, 0~180 사이면 떠 있는 것으로 본다.
  const sun = ((sunAngleDeg(t) % 360) + 360) % 360
  const moon = ((moonAngleDeg(t) % 360) + 360) % 360
  const body = sun <= 180 ? 'sun' : 'moon'
  const angle = body === 'sun' ? sun : moon
  return {
    body,
    along: Math.round((angle / 180) * 200) / 200,
    label: world.getPhase().label,
    // 자정 2분 전부터 작은 예고를 띄우고, 불꽃놀이 중에는 하늘을 보라고 알려 준다.
    notice: world.getMidnightElapsed() !== null ? '하늘을 보세요' : world.isMidnightSoon() ? '곧 불꽃놀이예요' : '',
  }
}

const CENTER_X = 36
const HORIZON_Y = 34
const RADIUS = 25

export function TimeIcon() {
  const [state, setState] = useState(readIconState)

  useEffect(() => {
    // 1초에 네 번만 확인하고, 값이 바뀌었을 때만 다시 그린다.
    const id = window.setInterval(() => {
      const next = readIconState()
      setState((prev) =>
        prev.body === next.body && prev.along === next.along && prev.label === next.label && prev.notice === next.notice
          ? prev
          : next,
      )
    }, 250)
    return () => window.clearInterval(id)
  }, [])

  const angle = Math.PI * (1 - state.along)
  const x = CENTER_X + Math.cos(angle) * RADIUS
  const y = HORIZON_Y - Math.sin(angle) * RADIUS

  return (
    <>
      {state.notice && (
        <div className="time-notice" aria-live="polite">
          {state.notice}
        </div>
      )}
      <TimeDial state={state} x={x} y={y} />
    </>
  )
}

function TimeDial({ state, x, y }: { state: IconState; x: number; y: number }) {
  return (
    <div className="time-icon" role="img" aria-label={`지금은 ${state.label}`} title={state.label}>
      <svg width="72" height="44" viewBox="0 0 72 44">
        {/* 해와 달이 지나가는 길 */}
        <path
          d={`M ${CENTER_X - RADIUS} ${HORIZON_Y} A ${RADIUS} ${RADIUS} 0 0 1 ${CENTER_X + RADIUS} ${HORIZON_Y}`}
          fill="none"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1"
          strokeDasharray="1.5 3.5"
          strokeLinecap="round"
        />
        {/* 지평선 */}
        <line
          x1="5"
          y1={HORIZON_Y}
          x2="67"
          y2={HORIZON_Y}
          stroke="rgba(255,255,255,0.45)"
          strokeWidth="1"
          strokeLinecap="round"
        />
        {state.body === 'sun' ? (
          <g>
            <circle cx={x} cy={y} r="8" fill="rgba(255,196,110,0.25)" />
            <circle cx={x} cy={y} r="4.6" fill="#ffd08a" />
          </g>
        ) : (
          <g transform={`translate(${x} ${y})`}>
            <circle r="8" fill="rgba(200,212,255,0.18)" />
            {/* 초승달: 큰 원호와 그보다 완만한 원호 사이의 모양 */}
            <path d="M 1.5 -5 A 5.2 5.2 0 1 0 1.5 5 A 6.5 6.5 0 0 1 1.5 -5 Z" fill="#eef1ff" />
          </g>
        )}
      </svg>
    </div>
  )
}
