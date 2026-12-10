# 반포 맵의 거점 배치를 만든다: 바라는 자리를 적으면 가장 가까운 트인 자리로 옮겨 places.ts를 쓴다.
import sys, math, json
sys.path.insert(0, sys.argv[0].rsplit("/", 1)[0])
from placelib import Walk
build, out_ts, out_json = sys.argv[1:4]
W = Walk(build)
PI = math.pi
def f(v): return ("%.2f" % v).rstrip("0").rstrip(".")
def toward(x, z, tx, tz): return math.atan2(tx - x, tz - z)

# 버스 정류장(맵 묶음의 busStop과 같아야 한다): 버스, 대기소, 문 앞 자리를 먼저 비워 둔다
BUS = (35.0, 89.9)
W.used += [(BUS[0], BUS[1] - 4.4, 7.5, "bus-stop")]

trees, fires, stalls, stoves, tables, stages, benches, decor, gifts, zones, racks = [], [], [], [], [], [], [], [], [], [], []
notes = {}

# ---- 큰 트리 [이름, x, z, 높이, 설명]
for name, x, z, h, note in [
    ("tree-0", -5, -34, 14, "강가의 낮은 단. 들어오면 세빛섬 앞에 보인다"),
    ("tree-1", 270, -92, 15, "동쪽 잔디밭 한가운데"),
    ("tree-2", -190, 152, 12, "남서쪽 강변 공원"),
    ("tree-3", 402, -196, 10, "북동쪽 강변 길의 끝"),
]:
    px, pz = W.snap(name, x, z, 1.6 + h * 0.27)
    trees.append((px, pz, h, note))

# ---- 모닥불 [이름, x, z, 눈사람이 있는지, 설명]
for i, (x, z, snowman, note) in enumerate([
    (-12, 22, True, "처음 들어오는 광장"),
    (150, 4, True, "반포대교 동쪽 광장"),
    (300, -55, False, "동쪽 잔디밭의 남쪽"),
    (-160, 122, True, "남서쪽 강변 공원"),
    (196, -152, False, "강가의 둥근 단"),
]):
    px, pz = W.snap("bonfire-%d" % i, x, z, 5.0)
    fires.append((px, pz, (round(px - 3.1, 2), round(pz - 1.7, 2)) if snowman else None, note))
    benches.append((px, round(pz - 2.7, 2), 0.0, "wood", "bonfire-%d" % i))
    benches.append((px, round(pz + 2.7, 2), PI, "wood", "bonfire-%d" % i))

# ---- 포장마차 줄 [가운데 x, z, 손님 쪽 방향, 대수, 탁자를 놓을지, 설명]. 줄은 방향과 직각으로 4.5m씩 벌린다
for g, (x, z, heading, count, table, note) in enumerate([
    (-18, 74, PI, 3, True, "광장 남쪽, 버스 정류장 가는 길목"),
    (72, -92, 0.0, 3, True, "반포대교 밑의 북쪽 끝"),
    (318, -118, PI / 2, 2, False, "동쪽 잔디밭의 작은 건물 옆"),
    (-222, 192, -PI / 4, 2, False, "남서쪽 강변 공원"),
]):
    px, pz = W.snap("stalls-%d" % g, x, z, 3.0 + count * 2.3)
    sx, sz = math.cos(heading), -math.sin(heading)          # 줄이 늘어선 방향
    for k in range(count):
        o = (k - (count - 1) / 2) * 4.5
        stalls.append((round(px + sx * o, 2), round(pz + sz * o, 2), heading, "bungeoppang" if (k + g) % 2 == 0 else "eomuk", g, note if k == 0 else None))
    o = (count - 1) / 2 * 4.5 + 3.7
    stoves.append((round(px + sx * o + math.sin(heading) * 0.6, 2), round(pz + sz * o + math.cos(heading) * 0.6, 2)))
    if table:
        tables.append((round(px + math.sin(heading) * 5.2, 2), round(pz + math.cos(heading) * 5.2, 2), heading + PI / 2))

