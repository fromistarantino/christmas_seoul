/**
 * 입력 모듈: 키보드와 마우스 입력을 한곳에서 받는다.
 *
 * 다른 코드는 '어느 키가 눌렸는지'를 직접 보지 않고, 여기서 정리해 준
 * 이동 방향, 시점 회전, 클릭한 자리, 몸짓 명령만 가져다 쓴다.
 * 스마트폰에서는 화면의 조이스틱과 버튼(ui/TouchControls.tsx)이 여기로 같은 명령을 넣어 준다.
 *
 * 조작:
 *   W A S D      걷기 (Shift를 함께 누르면 달리기)
 *   땅 클릭       그 자리로 걸어가기
 *   방향키        시점 돌리기 (마우스 드래그, 트랙패드의 두 손가락 쓸기로도 된다)
 *   마우스 휠     줌 (트랙패드는 두 손가락을 벌리고 오므리기, 키보드는 + 와 -)
 *   Q / E / F    손 흔들기 / 인사 / 눈사람 만들기
 *   R            3초 동안 웃기
 *   스페이스      가까운 자리 쓰기 (앉기, 손 쬐기, 음식 받기, 연주하기) / 일어나기
 *   X            눈 위에 눕기(눈 천사). 누운 채 누르고 있으면 팔다리를 휘젓는다. 그네에서는 발 구르기
 *   V            관리자만: 날아다니기 켜고 끄기 (나는 동안 E 위로, Q 아래로, Shift 빠르게, 스페이스 내려서기)
 *
 * 터치 화면:
 *   조이스틱      걷기 (바깥으로 더 밀면 달리기)
 *   땅을 톡       그 자리로 걸어가기 (두 번 톡 하면 달려가기)
 *   화면 끌기     시점 돌리기
 *   두 손가락     벌리고 오므려서 줌
 */

/** 키 하나로 하는 행동 */
import { isRiding, subscribeRide } from '../world/busTrip'

export type Action = 'wave' | 'bow' | 'smile' | 'build' | 'use' | 'fly' | 'bell' | 'crouch' | 'clap' | 'angel'

const ACTION_KEYS: Record<string, Action> = { KeyQ: 'wave', KeyE: 'bow', KeyR: 'smile', KeyF: 'build', Space: 'use', KeyV: 'fly', KeyB: 'bell', KeyC: 'crouch', KeyT: 'clap', KeyX: 'angel' }

/** 지금 눌려 있는 키. 한글 입력 상태에서도 동작하도록 글자가 아닌 '키의 자리'로 구분한다. */
const pressed = new Set<string>()
/** 아직 가져가지 않은 행동 명령 */
let actions: Action[] = []

/** 아직 가져가지 않은 마우스 드래그 이동량(픽셀) */
let lookX = 0
let lookY = 0

/** 3D 화면에 닿아 있는 손가락들(마우스는 누르고 있는 동안 하나) */
const pointers = new Map<number, { x: number; y: number }>()
/** 두 손가락 사이의 거리(픽셀). 벌리고 오므리는 줌에 쓴다 */
let pinchDistance = 0
/** 손가락으로 끌 때는 마우스보다 조금 더 많이 돈다(화면이 작아서 끌 수 있는 거리가 짧다) */
const TOUCH_LOOK = 1.35

/** 화면의 조이스틱이 가리키는 방향(길이 0~1)과, 달리기 쪽으로 밀었는지 */
let stickX = 0
let stickY = 0
let stickRun = false

/** 마우스를 누른 뒤의 상태 */
let pointerDown = false
let dragging = false
let downX = 0
let downY = 0
let downAtMs = 0
/** 아직 가져가지 않은 클릭 (화면 가운데가 0, 가장자리가 ±1인 좌표) */
let click: { x: number; y: number } | null = null

/** 아직 가져가지 않은 줌의 양. 양수면 멀어지고 음수면 가까워진다 (1이면 거리가 약 2.7배) */
let zoom = 0

/**
 * 휠 신호를 어떻게 쓸지.
 *  - auto: 마우스 휠은 줌, 트랙패드의 두 손가락 쓸기는 둘러보기로 알아서 가린다
 *  - zoom: 항상 줌
 *  - look: 항상 둘러보기
 * 마우스 휠과 트랙패드의 쓸기는 브라우저에 같은 신호로 들어와서, 알아서 가리는 것이 틀릴 수 있다.
 * 그럴 때 도움말에서 직접 고를 수 있게 한다. 고른 값은 이 브라우저에만 기억한다.
 */
