# 사용법: walkview.py <빌드 폴더> out.png x0 x1 z0 z1 [격자 간격 m] [표시: 이름,x,z ...]
# 걷는 구역 그림(walk_preview.png)의 한 부분을 웹 좌표의 격자와 함께 그린다. 북쪽(-z)이 위.
import sys, json
from PIL import Image, ImageDraw
d, out = sys.argv[1], sys.argv[2]; x0, x1, z0, z1 = [float(v) for v in sys.argv[3:7]]
step = float(sys.argv[7]) if len(sys.argv) > 7 else 10.0
m = json.load(open(d + "/walk.json")); im = Image.open(d + "/walk_preview.png")
c = m["cell"]; px = lambda x: (x - m["minX"]) / c; pz = lambda z: (z - m["minZ"]) / c
crop = im.crop((int(px(x0)), int(pz(z0)), int(px(x1)), int(pz(z1))))
k = max(1, int(1800 / max(crop.size)))
crop = crop.resize((crop.width * k, crop.height * k), Image.NEAREST); dr = ImageDraw.Draw(crop)
import math
gx = math.ceil(x0 / step) * step
while gx < x1:
    X = (gx - x0) / c * k; dr.line([(X, 0), (X, crop.height)], fill=(0, 160, 0), width=1); dr.text((X + 2, 2), "%g" % gx, fill=(0, 110, 0)); gx += step
gz = math.ceil(z0 / step) * step
while gz < z1:
    Z = (gz - z0) / c * k; dr.line([(0, Z), (crop.width, Z)], fill=(0, 160, 0), width=1); dr.text((2, Z + 2), "%g" % gz, fill=(0, 110, 0)); gz += step
for a in sys.argv[8:]:
    name, x, z = a.split(","); X, Z = (float(x) - x0) / c * k, (float(z) - z0) / c * k
    dr.ellipse([X - 5, Z - 5, X + 5, Z + 5], outline=(255, 0, 255), width=2); dr.text((X + 7, Z - 5), name, fill=(160, 0, 160))
crop.save(out); print(out, crop.size)
