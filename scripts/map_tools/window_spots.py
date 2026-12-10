# 창문 속 풍경을 붙일 벽 자리를 찾는다: 걷는 길에 면한 건물 벽 가운데 평평한 곳을 골라 windows.ts를 쓴다.
#
# 쓰는 법: python scripts/map_tools/window_spots.py <모델 작업 폴더> <만들 파일(src/maps/<이름표>/windows.ts)> [개수] [맵의 이름표]
# 맵의 이름표를 적으면 scripts/map_settings/<이름표>.py 의 WINDOW_SKIP(창을 붙이지 않을 자리)을 읽는다.
# 끝에 list 를 붙이면 평평한 벽을 모두 화면에 적는다(어느 자리를 뺄지 정할 때 쓴다).
#
# 하는 일
#  1) 걷는 구역 지도(walk.png)에서 '건물 벽에 붙어 있고 앞이 트인 자리'를 모은다(사이트가 가게 문을 찾는 방법과 같다).
#  2) 그 자리에서 벽 쪽으로 광선을 아홉 줄 쏘아(창문 크기의 네모에 3x3), 모델의 벽이 실제로 평평한지 확인한다.
#     튀어나온 간판, 기둥, 모서리, 계단이 걸리면 그 자리는 버린다. 벽이 향한 방향도 여기서 정확히 구한다.
#     문화재(gate 무리: 흥인지문과 성곽)의 벽과 WINDOW_SKIP 안의 벽도 버린다.
#  3) 처음 서는 자리 가까이(150m 안)에 절반, 나머지는 350m 안에 고루 퍼지게 고른다(모자라면 더 먼 곳에서도 찾는다).
# 모델을 다시 만들면 벽의 자리가 조금 달라질 수 있으니 이 도구도 다시 돌린다.
import json
import math
import os
import sys

import numpy as np
from PIL import Image

build, out_ts = sys.argv[1], sys.argv[2]
WANT = int(sys.argv[3]) if len(sys.argv) > 3 else 18
MAP_NAME = sys.argv[4] if len(sys.argv) > 4 else ""
SHOW_LIST = sys.argv[-1] == "list"

# 창을 붙이지 않을 자리: (웹 좌표 x, z, 반지름 m). 옹벽, 역 입구, 화장실처럼 집이나 가게가 아닌 벽을 뺀다
WINDOW_SKIP = []
if MAP_NAME and MAP_NAME != "list":
    _path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "map_settings", MAP_NAME + ".py")
    _settings = {}
    exec(compile(open(_path, encoding="utf-8").read(), _path, "exec"), _settings)
    WINDOW_SKIP = _settings.get("WINDOW_SKIP", [])

# 창문의 크기(m): 가로, 세로, 창턱의 높이(바닥에서). 사이트의 WindowScenes.tsx와 같아야 한다
WIN_W, WIN_H, SILL = 1.5, 1.2, 0.95
# 틀까지 넣은 네모가 벽에 온전히 붙는지 본다
FRAME = 0.14
# 창문끼리 떨어져 있어야 하는 거리(m)
SPACING = 20.0
# 장면의 종류 수(트리, 벽난로, 식탁의 가족, 창가의 고양이, TV, 눈꽃 장식)
KINDS = 6

meta = json.load(open(os.path.join(build, "walk.json"), encoding="utf-8"))
pix = np.array(Image.open(os.path.join(build, "walk.png")).convert("RGB"))
flags = pix[..., 1]
walk = (flags & 1) > 0
solid = (flags & 2) > 0
height = meta["heightBase"] + (pix[..., 0].astype(np.int32) | (pix[..., 2].astype(np.int32) << 8)) * meta["heightStep"]
CELL, MINX, MINZ = meta["cell"], meta["minX"], meta["minZ"]
GW, GH = meta["width"], meta["height"]


def cell_of(x, z):
    return int((x - MINX) / CELL), int((z - MINZ) / CELL)


def at(grid, x, z):
    cx, cz = cell_of(x, z)
    return bool(grid[cz, cx]) if 0 <= cx < GW and 0 <= cz < GH else False


# ---------- 1) 벽 앞의 자리 ----------
candidates = []
step = 4
zs, xs = np.nonzero(walk[::step, ::step])
for cz, cx in zip(zs * step, xs * step):
    x = MINX + (cx + 0.5) * CELL
    z = MINZ + (cz + 0.5) * CELL
    sx = sz = 0.0
    hits = 0
    for i in range(8):
        a = i / 8 * math.pi * 2
        if at(solid, x + math.sin(a) * 1.25, z + math.cos(a) * 1.25):
            sx += math.sin(a)
            sz += math.cos(a)
            hits += 1
    length = math.hypot(sx, sz)
    if hits < 2 or length < 1.2:
        continue
    nx, nz = -sx / length, -sz / length
    # 벽 앞으로 4m는 트여 있어야 한다(걸어가며 볼 수 있는 자리)
    if not all(at(walk, x + nx * d, z + nz * d) for d in (1.0, 2.0, 3.0, 4.0)):
        continue
    candidates.append((x, float(height[cz, cx]), z, nx, nz))