export type WheelMode = 'auto' | 'zoom' | 'look'
const WHEEL_MODE_KEY = 'christmas-seoul-wheel'
let wheelMode: WheelMode = 'auto'
try {
  const saved = window.localStorage.getItem(WHEEL_MODE_KEY)
  if (saved === 'zoom' || saved === 'look') wheelMode = saved
} catch {
  // 저장 공간을 못 쓰는 브라우저에서는 기본값으로 둔다.
}
/** 마지막으로 '트랙패드의 쓸기'로 보인 휠 신호의 시각 */
let trackpadAtMs = -Infinity
/** 휠 줌의 세기: 마우스 휠 한 칸(100)에 거리가 약 16% 바뀐다 */
const WHEEL_ZOOM = 0.0015
/** 두 손가락 벌리기의 세기 */
const PINCH_ZOOM = 0.012
/** 두 손가락 쓸기로 둘러볼 때, 휠 신호 1을 마우스 몇 픽셀로 칠지 */
const SWIPE_LOOK = 0.7

/** 이 휠 신호가 트랙패드의 두 손가락 쓸기인지 짐작한다. */
function looksLikeTrackpad(e: WheelEvent): boolean {
  // 줄 단위로 오는 신호(일부 브라우저의 마우스 휠)는 마우스다.
  if (e.deltaMode !== 0) return false
  // 좌우 값이 섞여 있거나, 값이 작게 오면 트랙패드다. 마우스 휠은 한 칸에 100 안팎의 값이 세로로만 온다.
  // 값이 정수인지는 보지 않는다: 브라우저의 화면 확대(Ctrl +, 110%나 125%)를 쓰면 마우스 휠도 90.9, 80처럼 나뉜 값으로 와서,
  // 정수가 아니라고 트랙패드로 여기면 휠이 줌 대신 둘러보기가 된다. 확대를 400%까지 해도 한 칸이 25는 된다.
  const small = Math.abs(e.deltaY) < 25
  if (e.deltaX !== 0 || small) return true
  // 트랙패드를 세게 쓸면 큰 값도 온다. 방금 전까지 트랙패드였다면 이어서 트랙패드로 본다.
  return performance.now() - trackpadAtMs < 400
}

function onWheel(e: WheelEvent) {
  // 페이지가 스크롤되거나, 두 손가락을 벌릴 때 브라우저가 페이지를 확대하지 않게 한다.
  e.preventDefault()
  if (e.ctrlKey) {
    // 트랙패드에서 두 손가락을 벌리고 오므리면 브라우저는 'Ctrl + 휠'로 알려 준다.
    zoom += e.deltaY * PINCH_ZOOM
    return
  }
  const unit = e.deltaMode === 1 ? 33 : 1
  const trackpad = wheelMode === 'look' || (wheelMode === 'auto' && looksLikeTrackpad(e))
  if (trackpad) {
    trackpadAtMs = performance.now()
    // 손가락을 따라 화면이 끌려오듯 돈다(마우스로 끄는 것과 같은 방향).
    lookX -= e.deltaX * unit * SWIPE_LOOK
    lookY -= e.deltaY * unit * SWIPE_LOOK
  } else {
    zoom += e.deltaY * unit * WHEEL_ZOOM
  }
}

/** 사파리는 두 손가락 벌리기를 따로 알려 준다(다른 브라우저에는 없는 신호다). */
let gestureScale = 1
function onGestureStart(e: Event) {
  e.preventDefault()
  gestureScale = 1
}
function onGestureChange(e: Event) {
  e.preventDefault()
  // 아이폰은 손가락 두 개로 벌릴 때도 이 신호를 준다. 그때는 손가락 자리로 직접 계산하고 있으니 두 번 세지 않는다.
  if (pointers.size >= 2) return
  const scale = (e as Event & { scale?: number }).scale ?? 1
  if (scale > 0 && gestureScale > 0) zoom -= Math.log(scale / gestureScale)
  gestureScale = scale
}

