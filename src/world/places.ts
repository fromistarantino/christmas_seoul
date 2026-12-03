/**
 * 머무는 자리(거점)의 배치.
 *
 * 걷다가 30~40걸음(20m 남짓)마다 하나씩 만나도록 놓았다. 좌표는 걷는 구역 지도에서 넓게 트인 곳을 골라
 * 손으로 정한 것이다(docs/거점-배치도.png). 같은 종류의 거점이 여러 곳에 있다:
 *
 *   흥인지문 광장: 큰 트리 → 모닥불 자리 → 포장마차 골목(드럼통 난로) → 거리 합주 자리
 *   상가 골목:     둘째 큰 트리(1) → 포장마차 셋(2) → 동쪽 마당 모닥불(3) → 골목 쉼터(4)
 *   청계천:        오간수교 전망 자리(5) → 물가 모닥불(6) → 물가 합주 자리(7) → 시장 앞 포장마차(8)
 *                  → 물가 쉼터(9) → 걷는 다리 앞 트리(10) → 남쪽 길 포장마차(11)
 *
 * 거점을 더하려면 아래 목록에 한 줄을 더하면 된다. 화면(scene/props/Hubs.tsx), 상호작용(worldState),
 * 소리(audio), NPC가 모두 이 파일을 본다.
 *
 * 방향 약속: 북쪽 = -z, 동쪽 = +x. heading은 0이면 +z(남쪽), 파이면 -z(북쪽)를 본다.
 */

export type FoodKind = 'bungeoppang' | 'eomuk'
export type InstrumentKind = 'piano' | 'guitar' | 'bells' | 'drum'

const NORTH = Math.PI
const SOUTH = 0
const EAST = Math.PI / 2
const WEST = -Math.PI / 2

// ---------------------------------------------------------------- 큰 트리
export interface BigTreePlace {
  x: number
  z: number
  /** 나무의 높이(m). 전구와 장식의 수도 높이에 맞춰 줄어든다 */
  height: number
}

export const BIG_TREES: BigTreePlace[] = [
  // 문 앞 북쪽 잔디밭. 입장했을 때 문 오른편에 보인다
  { x: -32, z: -24, height: 15 },
  // (1) 상가 골목 마당의 둘째 트리
  { x: 26, z: 82, height: 12 },
  // (10) 걷는 다리 앞의 작은 트리
  { x: 178.6, z: 126.9, height: 7 },
  // 넓힌 맵: 서쪽 블록의 마당 / 남동쪽 큰 광장 / 남쪽 광장 (자리는 걷는 구역 지도로 둘레가 트였는지 확인해서 골랐다)
  { x: -390, z: 71.5, height: 12 },
  { x: 295, z: 300, height: 16 },
  { x: -123.5, z: 271.5, height: 13 },
]

// ---------------------------------------------------------------- 모닥불
export interface BonfirePlace {
  x: number
  z: number
  /** 불 옆에 세워 둔 눈사람(받은 에셋) */
  snowman?: { x: number; z: number }
}

export const BONFIRES: BonfirePlace[] = [
  // 처음 들어오는 둥근 광장의 한가운데
  { x: -15, z: -8, snowman: { x: -18.1, z: -9.7 } },
  // (3) 상가 골목의 동쪽 마당
  { x: 103, z: 84, snowman: { x: 106.2, z: 85.7 } },
  // (6) 청계천 물가의 단 위
  { x: 3, z: 144 },
  // 넓힌 맵: 블록 안쪽의 마당들과 언덕 위 (자리는 걷는 구역 지도로 둘레가 트였는지 확인해서 골랐다)
  { x: -377, z: 98 },
  { x: -300, z: -170, snowman: { x: -298, z: -167 } },
  { x: 97, z: -35, snowman: { x: 99, z: -32 } },
  { x: -255, z: 339.8 },
  { x: 250, z: 258, snowman: { x: 252, z: 261 } },
  { x: -197, z: -62 },
  { x: 190.8, z: 341.8 },
  { x: -90, z: 220 },
]

// ---------------------------------------------------------------- 포장마차
export interface StallPlace {
  x: number
  z: number
  /** 손님 쪽(앞)을 보는 방향 */
  heading: number
  food: FoodKind
  /** 같은 줄에 선 포장마차끼리 같은 번호다 (소리와 비워 둘 둘레를 줄 단위로 다룬다) */
  group: number
}

