# -*- coding: utf-8 -*-
"""
skp 내보내기 (2차).

Blender 안에서 실행하는 스크립트다. skp를 직접 읽어서 웹용 모델을 만드는 데 필요한 재료를
작게 압축한 묶음으로 뽑아낸다. Blender 안에 물체를 만들지 않는다.

뽑아내는 것:
  - 부품마다의 모양(삼각형, 텍스처 좌표, 매끈한 면 여부). 같은 부품은 한 번만 담는다.
  - 부품이 놓인 자리 전부(위치와 방향, 레이어, 물려받는 재질)
  - 재질 정보와 텍스처 그림. 텍스처는 걷는 구역에서 먼 것일수록 작게 줄여 담는다.

결과는 skp 파일 옆의 'christmas_export_<파일이름>' 폴더에 저장되고,
그 안의 'upload' 폴더에 전달용으로 잘게 나눈 파일들이 생긴다.

실행: Blender > Scripting 탭 > 글 편집기에 이 파일 내용을 붙여 넣고 ▶(Run Script)
진행 상황은 Window > Toggle System Console 의 검은 창에 찍힌다.
"""
import json
import os
import shutil
import time
import traceback
import zipfile

import numpy as np

try:
    import bpy
except ImportError:  # Blender 밖에서 시험할 때
    bpy = None

# ---------------------------------------------------------------- 설정

# 걸어 다닐 구역의 범위. 세계 좌표(m): x0, x1, y0, y1
# 텍스처를 얼마나 크게 담을지 정하는 데만 쓴다(구역에서 멀수록 작게). skp 파일의 이름(확장자 빼고)으로 고른다.
ZONES = {
    "DP2_2013": (338.0, 475.0, 350.0, 522.0),     # 흥인지문이 선 섬
    "BP_2013": (230.0, 1010.0, 110.0, 640.0),     # 반포: 세빛섬, 달빛광장, 남쪽 강변 공원
    "YH2_2013": (0.0, 1580.0, 170.0, 490.0),      # 여의도: 강과 큰길 사이의 한강공원 전체
}
# 표에 없는 파일은 모든 텍스처를 구역 안의 것으로 본다(가장 크게 담는다. 전달 파일이 커진다).
ZONE_UNKNOWN = (-1e9, 1e9, -1e9, 1e9)
# 지금 내보내는 파일의 구역. run_export가 채운다.
ZONE = ZONES["DP2_2013"]

# 텍스처 크기: 구역에서 이 거리(m) 안에서 쓰이면 → 긴 변을 이 화소 수까지
TEXTURE_LIMITS = [(40.0, 1024), (120.0, 512), (300.0, 256), (float("inf"), 64)]
JPEG_QUALITY = 82

# 전달용 파일 하나의 크기
PART_BYTES = 18 * 1024 * 1024

DEFAULT_MATERIAL = "DefaultMaterial"
DEFAULT_LAYERS = ("Layer0", "Untagged", "")


def log(msg):
    print("[export] " + msg, flush=True)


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
    """부품 하나가 직접 가진 면들."""
    __slots__ = ("tri", "uv", "slot", "smooth", "slot_names", "corners")

    def __init__(self, tri, uv, slot, smooth, slot_names):
        self.tri = tri                # (삼각형 수, 3, 3) 꼭짓점 좌표
        self.uv = uv                  # (삼각형 수, 3, 2) 텍스처 좌표
        self.slot = slot              # 삼각형마다의 재질 칸 번호
        self.smooth = smooth          # 삼각형마다: 매끈하게 이어지는 면인지
        self.slot_names = slot_names  # 재질 칸 번호 -> 재질 이름 (None이면 물려받는 재질)
        lo = tri.reshape(-1, 3).min(axis=0)
        hi = tri.reshape(-1, 3).max(axis=0)
        # 부품을 감싸는 상자의 여덟 꼭짓점
        self.corners = np.array([[x, y, z] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])],
                                dtype=np.float64)


