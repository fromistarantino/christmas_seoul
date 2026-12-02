/**
 * 시간대별 분위기 표.
 *
 * 하늘색 표(skyPalette.ts)가 '하늘과 햇빛의 색'을 맡는다면, 이 표는 '따뜻함이 어디서 오는가'를 맡는다.
 * 창문이 얼마나 켜져 있는지, 도시 불빛이 하늘에 얼마나 번지는지, 버스가 얼마나 자주 다니는지 같은 값을
 * 시계 시각마다 정해 두고, 그 사이는 끊김 없이 섞는다.
 *
 * 밤 14분은 한 덩어리가 아니다: 저녁 밤(19~23시)은 북적이고, 자정을 지나 심야(1~5시 반)는 고요하다.
 */
import { MathUtils } from 'three'
import { clockHoursToCycle, CYCLE_SECONDS, wrapCycle } from '../world/clock'

export interface Mood {
  /** 건물 창문 중 불이 켜진 비율 (0~1) */
  windows: number
  /** 지평선에 번지는 도시 불빛의 세기 (0~1) */
  cityGlow: number
  /** 화면 전체의 밝기 조절 (1이 기준) */
  exposure: number
  /** 빛 번짐(블룸)의 세기 */
  bloom: number
  /** 안개가 가까운 조명의 따뜻한 색을 머금는 정도 (0~1) */
  fogWarmth: number
  /** 차가 다니는 정도 (1 = 자주, 0 = 안 다님) */
  traffic: number
  /** 도시 소음의 크기 (1 = 낮의 크기) */
  sound: number
  /** 눈 표면의 반짝임 (0~1) */
  sparkle: number
  /** 포장마차가 열려 있는 정도 (1 = 한창 영업, 0.1 = 불을 줄이고 쉬는 심야) */
  stall: number
  /** 길고양이가 돌아다니는 정도 (심야에 가장 활발하다) */
  cats: number
}

export function createMood(): Mood {
  return { windows: 0, cityGlow: 0, exposure: 1, bloom: 0, fogWarmth: 0, traffic: 0, sound: 1, sparkle: 0, stall: 1, cats: 0.5 }
}

interface MoodKey extends Mood {
  /** 시계 시각 (0~24시) */
  at: number
}

