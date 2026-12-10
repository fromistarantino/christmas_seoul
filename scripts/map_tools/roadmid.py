# 사용법: roadmid.py <scan 폴더> ox oy oz 재질,재질 "x,z x,z ..."  → 각 점 둘레에서 도로의 한가운데(가장자리에서 가장 먼 칸)와 반폭
import sys, json, numpy as np
from scipy import ndimage
d = sys.argv[1]; ox, oy, oz = [float(v) for v in sys.argv[2:5]]; mats = sys.argv[5].split(",")
scan = json.load(open(d + "/scan.json", encoding="utf-8")); g = scan["grid"]; c = g["cell"]
data = np.load(d + "/scan.npz"); names = [m["name"] for m in scan["materials"]]
wz, wm = data["walk_z"], data["walk_mat"]; has = wz != g["nodata"]; fz = wz.astype(np.float32) / 100 + g["z_base"]
road = has & np.isin(wm, [names.index(n) for n in mats if n in names]) & (np.abs(fz - oz) < 2.5)
road = ndimage.binary_closing(road, iterations=1)
dt = ndimage.distance_transform_edt(road) * c
R = int(float(sys.argv[7]) / c) if len(sys.argv) > 7 else int(6 / c)
out = []
for p in sys.argv[6].split():
    x, z = [float(v) for v in p.split(",")]
    col = int((x + ox - g["x0"]) / c); row = int((oy - z - g["y0"]) / c)
    sub = dt[row - R:row + R + 1, col - R:col + R + 1]
    i, j = np.unravel_index(np.argmax(sub), sub.shape)
    r2, c2 = row - R + i, col - R + j
    X = g["x0"] + (c2 + 0.5) * c - ox; Z = oy - (g["y0"] + (r2 + 0.5) * c)
    out.append((round(X, 1), round(Z, 1), round(float(sub[i, j]), 1), round(float(fz[r2, c2] - oz), 2)))
for o in out: print("  [%6.1f, %6.1f]  반폭 %.1f  높이 %+.2f" % o)