class Node:
    __slots__ = ("name", "mesh", "children", "is_def")

    def __init__(self, name, is_def):
        self.name = name
        self.is_def = is_def
        self.mesh = None
        # 자식: (노드 번호, 4x4 변환, 재질 이름 또는 None, 레이어 번호 또는 -1)
        self.children = []


class Reader:
    def __init__(self):
        self.nodes = []
        self.def_index = {}
        self.layer_names = []
        self.layer_index = {}
        self.faces_read = 0
        self.skipped = {"hidden": 0, "layer_off": 0, "errors": 0}
        self.error_samples = []
        self.t0 = time.time()
        self.last_log = time.time()

    def _progress(self):
        now = time.time()
        if now - self.last_log > 5:
            self.last_log = now
            log("reading... nodes=%d faces=%d  %.0fs" % (len(self.nodes), self.faces_read, now - self.t0))

    def _note_error(self, where, error):
        self.skipped["errors"] += 1
        if len(self.error_samples) < 20:
            self.error_samples.append("%s: %r" % (where, error))

    def read_faces(self, entities):
        verts, uvs, tris, slots, smooth = [], [], [], [], []
        slot_names, slot_of = [], {}
        offset = 0
        for face in entities.faces:
            try:
                vs, tri, uv = face.tessfaces
            except Exception:
                continue
            if not tri:
                continue
            if len(uv) != len(vs):
                uv = (list(uv) + [(0.0, 0.0)] * len(vs))[:len(vs)]
            mat = face.material
            key = mat.name if mat else None
            s = slot_of.get(key)
            if s is None:
                s = slot_of[key] = len(slot_names)
                slot_names.append(key)
            # 모서리 중 하나라도 '부드럽게' 표시되어 있으면 매끈한 면으로 본다(애드온과 같은 기준).
            is_smooth = False
            try:
                for edge in face.edges:
                    if edge.GetSmooth():
                        is_smooth = True
                        break
            except Exception:
                pass
            verts.extend(vs)
            uvs.extend(uv)
            for a, b, c in tri:
                tris.append((a + offset, b + offset, c + offset))
            slots.extend([s] * len(tri))
            smooth.extend([is_smooth] * len(tri))
            offset += len(vs)
            self.faces_read += 1
        if not tris:
            return None
        v = np.asarray(verts, dtype=np.float32)
        u = np.asarray(uvs, dtype=np.float32)
        t = np.asarray(tris, dtype=np.int64)
        return Mesh(v[t], u[t], np.asarray(slots, dtype=np.int16), np.asarray(smooth, dtype=np.uint8), slot_names)

    def _layer(self, item):
        """항목의 레이어 번호(기본 레이어면 -1)와 보이는지 여부."""
        try:
            layer = item.layer
            if layer is None:
                return -1, True
            name = layer.name
            visible = bool(layer.visible)
        except Exception:
            return -1, True
        if name in DEFAULT_LAYERS:
            return -1, visible
        index = self.layer_index.get(name)
        if index is None:
            index = self.layer_index[name] = len(self.layer_names)
            self.layer_names.append(name)
        return index, visible

    def _child_info(self, item):
        """숨겨졌거나 꺼진 레이어면 None, 아니면 레이어 번호."""
        try:
            if item.hidden:
                self.skipped["hidden"] += 1
                return None
        except Exception:
            pass
        layer, visible = self._layer(item)
        if not visible:
            self.skipped["layer_off"] += 1
            return None
        return layer

    def build(self, entities, name, is_def=False):
        node = Node(name, is_def)
        index = len(self.nodes)
        self.nodes.append(node)
        node.mesh = self.read_faces(entities)
        self._progress()

        for group in entities.groups:
            try:
                layer = self._child_info(group)
                if layer is None:
                    continue
                child = self.build(group.entities, group.name or "group")
                mat = group.material
                node.children.append(
                    (child, np.asarray(group.transform, dtype=np.float64), mat.name if mat else None, layer))
            except Exception as error:
                self._note_error("group", error)

        for inst in entities.instances:
            try:
                layer = self._child_info(inst)
                if layer is None:
                    continue
                definition = inst.definition
                dname = definition.name
                child = self.def_index.get(dname)
                if child is None:
                    child = self.build(definition.entities, dname, is_def=True)
                    self.def_index[dname] = child
                mat = inst.material
                node.children.append(
                    (child, np.asarray(inst.transform, dtype=np.float64), mat.name if mat else None, layer))
            except Exception as error:
                self._note_error("instance", error)
        return index


