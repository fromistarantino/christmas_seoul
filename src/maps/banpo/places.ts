/**
 * 반포 맵(세빛섬과 달빛광장)의 머무는 자리(거점) 배치.
 *
 * 원점은 달빛광장의 서쪽이다. 강과 세빛섬은 북서쪽(-x, -z), 반포대교는 x = 110~140쯤을 북서-남동으로 지나간다.
 *
 *   달빛광장(서쪽):  강가의 큰 트리 → 모닥불 → 초승달 포토존 → 포장마차 → 버스 정류장
 *   세빛섬:          건너가는 다리의 둥근 쉼터 두 곳, 섬 갑판의 선물 상자
 *   반포대교 밑:     포장마차, 합주 자리, 리스 포토존
 *   동쪽 잔디밭:     큰 트리, 빛 터널, 모닥불, 강가의 둥근 단(합주 자리와 모닥불)
 *   남서쪽 강변:     큰 트리, 모닥불, 빛 터널, 강을 보는 벤치
 *
 * 자리는 걷는 구역 지도에서 둘레가 트이고 바닥이 평평한지 확인해서 골랐다.
 * 거점을 더하려면 목록의 끝에 한 줄을 더한다(목록의 순서가 자리의 번호다).
 *
 * 방향 약속: 북쪽 = -z, 동쪽 = +x. heading은 0이면 +z(남쪽), 파이면 -z(북쪽)를 본다.
 */
import {
  makeStage,
  type BenchPlace,
  type BigTreePlace,
  type BikeRackPlace,
  type BonfirePlace,
  type MapPlaces,
  type PhotoZonePlace,
  type StagePlace,
  type StallPlace,
} from '../../world/placeTypes'

// ---------------------------------------------------------------- 큰 트리
const BIG_TREES: BigTreePlace[] = [
  // 강가의 낮은 단. 들어오면 세빛섬 앞에 보인다
  { x: -4.5, z: -34, height: 14 },
  // 동쪽 잔디밭 한가운데
  { x: 270, z: -92, height: 15 },
  // 남서쪽 강변 공원
  { x: -190, z: 152, height: 12 },
  // 북동쪽 강변 길의 끝
  { x: 400, z: -195, height: 10 },
]

// ---------------------------------------------------------------- 모닥불
const BONFIRES: BonfirePlace[] = [
  // 처음 들어오는 광장
  { x: -12, z: 22, snowman: { x: -15.1, z: 20.3 } },
  // 반포대교 동쪽 광장
  { x: 144, z: 3, snowman: { x: 140.9, z: 1.3 } },
  // 동쪽 잔디밭의 남쪽
  { x: 298.5, z: -66 },
  // 남서쪽 강변 공원
  { x: -160.5, z: 127, snowman: { x: -163.6, z: 125.3 } },
  // 강가의 둥근 단
  { x: 196, z: -152 },
]

// ---------------------------------------------------------------- 포장마차
const STALLS: StallPlace[] = [
  // 광장 남쪽, 버스 정류장 가는 길목
  { x: -1, z: 74, heading: 3.14, food: 'bungeoppang', group: 0 },
  { x: -5.5, z: 74, heading: 3.14, food: 'eomuk', group: 0 },
  { x: -10, z: 74, heading: 3.14, food: 'bungeoppang', group: 0 },
  // 반포대교 밑의 북쪽 끝
  { x: 67.5, z: -92, heading: 0, food: 'eomuk', group: 1 },
  { x: 72, z: -92, heading: 0, food: 'bungeoppang', group: 1 },
  { x: 76.5, z: -92, heading: 0, food: 'eomuk', group: 1 },
  // 동쪽 잔디밭의 작은 건물 옆
  { x: 318, z: -117.25, heading: 1.57, food: 'bungeoppang', group: 2 },
  { x: 318, z: -121.75, heading: 1.57, food: 'eomuk', group: 2 },
  // 남서쪽 강변 공원
  { x: -218.09, z: 190.91, heading: -0.79, food: 'eomuk', group: 3 },
  { x: -214.91, z: 194.09, heading: -0.79, food: 'bungeoppang', group: 3 },
]

// ---------------------------------------------------------------- 드럼통 난로, 탁자
const STOVES: { x: number; z: number }[] = [
  { x: -13.7, z: 73.4 },
  { x: 80.2, z: -91.4 },
  { x: 318.6, z: -125.45 },
  { x: -212.72, z: 197.13 },
]

/** 포장마차 앞의 나무 탁자. heading은 긴 변과 직각인 방향 */
const TABLES: { x: number; z: number; heading: number }[] = [
  { x: -5.5, z: 68.8, heading: 4.71 },
  { x: 72, z: -86.8, heading: 1.57 },
]

