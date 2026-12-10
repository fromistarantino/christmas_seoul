/**
 * 여의도 한강공원 맵의 머무는 자리(거점) 배치.
 *
 * 원점은 공원 한가운데의 긴 광장(물빛광장)이다. 한강은 북쪽(-z), 여의도의 도시는 남쪽 둑 위에 있다.
 * 공원은 동서로 1.5km쯤 길다. 마포대교는 x = 200~280, 서강대교는 x = -820~-755 위를 지나간다.
 *
 *   물빛광장(가운데):  강 쪽의 큰 트리 → 모닥불 → 초승달과 리스 포토존 → 포장마차 → 합주 자리
 *   강가 산책로:        탁자들 사이의 모닥불, 강을 보는 벤치, 포장마차
 *   주차장(동쪽):       버스 정류장
 *   서쪽 잔디밭:        큰 트리, 빛 터널, 모닥불
 *   유람선 터미널:      큰 트리, 포장마차, 초승달 포토존
 *   서쪽 끝:            물 위의 무대 앞의 합주 자리와 큰 트리, 서강대교 밑의 벤치
 *   동쪽 잔디밭과 끝:   큰 트리 둘, 빛 터널, 합주 자리, 둥근 길의 초승달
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
  // 물빛광장의 북쪽 끝. 들어오면 강을 등지고 보인다
  { x: 2.5, z: -53.5, height: 14 },
  // 서쪽 잔디밭 한가운데
  { x: -250, z: -5, height: 13 },
  // 유람선 터미널 앞 광장
  { x: -467, z: 20, height: 12 },
  // 동쪽 잔디밭 한가운데
  { x: 493.5, z: -82.5, height: 14 },
  // 동쪽 끝의 둥근 길 한가운데
  { x: 643, z: -65, height: 11 },
  // 서쪽 끝, 물 위의 무대 앞 잔디밭
  { x: -640, z: 25, height: 11 },
]

// ---------------------------------------------------------------- 모닥불
const BONFIRES: BonfirePlace[] = [
  // 처음 들어오는 광장의 서쪽 잔디밭
  { x: -48, z: 8, snowman: { x: -51.1, z: 6.3 } },
  // 강가 산책로
  { x: 78.5, z: -80.5 },
  // 유람선 터미널 동쪽
  { x: -408, z: -10.5, snowman: { x: -411.1, z: -12.2 } },
  // 동쪽 잔디밭
  { x: 560, z: -88, snowman: { x: 556.9, z: -89.7 } },
  // 서쪽 끝 잔디밭
  { x: -690, z: 45, snowman: { x: -693.1, z: 43.3 } },
  // 동쪽 끝의 둥근 길 어귀
  { x: 680, z: -20 },
  // 서쪽 잔디밭의 강 쪽
  { x: -150, z: -34 },
]

// ---------------------------------------------------------------- 포장마차
const STALLS: StallPlace[] = [
  // 물빛광장의 동쪽, 광장을 보고 선 줄
  { x: 39.5, z: 28, heading: -1.57, food: 'bungeoppang', group: 0 },
  { x: 39.5, z: 32.5, heading: -1.57, food: 'eomuk', group: 0 },
  { x: 39.5, z: 37, heading: -1.57, food: 'bungeoppang', group: 0 },
  // 강가 산책로 위쪽, 강을 보고 선 줄
  { x: 128.5, z: -56, heading: 3.14, food: 'eomuk', group: 1 },
  { x: 124, z: -56, heading: 3.14, food: 'bungeoppang', group: 1 },
  { x: 119.5, z: -56, heading: 3.14, food: 'eomuk', group: 1 },
  // 유람선 터미널 광장의 동쪽
  { x: -421.5, z: 54.25, heading: -1.57, food: 'bungeoppang', group: 2 },
  { x: -421.5, z: 58.75, heading: -1.57, food: 'eomuk', group: 2 },
  // 동쪽 잔디밭의 강 쪽, 잔디밭을 보고 선 줄
  { x: 501.5, z: -104, heading: 0, food: 'eomuk', group: 3 },
  { x: 506, z: -104, heading: 0, food: 'bungeoppang', group: 3 },
  { x: 510.5, z: -104, heading: 0, food: 'eomuk', group: 3 },
  // 물 위의 무대 앞
  { x: -602.25, z: 20, heading: 3.14, food: 'bungeoppang', group: 4 },
  { x: -606.75, z: 20, heading: 3.14, food: 'eomuk', group: 4 },
  // 버스 정류장 가는 길목
  { x: 130, z: 22.25, heading: 1.57, food: 'eomuk', group: 5 },
  { x: 130, z: 17.75, heading: 1.57, food: 'bungeoppang', group: 5 },
]

// ---------------------------------------------------------------- 드럼통 난로, 탁자
const STOVES: { x: number; z: number }[] = [
  { x: 38.9, z: 40.7 },
  { x: 115.8, z: -56.6 },
  { x: -422.1, z: 62.45 },
  { x: 514.2, z: -103.4 },
  { x: -610.45, z: 19.4 },
  { x: 130.6, z: 14.05 },
]

/** 포장마차 앞의 나무 탁자. heading은 긴 변과 직각인 방향 */
const TABLES: { x: number; z: number; heading: number }[] = [
  { x: 34.3, z: 32.5, heading: 0 },
  { x: 124, z: -61.2, heading: 4.71 },
  { x: -426.7, z: 56.5, heading: 0 },
  // 편의점 앞의 야외 탁자 둘 (라면을 들고 와서 앉아 먹는다)
  { x: 29.6, z: -52.2, heading: 1.57 },
  { x: 34.6, z: -51.4, heading: 1.57 },
]

