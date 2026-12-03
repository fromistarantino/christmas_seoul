/**
 * 입력 모듈: 키보드와 마우스 입력을 한곳에서 받는다.
 *
 * 다른 코드는 '어느 키가 눌렸는지'를 직접 보지 않고, 여기서 정리해 준
 * 이동 방향, 시점 회전, 클릭한 자리, 몸짓 명령만 가져다 쓴다.
 * 나중에 모바일(터치 조이스틱)을 추가할 때 이 파일만 바꾸면 된다.
 *
 * 조작:
 *   W A S D      걷기 (Shift를 함께 누르면 달리기)
 *   땅 클릭       그 자리로 걸어가기
 *   방향키        시점 돌리기 (마우스 드래그로도 된다)
 *   Q / E / F    손 흔들기 / 인사 / 눈사람 만들기
 *   스페이스      가까운 자리 쓰기 (앉기, 손 쬐기, 음식 받기, 연주하기) / 일어나기
 */

/** 키 하나로 하는 행동 */
export type Action = 'wave' | 'bow' | 'build' | 'use'

const ACTION_KEYS: Record<string, Action> = { KeyQ: 'wave', KeyE: 'bow', KeyF: 'build', Space: 'use' }

/** 지금 눌려 있는 키. 한글 입력 상태에서도 동작하도록 글자가 아닌 '키의 자리'로 구분한다. */
const pressed = new Set<string>()
/** 아직 가져가지 않은 행동 명령 */
let actions: Action[] = []

/** 아직 가져가지 않은 마우스 드래그 이동량(픽셀) */
let lookX = 0
let lookY = 0

/** 마우스를 누른 뒤의 상태 */
let pointerDown = false
let dragging = false
let downX = 0
let downY = 0
let downAtMs = 0
/** 아직 가져가지 않은 클릭 (화면 가운데가 0, 가장자리가 ±1인 좌표) */
let click: { x: number; y: number } | null = null

/** 이만큼(픽셀) 넘게 움직이면 클릭이 아니라 드래그로 본다 */
const DRAG_THRESHOLD = 6
/** 이 시간(밀리초)보다 오래 누르면 클릭으로 치지 않는다 */
const CLICK_MAX_MS = 500

const HANDLED_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyQ', 'KeyE', 'KeyF', 'Space',
  'ShiftLeft', 'ShiftRight',
])

/** 음량 막대처럼 키보드를 직접 쓰는 칸에 초점이 있는지 */
function isFormField(target: EventTarget | null): boolean {
  // 버튼에 초점이 있을 때의 스페이스 키는 그 버튼을 누르는 데 쓰이므로 여기서 가로채지 않는다.
  return target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName)
}

function onKeyDown(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (isFormField(e.target)) return
  if (!HANDLED_KEYS.has(e.code)) return
  // 방향키로 페이지가 스크롤되지 않게 한다.
  e.preventDefault()
  // 꾹 누르고 있을 때 반복해서 들어오는 신호는 행동으로 치지 않는다.
  if (!e.repeat && ACTION_KEYS[e.code]) actions.push(ACTION_KEYS[e.code])
  pressed.add(e.code)
}

function onKeyUp(e: KeyboardEvent) {
  pressed.delete(e.code)
}

/** 다른 창으로 넘어가면 키가 눌린 채로 남지 않게 모두 뗀 것으로 본다. */
function releaseAll() {
  pressed.clear()
  pointerDown = false
  dragging = false
}

export const input = {
  /**
   * 입력 받기를 시작한다. element(3D 화면) 위에서의 클릭과 드래그를 받는다.
   * 돌려받은 함수를 부르면 입력 받기를 멈춘다.
   */
  attach(element: HTMLElement): () => void {
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      pointerDown = true
      dragging = false
      downX = e.clientX
      downY = e.clientY
      downAtMs = performance.now()
      element.setPointerCapture(e.pointerId)
    }
    const onPointerMove = (e: PointerEvent) => {
      if (!pointerDown) return
      if (!dragging && Math.hypot(e.clientX - downX, e.clientY - downY) > DRAG_THRESHOLD) {
        dragging = true
      }
      if (dragging) {
        lookX += e.movementX
        lookY += e.movementY
      }
    }
    const onPointerUp = (e: PointerEvent) => {
      if (pointerDown && !dragging && performance.now() - downAtMs < CLICK_MAX_MS) {
        const rect = element.getBoundingClientRect()
        click = {
          x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
          y: -(((e.clientY - rect.top) / rect.height) * 2 - 1),
        }
      }
      pointerDown = false
      dragging = false
      if (element.hasPointerCapture(e.pointerId)) element.releasePointerCapture(e.pointerId)
    }
    const onPointerCancel = () => {
      pointerDown = false
      dragging = false
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', releaseAll)
    element.addEventListener('pointerdown', onPointerDown)
    element.addEventListener('pointermove', onPointerMove)
    element.addEventListener('pointerup', onPointerUp)
    element.addEventListener('pointercancel', onPointerCancel)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', releaseAll)
      element.removeEventListener('pointerdown', onPointerDown)
      element.removeEventListener('pointermove', onPointerMove)
      element.removeEventListener('pointerup', onPointerUp)
      element.removeEventListener('pointercancel', onPointerCancel)
      releaseAll()
    }
  },

  /**
   * 키보드로 이동하려는 방향을 out에 채운다.
   * x: 오른쪽(+1) / 왼쪽(-1), y: 앞(+1) / 뒤(-1). 대각선은 길이가 1이 되게 맞춘다.
   */
  getMove(out: { x: number; y: number }) {
    let x = 0
    let y = 0
    if (pressed.has('KeyW')) y += 1
    if (pressed.has('KeyS')) y -= 1
    if (pressed.has('KeyD')) x += 1
    if (pressed.has('KeyA')) x -= 1
    const length = Math.hypot(x, y)
    out.x = length > 0 ? x / length : 0
    out.y = length > 0 ? y / length : 0
    return out
  },

  /** 달리기 키(Shift)를 누르고 있는지 */
  isRunHeld(): boolean {
    return pressed.has('ShiftLeft') || pressed.has('ShiftRight')
  },

  /**
   * 키보드로 시점을 돌리려는 방향을 out에 채운다.
   * x: 오른쪽 보기(+1) / 왼쪽 보기(-1), y: 올려다보기(+1) / 내려다보기(-1)
   */
  getTurn(out: { x: number; y: number }) {
    out.x = (pressed.has('ArrowRight') ? 1 : 0) - (pressed.has('ArrowLeft') ? 1 : 0)
    out.y = (pressed.has('ArrowUp') ? 1 : 0) - (pressed.has('ArrowDown') ? 1 : 0)
    return out
  },

  /** 지난번에 가져간 뒤로 쌓인 드래그 이동량을 out에 채우고 0으로 되돌린다. */
  consumeLook(out: { x: number; y: number }) {
    out.x = lookX
    out.y = lookY
    lookX = 0
    lookY = 0
    return out
  },

  /** 새로 클릭한 자리가 있으면 out에 채우고 true를 돌려준다. */
  consumeClick(out: { x: number; y: number }): boolean {
    if (!click) return false
    out.x = click.x
    out.y = click.y
    click = null
    return true
  },

  /** 지난번에 가져간 뒤로 눌린 행동 키들을 돌려준다. */
  consumeActions(): Action[] {
    if (actions.length === 0) return actions
    const taken = actions
    actions = []
    return taken
  },
}