print("벽 앞의 자리:", len(candidates))

# ---------- 모델의 삼각형(가까이에서 보이는 것만) ----------
tris = []
gate_parts = []
for folder in sorted(os.listdir(build)):
    path = os.path.join(build, folder, "scene.gltf")
    if not os.path.exists(path):
        continue
    gltf = json.load(open(path, encoding="utf-8"))
    blob = np.fromfile(os.path.join(build, folder, gltf["buffers"][0]["uri"]), dtype=np.uint8)

    def read(index):
        acc = gltf["accessors"][index]
        view = gltf["bufferViews"][acc["bufferView"]]
        dtype = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[acc["componentType"]]
        width = {"VEC3": 3, "SCALAR": 1, "VEC2": 2, "VEC4": 4}[acc["type"]]
        start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        data = np.frombuffer(blob, dtype=dtype, count=acc["count"] * width, offset=start)
        return data.reshape(-1, width) if width > 1 else data

    for node in gltf["nodes"]:
        if "mesh" not in node or node.get("extras", {}).get("group") not in ("near", "gate"):
            continue
        for prim in gltf["meshes"][node["mesh"]]["primitives"]:
            pos = read(prim["attributes"]["POSITION"]).astype(np.float64)
            idx = read(prim["indices"]).astype(np.int64).reshape(-1, 3)
            tris.append(pos[idx])
            gate_parts.append(np.full(len(idx), node["extras"]["group"] == "gate"))
tris = np.concatenate(tris)
is_gate = np.concatenate(gate_parts)
tmin, tmax = tris.min(axis=1), tris.max(axis=1)
print("삼각형:", len(tris))