# ---- 거리 합주 자리 [x, z, 관객 쪽 방향, 모양, 설명]
for i, (x, z, heading, layout, note) in enumerate([
    (54, -6, toward(54, -6, 0, 30), "arc", "달빛광장 한가운데. 처음 들어오는 쪽을 본다"),
    (168, -168, toward(168, -168, 230, -110), "arc", "강가의 둥근 단. 강을 등지고 잔디밭을 본다"),
]):
    px, pz = W.snap("stage-%d" % i, x, z, 6.5)
    stages.append((px, pz, heading, layout, note))
    bx, bz = px + math.sin(heading) * 7.5, pz + math.cos(heading) * 7.5
    benches.append((round(bx, 2), round(bz, 2), heading + PI, "kenney", "stage-%d" % i))

# ---- 포토존 [종류, x, z, 방향, 설명]
for i, (kind, x, z, heading, note) in enumerate([
    ("moon", -54, -4, PI / 4, "강가의 낮은 단: 달 뒤로 세빛섬이 보인다"),
    ("wreath", 36, -72, PI / 4, "솔빛섬으로 건너가는 다리 앞: 리스 속에 섬이 들어온다"),
    ("tunnel", 222, -108, toward(0, 0, 2, -1), "동쪽 잔디밭을 가로지르는 빛 터널"),
    ("moon", 356, -128, toward(356, -128, 300, -90), "동쪽 잔디밭의 끝: 트리 쪽을 본다"),
    ("tunnel", -236, 208, toward(0, 0, -1, 1), "남서쪽 강변 길을 따라 놓은 빛 터널"),
    ("wreath", -118, 78, PI / 4, "강가: 리스 속에 강과 세빛섬이 들어온다"),
]):
    px, pz = W.snap("photo-%d" % i, x, z, 7.5 if kind == "tunnel" else 4.5)
    zones.append((kind, px, pz, heading, note))

# ---- 자전거 대여소 [x, z, 앞바퀴 방향, 설명]
for i, (x, z, heading, note) in enumerate([
    (10, -12, PI * 5 / 4, "처음 들어오는 광장"),
    (140, -52, 0.6, "반포대교 밑"),
    (248, -38, -0.8, "동쪽 잔디밭 어귀"),
    (-140, 96, 0.9, "남서쪽 강변 공원 어귀"),
    (384, -156, 2.2, "북동쪽 강변"),
    (-258, 222, -0.9, "남서쪽 끝"),
]):
    px, pz = W.snap("bikes-%d" % i, x, z, 3.2)
    racks.append((px, pz, heading, note))

# ---- 쉬는 자리: 벤치 하나(또는 마주 보는 둘)와 등불 [x, z, 보는 방향, 마주 보는지, 설명]
for i, (x, z, heading, pair, note) in enumerate([
    (-99.5, -18.5, toward(-99.5, -18.5, -60, -60), False, "가빛섬으로 건너가는 다리의 둥근 쉼터: 강을 본다"),
    (-15, -97.5, toward(-15, -97.5, -40, -40), False, "솔빛섬으로 건너가는 다리의 둥근 쉼터: 세빛섬을 본다"),
    (-33, -17, toward(-33, -17, -100, -80), False, "강가의 낮은 단 끝: 세빛섬을 본다"),
    (300, -142, 0.0, True, "동쪽 잔디밭의 북쪽"),
    (430, -222, toward(430, -222, 380, -260), False, "북동쪽 강변 길: 강을 본다"),
    (-204, 134, toward(-204, 134, -260, 80), False, "남서쪽 강변: 강을 본다"),
    (-276, 226, toward(-276, 226, -330, 170), False, "남서쪽 끝의 강변: 강을 본다"),
    (96, -40, PI / 2, True, "달빛광장의 동쪽"),
    (214, -24, toward(214, -24, 150, 4), False, "반포대교 동쪽 광장"),
]):
    hub = "rest-%d" % i
    px, pz = W.snap(hub, x, z, 2.2 if not pair else 3.4, reach=12.0)
    if pair:
        dx, dz = math.sin(heading) * 2.6, math.cos(heading) * 2.6
        benches.append((round(px - dx, 2), round(pz - dz, 2), heading, "kenney", hub))
        benches.append((round(px + dx, 2), round(pz + dz, 2), heading + PI, "kenney", hub))
        decor.append(("lantern", px, pz, None))
    else:
        benches.append((px, pz, heading, "kenney", hub))
        decor.append(("lantern", round(px + math.cos(heading) * 1.8, 2), round(pz - math.sin(heading) * 1.8, 2), None))
    notes[hub] = note