// prettier-ignore
const KEY_DEFS: MoodKey[] = [
  // 아침: 남은 불빛 몇 개, 첫 버스
  { at: 7.5,  windows: 0.06, cityGlow: 0.0,  exposure: 1.0,  bloom: 0.15, fogWarmth: 0.0,  traffic: 0.5,  sound: 0.8,  sparkle: 0.6, stall: 0.9, cats: 0.4 },
  // 낮: 전구는 꺼져 있고 눈이 반짝인다
  { at: 10,   windows: 0.0,  cityGlow: 0.0,  exposure: 1.0,  bloom: 0.1,  fogWarmth: 0.0,  traffic: 0.6,  sound: 1.0,  sparkle: 1.0, stall: 1.0, cats: 0.3 },
  { at: 16,   windows: 0.02, cityGlow: 0.0,  exposure: 1.0,  bloom: 0.12, fogWarmth: 0.0,  traffic: 0.7,  sound: 1.0,  sparkle: 1.0, stall: 1.0, cats: 0.3 },
  // 초저녁: 불이 하나씩 켜지는 시간
  { at: 17,   windows: 0.1,  cityGlow: 0.1,  exposure: 1.0,  bloom: 0.25, fogWarmth: 0.1,  traffic: 0.85, sound: 1.0,  sparkle: 0.7, stall: 1.0, cats: 0.4 },
  { at: 18.2, windows: 0.55, cityGlow: 0.5,  exposure: 1.05, bloom: 0.6,  fogWarmth: 0.5,  traffic: 1.0,  sound: 1.0,  sparkle: 0.25, stall: 1.0, cats: 0.5 },
  // 저녁 밤: 창문이 가장 많이 켜지고 버스가 자주 다닌다
  { at: 19,   windows: 0.8,  cityGlow: 0.9,  exposure: 1.1,  bloom: 0.8,  fogWarmth: 0.8,  traffic: 1.0,  sound: 0.95, sparkle: 0.15, stall: 1.0, cats: 0.5 },
  { at: 21,   windows: 0.9,  cityGlow: 1.0,  exposure: 1.1,  bloom: 0.85, fogWarmth: 1.0,  traffic: 1.0,  sound: 0.9,  sparkle: 0.15, stall: 1.0, cats: 0.6 },
  { at: 23,   windows: 0.7,  cityGlow: 0.9,  exposure: 1.1,  bloom: 0.85, fogWarmth: 0.9,  traffic: 0.7,  sound: 0.75, sparkle: 0.15, stall: 1.0, cats: 0.8 },
  // 자정
  { at: 0,    windows: 0.55, cityGlow: 0.8,  exposure: 1.1,  bloom: 0.9,  fogWarmth: 0.8,  traffic: 0.5,  sound: 0.6,  sparkle: 0.15, stall: 0.85, cats: 0.9 },
  // 심야: 창문 대부분이 꺼지고 버스가 드물다. 남은 불빛이 더 또렷하다
  { at: 1,    windows: 0.22, cityGlow: 0.5,  exposure: 1.05, bloom: 0.8,  fogWarmth: 0.6,  traffic: 0.2,  sound: 0.4,  sparkle: 0.2, stall: 0.22, cats: 1.0 },
  { at: 4.5,  windows: 0.1,  cityGlow: 0.4,  exposure: 1.05, bloom: 0.75, fogWarmth: 0.5,  traffic: 0.12, sound: 0.3,  sparkle: 0.2, stall: 0.12, cats: 1.0 },
  // 새벽: 여명과 남은 불빛이 함께 있다. 첫 버스가 다닌다
  { at: 5.5,  windows: 0.12, cityGlow: 0.4,  exposure: 1.05, bloom: 0.7,  fogWarmth: 0.5,  traffic: 0.2,  sound: 0.35, sparkle: 0.2, stall: 0.6, cats: 0.8 },
  { at: 6.5,  windows: 0.15, cityGlow: 0.2,  exposure: 1.0,  bloom: 0.4,  fogWarmth: 0.3,  traffic: 0.45, sound: 0.55, sparkle: 0.35, stall: 0.9, cats: 0.6 },
]

interface TimedKey extends Mood {
  t: number
}

// 시계 시각을 하루 안 시각(초)으로 바꾸고 시간 순서로 늘어놓는다.
// 하루의 끝에서 처음으로 자연스럽게 이어지도록 앞뒤에 한 개씩 덧붙인다.
const KEYS: TimedKey[] = (() => {
  const timed = KEY_DEFS.map(({ at, ...values }) => ({ ...values, t: clockHoursToCycle(at) })).sort((a, b) => a.t - b.t)
  const first = timed[0]
  const last = timed[timed.length - 1]
  return [{ ...last, t: last.t - CYCLE_SECONDS }, ...timed, { ...first, t: first.t + CYCLE_SECONDS }]
})()

const FIELDS: (keyof Mood)[] = ['windows', 'cityGlow', 'exposure', 'bloom', 'fogWarmth', 'traffic', 'sound', 'sparkle', 'stall', 'cats']

/** 하루 안 시각(초)의 분위기 값을 계산해 out에 채운다. */
export function sampleMood(cycleSeconds: number, out: Mood): Mood {
  const t = wrapCycle(cycleSeconds)
  let i = 0
  while (i < KEYS.length - 2 && t >= KEYS[i + 1].t) i++
  const a = KEYS[i]
  const b = KEYS[i + 1]
  const f = MathUtils.clamp((t - a.t) / (b.t - a.t), 0, 1)
  for (const field of FIELDS) out[field] = MathUtils.lerp(a[field], b[field], f)
  return out
}