// ---------------------------------------------------------------- 거리 합주 자리
const STAGES: StagePlace[] = [
  // 달빛광장 한가운데. 처음 들어오는 쪽을 본다
  makeStage(54, -6, -0.98, 'arc'),
  // 강가의 둥근 단. 강을 등지고 잔디밭을 본다
  makeStage(170, -162.5, 0.82, 'arc'),
]

// ---------------------------------------------------------------- 벤치
const BENCHES: BenchPlace[] = [
  { x: -12, z: 19.3, heading: 0, model: 'wood', hub: 'bonfire-0' },
  { x: -12, z: 24.7, heading: 3.14, model: 'wood', hub: 'bonfire-0' },
  { x: 144, z: 0.3, heading: 0, model: 'wood', hub: 'bonfire-1' },
  { x: 144, z: 5.7, heading: 3.14, model: 'wood', hub: 'bonfire-1' },
  { x: 298.5, z: -68.7, heading: 0, model: 'wood', hub: 'bonfire-2' },
  { x: 298.5, z: -63.3, heading: 3.14, model: 'wood', hub: 'bonfire-2' },
  { x: -160.5, z: 124.3, heading: 0, model: 'wood', hub: 'bonfire-3' },
  { x: -160.5, z: 129.7, heading: 3.14, model: 'wood', hub: 'bonfire-3' },
  { x: 196, z: -154.7, heading: 0, model: 'wood', hub: 'bonfire-4' },
  { x: 196, z: -149.3, heading: 3.14, model: 'wood', hub: 'bonfire-4' },
  { x: 47.76, z: -1.84, heading: 2.16, model: 'kenney', hub: 'stage-0' },
  { x: 175.48, z: -157.38, heading: 3.96, model: 'kenney', hub: 'stage-1' },
  // 가빛섬으로 건너가는 다리의 둥근 쉼터: 강을 본다
  { x: -100.5, z: -18.5, heading: 2.38, model: 'kenney', hub: 'rest-0' },
  // 솔빛섬으로 건너가는 다리의 둥근 쉼터: 세빛섬을 본다
  { x: -15, z: -95.5, heading: -0.41, model: 'kenney', hub: 'rest-1' },
  // 강가의 낮은 단 끝: 세빛섬을 본다
  { x: -33, z: -17, heading: -2.33, model: 'kenney', hub: 'rest-2' },
  // 동쪽 잔디밭의 북쪽
  { x: 300, z: -144.6, heading: 0, model: 'kenney', hub: 'rest-3' },
  { x: 300, z: -139.4, heading: 3.14, model: 'kenney', hub: 'rest-3' },
  // 북동쪽 강변 길: 강을 본다
  { x: 434, z: -222, heading: -2.22, model: 'kenney', hub: 'rest-4' },
  // 남서쪽 강변: 강을 본다
  { x: -203, z: 135.5, heading: -2.34, model: 'kenney', hub: 'rest-5' },
  // 남서쪽 끝의 강변: 강을 본다
  { x: -279, z: 230.5, heading: -2.37, model: 'kenney', hub: 'rest-6' },
  // 달빛광장의 동쪽
  { x: 93.4, z: -40, heading: 1.57, model: 'kenney', hub: 'rest-7' },
  { x: 98.6, z: -40, heading: 4.71, model: 'kenney', hub: 'rest-7' },
  // 반포대교 동쪽 광장
  { x: 214, z: -24, heading: -1.16, model: 'kenney', hub: 'rest-8' },
  // 반포대교의 서쪽과 동쪽 강가: 달빛무지개분수가 쏟아지는 다리를 본다
  { x: 44, z: -100.5, heading: -2.91, model: 'kenney', hub: 'rest-9' },
  { x: 150, z: -152, heading: -2.57, model: 'kenney', hub: 'rest-10' },
  { x: 0.23, z: -27.08, heading: -2.54, model: 'kenney', hub: 'tree-0' },
  { x: 2.28, z: -38.93, heading: -0.94, model: 'kenney', hub: 'tree-0' },
  { x: 274.88, z: -84.86, heading: -2.54, model: 'kenney', hub: 'tree-1' },
  { x: 276.99, z: -97.09, heading: -0.94, model: 'kenney', hub: 'tree-1' },
  { x: -182.69, z: 154.84, heading: -1.94, model: 'kenney', hub: 'tree-2' },
  { x: 406.8, z: -192.35, heading: -1.94, model: 'kenney', hub: 'tree-3' },
]