# ---- 트리를 바라보는 벤치
for i, (tx, tz, h, _) in enumerate(trees):
    r = 1.6 + h * 0.27 + 3.0
    for a in ((0.6, 2.2) if i < 2 else (1.2,)):
        bx, bz = tx + math.sin(a) * r, tz + math.cos(a) * r
        bx, bz = W.snap("tree-bench-%d" % i, bx, bz, 1.2, reach=8.0)
        benches.append((bx, bz, toward(bx, bz, tx, tz), "kenney", "tree-%d" % i))

# ---- 길목의 장식(작은 트리와 트리+선물 세트)
for name, x, z, scale in [
    ("modelTree", 24, 40, None), ("modelScene", -40, 52, None), ("modelTree", 100, -62, None), ("modelScene", 176, -22, None),
    ("modelTree", 232, -70, None), ("modelScene", 330, -80, None), ("modelTree", 372, -176, None), ("modelTree", 150, -128, None),
    ("modelTree", -96, 60, None), ("modelScene", -176, 168, None), ("modelTree", -252, 240, None), ("modelTree", -128, 132, None),
    ("treeDecoratedSnow", -86, 4, 0.9), ("treeDecorated", 4, -89, 0.85), ("modelTree", 60, 40, None),
]:
    px, pz = W.snap("decor-" + name, x, z, 1.4 if scale else 2.2, reach=10.0)
    decor.append((name, px, pz, scale))

# ---- 선물 상자: 거점 가까이의 눈에 띄는 자리
for i, (x, z, note) in enumerate([
    (-6, -14, "처음 들어오는 광장, 큰 트리로 가는 길목"), (-66, 12, "가빛섬으로 건너가는 다리 앞"), (-118, -14, "가빛섬의 갑판 어귀"),
    (-24, -100, "솔빛섬의 갑판 어귀"), (84, -84, "반포대교 밑의 포장마차 옆"), (158, -6, "반포대교 동쪽 모닥불 옆"),
    (204, -146, "강가의 둥근 단"), (280, -100, "동쪽 잔디밭의 큰 트리 옆"), (396, -186, "북동쪽 강변 길의 트리 옆"),
    (-152, 116, "남서쪽 모닥불 옆"), (-198, 160, "남서쪽 큰 트리 옆"), (-270, 236, "남서쪽 끝"),
]):
    px, pz = W.snap("gift-%d" % i, x, z, 1.5, reach=22.0)
    gifts.append((px, pz, note))

# ---------------------------------------------------------------- places.ts 쓰기
L = []
A = L.append
A("""/**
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
""")
A("// ---------------------------------------------------------------- 큰 트리\nconst BIG_TREES: BigTreePlace[] = [")
for x, z, h, note in trees: A("  // %s\n  { x: %s, z: %s, height: %d }," % (note, f(x), f(z), h))
A("]\n\n// ---------------------------------------------------------------- 모닥불\nconst BONFIRES: BonfirePlace[] = [")
for x, z, snow, note in fires:
    A("  // %s\n  { x: %s, z: %s%s }," % (note, f(x), f(z), ", snowman: { x: %s, z: %s }" % (f(snow[0]), f(snow[1])) if snow else ""))
