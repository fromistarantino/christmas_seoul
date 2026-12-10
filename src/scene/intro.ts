/**
 * 첫 10초: 처음 접속했을 때만 보이는 짧은 연출.
 *
 * 로딩 화면이 걷히는 순간부터 몇 초 동안,
 *   밤: 어둑한 거리에서 가로등과 창문, 전구가 하나씩 켜지고 마지막에 큰 트리가 켜진다.
 *   낮: 흐린 빛이 천천히 밝아지며 눈이 반짝인다.
 * 카메라도 조금 멀리서 시작해 캐릭터 뒤로 다가온다.
 * 한 번 본 뒤에는 브라우저에 기억해 두고 다시 보여 주지 않는다(개인정보는 아니고 '봤음' 표시 하나뿐이다).
 */
import { MathUtils } from 'three'
import { getTrip } from '../world/busTrip'

const STORAGE_KEY = 'christmas-seoul-intro-seen'
/** 연출의 길이(초) */
export const INTRO_SECONDS = 7

function shouldPlay(): boolean {
  const params = new URLSearchParams(window.location.search)
  // 테스트용: ?intro=1 이면 언제나 보고, ?intro=0 이나 시간을 고정한 확인용 주소에서는 건너뛴다.
  if (params.get('intro') === '1') return true
  if (params.get('intro') === '0' || params.has('time')) return false
  // 버스를 타고 다른 맵에 온 것은 첫 접속이 아니다.
  if (getTrip()) return false
  try {
    return localStorage.getItem(STORAGE_KEY) === null
  } catch {
    return false
  }
}

const enabled = shouldPlay()
/** 연출이 시작한 실제 시각(밀리초). 아직 시작 전이면 null */
let startedAtMs: number | null = null

/** 로딩 화면이 걷히기 시작할 때 부른다. */
export function startIntro() {
  if (!enabled || startedAtMs !== null) return
  startedAtMs = Date.now()
  try {
    localStorage.setItem(STORAGE_KEY, '1')
  } catch {
    // 저장하지 못하면 다음에도 연출이 나올 뿐이다.
  }
}

/** 연출의 진행도: 0(시작 전과 시작) → 1(끝). 연출이 없는 접속에서는 늘 1이다. */
export function introProgress(nowMs: number = Date.now()): number {
  if (!enabled) return 1
  if (startedAtMs === null) return 0
  return MathUtils.clamp((nowMs - startedAtMs) / (INTRO_SECONDS * 1000), 0, 1)
}

/** 조명이 켜진 정도에 곱하는 값: 어둑하게 시작해 5초에 걸쳐 다 켜진다. */
export function introLampFactor(): number {
  const p = introProgress()
  return p >= 1 ? 1 : 0.1 + 0.9 * MathUtils.smoothstep(p, 0.08, 0.72)
}

/** 화면 밝기에 곱하는 값: 낮에는 흐린 빛이 천천히 밝아진다. */
export function introExposure(): number {
  const p = introProgress()
  return p >= 1 ? 1 : 0.7 + 0.3 * MathUtils.smoothstep(p, 0, 0.8)
}

/** 눈 반짝임에 곱하는 값: 밝아지는 동안 평소보다 더 반짝인다. */
export function introSparkle(): number {
  const p = introProgress()
  return p >= 1 ? 1 : 1 + 1.2 * Math.sin(Math.PI * MathUtils.smoothstep(p, 0.2, 1))
}

/** 카메라가 평소보다 물러나 있는 정도: 1(멀리) → 0(평소 자리) */
export function introCameraPull(): number {
  const p = introProgress()
  return p >= 1 ? 0 : 1 - MathUtils.smoothstep(p, 0, 0.9)
}
