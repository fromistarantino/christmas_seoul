/**
 * 화질 단계: 컴퓨터가 버거워하면 스스로 효과를 줄인다.
 *
 * 들어온 뒤 몇 초 동안 화면이 1초에 몇 장 그려지는지 재다가, 38장에 못 미치면 한 단계씩 낮춘다.
 *   0 높음   화면의 점을 촘촘히(고해상도 화면에서 2배까지), 빛 번짐 켬
 *   1 중간   화면의 점을 1.25배까지만
 *   2 낮음   화면의 점을 1배로, 빛 번짐 끔, 눈송이 절반, 그림자 범위 그대로
 * 한 번 낮춘 단계는 브라우저에 기억해 두어서, 다음에 들어올 때 처음부터 그 단계로 시작한다.
 * 주소에 ?quality=0, 1, 2 를 붙이면 그 단계로 고정한다(자동 조절을 끈다).
 *
 * 스마트폰과 태블릿(input/device.ts)은 같은 단계라도 더 가볍게 그린다. 화면이 작고 촘촘해서 점을 덜 그려도 티가 덜 나고,
 * 그리는 양이 곧 발열과 배터리이기 때문이다.
 *   화면의 점   0단계 1.5배 / 1단계 1.25배 / 2단계 1배 (아이폰은 3배까지 낼 수 있지만 그러면 9배의 점을 칠해야 한다)
 *   그림자      지도의 크기를 절반으로, 다시 계산하는 간격을 길게
 *   눈송이      70%만
 */
import { IS_TOUCH } from '../input/device'

// 폰은 이름을 달리해서 기억한다: 폰용 설정이 생기기 전에 낮춰 둔 단계가 남아 있으면, 가벼워진 지금도 흐리게 시작하기 때문이다.
const STORAGE_KEY = IS_TOUCH ? 'christmas-seoul-quality-touch' : 'christmas-seoul-quality'

export type QualityLevel = 0 | 1 | 2

function readStart(): { level: QualityLevel; fixed: boolean } {
  const param = new URLSearchParams(window.location.search).get('quality')
  if (param === '0' || param === '1' || param === '2') return { level: Number(param) as QualityLevel, fixed: true }
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === '1' || saved === '2') return { level: Number(saved) as QualityLevel, fixed: false }
  } catch {
    // 저장된 값을 읽지 못해도 높음에서 시작한다.
  }
  return { level: 0, fixed: false }
}

const start = readStart()
let level: QualityLevel = start.level
const listeners = new Set<() => void>()

/** 단계별로 화면의 점을 최대 몇 배까지 그릴지 */
const MAX_PIXEL_RATIO: Record<QualityLevel, number> = IS_TOUCH ? { 0: 1.5, 1: 1.25, 2: 1 } : { 0: 2, 1: 1.25, 2: 1 }

export const quality = {
  getLevel(): QualityLevel {
    return level
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  /** 지금 단계에서 쓸 화면의 점 배율 */
  pixelRatio(): number {
    return Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO[level])
  },
  /** 눈송이를 얼마나 그릴지 (1 = 전부) */
  snowShare(): number {
    return (level === 2 ? 0.5 : 1) * (IS_TOUCH ? 0.7 : 1)
  },
  /** 그림자 지도의 한 변(픽셀). 클수록 그림자 가장자리가 또렷하고 무겁다 */
  shadowMapSize(): number {
    return IS_TOUCH ? 1024 : 2048
  },
  /** 그림자를 다시 계산하는 간격(초). 다시 계산할 때마다 도시 전체를 한 번 더 그리므로, 폰에서는 드물게 한다 */
  shadowInterval(): number {
    return IS_TOUCH ? 2.5 : 0.6
  },
  /** 빛 번짐을 그릴 때 가장자리를 다듬는 정도(겹쳐 찍는 횟수). 0이면 다듬지 않는다 */
  effectSamples(): number {
    return IS_TOUCH ? (level === 0 ? 4 : 0) : 4
  },
  /** 빛 번짐 같은 후처리 효과를 쓸지 */
  effects(): boolean {
    return level < 2
  },
  /** 자동 조절이 꺼져 있는지 (?quality= 로 고정했을 때) */
  isFixed(): boolean {
    return start.fixed
  },
  /** 한 단계 낮춘다. 이미 가장 낮으면 그대로 둔다. */
  lower() {
    if (level >= 2) return
    level = (level + 1) as QualityLevel
    try {
      localStorage.setItem(STORAGE_KEY, String(level))
    } catch {
      // 저장하지 못해도 이번 접속에서는 낮춘 대로 동작한다.
    }
    for (const fn of listeners) fn()
  },
}
