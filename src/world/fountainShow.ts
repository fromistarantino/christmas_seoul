/**
 * 달빛무지개분수의 연출: 시작한 뒤 지난 시간에 따라 물줄기의 세기, 흔들림, 색이 어떻게 바뀌는지.
 *
 * 지난 시간만으로 모든 값이 정해진다(무작위가 없다). 그래서 모든 접속자가 같은 순간에 같은 춤을 본다.
 * 2분의 흐름: 잔잔한 무지개 → 세기가 파도처럼 흘러가는 장면 → 좌우로 크게 춤추는 장면 → 높이 솟는 절정 → 잦아듦.
 *
 * 값을 바꾸려면 아래 KEYS의 줄을 고친다. 각 줄은 그 시각(초)의 모습이고, 사이는 부드럽게 이어진다.
 */
import { SCHEDULE } from './schedule'

/** 한 순간의 물줄기 모습 */
export interface FountainMotion {
  /** 기본 세기 (0~1. 클수록 멀리 뻗는다) */
  power: number
  /** 세기가 다리를 따라 파도치는 정도 */
  wave: number
  /** 물줄기가 다리 방향으로 좌우로 흔들리는 각(라디안) */
  sway: number
  /** 위로 쏘는 각(라디안)과, 그 각이 파도치는 정도 */
  pitch: number
  pitchWave: number
  /** 색의 띠가 다리를 따라 되풀이되는 잦기(1m에 몇 바퀴) */
  hueFreq: number
  /** 색이 옆으로 흘러간 양(바퀴). 시간에 따라 쌓인다 */
  huePhase: number
  /** 색의 진하기 (0 = 흰빛, 1 = 무지개) */
  saturation: number
}

interface Key {
  t: number
  power: number
  wave: number
  sway: number
  pitch: number
  pitchWave: number
  hueFreq: number
  /** 색이 흘러가는 빠르기(초당 바퀴) */
  hueSpeed: number
  saturation: number
}

// prettier-ignore
const KEYS: Key[] = [
  // 잔잔한 무지개: 낮게 쏟아지며 색이 천천히 흐른다
  { t: 0,   power: 0.55, wave: 0.08, sway: 0.04, pitch: 0.10, pitchWave: 0.03, hueFreq: 1 / 190, hueSpeed: 0.035, saturation: 1 },
  { t: 10,  power: 0.80, wave: 0.12, sway: 0.08, pitch: 0.20, pitchWave: 0.06, hueFreq: 1 / 190, hueSpeed: 0.04,  saturation: 1 },
  { t: 28,  power: 0.80, wave: 0.12, sway: 0.08, pitch: 0.20, pitchWave: 0.06, hueFreq: 1 / 190, hueSpeed: 0.04,  saturation: 1 },
  // 파도: 세기가 다리를 따라 흘러간다
  { t: 36,  power: 0.78, wave: 0.46, sway: 0.10, pitch: 0.22, pitchWave: 0.10, hueFreq: 1 / 170, hueSpeed: 0.07,  saturation: 1 },
  { t: 58,  power: 0.78, wave: 0.46, sway: 0.10, pitch: 0.22, pitchWave: 0.10, hueFreq: 1 / 170, hueSpeed: 0.07,  saturation: 1 },
  // 춤: 좌우로 크게 흔들리고 높낮이가 엇갈린다
  { t: 66,  power: 0.85, wave: 0.15, sway: 0.50, pitch: 0.30, pitchWave: 0.22, hueFreq: 1 / 120, hueSpeed: 0.10,  saturation: 1 },
  { t: 88,  power: 0.85, wave: 0.15, sway: 0.50, pitch: 0.30, pitchWave: 0.22, hueFreq: 1 / 120, hueSpeed: 0.10,  saturation: 1 },
  // 절정: 높이 솟고 색이 빠르게 흐른다
  { t: 96,  power: 1.00, wave: 0.25, sway: 0.28, pitch: 0.44, pitchWave: 0.12, hueFreq: 1 / 95,  hueSpeed: 0.20,  saturation: 0.92 },
  { t: 112, power: 1.00, wave: 0.25, sway: 0.28, pitch: 0.44, pitchWave: 0.12, hueFreq: 1 / 95,  hueSpeed: 0.20,  saturation: 0.92 },
  // 잦아듦
  { t: 120, power: 0.65, wave: 0.10, sway: 0.05, pitch: 0.14, pitchWave: 0.03, hueFreq: 1 / 150, hueSpeed: 0.05,  saturation: 1 },
]

/** 시간표의 길이가 2분이 아니면 연출을 그만큼 늘이거나 줄인다 */
const STRETCH = SCHEDULE.fountain.seconds / 120

/** 각 줄의 시각까지 색이 흘러간 양(사다리꼴로 더한 값) */
const HUE_AT: number[] = [0]
for (let i = 1; i < KEYS.length; i++) {
  HUE_AT.push(HUE_AT[i - 1] + ((KEYS[i].hueSpeed + KEYS[i - 1].hueSpeed) / 2) * (KEYS[i].t - KEYS[i - 1].t) * STRETCH)
}

/** 물줄기가 흔들리는 파도의 모양: 다리를 따라 얼마나 촘촘한지(1m당 라디안)와 얼마나 빨리 흘러가는지(초당 라디안) */
export const FOUNTAIN_WAVES = {
  wave: { k: (Math.PI * 2) / 95, omega: 0.95 },
  sway: { k: (Math.PI * 2) / 150, omega: 0.62 },
  pitch: { k: (Math.PI * 2) / 64, omega: 0.8 },
}

const motion: FountainMotion = { power: 0, wave: 0, sway: 0, pitch: 0, pitchWave: 0, hueFreq: 0, huePhase: 0, saturation: 1 }

/** 시작한 뒤 elapsed초가 지났을 때의 모습. 돌려주는 것은 늘 같은 객체다 */
export function fountainMotion(elapsed: number): FountainMotion {
  const t = Math.min(Math.max(elapsed / STRETCH, 0), KEYS[KEYS.length - 1].t)
  let i = 1
  while (i < KEYS.length - 1 && KEYS[i].t < t) i++
  const a = KEYS[i - 1]
  const b = KEYS[i]
  const raw = (t - a.t) / Math.max(b.t - a.t, 1e-6)
  // 장면이 바뀔 때 뚝 끊기지 않게 부드럽게 넘어간다
  const f = raw * raw * (3 - 2 * raw)
  const mix = (x: number, y: number) => x + (y - x) * f
  motion.power = mix(a.power, b.power)
  motion.wave = mix(a.wave, b.wave)
  motion.sway = mix(a.sway, b.sway)
  motion.pitch = mix(a.pitch, b.pitch)
  motion.pitchWave = mix(a.pitchWave, b.pitchWave)
  motion.hueFreq = mix(a.hueFreq, b.hueFreq)
  motion.saturation = mix(a.saturation, b.saturation)
  // 색이 흘러간 양: 이 구간의 처음까지 쌓인 양 + 이 구간에서 흘러간 양(빠르기가 곧게 바뀐다고 보고 더한다)
  const dt = (t - a.t) * STRETCH
  motion.huePhase = HUE_AT[i - 1] + (a.hueSpeed + (b.hueSpeed - a.hueSpeed) * raw * 0.5) * dt
  return motion
}