// ---------------------------------------------------------------- 거점에 딸린 장식
const HUB_DECOR: { name: string; x: number; z: number; scale?: number }[] = [
  { name: 'lantern', x: -101.8, z: -19.74 },
  { name: 'lantern', x: -13.35, z: -94.78 },
  { name: 'lantern', x: -34.23, z: -15.69 },
  { name: 'lantern', x: 300, z: -142 },
  { name: 'lantern', x: 432.91, z: -220.57 },
  { name: 'lantern', x: -204.25, z: 136.8 },
  { name: 'lantern', x: -280.3, z: 231.75 },
  { name: 'lantern', x: 96, z: -40 },
  { name: 'lantern', x: 214.72, z: -22.35 },
  { name: 'modelTree', x: 26, z: 39.5 },
  { name: 'modelScene', x: -40, z: 52 },
  { name: 'modelTree', x: 100, z: -62 },
  { name: 'modelScene', x: 176, z: -22 },
  { name: 'modelTree', x: 231.5, z: -74 },
  { name: 'modelScene', x: 330, z: -80 },
  { name: 'modelTree', x: 372, z: -176 },
  { name: 'modelTree', x: 150, z: -125.5 },
  { name: 'modelTree', x: -96, z: 60 },
  { name: 'modelScene', x: -176, z: 168 },
  { name: 'modelTree', x: -254.5, z: 231 },
  { name: 'modelTree', x: -128, z: 132 },
  { name: 'treeDecoratedSnow', x: -85.5, z: 5, scale: 0.9 },
  { name: 'treeDecorated', x: 4, z: -89, scale: 0.85 },
  { name: 'modelTree', x: 58, z: 47.5 },
]

// ---------------------------------------------------------------- 선물 상자, 포토존, 자전거 대여소
const GIFT_BOXES: { x: number; z: number }[] = [
  // 처음 들어오는 광장, 큰 트리로 가는 길목
  { x: -5.5, z: -14 },
  // 가빛섬으로 건너가는 다리 앞
  { x: -66, z: 12 },
  // 가빛섬의 갑판 어귀
  { x: -126.5, z: -26 },
  // 솔빛섬의 갑판 어귀
  { x: -24, z: -99 },
  // 반포대교 밑의 포장마차 옆
  { x: 84, z: -84 },
  // 반포대교 동쪽 모닥불 옆
  { x: 158, z: -6 },
  // 강가의 둥근 단
  { x: 203.5, z: -146.5 },
  // 동쪽 잔디밭의 큰 트리 옆
  { x: 282, z: -100 },
  // 북동쪽 강변 길의 트리 옆
  { x: 396, z: -186 },
  // 남서쪽 모닥불 옆
  { x: -151, z: 121.5 },
  // 남서쪽 큰 트리 옆
  { x: -198, z: 160 },
  // 남서쪽 끝
  { x: -270, z: 233.5 },
]

const PHOTO_ZONES: PhotoZonePlace[] = [
  // 강가의 낮은 단: 달 뒤로 세빛섬이 보인다
  { kind: 'moon', x: -48.5, z: -1, heading: 0.79 },
  // 솔빛섬으로 건너가는 다리 앞: 리스 속에 섬이 들어온다
  { kind: 'wreath', x: 37, z: -71, heading: 0.79 },
  // 동쪽 잔디밭을 가로지르는 빛 터널
  { kind: 'tunnel', x: 222, z: -108, heading: 2.03 },
  // 동쪽 잔디밭의 끝: 트리 쪽을 본다
  { kind: 'moon', x: 356, z: -128, heading: -0.97 },
  // 남서쪽 강변 길을 따라 놓은 빛 터널
  { kind: 'tunnel', x: -236, z: 203, heading: -0.79 },
  // 강가: 리스 속에 강과 세빛섬이 들어온다
  { kind: 'wreath', x: -118, z: 78, heading: 0.79 },
]

/** 자전거 대여소. heading은 세워 둔 자전거의 앞바퀴가 향하는 방향 */
const BIKE_RACKS: BikeRackPlace[] = [
  // 처음 들어오는 광장
  { x: 10, z: -12, heading: 3.93 },
  // 반포대교 밑
  { x: 139.5, z: -52, heading: 0.6 },
  // 동쪽 잔디밭 어귀
  { x: 246, z: -40.5, heading: -0.8 },
  // 남서쪽 강변 공원 어귀
  { x: -125.5, z: 103.5, heading: 0.9 },
  // 북동쪽 강변
  { x: 387, z: -157, heading: 2.2 },
  // 남서쪽 끝
  { x: -264.5, z: 231.5, heading: -0.9 },
]

export const places: MapPlaces = {
  bigTrees: BIG_TREES,
  bonfires: BONFIRES,
  stalls: STALLS,
  stoves: STOVES,
  tables: TABLES,
  stages: STAGES,
  benches: BENCHES,
  hubDecor: HUB_DECOR,
  giftBoxes: GIFT_BOXES,
  photoZones: PHOTO_ZONES,
  bikeRacks: BIKE_RACKS,
  // 강을 바라보는 그네: 반포대교의 무지개분수와 불꽃놀이가 보이는 물가
  swings: [{ x: 28.5, z: -85, heading: Math.PI }],
  iceGarden: { x: -0.5, z: 59.5, heading: 0 },
  snowGlobe: { x: 92, z: -118 },
}