export const STALLS: StallPlace[] = [
  // 광장 남쪽, 두 잔디밭 사이의 넓은 길목
  { x: -26, z: 16.3, heading: NORTH, food: 'bungeoppang', group: 0 },
  { x: -21.5, z: 16.3, heading: NORTH, food: 'eomuk', group: 0 },
  { x: -17, z: 16.3, heading: NORTH, food: 'bungeoppang', group: 0 },
  // (2) 상가 골목: 북쪽 건물을 등지고 남쪽을 본다
  { x: 52, z: 80.3, heading: SOUTH, food: 'bungeoppang', group: 1 },
  { x: 56.5, z: 80.3, heading: SOUTH, food: 'eomuk', group: 1 },
  { x: 61, z: 80.3, heading: SOUTH, food: 'bungeoppang', group: 1 },
  // (8) 시장 건물 앞
  { x: 119.5, z: 126.3, heading: SOUTH, food: 'eomuk', group: 2 },
  { x: 124, z: 126.3, heading: SOUTH, food: 'bungeoppang', group: 2 },
  // (11) 청계천 남쪽 길
  { x: 60, z: 178.0, heading: NORTH, food: 'eomuk', group: 3 },
  // 넓힌 맵: 북쪽 블록 / 북동쪽 / 남쪽 광장 / 남동쪽 광장(두 줄) (자리는 걷는 구역 지도로 둘레가 트였는지 확인해서 골랐다)
  { x: -292, z: -49.75, heading: 1.57, food: 'bungeoppang', group: 4 },
  { x: -292, z: -54.25, heading: 1.57, food: 'eomuk', group: 4 },
  { x: 115, z: -2.75, heading: 1.57, food: 'eomuk', group: 5 },
  { x: 115, z: -7.25, heading: 1.57, food: 'bungeoppang', group: 5 },
  { x: -194.5, z: 300, heading: 0, food: 'bungeoppang', group: 6 },
  { x: -190, z: 300, heading: 0, food: 'eomuk', group: 6 },
  { x: -185.5, z: 300, heading: 0, food: 'bungeoppang', group: 6 },
  { x: 272, z: 213.5, heading: -1.57, food: 'eomuk', group: 7 },
  { x: 272, z: 218, heading: -1.57, food: 'bungeoppang', group: 7 },
  { x: 272, z: 222.5, heading: -1.57, food: 'eomuk', group: 7 },
  { x: 318, z: 279.75, heading: -1.57, food: 'bungeoppang', group: 8 },
  { x: 318, z: 284.25, heading: -1.57, food: 'eomuk', group: 8 },
]

/** 포장마차 줄마다의 가운데 자리 */
export const STALL_GROUPS: { x: number; z: number; count: number }[] = (() => {
  const groups: { x: number; z: number; count: number }[] = []
  for (const stall of STALLS) {
    const g = (groups[stall.group] ??= { x: 0, z: 0, count: 0 })
    g.x += stall.x
    g.z += stall.z
    g.count++
  }
  for (const g of groups) {
    g.x /= g.count
    g.z /= g.count
  }
  return groups
})()

// ---------------------------------------------------------------- 드럼통 난로, 탁자
export const STOVES: { x: number; z: number }[] = [
  // 광장 포장마차 줄의 동쪽 끝
  { x: -13.2, z: 15.4 },
  // (2) 상가 골목 포장마차 옆
  { x: 65.2, z: 80.9 },
  // (8) 시장 앞 포장마차 옆
  { x: 127.6, z: 126.8 },
  // (9) 물가 쉼터
  { x: 136, z: 142.7 },
  // 넓힌 맵: 새 포장마차 줄 옆 (자리는 걷는 구역 지도로 둘레가 트였는지 확인해서 골랐다)
  { x: -291.4, z: -58.15 },
  { x: 115.6, z: -11.15 },
  { x: -181.6, z: 300.6 },
  { x: 271.4, z: 226.4 },
  { x: 317.4, z: 288.15 },
]

/** 포장마차 앞의 나무 탁자(받은 에셋). heading은 긴 변과 직각인 방향 */
export const TABLES: { x: number; z: number; heading: number }[] = [
  { x: -22.6, z: 11.4, heading: EAST },
  // (2) 상가 골목
  { x: 56.5, z: 86.4, heading: EAST },
]

// ---------------------------------------------------------------- 거리 합주 자리
export interface InstrumentPlace {
  kind: InstrumentKind
  /** 연주자가 서는(앉는) 자리 */
  x: number
  z: number
  /** 연주자가 보는 방향 (악기와 관객 쪽) */
  heading: number
}

export interface StagePlace {
  x: number
  z: number
  /** 관객 쪽을 보는 방향 */
  heading: number
  /** arc: 관객을 향해 벌어진 반원 / row: 벽을 등지고 한 줄 (폭이 좁은 물가용) */
  layout: 'arc' | 'row'
  instruments: InstrumentPlace[]
  /** 연주자들 뒤에 선 조명 기둥 */
  pole: { x: number; z: number }
}

const INSTRUMENT_KINDS: InstrumentKind[] = ['piano', 'guitar', 'bells', 'drum']

function makeStage(x: number, z: number, heading: number, layout: 'arc' | 'row'): StagePlace {
  const fx = Math.sin(heading)
  const fz = Math.cos(heading)
  const sideX = Math.cos(heading)
  const sideZ = -Math.sin(heading)
  if (layout === 'row') {
    // 네 자리를 옆으로 2.1m씩 띄워 한 줄로 놓는다. 모두 관객 쪽을 본다.
    const instruments = INSTRUMENT_KINDS.map((kind, i) => ({
      kind,
      x: x + sideX * (i - 1.5) * 2.1,
      z: z + sideZ * (i - 1.5) * 2.1,
      heading,
    }))
    return { x, z, heading, layout, instruments, pole: { x: x - fx * 0.55, z: z - fz * 0.55 } }
  }
  // 반원의 중심(관객이 서는 쪽)
  const cx = x + fx * 1.2
  const cz = z + fz * 1.2
  const instruments = INSTRUMENT_KINDS.map((kind, i) => {
    // 관객을 향해 벌어진 반원 위에 네 자리를 고르게 놓는다.
    const angle = ((i - 1.5) / 3) * 2.1
    const dx = -(Math.cos(angle) * fx + Math.sin(angle) * fz)
    const dz = -(Math.cos(angle) * fz - Math.sin(angle) * fx)
    const px = cx + dx * 3.0
    const pz = cz + dz * 3.0
    return { kind, x: px, z: pz, heading: Math.atan2(cx - px, cz - pz) }
  })
  return { x, z, heading, layout, instruments, pole: { x: x - fx * 2.6, z: z - fz * 2.6 } }
}

