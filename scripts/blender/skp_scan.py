# -*- coding: utf-8 -*-
"""
skp 훑어보기 (1차).

Blender 안에서 실행하는 스크립트다. SketchUp Importer 애드온의 'skp 읽기 부품'만 빌려 써서
스케치업 파일을 직접 읽고, Blender 안에 물체를 만들지 않은 채로 아래 결과만 뽑아낸다.

  scan.json          재질, 레이어, 부품별 통계, 전체 크기
  scan.npz           위에서 내려다본 높이 지도와 재질 지도 (평면도와 걸을 구역 찾기에 쓴다)
  plan_preview.png   바로 열어 볼 수 있는 평면도 미리보기

결과는 skp 파일 옆의 'christmas_scan_<파일이름>' 폴더에 저장된다.

실행: Blender > Scripting 탭 > 글 편집기에 이 파일 내용을 붙여 넣고 ▶(Run Script)
진행 상황은 Window > Toggle System Console 의 검은 창에 영어와 숫자로 찍힌다.
"""
import json
import os
import sys
import time
import traceback

import numpy as np

try:
    import bpy
except ImportError:  # Blender 밖에서 시험할 때
    bpy = None

# ---------------------------------------------------------------- 설정

GRID_MAX = 2048        # 지도 한 변의 최대 칸 수
CELL_MIN = 0.5         # 지도 한 칸의 최소 크기(m)
SAMPLES_PER_CELL = 4.0 # 한 칸 넓이마다 찍는 점의 수
BATCH_SAMPLES = 1_500_000    # 한 번에 처리하는 점의 수
NODE_SAMPLE_CAP = 3_000_000  # 부품 하나에서 찍는 점의 최대 수
MAX_PLACEMENTS = 6_000_000   # 이보다 많으면 멈춘다(끝없이 기다리는 일을 막는다)
WALK_BAND = 1.2        # 가장 낮은 바닥에서 이 높이(m)까지를 '걷는 면' 후보로 본다
HORIZONTAL_NZ = 0.7    # 이보다 평평하면(법선의 z 성분) 수평면으로 본다
DEFAULT_MATERIAL = "DefaultMaterial"


def log(msg):
    print("[scan] " + msg, flush=True)


# ---------------------------------------------------------------- skp 읽기 부품 찾기

def find_sketchup_module():
    """SketchUp Importer 애드온 안에 들어 있는 skp 읽기 모듈을 찾는다."""
    import importlib
    try:
        return importlib.import_module("sketchup_importer.sketchup")
    except Exception:
        pass
    try:
        import addon_utils
        for mod in addon_utils.modules():
            if "sketchup" in mod.__name__.lower():
                return importlib.import_module(mod.__name__ + ".sketchup")
    except Exception:
        pass
    raise RuntimeError(
        "SketchUp Importer add-on was not found. "
        "Enable it in Edit > Preferences > Add-ons and run again."
    )


# ---------------------------------------------------------------- 모델 구조 읽기

class Mesh:
    """부품 하나가 직접 가진 면들 (안에 든 다른 부품은 포함하지 않는다)."""
    __slots__ = ("tri", "slot", "slot_names", "center")

    def __init__(self, tri, slot, slot_names):
        self.tri = tri                # (삼각형 수, 3, 3) 꼭짓점 좌표
        self.slot = slot              # 삼각형마다의 재질 칸 번호
        self.slot_names = slot_names  # 재질 칸 번호 -> 재질 이름 (None이면 물려받는 재질)
        self.center = tri.reshape(-1, 3).mean(axis=0)


class Node:
    """그룹이나 부품 정의 하나."""
    __slots__ = ("name", "mesh", "children", "is_def")

    def __init__(self, name, is_def):
        self.name = name
        self.is_def = is_def
        self.mesh = None
        # 자식: (노드 번호, 4x4 변환, 재질 이름 또는 None)
        self.children = []


