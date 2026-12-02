/**
 * 시간에 따른 하늘과 빛의 색.
 * 하루 중 몇몇 시점의 색을 정해 두고(키), 그 사이는 부드럽게 섞어서 끊김 없이 이어지게 한다.
 * 시점은 시계 시각으로 적는다(clock.ts의 가상 시계). 낮 7:30이 하루의 시작(0초)이다.
 */
import { Color, MathUtils } from 'three'
import { clockHoursToCycle, CYCLE_SECONDS, wrapCycle } from '../world/clock'

/** 어느 한 순간의 하늘과 빛의 모습 */
export interface SkyLook {
  /** 머리 위 하늘색 */
  zenith: Color
  /** 지평선 하늘색 (안개색으로도 쓴다) */
  horizon: Color
  /** 해 주변에 번지는 노을빛 */
  glow: Color
  /** 노을빛의 세기 */
  glowPower: number
  /** 해 또는 달이 비추는 빛의 색 */
  light: Color
  /** 해 또는 달이 비추는 빛의 세기 */
  lightIntensity: number
  /** 사방에서 은은하게 들어오는 빛의 색 */
  ambient: Color
  /** 은은한 빛의 세기 */
  ambientIntensity: number
  /** 별이 보이는 정도 (0~1) */
  stars: number
}

export function createSkyLook(): SkyLook {
  return {
    zenith: new Color(),
    horizon: new Color(),
    glow: new Color(),
    glowPower: 0,
    light: new Color(),
    lightIntensity: 0,
    ambient: new Color(),
    ambientIntensity: 0,
    stars: 0,
  }
}

interface KeyDef {
  t: number
  zenith: string
  horizon: string
  glow: string
  glowPower: number
  light: string
  lightIntensity: number
  ambient: string
  ambientIntensity: number
  stars: number
}

/** 시계 시각(0~24시)을 하루 안 시각(초)으로 */
const H = clockHoursToCycle

// 낮의 모습(두 번 쓰인다): 크림빛이 도는 흐린 하늘, 낮게 뜬 금빛 해, 푸른 그늘
const dayLook = {
  zenith: '#b3b9c2',
  horizon: '#eee4d4',
  glow: '#ffe9c8',
  glowPower: 0.4,
  light: '#ffe4b8',
  lightIntensity: 1.15,
  ambient: '#c2cfe8',
  ambientIntensity: 0.7,
  stars: 0,
}

// 저녁 밤의 모습: 보랏빛 남색. 빛이 닿지 않는 눈은 #2a2550 근처로 가라앉는다
const eveningLook = {
  zenith: '#0e0f2c',
  horizon: '#2b244d',
  glow: '#2a2a60',
  glowPower: 0,
  light: '#b7c4ff',
  lightIntensity: 0.2,
  ambient: '#4a3f8c',
  ambientIntensity: 0.33,
  stars: 0.7,
}

// 심야의 모습: 더 깊고 맑다. 별이 선명하고 달빛이 조금 더 또렷하다
const lateNightLook = {
  zenith: '#080a22',
  horizon: '#1f1c40',
  glow: '#2a2a60',
  glowPower: 0,
  light: '#b7c4ff',
  lightIntensity: 0.26,
  ambient: '#40387e',
  ambientIntensity: 0.3,
  stars: 1,
}