export const STAGES: StagePlace[] = [
  // 광장 남쪽 잔디밭의 북쪽 끝. 포장마차와 광장이 있는 북동쪽을 본다
  makeStage(-35, 31, Math.atan2(0.66, -0.75), 'arc'),
  // (7) 청계천 물가: 축대를 등지고 물을 본다
  makeStage(70, 142.8, SOUTH, 'row'),
  // 넓힌 맵: 남동쪽 큰 광장 / 남쪽 광장 (자리는 걷는 구역 지도로 둘레가 트였는지 확인해서 골랐다)
  makeStage(268, 300, -2.32, 'arc'),
  makeStage(-230, 326.5, 0.06, 'arc'),
]

// ---------------------------------------------------------------- 벤치
/** 벤치 하나: 가운데 자리, 앉아서 보는 방향, 모양 */
export interface BenchPlace {
  x: number
  z: number
  heading: number
  /** wood: 등받이가 있는 나무 벤치(받은 에셋), kenney: Holiday Kit의 벤치 */
  model: 'wood' | 'kenney'
  /** 어느 거점에 딸린 벤치인지 (예: 'bonfire-0'). 불가의 사람 수를 세는 데 쓴다 */
  hub: string
}

export const BENCHES: BenchPlace[] = [
  // 광장 모닥불을 사이에 두고 마주 보는 두 개
  { x: -15, z: -10.7, heading: SOUTH, model: 'wood', hub: 'bonfire-0' },
  { x: -15, z: -5.3, heading: NORTH, model: 'wood', hub: 'bonfire-0' },
  // 큰 트리를 바라보는 자리
  { x: -26, z: -18, heading: Math.atan2(-6, -6), model: 'kenney', hub: 'tree-0' },
  // 광장의 합주를 듣는 자리
  { x: -31.2, z: 27.2, heading: Math.atan2(-35 + 31.2, 31 - 27.2), model: 'kenney', hub: 'stage-0' },

  // (1) 골목 마당의 둘째 트리를 바라보는 두 개
  { x: 26, z: 88.6, heading: NORTH, model: 'kenney', hub: 'tree-1' },
  { x: 19.3, z: 82, heading: EAST, model: 'kenney', hub: 'tree-1' },
  // (2) 골목 포장마차 맞은편
  { x: 63.5, z: 88.9, heading: NORTH, model: 'kenney', hub: 'stalls-1' },
  // (3) 동쪽 마당 모닥불
  { x: 103, z: 81.3, heading: SOUTH, model: 'wood', hub: 'bonfire-1' },
  { x: 103, z: 86.7, heading: NORTH, model: 'wood', hub: 'bonfire-1' },
  // (4) 골목 쉼터: 등불을 사이에 두고 마주 본다
  { x: 15.4, z: 104, heading: EAST, model: 'kenney', hub: 'rest-4' },
  { x: 20.6, z: 104, heading: WEST, model: 'kenney', hub: 'rest-4' },
  // (5) 오간수교 위: 청계천을 내려다본다
  { x: -29.6, z: 155, heading: EAST, model: 'kenney', hub: 'view-5' },
  { x: -29.6, z: 160.5, heading: EAST, model: 'kenney', hub: 'view-5' },
  // (6) 물가 모닥불: 단이 좁아서 불의 동서로 놓는다
  { x: 0.1, z: 144, heading: EAST, model: 'wood', hub: 'bonfire-2' },
  { x: 5.9, z: 144, heading: WEST, model: 'wood', hub: 'bonfire-2' },
  // (7) 물가 합주를 아랫단에서 듣는 자리
  { x: 70, z: 148.3, heading: NORTH, model: 'kenney', hub: 'stage-1' },
  // (9) 물가 쉼터: 축대를 등지고 물을 본다
  { x: 133.2, z: 142.2, heading: SOUTH, model: 'kenney', hub: 'stove-3' },
  { x: 138.8, z: 142.2, heading: SOUTH, model: 'kenney', hub: 'stove-3' },
  // (10) 걷는 다리 앞: 건물을 등지고 다리를 본다
  { x: 185.5, z: 126.0, heading: SOUTH, model: 'kenney', hub: 'tree-2' },
  { x: 190.5, z: 126.0, heading: SOUTH, model: 'kenney', hub: 'tree-2' },
  // (11) 남쪽 길 포장마차 옆
  { x: 64.2, z: 178.4, heading: NORTH, model: 'kenney', hub: 'stalls-3' },
  // 넓힌 맵: 새 트리와 모닥불 곁, 블록 안의 쉬는 자리, 물가 산책로 (자리는 걷는 구역 지도로 둘레가 트였는지 확인해서 골랐다)
  { x: -377, z: 95.3, heading: 0, model: 'wood', hub: 'bonfire-3' },
  { x: -377, z: 100.7, heading: 3.14, model: 'wood', hub: 'bonfire-3' },
  { x: -300, z: -172.7, heading: 0, model: 'wood', hub: 'bonfire-4' },
  { x: -300, z: -167.3, heading: 3.14, model: 'wood', hub: 'bonfire-4' },
  { x: 97, z: -37.7, heading: 0, model: 'wood', hub: 'bonfire-5' },
  { x: 97, z: -32.3, heading: 3.14, model: 'wood', hub: 'bonfire-5' },
  { x: -255, z: 337.1, heading: 0, model: 'wood', hub: 'bonfire-6' },
  { x: -255, z: 342.5, heading: 3.14, model: 'wood', hub: 'bonfire-6' },
  { x: 250, z: 255.3, heading: 0, model: 'wood', hub: 'bonfire-7' },
  { x: 250, z: 260.7, heading: 3.14, model: 'wood', hub: 'bonfire-7' },
  { x: -197, z: -64.7, heading: 0, model: 'wood', hub: 'bonfire-8' },
  { x: -197, z: -59.3, heading: 3.14, model: 'wood', hub: 'bonfire-8' },
  { x: 190.8, z: 339.1, heading: 0, model: 'wood', hub: 'bonfire-9' },
  { x: 190.8, z: 344.5, heading: 3.14, model: 'wood', hub: 'bonfire-9' },
  { x: -90, z: 217.3, heading: 0, model: 'wood', hub: 'bonfire-10' },
  { x: -90, z: 222.7, heading: 3.14, model: 'wood', hub: 'bonfire-10' },
  { x: -468.66, z: -25.77, heading: -2.6, model: 'kenney', hub: 'rest-6' },
  { x: -471.34, z: -30.23, heading: 0.54, model: 'kenney', hub: 'rest-6' },
  { x: -390.8, z: -63.8, heading: -1.11, model: 'kenney', hub: 'rest-7' },
  { x: 89.81, z: -113.86, heading: -0.77, model: 'kenney', hub: 'rest-8' },
  { x: 86.19, z: -110.14, heading: 2.37, model: 'kenney', hub: 'rest-8' },
  { x: -418.94, z: 200.45, heading: -1.75, model: 'kenney', hub: 'rest-9' },
  { x: -424.06, z: 199.55, heading: 1.4, model: 'kenney', hub: 'rest-9' },
  { x: 219.56, z: 217.48, heading: 0.25, model: 'kenney', hub: 'rest-10' },
  { x: 220.84, z: 222.52, heading: 3.39, model: 'kenney', hub: 'rest-10' },
  { x: 173, z: 244.2, heading: 0.86, model: 'kenney', hub: 'rest-11' },
  { x: 72.44, z: 82.9, heading: -1.93, model: 'kenney', hub: 'rest-12' },
  { x: 67.56, z: 81.1, heading: 1.22, model: 'kenney', hub: 'rest-12' },
  { x: -148.2, z: -205.2, heading: 2.15, model: 'kenney', hub: 'rest-13' },
  { x: 467, z: 172, heading: -1.62, model: 'kenney', hub: 'rest-14' },
  { x: -85, z: 261, heading: -1.42, model: 'kenney', hub: 'rest-15' },
  { x: -217.5, z: 71, heading: 0.23, model: 'kenney', hub: 'rest-16' },
  { x: -129.6, z: 146.6, heading: 3.14, model: 'kenney', hub: 'rest-17' },
  { x: 252.9, z: 143.9, heading: 3.14, model: 'kenney', hub: 'rest-18' },
  { x: -338.9, z: 160.4, heading: -3.14, model: 'kenney', hub: 'rest-19' },
  { x: 453.9, z: 143.1, heading: 3.14, model: 'kenney', hub: 'rest-20' },
]