/** 이만큼(픽셀) 넘게 움직이면 클릭이 아니라 드래그로 본다 (손가락은 가만히 대도 조금 흔들려서 더 넉넉히 본다) */
const DRAG_THRESHOLD = 6
const TOUCH_DRAG_THRESHOLD = 10
/** 이 시간(밀리초)보다 오래 누르면 클릭으로 치지 않는다 */
const CLICK_MAX_MS = 500

const HANDLED_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyV', 'KeyB', 'KeyC', 'KeyT', 'KeyX', 'Space',
  'ShiftLeft', 'ShiftRight',
  'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract',
])

/** 음량 막대처럼 키보드를 직접 쓰는 칸에 초점이 있는지 */
function isFormField(target: EventTarget | null): boolean {
  // 버튼에 초점이 있을 때의 스페이스 키는 그 버튼을 누르는 데 쓰이므로 여기서 가로채지 않는다.
  return target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName)
}

// 버스를 타고 있는 동안에는 캐릭터를 움직이는 키를 받지 않는다(버스 안 장면이 따로 받는다).
let locked = isRiding()
subscribeRide(() => {
  locked = isRiding()
})

/** 화면을 덮는 판(스노우볼 안 보기)이 열려 있는 동안에는 키를 받지 않는다 */
let covered = false

/** 화면을 덮는 판이 열리고 닫힐 때 알린다. 열리면 누르고 있던 키도 모두 뗀 것으로 본다. */
export function setInputCovered(value: boolean) {
  covered = value
  if (value) releaseAll()
}

function onKeyDown(e: KeyboardEvent) {
  if (locked || covered) return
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
  pointers.clear()
  pinchDistance = 0
  pointerDown = false
  dragging = false
  stickX = 0
  stickY = 0
  stickRun = false
}

/** 화면에 닿아 있는 두 손가락 사이의 거리 */
function pinchSpan(): number {
  const [a, b] = [...pointers.values()]
  return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
}