// prettier-ignore
const KEY_DEFS: KeyDef[] = [
  // 아침: 해가 막 올라 금빛이 감돈다
  { t: H(7.5), zenith: '#a9b3c2', horizon: '#f0dccb', glow: '#ffd9a8', glowPower: 0.6, light: '#ffdcae', lightIntensity: 0.95, ambient: '#c4cee2', ambientIntensity: 0.72, stars: 0 },
  { t: H(8.6), ...dayLook },
  { t: H(15.4), ...dayLook },
  // 초저녁: 금빛 → 주황 → 보라. 노을빛이 눈과 벽을 물들인다
  { t: H(17), zenith: '#7c8ab0', horizon: '#f3c79b', glow: '#ffc27e', glowPower: 0.8, light: '#ffc98f', lightIntensity: 1.25, ambient: '#cdc4d2', ambientIntensity: 0.74, stars: 0 },
  { t: H(17.67), zenith: '#4f5494', horizon: '#ff9862', glow: '#ff8444', glowPower: 1.0, light: '#ff9456', lightIntensity: 1.0, ambient: '#b294b4', ambientIntensity: 0.6, stars: 0 },
  { t: H(18.25), zenith: '#2f2964', horizon: '#c9597a', glow: '#ff6a5a', glowPower: 0.8, light: '#ff7a5c', lightIntensity: 0.45, ambient: '#75639f', ambientIntensity: 0.46, stars: 0.15 },
  { t: H(18.67), zenith: '#19183f', horizon: '#5f3a72', glow: '#9a4a8a', glowPower: 0.3, light: '#aab6ff', lightIntensity: 0.22, ambient: '#4d4290', ambientIntensity: 0.37, stars: 0.5 },
  // 저녁 밤 → 심야
  { t: H(19), ...eveningLook },
  { t: H(23.5), ...eveningLook },
  { t: H(1), ...lateNightLook },
  { t: H(5.2), ...lateNightLook },
  // 새벽: 분홍빛으로 밝아 온다
  { t: H(6.4), zenith: '#2c3468', horizon: '#dc8f8f', glow: '#ffb09a', glowPower: 0.6, light: '#aab6ff', lightIntensity: 0.15, ambient: '#6c669e', ambientIntensity: 0.45, stars: 0.2 },
  { t: H(7.05), zenith: '#7186b0', horizon: '#f3c4ae', glow: '#ffd0a6', glowPower: 0.8, light: '#ffd6b6', lightIntensity: 0.6, ambient: '#a8aecb', ambientIntensity: 0.62, stars: 0 },
]

interface Key extends Omit<KeyDef, 'zenith' | 'horizon' | 'glow' | 'light' | 'ambient'> {
  zenith: Color
  horizon: Color
  glow: Color
  light: Color
  ambient: Color
}

function toKey(d: KeyDef, t: number = d.t): Key {
  return {
    ...d,
    t,
    zenith: new Color(d.zenith),
    horizon: new Color(d.horizon),
    glow: new Color(d.glow),
    light: new Color(d.light),
    ambient: new Color(d.ambient),
  }
}

// 하루가 끝나면 첫 키로 자연스럽게 돌아가도록, 맨 뒤에 첫 키를 한 번 더 붙인다.
const KEYS: Key[] = [...KEY_DEFS.map((d) => toKey(d)), toKey(KEY_DEFS[0], CYCLE_SECONDS)]

/** 하루 안 시각(초)의 하늘 모습을 계산해 out에 채운다. */
export function sampleSky(cycleSeconds: number, out: SkyLook): SkyLook {
  const t = wrapCycle(cycleSeconds)
  let i = 0
  while (i < KEYS.length - 2 && t >= KEYS[i + 1].t) i++
  const a = KEYS[i]
  const b = KEYS[i + 1]
  const f = MathUtils.clamp((t - a.t) / (b.t - a.t), 0, 1)

  out.zenith.lerpColors(a.zenith, b.zenith, f)
  out.horizon.lerpColors(a.horizon, b.horizon, f)
  out.glow.lerpColors(a.glow, b.glow, f)
  out.light.lerpColors(a.light, b.light, f)
  out.ambient.lerpColors(a.ambient, b.ambient, f)
  out.glowPower = MathUtils.lerp(a.glowPower, b.glowPower, f)
  out.lightIntensity = MathUtils.lerp(a.lightIntensity, b.lightIntensity, f)
  out.ambientIntensity = MathUtils.lerp(a.ambientIntensity, b.ambientIntensity, f)
  out.stars = MathUtils.lerp(a.stars, b.stars, f)
  return out
}
