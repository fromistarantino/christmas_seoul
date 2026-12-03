/**
 * 화면 글자(UI)의 상태: 모두 숨겼는지, 도움말이 열려 있는지.
 * 사진을 찍을 때 H 키로 화면의 글자와 버튼, 머리 위 닉네임을 모두 숨길 수 있다.
 */

const state = { hidden: false, helpOpen: false }
const listeners = new Set<() => void>()

function notify() {
  for (const fn of listeners) fn()
}

export const uiState = {
  /** 화면 글자를 숨겼는지 (3D 쪽 코드가 매 프레임 읽는다) */
  isHidden(): boolean {
    return state.hidden
  },

  isHelpOpen(): boolean {
    return state.helpOpen
  },

  toggleHidden() {
    state.hidden = !state.hidden
    if (state.hidden) state.helpOpen = false
    notify()
  },

  setHelpOpen(open: boolean) {
    if (state.helpOpen === open) return
    state.helpOpen = open
    notify()
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}