class Reader:
    def __init__(self, model):
        self.model = model
        self.nodes = []          # 모든 노드
        self.def_index = {}      # 부품 정의 이름 -> 노드 번호
        self.faces_read = 0
        self.skipped = {"hidden": 0, "layer_off": 0, "errors": 0}
        self.error_samples = []
        self.skipped_layers = {}
        self.t0 = time.time()
        self.last_log = time.time()

    def _progress(self):
        now = time.time()
        if now - self.last_log > 5:
            self.last_log = now
            log("reading... nodes=%d faces=%d  %.0fs" % (len(self.nodes), self.faces_read, now - self.t0))

    def read_faces(self, entities):
        verts = []
        tris = []
        slots = []
        slot_names = []
        slot_of = {}
        offset = 0
        for face in entities.faces:
            try:
                vs, tri, _uvs = face.tessfaces
            except Exception:
                continue
            if not tri:
                continue
            mat = face.material
            key = mat.name if mat else None
            s = slot_of.get(key)
            if s is None:
                s = slot_of[key] = len(slot_names)
                slot_names.append(key)
            verts.extend(vs)
            for a, b, c in tri:
                tris.append((a + offset, b + offset, c + offset))
            slots.extend([s] * len(tri))
            offset += len(vs)
            self.faces_read += 1
        if not tris:
            return None
        v = np.asarray(verts, dtype=np.float32)
        t = np.asarray(tris, dtype=np.int64)
        return Mesh(v[t], np.asarray(slots, dtype=np.int16), slot_names)

    def _visible(self, item):
        """숨겨졌거나 꺼진 레이어에 있으면 False."""
        try:
            if item.hidden:
                self.skipped["hidden"] += 1
                return False
        except Exception:
            pass
        try:
            layer = item.layer
            if layer is not None and not layer.visible:
                self.skipped["layer_off"] += 1
                name = layer.name
                self.skipped_layers[name] = self.skipped_layers.get(name, 0) + 1
                return False
        except Exception:
            pass
        return True

    def build(self, entities, name, is_def=False):
        node = Node(name, is_def)
        index = len(self.nodes)
        self.nodes.append(node)
        node.mesh = self.read_faces(entities)
        self._progress()

        for group in entities.groups:
            try:
                if not self._visible(group):
                    continue
                child = self.build(group.entities, group.name or "group")
                mat = group.material
                node.children.append(
                    (child, np.asarray(group.transform, dtype=np.float64), mat.name if mat else None))
            except Exception as error:
                self._note_error("group", error)

        for inst in entities.instances:
            try:
                if not self._visible(inst):
                    continue
                definition = inst.definition
                dname = definition.name
                child = self.def_index.get(dname)
                if child is None:
                    child = self.build(definition.entities, dname, is_def=True)
                    self.def_index[dname] = child
                mat = inst.material
                node.children.append(
                    (child, np.asarray(inst.transform, dtype=np.float64), mat.name if mat else None))
            except Exception as error:
                self._note_error("instance", error)
        return index

    def _note_error(self, where, error):
        # 일부를 읽지 못해도 전체를 멈추지 않고, 무엇이 문제였는지만 적어 둔다.
        self.skipped["errors"] += 1
        if len(self.error_samples) < 20:
            self.error_samples.append("%s: %r" % (where, error))


# ---------------------------------------------------------------- 배치 펼치기

class Placements:
    """면을 가진 노드가 세계의 어디에 놓이는지의 목록."""

    def __init__(self):
        self.node = []
        self.mat = []
        self.matrix = []
        self.count = 0
        self.truncated = False


