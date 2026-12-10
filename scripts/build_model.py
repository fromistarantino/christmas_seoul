# -*- coding: utf-8 -*-
"""
웹용 모델 만들기 (4차: 구역별로 나눠 만들기).

skp_export.py가 뽑은 묶음(export.json, geometry.npz, textures/)을 읽어서
걷는 구역 주변만 남기고, 멀수록 가볍게 줄여 glTF 파일로 만든다.

  python scripts/build_model.py <묶음 폴더> <훑어보기 폴더> <작업 폴더>

걷는 구역이 넓어지면서 모델을 여러 파일로 나눈다. 사이트는 지금 있는 구역의 정밀한 파일만 받아 쓴다.
  base        늘 받는 바탕: 흥인지문, 먼 곳, 그리고 각 구역의 '가벼운 판'
  district-A  흥인지문 광장과 가게 길의 정밀한 판
  district-B  상가 골목
  district-S1 청계천 서쪽 (오간수교 쪽)
  district-S2 청계천 동쪽 (걷는 다리 쪽)

만드는 것(작업 폴더 안):
  <이름>/scene.gltf, scene.bin, tex/   아직 압축하지 않은 모델 (뒤에 gltf-transform으로 압축한다)
  walk.json, walk.png                  걸을 수 있는 구역의 격자 지도와 바닥 높이, 계단·횡단보도·구역의 자리
  walk-mask.bin                        방 서버가 위치를 검사할 때 쓰는 작은 지도
  trees.json                           나무 자리 (코드로 만든 나무를 세울 곳)
  lights.json                          가로등 불빛 자리
  build_report.json                    무엇을 얼마나 남겼는지

필요한 것: numpy, pillow, scipy, meshoptimizer
"""
import json
import os
import struct
import sys
import time

import meshoptimizer
import numpy as np
from PIL import Image
from scipy import ndimage

DATA_DIR, SCAN_DIR, WORK_DIR = sys.argv[1], sys.argv[2], sys.argv[3]
# 넷째 값: 맵의 이름표. scripts/map_settings/<이름표>.py 에 그 맵의 설정이 있다. 적지 않으면 첫 맵이다.
MAP_NAME = sys.argv[4] if len(sys.argv) > 4 else "dongdaemun"

# ---------------------------------------------------------------- 설정 (모든 맵에 공통인 기본값)
# 맵마다 다른 값(원점, 걷는 구역, 층 이름, 손으로 정한 도형)은 scripts/map_settings/<이름표>.py 에 적는다.
# 그 파일에 같은 이름으로 적으면 아래의 기본값을 덮어쓴다.

# 세계의 원점. skp 좌표(m)의 이 점이 웹에서 (0, 0, 0)이 된다. (맵마다 정한다)
ORIGIN = (0.0, 0.0, 0.0)

# 걷는 곳에서의 거리(m)로 나눈 구간. 다섯째 'lo'는 가까운 것들의 가벼운 판이다(그 구역에서 멀리 있을 때 보인다).
NEAR_M, MID_M = 40.0, 120.0
GROUPS = ("gate", "near", "mid", "far", "lo")

# 걷는 구역을 감싸는 네모 (skp 좌표, m): [서쪽, 동쪽, 남쪽, 북쪽]. 격자 지도가 이 범위를 덮는다. (맵마다 정한다)
WALK_ZONE = [0.0, 100.0, 0.0, 100.0]
# 에셋의 땅 전체를 감싸는 네모 [서, 동, 남, 북]. 모델 밑에 까는 눈밭 판과 물이 이 범위를 덮는다. None이면 WALK_ZONE과 같다.
LAND = None
# True면 WALK_ZONE 밖의 바닥은 걷는 곳으로 치지 않는다(에셋이 걷는 구역보다 훨씬 넓을 때)
CLIP_TO_ZONE = False
# 걷는 바닥의 높이 범위(웹 좌표의 y, m) [아래, 위]. 훑어보기 지도에서 이 범위 밖의 바닥은 걷는 곳으로 치지 않는다.
# None이면 가리지 않는다(땅이 모두 한 높이인 맵)
WALK_Y_BAND = None

# ---- 걷는 곳을 자동으로 찾는 규칙 (훑어보기 지도) ----
# 차도가 아닌 바닥(보도, 광장, 공원)은 걷는 곳이다. 차도는 아래 두 경우만 걷는다.
#  - 횡단보도: 흰 줄무늬(WHITE_PAINTS)가 촘촘히 칠해진 자리를 찾는다.
#  - 골목: 너비가 ALLEY_WIDTH_M보다 좁은 아스팔트 길 (0이면 골목을 찾지 않는다)
ROAD_MATERIALS = []     # 차도의 아스팔트 (재질 이름들)
WHITE_PAINTS = []       # 횡단보도의 흰 칠 (재질 이름들)
ALLEY_WIDTH_M = 7.0
# 에셋의 땅이 끝나는 가장자리에서 이만큼(m) 안쪽까지만 걷는다
EDGE_MARGIN_M = 5.0
# 언덕: 훑어보기 지도의 바닥이 이 높이(m)보다 높은 곳은 '가장 위의 땅'을 바닥으로 본다
HILL_ABOVE_M = 0.8
# 언덕 규칙을 쓰는 네모들 [서, 동, 남, 북] (skp 좌표). 다른 곳에서 쓰면 낮은 건물의 지붕이 바닥으로 읽힌다
HILL_ZONES = []
# 구역 한 칸의 크기(m). 모델의 정밀한 판을 이 크기의 네모마다 한 파일로 나눠 담는다
TILE_M = 150.0

# ---- 걷는 곳을 정하는 도형들 (모두 skp 좌표, m) ----
# 차도이거나 바닥이 안 읽히지만 걸어도 되는 곳 (다각형들)
WALK_ALSO = []
# 걷는 곳은 아니지만, 물체까지의 거리를 잴 때 걷는 곳처럼 치는 곳 (다각형들)
NEAR_ALSO = []
# 횡단보도: 차도를 건너는 자리. 차는 사람이 건너는 동안 이 앞에서 멈춘다. [이름, 네 귀퉁이]
CROSSWALKS = []
# 위로 무언가 지나가지만 바깥인 곳(다리 밑, 아치 밑). 건물 안이나 카메라를 막는 덩어리로 치지 않는다 (다각형들)
OPEN_SKY = []
# 길보다 낮은 곳(물길, 강)의 네모. 이 안에서는 '가장 위에 있는 평평한 면'을 바닥으로 본다. None이면 훑어보기 지도에서만 찾는다
CHANNEL = None
# 훑어보기 지도에서 바닥이 이 높이(skp의 z, m)보다 낮은 곳은 물길이다. 같은 규칙을 쓴다
LOW_BELOW_Z = -2.0
# 물길 안에서 바닥으로 보는 면의 높이 범위(웹 좌표의 y) [아래, 위]
CHANNEL_Y = (-7.3, 0.5)
# 물길 안은 머리 위의 것을 지붕으로 잘못 볼 수 있어서 건물 안으로 치지 않는다. 물 위에 건물이 떠 있는 맵은 False
CHANNEL_NEVER_INDOORS = True
# 바닥이 이 높이(skp의 z)보다 낮으면 물이다. 들어가지 못한다
WATER_BELOW = -6.7
# 물길 밖에서, 이 높이(웹 좌표의 y)보다 낮은 면은 바닥으로 보지 않는다
FLOOR_MIN_Y = -1.0
# 옆 칸과의 높이 차가 이보다 크면(m) 넘어갈 수 없다: 계단은 오르내리고, 축대는 못 넘는다
MAX_STEP = 0.5
# 걷는 칸에 둘러싸인 아주 작은 구멍(바닥 높이가 안 읽힌 칸)을 메운다. 첫 맵은 예전 결과를 지키려고 끈다
FILL_PINHOLES = True
# 모델 밑에 까는 눈밭 판(높이 -0.2m)을 깔지 않을 곳: 훑어보기 지도의 바닥이 이 높이(skp의 z, m)보다 낮은 곳.
# None이면 물길(LOW_BELOW_Z)과 같다. 공원이 층층이 낮아지는 맵에서는 가장 높은 공원 바닥 바로 아래로 정한다
UNDER_BELOW_Z = None
# 카메라가 못 들어가는 '높은 건물': 지붕이 바닥보다 이만큼(m) 넘게 높은 곳
TALL_M = 12.0
# 상징 건물의 자리(skp 좌표)와, 그 둘레에서 높은 건물로 치지 않는 반지름(m). 없으면 None
GATE_SKP = None
TALL_GATE_CLEAR_M = 45.0
# 새로 놓는 계단 (모양은 사이트의 코드가 만든다)
EXTRA_STAIRS = []
# 좁은 문턱이나 말뚝 때문에 막힌 것으로 잘못 읽힌 자리를 열어 준다 [서, 동, 남, 북]
FORCE_OPEN = []
# 텍스처를 크게 담는 구역: 처음 들어오는 자리가 걸친 칸들 (네모 [서, 동, 남, 북]과 겹치는 칸). 없으면 None
HQ_RECT = None

# 입장 위치 (skp 좌표, m). (맵마다 정한다)
SPAWN = (0.0, 0.0)
WALK_CELL = 0.25                # 걷는 구역 격자 한 칸의 크기(m)

# 줄일 때 허용하는 모양의 어긋남(m): 가까울수록 엄격하다
SIMPLIFY_ERROR = {"gate": 0.012, "near": 0.05, "mid": 0.25, "far": 1.5, "lo": 0.4}

# 텍스처의 긴 변 최대 화소: 상징 건물은 크게, 걷는 곳에서 멀수록 작게
TEXTURE_SIZE = {"gate": 1024, "zone": 512, "near": 256, "mid": 128}
# 걷는 곳에서 이 거리(m) 안에 쓰인 재질은 'zone' 크기로, 그다음 거리 안은 'near' 크기로, 나머지는 'mid' 크기로 담는다
TEXTURE_ZONE_M, TEXTURE_NEAR_M = 3.0, 22.0

# 이 넓이(m²)보다 적게 쓰인 재질은 텍스처 없이 단색으로 칠한다(재질 수를 줄이려는 것)
FLAT_BELOW_AREA = {"gate": 0.5, "near": 8.0, "mid": 120.0, "lo": 150.0}

# ---- 에셋의 층(레이어) 이름. 층마다 남기는 규칙이 다르다 (맵마다 정한다) ----
LAYERS_GATE = ()        # 상징 건물: 늘 정밀하게 담는다
LAYERS_BUILDING = ()    # 건물: 가까우면 전부, 멀면 큰 덩어리만
LAYERS_SHOP = ()        # 잘게 나뉜 소품이 아주 많은 층(가게 물건, 차): 길 바로 옆에서도 큰 것만
LAYERS_PROP = ()        # 거리 소품
LAYERS_STREAM = ()      # 잘게 나뉜 구조물(난간, 돌, 다리): 멀수록 큰 것만
LAYER_GROUND = "00. 대지"
LAYERS_PLANT = ()       # 식물: 모델에는 담지 않고, 나무의 자리만 적는다(사이트가 코드로 만든 겨울나무를 세운다)
LAYER_LIGHT = "99. 조명 빛"
# 층이 적히지 않은 물체를 무엇으로 볼지: "building" 또는 "prop"
NO_LAYER_AS = "building"
# 땅 층에 든 것 중 이 크기(m)보다 작은 조각은 거리 소품의 규칙으로 고른다(0이면 땅 층은 모두 남긴다)
GROUND_SMALL_M = 0.0
# 바닥에서 이 높이(m) 넘게 떠 있는 것(다리 위의 난간 등)은 HIGH_MIN_SIZE(m)보다 큰 것만 남긴다. None이면 가리지 않는다
HIGH_ABOVE_M = None
HIGH_MIN_SIZE = 2.0
# 땅과 긴 구조물(다리)의 큰 덩어리를 이 거리(m)까지 남긴다. 강 건너편처럼 멀리까지 보이는 맵에서 늘린다
GROUND_FAR_M = 300.0
STREAM_FAR_M = 220.0
# 건물의 작은 부품을 거리에 따라 솎는 규칙 [(거리 m, 크기 m), ...]: 걷는 곳에서 그 거리보다 먼 건물 부품은 그 크기보다 작으면 뺀다.
# 옥상 설비처럼 작은 부품이 수만 개인 에셋에서 쓴다. 비우면 가리지 않는다
BUILDING_DETAIL = []
# 가까운 건물의 가벼운 판(멀리서 볼 때 쓰는 것)에는 이 크기(m)보다 큰 부품만 넣는다. 0이면 모두 넣는다
LO_BUILDING_MIN_SIZE = 0.0
# 제설한 도로 지도(road.png): 걷는 구역의 둘레에서 이 거리(m)까지의 차도를 담는다
ROAD_MAP_MARGIN_M = 120.0
# 차도 재질이 이보다 넓게(가운데에서 가장자리까지의 거리, m) 깔린 곳은 차도가 아니라 건물 터의 바닥으로 보고 뺀다
ROAD_MAX_HALF_WIDTH_M = 20.0
ROAD_WIDE_MIN_AREA_M2 = 1500.0
# 걷는 곳의 높이를 적을 때의 가장 낮은 높이(m, 사이트 좌표). 이보다 낮은 바닥은 이 높이로 잘리므로,
# 원점보다 7.5m 넘게 낮은 곳을 걷는 맵은 더 낮게 적는다(여의도의 강가 맨 아래 단이 -8.1m다).
HEIGHT_BASE = -7.5
# 가로등에 붙은 '불빛 그림 판'의 재질 이름들. 이 판과, 판에 붙은 가로등 본체(소품 층에서 판의 1m 안에 있는 작은 부품)를
# 모델에서 뺀다: 판은 낮에 반투명한 네모로 보이고, 본체는 삼각형이 수천 개라 가볍게 줄이면 조각만 남는다.
# 대신 그 자리를 lights.json에 [x, 바닥 높이, z, 1]로 적어서 사이트가 제 가로등을 세우게 한다.
LIGHT_MATERIALS = []
# 상징 건물의 지붕도 '건물 안'을 가리는 데 센다(문처럼 밑으로 지나가는 건물이면 False)
GATE_ROOFS_COUNT = False