# ---------------------------------------------------------------- 배치 펼치기

def expand(reader, root, material_id):
    """나무 구조를 따라 내려가며, 면을 가진 노드마다 세계 변환과 소속을 구한다."""
    nodes = reader.nodes
    p_node, p_mat, p_matrix, p_layer, p_own_layer, p_root = [], [], [], [], [], []
    t0 = time.time()
    last = t0
    default_id = material_id(DEFAULT_MATERIAL)

    # (노드, 변환, 물려받는 재질, 가장 바깥 레이어, 자기 레이어, 맨 위 단계에서 몇 번째 물체인지)
    stack = [(root, np.identity(4), default_id, -1, -1, -1)]
    while stack:
        index, matrix, inherited, top_layer, own_layer, root_child = stack.pop()
        node = nodes[index]
        if node.mesh is not None:
            p_node.append(index)
            p_mat.append(inherited)
            p_matrix.append(matrix[:3, :4])
            p_layer.append(top_layer)
            p_own_layer.append(own_layer)
            p_root.append(root_child)
            if time.time() - last > 5:
                last = time.time()
                log("expanding... placements=%d  %.0fs" % (len(p_node), time.time() - t0))
        for i, (child, transform, mat_name, layer) in enumerate(node.children):
            stack.append((
                child,
                matrix @ transform,
                material_id(mat_name) if mat_name else inherited,
                top_layer if top_layer >= 0 else layer,
                layer if layer >= 0 else own_layer,
                i if index == root else root_child,
            ))

    return {
        "node": np.asarray(p_node, dtype=np.int32),
        "mat": np.asarray(p_mat, dtype=np.int32),
        "matrix": np.asarray(p_matrix, dtype=np.float64).reshape(-1, 3, 4),
        "layer": np.asarray(p_layer, dtype=np.int16),
        "own_layer": np.asarray(p_own_layer, dtype=np.int16),
        "root": np.asarray(p_root, dtype=np.int32),
    }


def zone_distances(reader, placements):
    """배치마다, 그것을 감싸는 상자가 걷는 구역에서 얼마나 떨어져 있는지(m)."""
    x0, x1, y0, y1 = ZONE
    count = len(placements["node"])
    dist = np.zeros(count, dtype=np.float32)
    box = np.zeros((count, 6), dtype=np.float32)
    order = np.argsort(placements["node"], kind="stable")
    node_sorted = placements["node"][order]
    bounds = np.flatnonzero(np.r_[True, node_sorted[1:] != node_sorted[:-1], True])
    for b in range(len(bounds) - 1):
        ids = order[bounds[b]:bounds[b + 1]]
        corners = reader.nodes[int(node_sorted[bounds[b]])].mesh.corners
        m = placements["matrix"][ids]
        world = np.einsum("cj,kij->kci", corners, m[:, :, :3]) + m[:, None, :, 3]
        lo, hi = world.min(axis=1), world.max(axis=1)
        dx = np.maximum(np.maximum(x0 - hi[:, 0], lo[:, 0] - x1), 0.0)
        dy = np.maximum(np.maximum(y0 - hi[:, 1], lo[:, 1] - y1), 0.0)
        dist[ids] = np.hypot(dx, dy)
        box[ids, :3] = lo
        box[ids, 3:] = hi
    return dist, box


# ---------------------------------------------------------------- 텍스처

def texture_limit(distance):
    for limit_distance, size in TEXTURE_LIMITS:
        if distance <= limit_distance:
            return size
    return TEXTURE_LIMITS[-1][1]


