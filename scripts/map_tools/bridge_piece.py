# 버스 장면에 쓰는 반포대교의 한 토막을 작은 glb로 떼어 낸다.
#
# 쓰는 법: python scripts/map_tools/bridge_piece.py <반포 맵의 작업 폴더> <만들 파일(public/bus/bridge.glb)> [시작 m=180] [길이 m=120]
#
# 하는 일
#  1) 반포 맵의 모델(작업 폴더의 */scene.gltf)에서 다리 윗길(높이 11m 위)의 삼각형을 모은다.
#  2) 윗길이 뻗은 방향을 구하고(주성분), 그 방향으로 '시작'부터 '길이'만큼의 토막을 자른다(삼각형을 자르는 면에서 잘라 낸다).
#  3) 토막을 제자리 좌표(x: 길의 옆, y: 윗면이 0, z: 길을 따라 0~길이)로 옮기고, 재질의 색을 꼭짓점 색으로 구워 glb 하나로 쓴다.
#     텍스처는 넣지 않는다(재질의 바탕색, 그림이 있으면 그림의 평균색). 그래서 파일이 작고 그리기 한 번으로 끝난다.
# 버스 장면은 이 토막을 길을 따라 이어 붙여(같은 토막의 되풀이) 긴 다리로 보여 준다.
# 화면에 다리의 길이, 폭, 삼각형 수를 적는다(다리 메시 보고용).
import json
import os
import struct
import sys

import numpy as np
from PIL import Image

build, out = sys.argv[1], sys.argv[2]
START = float(sys.argv[3]) if len(sys.argv) > 3 else 180.0
LENGTH = float(sys.argv[4]) if len(sys.argv) > 4 else 120.0
# 다리의 가운데 선을 처음 어림한 두 점(웹 좌표 x, z): 남쪽 강가와 북쪽
A0 = np.array([83.0, -140.0])
B0 = np.array([40.0, -257.0])
DECK_MIN_Y = 11.0

axis = (B0 - A0) / np.linalg.norm(B0 - A0)
side = np.array([-axis[1], axis[0]])
tris, cols = [], []
color_cache = {}


def material_color(gltf, folder, index):
    key = (folder, index)
    if key in color_cache:
        return color_cache[key]
    mat = gltf["materials"][index]
    pbr = mat.get("pbrMetallicRoughness", {})
    color = np.array(pbr.get("baseColorFactor", [1, 1, 1, 1])[:3], dtype=np.float64)
    tex = pbr.get("baseColorTexture")
    if tex is not None:
        image = gltf["images"][gltf["textures"][tex["index"]]["source"]]
        try:
            pix = np.asarray(Image.open(os.path.join(build, folder, image["uri"])).convert("RGB").resize((8, 8)), dtype=np.float64) / 255
            # sRGB 그림의 평균색을 선형 색으로 바꿔 곱한다
            color = color * (pix.reshape(-1, 3).mean(axis=0) ** 2.2)
        except Exception:
            pass
    color_cache[key] = color
    return color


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
        data = np.frombuffer(blob, dtype=dtype, count=acc["count"] * width, offset=view.get("byteOffset", 0) + acc.get("byteOffset", 0))
        return data.reshape(-1, width) if width > 1 else data

    for node in gltf["nodes"]:
        if "mesh" not in node or node.get("extras", {}).get("group") != "near":
            continue
        for prim in gltf["meshes"][node["mesh"]]["primitives"]:
            pos = read(prim["attributes"]["POSITION"]).astype(np.float64)
            idx = read(prim["indices"]).astype(np.int64).reshape(-1, 3)
            t = pos[idx]
            c = t.mean(axis=1)
            rel = c[:, [0, 2]] - A0
            keep = (np.abs(rel @ side) < 32) & (rel @ axis > -320) & (rel @ axis < 800) & (t[:, :, 1].min(axis=1) > DECK_MIN_Y)
            if keep.any():
                tris.append(t[keep])
                cols.append(np.tile(material_color(gltf, folder, prim["material"]) if "material" in prim else np.ones(3), (int(keep.sum()), 1)))
tris = np.concatenate(tris)
cols = np.concatenate(cols)

# 윗길이 뻗은 방향: 삼각형 가운데 점들의 주성분
cent = tris.mean(axis=1)[:, [0, 2]]
mean = cent.mean(axis=0)
_, _, vt = np.linalg.svd(cent - mean, full_matrices=False)
axis = vt[0] if vt[0] @ (B0 - A0) > 0 else -vt[0]
side = np.array([-axis[1], axis[0]])
along = (tris[:, :, [0, 2]] - A0) @ axis
off = (tris[:, :, [0, 2]] - A0) @ side
mid = np.median(off)
flat_top = np.percentile(tris[:, :, 1], 50)
print("다리 윗길: 방향 (%.3f, %.3f), 길이 %.0fm (%.0f ~ %.0f), 폭 %.1fm, 높이 %.1f ~ %.1fm, 삼각형 %d개" % (
    axis[0], axis[1], along.max() - along.min(), along.min(), along.max(),
    np.percentile(off, 99) - np.percentile(off, 1), tris[:, :, 1].min(), tris[:, :, 1].max(), len(tris)))