// ---------------------------------------------------------------- 거리 합주 자리
const STAGES: StagePlace[] = [
  // 물빛광장의 남쪽. 강 쪽에서 오는 사람을 본다
  makeStage(0, 31.5, 3.14, 'arc'),
  // 물 위의 무대 앞 강가. 강을 등지고 잔디밭을 본다
  makeStage(-556, -22, 0, 'arc'),
  // 동쪽 끝의 강 쪽. 둥근 길의 트리를 본다
  makeStage(600, -105, 0.82, 'arc'),
]

// ---------------------------------------------------------------- 벤치
const BENCHES: BenchPlace[] = [
  { x: -48, z: 5.3, heading: 0, model: 'wood', hub: 'bonfire-0' },
  { x: -48, z: 10.7, heading: 3.14, model: 'wood', hub: 'bonfire-0' },
  { x: 78.5, z: -83.2, heading: 0, model: 'wood', hub: 'bonfire-1' },
  { x: 78.5, z: -77.8, heading: 3.14, model: 'wood', hub: 'bonfire-1' },
  { x: -408, z: -13.2, heading: 0, model: 'wood', hub: 'bonfire-2' },
  { x: -408, z: -7.8, heading: 3.14, model: 'wood', hub: 'bonfire-2' },
  { x: 560, z: -90.7, heading: 0, model: 'wood', hub: 'bonfire-3' },
  { x: 560, z: -85.3, heading: 3.14, model: 'wood', hub: 'bonfire-3' },
  { x: -690, z: 42.3, heading: 0, model: 'wood', hub: 'bonfire-4' },
  { x: -690, z: 47.7, heading: 3.14, model: 'wood', hub: 'bonfire-4' },
  { x: 680, z: -22.7, heading: 0, model: 'wood', hub: 'bonfire-5' },
  { x: 680, z: -17.3, heading: 3.14, model: 'wood', hub: 'bonfire-5' },
  { x: -150, z: -36.7, heading: 0, model: 'wood', hub: 'bonfire-6' },
  { x: -150, z: -31.3, heading: 3.14, model: 'wood', hub: 'bonfire-6' },
  { x: 0, z: 24, heading: 6.28, model: 'kenney', hub: 'stage-0' },
  { x: -556, z: -14.5, heading: 3.14, model: 'kenney', hub: 'stage-1' },
  { x: 605.49, z: -99.89, heading: 3.96, model: 'kenney', hub: 'stage-2' },
  // 서쪽 강가: 강을 본다
  { x: -90.5, z: -62, heading: 3.14, model: 'kenney', hub: 'rest-0' },
  // 마포대교 서쪽의 강가: 강을 본다
  { x: 170, z: -89, heading: 3.14, model: 'kenney', hub: 'rest-1' },
  // 서쪽 잔디밭의 강가: 강을 본다
  { x: -310, z: -52, heading: 3.14, model: 'kenney', hub: 'rest-2' },
  // 물 위의 무대를 보는 자리
  { x: -542.5, z: 30, heading: -2.45, model: 'kenney', hub: 'rest-3' },
  // 동쪽 강가: 강을 본다
  { x: 340, z: -105, heading: 3.14, model: 'kenney', hub: 'rest-4' },
  // 동쪽 끝의 강가: 강을 본다
  { x: 529, z: -127.5, heading: 3.14, model: 'kenney', hub: 'rest-5' },
  // 서쪽 잔디밭
  { x: -122.6, z: 7.5, heading: 3.14, model: 'kenney', hub: 'rest-6' },
  { x: -117.4, z: 7.5, heading: 3.14, model: 'kenney', hub: 'rest-6' },
  // 동쪽 잔디밭
  { x: 92.4, z: -15, heading: 1.57, model: 'kenney', hub: 'rest-7' },
  { x: 97.6, z: -15, heading: 4.71, model: 'kenney', hub: 'rest-7' },
  // 터미널 동쪽 잔디밭
  { x: -352.6, z: 30, heading: 1.57, model: 'kenney', hub: 'rest-8' },
  { x: -347.4, z: 30, heading: 4.71, model: 'kenney', hub: 'rest-8' },
  // 서강대교 밑: 공원을 본다
  { x: -760, z: 29, heading: 1.57, model: 'kenney', hub: 'rest-9' },
  // 동쪽 잔디밭의 남쪽
  { x: 480, z: 2.6, heading: 3.14, model: 'kenney', hub: 'rest-10' },
  { x: 480, z: -2.6, heading: 6.28, model: 'kenney', hub: 'rest-10' },
  { x: 7.23, z: -46.58, heading: -2.54, model: 'kenney', hub: 'tree-0' },
  { x: 9.28, z: -58.43, heading: -0.94, model: 'kenney', hub: 'tree-0' },
  { x: -245.42, z: 1.69, heading: -2.54, model: 'kenney', hub: 'tree-1' },
  { x: -243.44, z: -9.77, heading: -0.94, model: 'kenney', hub: 'tree-1' },
  { x: -459.69, z: 22.84, heading: -1.94, model: 'kenney', hub: 'tree-2' },
  { x: 501.31, z: -79.46, heading: -1.94, model: 'kenney', hub: 'tree-3' },
  { x: 650.06, z: -62.26, heading: -1.94, model: 'kenney', hub: 'tree-4' },
  { x: -632.94, z: 27.74, heading: -1.94, model: 'kenney', hub: 'tree-5' },
]

