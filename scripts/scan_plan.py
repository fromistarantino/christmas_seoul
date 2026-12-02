# -*- coding: utf-8 -*-
"""
훑어보기 결과(scan.json, scan.npz)로 평면도를 그린다.

  python scripts/scan_plan.py <scan 폴더> <그림을 저장할 폴더> <한글 글꼴 파일(.otf/.ttf)>

만드는 그림:
  plan_full.png   전체 평면도 (주요 장소 이름과 제안 구역 표시)
  plan_zone.png   문 주변 확대 (걸을 수 있는 바닥을 색으로 표시)

필요한 것: numpy, pillow, scipy
"""
import json
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

scan_dir, out_dir, font_path = sys.argv[1], sys.argv[2], sys.argv[3]

report = json.load(open(scan_dir + "/scan.json", encoding="utf-8"))
grid = report["grid"]
materials = report["materials"]
data = np.load(scan_dir + "/scan.npz")
NODATA = grid["nodata"]
CELL = grid["cell"]
names = [m["name"] for m in materials]
colors = np.array([m["color"][:3] for m in materials], dtype=np.float32)

# 흥인지문 일대에서 눈으로 확인한 값들
ROAD_MATERIAL = "DP2_mat_004"      # 차도의 아스팔트
GATE = (362, 472)                  # 흥인지문의 자리 (세계 좌표, m)
PLAZA_SEED = (418, 486)            # 문 동쪽 광장의 한 점: 여기서 이어진 바닥을 구역으로 본다
SPAWN = (442, 474)                 # 입장 위치 제안


def fill_gaps(values, mats, rounds=3):
    """점이 안 찍힌 작은 빈틈을 이웃 값으로 메운다."""
    values, mats = values.copy(), mats.copy()
    for _ in range(rounds):
        empty = values == NODATA
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            nv, nm = np.roll(values, (dy, dx), (0, 1)), np.roll(mats, (dy, dx), (0, 1))
            take = empty & (nv != NODATA)
            values[take], mats[take] = nv[take], nm[take]
            empty = values == NODATA
    return values, mats


def cell_of(x, y):
    return int((x - grid["x0"]) / CELL), int((y - grid["y0"]) / CELL)


top_z, top_mat = fill_gaps(data["top_z"], data["top_mat"])
walk_z, walk_mat = fill_gaps(data["walk_z"], data["walk_mat"])
height_m = np.where(top_z != NODATA, top_z, 0) / 100.0 + grid["z_base"]

# 바탕 그림: 재질 색 + 높이에 따른 밝기 + 경사에 따른 음영
gy, gx = np.gradient(height_m, CELL)
shade = np.clip(1.0 - gx * 0.10 + gy * 0.10, 0.6, 1.2)
base = colors[top_mat] / 255.0 * (0.85 + 0.15 * np.clip(height_m / 60, 0, 1))[:, :, None] * shade[:, :, None]
base[top_z == NODATA] = (0.12, 0.13, 0.16)

# 바닥 분류
walk_color = colors[walk_mat]
is_green = (walk_color[:, :, 1] > walk_color[:, :, 0] + 8) & (walk_color[:, :, 1] > walk_color[:, :, 2] + 8)
has_floor = walk_z != NODATA
road = has_floor & (walk_mat == names.index(ROAD_MATERIAL))
paved = has_floor & ~road & ~is_green
lawn = has_floor & is_green
# 위에 가리는 것(건물, 지붕)이 없는 바닥
open_sky = has_floor & ((top_z.astype(np.int32) - walk_z.astype(np.int32)) < 60)

# 문이 선 '섬': 도로가 아닌 바닥으로 이어진 영역
labels, _ = ndimage.label(paved | lawn)
seed = cell_of(*PLAZA_SEED)
island = labels == labels[seed[1], seed[0]]
ys, xs = np.nonzero(island)
bounds = (grid["x0"] + xs.min() * CELL, grid["x0"] + xs.max() * CELL,
          grid["y0"] + ys.min() * CELL, grid["y0"] + ys.max() * CELL)
print("섬의 범위(m): x %.0f~%.0f, y %.0f~%.0f  → 동서 %.0fm, 남북 %.0fm"
      % (*bounds, bounds[1] - bounds[0], bounds[3] - bounds[2]))
print("섬의 넓이: 포장 %d m², 잔디 %d m², 그중 하늘이 열린 포장 %d m²"
      % ((island & paved).sum() * CELL ** 2, (island & lawn).sum() * CELL ** 2,
         (island & paved & open_sky).sum() * CELL ** 2))
np.save(out_dir + "/island.npy", island)


def font(size):
    return ImageFont.truetype(font_path, size)