export const input = {
  /**
   * 입력 받기를 시작한다. element(3D 화면) 위에서의 클릭과 드래그를 받는다.
   * 돌려받은 함수를 부르면 입력 받기를 멈춘다.
   */
  attach(element: HTMLElement): () => void {
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pointers.size === 1) {
        pointerDown = true
        dragging = false
        downX = e.clientX
        downY = e.clientY
        downAtMs = performance.now()
      } else {
        // 두 번째 손가락이 닿았다: 톡 누르기가 아니라 벌리고 오므리는 줌이다.
        dragging = true
        pinchDistance = pinchSpan()
      }
      element.setPointerCapture(e.pointerId)
    }
    const onPointerMove = (e: PointerEvent) => {
      const point = pointers.get(e.pointerId)
      if (!point) return
      // 브라우저가 알려 주는 이동량(movementX)은 아이폰에서 0으로 오는 일이 있어서, 지난 자리와의 차이를 직접 잰다.
      const dx = e.clientX - point.x
      const dy = e.clientY - point.y
      point.x = e.clientX
      point.y = e.clientY
      if (pointers.size >= 2) {
        const span = pinchSpan()
        if (span > 0 && pinchDistance > 0) zoom -= Math.log(span / pinchDistance)
        pinchDistance = span
        return
      }
      const touch = e.pointerType !== 'mouse'
      if (!dragging && Math.hypot(e.clientX - downX, e.clientY - downY) > (touch ? TOUCH_DRAG_THRESHOLD : DRAG_THRESHOLD)) {
        dragging = true
      }
      if (dragging) {
        lookX += dx * (touch ? TOUCH_LOOK : 1)
        lookY += dy * (touch ? TOUCH_LOOK : 1)
      }
    }
    const onPointerUp = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return
      if (pointers.size === 1 && pointerDown && !dragging && performance.now() - downAtMs < CLICK_MAX_MS) {
        const rect = element.getBoundingClientRect()
        click = {
          x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
          y: -(((e.clientY - rect.top) / rect.height) * 2 - 1),
        }
      }
      onPointerGone(e)
    }
    /** 손가락이 떨어졌다(또는 브라우저가 가져갔다): 남은 손가락이 있으면 그 손가락으로 둘러보기를 잇는다. */
    const onPointerGone = (e: PointerEvent) => {
      pointers.delete(e.pointerId)
      pinchDistance = 0
      if (pointers.size === 0) {
        pointerDown = false
        dragging = false
      }
      if (element.hasPointerCapture(e.pointerId)) element.releasePointerCapture(e.pointerId)
    }
    const onPointerCancel = onPointerGone

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', releaseAll)
    element.addEventListener('pointerdown', onPointerDown)
    element.addEventListener('pointermove', onPointerMove)
    element.addEventListener('pointerup', onPointerUp)
    element.addEventListener('pointercancel', onPointerCancel)
    element.addEventListener('wheel', onWheel, { passive: false })
    element.addEventListener('gesturestart', onGestureStart)
    element.addEventListener('gesturechange', onGestureChange)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', releaseAll)
      element.removeEventListener('pointerdown', onPointerDown)
      element.removeEventListener('pointermove', onPointerMove)
      element.removeEventListener('pointerup', onPointerUp)
      element.removeEventListener('pointercancel', onPointerCancel)
      element.removeEventListener('wheel', onWheel)
      element.removeEventListener('gesturestart', onGestureStart)
      element.removeEventListener('gesturechange', onGestureChange)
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
    // 키보드를 누르지 않았으면 화면의 조이스틱을 따른다.
    if (x === 0 && y === 0 && !locked && !covered) {
      x = stickX
      y = stickY
    }
    const length = Math.hypot(x, y)
    out.x = length > 0 ? x / length : 0
    out.y = length > 0 ? y / length : 0
    return out
  },

  /**
   * 지난번에 가져간 뒤로 쌓인 줌의 양을 돌려주고 0으로 되돌린다.
   * 양수면 멀어지고 음수면 가까워진다. 카메라 거리에 exp(값)을 곱해 쓴다.
   */
  consumeZoom(): number {
    const taken = zoom
    zoom = 0
    return taken
  },

  /** 키보드로 줌 하려는 방향: 멀어지기(+1, - 키) / 가까워지기(-1, + 키) */
  getZoomHeld(): number {
    const out = pressed.has('Minus') || pressed.has('NumpadSubtract') ? 1 : 0
    const inward = pressed.has('Equal') || pressed.has('NumpadAdd') ? 1 : 0
    return out - inward
  },

  getWheelMode(): WheelMode {
    return wheelMode
  },

  /** 휠 신호를 어떻게 쓸지 고른다. 이 브라우저에만 기억한다. */
  setWheelMode(mode: WheelMode) {
    wheelMode = mode
    try {
      if (mode === 'auto') window.localStorage.removeItem(WHEEL_MODE_KEY)
      else window.localStorage.setItem(WHEEL_MODE_KEY, mode)
    } catch {
      // 기억하지 못해도 이번 방문 동안은 고른 대로 동작한다.
    }
  },

  /** 날아다닐 때 오르내리려는 방향: 위로(+1, E) / 아래로(-1, Q) */
  getLift(): number {
    return (pressed.has('KeyE') ? 1 : 0) - (pressed.has('KeyQ') ? 1 : 0)
  },

  /** 그 키를 지금 누르고 있는지 (키의 자리 이름, 예: 'KeyX') */
  isHeld(code: string): boolean {
    return !locked && pressed.has(code)
  },

  /** 달리기 키(Shift)를 누르고 있는지, 또는 조이스틱을 달리기 쪽으로 밀었는지 */
  isRunHeld(): boolean {
    return pressed.has('ShiftLeft') || pressed.has('ShiftRight') || stickRun
  },

  /**
   * 화면의 조이스틱이 가리키는 방향을 알린다.
   * x: 오른쪽(+1) / 왼쪽(-1), y: 앞(+1) / 뒤(-1). 손을 떼면 0, 0 을 넣는다.
   */
  setStick(x: number, y: number, run: boolean) {
    stickX = x
    stickY = y
    stickRun = run
  },

  /** 화면의 버튼이 누른 행동을 넣는다(키보드의 Q, E, 스페이스 등과 같다). */
  pushAction(action: Action) {
    if (locked || covered) return
    actions.push(action)
  },

  /** 화면의 버튼을 누르고 있는 동안 그 키를 누르고 있는 것으로 친다 (키의 자리 이름, 예: 'KeyX'). */
  setHeld(code: string, held: boolean) {
    if (held && !locked && !covered) pressed.add(code)
    else pressed.delete(code)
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
