# 여의도 한강공원 맵의 거점 배치를 만든다: 바라는 자리를 적으면 가장 가까운 트인 자리로 옮겨 places.ts를 쓴다.
import sys, math, json
sys.path.insert(0, sys.argv[0].rsplit("/", 1)[0])
from placelib import Walk
build, out_ts, out_json = sys.argv[1:4]
W = Walk(build)
PI = math.pi
def f(v): return ("%.2f" % v).rstrip("0").rstrip(".")
def toward(x, z, tx, tz): return math.atan2(tx - x, tz - z)

# 버스 정류장(맵 묶음의 busStop과 같아야 한다): 버스, 대기소, 문 앞 자리를 먼저 비워 둔다
BUS = (158.2, -2.0)
W.used += [(BUS[0] - 4.4, BUS[1], 7.5, "bus-stop")]

trees, fires, stalls, stoves, tables, stages, benches, decor, gifts, zones, racks = [], [], [], [], [], [], [], [], [], [], []
notes = {}

# ---- 큰 트리 [이름, x, z, 높이, 설명]
for name, x, z, h, note in [
    ("tree-0", 0, -58, 14, "물빛광장의 북쪽 끝. 들어오면 강을 등지고 보인다"),
    ("tree-1", -250, -5, 13, "서쪽 잔디밭 한가운데"),
    ("tree-2", -467, 20, 12, "유람선 터미널 앞 광장"),
    ("tree-3", 493.5, -82.5, 14, "동쪽 잔디밭 한가운데"),
    ("tree-4", 643, -65, 11, "동쪽 끝의 둥근 길 한가운데"),
    ("tree-5", -640, 25, 11, "서쪽 끝, 물 위의 무대 앞 잔디밭"),
]:
    px, pz = W.snap(name, x, z, 1.6 + h * 0.27)
    trees.append((px, pz, h, note))

# ---- 모닥불 [이름, x, z, 눈사람이 있는지, 설명]
for i, (x, z, snowman, note) in enumerate([
    (-48, 8, True, "처음 들어오는 광장의 서쪽 잔디밭"),
    (78, -80.5, False, "강가 산책로"),
    (-405, -15, True, "유람선 터미널 동쪽"),
    (560, -88, True, "동쪽 잔디밭"),
    (-690, 45, True, "서쪽 끝 잔디밭"),
    (680, -20, False, "동쪽 끝의 둥근 길 어귀"),
    (-150, -34, False, "서쪽 잔디밭의 강 쪽"),
]):
    px, pz = W.snap("bonfire-%d" % i, x, z, 5.0)
    fires.append((px, pz, (round(px - 3.1, 2), round(pz - 1.7, 2)) if snowman else None, note))
    benches.append((px, round(pz - 2.7, 2), 0.0, "wood", "bonfire-%d" % i))
    benches.append((px, round(pz + 2.7, 2), PI, "wood", "bonfire-%d" % i))

# ---- 포장마차 줄 [가운데 x, z, 손님 쪽 방향, 대수, 탁자를 놓을지, 설명]. 줄은 방향과 직각으로 4.5m씩 벌린다
for g, (x, z, heading, count, table, note) in enumerate([
    (39.5, 32.5, -PI / 2, 3, True, "물빛광장의 동쪽, 광장을 보고 선 줄"),
    (124, -56, PI, 3, True, "강가 산책로 위쪽, 강을 보고 선 줄"),
    (-420, 55, -PI / 2, 2, True, "유람선 터미널 광장의 동쪽"),
    (506, -104, 0.0, 3, False, "동쪽 잔디밭의 강 쪽, 잔디밭을 보고 선 줄"),
    (-604.5, 20, PI, 2, False, "물 위의 무대 앞"),
    (130, 20, PI / 2, 2, False, "버스 정류장 가는 길목"),
]):
    px, pz = W.snap("stalls-%d" % g, x, z, 3.0 + count * 2.3, reach=45.0)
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
    (-2, 30, PI, "arc", "물빛광장의 남쪽. 강 쪽에서 오는 사람을 본다"),
    (-560, -22, 0.0, "arc", "물 위의 무대 앞 강가. 강을 등지고 잔디밭을 본다"),
    (600, -105, toward(600, -105, 643, -65), "arc", "동쪽 끝의 강 쪽. 둥근 길의 트리를 본다"),
]):
    px, pz = W.snap("stage-%d" % i, x, z, 6.5)
    stages.append((px, pz, heading, layout, note))
    bx, bz = px + math.sin(heading) * 7.5, pz + math.cos(heading) * 7.5
    benches.append((round(bx, 2), round(bz, 2), heading + PI, "kenney", "stage-%d" % i))