// ---------------------------------------------------------------- 거점에 딸린 장식
/**
 * 거점 옆에 손으로 놓는 장식. 이름은 scene/props/Decor.tsx의 모델 목록과 짝을 이룬다.
 * lantern(등불)과 트리는 스스로 빛난다.
 */
export const HUB_DECOR: { name: string; x: number; z: number; scale?: number }[] = [
  // (4) 골목 쉼터의 등불과 작은 트리
  { name: 'lantern', x: 18, z: 104 },
  { name: 'treeDecoratedSnow', x: 13.6, z: 106.4, scale: 0.9 },
  { name: 'presentA', x: 14.5, z: 106.9, scale: 1.1 },
  // (5) 오간수교 위의 작은 트리
  { name: 'modelTree', x: -37.5, z: 157.8 },
  { name: 'lantern', x: -29.4, z: 157.75 },
  // (9) 물가 쉼터의 등불
  { name: 'lantern', x: 141.2, z: 142.0 },
  // (11) 남쪽 길 벤치 옆의 작은 트리
  { name: 'treeDecorated', x: 66.4, z: 178.4, scale: 0.85 },
  // 길목의 트리 모델과 트리+선물 세트 (받은 에셋)
  { name: 'modelTree', x: 12, z: -30 },
  { name: 'modelTree', x: -60, z: 45 },
  { name: 'modelScene', x: 20, z: -34 },
  { name: 'modelScene', x: 84, z: 110 },
  { name: 'modelTree', x: 150, z: 128 },
  { name: 'modelTree', x: 20, z: 176.5 },
  { name: 'modelScene', x: 100, z: 145 },
  // 넓힌 맵: 쉬는 자리의 등불과 길목의 트리 (자리는 걷는 구역 지도로 둘레가 트였는지 확인해서 골랐다)
  { name: 'lantern', x: -470, z: -28 },
  { name: 'lantern', x: -390.04, z: -62.28 },
  { name: 'lantern', x: 88, z: -112 },
  { name: 'lantern', x: -421.5, z: 200 },
  { name: 'lantern', x: 220.2, z: 220 },
  { name: 'lantern', x: 174.11, z: 242.92 },
  { name: 'lantern', x: 70, z: 82 },
  { name: 'lantern', x: -149.13, z: -206.63 },
  { name: 'lantern', x: 466.91, z: 173.7 },
  { name: 'lantern', x: -84.75, z: 262.68 },
  { name: 'lantern', x: -215.84, z: 70.62 },
  { name: 'lantern', x: -131.4, z: 146.6 },
  { name: 'lantern', x: 251.1, z: 143.9 },
  { name: 'lantern', x: -340.7, z: 160.4 },
  { name: 'lantern', x: 452.1, z: 143.1 },
  { name: 'modelTree', x: -263.2, z: -121 },
  { name: 'modelScene', x: 40, z: -95.2 },
  { name: 'modelTree', x: -119.2, z: 84 },
  { name: 'modelScene', x: -291.2, z: 215 },
  { name: 'modelTree', x: -24, z: 240 },
  { name: 'modelTree', x: 155, z: 205 },
  { name: 'modelScene', x: 300.8, z: 173.2 },
  { name: 'modelTree', x: -381.2, z: 177.2 },
  { name: 'modelScene', x: -424, z: 48.8 },
  { name: 'modelTree', x: -236.8, z: -40 },
  { name: 'modelTree', x: 406, z: 126.5 },
  { name: 'modelTree', x: -117.8, z: -69.8 },
]

