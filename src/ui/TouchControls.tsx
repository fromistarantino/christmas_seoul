/**
 * 스마트폰과 태블릿에서 화면에 나오는 조작 버튼.
 *
 *   왼쪽 아래   조이스틱: 밀면 걷고, 고리 바깥까지 더 밀면 달린다
 *   오른쪽 아래 몸짓 버튼: 손 흔들기, 인사, 웃기, 눈사람, 눕기
 *   위쪽        도움말(?) 버튼
 *
 * 버튼은 키보드의 키와 같은 명령을 입력 모듈(input/input.ts)에 넣기만 한다.
 * 가까운 것을 쓰는 버튼(앉기, 자전거 타기 등)은 그때그때 가운데에 뜬다(KeyHints.tsx).
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { input, type Action } from '../input/input'
import { world } from '../world/worldState'
import { uiState } from './uiState'

/** 조이스틱의 손잡이가 가운데에서 움직일 수 있는 거리(픽셀) */
const STICK_REACH = 40
/** 가운데에서 이만큼(손잡이 거리의 비율) 안쪽은 움직이지 않은 것으로 본다 */
const STICK_DEAD = 0.22
/** 손가락이 이만큼(손잡이 거리의 비율) 넘게 나가면 달린다 */
const STICK_RUN = 1.5

function Joystick() {
  const pad = useRef<HTMLDivElement>(null)
  const knob = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = pad.current
    const knobEl = knob.current
    if (!el || !knobEl) return
    /** 조이스틱을 잡고 있는 손가락(없으면 -1)과 조이스틱의 가운데 */
    let finger = -1
    let centerX = 0
    let centerY = 0

    const update = (e: PointerEvent) => {
      const dx = e.clientX - centerX
      const dy = e.clientY - centerY
      const dist = Math.hypot(dx, dy)
      const shown = dist > STICK_REACH ? STICK_REACH / dist : 1
      knobEl.style.transform = `translate(${dx * shown}px, ${dy * shown}px)`
      const run = dist > STICK_REACH * STICK_RUN
      el.classList.toggle('stick-run', run)
      if (dist < STICK_REACH * STICK_DEAD) input.setStick(0, 0, false)
      // 화면은 아래로 갈수록 값이 커지므로, 위로 미는 것이 앞으로 가는 것이 되게 뒤집는다.
      else input.setStick(dx / dist, -dy / dist, run)
    }
    const release = () => {
      finger = -1
      knobEl.style.transform = ''
      el.classList.remove('stick-on', 'stick-run')
      input.setStick(0, 0, false)
    }
    const down = (e: PointerEvent) => {
      if (finger !== -1) return
      e.preventDefault()
      finger = e.pointerId
      el.setPointerCapture(finger)
      const rect = el.getBoundingClientRect()
      centerX = rect.left + rect.width / 2
      centerY = rect.top + rect.height / 2
      el.classList.add('stick-on')
      update(e)
    }
    const move = (e: PointerEvent) => {
      if (e.pointerId === finger) update(e)
    }
    const up = (e: PointerEvent) => {
      if (e.pointerId === finger) release()
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    // 다른 앱으로 넘어가면 손을 뗀 것으로 본다.
    window.addEventListener('blur', release)
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      window.removeEventListener('blur', release)
      release()
    }
  }, [])

  return (
    <div ref={pad} className="stick" aria-label="걷기 조이스틱">
      <div className="stick-ring">
        <div ref={knob} className="stick-knob" />
      </div>
    </div>
  )
}

/**
 * 화면의 버튼 하나. 손가락이 닿는 순간 행동을 넣고, hold가 있으면 누르고 있는 동안 그 키를 누른 것으로 친다.
 * (click이 아니라 닿는 순간에 반응해야 누르는 맛이 늦지 않다)
 */
export function TouchButton(props: { action?: Action; hold?: string; className: string; off?: boolean; label?: string; children: ReactNode }) {
  const { action, hold, className, off, label, children } = props
  const press = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    if (action) input.pushAction(action)
    if (hold) {
      input.setHeld(hold, true)
      e.currentTarget.setPointerCapture(e.pointerId)
    }
  }
  const release = () => {
    if (hold) input.setHeld(hold, false)
  }
  return (
    <button
      type="button"
      className={off ? `${className} touch-off` : className}
      aria-label={label}
      onPointerDown={press}
      onPointerUp={release}
      onPointerCancel={release}
      // 길게 눌렀을 때 뜨는 메뉴(복사, 공유)를 막는다.
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  )
}

export function TouchControls() {
  // 눈이 그친 지 오래되면 눈사람 버튼이 흐려진다.
  const [canBuild, setCanBuild] = useState(true)
  useEffect(() => {
    const id = window.setInterval(() => setCanBuild(world.canBuildSnowman()), 500)
    return () => window.clearInterval(id)
  }, [])

  return (
    <>
      <Joystick />
      <div className="touch-actions" aria-label="몸짓">
        <TouchButton className="touch-button" action="wave">
          손 흔들기
        </TouchButton>
        <TouchButton className="touch-button" action="bow">
          인사
        </TouchButton>
        <TouchButton className="touch-button" action="smile">
          웃기
        </TouchButton>
        <TouchButton className="touch-button" action="build" off={!canBuild}>
          눈사람
        </TouchButton>
        {/* 눕기: 누운 뒤에 누르고 있으면 팔다리를 휘젓는다(키보드의 X와 같다) */}
        <TouchButton className="touch-button" action="angel" hold="KeyX">
          눕기
        </TouchButton>
      </div>
      <button type="button" className="touch-help" aria-label="도움말" onClick={() => uiState.setHelpOpen(!uiState.isHelpOpen())}>
        ?
      </button>
    </>
  )
}