def cast(origins, direction, pool):
    """광선 여러 줄(origins, 같은 방향)을 삼각형 무리(pool)에 쏜다. 줄마다 가장 가까이 맞은 거리와 그 삼각형의 번호(안 맞으면 inf, -1)."""
    a, b, c = pool[:, 0], pool[:, 1], pool[:, 2]
    e1, e2 = b - a, c - a
    p = np.cross(direction, e2)
    det = (e1 * p).sum(axis=1)
    ok = np.abs(det) > 1e-9
    inv = np.where(ok, 1.0 / np.where(ok, det, 1.0), 0.0)
    best = np.full(len(origins), np.inf)
    which = np.full(len(origins), -1)
    for i, origin in enumerate(origins):
        t = origin - a
        u = (t * p).sum(axis=1) * inv
        q = np.cross(t, e1)
        v = (q * direction).sum(axis=1) * inv
        dist = (e2 * q).sum(axis=1) * inv
        hit = ok & (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (dist > 0.02)
        if hit.any():
            j = np.argmin(np.where(hit, dist, np.inf))
            best[i], which[i] = dist[j], j
    return best, which


def probe(x, y, z, nx, nz):
    """벽 앞의 자리에서 창문 자리를 찾는다. 평평한 벽이면 (창 가운데의 자리, 바깥을 향한 방향)을, 아니면 None을 돌려준다."""
    near = (tmin[:, 0] < x + 4) & (tmax[:, 0] > x - 4) & (tmin[:, 2] < z + 4) & (tmax[:, 2] > z - 4) & (tmax[:, 1] > y) & (tmin[:, 1] < y + 4)
    pool = tris[near]
    pool_gate = is_gate[near]
    if len(pool) == 0:
        return None
    cy = y + SILL + WIN_H / 2
    for attempt in range(2):
        tx, tz = nz, -nx  # 벽을 따라가는 방향
        half_w, half_h = WIN_W / 2 + FRAME, WIN_H / 2 + FRAME
        origins = np.array([[x + nx * 0.5 + tx * u * half_w, cy + v * half_h, z + nz * 0.5 + tz * u * half_w] for v in (-1, 0, 1) for u in (-1, 0, 1)])
        dist, which = cast(origins, np.array([-nx, 0.0, -nz]), pool)
        if not np.isfinite(dist).all() or dist.min() < 0.25 or dist.max() > 3.0:
            return None
        # 가운데에 맞은 삼각형의 방향으로 벽이 향한 쪽을 정확히 구한다
        if pool_gate[which[4]]:
            return None  # 문화재의 벽에는 창을 내지 않는다
        tri = pool[which[4]]
        normal = np.cross(tri[1] - tri[0], tri[2] - tri[0])
        normal /= max(np.linalg.norm(normal), 1e-9)
        if abs(normal[1]) > 0.12:
            return None  # 기운 면(지붕, 비탈)
        flat = np.array([normal[0], normal[2]])
        flat /= np.linalg.norm(flat)
        if flat[0] * nx + flat[1] * nz < 0:
            flat = -flat
        if flat[0] * nx + flat[1] * nz < 0.8:
            return None
        if attempt == 0:
            # 구한 방향으로 다시 쏘아서 평평한지 본다
            hit = origins[4] + np.array([-nx, 0.0, -nz]) * dist[4]
            x, z = hit[0] + flat[0] * 0.5, hit[2] + flat[1] * 0.5
            nx, nz = float(flat[0]), float(flat[1])
            continue
        if dist.max() - dist.min() > 0.05:
            return None
        hit = origins[4] + np.array([-nx, 0.0, -nz]) * dist[4]
        if any((hit[0] - sx) ** 2 + (hit[2] - sz) ** 2 < r * r for sx, sz, r in WINDOW_SKIP):
            return None
        return (float(hit[0]), float(cy), float(hit[2]), nx, nz)
    return None


# ---------- 2) 평평한 벽만 남긴다 ----------
# 먼저 6m마다 하나씩으로 줄인다(광선을 쏘는 데 시간이 걸린다)
rng = np.random.default_rng(20261224)
order = rng.permutation(len(candidates))
thinned = []
for i in order:
    c = candidates[i]
    if all((c[0] - o[0]) ** 2 + (c[2] - o[2]) ** 2 > 36 for o in thinned):
        thinned.append(c)
good = []
for c in thinned:
    spot = probe(*c)
    if spot:
        good.append(spot)
print("평평한 벽:", len(good), "/", len(thinned))
if SHOW_LIST:
    for s in good:
        print("  x %.1f  z %.1f  높이 %.1f  방향 (%.2f, %.2f)" % (s[0], s[2], s[1], s[3], s[4]))

# ---------- 3) 고른다 ----------
spawn = meta["spawn"]
good.sort(key=lambda s: (s[0] - spawn[0]) ** 2 + (s[2] - spawn[1]) ** 2)
chosen = []


def far_enough(s):
    return all((s[0] - o[0]) ** 2 + (s[2] - o[2]) ** 2 > SPACING ** 2 for o in chosen)


def from_spawn(s):
    return math.hypot(s[0] - spawn[0], s[2] - spawn[1])


# 처음 서는 자리 가까이(150m 안)에서 절반: 가까운 것부터
for s in good:
    if len(chosen) >= (WANT + 1) // 2 or from_spawn(s) > 150:
        break
    if far_enough(s):
        chosen.append(s)
# 나머지는 이미 고른 것에서 가장 먼 자리부터 고른다. 사람이 잘 가지 않는 맵의 끝까지 가지 않게, 먼저 350m 안에서 찾는다
for limit in (350, 1e9):
    while len(chosen) < WANT:
        rest = [s for s in good if from_spawn(s) <= limit and far_enough(s)]
        if not rest:
            break
        chosen.append(max(rest, key=lambda s: min([(s[0] - o[0]) ** 2 + (s[2] - o[2]) ** 2 for o in chosen] or [1e12])))
print("고른 창문:", len(chosen))

lines = [
    "// 창문 속 풍경을 붙이는 벽의 자리. scripts/map_tools/window_spots.py가 만든다(손으로 고치지 않는다).",
    "// 모델을 다시 만들면 이 파일도 다시 만든다. x, y, z는 창 가운데의 벽 위 자리, nx, nz는 벽에서 길 쪽으로 나오는 방향,",
    "// kind는 장면의 종류(0 트리, 1 벽난로, 2 식탁의 가족, 3 창가의 고양이, 4 TV, 5 눈꽃 장식)다.",
    "import type { WindowSpot } from '../../world/placeTypes'",
    "",
    "export const WINDOW_SPOTS: WindowSpot[] = [",
]
kinds = [int(k) for k in rng.permutation(KINDS)]
for i, (x, y, z, nx, nz) in enumerate(chosen):
    lines.append("  { x: %.2f, y: %.2f, z: %.2f, nx: %.3f, nz: %.3f, kind: %d }," % (x, y, z, nx, nz, kinds[i % KINDS]))
lines.append("]")
open(out_ts, "w", encoding="utf-8").write("\n".join(lines) + "\n")
print("썼다:", out_ts)
