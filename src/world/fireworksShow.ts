/**
 * 월드 상태의 일부: 불꽃놀이의 시간표.
 *
 * 어느 불꽃이 언제, 어디서, 어떤 모양과 색으로 터지는지를 미리 정해 둔다. 고정된 씨앗으로 만들기 때문에
 * 모든 접속자가 같은 불꽃을 같은 순간에 본다. 그리는 일은 scene/Fireworks.tsx가 한다.
 *
 * 연출 (모두 90초, world/schedule.ts에서 길이를 바꾸면 그 비율로 늘고 준다)
 *   도입 15초  한 발씩 간격을 두고
 *   전개 45초  두세 발씩 겹치고, 장면마다 색 조합이 바뀐다
 *   절정 20초  낮은 곳의 연발과 높은 곳의 큰 불꽃이 함께 터진다. 금빛 폭포(나이아가라), 마지막은 초대형 금색 버들
 *   여운 10초  연기가 흩어진다
 */
import { ACTIVE_MAP } from '../maps'
import { SCHEDULE } from './schedule'

/** 불꽃의 종류 */
export type ShellKind = 'peony' | 'chrys' | 'willow' | 'palm' | 'ring' | 'ring2' | 'heart' | 'cross' | 'glitter' | 'niagara'

/** 셰이더에 넘기는 종류의 번호 */
export const KIND_ID: Record<ShellKind, number> = {
  peony: 0, // 모란: 꼬리 없이 점으로 퍼지는 선명한 공
  chrys: 1, // 국화: 긴 꼬리를 끌며 둥글게 퍼진다
  willow: 2, // 버들: 금색이 길게 늘어지며 흘러내린다
  palm: 3, // 야자: 굵은 줄기 몇 가닥
  ring: 4, // 고리
  ring2: 5, // 이중 고리
  heart: 6, // 하트
  cross: 7, // 다단: 터진 조각이 한 번 더 터진다
  glitter: 8, // 반짝이: 터진 뒤 하얗게 지글거린다
  niagara: 9, // 나이아가라: 낮은 곳에서 가로로 길게 쏟아지는 금빛 폭포
}

/** 종류마다의 움직임: 공기 저항, 처지는 세기, 꼬리 사이의 시간 간격(0이면 꼬리 없음), 터진 뒤 보이는 시간(초) */
export const KIND_MOTION: Record<ShellKind, { drag: number; gravity: number; trail: number; life: number }> = {
  peony: { drag: 1.7, gravity: 5, trail: 0, life: 3.2 },
  chrys: { drag: 1.35, gravity: 6, trail: 0.07, life: 3.8 },
  willow: { drag: 0.95, gravity: 15, trail: 0.13, life: 7 },
  palm: { drag: 1.1, gravity: 9, trail: 0.09, life: 4.2 },
  ring: { drag: 1.7, gravity: 4, trail: 0, life: 3 },
  ring2: { drag: 1.7, gravity: 4, trail: 0, life: 3 },
  heart: { drag: 1.9, gravity: 3, trail: 0, life: 3.4 },
  cross: { drag: 1.6, gravity: 5, trail: 0.05, life: 3.6 },
  glitter: { drag: 1.6, gravity: 5, trail: 0, life: 4.4 },
  niagara: { drag: 1.2, gravity: 12, trail: 0, life: 9 },
}

export type Rgb = [number, number, number]

const GOLD: Rgb = [1.0, 0.74, 0.32]
const DEEP_GOLD: Rgb = [1.0, 0.56, 0.18]
const SILVER: Rgb = [0.92, 0.95, 1.0]
const RED: Rgb = [1.0, 0.25, 0.22]
const GREEN: Rgb = [0.35, 1.0, 0.5]
const BLUE: Rgb = [0.38, 0.6, 1.0]
const PURPLE: Rgb = [0.75, 0.45, 1.0]
const PINK: Rgb = [1.0, 0.5, 0.8]

export interface Shell {
  /** 터지는 때 (불꽃놀이가 시작한 뒤 몇 초) */
  at: number
  /** 쏘아 올려 터지기까지(초). 0이면 쏘아 올리는 모습이 없다 */
  rise: number
  /** 터진 뒤 보이는 시간(초) */
  life: number
  kind: ShellKind
  /** 바지선이 놓인 줄을 따라 옆으로(m), 물 위 높이(m), 앞뒤(m) */
  along: number
  height: number
  depth: number
  /** 퍼지는 반지름(m) */
  radius: number
  /** 처음 색과 꺼질 때의 색 */
  color: Rgb
  color2: Rgb
  /** 불꽃마다 다른 무늬가 되게 하는 수 (0~1) */
  seed: number
  /** 그리는 자리의 번호. 같은 때에 떠 있는 불꽃끼리 겹치지 않게 미리 나눠 둔다 */
  slot: number
}

/** 같은 때에 떠 있을 수 있는 불꽃의 수 */
export const SHELL_SLOTS = 28

/** 번호가 같으면 늘 같은 값이 나오는 무작위 */
function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

