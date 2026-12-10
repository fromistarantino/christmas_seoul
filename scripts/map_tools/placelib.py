# 걷는 구역 지도를 읽어, 거점 자리가 트였는지 확인하고 가장 가까운 트인 자리로 옮겨 주는 도구
import json, math, numpy as np
from PIL import Image
from scipy import ndimage

class Walk:
    def __init__(self, d):
        self.m = m = json.load(open(d + "/walk.json")); im = np.array(Image.open(d + "/walk.png"))
        self.walk = (im[..., 1] & 1) > 0
        code = im[..., 0].astype(np.int32) | (im[..., 2].astype(np.int32) << 8)
        self.h = m["heightBase"] + code * m["heightStep"]
        free = self.walk.copy()
        # 코드로 세우는 나무도 장애물이다
        for t in json.load(open(d + "/trees.json")):
            cx, cz = self.cell(t[0], t[2]); r = int((min(t[4], 2.0) * 0.4 + 0.6) / m["cell"])
            free[max(cz - r, 0):cz + r + 1, max(cx - r, 0):cx + r + 1] = False
        self.clear = ndimage.distance_transform_edt(free) * m["cell"]
        self.used = []   # (x, z, r, 이름)
    def cell(self, x, z):
        m = self.m; return int((x - m["minX"]) / m["cell"]), int((z - m["minZ"]) / m["cell"])
    def height(self, x, z):
        cx, cz = self.cell(x, z); return float(self.h[cz, cx])
    def ok(self, x, z, r):
        cx, cz = self.cell(x, z)
        if not (0 <= cx < self.m["width"] and 0 <= cz < self.m["height"]): return False
        if self.clear[cz, cx] < r: return False
        k = int(r / self.m["cell"]); patch = self.h[cz - k:cz + k + 1, cx - k:cx + k + 1]
        if patch.max() - patch.min() > 0.35: return False
        return all(math.hypot(x - ux, z - uz) >= r + ur for ux, uz, ur, _ in self.used)
    def snap(self, name, x, z, r, reach=25.0, step=0.5):
        """(x, z)에서 가장 가까운, 반지름 r이 트인 평평한 자리. 못 찾으면 멈춘다."""
        best = None
        n = int(reach / step)
        for i in range(-n, n + 1):
            for j in range(-n, n + 1):
                d = math.hypot(i, j) * step
                if d > reach or (best and d >= best[0]): continue
                px, pz = x + i * step, z + j * step
                if self.ok(px, pz, r): best = (d, px, pz)
        if best is None: raise SystemExit("자리를 못 찾음: %s (%.1f, %.1f) r=%.1f" % (name, x, z, r))
        _, px, pz = best
        self.used.append((px, pz, r, name))
        if best[0] > 0.01: print("  옮김 %-14s (%.1f, %.1f) → (%.1f, %.1f)  %.1fm" % (name, x, z, px, pz, best[0]))
        return round(px, 2), round(pz, 2)