# ---- 포토존 [종류, x, z, 방향, 설명]
for i, (kind, x, z, heading, note) in enumerate([
    ("moon", -42, -66, PI / 4, "물빛광장 서쪽의 강가: 달 뒤로 한강이 보인다"),
    ("wreath", 40, -50, PI / 4, "물빛광장 동쪽: 리스 속에 마포대교가 들어온다"),
    ("tunnel", -140, 25, toward(0, 0, 1, 0), "서쪽 잔디밭을 가로지르는 빛 터널"),
    ("moon", -500, -38, PI / 4, "유람선 터미널 서쪽의 강가"),
    ("tunnel", 360, -80, toward(0, 0, 1, 0), "주차장 북쪽 길의 빛 터널. 동쪽 잔디밭으로 이어진다"),
    ("wreath", 250, -92, -PI / 4, "마포대교 밑의 강가: 리스 속에 강과 다리가 들어온다"),
    ("moon", 690, -85, PI / 4, "동쪽 끝의 둥근 길"),
    ("wreath", -720, 10, PI / 4, "서강대교 앞의 강가"),
]):
    px, pz = W.snap("photo-%d" % i, x, z, 7.5 if kind == "tunnel" else 4.5)
    zones.append((kind, px, pz, heading, note))

# ---- 자전거 대여소 [x, z, 앞바퀴 방향, 설명]
for i, (x, z, heading, note) in enumerate([
    (-30, 52, PI / 2, "물빛광장 남쪽, 자전거 길 옆"),
    (140, 45, PI / 2, "주차장 남쪽, 자전거 길 옆"),
    (-400, 85, PI / 2, "유람선 터미널 광장의 남쪽"),
    (350, 30, PI / 2, "동쪽 잔디밭 어귀"),
    (-700, 70, PI / 2, "서쪽 끝"),
    (640, 5, PI / 2, "동쪽 끝의 둥근 길 어귀"),
    (-200, 60, PI / 2, "서쪽 잔디밭의 남쪽"),
]):
    px, pz = W.snap("bikes-%d" % i, x, z, 3.2)
    racks.append((px, pz, heading, note))

# ---- 쉬는 자리: 벤치 하나(또는 마주 보는 둘)와 등불 [x, z, 보는 방향, 마주 보는지, 설명]
for i, (x, z, heading, pair, note) in enumerate([
    (-90, -62, PI, False, "서쪽 강가: 강을 본다"),
    (170, -88, PI, False, "마포대교 서쪽의 강가: 강을 본다"),
    (-310, -52, PI, False, "서쪽 잔디밭의 강가: 강을 본다"),
    (-545, 30, toward(-545, 30, -620, -60), False, "물 위의 무대를 보는 자리"),
    (340, -105, PI, False, "동쪽 강가: 강을 본다"),
    (528.5, -127.5, PI, False, "동쪽 끝의 강가: 강을 본다"),
    (-120, -10, PI / 2, True, "서쪽 잔디밭"),
    (95, -15, PI / 2, True, "동쪽 잔디밭"),
    (-350, 30, PI / 2, True, "터미널 동쪽 잔디밭"),
    (-760, 30, PI / 2, False, "서강대교 밑: 공원을 본다"),
    (480, 0, PI, True, "동쪽 잔디밭의 남쪽"),
]):
    hub = "rest-%d" % i
    px, pz = W.snap(hub, x, z, 2.2 if not pair else 3.4, reach=14.0)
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
    ("modelTree", 28, 12, None), ("modelScene", -28, -30, None), ("modelTree", 90, 40, None), ("modelScene", 200, -70, None),
    ("modelTree", -180, 45, None), ("modelScene", -230, -45, None), ("modelTree", -330, -20, None), ("modelTree", -440, -45, None),
    ("modelScene", -520, 60, None), ("modelTree", -610, 55, None), ("modelTree", -740, 60, None), ("modelScene", 300, -80, None),
    ("modelTree", 400, -100, None), ("modelTree", 505, -20, None), ("modelScene", 660, -20, None), ("modelTree", 620, -110, None),
    ("treeDecoratedSnow", -22, -80, 0.9), ("treeDecorated", 24, -82, 0.85), ("modelTree", 150, -50, None),
]:
    px, pz = W.snap("decor-" + name, x, z, 1.4 if scale else 2.2, reach=12.0)
    decor.append((name, px, pz, scale))

# ---- 선물 상자: 거점 가까이의 눈에 띄는 자리
for i, (x, z, note) in enumerate([
    (8, -20, "처음 들어오는 광장, 큰 트리로 가는 길"), (-60, -70, "초승달 포토존 옆의 강가"), (60, 10, "광장 동쪽의 포장마차 옆"),
    (110, -90, "강가의 탁자들 사이"), (230, -40, "마포대교 밑"), (-240, 10, "서쪽 잔디밭의 큰 트리 옆"),
    (-160, -50, "서쪽 강가의 모닥불 옆"), (-460, 40, "유람선 터미널 앞 광장"), (-470, -45, "유람선 터미널 앞 강가"),
    (-585, -10, "물 위의 무대 앞"), (-680, 30, "서쪽 끝의 모닥불 옆"), (-770, 10, "서강대교 밑"),
    (495, -72, "동쪽 잔디밭의 큰 트리 옆"), (530, -110, "동쪽 강가"), (650, -50, "동쪽 끝의 둥근 길"), (150, 30, "버스 정류장 가는 길"),
]):
    px, pz = W.snap("gift-%d" % i, x, z, 1.5, reach=22.0)
    gifts.append((px, pz, note))

# ---------------------------------------------------------------- places.ts 쓰기
L = []
A = L.append
A("""/**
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
