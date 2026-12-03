/**
 * 관리자의 '날아다니기': 카메라만 캐릭터에서 떨어져 자유롭게 난다. 맵을 확인할 때 쓴다.
 *
 * 캐릭터는 그 자리에 서 있다. 그래서 다른 접속자에게는 아무것도 달라 보이지 않고,
 * 서버의 이동 검사(너무 빠르면 되돌리는 것)에도 걸리지 않는다.
 * 날다가 '여기에 내려서기'를 하면 그때만 캐릭터가 카메라 아래의 걸을 수 있는 자리로 옮겨진다.
 *
 * 주소에 ?admin=1 을 붙이고, 관리자 권한이 있을 때만 켤 수 있다
 * (동시 접속에서는 비밀번호를 서버가 확인한 뒤).
 */
import { world } from '../world/worldState'

/** 주소에 ?admin=1 이 붙어 있는지 */
export function isAdminMode(): boolean {
  return new URLSearchParams(window.location.search).get('admin') === '1'
}

const state = {
  on: false,
  /** 한 번만 처리할 부탁: 카메라 아래에 캐릭터를 내려놓는다 */
  landRequested: false,
  /** 날고 있는 카메라의 자리 (패널에 좌표를 보여 주는 데 쓴다) */
  x: 0,
  y: 0,
  z: 0,
  /** 화면 아래에 잠깐 보여 줄 말 (내려설 자리가 없을 때 등) */
  note: '',
  noteAtMs: -Infinity,
}
/** 알림 말이 보이는 시간(ms) */
const NOTE_MS = 3500
const listeners = new Set<() => void>()

function notify() {
  for (const fn of listeners) fn()
}

export const flyMode = {
  /** 날아다닐 수 있는 사람인지 */
  isAllowed(): boolean {
    return isAdminMode() && world.isAdmin()
  },

  isOn(): boolean {
    return state.on
  },

  /** 켜고 끈다. 권한이 없으면 켜지지 않는다. */
  set(on: boolean) {
    const next = on && flyMode.isAllowed()
    if (next === state.on) return
    state.on = next
    state.landRequested = false
    notify()
  },

  toggle() {
    flyMode.set(!state.on)
  },

  /** 카메라 아래에 캐릭터를 내려놓아 달라고 부탁한다(내 캐릭터 코드가 다음 장면에서 처리한다). */
  requestLanding() {
    if (state.on) state.landRequested = true
  },

  consumeLanding(): boolean {
    const taken = state.landRequested
    state.landRequested = false
    return taken
  },

  /** 날고 있는 카메라의 자리를 적어 둔다. */
  report(x: number, y: number, z: number) {
    state.x = x
    state.y = y
    state.z = z
  },

  getPosition(): { x: number; y: number; z: number } {
    return state
  },

  /** 화면 아래에 잠깐 말을 보여 준다. */
  say(text: string) {
    state.note = text
    state.noteAtMs = performance.now()
    notify()
  },

  /** 지금 보여 줄 말 (없으면 빈 글자) */
  getNote(): string {
    return performance.now() - state.noteAtMs < NOTE_MS ? state.note : ''
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}