def expand(reader, root, material_id):
    """모델의 나무 구조를 따라 내려가며, 면을 가진 노드마다 세계 변환을 구한다."""
    out = Placements()
    nodes = reader.nodes
    t0 = time.time()
    last = [t0]

    # 재귀 대신 직접 쌓아 가며 내려간다(아주 깊은 구조에서도 안전하다).
    stack = [(root, np.identity(4), material_id(DEFAULT_MATERIAL))]
    while stack:
        index, matrix, inherited = stack.pop()
        node = nodes[index]
        if node.mesh is not None:
            out.node.append(index)
            out.mat.append(inherited)
            out.matrix.append(matrix[:3, :4])
            out.count += 1
            if out.count >= MAX_PLACEMENTS:
                out.truncated = True
                break
            if time.time() - last[0] > 5:
                last[0] = time.time()
                log("expanding... placements=%d  %.0fs" % (out.count, time.time() - t0))
        for child, transform, mat_name in node.children:
            child_mat = material_id(mat_name) if mat_name else inherited
            stack.append((child, matrix @ transform, child_mat))

    out.node = np.asarray(out.node, dtype=np.int32)
    out.mat = np.asarray(out.mat, dtype=np.int32)
    out.matrix = np.asarray(out.matrix, dtype=np.float64).reshape(-1, 3, 4)
    return out


# ---------------------------------------------------------------- 위에서 내려다본 지도

def sample_mesh(mesh, density, seed):
    """면 위에 고르게 점을 찍는다. 넓은 면일수록 점이 많다."""
    tri = mesh.tri
    e1 = tri[:, 1] - tri[:, 0]
    e2 = tri[:, 2] - tri[:, 0]
    cross = np.cross(e1, e2)
    area2 = np.linalg.norm(cross, axis=1)
    count = np.ceil(area2 * 0.5 * density).astype(np.int64)
    count[area2 <= 1e-12] = 0
    total = int(count.sum())
    if total > NODE_SAMPLE_CAP:
        count = np.maximum((count * (NODE_SAMPLE_CAP / total)).astype(np.int64), (area2 > 1e-12).astype(np.int64))
        total = int(count.sum())
    if total == 0:
        return None
    idx = np.repeat(np.arange(len(tri)), count)
    rng = np.random.default_rng(seed)
    u = rng.random(total, dtype=np.float32)
    v = rng.random(total, dtype=np.float32)
    flip = (u + v) > 1.0
    u[flip] = 1.0 - u[flip]
    v[flip] = 1.0 - v[flip]
    points = tri[idx, 0] + e1[idx] * u[:, None] + e2[idx] * v[:, None]
    normal = cross / np.maximum(area2, 1e-12)[:, None]
    return points.astype(np.float32), normal[idx].astype(np.float32), mesh.slot[idx]


class Grid:
    def __init__(self, x0, y0, cell, width, height):
        self.x0, self.y0, self.cell = x0, y0, cell
        self.w, self.h = width, height
        n = width * height
        self.top_z = np.full(n, -np.inf, dtype=np.float32)
        self.top_mat = np.zeros(n, dtype=np.uint16)
        self.low_z = np.full(n, np.inf, dtype=np.float32)
        self.walk_z = np.full(n, -np.inf, dtype=np.float32)
        self.walk_mat = np.zeros(n, dtype=np.uint16)

    def cells(self, x, y):
        ix = np.floor((x - self.x0) / self.cell).astype(np.int64)
        iy = np.floor((y - self.y0) / self.cell).astype(np.int64)
        ok = (ix >= 0) & (ix < self.w) & (iy >= 0) & (iy < self.h)
        return iy * self.w + ix, ok


def _best_per_cell(flat, z, highest):
    """칸마다 가장 높은(또는 낮은) 점 하나씩만 고른다."""
    order = np.lexsort((z, flat))
    f = flat[order]
    if highest:
        pick = np.flatnonzero(np.r_[f[1:] != f[:-1], True])
    else:
        pick = np.flatnonzero(np.r_[True, f[1:] != f[:-1]])
    chosen = order[pick]
    return flat[chosen], chosen