// ---------------------------------------------------------------- 거점에 딸린 장식
const HUB_DECOR: { name: string; x: number; z: number; scale?: number }[] = [
  { name: 'lantern', x: -92.3, z: -62 },
  { name: 'lantern', x: 168.2, z: -89 },
  { name: 'lantern', x: -311.8, z: -52 },
  { name: 'lantern', x: -543.88, z: 31.15 },
  { name: 'lantern', x: 338.2, z: -105 },
  { name: 'lantern', x: 527.2, z: -127.5 },
  { name: 'lantern', x: -120, z: -10 },
  { name: 'lantern', x: 95, z: -15 },
  { name: 'lantern', x: -350, z: 30 },
  { name: 'lantern', x: -760, z: 27.2 },
  { name: 'lantern', x: 480, z: 0 },
  { name: 'modelTree', x: 28, z: 12 },
  { name: 'modelScene', x: -28, z: -30 },
  { name: 'modelTree', x: 90, z: 40 },
  { name: 'modelScene', x: 200, z: -69 },
  { name: 'modelTree', x: -180, z: 45 },
  { name: 'modelScene', x: -230, z: -52.5 },
  { name: 'modelTree', x: -324.5, z: -20.5 },
  { name: 'modelTree', x: -440, z: -45 },
  { name: 'modelScene', x: -520, z: 60 },
  { name: 'modelTree', x: -610, z: 55 },
  { name: 'modelTree', x: -740, z: 60 },
  { name: 'modelScene', x: 301, z: -77 },
  { name: 'modelTree', x: 399, z: -108 },
  { name: 'modelTree', x: 504.5, z: -19.5 },
  { name: 'modelScene', x: 660, z: -20 },
  { name: 'modelTree', x: 620, z: -110 },
  { name: 'treeDecoratedSnow', x: -22, z: -80, scale: 0.9 },
  { name: 'treeDecorated', x: 24, z: -82.5, scale: 0.85 },
  { name: 'modelTree', x: 150, z: -50 },
]

