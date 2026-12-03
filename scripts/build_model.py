# -*- coding: utf-8 -*-
"""
웹용 모델 만들기 (3차).

skp_export.py가 뽑은 묶음(export.json, geometry.npz, textures/)을 읽어서
걷는 구역 주변만 남기고, 멀수록 가볍게 줄여 glTF 파일로 만든다.

  python scripts/build_model.py <묶음 폴더> <훑어보기 폴더> <작업 폴더>

만드는 것(작업 폴더 안):
  scene.gltf, scene.bin, tex/   아직 압축하지 않은 모델 (뒤에 gltf-transform으로 압축한다)
  walk.json, walk.bin           걸을 수 있는 구역의 격자 지도와 바닥 높이
  trees.json                    나무 자리 (코드로 만든 나무를 세울 곳)
  lights.json                   가로등 불빛 자리
  build_report.json             무엇을 얼마나 남겼는지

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

# ---------------------------------------------------------------- 설정

# 세계의 원점: 문 동쪽 광장. skp 좌표(m)의 이 점이 웹에서 (0, 0, 0)이 된다.
ORIGIN = (430.0, 474.0, 0.10)

# 구역에서의 거리(m)로 나눈 네 구간
NEAR_M, MID_M = 40.0, 120.0
GROUPS = ("gate", "near", "mid", "far")

# 입장 위치 (skp 좌표, m)
SPAWN = (428.0, 470.0)
# 문 동쪽 광장의 한 점: 훑어보기 지도에서 여기와 이어진 바닥(포장 + 잔디)을 걷는 구역으로 본다
PLAZA_SEED = (418.0, 486.0)
ROAD_MATERIAL = "DP2_mat_004"   # 차도의 아스팔트
WALK_CELL = 0.25                # 걷는 구역 격자 한 칸의 크기(m)

# 줄일 때 허용하는 모양의 어긋남(m): 가까울수록 엄격하다
SIMPLIFY_ERROR = {"gate": 0.012, "near": 0.05, "mid": 0.25, "far": 1.5}

# 텍스처의 긴 변 최대 화소: 문은 크게, 멀수록 작게
TEXTURE_SIZE = {"gate": 1024, "zone": 512, "near": 256, "mid": 128}

# 이 넓이(m²)보다 적게 쓰인 재질은 텍스처 없이 단색으로 칠한다(재질 수를 줄이려는 것)
FLAT_BELOW_AREA = {"gate": 0.5, "near": 8.0, "mid": 120.0}

LAYER_GATE = "02. 건물_흥인지문"
LAYERS_BUILDING = ("02. 건물", "02. 건물_더미", "04. 외곽 평면 건물")
LAYERS_SHOP = ("05. 소품 : 상가",)
LAYERS_PROP = ("05. 소품 : 도로", "05. 소품")
LAYERS_STREAM = ("01. 청계천", "03. 돌")
LAYER_GROUND = "00. 대지"
LAYER_PLANT = "03. 식물"
LAYER_LIGHT = "99. 조명 빛"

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
ZONE = report["zone"]
# 구역을 넓힐 때: 환경 변수 ZONE="서쪽,동쪽,남쪽,북쪽"(skp 좌표, m)을 주면 묶음에 적힌 구역 대신 그 네모를 쓴다.
if os.environ.get("ZONE"):
    ZONE = [float(v) for v in os.environ["ZONE"].split(",")]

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
if os.environ.get("ZONE"):
    # 새 구역에서의 거리를 다시 잰다: 물체를 감싼 상자와 구역 네모 사이의 수평 거리
    gap_x = np.maximum(np.maximum(ZONE[0] - place_box[:, 3], place_box[:, 0] - ZONE[1]), 0.0)
    gap_y = np.maximum(np.maximum(ZONE[2] - place_box[:, 4], place_box[:, 1] - ZONE[3]), 0.0)
    place_dist = np.hypot(gap_x, gap_y).astype(place_dist.dtype)
log("loaded: %d meshes, %d triangles, %d placements" % (len(mesh_tri_offset) - 1, len(tri_pos), len(place_mesh)))


def in_layers(*names):
    return np.isin(place_layer, [LAYER[n] for n in names if n in LAYER])


# ---------------------------------------------------------------- 무엇을 남길지

size = (place_box[:, 3:] - place_box[:, :3]).max(axis=1)
top_z = place_box[:, 5]
d = place_dist

is_gate = in_layers(LAYER_GATE)
in_zone = d <= 1.0
keep = is_gate.copy()

# 건물: 가까우면 전부, 멀면 큰 덩어리만. 아주 멀리는 높은 건물만 남겨 하늘선을 만든다.
building = in_layers(*LAYERS_BUILDING) | (place_layer == -1)
keep |= building & ((d <= MID_M) | ((d <= 220) & (size >= 6.5)) | ((d <= 600) & (top_z >= 35) & (size >= 10.0)))

# 땅
keep |= in_layers(LAYER_GROUND) & (d <= 300)

# 청계천 쪽 구조물과 돌: 잘게 나뉜 조각이 많아서 멀수록 큰 것만
keep |= in_layers(*LAYERS_STREAM) & ((in_zone & (size >= 0.3)) | ((d <= NEAR_M) & (size >= 1.0))
                                     | ((d <= MID_M) & (size >= 2.5)) | ((d <= 220) & (size >= 10.0)))

# 가게 소품(간판, 차양 등)과 거리 소품: 멀수록 큰 것만
keep |= in_layers(*LAYERS_SHOP) & ((in_zone & (size >= 0.3)) | ((d <= NEAR_M) & (size >= 1.2))
                                   | ((d <= MID_M) & (size >= 2.5)) | ((d <= 200) & (size >= 6.0)))
keep |= in_layers(*LAYERS_PROP) & ((in_zone & (size >= 0.25)) | ((d <= NEAR_M) & (size >= 0.8))
                                   | ((d <= MID_M) & (size >= 2.0)) | ((d <= 200) & (size >= 6.0)))

# 구간: 0 문, 1 가까이, 2 중간, 3 멀리
place_group = np.where(is_gate, 0, np.where(d <= NEAR_M, 1, np.where(d <= MID_M, 2, 3))).astype(np.int8)
kept = np.flatnonzero(keep)
log("kept %d of %d placements" % (len(kept), len(keep)))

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


def prepare(mesh, group):
    key = (mesh, group)
    cached = prepared.get(key)
    if cached is not None:
        return cached
    result = []
    for vertices, indices, material, area in base_parts(mesh):
        idx = simplify(vertices[:, :3], indices, SIMPLIFY_ERROR[GROUPS[group]])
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
mat_area = np.zeros((4, n_mat))
mat_near_use = np.full(n_mat, np.inf)
scale2 = np.abs(np.linalg.det(place_matrix[:, :, :3])) ** (2.0 / 3.0)

order = kept[np.lexsort((place_group[kept], place_mesh[kept]))]
key_sorted = place_mesh[order].astype(np.int64) * 4 + place_group[order]
bounds = np.flatnonzero(np.r_[True, key_sorted[1:] != key_sorted[:-1], True])
log("measuring material use over %d (mesh, group) sets" % (len(bounds) - 1))
for b in range(len(bounds) - 1):
    ids = order[bounds[b]:bounds[b + 1]]
    mesh, group = int(place_mesh[ids[0]]), int(place_group[ids[0]])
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
    if group < 2:
        return 0
    angle = np.arctan2(center_web[:, 2], center_web[:, 0])
    return ((angle + np.pi) / (2 * np.pi) * 6).astype(np.int32) % 6


log("baking %d placements" % len(kept))
tri_by_layer = np.zeros((4, len(layer_names) + 1), dtype=np.int64)   # [구간][레이어+1] → 줄인 뒤 삼각형 수
last = time.time()
triangles_in = 0
for b in range(len(bounds) - 1):
    ids = order[bounds[b]:bounds[b + 1]]
    mesh, group = int(place_mesh[ids[0]]), int(place_group[ids[0]])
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
            use_sectors = sectors if kind != "tex" else np.zeros_like(sectors)
            for sector in np.unique(use_sectors):
                pick = np.flatnonzero((inherited == material) & (use_sectors == sector))
                if len(pick) == 0:
                    continue
                # 텍스처가 있는 묶음은 방향별로 나누지 않는다(그리는 횟수가 너무 늘어난다).
                bucket = buckets.setdefault(
                    (group_name, kind, tex_material, 0 if kind == "tex" else int(sector)), Bucket())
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
    if time.time() - last > 5:
        last = time.time()
        log("  baking %.0f%%" % (100.0 * b / (len(bounds) - 1)))

total_tris = sum(sum(len(i) for i in bk.idx) for bk in buckets.values()) // 3
log("baked: %d buckets, %d triangles (from %d before simplifying)" % (len(buckets), total_tris, triangles_in))

# ---------------------------------------------------------------- 텍스처 줄여 담기

os.makedirs(os.path.join(WORK_DIR, "tex"), exist_ok=True)
texture_group = {}
for (group_name, kind, material, _sector), _bucket in buckets.items():
    if kind != "tex":
        continue
    rank = {"gate": 0, "near": 1, "mid": 2}[group_name]
    texture_group[material] = min(texture_group.get(material, 9), rank)

image_files = {}
for material, rank in sorted(texture_group.items()):
    tex = materials[material]["texture"]
    if rank == 0:
        limit = TEXTURE_SIZE["gate"]
    elif rank == 1:
        limit = TEXTURE_SIZE["zone"] if mat_near_use[material] <= 1.0 else TEXTURE_SIZE["near"]
    else:
        limit = TEXTURE_SIZE["mid"]
    image = Image.open(os.path.join(DATA_DIR, "textures", tex["file"]))
    w, h = image.size
    ratio = min(1.0, limit / float(max(w, h)))
    if ratio < 1.0:
        image = image.resize((max(1, round(w * ratio)), max(1, round(h * ratio))), Image.LANCZOS)
    alpha = bool(tex.get("alpha"))
    name = "m%04d%s" % (material, ".png" if alpha else ".jpg")
    if alpha:
        image.convert("RGBA").save(os.path.join(WORK_DIR, "tex", name))
    else:
        image.convert("RGB").save(os.path.join(WORK_DIR, "tex", name), quality=90)
    image_files[material] = (name, alpha)
log("textures: %d" % len(image_files))

# ---------------------------------------------------------------- glTF 쓰기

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
        name, alpha = image_files[material]
        if material not in image_index:
            gltf["images"].append({"uri": "tex/" + name})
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


stats = {name: {"triangles": 0, "meshes": 0} for name in GROUPS}
for (group_name, kind, material, sector), bucket in sorted(buckets.items(), key=lambda kv: str(kv[0])):
    pos = np.concatenate(bucket.pos)
    nrm = np.concatenate(bucket.nrm)
    idx = np.concatenate(bucket.idx)
    if group_name == "far":
        idx = simplify_whole(pos, nrm, idx, 1.2, 0.3)
    elif group_name == "mid" and kind != "tex":
        idx = simplify_whole(pos, nrm, idx, 0.3, 0.5)
    if group_name in ("far", "mid"):
        # 안 쓰이게 된 꼭짓점을 버린다
        used, idx = np.unique(idx, return_inverse=True)
        idx = idx.ravel().astype(np.uint32)
        pos, nrm = pos[used], nrm[used]
        if kind == "tex":
            bucket.uv = [np.concatenate(bucket.uv)[used]]
        else:
            bucket.col = [np.concatenate(bucket.col)[used]]
    # 넓이가 0인 삼각형에서 온 꼭짓점은 방향값이 비어 있다. 그대로 두면 화면에서 계산이 깨지므로 위쪽으로 채운다.
    empty = ~(np.linalg.norm(nrm, axis=1) > 0.5)
    if empty.any():
        nrm = nrm.copy()
        nrm[empty] = (0.0, 1.0, 0.0)
    attributes = {
        "POSITION": add_accessor(pos, "VEC3", 5126, bounds_needed=True),
        "NORMAL": add_accessor(nrm, "VEC3", 5126),
    }
    if kind == "tex":
        attributes["TEXCOORD_0"] = add_accessor(np.concatenate(bucket.uv), "VEC2", 5126)
    else:
        colors = np.clip(np.concatenate(bucket.col), 0.0, 1.0)
        attributes["COLOR_0"] = add_accessor(np.round(colors * 65535.0).astype(np.uint16), "VEC4", 5123, normalized=True)
    primitive = {"attributes": attributes, "indices": add_accessor(idx, "SCALAR", 5125, target=34963),
                 "material": gltf_material(group_name, kind, material)}
    label = "%s/%s/%s/%d" % (group_name, kind, materials[material]["name"] if material >= 0 else "-", sector)
    gltf["meshes"].append({"name": label, "primitives": [primitive]})
    # 구간과 종류는 '덧붙임 정보'로도 적어 둔다(이름의 빗금은 웹에서 읽을 때 지워지기 때문).
    gltf["nodes"].append({"name": label, "mesh": len(gltf["meshes"]) - 1,
                          "extras": {"group": group_name, "kind": kind}})
    gltf["scenes"][0]["nodes"].append(len(gltf["nodes"]) - 1)
    stats[group_name]["triangles"] += len(idx) // 3
    stats[group_name]["meshes"] += 1

gltf["buffers"].append({"uri": "scene.bin", "byteLength": len(blob)})
with open(os.path.join(WORK_DIR, "scene.bin"), "wb") as f:
    f.write(blob)
with open(os.path.join(WORK_DIR, "scene.gltf"), "w", encoding="utf-8") as f:
    json.dump(gltf, f)
log("gltf written: %.1f MB geometry, %d meshes, %d materials, %d textures"
    % (len(blob) / 1e6, len(gltf["meshes"]), len(gltf["materials"]), len(gltf["images"])))
for g_index, name in enumerate(GROUPS):
    log("  %-5s %8d triangles in %d meshes" % (name, stats[name]["triangles"], stats[name]["meshes"]))
    for layer_index in np.argsort(-tri_by_layer[g_index]):
        if tri_by_layer[g_index, layer_index] >= 20000:
            log("          %-18s %7d" % ((["(기본)"] + layer_names)[layer_index], tri_by_layer[g_index, layer_index]))

# ---------------------------------------------------------------- 걸을 수 있는 구역의 격자 지도

def island_mask_from_scan():
    """훑어보기 지도에서 문이 선 섬(차도가 아닌 바닥으로 이어진 영역)을 찾는다."""
    scan = json.load(open(os.path.join(SCAN_DIR, "scan.json"), encoding="utf-8"))
    grid = scan["grid"]
    data = np.load(os.path.join(SCAN_DIR, "scan.npz"))
    names = [m["name"] for m in scan["materials"]]
    colors = np.array([m["color"][:3] for m in scan["materials"]], dtype=np.float32)
    walk_z, walk_mat = data["walk_z"], data["walk_mat"]
    has_floor = walk_z != grid["nodata"]
    c = colors[walk_mat]
    green = (c[:, :, 1] > c[:, :, 0] + 8) & (c[:, :, 1] > c[:, :, 2] + 8)
    road = has_floor & (walk_mat == names.index(ROAD_MATERIAL))
    floor = ndimage.binary_closing(has_floor & ~road, iterations=1)
    labels, _ = ndimage.label(floor)
    sx = int((PLAZA_SEED[0] - grid["x0"]) / grid["cell"])
    sy = int((PLAZA_SEED[1] - grid["y0"]) / grid["cell"])
    return labels == labels[sy, sx], green & has_floor, grid


def build_walk_grid():
    zone_lo = to_web(np.array([ZONE[0], ZONE[3], ORIGIN[2]]))   # 서쪽, 북쪽 끝
    zone_hi = to_web(np.array([ZONE[1], ZONE[2], ORIGIN[2]]))   # 동쪽, 남쪽 끝
    min_x, min_z = float(zone_lo[0]) - 2.0, float(zone_lo[2]) - 2.0
    width = int(np.ceil((zone_hi[0] + 2.0 - min_x) / WALK_CELL))
    height = int(np.ceil((zone_hi[2] + 2.0 - min_z) / WALK_CELL))
    cells = width * height

    low = np.full(cells, np.inf, dtype=np.float32)
    ground = np.full(cells, -np.inf, dtype=np.float32)
    blocked = np.zeros(cells, dtype=bool)
    roof_hits = np.zeros(cells, dtype=np.int32)
    density = 6.0 / (WALK_CELL * WALK_CELL)
    rng = np.random.default_rng(7)

    def samples():
        """구역 안의 모든 면 위에 점을 찍어 (칸 번호, 높이, 수평면인지)를 차례로 내놓는다."""
        for (group_name, _kind, _material, _sector), bucket in buckets.items():
            if group_name not in ("gate", "near"):
                continue
            pos = np.concatenate(bucket.pos)
            tri = pos[np.concatenate(bucket.idx).reshape(-1, 3)]
            center = tri.mean(axis=1)
            inside = ((center[:, 0] > min_x - 3) & (center[:, 0] < min_x + width * WALK_CELL + 3)
                      & (center[:, 2] > min_z - 3) & (center[:, 2] < min_z + height * WALK_CELL + 3)
                      & (center[:, 1] > -1.5) & (center[:, 1] < 30.0))
            tri = tri[inside]
            for start in range(0, len(tri), 200000):
                t = tri[start:start + 200000]
                e1, e2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
                cross = np.cross(e1, e2)
                area2 = np.linalg.norm(cross, axis=1)
                count = np.minimum(np.ceil(area2 * 0.5 * density).astype(np.int64), 60000)
                count[area2 <= 1e-12] = 0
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

    # 1) 칸마다 가장 낮은 수평면
    for cell, y, horizontal, _is_gate in samples():
        pick = horizontal & (y > -1.0)
        np.minimum.at(low, cell[pick], y[pick])
    # 2) 그보다 조금 위(턱, 잔디)까지를 바닥으로 본다
    rng = np.random.default_rng(7)
    for cell, y, horizontal, _is_gate in samples():
        pick = horizontal & (y > -1.0) & (y <= low[cell] + 0.35)
        np.maximum.at(ground, cell[pick], y[pick])
    # 3) 바닥에서 0.4~2.0m 높이에 무언가 있으면 막힌 칸
    rng = np.random.default_rng(7)
    #    그리고 머리 위에 지붕이 있으면 건물 안이다(문의 통로는 지나갈 수 있게 문은 빼고 센다)
    for cell, y, horizontal, is_gate in samples():
        g = ground[cell]
        pick = (y > g + 0.4) & (y < g + 2.0)
        blocked[cell[pick]] = True
        if not is_gate:
            np.add.at(roof_hits, cell[horizontal & (y >= g + 2.0)], 1)

    has_ground = np.isfinite(ground).reshape(height, width)
    ground = np.where(np.isfinite(ground), ground, 0.0).reshape(height, width)
    blocked = blocked.reshape(height, width)
    indoors = ndimage.binary_closing((roof_hits >= 3).reshape(height, width), iterations=2)

    # 섬 안쪽만 걷는다: 훑어보기 지도(0.5m 칸, skp 좌표)의 섬을 이 격자로 옮긴다
    island, _green, grid = island_mask_from_scan()
    zs, xs = np.mgrid[0:height, 0:width]
    skp_x = min_x + (xs + 0.5) * WALK_CELL + ORIGIN[0]
    skp_y = ORIGIN[1] - (min_z + (zs + 0.5) * WALK_CELL)
    gx = np.clip(((skp_x - grid["x0"]) / grid["cell"]).astype(int), 0, grid["width"] - 1)
    gy = np.clip(((skp_y - grid["y0"]) / grid["cell"]).astype(int), 0, grid["height"] - 1)
    on_island = island[gy, gx]

    # 이웃에 막힌 칸이 하나도 없는 외딴 점은 잡티로 보고 지운다(벽은 줄지어 있어서 남는다)
    neighbors = ndimage.convolve(blocked.astype(np.int32), np.ones((3, 3), dtype=np.int32), mode="constant")
    blocked &= neighbors >= 2

    walkable = has_ground & ~blocked & ~indoors & on_island & (ground < 1.5)
    # 사람 몸이 못 지나갈 좁은 틈은 없앤다
    walkable = ndimage.binary_opening(walkable, iterations=1)
    # 서로 이어진 덩어리 중 가장 넓은 것이 걷는 구역이다(건물 안의 방 같은 외딴 조각은 버린다)
    labels, count = ndimage.label(walkable)
    sizes = ndimage.sum(walkable, labels, index=np.arange(1, count + 1))
    walkable = labels == (int(np.argmax(sizes)) + 1)
    # 입장 위치는 바라는 자리에서 가장 가까운, 둘레가 넉넉히 트인 칸으로 정한다
    spawn = to_web(np.array([SPAWN[0], SPAWN[1], ORIGIN[2]]))
    sx = int((spawn[0] - min_x) / WALK_CELL)
    sz = int((spawn[2] - min_z) / WALK_CELL)
    # 카메라가 뚫고 들어가면 안 되는 덩어리: 건물 안과 두꺼운 벽 (가는 기둥이나 울타리는 뺀다)
    solid = indoors | ndimage.binary_opening(blocked, iterations=2)
    # 뒤에 카메라가 설 자리가 있도록, 건물과 벽에서 9m 넘게 떨어진 칸 중에서 고른다
    clearance = ndimage.distance_transform_edt(~solid) * WALK_CELL
    roomy = walkable & (clearance >= 9.0)
    zz, xx = np.nonzero(roomy if roomy.any() else walkable)
    nearest = np.argmin((zz - sz) ** 2 + (xx - sx) ** 2)
    sz, sx = int(zz[nearest]), int(xx[nearest])

    height_cm = np.clip(np.round(ground * 100.0), 0, 255).astype(np.uint8)
    with open(os.path.join(WORK_DIR, "walk.bin"), "wb") as f:
        f.write(walkable.astype(np.uint8).tobytes())
        f.write(height_cm.tobytes())
        f.write(solid.astype(np.uint8).tobytes())
    meta = {
        "minX": min_x, "minZ": min_z, "cell": WALK_CELL, "width": width, "height": height,
        "spawn": [min_x + (sx + 0.5) * WALK_CELL, min_z + (sz + 0.5) * WALK_CELL],
        "walkable_m2": float(walkable.sum() * WALK_CELL ** 2),
    }
    json.dump(meta, open(os.path.join(WORK_DIR, "walk.json"), "w"))
    # 눈으로 확인하는 그림: 흰색 = 걸을 수 있음, 빨강 = 막힘, 회색 = 구역 밖
    preview = np.zeros((height, width, 3), dtype=np.uint8) + 40
    preview[on_island] = (90, 90, 100)
    preview[solid] = (70, 90, 150)
    preview[on_island & blocked] = (200, 70, 70)
    preview[walkable] = (235, 235, 240)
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
for x, y, z, height, radius in cluster_boxes(in_layers(LAYER_PLANT) & (d <= 160)):
    # 키가 3m를 넘고 너무 넓지 않은 덩어리만 나무로 본다(낮은 것은 풀과 울타리 나무)
    if height >= 3.0 and radius <= 9.0:
        p = to_web(np.array([x, y, z]))
        trees.append([round(float(p[0]), 2), round(float(max(p[1], 0.0)), 2), round(float(p[2]), 2),
                      round(height, 2), round(radius, 2)])
lights = []
for x, y, z, height, radius in cluster_boxes(in_layers(LAYER_LIGHT) & (d <= 200), cell=0.5):
    p = to_web(np.array([x, y, z + height * 0.5]))
    lights.append([round(float(p[0]), 2), round(float(p[1]), 2), round(float(p[2]), 2)])
json.dump(trees, open(os.path.join(WORK_DIR, "trees.json"), "w"))
json.dump(lights, open(os.path.join(WORK_DIR, "lights.json"), "w"))
log("trees: %d, lights: %d" % (len(trees), len(lights)))

zone_web = to_web(np.array([[ZONE[0], ZONE[2], ORIGIN[2]], [ZONE[1], ZONE[3], ORIGIN[2]]]))
json.dump({
    "origin_skp": list(ORIGIN),
    "zone_web": {"minX": float(zone_web[:, 0].min()), "maxX": float(zone_web[:, 0].max()),
                 "minZ": float(zone_web[:, 2].min()), "maxZ": float(zone_web[:, 2].max())},
    "groups": stats,
    "triangles_before": int(triangles_in),
    "triangles_after": int(total_tris),
    "meshes": len(gltf["meshes"]),
    "materials": len(gltf["materials"]),
    "textures": len(gltf["images"]),
    "trees": len(trees),
    "lights": len(lights),
}, open(os.path.join(WORK_DIR, "build_report.json"), "w"), indent=1)
log("done")