for a0 in range(int(along.min() // 100) * 100, int(along.max()), 100):
    m = (along.mean(axis=1) >= a0) & (along.mean(axis=1) < a0 + 100)
    print("  %5d ~ %5d m: 삼각형 %5d개, 옆으로 %.1f ~ %.1f" % (a0, a0 + 100, m.sum(), off[m].min() - mid if m.any() else 0, off[m].max() - mid if m.any() else 0))

# 제자리 좌표로 옮긴다: x = 길의 옆(오른쪽이 +), y = 높이, z = 길을 따라
local = np.stack([off - mid, tris[:, :, 1], along - START], axis=2)


def clip(polys, colors, value, keep_above):
    """다각형들을 z = value 면에서 잘라 한쪽만 남긴다."""
    out_p, out_c = [], []
    for poly, color in zip(polys, colors):
        d = (poly[:, 2] - value) * (1 if keep_above else -1)
        if (d >= 0).all():
            out_p.append(poly)
            out_c.append(color)
            continue
        if (d < 0).all():
            continue
        pts = []
        n = len(poly)
        for i in range(n):
            a, b = poly[i], poly[(i + 1) % n]
            da, db = d[i], d[(i + 1) % n]
            if da >= 0:
                pts.append(a)
            if (da >= 0) != (db >= 0):
                pts.append(a + (b - a) * (da / (da - db)))
        if len(pts) >= 3:
            out_p.append(np.array(pts))
            out_c.append(color)
    return out_p, out_c


near = (local[:, :, 2].max(axis=1) > 0) & (local[:, :, 2].min(axis=1) < LENGTH)
polys, colors = clip(list(local[near]), list(cols[near]), 0.0, True)
polys, colors = clip(polys, colors, LENGTH, False)
positions, vcolors = [], []
for poly, color in zip(polys, colors):
    for i in range(1, len(poly) - 1):
        positions += [poly[0], poly[i], poly[i + 1]]
        vcolors += [color] * 3
positions = np.array(positions, dtype=np.float64)
# 윗면(차도)의 높이를 0으로 맞춘다: 위를 보는 넓은 면들의 높이
tri = positions.reshape(-1, 3, 3)
normal = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
area = np.linalg.norm(normal, axis=1) / 2
up = normal[:, 1] / np.maximum(np.linalg.norm(normal, axis=1), 1e-9)
tops = (np.abs(up) > 0.95) & (area > 1)
heights = np.round(tri[tops][:, :, 1].mean(axis=1), 1)
values, counts = np.unique(heights, return_counts=True)
weights = np.array([area[tops][heights == v].sum() for v in values])
deck_y = float(values[np.argmax(weights)])
positions[:, 1] -= deck_y
print("토막: %.0f ~ %.0f m, 삼각형 %d개, 차도 높이 %.1fm, 옆으로 %.1f ~ %.1f, 높이 %.1f ~ %.1f" % (
    START, START + LENGTH, len(positions) // 3, deck_y, positions[:, 0].min(), positions[:, 0].max(), positions[:, 1].min(), positions[:, 1].max()))
for v, w in sorted(zip(values, weights), key=lambda p: -p[1])[:5]:
    print("  위를 보는 면: 높이 %.1fm, 넓이 %.0fm2" % (v, w))

# 면마다 평평한 법선
tri = positions.reshape(-1, 3, 3)
normal = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
normals = np.repeat(normal, 3, axis=0)

pos32 = positions.astype(np.float32)
nor32 = normals.astype(np.float32)
col8 = np.clip(np.array(vcolors) * 255 + 0.5, 0, 255).astype(np.uint8)
col8 = np.column_stack([col8, np.full(len(col8), 255, dtype=np.uint8)])
chunks = [pos32.tobytes(), nor32.tobytes(), col8.tobytes()]
views, offset = [], 0
for chunk in chunks:
    views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(chunk), "target": 34962})
    offset += len(chunk)
count = len(pos32)
doc = {
    "asset": {"version": "2.0", "generator": "christmas-seoul bridge_piece.py"},
    "scene": 0,
    "scenes": [{"nodes": [0]}],
    "nodes": [{"mesh": 0, "name": "bridge"}],
    "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "COLOR_0": 2}, "material": 0}]}],
    "materials": [{"name": "bridge", "pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0, "roughnessFactor": 0.9}, "doubleSided": True}],
    "buffers": [{"byteLength": offset}],
    "bufferViews": views,
    "accessors": [
        {"bufferView": 0, "componentType": 5126, "count": count, "type": "VEC3", "min": pos32.min(axis=0).tolist(), "max": pos32.max(axis=0).tolist()},
        {"bufferView": 1, "componentType": 5126, "count": count, "type": "VEC3"},
        {"bufferView": 2, "componentType": 5121, "normalized": True, "count": count, "type": "VEC4"},
    ],
    "extras": {"length": LENGTH},
}
text = json.dumps(doc, separators=(",", ":")).encode("utf-8")
text += b" " * (-len(text) % 4)
binary = b"".join(chunks)
binary += b"\0" * (-len(binary) % 4)
with open(out, "wb") as f:
    f.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(text) + 8 + len(binary)))
    f.write(struct.pack("<I4s", len(text), b"JSON"))
    f.write(text)
    f.write(struct.pack("<I4s", len(binary), b"BIN\0"))
    f.write(binary)
print("썼다:", out, "%.0fKB" % (os.path.getsize(out) / 1024))