def export_texture(texture, tmp_dir, out_dir, index, max_size):
    """
    텍스처 하나를 꺼내서 필요한 크기로 줄여 저장한다.
    투명한 부분이 있으면 PNG, 없으면 JPEG로 저장한다.
    """
    original = os.path.basename(str(texture.name).replace("\\", "/")) or "texture.png"
    ext = os.path.splitext(original)[1].lower() or ".png"
    tmp_path = os.path.join(tmp_dir, "t%04d%s" % (index, ext))
    texture.write(tmp_path)
    image = bpy.data.images.load(tmp_path, check_existing=False)
    try:
        w, h = image.size
        if w == 0 or h == 0:
            raise RuntimeError("empty image")
        scale = min(1.0, max_size / float(max(w, h)))
        nw, nh = max(1, int(round(w * scale))), max(1, int(round(h * scale)))
        if (nw, nh) != (w, h):
            image.scale(nw, nh)
        has_alpha = False
        if image.channels == 4:
            pixels = np.empty(nw * nh * 4, dtype=np.float32)
            image.pixels.foreach_get(pixels)
            has_alpha = bool(pixels[3::4].min() < 0.98)
        name = "t%04d%s" % (index, ".png" if has_alpha else ".jpg")
        image.file_format = "PNG" if has_alpha else "JPEG"
        image.save(filepath=os.path.join(out_dir, name), quality=JPEG_QUALITY)
    finally:
        bpy.data.images.remove(image)
        try:
            os.remove(tmp_path)
        except OSError:
            pass
    return {"file": name, "width": nw, "height": nh, "alpha": has_alpha, "source_width": w, "source_height": h}


# ---------------------------------------------------------------- 전체 진행