// ---------------------------------------------------------------- 쓸 수 있는 자리
/** 캐릭터가 '쓸 수 있는 자리' 하나. 앉기, 손 쬐기, 음식 받기, 연주하기가 모두 이 형태다 */
/**
 * 선물 상자: 열면 행운을 빌거나 연말을 응원하는 편지가 한 장 나온다 (글은 world/letters.ts).
 * 눈에 띄는 자리에 하나씩 둔다.
 */
export const GIFT_BOXES: { x: number; z: number }[] = [
  // 처음 들어오는 광장, 큰 트리로 가는 길목
  { x: -24, z: -13 },
  // 상가 골목 마당, 둘째 트리 옆
  { x: 31, z: 87 },
  // 상가 골목의 동쪽 마당
  { x: 98, z: 80 },
  // 오간수교 위
  { x: -37, z: 150 },
  // 청계천 물가의 쉼터
  { x: 140, z: 144 },
  // 넓힌 맵: 새 거점 가까이 (자리는 걷는 구역 지도로 둘레가 트였는지 확인해서 골랐다)
  { x: -383, z: 79 },
  { x: -295, z: -164 },
  { x: -112, z: -215 },
  { x: 102, z: -29 },
  { x: -117, z: 279 },
  { x: -250, z: 344.5 },
  { x: 303, z: 309 },
  { x: 278, z: 225 },
  { x: 458, z: 170 },
  { x: -445, z: 152 },
  { x: -286, z: -57 },
  { x: -124.2, z: -128.8 },
  { x: -94, z: 224 },
  { x: 195, z: 338 },
]

/**
 * 포토존: 사진을 찍고 싶어지는 상징물. 모양은 scene/props/PhotoZones.tsx가 도형으로 만든다.
 *  - tunnel: 걸어서 지나가는 빛 터널 (길이 10m). heading은 터널이 뻗은 방향
 *  - moon:   안에 앉을 수 있는 큰 초승달. heading은 달의 앞면이 보는 방향
 *  - wreath: 뒤에 서면 액자처럼 둘러 주는 큰 리스. heading은 리스의 앞면이 보는 방향
 */
export interface PhotoZonePlace {
  kind: 'tunnel' | 'moon' | 'wreath'
  x: number
  z: number
  heading: number
}

export const PHOTO_ZONES: PhotoZonePlace[] = [
  // 북쪽 잔디밭: 터널 끝으로 흥인지문이 보인다
  { kind: 'tunnel', x: -3, z: -26, heading: WEST },
  // 문 남서쪽의 빈터: 광장 쪽을 바라보는 초승달
  { kind: 'moon', x: -45, z: 46, heading: 2.5 },
  // 상가 골목의 동쪽 마당: 모닥불을 바라보는 리스
  { kind: 'wreath', x: 102, z: 76, heading: SOUTH },
  // 넓힌 맵: 언덕 꼭대기의 달 / 남동쪽 광장의 터널 / 남쪽의 리스 / 북서쪽 언덕의 리스 / 남서쪽의 터널 / 동쪽의 달 (자리는 걷는 구역 지도로 둘레가 트였는지 확인해서 골랐다)
  { kind: 'moon', x: -117, z: -220.2, heading: 1.54 },
  { kind: 'tunnel', x: 322, z: 318, heading: 0 },
  { kind: 'wreath', x: -185, z: 216.5, heading: 1.34 },
  { kind: 'wreath', x: -285, z: -210, heading: 1.57 },
  { kind: 'tunnel', x: -310, z: 323.4, heading: 0.79 },
  { kind: 'moon', x: 272, z: 240, heading: 0.9 },
]