A("]\n\n// ---------------------------------------------------------------- 포장마차\nconst STALLS: StallPlace[] = [")
for x, z, h, food, g, note in stalls:
    if note: A("  // %s" % note)
    A("  { x: %s, z: %s, heading: %s, food: '%s', group: %d }," % (f(x), f(z), f(h), food, g))
A("]\n\n// ---------------------------------------------------------------- 드럼통 난로, 탁자\nconst STOVES: { x: number; z: number }[] = [")
for x, z in stoves: A("  { x: %s, z: %s }," % (f(x), f(z)))
A("]\n\n/** 포장마차 앞의 나무 탁자. heading은 긴 변과 직각인 방향 */\nconst TABLES: { x: number; z: number; heading: number }[] = [")
for x, z, h in tables: A("  { x: %s, z: %s, heading: %s }," % (f(x), f(z), f(h)))
A("]\n\n// ---------------------------------------------------------------- 거리 합주 자리\nconst STAGES: StagePlace[] = [")
for x, z, h, layout, note in stages: A("  // %s\n  makeStage(%s, %s, %s, '%s')," % (note, f(x), f(z), f(h), layout))
A("]\n\n// ---------------------------------------------------------------- 벤치\nconst BENCHES: BenchPlace[] = [")
last = None
for x, z, h, model, hub in benches:
    if hub != last and hub in notes: A("  // %s" % notes[hub])
    last = hub
    A("  { x: %s, z: %s, heading: %s, model: '%s', hub: '%s' }," % (f(x), f(z), f(h), model, hub))
A("]\n\n// ---------------------------------------------------------------- 거점에 딸린 장식\nconst HUB_DECOR: { name: string; x: number; z: number; scale?: number }[] = [")
for name, x, z, scale in decor: A("  { name: '%s', x: %s, z: %s%s }," % (name, f(x), f(z), ", scale: %s" % f(scale) if scale else ""))
A("]\n\n// ---------------------------------------------------------------- 선물 상자, 포토존, 자전거 대여소\nconst GIFT_BOXES: { x: number; z: number }[] = [")
for x, z, note in gifts: A("  // %s\n  { x: %s, z: %s }," % (note, f(x), f(z)))
A("]\n\nconst PHOTO_ZONES: PhotoZonePlace[] = [")
for kind, x, z, h, note in zones: A("  // %s\n  { kind: '%s', x: %s, z: %s, heading: %s }," % (note, kind, f(x), f(z), f(h)))
A("]\n\n/** 자전거 대여소. heading은 세워 둔 자전거의 앞바퀴가 향하는 방향 */\nconst BIKE_RACKS: BikeRackPlace[] = [")
for x, z, h, note in racks: A("  // %s\n  { x: %s, z: %s, heading: %s }," % (note, f(x), f(z), f(h)))
A("""]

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
}""")
open(out_ts, "w", encoding="utf-8").write("\n".join(L) + "\n")
marks = ([("T%d" % i, t[0], t[1]) for i, t in enumerate(trees)] + [("F%d" % i, t[0], t[1]) for i, t in enumerate(fires)]
         + [("S", t[0], t[1]) for t in stalls] + [("M%d" % i, t[0], t[1]) for i, t in enumerate(stages)]
         + [("P%d" % i, t[1], t[2]) for i, t in enumerate(zones)] + [("B%d" % i, t[0], t[1]) for i, t in enumerate(racks)]
         + [("g", t[0], t[1]) for t in gifts] + [("b", t[0], t[1]) for t in benches] + [("d", t[1], t[2]) for t in decor] + [("BUS", BUS[0], BUS[1])])
json.dump(marks, open(out_json, "w"))
print("trees %d fires %d stalls %d stages %d benches %d decor %d gifts %d zones %d racks %d" % (len(trees), len(fires), len(stalls), len(stages), len(benches), len(decor), len(gifts), len(zones), len(racks)))
print("heights:", [(n, round(W.height(x, z), 2)) for n, x, z in marks if n[0] in "TFMP"])
