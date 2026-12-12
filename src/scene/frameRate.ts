/**
 * 화면을 1초에 몇 장 그릴지.
 *
 *   save    절전: 1초에 30장까지만 그린다. 그리는 일이 절반으로 줄어서 기기가 덜 뜨거워지고 배터리가 오래 간다.
 *   smooth  부드럽게: 화면이 낼 수 있는 만큼(보통 60장) 그린다.
 *
 * 스마트폰과 태블릿은 절전에서, 컴퓨터는 부드럽게에서 시작한다. 도움말에서 바꿀 수 있고, 고른 값은 이 브라우저에만 기억한다.
 * 확인용: 주소에 ?fps=30 또는 ?fps=60 을 붙이면 그 값으로 시작한다.
 */
import { IS_LOW_POWER } from '../input/device'

export type FrameMode = 'save' | 'smooth'

const STORAGE_KEY = 'christmas-seoul-fps'
/** 절전일 때 1초에 그리는 장수 */
const SAVE_FPS = 30

function readStart(): FrameMode {
  const params = new URLSearchParams(window.location.search)
  // 재 보는 화면(?bench=1)은 장수를 제한하지 않고 잰다.
  if (params.get('bench') === '1') return 'smooth'
  const param = params.get('fps')
  if (param === '30') return 'save'
  if (param === '60') return 'smooth'
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (saved === 'save' || saved === 'smooth') return saved
  } catch {
    // 저장된 값을 읽지 못하면 기기에 맞는 기본값으로 둔다.
  }
  return IS_LOW_POWER ? 'save' : 'smooth'
}

let mode: FrameMode = readStart()
const listeners = new Set<() => void>()

export const frameRate = {
  getMode(): FrameMode {
    return mode
  },
  /** 1초에 그릴 장수의 상한. 0이면 제한하지 않는다. */
  limit(): number {
    return mode === 'save' ? SAVE_FPS : 0
  },
  setMode(next: FrameMode) {
    if (mode === next) return
    mode = next
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // 기억하지 못해도 이번 방문 동안은 고른 대로 동작한다.
    }
    for (const fn of listeners) fn()
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}