// ---------------------------------------------------------------- 선물 상자, 포토존, 자전거 대여소
const GIFT_BOXES: { x: number; z: number }[] = [
  // 처음 들어오는 광장, 큰 트리로 가는 길
  { x: 8, z: -20 },
  // 초승달 포토존 옆의 강가
  { x: -53.5, z: -68 },
  // 광장 동쪽의 포장마차 옆
  { x: 60, z: 10 },
  // 강가의 탁자들 사이
  { x: 110, z: -90 },
  // 마포대교 밑
  { x: 230, z: -44 },
  // 서쪽 잔디밭의 큰 트리 옆
  { x: -240, z: 10 },
  // 서쪽 강가의 모닥불 옆
  { x: -160, z: -54 },
  // 유람선 터미널 앞 광장
  { x: -460, z: 40 },
  // 유람선 터미널 앞 강가
  { x: -470, z: -45 },
  // 물 위의 무대 앞
  { x: -586, z: -11.5 },
  // 서쪽 끝의 모닥불 옆
  { x: -680, z: 30 },
  // 서강대교 밑
  { x: -770, z: 10 },
  // 동쪽 잔디밭의 큰 트리 옆
  { x: 495, z: -72 },
  // 동쪽 강가
  { x: 530, z: -110 },
  // 동쪽 끝의 둥근 길
  { x: 650, z: -50 },
  // 버스 정류장 가는 길
  { x: 150, z: 30 },
]

const PHOTO_ZONES: PhotoZonePlace[] = [
  // 물빛광장 서쪽의 강가: 달 뒤로 한강이 보인다
  { kind: 'moon', x: -41.5, z: -72, heading: 0.79 },
  // 물빛광장 동쪽: 리스 속에 마포대교가 들어온다
  { kind: 'wreath', x: 40, z: -50, heading: 0.79 },
  // 서쪽 잔디밭을 가로지르는 빛 터널
  { kind: 'tunnel', x: -140, z: 21, heading: 1.57 },
  // 유람선 터미널 서쪽의 강가
  { kind: 'moon', x: -500, z: -38, heading: 0.79 },
  // 주차장 북쪽 길의 빛 터널. 동쪽 잔디밭으로 이어진다
  { kind: 'tunnel', x: 356.5, z: -83, heading: 1.57 },
  // 마포대교 밑의 강가: 리스 속에 강과 다리가 들어온다
  { kind: 'wreath', x: 253, z: -85, heading: -0.79 },
  // 동쪽 끝의 둥근 길
  { kind: 'moon', x: 690, z: -85, heading: 0.79 },
  // 서강대교 앞의 강가
  { kind: 'wreath', x: -720, z: 12.5, heading: 0.79 },
]

/** 자전거 대여소. heading은 세워 둔 자전거의 앞바퀴가 향하는 방향 */
const BIKE_RACKS: BikeRackPlace[] = [
  // 물빛광장 남쪽, 자전거 길 옆
  { x: -30, z: 52, heading: 1.57 },
  // 주차장 남쪽, 자전거 길 옆
  { x: 140, z: 43.5, heading: 1.57 },
  // 유람선 터미널 광장의 남쪽
  { x: -400, z: 85, heading: 1.57 },
  // 동쪽 잔디밭 어귀
  { x: 350, z: 33, heading: 1.57 },
  // 서쪽 끝
  { x: -700, z: 70, heading: 1.57 },
  // 동쪽 끝의 둥근 길 어귀
  { x: 639.5, z: 5, heading: 1.57 },
  // 서쪽 잔디밭의 남쪽
  { x: -200, z: 60, heading: 1.57 },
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
  // 강을 바라보는 그네: 물가 산책로의 잔디 쪽. 불꽃놀이(강 건너 북쪽)가 정면으로 보인다
  swings: [{ x: -13.5, z: -82.5, heading: Math.PI }],
  // 작은 편의점: 물빛광장 북쪽의 빈터. 앞면이 남쪽(광장 쪽)을 본다
  stores: [{ x: 32, z: -58.4, heading: 0 }],
  snowGlobe: { x: 262, z: -20 },
}