def rasterize(reader, placements, grid, material_count, second_pass):
    """
    모든 배치의 점을 지도에 찍는다.
    첫 번째: 칸마다 가장 높은 면(평면도용)과 가장 낮은 수평면을 구한다.
    두 번째: 가장 낮은 수평면에서 조금 위까지의 범위에서 가장 높은 수평면(걷는 면)을 구한다.
    """
    nodes = reader.nodes
    order = np.argsort(placements.node, kind="stable")
    node_sorted = placements.node[order]
    bounds = np.flatnonzero(np.r_[True, node_sorted[1:] != node_sorted[:-1], True])
    density = SAMPLES_PER_CELL / (grid.cell * grid.cell)
    done = 0
    t0 = time.time()
    last = t0
    label = "pass 2/2" if second_pass else "pass 1/2"

    for b in range(len(bounds) - 1):
        ids = order[bounds[b]:bounds[b + 1]]
        node_index = int(node_sorted[bounds[b]])
        mesh = nodes[node_index].mesh
        matrices = placements.matrix[ids]            # (k, 3, 4)
        rot = matrices[:, :, :3]
        # 크게 늘려 놓은 배치가 있으면 그만큼 점을 더 촘촘히 찍는다.
        scale2 = np.abs(np.linalg.det(rot)) ** (2.0 / 3.0)
        boost = float(np.clip(scale2.max(), 1.0, 400.0))
        sampled = sample_mesh(mesh, density * boost, node_index)
        done += len(ids)
        if sampled is None:
            continue
        points, normals, slots = sampled
        s = len(points)

        # 재질 칸 번호 -> 전체 재질 번호. 물려받는 칸(-1)은 배치마다 다르다.
        slot_to_global = np.asarray(
            [reader.material_id(n) if n is not None else -1 for n in mesh.slot_names], dtype=np.int32
        )
        sample_mat = slot_to_global[slots]

        step = max(1, BATCH_SAMPLES // s)
        for start in range(0, len(ids), step):
            m = matrices[start:start + step]
            r = m[:, :, :3].astype(np.float32)
            t = m[:, :, 3].astype(np.float32)
            # 세계 좌표 = 점 x 회전 + 이동
            world = np.einsum("sj,kij->ksi", points, r) + t[:, None, :]
            # 법선의 z 성분: 뒤집힌 면도 수평면으로 치기 위해 절댓값을 쓴다.
            try:
                inv = np.linalg.inv(m[:, :, :3]).astype(np.float32)
            except np.linalg.LinAlgError:
                # 크기가 0인 것처럼 뒤집을 수 없는 변환이 섞여 있을 때
                inv = np.linalg.pinv(m[:, :, :3]).astype(np.float32)
            nw = np.einsum("sj,kji->ksi", normals, inv)
            nz = np.abs(nw[:, :, 2]) / np.maximum(np.linalg.norm(nw, axis=2), 1e-12)

            x = world[:, :, 0].ravel()
            y = world[:, :, 1].ravel()
            z = world[:, :, 2].ravel()
            flat_cell, ok = grid.cells(x, y)
            horizontal = (nz.ravel() > HORIZONTAL_NZ) & ok
            inherited = placements.mat[ids[start:start + step]]
            mat = np.where(sample_mat[None, :] >= 0, sample_mat[None, :], inherited[:, None]).ravel()

            if not second_pass:
                if ok.any():
                    f, zz, mm = flat_cell[ok], z[ok], mat[ok]
                    cells, chosen = _best_per_cell(f, zz, True)
                    better = zz[chosen] > grid.top_z[cells]
                    grid.top_z[cells[better]] = zz[chosen][better]
                    grid.top_mat[cells[better]] = mm[chosen][better]
                if horizontal.any():
                    f, zz = flat_cell[horizontal], z[horizontal]
                    cells, chosen = _best_per_cell(f, zz, False)
                    grid.low_z[cells] = np.minimum(grid.low_z[cells], zz[chosen])
            else:
                near = horizontal.copy()
                near[horizontal] = z[horizontal] <= grid.low_z[flat_cell[horizontal]] + WALK_BAND
                if near.any():
                    f, zz, mm = flat_cell[near], z[near], mat[near]
                    cells, chosen = _best_per_cell(f, zz, True)
                    better = zz[chosen] > grid.walk_z[cells]
                    grid.walk_z[cells[better]] = zz[chosen][better]
                    grid.walk_mat[cells[better]] = mm[chosen][better]

        now = time.time()
        if now - last > 5:
            last = now
            frac = done / max(len(order), 1)
            eta = (now - t0) / max(frac, 1e-6) * (1 - frac)
            log("%s  %5.1f%%  placements=%d/%d  %.0fs elapsed, about %.0fs left"
                % (label, frac * 100, done, len(order), now - t0, eta))


# ---------------------------------------------------------------- 미리보기 그림

def fill_small_gaps(z, mat, rounds=2):
    """점이 안 찍힌 작은 빈틈을 이웃 칸의 값으로 메운다(미리보기용)."""
    z = z.copy()
    mat = mat.copy()
    for _ in range(rounds):
        empty = ~np.isfinite(z)
        if not empty.any():
            break
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            nz = np.roll(z, (dy, dx), axis=(0, 1))
            nm = np.roll(mat, (dy, dx), axis=(0, 1))
            take = empty & np.isfinite(nz)
            z[take] = nz[take]
            mat[take] = nm[take]
            empty = ~np.isfinite(z)
    return z, mat


def save_preview(path, grid, colors):
    """재질 색에 높이의 밝기를 입힌 평면도. Blender의 그림 저장 기능을 쓴다."""
    if bpy is None:
        return False
    h, w = grid.h, grid.w
    z, mat = fill_small_gaps(grid.top_z.reshape(h, w), grid.top_mat.reshape(h, w))
    has = np.isfinite(z)
    if not has.any():
        return False
    rgb = colors[mat].astype(np.float32) / 255.0
    base = float(np.percentile(z[has], 2))
    zz = np.where(has, z, base)
    height = np.clip((zz - base) / 40.0, 0.0, 1.0)
    # 왼쪽 위에서 빛이 오는 것처럼 경사에 따라 밝고 어둡게 한다.
    gy, gx = np.gradient(zz, grid.cell)
    shade = np.clip(1.0 - gx * 0.12 + gy * 0.12, 0.55, 1.25)
    rgb = rgb * (0.82 + 0.18 * height)[:, :, None] * shade[:, :, None]
    rgb[~has] = (0.12, 0.13, 0.16)
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb, 0.0, 1.0)
    image = bpy.data.images.new("christmas_plan_preview", w, h, alpha=False)
    try:
        image.pixels.foreach_set(rgba.ravel())
        image.filepath_raw = path
        image.file_format = "PNG"
        image.save()
    finally:
        bpy.data.images.remove(image)
    return True