def label(draw, xy, text, size=26, fill=(255, 255, 255), anchor="mm"):
    draw.text(xy, text, font=font(size), fill=fill, anchor=anchor, stroke_width=4, stroke_fill=(20, 24, 40))


# ---------- 그림 1: 전체 평면도 (북쪽이 위)
H = base.shape[0]
full = Image.fromarray((np.clip(base, 0, 1) * 255).astype(np.uint8)[::-1])
draw = ImageDraw.Draw(full)


def px(x, y):
    return (x - grid["x0"]) / CELL, H - (y - grid["y0"]) / CELL


label(draw, px(*GATE), "흥인지문", 30, (255, 226, 160))
label(draw, px(300, 640), "성곽공원", 24)
label(draw, px(560, 270), "청계천", 24, (170, 220, 255))
bx, by = px(700, 95)
draw.line([bx, by, bx + 200 / CELL, by], fill=(255, 255, 255), width=5)
label(draw, (bx + 100 / CELL, by - 22), "200 m", 22)
label(draw, (60, 40), "북 ↑", 26, anchor="lm")
a, b = px(bounds[0] - 12, bounds[3] + 12), px(bounds[1] + 12, bounds[2] - 12)
draw.rectangle([a[0], a[1], b[0], b[1]], outline=(255, 208, 138), width=5)
label(draw, (a[0], a[1] - 22), "제안 구역", 24, (255, 208, 138), anchor="lm")
full.save(out_dir + "/plan_full.png")

# ---------- 그림 2: 문 주변 확대
center, half_w, half_h, K = (375, 478), 150, 125, 4
c0, c1 = cell_of(center[0] - half_w, center[1] - half_h), cell_of(center[0] + half_w, center[1] + half_h)
sub = base[c0[1]:c1[1], c0[0]:c1[0]].copy()


def tint(mask, color, alpha):
    m = mask[c0[1]:c1[1], c0[0]:c1[0]]
    sub[m] = sub[m] * (1 - alpha) + np.array(color) * alpha


tint(island & paved, (1.0, 0.82, 0.35), 0.55)
tint(island & lawn, (0.45, 0.9, 0.5), 0.45)
tint(road & ~island, (0.35, 0.6, 1.0), 0.35)
rows = c1[1] - c0[1]
zoom = Image.fromarray((np.clip(sub, 0, 1) * 255).astype(np.uint8)[::-1]).resize(
    ((c1[0] - c0[0]) * K, rows * K), Image.NEAREST)
draw = ImageDraw.Draw(zoom)


def pz(x, y):
    return ((x - grid["x0"]) / CELL - c0[0]) * K, (rows - ((y - grid["y0"]) / CELL - c0[1])) * K


label(draw, pz(*GATE), "흥인지문", 34, (255, 226, 160))
label(draw, pz(397, 474), "옹성", 24)
label(draw, pz(300, 560), "성곽공원", 26)
label(draw, pz(290, 430), "큰 도로", 26, (190, 215, 255))
p = pz(*SPAWN)
draw.ellipse([p[0] - 14, p[1] - 14, p[0] + 14, p[1] + 14], fill=(255, 90, 90), outline=(255, 255, 255), width=4)
q = pz(SPAWN[0] - 22, SPAWN[1])
draw.line([p, q], fill=(255, 255, 255), width=6)
draw.polygon([q, (q[0] + 16, q[1] - 10), (q[0] + 16, q[1] + 10)], fill=(255, 255, 255))
label(draw, (p[0] + 22, p[1] - 30), "입장 위치(제안)", 24, (255, 170, 170), anchor="lm")
bx, by = pz(center[0] + half_w - 70, center[1] - half_h + 12)
draw.line([bx, by, bx + 50 / CELL * K, by], fill=(255, 255, 255), width=6)
label(draw, (bx + 25 / CELL * K, by - 24), "50 m", 24)
label(draw, (30, 40), "북 ↑", 28, anchor="lm")
legend = [((255, 214, 120), "노랑: 걸을 수 있는 포장 바닥 (제안 구역)"),
          ((140, 225, 150), "초록: 잔디 (눈밭으로 걸을지 선택)"),
          ((130, 170, 255), "파랑: 차도 (구역 밖)")]
lx, ly = 30, zoom.size[1] - 150
for i, (color, text) in enumerate(legend):
    draw.rectangle([lx, ly + i * 44, lx + 34, ly + i * 44 + 30], fill=color, outline=(255, 255, 255), width=2)
    label(draw, (lx + 48, ly + i * 44 + 15), text, 24, anchor="lm")
zoom.save(out_dir + "/plan_zone.png")
print("그림 저장:", out_dir)
