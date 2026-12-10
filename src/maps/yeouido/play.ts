/**
 * 여의도 맵의 놀 거리: 스케이트장과 눈썰매 언덕의 자리와 모양.
 *
 * 둘 다 모델에는 없고 코드로 놓는다. 여기 적은 모양으로 화면에 그리고(scene/props/SkateRink.tsx, SledHill.tsx),
 * 같은 모양을 걷는 구역 지도에 덧대서(floors) 그 위를 걸을 수 있게 한다.
 * 이 파일은 다른 파일을 불러오지 않는다(맵 묶음이 불러 쓰므로).
 *
 * 방향 약속: 북쪽 = -z, 동쪽 = +x.
 */
import type { FloorPatch, RinkShape, SledHillShape } from '../types'

/**
 * 스케이트장: 강변의 낮은 단(높이 -7.9m) 바로 앞의 강이 30m × 20m쯤 얼어 있다.
 * 얼음은 강물(-9.95m)보다 조금 높은 -9.5m에 있고, 단에서 얼음까지 나무 경사로로 내려간다.
 */
export const RINK: RinkShape = {
  rect: [-125, -95, -105, -83],
  y: -9.5,
  ramp: { rect: [-112.5, -107.5, -89.5, -83], topY: -7.9 },
}

/** 경사로의 길이(m): 북쪽 끝(얼음)에서 이만큼 올라오면 단의 높이다 */
const RAMP_RUN = 6

/** 경사로 위의 높이 */
export function rampHeight(z: number): number {
  const t = Math.min(Math.max((z - RINK.ramp.rect[2]) / RAMP_RUN, 0), 1)
  return RINK.y + (RINK.ramp.topY - RINK.y) * t
}

/**
 * 눈썰매 언덕: 공원의 평평한 잔디밭에 쌓은 눈 언덕. 동쪽 꼭대기에서 서쪽으로 내려간다.
 * 꼭대기 (-92, -5) → 비탈 38m → 평지 → 눈 더미 (-147, -5).
 */
export const SLED_HILL: SledHillShape = {
  topEast: -89,
  topWest: -95,
  height: 4.6,
  footX: -133,
  pileX: -147,
  z: -5,
  halfWidth: 9,
  groundY: 0.1,
  rise: (x, z) => hillRise(x, z),
}

/** 꼭대기 뒤(동쪽)로 걸어 올라가는 비탈의 길이(m)와, 언덕의 옆이 평평한 폭의 절반(m) */
const BACK_RUN = 12
const FLAT_HALF = 5.5

const smooth = (t: number) => {
  const c = Math.min(Math.max(t, 0), 1)
  return c * c * (3 - 2 * c)
}

/** 언덕이 땅에서 솟은 높이(m). 언덕 밖은 0 */
export function hillRise(x: number, z: number): number {
  const h = SLED_HILL
  // 앞뒤 모양: 서쪽 비탈은 부드러운 S자, 꼭대기는 평평, 동쪽은 조금 가파른 오르막
  let along: number
  if (x < h.topWest) along = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(Math.max((x - h.footX) / (h.topWest - h.footX), 0), 1))
  else if (x <= h.topEast) along = 1
  else along = 1 - smooth((x - h.topEast) / BACK_RUN)
  // 옆 모양: 가운데는 평평하고 가장자리에서 내려간다
  const across = 1 - smooth((Math.abs(z - h.z) - FLAT_HALF) / (h.halfWidth - FLAT_HALF))
  return h.height * along * across
}

export const FLOORS: FloorPatch[] = [
  // 경사로를 먼저 연다(뒤에 여는 얼음판이 이 칸들을 덮어쓰지 않는다)
  { rect: RINK.ramp.rect, height: (_x, z) => rampHeight(z), open: true },
  { rect: RINK.rect, height: () => RINK.y, open: true },
  {
    rect: [SLED_HILL.footX - 1, SLED_HILL.topEast + BACK_RUN + 1, SLED_HILL.z - SLED_HILL.halfWidth - 1, SLED_HILL.z + SLED_HILL.halfWidth + 1],
    height: (x, z) => {
      const rise = hillRise(x, z)
      return rise > 0.02 ? SLED_HILL.groundY + rise : null
    },
    // 언덕 자리에 있던 나무는 치웠다(sceneData.ts). 그 밑동의 막힌 칸도 연다
    clear: true,
  },
]