# ---- 맵의 설정을 읽어 위의 기본값을 덮어쓴다 ----
_settings_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "map_settings", MAP_NAME + ".py")
exec(compile(open(_settings_path, encoding="utf-8").read(), _settings_path, "exec"), globals())
if LAND is None:
    LAND = list(WALK_ZONE)

# 구역(모델을 나눠 담는 단위): 걷는 구역을 TILE_M 크기의 네모로 나눈다. 이름은 "r<줄>c<칸>".
# 네모는 사이트가 '지금 어느 구역에 가까운지' 잴 때 쓴다 [서, 동, 남, 북].
TILE_COLS = int(np.ceil((WALK_ZONE[1] - WALK_ZONE[0]) / TILE_M))
TILE_ROWS = int(np.ceil((WALK_ZONE[3] - WALK_ZONE[2]) / TILE_M))
DISTRICTS = {}
for _r in range(TILE_ROWS):
    for _c in range(TILE_COLS):
        DISTRICTS["r%dc%d" % (_r, _c)] = [[WALK_ZONE[0] + _c * TILE_M, WALK_ZONE[0] + (_c + 1) * TILE_M,
                                           WALK_ZONE[2] + _r * TILE_M, WALK_ZONE[2] + (_r + 1) * TILE_M]]
# 'G'는 상징 건물 자체다. 늘 바탕 파일에 들어 있지만, 멀리 가면 가벼운 판으로 바뀐다.
DISTRICT_NAMES = list(DISTRICTS) + ["G"]
HQ_DISTRICTS = set() if HQ_RECT is None else {
    name for name, ((x0, x1, y0, y1),) in DISTRICTS.items()
    if x0 < HQ_RECT[1] and x1 > HQ_RECT[0] and y0 < HQ_RECT[3] and y1 > HQ_RECT[2]}


def district_of(x, y):
    """물체의 가운데(skp 좌표)가 어느 구역(칸)에 속하는지: DISTRICT_NAMES의 번호"""
    col = np.clip(((x - WALK_ZONE[0]) / TILE_M).astype(int), 0, TILE_COLS - 1)
    row = np.clip(((y - WALK_ZONE[2]) / TILE_M).astype(int), 0, TILE_ROWS - 1)
    return (row * TILE_COLS + col).astype(np.int16)


t_start = time.time()


def log(msg):
    print("[build %4.0fs] %s" % (time.time() - t_start, msg), flush=True)


def srgb_to_linear(c):
    c = np.asarray(c, dtype=np.float64) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_web(points):
    """skp 좌표(z가 위, y가 북) → 웹 좌표(y가 위, -z가 북)"""
    out = np.empty_like(points)
    out[..., 0] = points[..., 0] - ORIGIN[0]
    out[..., 1] = points[..., 2] - ORIGIN[2]
    out[..., 2] = -(points[..., 1] - ORIGIN[1])
    return out


def dir_to_web(vectors):
    out = np.empty_like(vectors)
    out[..., 0] = vectors[..., 0]
    out[..., 1] = vectors[..., 2]
    out[..., 2] = -vectors[..., 1]
    return out


# ---------------------------------------------------------------- 읽기

report = json.load(open(os.path.join(DATA_DIR, "export.json"), encoding="utf-8"))
geo = np.load(os.path.join(DATA_DIR, "geometry.npz"))
materials = report["materials"]
layer_names = report["layers"]
LAYER = {name: i for i, name in enumerate(layer_names)}
ZONE = WALK_ZONE

tri_pos = geo["tri_pos"]
tri_uv = geo["tri_uv"]
tri_slot = geo["tri_slot"]
tri_smooth = geo["tri_smooth"].astype(bool)
mesh_tri_offset = geo["mesh_tri_offset"]
mesh_slot_offset = geo["mesh_slot_offset"]
slot_mat = geo["slot_mat"]
place_mesh = geo["place_mesh"]
place_matrix = geo["place_matrix"].astype(np.float64)
place_mat = geo["place_mat"]
place_layer = geo["place_own_layer"]
place_dist = geo["place_dist"]
place_box = geo["place_box"]


# ---------------------------------------------------------------- 걷는 곳에서의 거리

def polygon_mask(points, x0, y0, cell, width, height):
    """다각형(skp 좌표) 안쪽인 칸을 True로 칠한 격자를 만든다. 격자의 [행, 열] = [y, x]."""
    from PIL import ImageDraw
    canvas = Image.new("1", (width, height), 0)
    ImageDraw.Draw(canvas).polygon([((x - x0) / cell, (y - y0) / cell) for x, y in points], fill=1)
    return np.array(canvas, dtype=bool)


def load_scan():
    """
    훑어보기 지도에서 걷는 곳의 대강의 모양을 찾는다.
    돌려주는 것: 격자 정보, 걸어도 되는 칸, 횡단보도 목록, 물길(길보다 낮은 바닥)인 칸, 언덕의 바닥 높이
    """
    scan = json.load(open(os.path.join(SCAN_DIR, "scan.json"), encoding="utf-8"))
    grid = scan["grid"]
    cell = grid["cell"]
    data = np.load(os.path.join(SCAN_DIR, "scan.npz"))
    names = [m["name"] for m in scan["materials"]]
    walk_z, walk_mat = data["walk_z"], data["walk_mat"]
    has_floor = walk_z != grid["nodata"]
    floor_z = np.where(has_floor, walk_z, 0).astype(np.float32) / 100.0 + grid["z_base"]
    road = has_floor & np.isin(walk_mat, [names.index(n) for n in ROAD_MATERIALS if n in names])
    white = has_floor & np.isin(walk_mat, [names.index(n) for n in WHITE_PAINTS if n in names])
    floor = has_floor & ~road & ~white
    if WALK_Y_BAND is not None:
        # 높이가 맞는 바닥만 걷는 곳이다(강물, 둑 위의 도로는 뺀다)
        floor &= (floor_z >= ORIGIN[2] + WALK_Y_BAND[0]) & (floor_z <= ORIGIN[2] + WALK_Y_BAND[1])
    floor = ndimage.binary_closing(floor, iterations=1)

    # 에셋의 땅이 있는 범위(빈틈을 메운 것)에서 가장자리를 조금 깎는다
    land = ndimage.binary_fill_holes(ndimage.binary_closing(has_floor, iterations=3))
    inner = ndimage.binary_erosion(land, iterations=int(EDGE_MARGIN_M / cell))

    # 차도: 흰 칠과 점이 안 찍힌 틈을 메워 한 덩어리로 본다
    road_full = ndimage.binary_closing(road | white, iterations=2)
    # 넓은 차도 = 반지름 ALLEY_WIDTH_M/2 인 원이 들어가는 곳. 나머지 좁은 아스팔트는 골목이다.
    alley = np.zeros_like(road_full)
    if ALLEY_WIDTH_M > 0:
        r = int(ALLEY_WIDTH_M / 2 / cell)
        yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
        disk = (xx * xx + yy * yy) <= r * r
        wide = ndimage.binary_dilation(ndimage.binary_erosion(road_full, structure=disk), structure=disk)
        alley = road_full & ~ndimage.binary_dilation(wide, iterations=3)
        alley = ndimage.binary_opening(alley, iterations=2)

    # 횡단보도: 3.5m 창 안에서 흰 칠의 비율이 높은 곳(차선은 가늘어서 비율이 낮다)
    seen = ndimage.uniform_filter(has_floor.astype(np.float32), size=7)
    dens = ndimage.uniform_filter(white.astype(np.float32), size=7) / np.maximum(seen, 0.2)
    core = ndimage.binary_opening(dens > 0.27, iterations=2) & road_full
    labels, count = ndimage.label(ndimage.binary_dilation(core, iterations=2))
    crossings = np.zeros_like(core)
    found = []
    for label in range(1, count + 1):
        ys, xs = np.nonzero(labels == label)
        if len(ys) * cell * cell < 30.0:
            continue
        # 줄무늬 덩어리를 감싸는 기울어진 네모 (주축 분석)
        pts = np.stack([grid["x0"] + (xs + 0.5) * cell, grid["y0"] + (ys + 0.5) * cell], axis=1)
        mid = pts.mean(axis=0)
        _vals, vecs = np.linalg.eigh(np.cov((pts - mid).T))
        along, across = vecs[:, 1], vecs[:, 0]
        a, b = (pts - mid) @ along, (pts - mid) @ across
        if b.max() - b.min() < 3.0 or a.max() - a.min() > 70.0:
            continue
        # 긴 쪽으로 2m씩 늘려 양쪽 보도에 걸치게 한다
        a0, a1, b0, b1 = a.min() - 2.0, a.max() + 2.0, b.min(), b.max()
        corners = [tuple(mid + along * u + across * v) for u, v in ((a0, b0), (a1, b0), (a1, b1), (a0, b1))]
        found.append(corners)
        crossings |= polygon_mask(corners, grid["x0"], grid["y0"], cell, grid["width"], grid["height"])

    allowed = (floor | alley | crossings) & inner
    if CLIP_TO_ZONE:
        ys, xs = np.mgrid[0:grid["height"], 0:grid["width"]]
        sx, sy = grid["x0"] + (xs + 0.5) * cell, grid["y0"] + (ys + 0.5) * cell
        allowed &= (sx >= WALK_ZONE[0]) & (sx <= WALK_ZONE[1]) & (sy >= WALK_ZONE[2]) & (sy <= WALK_ZONE[3])
    # 물길: 길보다 낮은 바닥이 있는 곳(둑, 화단 길, 산책로, 물). 틈을 메우고 조금 넓힌다
    low = ndimage.binary_dilation(ndimage.binary_closing(has_floor & (floor_z < LOW_BELOW_Z), iterations=3), iterations=3)
    # 언덕: 바닥이 높은 곳의 높이(빈 칸은 이웃 값으로 메우고 조금 고르게 한다)
    filled = floor_z.copy()
    for _ in range(4):
        empty = ~has_floor & (filled == 0)
        if not empty.any():
            break
        best = ndimage.maximum_filter(filled, size=3)
        filled[empty] = best[empty]
    hill_z = ndimage.median_filter(filled, size=5)
    under_low = low
    if UNDER_BELOW_Z is not None:
        under_low = ndimage.binary_dilation(ndimage.binary_closing(has_floor & (floor_z < UNDER_BELOW_Z), iterations=3), iterations=3)
    return grid, allowed, found, low & inner, hill_z, floor, under_low


def under_ground_rects(block_m=2.0):
    """
    모델 밑에 까는 눈밭 판의 모양: 에셋의 땅을 감싼 네모에서 물길(길보다 낮은 곳)만 뺀 것을 네모 여러 개로 나눈다.
    모델의 땅에 틈이 있어도 이 판이 받쳐 주고, 물길은 덮지 않아서 물이 보인다. 돌려주는 값은 skp 좌표의 [서, 동, 남, 북].
    """
    cell = SCAN_GRID["cell"]
    step = int(np.ceil(block_m / cell - 1e-6))
    x_lo = int((LAND[0] - SCAN_GRID["x0"]) / cell)
    y_lo = int((LAND[2] - SCAN_GRID["y0"]) / cell)
    nx = int(np.ceil((LAND[1] - LAND[0]) / block_m))
    ny = int(np.ceil((LAND[3] - LAND[2]) / block_m))
    low = ndimage.binary_dilation(SCAN_LOW_ALL, iterations=2)
    cover = np.ones((ny, nx), dtype=bool)
    for by in range(ny):
        for bx in range(nx):
            y0 = max(y_lo + int(round(by * block_m / cell)), 0)
            x0 = max(x_lo + int(round(bx * block_m / cell)), 0)
            if low[y0:y0 + step, x0:x0 + step].any():
                cover[by, bx] = False
    # 줄마다 이어진 토막을 찾고, 위아래 줄에서 같은 토막이 이어지면 하나의 네모로 합친다
    rects, open_runs = [], {}
    for by in range(ny + 1):
        runs = set()
        if by < ny:
            edges = np.flatnonzero(np.diff(np.r_[0, cover[by].astype(np.int8), 0]))
            runs = set(zip(edges[0::2].tolist(), edges[1::2].tolist()))
        for run in list(open_runs):
            if run not in runs:
                start = open_runs.pop(run)
                rects.append([LAND[0] + run[0] * block_m, min(LAND[0] + run[1] * block_m, LAND[1]),
                              LAND[2] + start * block_m, min(LAND[2] + by * block_m, LAND[3])])
        for run in runs:
            open_runs.setdefault(run, by)
    return rects


