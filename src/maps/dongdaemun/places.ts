/**
 * 첫 번째 맵(흥인지문과 청계천)의 머무는 자리(거점) 배치.
 *
 * 걷다가 30~40걸음(20m 남짓)마다 하나씩 만나도록 놓았다. 좌표는 걷는 구역 지도에서 넓게 트인 곳을 골라
 * 손으로 정한 것이다(docs/거점-배치도.png). 같은 종류의 거점이 여러 곳에 있다:
 *
 *   흥인지문 광장: 큰 트리 → 모닥불 자리 → 포장마차 골목(드럼통 난로) → 거리 합주 자리
 *   상가 골목:     둘째 큰 트리(1) → 포장마차 셋(2) → 동쪽 마당 모닥불(3) → 골목 쉼터(4)
 *   청계천:        오간수교 전망 자리(5) → 물가 모닥불(6) → 물가 합주 자리(7) → 시장 앞 포장마차(8)
 *                  → 물가 쉼터(9) → 걷는 다리 앞 트리(10) → 남쪽 길 포장마차(11)
 *
 * 거점을 더하려면 아래 목록의 끝에 한 줄을 더하면 된다. 화면(scene/props/Hubs.tsx), 상호작용(worldState),
 * 소리(audio), NPC가 모두 world/places.ts를 거쳐 이 목록을 본다.
 *
 * 방향 약속: 북쪽 = -z, 동쪽 = +x. heading은 0이면 +z(남쪽), 파이면 -z(북쪽)를 본다.
 */
import {
  EAST,
  NORTH,
  SOUTH,
  WEST,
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
const BONFIRES: BonfirePlace[] = [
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
const STALLS: StallPlace[] = [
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

// ---------------------------------------------------------------- 드럼통 난로, 탁자
const STOVES: { x: number; z: number }[] = [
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
const TABLES: { x: number; z: number; heading: number }[] = [
  { x: -22.6, z: 11.4, heading: EAST },
  // (2) 상가 골목
  { x: 56.5, z: 86.4, heading: EAST },
]

// ---------------------------------------------------------------- 거리 합주 자리
const STAGES: StagePlace[] = [
  // 광장 남쪽 잔디밭의 북쪽 끝. 포장마차와 광장이 있는 북동쪽을 본다
  makeStage(-35, 31, Math.atan2(0.66, -0.75), 'arc'),
  // (7) 청계천 물가: 축대를 등지고 물을 본다
  makeStage(70, 142.8, SOUTH, 'row'),
  // 넓힌 맵: 남동쪽 큰 광장 / 남쪽 광장 (자리는 걷는 구역 지도로 둘레가 트였는지 확인해서 골랐다)
  makeStage(268, 300, -2.32, 'arc'),
  makeStage(-230, 326.5, 0.06, 'arc'),
]

// ---------------------------------------------------------------- 벤치
const BENCHES: BenchPlace[] = [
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
const HUB_DECOR: { name: string; x: number; z: number; scale?: number }[] = [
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

// ---------------------------------------------------------------- 선물 상자, 포토존, 자전거 대여소
/**
 * 선물 상자: 열면 행운을 빌거나 연말을 응원하는 편지가 한 장 나온다 (글은 world/letters.ts).
 * 눈에 띄는 자리에 하나씩 둔다.
 */
const GIFT_BOXES: { x: number; z: number }[] = [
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

/** 포토존. 종류는 world/placeTypes.ts의 PhotoZonePlace에 적혀 있다 */
const PHOTO_ZONES: PhotoZonePlace[] = [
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

/** 자전거 대여소. heading은 세워 둔 자전거의 앞바퀴가 향하는 방향 */
const BIKE_RACKS: BikeRackPlace[] = [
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
  // 빛 축제: 청계천 물 위에 서쪽(상류)에서 동쪽(하류)으로. z는 그 자리 물길의 가운데(걷는 구역 지도로 쟀다)
  lightFestival: {
    sculptures: [
      { shape: 'star', x: -245, z: 161.5 },
      { shape: 'moon', x: -200, z: 158.2 },
      { shape: 'snowflake', x: -155, z: 155.5 },
      { shape: 'deer', x: -110, z: 153.8 },
      { shape: 'gift', x: -20, z: 154.5 },
      { shape: 'lantern', x: 25, z: 154 },
      { shape: 'star', x: 70, z: 153.8 },
      { shape: 'moon', x: 115, z: 153 },
      { shape: 'snowflake', x: 160, z: 152.5 },
      { shape: 'deer', x: 205, z: 152.5 },
      { shape: 'gift', x: 250, z: 151.8 },
      { shape: 'lantern', x: 295, z: 152 },
    ],
    tunnel: { x0: 40, x1: 70, z: 143.8 },
  },
  snowGlobe: { x: 196, z: 161 },
}
