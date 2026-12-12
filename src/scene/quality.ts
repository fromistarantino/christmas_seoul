/**
 * 화질 단계: 컴퓨터가 버거워하면 스스로 효과를 줄인다.
 *
 * 들어온 뒤 몇 초 동안 화면이 1초에 몇 장 그려지는지 재다가, 38장에 못 미치면 한 단계씩 낮춘다.
 *   0 높음   화면의 점을 촘촘히(고해상도 화면에서 2배까지), 빛 번짐 켬
 *   1 중간   화면의 점을 1.25배까지만
 *   2 낮음   화면의 점을 1배로, 빛 번짐 끔(폰은 켜 둔다), 눈송이 절반, 그림자 범위 그대로
 * 한 번 낮춘 단계는 브라우저에 기억해 두어서, 다음에 들어올 때 처음부터 그 단계로 시작한다.
 * 주소에 ?quality=0, 1, 2 를 붙이면 그 단계로 고정한다(자동 조절을 끈다).
 *
 * 스마트폰과 태블릿(input/device.ts)은 같은 단계라도 더 가볍게 그린다. 화면이 작고 촘촘해서 점을 덜 그려도 티가 덜 나고,
 * 그리는 양이 곧 발열과 배터리이기 때문이다.
 *   화면의 점   0단계 2배 / 1단계 1.75배 / 2단계 1.5배 (아이폰은 3배까지 낼 수 있지만 그러면 9배의 점을 칠해야 한다)
 *   가장자리 다듬기  하지 않는다. 같은 폰에서 재 보니 2배에서 8ms(한 장의 18%)가 들었다: 다듬기를 끄고 얻은 시간으로 배율을 한 단계 올리는 쪽이 낫다
 *                   (화면이 작고 촘촘해서 계단 모양이 덜 보인다). 주소에 ?aa=4 를 붙이면 켜서 견줘 볼 수 있다
 *               아이폰 13 미니에서 재 보니(?bench=1) 한 장의 시간은 18.7ms + 3.2ms x 배율² 이었다: 대부분이 배율과 상관없는 일이라
 *               배율을 낮춰도 얻는 것이 적다(1.5배를 1.1배로 낮춰도 3ms). 그래서 처음 정했던 1.5배, 1.1배보다 올렸다.
 *               다만 폰이 따뜻하면 같은 일이 15~35% 느려진다(두 번째로 쟀을 때). 잰 값과 계산은 docs/작업-기록.md의 11단계 덧붙임 2, 3
 *   빛 번짐     2단계(가볍게)에서도 켜 둔다. 끄면 가벼워질 줄 알았는데, 재 보니 끈 쪽이 더 느렸다(22.9ms -> 25.4ms)
 *   시작 단계   1단계(보통)에서 시작한다. 0단계(선명하게)는 도움말에서 직접 골랐을 때만 쓴다
 *   그림자      지도의 크기를 절반으로, 다시 계산하는 간격을 길게
 *   눈송이      70%만
 *
 * 도움말의 "화질"에서 직접 고를 수도 있다: 자동 / 선명하게(0) / 보통(1) / 가볍게(2). 직접 고르면 자동 조절은 쉰다.
 * 어느 배율이 이 기기에 맞는지는 주소에 ?bench=1 을 붙여 재 볼 수 있다(dev/perf.ts).
 */
import { IS_LOW_POWER } from '../input/device'

// 스스로 낮춘 단계를 기억하는 이름. 폰은 이름을 달리한다(폰용 설정이 바뀌기 전에 낮춰 둔 단계가 남아 흐리게 시작하지 않도록).
const STORAGE_KEY = IS_LOW_POWER ? 'christmas-seoul-quality-touch3' : 'christmas-seoul-quality'
// 도움말에서 직접 고른 화질을 기억하는 이름
const CHOICE_KEY = 'christmas-seoul-quality-choice'

export type QualityLevel = 0 | 1 | 2
/** 도움말에서 고르는 화질: 자동이거나, 단계 하나로 고정 */
export type QualityChoice = 'auto' | QualityLevel

const params = new URLSearchParams(window.location.search)
/** 주소의 ?quality= 로 고정했는지. 재 보는 화면(?bench=1)은 늘 0단계에서 시작하고 스스로 낮추지 않는다 */
const urlLevel: QualityLevel | null = params.get('bench') === '1' ? 0 : (['0', '1', '2'].includes(params.get('quality') ?? '') ? (Number(params.get('quality')) as QualityLevel) : null)

/** 자동일 때 시작하는 단계: 컴퓨터는 가장 높은 단계, 폰은 보통 */
const AUTO_START: QualityLevel = IS_LOW_POWER ? 1 : 0

function readSaved(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    // 저장된 값을 읽지 못하면 기본값으로 시작한다.
    return null
  }
}

function save(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // 저장하지 못해도 이번 접속에서는 고른 대로 동작한다.
  }
}