/** 포토존 안의 한 점(옆으로 side, 앞으로 forward)을 세계의 자리로 옮긴다 */
export function photoZonePoint(zone: PhotoZonePlace, side: number, forward: number): { x: number; z: number } {
  return {
    x: zone.x + Math.cos(zone.heading) * side + Math.sin(zone.heading) * forward,
    z: zone.z - Math.sin(zone.heading) * side + Math.cos(zone.heading) * forward,
  }
}

/**
 * 자전거 대여소: 거치대에 1인용 자전거 몇 대와 2인용 자전거 한 대가 서 있다.
 * 스페이스로 빌려 타고, 내리면 자전거는 사라진다. heading은 세워 둔 자전거의 앞바퀴가 향하는 방향
 */
export interface BikeRackPlace {
  x: number
  z: number
  heading: number
}

export const BIKE_RACKS: BikeRackPlace[] = [
  // 처음 들어오는 광장의 동쪽
  { x: 2, z: -10, heading: (Math.PI * 5) / 4 },
  // 상가 골목 마당
  { x: 50, z: 86, heading: (Math.PI * 5) / 4 },
  // 오간수교 북쪽 길목
  { x: -24, z: 128, heading: (Math.PI * 7) / 4 },
  // 상가 골목의 동쪽 끝
  { x: 104, z: 94, heading: NORTH },
  // 넓힌 맵: 걸어서 2~3분 거리마다 하나씩 (자리는 걷는 구역 지도로 둘레가 트였는지 확인해서 골랐다)
  { x: -370.8, z: 64, heading: -0.89 },
  { x: 300, z: 110, heading: 0.49 },
  { x: -290, z: -180, heading: 1.31 },
  { x: -284, z: -46, heading: -1.8 },
  { x: -118, z: -53, heading: 2.37 },
  { x: 106, z: -27, heading: -2.53 },
  { x: -128, z: 261, heading: 0.87 },
  { x: -376.5, z: 213, heading: -1.25 },
  { x: 262, z: 246, heading: 0.07 },
  { x: 443.5, z: 175, heading: -0.51 },
  { x: 40, z: 255, heading: 0.16 },
  { x: -22, z: 210.2, heading: -0.23 },
  { x: -450, z: 150, heading: 0.99 },
  { x: -203.5, z: 301.2, heading: 0.82 },
]

/** 거치대의 생김새: 1인용 자전거가 서는 자리(옆으로 몇 m), 2인용이 서는 자리, 안내판의 자리 */
export const BIKE_RACK = { soloSides: [-1.5, -0.9, -0.3], tandemSide: 0.75, signSide: 1.8, halfWidth: 2.05 }

/** 대여소 안의 한 점(옆으로 side, 앞으로 forward)을 세계의 자리로 옮긴다 */
export function bikeRackPoint(rack: BikeRackPlace, side: number, forward: number): { x: number; z: number } {
  return {
    x: rack.x + Math.cos(rack.heading) * side + Math.sin(rack.heading) * forward,
    z: rack.z - Math.sin(rack.heading) * side + Math.cos(rack.heading) * forward,
  }
}

/** 빛 터널의 생김새: 아치의 수, 간격(m), 안쪽 반지름(m), 기둥의 높이(m) */
export const TUNNEL = { arches: 9, gap: 1.25, radius: 1.75, legHeight: 0.85 }
/** 초승달에 앉는 자리의 높이(m) */
export const MOON_SEAT_HEIGHT = 0.93

export interface Spot {
  id: string
  kind: 'seat' | 'warm' | 'stall' | 'instrument' | 'pose'
  /** 딸린 거점 (예: 'bonfire-0', 'stage-1') */
  hub: string
  /** 자리에 들어갔을 때 캐릭터가 놓이는 곳과 보는 방향 */
  x: number
  z: number
  heading: number
  /** 이 거리(m) 안으로 다가오면 쓸 수 있다 */
  reach: number
  /** 동시에 쓸 수 있는 사람 수 */
  capacity: number
  /** 화면 아래 안내에 나오는 말 */
  label: string
  /** 앉는 자리의 높이(m) */
  seatHeight?: number
  food?: FoodKind
  instrument?: InstrumentKind
}

const INSTRUMENT_LABEL: Record<InstrumentKind, string> = {
  piano: '피아노 치기',
  guitar: '기타 치기',
  bells: '종 치기',
  drum: '북 치기',
}
const FOOD_LABEL: Record<FoodKind, string> = { bungeoppang: '붕어빵 받기', eomuk: '어묵 받기' }

/** 자리의 이름. 서버(server/server.js)는 앞머리(seat, warm, play)만 보고 정원을 정한다 */
export const spotId = {
  seat: (bench: number, side: 'a' | 'b') => `seat-${bench}-${side}`,
  table: (table: number, side: 'a' | 'b') => `seat-table-${table}-${side}`,
  bonfire: (index: number) => `warm-fire-${index}`,
  stove: (index: number) => `warm-stove-${index}`,
  stall: (index: number) => `stall-${index}`,
  instrument: (stage: number, kind: InstrumentKind) => `play-${stage}-${kind}`,
}