function buildShow(): Shell[] {
  const random = seeded(20261224)
  const between = (a: number, b: number) => a + (b - a) * random()
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)]
  const drafts: Omit<Shell, 'slot'>[] = []
  const add = (at: number, kind: ShellKind, radius: number, height: number, along: number, color: Rgb, color2: Rgb = color, rise?: number) => {
    drafts.push({
      at,
      rise: rise ?? (kind === 'niagara' ? 0 : 1.2 + height / 190),
      life: KIND_MOTION[kind].life,
      kind,
      along,
      height,
      depth: between(-30, 30),
      radius,
      color,
      color2,
      seed: random(),
    })
  }

  // 도입 15초: 한 발씩, 간격을 두고.
  const intro: [number, ShellKind, Rgb, Rgb][] = [
    [2.0, 'peony', GOLD, DEEP_GOLD],
    [4.6, 'chrys', SILVER, BLUE],
    [7.0, 'ring', RED, RED],
    [9.2, 'chrys', GOLD, RED],
    [11.4, 'peony', GREEN, SILVER],
    [13.4, 'heart', PINK, RED],
  ]
  for (const [at, kind, color, color2] of intro) add(at, kind, between(48, 60), between(180, 240), between(-70, 70), color, color2)

  // 전개 45초: 장면마다 색 조합과 종류가 바뀐다. 두세 발씩 겹친다.
  const scenes: { colors: [Rgb, Rgb]; kinds: ShellKind[] }[] = [
    { colors: [GOLD, SILVER], kinds: ['chrys', 'glitter', 'peony'] },
    { colors: [RED, GREEN], kinds: ['peony', 'ring', 'chrys'] },
    { colors: [BLUE, PURPLE], kinds: ['chrys', 'ring2', 'peony'] },
    { colors: [GOLD, RED], kinds: ['palm', 'cross', 'chrys'] },
    { colors: [SILVER, BLUE], kinds: ['glitter', 'heart', 'peony', 'cross'] },
    { colors: [GOLD, PINK], kinds: ['willow', 'chrys', 'palm'] },
  ]
  scenes.forEach((scene, s) => {
    const from = 15 + s * 7.5
    for (let salvo = 0; salvo < 5; salvo++) {
      const shots = salvo % 2 === 0 ? 2 : 3
      for (let k = 0; k < shots; k++) {
        const color = scene.colors[(salvo + k) % 2]
        const kind = pick(scene.kinds)
        const along = (k - (shots - 1) / 2) * between(70, 110) + between(-25, 25)
        add(from + salvo * 1.5 + k * between(0.12, 0.4), kind, between(42, 66), between(160, 280), along, color, kind === 'willow' ? DEEP_GOLD : scene.colors[(salvo + k + 1) % 2])
      }
    }
  })

  // 절정 20초: 낮은 곳의 연발과 높은 곳의 큰 불꽃이 함께 터져 하늘을 채운다.
  const quick: Rgb[] = [GOLD, SILVER, RED, GREEN, BLUE, PINK]
  for (let t = 60; t < 75.2; t += 0.27) {
    add(t + between(0, 0.08), random() < 0.3 ? 'glitter' : 'peony', between(20, 28), between(75, 125), between(-170, 170), pick(quick), SILVER, between(0.8, 1.1))
  }
  const grand: ShellKind[] = ['chrys', 'cross', 'peony', 'ring2', 'chrys', 'palm', 'glitter']
  for (let t = 60.4, n = 0; t < 75; t += 0.72, n++) {
    add(t, grand[n % grand.length], between(60, 75), between(215, 300), between(-150, 150), pick([GOLD, SILVER, RED, BLUE, PURPLE, GREEN]), pick([GOLD, SILVER, PINK]))
  }
  // 금빛 폭포: 낮은 높이에서 가로로 길게 쏟아진다.
  add(61, 'niagara', 150, 48, 0, GOLD, SILVER)
  // 마지막: 초대형 금색 버들 여러 발.
  const finale = [-130, 60, -40, 140, -90, 20, 95]
  finale.forEach((along, n) => add(75.6 + n * 0.5, 'willow', between(72, 80), between(200, 265), along, GOLD, DEEP_GOLD))

  // 길이를 시간표에 맞춘다(기준은 90초).
  const stretch = SCHEDULE.fireworks.seconds / 90
  const shells = drafts.map((d) => ({ ...d, at: d.at * stretch })).sort((a, b) => a.at - a.rise - (b.at - b.rise))

  // 그리는 자리를 나눈다: 먼저 쏘아 올린 것부터, 비어 있는 자리 가운데 번호가 가장 작은 곳에.
  const freeAt = new Array<number>(SHELL_SLOTS).fill(-Infinity)
  const result: Shell[] = []
  for (const shell of shells) {
    const start = shell.at - shell.rise
    const slot = freeAt.findIndex((end) => end <= start)
    if (slot < 0) continue // 자리가 모자라면 그 발은 쏘지 않는다
    freeAt[slot] = shell.at + shell.life + 0.1
    result.push({ ...shell, slot })
  }
  return result
}

/** 불꽃놀이 전체의 시간표 */
export const SHOW: Shell[] = buildShow()

/** 불꽃을 쏘는 곳: 바지선의 한가운데(웹 좌표), 물의 높이, 바지선이 놓인 줄의 방향(라디안, 0이면 동서로 놓인다) */
export interface FireworksSite {
  x: number
  z: number
  waterY: number
  /** 줄의 방향: (cos, sin)이 (x, z) 쪽을 가리킨다 */
  angle: number
}

const SITES: Record<string, FireworksSite> = {
  // 흥인지문: 남쪽 건물들 너머 멀리. 작게 보이고 소리가 늦게 온다.
  dongdaemun: { x: 60, z: 760, waterY: 0, angle: 0 },
  // 세빛섬: 북서쪽 강 한가운데. 강변에서 400m쯤.
  banpo: { x: -230, z: -330, waterY: 0, angle: -0.75 },
  // 여의도: 북쪽 강 한가운데.
  yeouido: { x: 0, z: -480, waterY: 0, angle: 0 },
}

/** 지금 맵에서 불꽃을 쏘는 곳 */
export function fireworksSite(): FireworksSite {
  return SITES[ACTIVE_MAP.id] ?? SITES.dongdaemun
}
