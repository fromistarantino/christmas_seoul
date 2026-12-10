# 사용법: roadview.py <scan 폴더> out.png ox oy oz x0 x1 z0 z1 step 재질,재질 [표시 이름,x,z ...]
# 훑어보기 지도에서 차도 재질인 칸을 웹 좌표로 그린다. 북쪽(-z)이 위. 색: 재질마다 다름, 회색 = 다른 바닥
import sys, json, math, numpy as np
from PIL import Image, ImageDraw
d, out = sys.argv[1], sys.argv[2]; ox, oy, oz, x0, x1, z0, z1, step = [float(v) for v in sys.argv[3:11]]
mats = sys.argv[11].split(",")
scan = json.load(open(d + "/scan.json", encoding="utf-8")); g = scan["grid"]; c = g["cell"]
data = np.load(d + "/scan.npz"); names = [m["name"] for m in scan["materials"]]
wz, wm = data["walk_z"], data["walk_mat"]; has = wz != g["nodata"]; fz = wz.astype(np.float32) / 100 + g["z_base"]
k = 3.0  # 1m에 몇 픽셀
W, H = int((x1 - x0) * k), int((z1 - z0) * k)
xs = x0 + (np.arange(W) + 0.5) / k; zs = z0 + (np.arange(H) + 0.5) / k
ci = np.clip(((xs + ox - g["x0"]) / c).astype(int), 0, wz.shape[1] - 1)
ri = np.clip(((oy - zs - g["y0"]) / c).astype(int), 0, wz.shape[0] - 1)
R, C = np.meshgrid(ri, ci, indexing="ij")
img = np.full((H, W, 3), 30, np.uint8)
h = has[R, C]; low = np.abs(fz[R, C] - oz) < 2.0
img[h] = (90, 90, 90); img[h & low] = (200, 200, 200)
cols = [(230, 120, 30), (40, 120, 230), (40, 180, 80), (200, 40, 200)]
for i, n in enumerate(mats):
    if n in names: img[h & (wm[R, C] == names.index(n))] = cols[i % 4]
im = Image.fromarray(img); dr = ImageDraw.Draw(im)
gx = math.ceil(x0 / step) * step
while gx < x1:
    X = (gx - x0) * k; dr.line([(X, 0), (X, H)], fill=(0, 90, 0)); dr.text((X + 2, 2), "%g" % gx, fill=(0, 255, 0)); gx += step
gz = math.ceil(z0 / step) * step
while gz < z1:
    Z = (gz - z0) * k; dr.line([(0, Z), (W, Z)], fill=(0, 90, 0)); dr.text((2, Z + 2), "%g" % gz, fill=(0, 255, 0)); gz += step
pts = []
for a in sys.argv[12:]:
    name, x, z = a.split(","); X, Z = (float(x) - x0) * k, (float(z) - z0) * k
    dr.ellipse([X - 4, Z - 4, X + 4, Z + 4], outline=(255, 0, 255), width=2); dr.text((X + 6, Z - 5), name, fill=(255, 255, 0)); pts.append((X, Z))
im.save(out); print(out, im.size)