function buildSpots(): Spot[] {
  const spots: Spot[] = []
  // 벤치마다 두 자리
  BENCHES.forEach((bench, b) => {
    const sideX = Math.cos(bench.heading)
    const sideZ = -Math.sin(bench.heading)
    for (const offset of [-0.4, 0.4]) {
      spots.push({
        id: spotId.seat(b, offset < 0 ? 'a' : 'b'),
        kind: 'seat',
        hub: bench.hub,
        x: bench.x + sideX * offset,
        z: bench.z + sideZ * offset,
        heading: bench.heading,
        reach: 1.5,
        capacity: 1,
        label: '앉기',
        seatHeight: bench.model === 'wood' ? 0.4 : 0.36,
      })
    }
  })
  // 나무 탁자: 양쪽에 한 자리씩 마주 앉는다
  TABLES.forEach((table, t) => {
    for (const side of [-1, 1]) {
      spots.push({
        id: spotId.table(t, side < 0 ? 'a' : 'b'),
        kind: 'seat',
        hub: `table-${t}`,
        x: table.x + Math.cos(table.heading) * side * 0.95,
        z: table.z - Math.sin(table.heading) * side * 0.95,
        heading: table.heading + (side < 0 ? Math.PI / 2 : -Math.PI / 2),
        reach: 1.5,
        capacity: 1,
        label: '앉기',
        seatHeight: 0.42,
      })
    }
  })
  // 불가: 가까이 있으면 그 자리에서 불을 보고 손을 쬔다
  BONFIRES.forEach((fire, i) => {
    spots.push({ id: spotId.bonfire(i), kind: 'warm', hub: `bonfire-${i}`, x: fire.x, z: fire.z, heading: 0, reach: 2.7, capacity: 12, label: '손 쬐기' })
  })
  STOVES.forEach((stove, i) => {
    spots.push({ id: spotId.stove(i), kind: 'warm', hub: `stove-${i}`, x: stove.x, z: stove.z, heading: 0, reach: 2.1, capacity: 8, label: '손 쬐기' })
  })
  // 포장마차: 앞에 서면 음식을 받는다
  STALLS.forEach((stall, i) => {
    spots.push({
      id: spotId.stall(i),
      kind: 'stall',
      hub: `stalls-${stall.group}`,
      x: stall.x + Math.sin(stall.heading) * 1.55,
      z: stall.z + Math.cos(stall.heading) * 1.55,
      heading: stall.heading + Math.PI,
      reach: 1.4,
      capacity: 6,
      label: FOOD_LABEL[stall.food],
      food: stall.food,
    })
  })
  // 악기
  STAGES.forEach((stage, s) => {
    for (const instrument of stage.instruments) {
      spots.push({
        id: spotId.instrument(s, instrument.kind),
        kind: 'instrument',
        hub: `stage-${s}`,
        x: instrument.x,
        z: instrument.z,
        heading: instrument.heading,
        reach: 1.4,
        capacity: 1,
        label: INSTRUMENT_LABEL[instrument.kind],
        instrument: instrument.kind,
        // 피아노와 북은 앉아서, 기타와 종은 서서 연주한다
        seatHeight: instrument.kind === 'piano' || instrument.kind === 'drum' ? 0.34 : undefined,
      })
    }
  })
  // 포토존: 서거나 앉으면 정해진 쪽을 바라본다
  PHOTO_ZONES.forEach((zone, i) => {
    const sides = zone.kind === 'tunnel' ? [-0.55, 0.55] : zone.kind === 'moon' ? [-0.32, 0.32] : [-0.45, 0.45]
    sides.forEach((side, k) => {
      const at = photoZonePoint(zone, side, zone.kind === 'wreath' ? -0.65 : zone.kind === 'moon' ? 0.05 : 0)
      spots.push({
        id: `seat-photo-${i}-${k === 0 ? 'a' : 'b'}`,
        kind: zone.kind === 'moon' ? 'seat' : 'pose',
        hub: `photo-${i}`,
        x: at.x,
        z: at.z,
        heading: zone.heading,
        reach: zone.kind === 'moon' ? 1.9 : 1.3,
        capacity: 1,
        label: zone.kind === 'moon' ? '달에 앉기' : zone.kind === 'tunnel' ? '사진 자리에 서기' : '리스 뒤에 서기',
        seatHeight: zone.kind === 'moon' ? MOON_SEAT_HEIGHT : undefined,
      })
    })
  })
  return spots
}

export const SPOTS: Spot[] = buildSpots()

const SPOT_BY_ID = new Map(SPOTS.map((spot) => [spot.id, spot]))

export function getSpot(id: string | null | undefined): Spot | undefined {
  return id ? SPOT_BY_ID.get(id) : undefined
}

/** 한 거점에 딸린 자리들의 이름 (그 거점에 모인 사람 수를 세는 데 쓴다) */
export function spotIdsOfHub(hub: string): string[] {
  return SPOTS.filter((spot) => spot.hub === hub).map((spot) => spot.id)
}