# ---------------------------------------------------------------- 전체 진행

def run_scan(skp_path, out_dir=None, sketchup=None):
    t_start = time.time()
    if sketchup is None:
        sketchup = find_sketchup_module()
    if out_dir is None:
        base = os.path.splitext(os.path.basename(skp_path))[0]
        out_dir = os.path.join(os.path.dirname(skp_path), "christmas_scan_" + base)
    os.makedirs(out_dir, exist_ok=True)

    log("opening %s" % skp_path)
    model = sketchup.Model.from_file(skp_path)
    log("opened in %.0fs" % (time.time() - t_start))

    # 재질
    materials = []
    mat_index = {}

    def material_id(name):
        i = mat_index.get(name)
        if i is None:
            i = mat_index[name] = len(materials)
            materials.append({"name": name, "color": [200, 200, 200, 255], "opacity": 1.0, "texture": None})
        return i

    material_id(DEFAULT_MATERIAL)
    for mat in model.materials:
        entry = materials[material_id(mat.name)]
        try:
            entry["color"] = [int(c) for c in mat.color]
            entry["opacity"] = float(mat.opacity)
        except Exception:
            pass
        try:
            tex = mat.texture
            if tex:
                w, h, s_scale, t_scale = tex.dimensions
                entry["texture"] = {
                    "name": os.path.basename(str(tex.name).replace("\\", "/")),
                    "width": int(w),
                    "height": int(h),
                    "s_scale": float(s_scale),
                    "t_scale": float(t_scale),
                    "alpha": bool(tex.use_alpha_channel),
                }
        except Exception:
            pass
    log("materials: %d" % len(materials))

    layers = []
    try:
        for layer in model.layers:
            layers.append({"name": layer.name, "visible": bool(layer.visible)})
    except Exception:
        pass

    # 구조 읽기
    reader = Reader(model)
    reader.material_id = material_id
    root = reader.build(model.entities, "(model)")
    unique_tris = sum(len(n.mesh.tri) for n in reader.nodes if n.mesh is not None)
    log("structure read: nodes=%d definitions=%d faces=%d unique triangles=%d  %.0fs"
        % (len(reader.nodes), len(reader.def_index), reader.faces_read, unique_tris, time.time() - t_start))

    # 배치 펼치기
    placements = expand(reader, root, material_id)
    log("placements: %d%s  %.0fs" % (placements.count, " (TRUNCATED)" if placements.truncated else "",
                                    time.time() - t_start))
    if placements.count == 0:
        raise RuntimeError("No geometry found in the file.")

    # 면에 쓰인 재질 이름을 모두 등록해 둔다(모델의 재질 목록에 없는 이름이 있을 수 있다).
    for node in reader.nodes:
        if node.mesh is not None:
            for name in node.mesh.slot_names:
                if name is not None:
                    material_id(name)

    # 통계: 노드별, 재질별 삼각형 수 (같은 부품이 여러 번 놓인 것을 모두 센다)
    order = np.argsort(placements.node, kind="stable")
    node_sorted = placements.node[order]
    bounds = np.flatnonzero(np.r_[True, node_sorted[1:] != node_sorted[:-1], True])
    tri_by_mat = np.zeros(len(materials), dtype=np.int64)
    node_stats = []
    total_tris = 0
    for b in range(len(bounds) - 1):
        ids = order[bounds[b]:bounds[b + 1]]
        node = reader.nodes[int(node_sorted[bounds[b]])]
        k = len(ids)
        n_tri = len(node.mesh.tri)
        total_tris += n_tri * k
        node_stats.append((n_tri * k, n_tri, k, node.name, node.is_def))
        per_slot = np.bincount(node.mesh.slot, minlength=len(node.mesh.slot_names))
        for slot, name in enumerate(node.mesh.slot_names):
            if name is not None:
                tri_by_mat[material_id(name)] += int(per_slot[slot]) * k
            else:
                # 물려받는 재질: 배치마다 다를 수 있다.
                np.add.at(tri_by_mat, placements.mat[ids], int(per_slot[slot]))
    node_stats.sort(reverse=True)

    # 지도의 범위: 멀리 동떨어진 조각 때문에 지도가 쓸데없이 커지지 않게 양 끝을 조금 잘라 낸다.
    node_center = np.zeros((len(reader.nodes), 3), dtype=np.float64)
    for index, node in enumerate(reader.nodes):
        if node.mesh is not None:
            node_center[index] = node.mesh.center
    centers = node_center[placements.node]
    world_centers = np.einsum("nij,nj->ni", placements.matrix[:, :, :3], centers) + placements.matrix[:, :, 3]
    lo = np.percentile(world_centers, 0.3, axis=0)
    hi = np.percentile(world_centers, 99.7, axis=0)
    margin = 40.0
    x0, y0 = float(lo[0] - margin), float(lo[1] - margin)
    x1, y1 = float(hi[0] + margin), float(hi[1] + margin)
    cell = max(CELL_MIN, (x1 - x0) / GRID_MAX, (y1 - y0) / GRID_MAX)
    width = int(np.ceil((x1 - x0) / cell))
    height = int(np.ceil((y1 - y0) / cell))
    grid = Grid(x0, y0, cell, width, height)
    log("map: %dx%d cells, %.2fm per cell, x %.0f..%.0f  y %.0f..%.0f" % (width, height, cell, x0, x1, y0, y1))

    rasterize(reader, placements, grid, len(materials), second_pass=False)
    rasterize(reader, placements, grid, len(materials), second_pass=True)

    # 저장: 높이는 기준 높이(z_base)에서부터 센 센티미터 정수로 적는다.
    finite = grid.top_z[np.isfinite(grid.top_z)]
    z_base = float(np.floor(finite.min())) if len(finite) else 0.0

    def to_cm(z):
        out = np.full(z.shape, -32768, dtype=np.int16)
        ok = np.isfinite(z)
        out[ok] = np.clip(np.round((z[ok] - z_base) * 100.0), -32767, 32767).astype(np.int16)
        return out.reshape(height, width)

    np.savez_compressed(
        os.path.join(out_dir, "scan.npz"),
        top_z=to_cm(grid.top_z),
        top_mat=grid.top_mat.reshape(height, width),
        low_z=to_cm(grid.low_z),
        walk_z=to_cm(grid.walk_z),
        walk_mat=grid.walk_mat.reshape(height, width),
    )

    for i, entry in enumerate(materials):
        entry["triangles"] = int(tri_by_mat[i])
    report = {
        "version": 1,
        "source": os.path.basename(skp_path),
        "seconds": round(time.time() - t_start, 1),
        "units": "meters, z up",
        "grid": {"x0": x0, "y0": y0, "cell": cell, "width": width, "height": height,
                 "z_base": z_base, "z_unit": "cm", "nodata": -32768},
        "bounds": {"min": [float(v) for v in world_centers.min(axis=0)],
                   "max": [float(v) for v in world_centers.max(axis=0)],
                   "p0_3": [float(v) for v in lo], "p99_7": [float(v) for v in hi]},
        "totals": {
            "nodes": len(reader.nodes),
            "definitions": len(reader.def_index),
            "faces_read": reader.faces_read,
            "unique_triangles": int(unique_tris),
            "placements": int(placements.count),
            "placements_truncated": bool(placements.truncated),
            "triangles_all_instances": int(total_tris),
        },
        "skipped": reader.skipped,
        "skipped_layers": reader.skipped_layers,
        "error_samples": reader.error_samples,
        "layers": layers,
        "materials": materials,
        "heaviest_nodes": [
            {"name": name, "triangles_total": int(total), "triangles_each": int(each),
             "placements": int(k), "is_definition": bool(is_def)}
            for total, each, k, name, is_def in node_stats[:400]
        ],
    }
    with open(os.path.join(out_dir, "scan.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)

    colors = np.zeros((65536, 3), dtype=np.uint8)
    for i, entry in enumerate(materials):
        colors[i] = entry["color"][:3]
    try:
        save_preview(os.path.join(out_dir, "plan_preview.png"), grid, colors)
    except Exception:
        log("preview image failed (the data files are fine):")
        traceback.print_exc()

    log("DONE in %.0fs" % (time.time() - t_start))
    log("results: %s" % out_dir)
    return out_dir


# ---------------------------------------------------------------- Blender 안에서의 실행

if bpy is not None:
    from bpy.props import StringProperty
    from bpy_extras.io_utils import ImportHelper

    class CHRISTMAS_OT_skp_scan(bpy.types.Operator, ImportHelper):
        """skp 파일을 골라 훑어보기를 실행한다"""
        bl_idname = "christmas.skp_scan"
        bl_label = "Scan this SKP"

        filename_ext = ".skp"
        filter_glob: StringProperty(default="*.skp", options={"HIDDEN"})

        def execute(self, context):
            try:
                out_dir = run_scan(self.filepath)
            except Exception as error:
                text = traceback.format_exc()
                print(text, flush=True)
                # 오류 내용을 파일로도 남겨서 그대로 전달할 수 있게 한다.
                try:
                    with open(os.path.join(os.path.dirname(self.filepath), "christmas_scan_error.txt"),
                              "w", encoding="utf-8") as f:
                        f.write(text)
                except Exception:
                    pass
                self.report({"ERROR"}, "Scan failed: %s" % error)
                return {"CANCELLED"}
            self.report({"INFO"}, "Scan finished: %s" % out_dir)
            return {"FINISHED"}

    def _start():
        try:
            bpy.utils.unregister_class(CHRISTMAS_OT_skp_scan)
        except Exception:
            pass
        bpy.utils.register_class(CHRISTMAS_OT_skp_scan)
        # 파일 고르는 창을 띄운다.
        bpy.ops.christmas.skp_scan("INVOKE_DEFAULT")

    if __name__ == "__main__" and not bpy.app.background:
        _start()