/** 스스로 낮춰 온 단계 (자동일 때 쓴다) */
let autoLevel: QualityLevel = (() => {
  const saved = readSaved(STORAGE_KEY)
  const value = saved === '1' || saved === '2' ? (Number(saved) as QualityLevel) : AUTO_START
  return Math.max(value, AUTO_START) as QualityLevel
})()
/** 도움말에서 직접 고른 화질 */
let choice: QualityChoice = (() => {
  const saved = readSaved(CHOICE_KEY)
  return saved === '0' || saved === '1' || saved === '2' ? (Number(saved) as QualityLevel) : 'auto'
})()
const listeners = new Set<() => void>()

function notify() {
  for (const fn of listeners) fn()
}

/** 단계별로 화면의 점을 최대 몇 배까지 그릴지 */
const MAX_PIXEL_RATIO: Record<QualityLevel, number> = IS_LOW_POWER ? { 0: 2, 1: 1.75, 2: 1.5 } : { 0: 2, 1: 1.25, 2: 1 }

/** 주소의 ?aa= 로 정한 가장자리 다듬기 횟수 (0, 2, 4). 적지 않았으면 null */
const urlSamples: number | null = ['0', '2', '4'].includes(params.get('aa') ?? '') ? Number(params.get('aa')) : null

export const quality = {
  /** 지금 쓰는 단계: 주소로 고정한 것 > 도움말에서 고른 것 > 스스로 낮춰 온 것 */
  getLevel(): QualityLevel {
    return urlLevel ?? (choice === 'auto' ? autoLevel : choice)
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  /** 지금 단계에서 쓸 화면의 점 배율 */
  pixelRatio(): number {
    return Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO[quality.getLevel()])
  },
  /** 그 단계의 화면의 점 배율 (도움말에 적어 줄 때 쓴다) */
  pixelRatioAt(at: QualityLevel): number {
    return Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO[at])
  },
  /** 눈송이를 얼마나 그릴지 (1 = 전부) */
  snowShare(): number {
    return (quality.getLevel() === 2 ? 0.5 : 1) * (IS_LOW_POWER ? 0.7 : 1)
  },
  /** 그림자 지도의 한 변(픽셀). 클수록 그림자 가장자리가 또렷하고 무겁다 */
  shadowMapSize(): number {
    return IS_LOW_POWER ? 1024 : 2048
  },
  /** 그림자를 다시 계산하는 간격(초). 다시 계산할 때마다 도시 전체를 한 번 더 그리므로, 폰에서는 드물게 한다 */
  shadowInterval(): number {
    // 폰에서 재 보니 한 번 다시 계산하는 데 14ms쯤 들어서(한 장의 절반), 그때마다 한 장씩 늦는다. 그래서 더 드물게 한다.
    return IS_LOW_POWER ? 4 : 0.6
  },
  /** 빛 번짐을 그릴 때 가장자리를 다듬는 정도(겹쳐 찍는 횟수). 0이면 다듬지 않는다 */
  effectSamples(): number {
    return urlSamples ?? (IS_LOW_POWER ? 0 : 4)
  },
  /**
   * 화면 자체의 가장자리 다듬기를 켤지 (화면을 만들 때 한 번 정해진다).
   * 폰에서는 끈다: 빛 번짐을 켜면 화면에는 다 그린 그림 한 장만 옮겨 그리므로, 켜 두면 일만 늘고 보이는 것은 같다.
   */
  canvasAntialias(): boolean {
    return urlSamples !== null ? urlSamples > 0 : !IS_LOW_POWER
  },
  /**
   * 빛 번짐 같은 후처리 효과를 쓸지.
   * 폰에서는 가장 낮은 단계에서도 켜 둔다: 같은 폰에서 두 번 재 보니 끈 쪽이 오히려 2.5~3ms 느렸다(까닭은 아직 모른다).
   */
  effectsAt(at: QualityLevel): boolean {
    return IS_LOW_POWER || at < 2
  },
  /** 자동 조절이 꺼져 있는지 (?quality= 로 고정했거나, 도움말에서 직접 골랐을 때) */
  isFixed(): boolean {
    return urlLevel !== null || choice !== 'auto'
  },
  /** 도움말에서 고른 화질 */
  getChoice(): QualityChoice {
    return choice
  },
  /** 자동일 때의 단계 (도움말에 "지금: 보통"처럼 적어 준다) */
  getAutoLevel(): QualityLevel {
    return autoLevel
  },
  /** 화질을 직접 고른다. 이 브라우저에만 기억한다. */
  setChoice(next: QualityChoice) {
    if (choice === next) return
    choice = next
    save(CHOICE_KEY, String(next))
    // 자동으로 돌아오면 시작 단계부터 다시 본다(전에 낮춰 둔 단계에 묶여 있지 않게). 버거우면 다시 스스로 낮춘다.
    if (next === 'auto' && autoLevel !== AUTO_START) {
      autoLevel = AUTO_START
      save(STORAGE_KEY, String(autoLevel))
    }
    notify()
  },
  /** 한 단계 낮춘다(자동 조절). 이미 가장 낮으면 그대로 둔다. */
  lower() {
    if (autoLevel >= 2) return
    autoLevel = (autoLevel + 1) as QualityLevel
    save(STORAGE_KEY, String(autoLevel))
    notify()
  },
}
