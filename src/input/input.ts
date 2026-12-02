/**
 * 입력 모듈: 키보드와 마우스 입력을 한곳에서 받는다.
 *
 * 다른 코드는 '어느 키가 눌렸는지'를 직접 보지 않고, 여기서 정리해 준
 * '이동 방향'과 '시점 회전량'만 가져다 쓴다.
 * 나중에 모바일(터치 조이스틱)을 추가할 때 이 파일만 바꾸면 된다.
 */

/** 지금 눌려 있는 키. 한글 입력 상태에서도 동작하도록 글자가 아닌 '키의 자리'로 구분한다. */
const pressed = new Set<string>()

/** 아직 가져가지 않은 마우스 드래그 이동량(픽셀) */
let lookX = 0
let lookY = 0
let dragging = false

const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

function onKeyDown(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  pressed.add(e.code)
  // 화살표 키로 페이지가 스크롤되지 않게 한다.
  if (MOVE_KEYS.has(e.code)) e.preventDefault()
}

function onKeyUp(e: KeyboardEvent) {
  pressed.delete(e.code)
}

/** 다른 창으로 넘어가면 키가 눌린 채로 남지 않게 모두 뗀 것으로 본다. */
function releaseAll() {
  pressed.clear()
  dragging = false
}

export const input = {
  /**
   * 입력 받기를 시작한다. element 위에서의 드래그가 시점 회전이 된다.
   * 돌려받은 함수를 부르면 입력 받기를 멈춘다.
   */
  attach(element: HTMLElement): () => void {
    const onPointerDown = (e: PointerEvent) => {
      dragging = true
      element.setPointerCapture(e.pointerId)
    }
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return
      lookX += e.movementX
      lookY += e.movementY
    }
    const onPointerUp = (e: PointerEvent) => {
      dragging = false
      if (element.hasPointerCapture(e.pointerId)) element.releasePointerCapture(e.pointerId)
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', releaseAll)
    element.addEventListener('pointerdown', onPointerDown)
    element.addEventListener('pointermove', onPointerMove)
    element.addEventListener('pointerup', onPointerUp)
    element.addEventListener('pointercancel', onPointerUp)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', releaseAll)
      element.removeEventListener('pointerdown', onPointerDown)
      element.removeEventListener('pointermove', onPointerMove)
      element.removeEventListener('pointerup', onPointerUp)
      element.removeEventListener('pointercancel', onPointerUp)
      releaseAll()
    }
  },

  /**
   * 이동하려는 방향을 out에 채운다.
   * x: 오른쪽(+1) / 왼쪽(-1), y: 앞(+1) / 뒤(-1). 대각선은 길이가 1이 되게 맞춘다.
   */
  getMove(out: { x: number; y: number }) {
    let x = 0
    let y = 0
    if (pressed.has('KeyW') || pressed.has('ArrowUp')) y += 1
    if (pressed.has('KeyS') || pressed.has('ArrowDown')) y -= 1
    if (pressed.has('KeyD') || pressed.has('ArrowRight')) x += 1
    if (pressed.has('KeyA') || pressed.has('ArrowLeft')) x -= 1
    const length = Math.hypot(x, y)
    out.x = length > 0 ? x / length : 0
    out.y = length > 0 ? y / length : 0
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
}