def run_export(skp_path, out_dir=None, sketchup=None):
    global ZONE
    t_start = time.time()
    source_name = os.path.splitext(os.path.basename(skp_path))[0]
    # 이름이 조금 달라도(예: BP_2013_day) 표의 이름이 들어 있으면 그 구역을 쓴다.
    zone_key = next((key for key in ZONES if key.lower() in source_name.lower()), None)
    if zone_key is not None:
        ZONE = ZONES[zone_key]
        log("zone for %s: %s" % (source_name, (ZONE,)))
    else:
        ZONE = ZONE_UNKNOWN
        log("WARNING: no zone listed for %s - every texture is kept at full size" % source_name)
    if sketchup is None:
        sketchup = find_sketchup_module()
    if out_dir is None:
        base = os.path.splitext(os.path.basename(skp_path))[0]
        out_dir = os.path.join(os.path.dirname(skp_path), "christmas_export_" + base)
    data_dir = os.path.join(out_dir, "data")
    tex_dir = os.path.join(data_dir, "textures")
    tmp_dir = os.path.join(out_dir, "_tmp")
    upload_dir = os.path.join(out_dir, "upload")
    for folder in (upload_dir, data_dir):
        if os.path.isdir(folder):
            shutil.rmtree(folder)
    for folder in (tex_dir, tmp_dir, upload_dir):
        os.makedirs(folder, exist_ok=True)

    log("opening %s" % skp_path)
    model = sketchup.Model.from_file(skp_path)
    log("opened in %.0fs" % (time.time() - t_start))

    # 재질
    materials = []
    mat_index = {}
    mat_objects = {}

    def material_id(name):
        i = mat_index.get(name)
        if i is None:
            i = mat_index[name] = len(materials)
            materials.append({"name": name, "color": [200, 200, 200, 255], "opacity": 1.0, "texture": None})
        return i

    material_id(DEFAULT_MATERIAL)
    for mat in model.materials:
        entry = materials[material_id(mat.name)]
        mat_objects[mat.name] = mat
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
                    "width": int(w), "height": int(h),
                    "s_scale": float(s_scale), "t_scale": float(t_scale),
                }
        except Exception:
            pass
    log("materials: %d" % len(materials))

    # 구조
    reader = Reader()
    root = reader.build(model.entities, "(model)")
    for node in reader.nodes:
        if node.mesh is not None:
            for name in node.mesh.slot_names:
                if name is not None:
                    material_id(name)
    log("structure read: nodes=%d definitions=%d faces=%d  %.0fs"
        % (len(reader.nodes), len(reader.def_index), reader.faces_read, time.time() - t_start))

    placements = expand(reader, root, material_id)
    count = len(placements["node"])
    log("placements: %d  %.0fs" % (count, time.time() - t_start))
    if count == 0:
        raise RuntimeError("No geometry found in the file.")

    dist, box = zone_distances(reader, placements)
    log("distances done  %.0fs" % (time.time() - t_start))

    # 재질마다: 걷는 구역에서 가장 가까이 쓰인 거리
    mat_dist = np.full(len(materials), np.inf, dtype=np.float32)
    order = np.argsort(placements["node"], kind="stable")
    node_sorted = placements["node"][order]
    bounds = np.flatnonzero(np.r_[True, node_sorted[1:] != node_sorted[:-1], True])
    for b in range(len(bounds) - 1):
        ids = order[bounds[b]:bounds[b + 1]]
        mesh = reader.nodes[int(node_sorted[bounds[b]])].mesh
        nearest = float(dist[ids].min())
        for name in mesh.slot_names:
            if name is not None:
                i = material_id(name)
                mat_dist[i] = min(mat_dist[i], nearest)
            else:
                np.minimum.at(mat_dist, placements["mat"][ids], dist[ids])

    # 텍스처 꺼내기
    todo = [i for i, m in enumerate(materials)
            if m["texture"] and np.isfinite(mat_dist[i]) and m["name"] in mat_objects]
    log("textures to export: %d" % len(todo))
    t_tex = time.time()
    last = t_tex
    failed = 0
    for n, i in enumerate(todo):
        entry = materials[i]
        try:
            saved = export_texture(mat_objects[entry["name"]].texture, tmp_dir, tex_dir, i,
                                   texture_limit(float(mat_dist[i])))
            entry["texture"].update(saved)
        except Exception as error:
            failed += 1
            entry["texture"]["error"] = repr(error)
        if time.time() - last > 5:
            last = time.time()
            frac = (n + 1) / len(todo)
            log("textures  %5.1f%%  %d/%d  %.0fs elapsed, about %.0fs left"
                % (frac * 100, n + 1, len(todo), last - t_tex, (last - t_tex) / frac * (1 - frac)))
    for i, entry in enumerate(materials):
        entry["nearest_use_m"] = float(mat_dist[i]) if np.isfinite(mat_dist[i]) else None
    log("textures done: %d ok, %d failed  %.0fs" % (len(todo) - failed, failed, time.time() - t_start))

    # 모양: 놓인 적이 있는 노드만 차례로 이어 붙인다.
    used = np.unique(placements["node"])
    mesh_of_node = np.full(len(reader.nodes), -1, dtype=np.int32)
    mesh_of_node[used] = np.arange(len(used), dtype=np.int32)
    tri_offset = [0]
    slot_offset = [0]
    slot_mat = []
    mesh_names = []
    for node_index in used:
        node = reader.nodes[int(node_index)]
        tri_offset.append(tri_offset[-1] + len(node.mesh.tri))
        slot_offset.append(slot_offset[-1] + len(node.mesh.slot_names))
        slot_mat.extend(material_id(n) if n is not None else -1 for n in node.mesh.slot_names)
        mesh_names.append([node.name, bool(node.is_def)])
    meshes = [reader.nodes[int(i)].mesh for i in used]
    log("packing %d meshes, %d triangles..." % (len(meshes), tri_offset[-1]))
    np.savez_compressed(
        os.path.join(data_dir, "geometry.npz"),
        tri_pos=np.concatenate([m.tri for m in meshes]),
        tri_uv=np.concatenate([m.uv for m in meshes]),
        tri_slot=np.concatenate([m.slot for m in meshes]),
        tri_smooth=np.concatenate([m.smooth for m in meshes]),
        mesh_tri_offset=np.asarray(tri_offset, dtype=np.int64),
        mesh_slot_offset=np.asarray(slot_offset, dtype=np.int64),
        slot_mat=np.asarray(slot_mat, dtype=np.int32),
        place_mesh=mesh_of_node[placements["node"]],
        place_matrix=placements["matrix"].astype(np.float32),
        place_mat=placements["mat"],
        place_layer=placements["layer"],
        place_own_layer=placements["own_layer"],
        place_root=placements["root"],
        place_dist=dist,
        place_box=box,
    )
    log("geometry saved  %.0fs" % (time.time() - t_start))

    report = {
        "version": 1,
        "source": os.path.basename(skp_path),
        "seconds": round(time.time() - t_start, 1),
        "units": "meters, z up",
        "zone": None if ZONE == ZONE_UNKNOWN else list(ZONE),
        "texture_limits": [[d if np.isfinite(d) else None, s] for d, s in TEXTURE_LIMITS],
        "totals": {
            "nodes": len(reader.nodes),
            "definitions": len(reader.def_index),
            "faces_read": reader.faces_read,
            "meshes": len(meshes),
            "unique_triangles": int(tri_offset[-1]),
            "placements": int(count),
            "textures_exported": len(todo) - failed,
            "textures_failed": failed,
        },
        "skipped": reader.skipped,
        "error_samples": reader.error_samples,
        "layers": reader.layer_names,
        "materials": materials,
        "meshes": mesh_names,
    }
    with open(os.path.join(data_dir, "export.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False)

    # 전달용 묶음: data 폴더를 하나로 묶은 뒤 잘게 나눈다.
    shutil.rmtree(tmp_dir, ignore_errors=True)
    bundle = os.path.join(out_dir, "bundle.zip")
    with zipfile.ZipFile(bundle, "w", zipfile.ZIP_STORED) as z:
        for folder, _dirs, files in os.walk(data_dir):
            for name in sorted(files):
                path = os.path.join(folder, name)
                z.write(path, os.path.relpath(path, data_dir).replace("\\", "/"))
    size = os.path.getsize(bundle)
    parts = max(1, -(-size // PART_BYTES))
    with open(bundle, "rb") as src:
        for p in range(parts):
            with open(os.path.join(upload_dir, "christmas_part_%02d_of_%02d.bin" % (p + 1, parts)), "wb") as dst:
                dst.write(src.read(PART_BYTES))
    os.remove(bundle)

    log("DONE in %.0fs" % (time.time() - t_start))
    log("total size %.1f MB in %d part file(s)" % (size / 1048576.0, parts))
    log("send the files in: %s" % upload_dir)
    return out_dir


# ---------------------------------------------------------------- Blender 안에서의 실행

if bpy is not None:
    from bpy.props import StringProperty
    from bpy_extras.io_utils import ImportHelper

    class CHRISTMAS_OT_skp_export(bpy.types.Operator, ImportHelper):
        """skp 파일을 골라 내보내기를 실행한다"""
        bl_idname = "christmas.skp_export"
        bl_label = "Export this SKP"

        filename_ext = ".skp"
        filter_glob: StringProperty(default="*.skp", options={"HIDDEN"})

        def execute(self, context):
            try:
                out_dir = run_export(self.filepath)
            except Exception as error:
                text = traceback.format_exc()
                print(text, flush=True)
                try:
                    with open(os.path.join(os.path.dirname(self.filepath), "christmas_export_error.txt"),
                              "w", encoding="utf-8") as f:
                        f.write(text)
                except Exception:
                    pass
                self.report({"ERROR"}, "Export failed: %s" % error)
                return {"CANCELLED"}
            self.report({"INFO"}, "Export finished: %s" % out_dir)
            return {"FINISHED"}

    def _start():
        try:
            bpy.utils.unregister_class(CHRISTMAS_OT_skp_export)
        except Exception:
            pass
        bpy.utils.register_class(CHRISTMAS_OT_skp_export)
        bpy.ops.christmas.skp_export("INVOKE_DEFAULT")

    if __name__ == "__main__" and not bpy.app.background:
        _start()