/** 큰 트리가 길을 막는 반지름(m): 맨 아래 가지의 너비 */
export function bigTreeRadius(tree: BigTreePlace): number {
  return tree.height * 0.24
}

/** 통과할 수 없는 거점의 물건들 (둥근 장애물) */
export function hubObstacles(): { x: number; z: number; radius: number }[] {
  const list: { x: number; z: number; radius: number }[] = []
  for (const tree of BIG_TREES) list.push({ x: tree.x, z: tree.z, radius: bigTreeRadius(tree) })
  for (const fire of BONFIRES) {
    list.push({ x: fire.x, z: fire.z, radius: 0.85 })
    if (fire.snowman) list.push({ ...fire.snowman, radius: 0.5 })
  }
  for (const stove of STOVES) list.push({ ...stove, radius: 0.5 })
  for (const box of GIFT_BOXES) list.push({ ...box, radius: 0.55 })
  for (const zone of PHOTO_ZONES) {
    if (zone.kind === 'tunnel') {
      // 아치의 기둥들: 양옆에 줄지어 서 있고, 가운데로 걸어서 지나간다
      for (let i = 0; i < TUNNEL.arches; i++) {
        const forward = (i - (TUNNEL.arches - 1) / 2) * TUNNEL.gap
        list.push({ ...photoZonePoint(zone, -TUNNEL.radius, forward), radius: 0.16 })
        list.push({ ...photoZonePoint(zone, TUNNEL.radius, forward), radius: 0.16 })
      }
    } else if (zone.kind === 'moon') {
      for (const side of [-1.5, -0.75, 0, 0.75]) list.push({ ...photoZonePoint(zone, side, 0), radius: 0.5 })
    } else {
      for (const side of [-1.1, -0.55, 0, 0.55, 1.1]) list.push({ ...photoZonePoint(zone, side, 0), radius: 0.36 })
    }
  }
  for (const rack of BIKE_RACKS) {
    // 세워 둔 자전거들과 안내판: 줄지어 선 작은 원들로 막는다
    for (const side of [-1.55, -0.8, -0.05, 0.75, 1.75]) list.push({ ...bikeRackPoint(rack, side, 0), radius: 0.55 })
    list.push({ ...bikeRackPoint(rack, BIKE_RACK.tandemSide, -0.8), radius: 0.45 })
  }
  for (const bench of BENCHES) {
    const sideX = Math.cos(bench.heading)
    const sideZ = -Math.sin(bench.heading)
    // 벤치는 길쭉해서 작은 원 둘로 막는다
    for (const offset of [-0.42, 0.42]) list.push({ x: bench.x + sideX * offset, z: bench.z + sideZ * offset, radius: 0.42 })
  }
  for (const stall of STALLS) {
    const sideX = Math.cos(stall.heading)
    const sideZ = -Math.sin(stall.heading)
    for (const offset of [-0.9, 0, 0.9]) list.push({ x: stall.x + sideX * offset, z: stall.z + sideZ * offset, radius: 0.8 })
  }
  for (const table of TABLES) {
    list.push({ x: table.x, z: table.z, radius: 0.55 })
    list.push({ x: table.x + Math.sin(table.heading) * 0.6, z: table.z + Math.cos(table.heading) * 0.6, radius: 0.5 })
    list.push({ x: table.x - Math.sin(table.heading) * 0.6, z: table.z - Math.cos(table.heading) * 0.6, radius: 0.5 })
  }
  for (const stage of STAGES) {
    for (const instrument of stage.instruments) {
      // 악기는 연주자 자리의 바로 앞에 있다
      list.push({
        x: instrument.x + Math.sin(instrument.heading) * 0.75,
        z: instrument.z + Math.cos(instrument.heading) * 0.75,
        radius: 0.42,
      })
    }
    list.push({ ...stage.pole, radius: 0.2 })
  }
  return list
}

/** 다른 장식(가로등, 나무, 가게 앞 소품)이 들어오면 안 되는 거점의 둘레 */
export function hubClearZones(): { x: number; z: number; radius: number }[] {
  return [
    ...BIG_TREES.map((tree) => ({ x: tree.x, z: tree.z, radius: bigTreeRadius(tree) + 3.5 })),
    ...BONFIRES.map((fire) => ({ x: fire.x, z: fire.z, radius: 5 })),
    ...STALL_GROUPS.map((group) => ({ x: group.x, z: group.z, radius: 4 + group.count * 1.6 })),
    ...STOVES.map((stove) => ({ ...stove, radius: 3 })),
    ...GIFT_BOXES.map((box) => ({ ...box, radius: 2 })),
    ...PHOTO_ZONES.map((zone) => ({ x: zone.x, z: zone.z, radius: zone.kind === 'tunnel' ? 7.5 : 4.5 })),
    ...BIKE_RACKS.map((rack) => ({ x: rack.x, z: rack.z, radius: 4 })),
    ...TABLES.map((table) => ({ x: table.x, z: table.z, radius: 2.5 })),
    ...STAGES.map((stage) => ({ x: stage.x, z: stage.z, radius: stage.layout === 'arc' ? 5.5 : 5 })),
    ...BENCHES.map((b) => ({ x: b.x, z: b.z, radius: 2 })),
    ...HUB_DECOR.map((d) => ({ x: d.x, z: d.z, radius: 1.5 })),
  ]
}
