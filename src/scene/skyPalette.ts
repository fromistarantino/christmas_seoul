/**
 * 시간에 따른 하늘과 빛의 색.
 * 하루 중 몇몇 시점의 색을 정해 두고(키), 그 사이는 부드럽게 섞어서 끊김 없이 이어지게 한다.
 */
import { Color, MathUtils } from 'three'
import { CYCLE_SECONDS, PHASE_START, wrapCycle } from '../world/clock'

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

const DAY = PHASE_START.day
const DUSK = PHASE_START.dusk
const NIGHT = PHASE_START.night
const DAWN = PHASE_START.dawn

// 낮의 모습(두 번 쓰인다)
const dayLook = {
  zenith: '#8fa2b8',
  horizon: '#dde3ea',
  glow: '#fff3e0',
  glowPower: 0.25,
  light: '#fff4e6',
  lightIntensity: 1.1,
  ambient: '#d3dceb',
  ambientIntensity: 0.78,
  stars: 0,
}

// 깊은 밤의 모습(두 번 쓰인다)
const nightLook = {
  zenith: '#0a0f2e',
  horizon: '#222a5c',
  glow: '#2a2a60',
  glowPower: 0,
  light: '#a9bcff',
  lightIntensity: 0.3,
  ambient: '#4a59a6',
  ambientIntensity: 0.55,
  stars: 1,
}

const KEY_DEFS: KeyDef[] = [
  // 낮: 흐린 겨울 하늘, 부드러운 흰 빛
  { t: DAY, zenith: '#8ea3bd', horizon: '#ead9d0', glow: '#ffd9b0', glowPower: 0.5, light: '#ffe6cc', lightIntensity: 1.1, ambient: '#c7d2e6', ambientIntensity: 0.8, stars: 0 },
  { t: DAY + 90, ...dayLook },
  { t: DUSK - 90, ...dayLook },
  // 초저녁: 금빛 → 주황 → 보라
  { t: DUSK, zenith: '#7388b0', horizon: '#f0c39a', glow: '#ffc98a', glowPower: 0.7, light: '#ffd2a0', lightIntensity: 1.3, ambient: '#cfc8d6', ambientIntensity: 0.8, stars: 0 },
  { t: DUSK + 100, zenith: '#4d5594', horizon: '#ff9a63', glow: '#ff8a4a', glowPower: 1.0, light: '#ff9a5c', lightIntensity: 1.0, ambient: '#b79bb8', ambientIntensity: 0.65, stars: 0 },
  { t: DUSK + 188, zenith: '#2f2a66', horizon: '#c45a7c', glow: '#ff6a5a', glowPower: 0.8, light: '#ff8060', lightIntensity: 0.5, ambient: '#7a6aa8', ambientIntensity: 0.52, stars: 0.15 },
  { t: DUSK + 250, zenith: '#161a45', horizon: '#5a3a78', glow: '#9a4a8a', glowPower: 0.3, light: '#9db4ff', lightIntensity: 0.3, ambient: '#4a5296', ambientIntensity: 0.46, stars: 0.6 },
  // 밤: 짙은 남색 하늘, 달과 별
  { t: NIGHT, ...nightLook },
  { t: DAWN, ...nightLook },
  // 새벽: 분홍빛으로 밝아 온다
  { t: DAWN + 80, zenith: '#2a3468', horizon: '#d98f8f', glow: '#ffb09a', glowPower: 0.6, light: '#a9bcff', lightIntensity: 0.2, ambient: '#6a6aa0', ambientIntensity: 0.5, stars: 0.25 },
  { t: DAWN + 130, zenith: '#6f86b0', horizon: '#f2c4b0', glow: '#ffd0a8', glowPower: 0.8, light: '#ffd9c0', lightIntensity: 0.6, ambient: '#a9b0cc', ambientIntensity: 0.65, stars: 0 },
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