# 제설한 도로 지도의 값: 가장자리에서의 거리는 -ROAD_RANGE_M ~ +ROAD_RANGE_M 를 1~255에, 높이는 ROAD_Y_BASE부터 ROAD_Y_STEP씩 적는다
ROAD_RANGE_M, ROAD_Y_BASE, ROAD_Y_STEP = 4.0, -10.0, 0.15


def write_road_map():
    """
    차도가 어디인지 적은 작은 그림(road.png, 0.5m 칸, 북쪽이 위)을 만든다. 사이트의 눈 셰이더가 읽어서
    차도와 횡단보도의 눈을 걷어 내고, 차도 가장자리에 밀려난 눈을 그린다.
      빨강 = 차도 가장자리에서의 거리(128이 가장자리, 클수록 차도 안쪽, 작을수록 바깥. 한 단계 = ROAD_RANGE_M / 127 m)
      초록 = 그 차도 바닥의 높이(사이트 좌표의 y = ROAD_Y_BASE + 값 x ROAD_Y_STEP). 차 지붕이나 다리 밑 바닥과 가르는 데 쓴다
    돌려주는 것: walk.json에 적을 정보(차도가 없으면 None).
    """
    scan = json.load(open(os.path.join(SCAN_DIR, "scan.json"), encoding="utf-8"))
    grid = scan["grid"]
    cell = grid["cell"]
    data = np.load(os.path.join(SCAN_DIR, "scan.npz"))
    names = [m["name"] for m in scan["materials"]]
    walk_z, walk_mat = data["walk_z"], data["walk_mat"]
    has_floor = walk_z != grid["nodata"]
    paint = has_floor & np.isin(walk_mat, [names.index(n) for n in list(ROAD_MATERIALS) + list(WHITE_PAINTS) if n in names])
    # 차선과 점이 안 찍힌 틈을 메우고, 작은 조각(200m2 미만)은 버린다. 차도는 길게 이어져 있어서 작은 조각은 차도가 아니다
    road = ndimage.binary_closing(paint, iterations=2)
    labels, count = ndimage.label(road)
    if count:
        sizes = ndimage.sum(road, labels, index=np.arange(1, count + 1)) * cell * cell
        road = np.isin(labels, np.flatnonzero(sizes >= 200.0) + 1)
    # 차도 안의 작은 구멍(다른 색 표시, 맨홀, 서 있는 차 밑)은 차도로 메운다.
    # 건물 크기의 구멍까지 메운 그림에서 '너무 넓은 곳'을 찾아 뺀다: 차도 재질로 깐 건물 터의 바닥이다.
    holes, count = ndimage.label(~road)
    wide_test = road
    if count:
        sizes = ndimage.sum(~road, holes, index=np.arange(1, count + 1)) * cell * cell
        road = road | np.isin(holes, np.flatnonzero(sizes < 60.0) + 1)
        wide_test = road | np.isin(holes, np.flatnonzero(sizes < 1500.0) + 1)
    # 넓은 곳의 속(가장자리에서 ROAD_MAX_HALF_WIDTH_M 넘게 들어간 칸)이 큰 덩어리일 때만 뺀다. 큰 교차로의 한가운데는 속이 작아서 남는다
    core = ndimage.distance_transform_edt(wide_test) * cell > ROAD_MAX_HALF_WIDTH_M
    labels, count = ndimage.label(core)
    if count:
        sizes = ndimage.sum(core, labels, index=np.arange(1, count + 1)) * cell * cell
        core = np.isin(labels, np.flatnonzero(sizes >= ROAD_WIDE_MIN_AREA_M2) + 1)
    if core.any():
        road = road & (ndimage.distance_transform_edt(~core) * cell > ROAD_MAX_HALF_WIDTH_M + 3.0)
        # 빼고 남은 부스러기를 다시 버린다
        labels, count = ndimage.label(road)
        if count:
            sizes = ndimage.sum(road, labels, index=np.arange(1, count + 1)) * cell * cell
            road = np.isin(labels, np.flatnonzero(sizes >= 200.0) + 1)
    # 담는 범위: 걷는 구역의 둘레에서 ROAD_MAP_MARGIN_M 까지 (스캔 범위 안에서)
    ix0 = max(int((ZONE[0] - ROAD_MAP_MARGIN_M - grid["x0"]) / cell), 0)
    ix1 = min(int(np.ceil((ZONE[1] + ROAD_MAP_MARGIN_M - grid["x0"]) / cell)), grid["width"])
    iy0 = max(int((ZONE[2] - ROAD_MAP_MARGIN_M - grid["y0"]) / cell), 0)
    iy1 = min(int(np.ceil((ZONE[3] + ROAD_MAP_MARGIN_M - grid["y0"]) / cell)), grid["height"])
    road = road[iy0:iy1, ix0:ix1]
    if not road.any():
        return None
    floor_y = (np.where(has_floor, walk_z, 0).astype(np.float32) / 100.0 + grid["z_base"] - ORIGIN[2])[iy0:iy1, ix0:ix1]
    inside = ndimage.distance_transform_edt(road) * cell
    outside, nearest = ndimage.distance_transform_edt(~road, return_indices=True)
    outside *= cell
    signed = np.where(road, inside - cell * 0.5, -(outside - cell * 0.5))
    red = np.clip(np.round(128.0 + signed / ROAD_RANGE_M * 127.0), 1, 255).astype(np.uint8)
    # 높이: 차도 칸은 제 높이(바닥이 안 찍힌 칸은 둘레의 가운데값), 바깥 칸은 가장 가까운 차도의 높이
    y = np.where(road & has_floor[iy0:iy1, ix0:ix1], floor_y, np.nan)
    y_filled = ndimage.generic_filter(y, np.nanmedian, size=3, mode="nearest") if np.isnan(y[road]).any() else y
    y = np.where(np.isnan(y), y_filled, y)
    y = np.where(np.isnan(y), 0.0, y)
    y = y[nearest[0], nearest[1]]
    green = np.clip(np.round((y - ROAD_Y_BASE) / ROAD_Y_STEP), 0, 255).astype(np.uint8)
    green[outside > ROAD_RANGE_M + 1.0] = 0
    # 스캔은 남쪽이 첫 줄이고 사이트는 북쪽(-z)이 첫 줄이다
    image = np.stack([red, green, np.zeros_like(red)], axis=-1)[::-1]
    Image.fromarray(np.ascontiguousarray(image), "RGB").save(os.path.join(WORK_DIR, "road.png"), optimize=True)
    return {
        "minX": grid["x0"] + ix0 * cell - ORIGIN[0], "minZ": ORIGIN[1] - (grid["y0"] + iy1 * cell),
        "cell": cell, "width": int(ix1 - ix0), "height": int(iy1 - iy0),
        "range": ROAD_RANGE_M, "heightBase": ROAD_Y_BASE, "heightStep": ROAD_Y_STEP,
        "road_m2": float(road.sum() * cell * cell),
    }


# 다섯째 인자로 road를 주면 도로 지도만 다시 만들고 끝낸다(모델은 그대로 두고 지도만 고칠 때).
# 작업 폴더에 이미 있는 walk.json의 road 항목도 함께 고친다.
if len(sys.argv) > 5 and sys.argv[5] == "road":
    road_meta = write_road_map()
    walk_json = os.path.join(WORK_DIR, "walk.json")
    meta = json.load(open(walk_json, encoding="utf-8"))
    if road_meta is None:
        meta.pop("road", None)
    else:
        meta["road"] = road_meta
    json.dump(meta, open(walk_json, "w"))
    print("road:", road_meta)
    sys.exit(0)


def tall_building_mask(min_x, min_z, width, height):
    """걷는 구역 격자(웹 좌표, [z, x])에서 높은 건물이 선 칸. 지붕이 바닥보다 TALL_M 넘게 높은 곳이다."""
    scan = json.load(open(os.path.join(SCAN_DIR, "scan.json"), encoding="utf-8"))
    grid = scan["grid"]
    data = np.load(os.path.join(SCAN_DIR, "scan.npz"))
    nodata = grid["nodata"]
    top = data["top_z"].astype(np.float32)
    walk_z = data["walk_z"].astype(np.float32)
    low_z = data["low_z"].astype(np.float32)
    base = np.where(walk_z != nodata, walk_z, np.where(low_z != nodata, low_z, np.nan))
    tall_scan = (top != nodata) & np.isfinite(base) & ((top - base) / 100.0 >= TALL_M)
    zz, xx = np.mgrid[0:height, 0:width]
    web_x = min_x + (xx + 0.5) * WALK_CELL
    web_z = min_z + (zz + 0.5) * WALK_CELL
    ix = np.clip(((web_x + ORIGIN[0] - grid["x0"]) / grid["cell"]).astype(int), 0, grid["width"] - 1)
    iy = np.clip(((ORIGIN[1] - web_z - grid["y0"]) / grid["cell"]).astype(int), 0, grid["height"] - 1)
    tall = tall_scan[iy, ix]
    # 구멍을 메우고, 가는 것(가로등, 전봇대)은 뺀다
    tall = ndimage.binary_opening(ndimage.binary_closing(tall, iterations=4), iterations=4)
    # 흥인지문은 덩어리로 치지 않는다(문 둘레에서 카메라가 답답하게 당겨지지 않게)
    if GATE_SKP is None:
        return tall
    gate_x, gate_z = GATE_SKP[0] - ORIGIN[0], ORIGIN[1] - GATE_SKP[1]
    return tall & (np.hypot(web_x - gate_x, web_z - gate_z) > TALL_GATE_CLEAR_M)


def scan_polygon(points):
    return polygon_mask(points, SCAN_GRID["x0"], SCAN_GRID["y0"], SCAN_GRID["cell"], SCAN_GRID["width"], SCAN_GRID["height"])


def _load_scan_grid():
    return json.load(open(os.path.join(SCAN_DIR, "scan.json"), encoding="utf-8"))["grid"]


SCAN_GRID = _load_scan_grid()
SCAN_GRID, SCAN_ALLOWED, AUTO_CROSSWALKS, SCAN_LOW, SCAN_HILL, SCAN_FLOOR, SCAN_LOW_ALL = load_scan()
# 손으로 정한 횡단보도와 겹치는 것은 빼고, 자동으로 찾은 횡단보도에 이름을 붙여 더한다
_manual = np.zeros((SCAN_GRID["height"], SCAN_GRID["width"]), dtype=bool)
for _name, _corners in CROSSWALKS:
    _manual |= polygon_mask(_corners, SCAN_GRID["x0"], SCAN_GRID["y0"], SCAN_GRID["cell"], SCAN_GRID["width"], SCAN_GRID["height"])
_auto_count = 0
for _corners in AUTO_CROSSWALKS:
    _mask = polygon_mask(_corners, SCAN_GRID["x0"], SCAN_GRID["y0"], SCAN_GRID["cell"], SCAN_GRID["width"], SCAN_GRID["height"])
    if (_mask & _manual).sum() > 0.2 * max(_mask.sum(), 1):
        continue
    _auto_count += 1
    CROSSWALKS.append(("auto-%d" % _auto_count, [(float(x), float(y)) for x, y in _corners]))
# 걷는 곳의 대강의 모양(0.5m 칸): 자동으로 찾은 바닥과 골목 + 횡단보도 + 손으로 정한 골목 + 물가 산책로
SCAN_WALK = SCAN_ALLOWED.copy()
for _polygon in list(WALK_ALSO) + list(NEAR_ALSO):
    SCAN_WALK |= scan_polygon(_polygon)
for _name, _corners in CROSSWALKS:
    SCAN_WALK |= scan_polygon(_corners)
_walk_distance = ndimage.distance_transform_edt(~SCAN_WALK) * SCAN_GRID["cell"]


def walk_distance(x, y):
    gx = np.clip(((x - SCAN_GRID["x0"]) / SCAN_GRID["cell"]).astype(int), 0, SCAN_GRID["width"] - 1)
    gy = np.clip(((y - SCAN_GRID["y0"]) / SCAN_GRID["cell"]).astype(int), 0, SCAN_GRID["height"] - 1)
    return _walk_distance[gy, gx]


