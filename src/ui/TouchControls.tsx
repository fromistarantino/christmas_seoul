/**
 * 스마트폰과 태블릿에서 화면에 나오는 조작 버튼.
 *
 *   왼쪽 아래   조이스틱: 밀면 걷고, 고리 바깥까지 더 밀면 달린다
 *   오른쪽 아래 몸짓 버튼: 손 흔들기, 인사, 웃기, 눈사람
 *   위쪽        도움말(?) 버튼
 *
 * 촬영용 휴대폰 화면(?film=phone, input/device.ts)에서는 키보드로 움직여도 조이스틱과 버튼이 손가락으로 누른 것처럼 따라 움직인다:
 * W A S D를 누르면 손잡이가 그쪽으로 밀리고, Shift를 함께 누르면 고리 끝까지 밀려 달리는 표시가 켜진다.
 *
 * 버튼은 키보드의 키와 같은 명령을 입력 모듈(input/input.ts)에 넣기만 한다.
 * 가까운 것을 쓰는 버튼(앉기, 자전거 타기 등)은 그때그때 가운데에 뜬다(KeyHints.tsx).
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { IS_PHONE_FILM } from '../input/device'
import { input, type Action } from '../input/input'
import { world } from '../world/worldState'
import { uiState } from './uiState'

/** 조이스틱의 손잡이가 가운데에서 움직일 수 있는 거리(픽셀) */
const STICK_REACH = 40
/** 가운데에서 이만큼(손잡이 거리의 비율) 안쪽은 움직이지 않은 것으로 본다 */
const STICK_DEAD = 0.22
/** 손가락이 이만큼(손잡이 거리의 비율) 넘게 나가면 달린다 */
const STICK_RUN = 1.5
/** 촬영용: 키보드로 걸을 때 손잡이가 밀리는 거리(손잡이 거리의 비율). 달릴 때는 끝(1)까지 간다 */
const KEY_WALK_REACH = 0.58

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
    // 촬영용: 키보드로 걷는 동안 손잡이를 손가락이 민 것처럼 움직인다(실제 이동은 키보드가 한다).
    let frame = 0
    if (IS_PHONE_FILM) {
      let shownX = 0
      let shownY = 0
      let last = performance.now()
      let wasOn = false
      const follow = (now: number) => {
        frame = requestAnimationFrame(follow)
        const dt = Math.min((now - last) / 1000, 0.1)
        last = now
        if (finger !== -1) return
        let x = 0
        let y = 0
        if (input.isHeld('KeyW')) y -= 1
        if (input.isHeld('KeyS')) y += 1
        if (input.isHeld('KeyD')) x += 1
        if (input.isHeld('KeyA')) x -= 1
        const length = Math.hypot(x, y)
        const on = length > 0
        const run = on && (input.isHeld('ShiftLeft') || input.isHeld('ShiftRight'))
        // 걸을 때는 고리의 중간쯤까지, 달릴 때는 고리 끝까지 민다.
        const reach = on ? STICK_REACH * (run ? 1 : KEY_WALK_REACH) : 0
        // 사람 손처럼 아주 조금 흔들린다.
        const sway = on ? 1 + Math.sin(now / 260) * 0.035 : 0
        const goalX = on ? (x / length) * reach * sway + Math.sin(now / 410) * 0.9 : 0
        const goalY = on ? (y / length) * reach * sway + Math.cos(now / 530) * 0.9 : 0
        // 밀 때는 빠르게, 놓을 때는 손잡이가 튕겨 돌아오듯 조금 더 빠르게 따라간다.
        const ease = 1 - Math.exp(-(on ? 13 : 20) * dt)
        shownX += (goalX - shownX) * ease
        shownY += (goalY - shownY) * ease
        if (!on && Math.hypot(shownX, shownY) < 0.3) {
          shownX = 0
          shownY = 0
        }
        if (on || wasOn || shownX !== 0 || shownY !== 0) {
          knobEl.style.transform = shownX === 0 && shownY === 0 ? '' : `translate(${shownX.toFixed(1)}px, ${shownY.toFixed(1)}px)`
          el.classList.toggle('stick-on', on)
          // 달리는 표시는 손잡이가 고리 끝에 거의 닿았을 때 켠다.
          el.classList.toggle('stick-run', run && Math.hypot(shownX, shownY) > STICK_REACH * 0.85)
        }
        wasOn = on
      }
      frame = requestAnimationFrame(follow)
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
      cancelAnimationFrame(frame)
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
export function TouchButton(props: { action?: Action; hold?: string; className: string; off?: boolean; label?: string; keyCode?: string; children: ReactNode }) {
  const { action, hold, className, off, label, keyCode, children } = props
  // 촬영용: 이 버튼과 같은 일을 하는 키를 누르면 버튼이 눌린 것처럼 보인다.
  const [keyDown, setKeyDown] = useState(false)
  useEffect(() => {
    if (!IS_PHONE_FILM || !keyCode) return
    let timer = 0
    const down = (e: KeyboardEvent) => {
      if (e.code !== keyCode || e.repeat) return
      setKeyDown(true)
      window.clearTimeout(timer)
      // 키를 톡 치고 바로 떼어도 눌린 모습이 잠깐은 보이게 한다.
      timer = window.setTimeout(() => setKeyDown(false), 220)
    }
    window.addEventListener('keydown', down)
    return () => {
      window.removeEventListener('keydown', down)
      window.clearTimeout(timer)
    }
  }, [keyCode])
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
      className={`${className}${off ? ' touch-off' : ''}${keyDown ? ' touch-pressed' : ''}`}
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
        <TouchButton className="touch-button" action="wave" keyCode="KeyQ">
          손 흔들기
        </TouchButton>
        <TouchButton className="touch-button" action="bow" keyCode="KeyE">
          인사
        </TouchButton>
        <TouchButton className="touch-button" action="smile" keyCode="KeyR">
          웃기
        </TouchButton>
        <TouchButton className="touch-button" action="build" off={!canBuild} keyCode="KeyF">
          눈사람
        </TouchButton>
      </div>
      <button type="button" className="touch-help" aria-label="도움말" onClick={() => uiState.setHelpOpen(!uiState.isHelpOpen())}>
        ?
      </button>
    </>
  )
}