# 물체마다 '걷는 곳까지의 거리': 상자의 가운데와 네 귀퉁이 중 가장 가까운 값.
# (구역을 감싼 네모에서의 거리 대신 이것을 쓰면, 네모 안이라도 걸을 수 없는 먼 곳은 가볍게 줄어든다)
_cx = 0.5 * (place_box[:, 0] + place_box[:, 3])
_cy = 0.5 * (place_box[:, 1] + place_box[:, 4])
place_dist = walk_distance(_cx, _cy)
for _x in (place_box[:, 0], place_box[:, 3]):
    for _y in (place_box[:, 1], place_box[:, 4]):
        place_dist = np.minimum(place_dist, walk_distance(_x, _y))
# 큰 물체(땅, 긴 건물)는 가운데와 귀퉁이가 모두 멀어도 걷는 곳을 지나갈 수 있다. 상자 위에 점을 촘촘히 찍어 다시 잰다.
_big = np.flatnonzero(np.maximum(place_box[:, 3] - place_box[:, 0], place_box[:, 4] - place_box[:, 1]) > 6.0)
for _fx in np.linspace(0.0, 1.0, 13):
    for _fy in np.linspace(0.0, 1.0, 13):
        _x = place_box[_big, 0] + (place_box[_big, 3] - place_box[_big, 0]) * _fx
        _y = place_box[_big, 1] + (place_box[_big, 4] - place_box[_big, 1]) * _fy
        place_dist[_big] = np.minimum(place_dist[_big], walk_distance(_x, _y))
place_dist = place_dist.astype(np.float32)
place_district = district_of(_cx, _cy)
place_district[np.isin(place_layer, [LAYER[n] for n in LAYERS_GATE if n in LAYER])] = DISTRICT_NAMES.index("G")
log("walk shape: %.0f m2 (rough), crosswalks: %d (auto %d)" % (SCAN_WALK.sum() * SCAN_GRID["cell"] ** 2, len(CROSSWALKS), _auto_count))
log("loaded: %d meshes, %d triangles, %d placements" % (len(mesh_tri_offset) - 1, len(tri_pos), len(place_mesh)))


def in_layers(*names):
    return np.isin(place_layer, [LAYER[n] for n in names if n in LAYER])


# ---------------------------------------------------------------- 무엇을 남길지

size = (place_box[:, 3:] - place_box[:, :3]).max(axis=1)
top_z = place_box[:, 5]
d = place_dist

is_gate = in_layers(*LAYERS_GATE)
in_zone = d <= 1.0
keep = is_gate.copy()

# 건물: 가까우면 전부, 멀면 큰 덩어리만. 아주 멀리는 높은 건물만 남겨 하늘선을 만든다.
no_layer = place_layer == -1
building = in_layers(*LAYERS_BUILDING) | (no_layer if NO_LAYER_AS == "building" else False)
keep |= building & ((d <= MID_M) | ((d <= 220) & (size >= 6.5)) | ((d <= 600) & (top_z >= 35) & (size >= 10.0)))

for _far, _small in BUILDING_DETAIL:
    keep &= ~(building & ~is_gate & (d > _far) & (size < _small))

# 땅. 땅 층에 든 작은 조각(말뚝, 경계석 같은 것)은 거리 소품의 규칙으로 고른다.
ground_layer = in_layers(LAYER_GROUND)
ground_small = ground_layer & (size < GROUND_SMALL_M)
keep |= ground_layer & ~ground_small & ((d <= 300) | ((d <= GROUND_FAR_M) & (size >= 40.0)))

# 잘게 나뉜 구조물(청계천의 난간과 돌, 한강의 다리): 조각이 많아서 멀수록 큰 것만
keep |= in_layers(*LAYERS_STREAM) & (((d <= 4.0) & (size >= 0.6)) | ((d <= NEAR_M) & (size >= 1.0))
                                     | ((d <= MID_M) & (size >= 2.5)) | ((d <= STREAM_FAR_M) & (size >= 10.0)))

# 가게 소품(간판, 차양 등)과 거리 소품: 멀수록 큰 것만
# 시장 건물 앞에는 손바닥만 한 물건이 수만 개 놓여 있다. 전부 담으면 삼각형이 백만 개를 넘으므로,
# 걷는 길 바로 옆의 것 중에서도 어느 정도 큰 것만 남긴다.
# 길 바로 옆(6m 안)의 0.7m 넘는 것은 모두, 그보다 작은 것은 셋 중 하나만 남겨 성기게 한다.
_thin = (np.arange(len(place_mesh)) * 2654435761 % 100) < 35
keep |= in_layers(*LAYERS_SHOP) & (((d <= 6.0) & ((size >= 0.6) | ((size >= 0.4) & _thin)))
                                   | ((d <= NEAR_M) & (size >= 1.2))
                                   | ((d <= MID_M) & (size >= 2.5)) | ((d <= 200) & (size >= 6.0)))
prop = in_layers(*LAYERS_PROP) | ground_small | (no_layer if NO_LAYER_AS == "prop" else False)
keep |= prop & ((in_zone & (size >= 0.25)) | ((d <= NEAR_M) & (size >= 0.8))
                | ((d <= MID_M) & (size >= 2.0)) | ((d <= 200) & (size >= 6.0)))

# 머리 위 높이 떠 있는 것(다리 위의 난간, 가로등의 작은 부품)은 큰 것만 남긴다. 밑에서는 보이지 않는다.
if HIGH_ABOVE_M is not None:
    _high = (place_box[:, 2] - ORIGIN[2] > HIGH_ABOVE_M) & (size < HIGH_MIN_SIZE)
    keep &= ~_high | is_gate | building | (ground_layer & ~ground_small)

# 불빛 그림 판과 그 가로등 본체: 모델에서 빼고, 자리만 가로등 목록으로 넘긴다(아래 lights.json).
is_lamp = np.zeros(len(place_mesh), dtype=bool)
if LIGHT_MATERIALS:
    from scipy.spatial import cKDTree
    _glow_mats = [i for i, m in enumerate(materials) if m["name"] in LIGHT_MATERIALS]
    _glow_mesh = [m for m in range(len(mesh_slot_offset) - 1)
                  if mesh_slot_offset[m + 1] > mesh_slot_offset[m]
                  and np.isin(slot_mat[mesh_slot_offset[m]:mesh_slot_offset[m + 1]], _glow_mats).all()]
    _glow = np.isin(place_mesh, _glow_mesh)
    if _glow.any():
        _centre = 0.5 * (place_box[:, :2] + place_box[:, 3:5])
        _gap, _ = cKDTree(_centre[_glow]).query(_centre)
        is_lamp = _glow | (in_layers(*LAYERS_PROP) & (size < 4.0) & (_gap <= 1.0))
    keep &= ~is_lamp
    log("lamps: %d light sprites, %d placements taken out" % (int(_glow.sum()), int(is_lamp.sum())))

# 구간: 0 문, 1 가까이, 2 중간, 3 멀리
place_group = np.where(is_gate, 0, np.where(d <= NEAR_M, 1, np.where(d <= MID_M, 2, 3))).astype(np.int8)
kept = np.flatnonzero(keep)
log("kept %d of %d placements" % (len(kept), len(keep)))

# 굽는 목록: 남긴 것 전부 + '가까이'에 속한 것들의 가벼운 판(구간 4).
# 가벼운 판에는 큰 것만 넣는다(멀리서 보일 때 쓰는 것이라 작은 소품은 필요 없다).
near_kept = kept[place_group[kept] == 1]
lo_pick = near_kept[(building[near_kept] & (size[near_kept] >= LO_BUILDING_MIN_SIZE)) | (ground_layer & ~ground_small)[near_kept] | (size[near_kept] >= 2.5)]
gate_kept = kept[place_group[kept] == 0]
lo_pick = np.concatenate([lo_pick, gate_kept[size[gate_kept] >= 1.5]])
item_place = np.concatenate([kept, lo_pick])
item_group = np.concatenate([place_group[kept], np.full(len(lo_pick), 4, dtype=np.int8)])
log("items: %d (near %d, light copies %d)" % (len(item_place), len(near_kept), len(lo_pick)))

# ---------------------------------------------------------------- 부품 준비: 법선, 용접, 줄이기


def mesh_normals(pos, smooth):
    """삼각형마다의 꼭짓점 법선. 매끈한 면끼리는 같은 자리의 법선을 평균해 부드럽게 잇는다."""
    e1 = pos[:, 1] - pos[:, 0]
    e2 = pos[:, 2] - pos[:, 0]
    face = np.cross(e1, e2).astype(np.float64)          # 길이가 넓이에 비례 → 넓은 면이 더 큰 몫을 가진다
    length = np.linalg.norm(face, axis=1)
    unit = face / np.maximum(length, 1e-20)[:, None]
    normals = np.repeat(unit[:, None, :], 3, axis=1)
    if smooth.any():
        sp = pos[smooth].reshape(-1, 3)
        keys = np.round(sp.astype(np.float64) * 2000.0).astype(np.int64)   # 0.5mm 단위로 같은 자리 묶기
        _, inverse = np.unique(keys, axis=0, return_inverse=True)
        inverse = inverse.ravel()
        acc = np.zeros((inverse.max() + 1, 3))
        np.add.at(acc, inverse, np.repeat(face[smooth], 3, axis=0))
        acc /= np.maximum(np.linalg.norm(acc, axis=1), 1e-20)[:, None]
        normals[smooth] = acc[inverse].reshape(-1, 3, 3)
    return normals.astype(np.float32)


def weld(vertices):
    """똑같은 꼭짓점을 하나로 합치고, 삼각형이 꼭짓점 번호를 가리키게 만든다."""
    rounded = np.round(vertices.astype(np.float64) * 4096.0).astype(np.int64)
    _, first, inverse = np.unique(rounded, axis=0, return_index=True, return_inverse=True)
    return vertices[first], inverse.ravel().astype(np.uint32)


def simplify(positions, indices, error):
    """모양이 error(m)보다 많이 어긋나지 않는 선에서 삼각형 수를 줄인다."""
    if len(indices) < 3 * 16:
        return indices
    out = np.zeros_like(indices)
    count = meshoptimizer.simplify(
        out, indices, np.ascontiguousarray(positions, dtype=np.float32),
        target_index_count=max(12, (len(indices) // 30) // 3 * 3),
        target_error=float(error),
        options=meshoptimizer.SIMPLIFY_ERROR_ABSOLUTE,
    )
    return out[:count].copy()


def simplify_by_position(vertices, indices, error, rough_target=0):
    """
    난간의 살, 장대, 상자 같은 작은 조각을 과감히 줄인다.
    보통의 줄이기는 모서리(방향값이 갈리는 곳)를 건드리지 못해서 각진 조각은 거의 줄지 않는다.
    여기서는 같은 자리의 꼭짓점을 하나로 보고 줄인 뒤, 방향값을 새로 계산한다(모서리가 조금 둥글게 보인다).
    """
    pos = vertices[:, :3]
    keys = np.round(pos.astype(np.float64) * 4096.0).astype(np.int64)
    _, first, inverse = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    joined = inverse.ravel().astype(np.uint32)[indices]
    points = np.ascontiguousarray(pos[first], dtype=np.float32)
    if len(joined) >= 3 * 6:
        out = np.zeros_like(joined)
        count = meshoptimizer.simplify(out, joined, points, target_index_count=12, target_error=float(error),
                                       options=meshoptimizer.SIMPLIFY_ERROR_ABSOLUTE)
        if rough_target and count > rough_target * 3 * 2:
            # 가장자리가 들쭉날쭉한 납작한 그림(덤불 모양으로 오린 판)은 테두리를 지키느라 거의 줄지 않는다.
            # 이럴 때는 꼭짓점을 칸으로 묶는 거친 방법으로 윤곽만 남긴다.
            count = meshoptimizer.simplify_sloppy(out, joined, points, target_index_count=rough_target * 3, target_error=1.0)
        joined = out[:count].copy()
    tri = joined.reshape(-1, 3)
    # 넓이가 없는 삼각형은 버린다
    face = np.cross(points[tri[:, 1]] - points[tri[:, 0]], points[tri[:, 2]] - points[tri[:, 0]]).astype(np.float64)
    tri, face = tri[np.linalg.norm(face, axis=1) > 1e-10], face[np.linalg.norm(face, axis=1) > 1e-10]
    if len(tri) == 0:
        return vertices[:0], np.zeros(0, dtype=np.uint32)
    used, remap = np.unique(tri, return_inverse=True)
    remap = remap.reshape(-1, 3)
    normals = np.zeros((len(used), 3))
    for corner in range(3):
        np.add.at(normals, remap[:, corner], face)
    normals /= np.maximum(np.linalg.norm(normals, axis=1), 1e-20)[:, None]
    out_vertices = vertices[first[used]].copy()
    out_vertices[:, 3:6] = normals
    return out_vertices, remap.ravel().astype(np.uint32)


class Part:
    """부품의 재질 칸 하나: 줄이기까지 끝난 꼭짓점과 삼각형."""
    __slots__ = ("material", "pos", "nrm", "uv", "idx", "area")


prepared = {}      # (부품 번호, 구간) → [Part, ...]
base_cache = {}    # 부품 번호 → 칸별 (꼭짓점, 삼각형 번호, 재질, 넓이)


def base_parts(mesh):
    cached = base_cache.get(mesh)
    if cached is not None:
        return cached
    a, b = mesh_tri_offset[mesh], mesh_tri_offset[mesh + 1]
    pos, uv, slot, smooth = tri_pos[a:b], tri_uv[a:b], tri_slot[a:b], tri_smooth[a:b]
    nrm = mesh_normals(pos, smooth)
    slots = slot_mat[mesh_slot_offset[mesh]:mesh_slot_offset[mesh + 1]]
    parts = []
    for s, material in enumerate(slots):
        pick = slot == s
        if not pick.any():
            continue
        p = pos[pick]
        area = float(np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1).sum() * 0.5)
        packed = np.concatenate([p.reshape(-1, 3), nrm[pick].reshape(-1, 3), uv[pick].reshape(-1, 2)], axis=1)
        vertices, indices = weld(packed)
        parts.append((vertices, indices, int(material), area))
    base_cache[mesh] = parts
    return parts


# 잘게 나뉜 조각이 아주 많은 층(가게 소품, 청계천의 난간과 돌)은 같은 거리에서도 두 배 더 줄인다.
mesh_coarse = np.zeros(len(mesh_tri_offset) - 1, dtype=bool)
mesh_coarse[np.unique(place_mesh[in_layers(*LAYERS_SHOP, *LAYERS_STREAM)])] = True


# 같은 부품이 수십~수천 번 놓여 삼각형이 아주 많이 드는 것(높은 건물의 층마다 깔린 바닥판, 난간 살, 공원의 돌과 덤불)은
# 크기에 맞춰 더 과감히 줄인다. 그러지 않으면 공원 구역 하나가 다른 구역 여러 개만큼 무거워진다.
HEAVY_TRIANGLES = 40000
_mesh_triangles = (mesh_tri_offset[1:] - mesh_tri_offset[:-1]).astype(np.int64)
_near_items = item_place[item_group == 1]
_near_count = np.bincount(place_mesh[_near_items], minlength=len(_mesh_triangles))
mesh_heavy = (_mesh_triangles * _near_count > HEAVY_TRIANGLES) & ~mesh_coarse
# 한두 번만 놓인 큰 덩어리(땅, 큰 건물)는 그대로 둔다. 특히 땅을 거칠게 줄이면 걷는 바닥이 망가진다.
mesh_heavy &= _near_count >= 8
mesh_heavy[np.unique(place_mesh[ground_layer & ~ground_small])] = False
mesh_size = np.zeros(len(_mesh_triangles))
np.maximum.at(mesh_size, place_mesh[_near_items], size[_near_items])
log("heavy meshes (simplified harder): %d, %d triangles before"
    % (mesh_heavy.sum(), (_mesh_triangles * _near_count)[mesh_heavy].sum()))


def prepare(mesh, group):
    key = (mesh, group)
    cached = prepared.get(key)
    if cached is not None:
        return cached
    result = []
    # 가벼운 판(멀리서만 보인다)은 어떤 조각이든 과감히 줄인다.
    heavy = bool(mesh_heavy[mesh]) and group == 1
    coarse = (bool(mesh_coarse[mesh]) and group != 0) or group == 4 or heavy
    error = SIMPLIFY_ERROR[GROUPS[group]]
    if heavy:
        # 크기의 4%까지 어긋나도 된다(1m짜리 돌은 4cm, 40m짜리 바닥판은 25cm에서 멈춘다)
        error = float(np.clip(mesh_size[mesh] * 0.04, 0.05, 0.25)) / 0.7
    for vertices, indices, material, area in base_parts(mesh):
        if coarse:
            # 무거운 부품은 그래도 많이 남으면 원래의 1/25쯤(적어도 30개)까지 거칠게 줄인다
            rough = max(30, len(indices) // 3 // 25) if heavy else 0
            vertices, idx = simplify_by_position(vertices, indices, max(error * 0.7, 0.035), rough)
            if len(idx) == 0:
                continue
            part = Part()
            part.material = material
            part.pos, part.nrm, part.uv = vertices[:, 0:3], vertices[:, 3:6], vertices[:, 6:8]
            part.idx = idx
            part.area = area
            result.append(part)
            continue
        idx = simplify(vertices[:, :3], indices, error)
        if len(idx) == 0:
            continue
        # 줄인 뒤 안 쓰이게 된 꼭짓점을 버린다
        used, remap = np.unique(idx, return_inverse=True)
        part = Part()
        part.material = material
        part.pos = vertices[used, 0:3]
        part.nrm = vertices[used, 3:6]
        part.uv = vertices[used, 6:8]
        part.idx = remap.ravel().astype(np.uint32)
        part.area = area
        result.append(part)
    prepared[key] = result
    return result


# ---------------------------------------------------------------- 재질마다 얼마나 쓰이는지

n_mat = len(materials)
mat_area = np.zeros((len(GROUPS), n_mat))
mat_near_use = np.full(n_mat, np.inf)
scale2 = np.abs(np.linalg.det(place_matrix[:, :, :3])) ** (2.0 / 3.0)

item_order = np.lexsort((item_group, place_mesh[item_place]))
key_sorted = place_mesh[item_place[item_order]].astype(np.int64) * 8 + item_group[item_order]
bounds = np.flatnonzero(np.r_[True, key_sorted[1:] != key_sorted[:-1], True])
log("measuring material use over %d (mesh, group) sets" % (len(bounds) - 1))
for b in range(len(bounds) - 1):
    ids = item_place[item_order[bounds[b]:bounds[b + 1]]]
    mesh, group = int(place_mesh[ids[0]]), int(item_group[item_order[bounds[b]]])
    for _vertices, _indices, material, area in base_parts(mesh):
        if material >= 0:
            mat_area[group, material] += area * scale2[ids].sum()
            mat_near_use[material] = min(mat_near_use[material], float(d[ids].min()))
        else:
            np.add.at(mat_area[group], place_mat[ids], area * scale2[ids])
            np.minimum.at(mat_near_use, place_mat[ids], d[ids])


def has_texture(material):
    tex = materials[material].get("texture")
    return bool(tex and tex.get("file"))


def is_glass(material):
    m = materials[material]
    return m["opacity"] < 0.98 or m["color"][3] < 250


def bucket_for(group, material):
    """
    삼각형이 들어갈 묶음을 정한다.
    돌려주는 값: (구간, 종류, 재질 번호)  종류: 'tex' 텍스처, 'flat' 단색, 'glass' 유리
    """
    name = GROUPS[group]
    if is_glass(material):
        return (name, "glass", -1)
    if name == "far" or not has_texture(material) or mat_area[group, material] < FLAT_BELOW_AREA[name]:
        return (name, "flat", -1)
    return (name, "tex", material)


# ---------------------------------------------------------------- 굽기: 부품을 놓인 자리로 옮겨 하나로 합치기

class Bucket:
    def __init__(self):
        self.pos, self.nrm, self.uv, self.col, self.idx = [], [], [], [], []
        self.vertex_count = 0

    def add(self, pos, nrm, uv, col, idx):
        self.pos.append(pos)
        self.nrm.append(nrm)
        if uv is not None:
            self.uv.append(uv)
        if col is not None:
            self.col.append(col)
        self.idx.append(idx + self.vertex_count)
        self.vertex_count += len(pos)


buckets = {}
linear_color = np.concatenate([srgb_to_linear([m["color"][:3] for m in materials]),
                               np.array([[m["opacity"] if m["opacity"] < 0.98 else m["color"][3] / 255.0]
                                         for m in materials])], axis=1)
tex_scale = np.array([[m["texture"]["s_scale"], m["texture"]["t_scale"]] if m.get("texture") else [1.0, 1.0]
                      for m in materials])


def sector_of(center_web, group):
    """멀리 있는 것들은 방향별로 나눠 담는다(화면 밖의 덩어리를 통째로 건너뛸 수 있게)."""
    if group < 2 or group == 4:
        return np.zeros(len(center_web), dtype=np.int32)
    angle = np.arctan2(center_web[:, 2], center_web[:, 0])
    return ((angle + np.pi) / (2 * np.pi) * 6).astype(np.int32) % 6


log("baking %d placements" % len(kept))
tri_by_layer = np.zeros((len(GROUPS), len(layer_names) + 1), dtype=np.int64)   # [구간][레이어+1] → 줄인 뒤 삼각형 수
near_by_district = np.zeros((len(DISTRICT_NAMES), len(layer_names) + 1), dtype=np.int64)
near_tris_by_district = np.zeros(len(DISTRICT_NAMES), dtype=np.int64)
last = time.time()
triangles_in = 0
for b in range(len(bounds) - 1):
    ids = item_place[item_order[bounds[b]:bounds[b + 1]]]
    mesh, group = int(place_mesh[ids[0]]), int(item_group[item_order[bounds[b]]])
    parts = prepare(mesh, group)
    if not parts:
        continue
    triangles_in += (mesh_tri_offset[mesh + 1] - mesh_tri_offset[mesh]) * len(ids)
    matrices = place_matrix[ids]
    rot = matrices[:, :, :3]
    trans = matrices[:, :, 3]
    det = np.linalg.det(rot)
    try:
        inv = np.linalg.inv(rot)
    except np.linalg.LinAlgError:
        inv = np.linalg.pinv(rot)
    centers = to_web(0.5 * (place_box[ids, :3] + place_box[ids, 3:]).astype(np.float64))
    sectors = sector_of(centers, group)
    # 가까운 것과 그 가벼운 판은 구역별로 나눠 담는다(구역마다 파일이 따로다).
    districts = place_district[ids].astype(np.int32) if group in (1, 4) else np.full(len(ids), -1, dtype=np.int32)
    if group == 0:
        districts[:] = DISTRICT_NAMES.index("G")

    for part in parts:
        # 세계 좌표 = 꼭짓점 x 회전 + 이동, 법선은 뒤집은 행렬로 옮긴다
        world = np.einsum("sj,kij->ksi", part.pos.astype(np.float64), rot) + trans[:, None, :]
        normal = np.einsum("sj,kji->ksi", part.nrm.astype(np.float64), inv)
        normal /= np.maximum(np.linalg.norm(normal, axis=2, keepdims=True), 1e-20)
        world = to_web(world).astype(np.float32)
        normal = dir_to_web(normal).astype(np.float32)
        # 거울처럼 뒤집힌 배치는 삼각형의 감는 방향을 바꿔야 겉과 속이 맞는다
        flipped = part.idx.reshape(-1, 3)[:, ::-1].ravel()

        inherited = place_mat[ids] if part.material < 0 else np.full(len(ids), part.material)
        for material in np.unique(inherited):
            group_name, kind, tex_material = bucket_for(group, int(material))
            # 텍스처가 있는 묶음은 방향별로 나누지 않는다(그리는 횟수가 너무 늘어난다).
            use_sectors = (sectors if kind != "tex" else np.zeros_like(sectors)) * 256 + (districts + 1)
            for sector in np.unique(use_sectors):
                pick = np.flatnonzero((inherited == material) & (use_sectors == sector))
                if len(pick) == 0:
                    continue
                district = int(sector) % 256 - 1
                bucket = buckets.setdefault(
                    (group_name, kind, tex_material, int(sector) // 256,
                     DISTRICT_NAMES[district] if district >= 0 else ""), Bucket())
                n = len(part.pos)
                idx = np.concatenate([(flipped if det[k] < 0 else part.idx) + i * n for i, k in enumerate(pick)])
                uv = col = None
                if kind == "tex":
                    scale = tex_scale[material] if part.material < 0 else (1.0, 1.0)
                    one = part.uv * scale
                    one = np.stack([one[:, 0], 1.0 - one[:, 1]], axis=1).astype(np.float32)   # glTF는 v가 아래로 간다
                    uv = np.tile(one, (len(pick), 1))
                else:
                    col = np.tile(linear_color[material].astype(np.float32), (len(pick) * n, 1))
                bucket.add(world[pick].reshape(-1, 3), normal[pick].reshape(-1, 3), uv, col, idx.astype(np.uint32))
    after = sum(len(part.idx) for part in parts) // 3
    np.add.at(tri_by_layer[group], place_layer[ids] + 1, after)
    if group == 1:
        np.add.at(near_by_district, (place_district[ids], place_layer[ids] + 1), after)
    if time.time() - last > 5:
        last = time.time()
        log("  baking %.0f%%" % (100.0 * b / (len(bounds) - 1)))

for _i, _name in enumerate(DISTRICT_NAMES):
    if near_by_district[_i].sum() >= 20000:
        log("  near, district %-5s: %s" % (_name, ", ".join(
            "%s %d" % ((["(기본)"] + layer_names)[j], near_by_district[_i, j])
            for j in np.argsort(-near_by_district[_i]) if near_by_district[_i, j] >= 10000)))
for _g, _name in enumerate(GROUPS):
    log("  %-5s by layer: %s" % (_name, ", ".join(
        "%s %d" % ((["(기본)"] + layer_names)[j], tri_by_layer[_g][j])
        for j in np.argsort(-tri_by_layer[_g]) if tri_by_layer[_g][j] >= 5000)))
total_tris = sum(sum(len(i) for i in bk.idx) for bk in buckets.values()) // 3
log("baked: %d buckets, %d triangles (from %d before simplifying)" % (len(buckets), total_tris, triangles_in))

# ---------------------------------------------------------------- 파일로 쓰기

def simplify_whole(pos, nrm, idx, error, keep_ratio):
    """합쳐 놓은 덩어리 전체를 한 번 더 줄인다. 같은 자리의 꼭짓점을 이어 붙여야 잘 줄어든다."""
    # 같은 자리의 꼭짓점 중 '방향값(법선)이 멀쩡한 것'이 대표가 되도록, 멀쩡한 것을 앞에 세운다.
    order = np.argsort(np.linalg.norm(nrm, axis=1) < 0.5, kind="stable")
    keys = np.round(pos[order].astype(np.float64) * 100.0).astype(np.int64)    # 1cm 단위로 같은 자리 묶기
    _, first, inverse = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    first = order[first]
    back = np.empty(len(pos), dtype=np.int64)
    back[order] = inverse.ravel()
    joined = back.astype(np.uint32)[idx]
    out = np.zeros_like(joined)
    count = meshoptimizer.simplify(
        out, joined, np.ascontiguousarray(pos[first], dtype=np.float32),
        target_index_count=max(300, int(len(joined) * keep_ratio) // 3 * 3),
        target_error=float(error), options=meshoptimizer.SIMPLIFY_ERROR_ABSOLUTE)
    # 줄인 결과는 '묶은 꼭짓점' 번호이므로, 각 묶음의 첫 꼭짓점(법선과 색 포함)으로 되돌린다.
    return first[out[:count]].astype(np.uint32)



def texture_limit_for(group_name, material, district):
    """텍스처를 얼마나 크게 담을지: 문은 크게, 걷는 곳에 가까울수록 크게."""
    if group_name == "gate":
        return TEXTURE_SIZE["gate"]
    if group_name == "near":
        use = mat_near_use[material]
        limit = TEXTURE_SIZE["zone"] if use <= TEXTURE_ZONE_M else TEXTURE_SIZE["near"] if use <= TEXTURE_NEAR_M else TEXTURE_SIZE["mid"]
        if district not in HQ_DISTRICTS:
            # 새로 넓힌 구역은 재질이 수백 가지다. 그래픽 메모리를 아끼려고, 조금만 쓰인 재질(작은 간판, 물건)은 작게 담는다.
            area = mat_area[1, material]
            limit = min(limit, TEXTURE_SIZE["zone"] if area >= 25.0 else TEXTURE_SIZE["near"] if area >= 4.0 else TEXTURE_SIZE["mid"])
        return limit
    return TEXTURE_SIZE["mid"]


def write_scene(name, keys):
    """묶음들을 glTF 파일 하나로 쓴다. <작업 폴더>/<name>/scene.gltf, scene.bin, tex/"""
    out_dir = os.path.join(WORK_DIR, name)
    os.makedirs(os.path.join(out_dir, "tex"), exist_ok=True)
    for stale in os.listdir(os.path.join(out_dir, "tex")):
        os.remove(os.path.join(out_dir, "tex", stale))

    # 텍스처: 이 파일에 쓰이는 것만, 쓰임새 중 가장 큰 크기로 한 번씩 담는다
    limits = {}
    for group_name, kind, material, _sector, district in keys:
        if kind == "tex":
            limits[material] = max(limits.get(material, 0), texture_limit_for(group_name, material, district))
    image_files = {}
    for material, limit in sorted(limits.items()):
        tex = materials[material]["texture"]
        image = Image.open(os.path.join(DATA_DIR, "textures", tex["file"]))
        w, h = image.size
        ratio = min(1.0, limit / float(max(w, h)))
        if ratio < 1.0:
            image = image.resize((max(1, round(w * ratio)), max(1, round(h * ratio))), Image.LANCZOS)
        alpha = bool(tex.get("alpha"))
        file_name = "m%04d%s" % (material, ".png" if alpha else ".jpg")
        if alpha:
            image.convert("RGBA").save(os.path.join(out_dir, "tex", file_name))
        else:
            image.convert("RGB").save(os.path.join(out_dir, "tex", file_name), quality=90)
        image_files[material] = (file_name, alpha)

    gltf = {
        "asset": {"version": "2.0", "generator": "christmas_seoul build_model.py"},
        "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "materials": [],
        "textures": [], "images": [], "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
        "accessors": [], "bufferViews": [], "buffers": [],
    }
    blob = bytearray()

    def add_view(data, target):
        while len(blob) % 4:
            blob.append(0)
        view = {"buffer": 0, "byteOffset": len(blob), "byteLength": data.nbytes, "target": target}
        blob.extend(data.tobytes())
        gltf["bufferViews"].append(view)
        return len(gltf["bufferViews"]) - 1

    def add_accessor(data, kind, component, target=34962, normalized=False, bounds_needed=False):
        accessor = {"bufferView": add_view(data, target), "componentType": component,
                    "count": len(data), "type": kind}
        if normalized:
            accessor["normalized"] = True
        if bounds_needed:
            accessor["min"] = [float(v) for v in data.min(axis=0)]
            accessor["max"] = [float(v) for v in data.max(axis=0)]
        gltf["accessors"].append(accessor)
        return len(gltf["accessors"]) - 1

    image_index = {}
    material_index = {}

    def gltf_material(group_name, kind, material):
        key = (group_name if group_name == "gate" else "", kind, material)
        if key in material_index:
            return material_index[key]
        prefix = "gate:" if group_name == "gate" else ""
        if kind == "tex":
            file_name, alpha = image_files[material]
            if material not in image_index:
                gltf["images"].append({"uri": "tex/" + file_name})
                gltf["textures"].append({"source": len(gltf["images"]) - 1, "sampler": 0})
                image_index[material] = len(gltf["textures"]) - 1
            entry = {
                "name": prefix + materials[material]["name"],
                "pbrMetallicRoughness": {"baseColorTexture": {"index": image_index[material]},
                                         "metallicFactor": 0.0, "roughnessFactor": 0.92},
                "doubleSided": True,
            }
            if alpha:
                entry["alphaMode"] = "MASK"
                entry["alphaCutoff"] = 0.5
        else:
            entry = {
                "name": prefix + kind,
                "pbrMetallicRoughness": {"metallicFactor": 0.0, "roughnessFactor": 0.35 if kind == "glass" else 0.95},
                "doubleSided": True,
            }
            if kind == "glass":
                entry["alphaMode"] = "BLEND"
        gltf["materials"].append(entry)
        material_index[key] = len(gltf["materials"]) - 1
        return material_index[key]

    stats = {group_name: {"triangles": 0, "meshes": 0} for group_name in GROUPS}
    for key in sorted(keys, key=str):
        group_name, kind, material, sector, district = key
        bucket = buckets[key]
        pos = np.concatenate(bucket.pos)
        nrm = np.concatenate(bucket.nrm)
        idx = np.concatenate(bucket.idx)
        uv = np.concatenate(bucket.uv) if kind == "tex" else None
        col = np.concatenate(bucket.col) if kind != "tex" else None
        if group_name == "far":
            idx = simplify_whole(pos, nrm, idx, 1.2, 0.3)
        elif group_name in ("mid", "lo") and kind != "tex":
            idx = simplify_whole(pos, nrm, idx, 0.3, 0.5)
        if group_name in ("far", "mid", "lo"):
            # 안 쓰이게 된 꼭짓점을 버린다
            used, idx = np.unique(idx, return_inverse=True)
            idx = idx.ravel().astype(np.uint32)
            pos, nrm = pos[used], nrm[used]
            if uv is not None:
                uv = uv[used]
            else:
                col = col[used]
        # 넓이가 0인 삼각형에서 온 꼭짓점은 방향값이 비어 있다. 그대로 두면 화면에서 계산이 깨지므로 위쪽으로 채운다.
        empty = ~(np.linalg.norm(nrm, axis=1) > 0.5)
        if empty.any():
            nrm = nrm.copy()
            nrm[empty] = (0.0, 1.0, 0.0)
        attributes = {
            "POSITION": add_accessor(pos, "VEC3", 5126, bounds_needed=True),
            "NORMAL": add_accessor(nrm, "VEC3", 5126),
        }
        if uv is not None:
            attributes["TEXCOORD_0"] = add_accessor(uv, "VEC2", 5126)
        else:
            colors = np.clip(col, 0.0, 1.0)
            attributes["COLOR_0"] = add_accessor(np.round(colors * 65535.0).astype(np.uint16), "VEC4", 5123, normalized=True)
        primitive = {"attributes": attributes, "indices": add_accessor(idx, "SCALAR", 5125, target=34963),
                     "material": gltf_material(group_name, kind, material)}
        label = "%s/%s/%s/%d/%s" % (group_name, kind, materials[material]["name"] if material >= 0 else "-", sector, district)
        gltf["meshes"].append({"name": label, "primitives": [primitive]})
        # 구간, 종류, 구역은 '덧붙임 정보'로도 적어 둔다(이름의 빗금은 웹에서 읽을 때 지워지기 때문).
        gltf["nodes"].append({"name": label, "mesh": len(gltf["meshes"]) - 1,
                              "extras": {"group": group_name, "kind": kind, "district": district}})
        gltf["scenes"][0]["nodes"].append(len(gltf["nodes"]) - 1)
        stats[group_name]["triangles"] += len(idx) // 3
        stats[group_name]["meshes"] += 1

    gltf["buffers"].append({"uri": "scene.bin", "byteLength": len(blob)})
    with open(os.path.join(out_dir, "scene.bin"), "wb") as f:
        f.write(blob)
    with open(os.path.join(out_dir, "scene.gltf"), "w", encoding="utf-8") as f:
        json.dump(gltf, f)
    triangles = sum(v["triangles"] for v in stats.values())
    log("%-12s %8d triangles, %4d meshes, %3d materials, %3d textures, %.1f MB geometry"
        % (name, triangles, len(gltf["meshes"]), len(gltf["materials"]), len(gltf["images"]), len(blob) / 1e6))
    for group_name in GROUPS:
        if stats[group_name]["meshes"]:
            log("      %-5s %8d triangles in %d meshes" % (group_name, stats[group_name]["triangles"], stats[group_name]["meshes"]))
    return {"triangles": triangles, "meshes": len(gltf["meshes"]), "materials": len(gltf["materials"]),
            "textures": len(gltf["images"]), "groups": {k: v for k, v in stats.items() if v["meshes"]}}


scene_stats = {"base": write_scene("base", [k for k in buckets if k[0] != "near"])}
# 정밀한 판이 있는 구역만 파일을 만든다(빈 칸은 건너뛴다)
USED_DISTRICTS = []
for district_name in DISTRICTS:
    _keys = [k for k in buckets if k[0] == "near" and k[4] == district_name]
    if not _keys:
        continue
    USED_DISTRICTS.append(district_name)
    scene_stats["district-" + district_name] = write_scene("district-" + district_name, _keys)

# ---------------------------------------------------------------- 걸을 수 있는 구역의 격자 지도

# 바닥 높이를 수로 적는 방법: 높이(m) = HEIGHT_BASE + 수 x HEIGHT_STEP  (4cm 단위)
# 수는 그림의 빨강(아래 8비트)과 파랑(위 8비트)에 나눠 담는다. 언덕이 있어서 255를 넘는다.
HEIGHT_STEP = 0.04


def web_xz(points):
    """skp의 (x, y) 점들을 웹의 (x, z)로 바꾼다."""
    return [(x - ORIGIN[0], ORIGIN[1] - y) for x, y in points]


def build_walk_grid():
    zone_lo = to_web(np.array([ZONE[0], ZONE[3], ORIGIN[2]]))   # 서쪽, 북쪽 끝
    zone_hi = to_web(np.array([ZONE[1], ZONE[2], ORIGIN[2]]))   # 동쪽, 남쪽 끝
    min_x, min_z = float(zone_lo[0]) - 2.0, float(zone_lo[2]) - 2.0
    width = int(np.ceil((zone_hi[0] + 2.0 - min_x) / WALK_CELL))
    height = int(np.ceil((zone_hi[2] + 2.0 - min_z) / WALK_CELL))
    cells = width * height

    def web_mask(points_skp):
        """다각형(skp 좌표) 안쪽인 칸 (이 격자의 [z, x] 순서)"""
        return polygon_mask(web_xz(points_skp), min_x, min_z, WALK_CELL, width, height)

    def rect(x0, x1, y0, y1):
        return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]

    low = np.full(cells, np.inf, dtype=np.float32)
    ground = np.full(cells, -np.inf, dtype=np.float32)
    blocked = np.zeros(cells, dtype=bool)
    roof_hits = np.zeros(cells, dtype=np.int32)
    density = 6.0 / (WALK_CELL * WALK_CELL)

    def samples():
        """구역 안의 모든 면 위에 점을 찍어 (칸 번호, 높이, 수평면인지)를 차례로 내놓는다."""
        rng = np.random.default_rng(7)
        for (group_name, _kind, _material, _sector, _district), bucket in buckets.items():
            if group_name not in ("gate", "near"):
                continue
            pos = np.concatenate(bucket.pos)
            tri = pos[np.concatenate(bucket.idx).reshape(-1, 3)]
            center = tri.mean(axis=1)
            inside = ((center[:, 0] > min_x - 3) & (center[:, 0] < min_x + width * WALK_CELL + 3)
                      & (center[:, 2] > min_z - 3) & (center[:, 2] < min_z + height * WALK_CELL + 3)
                      & (center[:, 1] > -8.5) & (center[:, 1] < 30.0))
            tri = tri[inside]
            e1_all, e2_all = tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
            cross_all = np.cross(e1_all, e2_all)
            area2_all = np.linalg.norm(cross_all, axis=1)
            # 넓은 삼각형(아스팔트 바닥 한 장이 수천 m2)도 빈틈없이 덮이도록 넓이에 비례해 점을 찍는다
            count_all = np.minimum(np.ceil(area2_all * 0.5 * density).astype(np.int64), 3000000)
            count_all[area2_all <= 1e-12] = 0
            # 한 번에 400만 점까지만 다루도록 삼각형을 끊어서 처리한다
            edges = np.searchsorted(np.cumsum(count_all), np.arange(0, count_all.sum() + 4000000, 4000000))
            edges = np.unique(np.r_[0, edges, len(tri)])
            for start, stop in zip(edges[:-1], edges[1:]):
                t, e1, e2 = tri[start:stop], e1_all[start:stop], e2_all[start:stop]
                cross, area2, count = cross_all[start:stop], area2_all[start:stop], count_all[start:stop]
                if count.sum() == 0:
                    continue
                idx = np.repeat(np.arange(len(t)), count)
                u = rng.random(len(idx), dtype=np.float32)
                v = rng.random(len(idx), dtype=np.float32)
                flip = (u + v) > 1.0
                u[flip], v[flip] = 1.0 - u[flip], 1.0 - v[flip]
                p = t[idx, 0] + e1[idx] * u[:, None] + e2[idx] * v[:, None]
                ix = np.floor((p[:, 0] - min_x) / WALK_CELL).astype(np.int64)
                iz = np.floor((p[:, 2] - min_z) / WALK_CELL).astype(np.int64)
                ok = (ix >= 0) & (ix < width) & (iz >= 0) & (iz < height)
                horizontal = np.abs(cross[idx, 1]) / np.maximum(area2[idx], 1e-12) > 0.7
                yield (iz * width + ix)[ok], p[ok, 1], horizontal[ok], group_name == "gate"

    # 1) 칸마다 가장 낮은 수평면 (길 높이 근처만 본다. 청계천 바닥 같은 깊은 곳은 아래에서 따로 정한다)
    for cell, y, horizontal, _is_gate in samples():
        pick = horizontal & (y > FLOOR_MIN_Y)
        np.minimum.at(low, cell[pick], y[pick])
    # 2) 그보다 조금 위(턱, 잔디)까지를 바닥으로 본다
    for cell, y, horizontal, _is_gate in samples():
        pick = horizontal & (y > FLOOR_MIN_Y) & (y <= low[cell] + 0.35)
        np.maximum.at(ground, cell[pick], y[pick])

    # 2-1) 청계천 물길 안: 가장 위에 있는 평평한 면이 바닥이다(계단의 디딤판, 화단 길, 산책로).
    #      난간 윗면 같은 높은 것은 빼려고 길 높이 +0.5m까지만 본다.
    zs, xs = np.mgrid[0:height, 0:width]
    skp_x = (min_x + (xs + 0.5) * WALK_CELL + ORIGIN[0]).astype(np.float32)
    skp_y = (ORIGIN[1] - (min_z + (zs + 0.5) * WALK_CELL)).astype(np.float32)
    del zs, xs
    # 훑어보기 지도(0.5m 칸)의 값을 이 격자로 옮길 때 쓰는 칸 번호
    gx = np.clip(((skp_x - SCAN_GRID["x0"]) / SCAN_GRID["cell"]).astype(np.int32), 0, SCAN_GRID["width"] - 1)
    gy = np.clip(((skp_y - SCAN_GRID["y0"]) / SCAN_GRID["cell"]).astype(np.int32), 0, SCAN_GRID["height"] - 1)
    channel = np.zeros((height, width), dtype=bool)
    if CHANNEL is not None:
        channel = ((skp_x >= CHANNEL["x0"]) & (skp_x <= CHANNEL["x1"]) & (skp_y >= CHANNEL["y0"]) & (skp_y <= CHANNEL["y1"]))
    # 물길의 나머지 구간(오간수교 서쪽, 걷는 다리 동쪽): 길보다 낮은 바닥이 있는 곳
    channel |= SCAN_LOW[gy, gx]
    channel_flat = channel.ravel()
    top = np.full(cells, -np.inf, dtype=np.float32)
    for cell, y, horizontal, _is_gate in samples():
        pick = horizontal & channel_flat[cell] & (y <= CHANNEL_Y[1]) & (y > CHANNEL_Y[0])
        np.maximum.at(top, cell[pick], y[pick])
    ground[channel_flat] = top[channel_flat]

    # 2-1-1) 언덕(공원): 평지 높이의 바닥 판 위에 흙이 올라가 있다. 훑어보기 지도의 높이 가까이에 있는
    #        가장 위의 평평한 면을 바닥으로 본다.
    hill_ref = SCAN_HILL[gy, gx].ravel()
    in_hill_zone = np.zeros((height, width), dtype=bool)
    for hx0, hx1, hy0, hy1 in HILL_ZONES:
        in_hill_zone |= (skp_x >= hx0) & (skp_x <= hx1) & (skp_y >= hy0) & (skp_y <= hy1)
    hill_flat = (hill_ref > HILL_ABOVE_M) & ~channel_flat & in_hill_zone.ravel()
    top[:] = -np.inf
    for cell, y, horizontal, _is_gate in samples():
        ref = hill_ref[cell]
        pick = horizontal & hill_flat[cell] & (y <= ref + 0.7) & (y >= ref - 2.0)
        np.maximum.at(top, cell[pick], y[pick])
    ground[hill_flat] = top[hill_flat]
    hill = hill_flat.reshape(height, width)

    # 2-2) 직접 정하는 자리: 새로 놓는 계단과, 열어 주는 어귀
    force = np.zeros((height, width), dtype=bool)
    ground2d = ground.reshape(height, width)
    stairs_out = []
    for open_rect in FORCE_OPEN:
        opening = web_mask(rect(*open_rect))
        force |= opening
        ground2d[opening] = 0.0          # 길 높이로 맞춘다(문턱의 윗면이 바닥으로 읽혀 턱이 생기지 않게)
    for stair in EXTRA_STAIRS:
        lo_x, hi_x = sorted((stair["bottom_x"], stair["top_x"]))
        steps = web_mask(rect(lo_x, hi_x, stair["y0"], stair["y1"]))
        t = np.clip((skp_x - stair["bottom_x"]) / (stair["top_x"] - stair["bottom_x"]), 0.0, 1.0)
        ground2d[steps] = (stair["bottom_h"] + (stair["top_h"] - stair["bottom_h"]) * t)[steps]
        side = 1.0 if stair["top_x"] > stair["bottom_x"] else -1.0
        land_a, land_b = sorted((stair["top_x"], stair["top_x"] + side * stair["landing"]))
        landing = web_mask(rect(land_a, land_b, stair["y0"], stair["gap_y"][1]))
        ground2d[landing] = stair["top_h"]
        force |= steps | landing
        stairs_out.append({
            "name": stair["name"],
            "topX": stair["top_x"] - ORIGIN[0], "bottomX": stair["bottom_x"] - ORIGIN[0],
            "minZ": ORIGIN[1] - stair["y1"], "maxZ": ORIGIN[1] - stair["y0"],
            "yTop": stair["top_h"], "yBottom": stair["bottom_h"],
            "landing": stair["landing"] * side, "landingMinZ": ORIGIN[1] - stair["gap_y"][1],
            # 난간에서 그리지 않을 상자: [minX, maxX, minZ, maxZ]
            "railGap": [land_a - ORIGIN[0], land_b - ORIGIN[0], ORIGIN[1] - stair["gap_y"][1], ORIGIN[1] - stair["gap_y"][0]],
        })
    ground = ground2d.ravel()

    # 3) 바닥에서 0.4~2.0m 높이에 무언가 있으면 막힌 칸
    #    그리고 머리 위에 지붕이 있으면 건물 안이다(문의 통로는 지나갈 수 있게 문은 빼고 센다)
    for cell, y, horizontal, is_gate in samples():
        g = ground[cell]
        pick = (y > g + 0.4) & (y < g + 2.0)
        blocked[cell[pick]] = True
        if GATE_ROOFS_COUNT or not is_gate:
            np.add.at(roof_hits, cell[horizontal & (y >= g + 2.0)], 1)

    has_ground = np.isfinite(ground).reshape(height, width)
    ground = np.where(np.isfinite(ground), ground, 0.0).reshape(height, width)
    blocked = blocked.reshape(height, width)
    indoors = ndimage.binary_closing((roof_hits >= 3).reshape(height, width), iterations=2)
    # 물길 안은 길 아래로 파인 곳이라 머리 위의 것을 지붕으로 잘못 볼 수 있다. 건물 안으로 치지 않는다.
    if CHANNEL_NEVER_INDOORS:
        indoors &= ~channel
    # 다리 밑이나 아치 밑은 위로 무언가 지나가서 지붕 밑처럼 보이지만 바깥이다.
    open_sky = np.zeros((height, width), dtype=bool)
    for polygon in OPEN_SKY:
        open_sky |= web_mask(polygon)
    indoors &= ~open_sky
    # 물에는 들어가지 못한다.
    water = channel & (ground < WATER_BELOW - ORIGIN[2])
    has_ground |= force
    blocked &= ~force
    indoors &= ~force

    # 걸어도 되는 곳: 훑어보기 지도(0.5m 칸, skp 좌표)에서 자동으로 찾은 바닥과 골목을 이 격자로 옮기고, 직접 정한 도형을 더한다
    allowed = SCAN_ALLOWED[gy, gx] & ~water
    for polygon in WALK_ALSO:
        allowed |= web_mask(polygon) & ~water
    if CHANNEL is not None:
        allowed |= channel & ~water
    allowed |= force
    crossing = np.zeros((height, width), dtype=bool)
    for _name, corners in CROSSWALKS:
        crossing |= web_mask(corners)
    allowed |= crossing

    # 이웃에 막힌 칸이 하나도 없는 외딴 점은 잡티로 보고 지운다(벽은 줄지어 있어서 남는다)
    neighbors = ndimage.convolve(blocked.astype(np.int32), np.ones((3, 3), dtype=np.int32), mode="constant")
    blocked &= neighbors >= 2

    walkable = has_ground & ~blocked & ~indoors & allowed & ((ground < 1.5) | hill)
    if os.environ.get("WALK_PROBE"):
        # 확인용: "서,동,남,북" 네모 안에서, 1m 너비의 세로 띠마다 '막힌 것이 없는지'를 적는다(횡단보도 자리를 고를 때 쓴다)
        px0, px1, py0, py1 = [float(v) for v in os.environ["WALK_PROBE"].split(",")]
        free = has_ground & ~blocked & ~indoors & ((ground < 1.5) | hill)
        line = ""
        for column in np.arange(px0, px1, 1.0):
            strip = web_mask(rect(column, column + 1.0, py0, py1))
            line += "o" if free[strip].all() else "x"
        log("probe from x=%.0f: %s" % (px0, line))
    # 사람 몸이 못 지나갈 좁은 틈은 없앤다(직접 열어 준 자리는 그대로 둔다)
    walkable = ndimage.binary_opening(walkable, iterations=1) | force
    if FILL_PINHOLES:
        # 바닥에 점을 찍어 높이를 읽기 때문에, 점이 하나도 안 찍힌 칸이 드문드문 생긴다(천 칸에 두세 칸).
        # 그대로 두면 넓은 광장 한가운데에 보이지 않는 걸림돌이 된다. 걷는 칸에 둘러싸인 아주 작은 구멍(네 칸까지)은 메운다.
        # 실제로 무언가 서 있는 칸(막힌 칸)과 건물 안은 메우지 않는다.
        pieces, _n = ndimage.label(~walkable)
        tiny = np.isin(pieces, np.flatnonzero(np.bincount(pieces.ravel()) <= 4)) & ~walkable & ~blocked & ~indoors & allowed
        around = ndimage.maximum_filter(np.where(walkable, ground, -np.inf), size=3)
        tiny &= np.isfinite(around)
        ground[tiny] = around[tiny]
        has_ground |= tiny
        walkable |= tiny
        log("pinholes filled: %d cells" % tiny.sum())
    # 서로 이어진 덩어리 중 가장 넓은 것이 걷는 구역이다(건물 안의 방 같은 외딴 조각은 버린다).
    # 옆 칸과의 높이 차가 MAX_STEP보다 크면 이어지지 않은 것으로 본다(축대 위와 아래는 계단으로만 이어진다).
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    index = np.arange(cells, dtype=np.int32).reshape(height, width)
    rows, cols = [], []
    for a_slice, b_slice in (((slice(None), slice(0, -1)), (slice(None), slice(1, None))),
                             ((slice(0, -1), slice(None)), (slice(1, None), slice(None)))):
        link = walkable[a_slice] & walkable[b_slice] & (np.abs(ground[a_slice] - ground[b_slice]) <= MAX_STEP)
        rows.append(index[a_slice][link])
        cols.append(index[b_slice][link])
    rows, cols = np.concatenate(rows), np.concatenate(cols)
    _count, labels = connected_components(coo_matrix((np.ones(len(rows), dtype=np.int8), (rows, cols)), shape=(cells, cells)), directed=False)
    labels = labels.reshape(height, width)
    sizes = np.bincount(labels[walkable])
    biggest = int(np.argmax(sizes))
    lost = sorted(sizes[np.arange(len(sizes)) != biggest], reverse=True)[:5]
    log("walk pieces: biggest %.0f m2, next ones %s m2 (these are dropped)"
        % (sizes[biggest] * WALK_CELL ** 2, [round(float(v) * WALK_CELL ** 2) for v in lost]))
    if os.environ.get("WALK_DEBUG"):
        # 확인용: "x,y;x,y"(skp 좌표)의 칸이 왜 걸을 수 있거나 없는지 적는다
        for item in os.environ["WALK_DEBUG"].split(";"):
            dx, dy = [float(v) for v in item.split(",")]
            cx = int((dx - ORIGIN[0] - min_x) / WALK_CELL)
            cz = int((ORIGIN[1] - dy - min_z) / WALK_CELL)
            log("debug (%.1f, %.1f): ground %.2f has_ground %s blocked %s indoors %s allowed %s walkable %s label %d (biggest %d)"
                % (dx, dy, ground[cz, cx], has_ground[cz, cx], blocked[cz, cx], indoors[cz, cx], allowed[cz, cx],
                   walkable[cz, cx], labels[cz, cx], biggest))
    dropped = walkable & (labels != biggest)
    walkable &= labels == biggest
    low_walk = walkable & (ground < -1.0)
    log("waterside: %.0f m2 walkable below street level" % (low_walk.sum() * WALK_CELL ** 2))
    # 입장 위치는 바라는 자리에서 가장 가까운, 둘레가 넉넉히 트인 칸으로 정한다
    spawn = to_web(np.array([SPAWN[0], SPAWN[1], ORIGIN[2]]))
    sx = int((spawn[0] - min_x) / WALK_CELL)
    sz = int((spawn[2] - min_z) / WALK_CELL)
    # 카메라가 뚫고 들어가면 안 되는 덩어리: 건물 안과 두꺼운 벽 (가는 기둥이나 울타리는 뺀다)
    solid = indoors | ndimage.binary_opening(blocked, iterations=2)
    # 지붕 면이 커서 표본이 드문드문 찍힌 높은 건물은 위에서 '건물 안'으로 잡히지 않는다.
    # 스캔 자료에서 지붕이 바닥보다 12m 넘게 높은 곳을 찾아 덩어리에 더한다(흥인지문 서쪽 끝은 그대로 둔다).
    solid |= tall_building_mask(min_x, min_z, width, height) & ~walkable
    # 걷는 다리의 난간과 아치는 덩어리가 아니다(카메라가 다리 위에서 캐릭터 코앞까지 당겨지지 않게 한다).
    solid &= ~open_sky
    # 뒤에 카메라가 설 자리가 있도록, 건물과 벽에서 9m 넘게 떨어진 칸 중에서 고른다
    clearance = ndimage.distance_transform_edt(~solid) * WALK_CELL
    roomy = walkable & (clearance >= 9.0)
    zz, xx = np.nonzero(roomy if roomy.any() else walkable)
    nearest = np.argmin((zz - sz) ** 2 + (xx - sx) ** 2)
    sz, sx = int(zz[nearest]), int(xx[nearest])

    # 그림 한 장에 담는다: 빨강 = 바닥 높이, 초록 = 표시(1 걸을 수 있음, 2 단단한 덩어리, 4 바닥이 있음)
    # (png는 잘 줄어들어서, 넓어진 지도도 수백 KB면 된다)
    code = np.clip(np.round((ground - HEIGHT_BASE) / HEIGHT_STEP), 0, 65535).astype(np.uint16)
    # '바닥이 있음' 표시는 카메라가 땅속으로 들어가지 않게 하는 데 쓴다. 다리의 아치처럼 머리 위에 떠 있는 것이
    # 바닥으로 읽힌 칸(높이 1.5m 이상)은 땅이 아니므로 뺀다.
    terrain = has_ground & ((ground < 1.5) | hill)
    flags = walkable.astype(np.uint8) | (solid.astype(np.uint8) << 1) | (terrain.astype(np.uint8) << 2)
    Image.fromarray(np.stack([(code & 255).astype(np.uint8), flags, (code >> 8).astype(np.uint8)], axis=-1), "RGB").save(
        os.path.join(WORK_DIR, "walk.png"), optimize=True)
    # 방 서버용: 걸을 수 있는지만 담은 작은 파일 (칸 하나에 1비트)
    with open(os.path.join(WORK_DIR, "walk-mask.bin"), "wb") as f:
        f.write(np.packbits(walkable.ravel()).tobytes())

    def web_rect(r):
        return [r[0] - ORIGIN[0], r[1] - ORIGIN[0], ORIGIN[1] - r[3], ORIGIN[1] - r[2]]   # [minX, maxX, minZ, maxZ]

    meta = {
        "minX": min_x, "minZ": min_z, "cell": WALK_CELL, "width": width, "height": height,
        "heightBase": HEIGHT_BASE, "heightStep": HEIGHT_STEP,
        "spawn": [min_x + (sx + 0.5) * WALK_CELL, min_z + (sz + 0.5) * WALK_CELL],
        "walkable_m2": float(walkable.sum() * WALK_CELL ** 2),
        "maxStep": MAX_STEP,
        "stairs": stairs_out,
        "channel": web_rect([CHANNEL["x0"], CHANNEL["x1"], CHANNEL["y0"], CHANNEL["y1"]]) if CHANNEL is not None else [0, 0, 0, 0],
        "crosswalks": [{"name": name, "corners": [[round(x, 2), round(z, 2)] for x, z in web_xz(corners)]}
                       for name, corners in CROSSWALKS],
        "districts": {name: [web_rect(r) for r in DISTRICTS[name]] for name in USED_DISTRICTS},
        # 처음부터 받는 구역: 입장하는 자리가 있는 칸
        "home": DISTRICT_NAMES[int(district_of(np.array([min_x + (sx + 0.5) * WALK_CELL + ORIGIN[0]]),
                                               np.array([ORIGIN[1] - (min_z + (sz + 0.5) * WALK_CELL)]))[0])],
        # 에셋의 땅이 있는 범위 [minX, maxX, minZ, maxZ]
        "land": web_rect([ZONE[0], ZONE[1], ZONE[2], ZONE[3]]),
        # 에셋의 땅 전체 [minX, maxX, minZ, maxZ]. 바깥 눈밭과 물이 이 범위를 기준으로 깔린다(걷는 구역보다 넓은 맵에서만 land와 다르다)
        "outer": web_rect(LAND),
        # 모델 밑에 까는 눈밭 판(물길만 비운다)의 네모들 [minX, maxX, minZ, maxZ]
        "under": [[round(v, 2) for v in web_rect(r)] for r in under_ground_rects()],
    }
    # 제설한 도로 지도(road.png)의 자리와 값의 뜻. 차도가 없는 맵에는 이 항목이 없다
    road_meta = write_road_map()
    if road_meta is not None:
        meta["road"] = road_meta
    json.dump(meta, open(os.path.join(WORK_DIR, "walk.json"), "w"))
    # 눈으로 확인하는 그림: 흰색 = 걸을 수 있음, 빨강 = 막힘, 파랑 = 건물 안, 노랑 = 횡단보도, 하늘색 = 물가
    preview = np.zeros((height, width, 3), dtype=np.uint8) + 40
    preview[allowed] = (90, 90, 100)
    preview[solid] = (70, 90, 150)
    preview[allowed & blocked] = (200, 70, 70)
    preview[dropped] = (240, 150, 40)
    preview[walkable] = (235, 235, 240)
    preview[walkable & crossing] = (250, 220, 90)
    preview[walkable & (ground < -1.0)] = (140, 200, 240)
    preview[walkable & hill] = (170, 235, 170)
    preview[water] = (40, 70, 160)
    preview[max(sz - 2, 0):sz + 3, max(sx - 2, 0):sx + 3] = (60, 200, 90)
    Image.fromarray(preview).save(os.path.join(WORK_DIR, "walk_preview.png"))
    log("walk grid: %dx%d cells, walkable %.0f m2, spawn (%.1f, %.1f)"
        % (width, height, meta["walkable_m2"], meta["spawn"][0], meta["spawn"][1]))


build_walk_grid()

# ---------------------------------------------------------------- 나무와 불빛의 자리

def cluster_boxes(mask, cell=1.0):
    """가까이 붙은 조각들을 한 덩어리로 묶어, 덩어리마다 (가운데 x, y, 바닥 z, 높이, 반지름)을 돌려준다."""
    ids = np.flatnonzero(mask)
    if len(ids) == 0:
        return []
    boxes = place_box[ids]
    x0, y0 = boxes[:, 0].min() - 2, boxes[:, 1].min() - 2
    w = int((boxes[:, 3].max() - x0) / cell) + 3
    h = int((boxes[:, 4].max() - y0) / cell) + 3
    grid = np.zeros((h, w), dtype=bool)
    cx = ((0.5 * (boxes[:, 0] + boxes[:, 3]) - x0) / cell).astype(int)
    cy = ((0.5 * (boxes[:, 1] + boxes[:, 4]) - y0) / cell).astype(int)
    grid[cy, cx] = True
    labels, count = ndimage.label(ndimage.binary_dilation(grid, iterations=1))
    which = labels[cy, cx]
    out = []
    for label in range(1, count + 1):
        b = boxes[which == label]
        lo, hi = b[:, :3].min(axis=0), b[:, 3:].max(axis=0)
        out.append((float(0.5 * (lo[0] + hi[0])), float(0.5 * (lo[1] + hi[1])), float(lo[2]),
                    float(hi[2] - lo[2]), float(0.5 * max(hi[0] - lo[0], hi[1] - lo[1]))))
    return out


trees = []
for x, y, z, height, radius in cluster_boxes(in_layers(*LAYERS_PLANT) & (d <= 160)):
    # 키가 3m를 넘고 너무 넓지 않은 덩어리만 나무로 본다(낮은 것은 풀과 울타리 나무)
    if height >= 3.0 and radius <= 9.0:
        p = to_web(np.array([x, y, z]))
        trees.append([round(float(p[0]), 2), round(float(max(p[1], 0.0)), 2), round(float(p[2]), 2),
                      round(height, 2), round(radius, 2)])
lights = []
for x, y, z, height, radius in cluster_boxes(in_layers(LAYER_LIGHT) & (d <= 200), cell=0.5):
    p = to_web(np.array([x, y, z + height * 0.5]))
    lights.append([round(float(p[0]), 2), round(float(p[1]), 2), round(float(p[2]), 2)])
# 모델에서 뺀 가로등의 자리: 넷째 값 1은 '여기에 사이트의 가로등을 세운다'는 뜻이고, 높이는 바닥의 높이다.
lamp_posts = 0
for x, y, z, height, radius in cluster_boxes(is_lamp & (d <= 30), cell=0.5):
    p = to_web(np.array([x, y, z]))
    lights.append([round(float(p[0]), 2), round(float(p[1]), 2), round(float(p[2]), 2), 1])
    lamp_posts += 1
json.dump(trees, open(os.path.join(WORK_DIR, "trees.json"), "w"))
json.dump(lights, open(os.path.join(WORK_DIR, "lights.json"), "w"))
log("trees: %d, lights: %d (lamp posts %d)" % (len(trees), len(lights), lamp_posts))

json.dump({
    "origin_skp": list(ORIGIN),
    "zone_skp": ZONE,
    "scenes": scene_stats,
    "triangles_before": int(triangles_in),
    "triangles_after": int(total_tris),
    "trees": len(trees),
    "lights": len(lights),
}, open(os.path.join(WORK_DIR, "build_report.json"), "w"), indent=1)
log("done")
