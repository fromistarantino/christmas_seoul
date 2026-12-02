# -*- coding: utf-8 -*-
"""
가짜 skp 읽기 모듈.
실제 SketchUp 읽기 부품은 Windows에서만 돌아가므로, 같은 모양의 흉내 모듈로
스크립트를 시험한다. 간단한 가상의 도시(땅, 도로, 건물, 나무)를 만들어 돌려준다.
"""
import math
import struct
import zlib


def write_png(path, width, height, alpha):
    """시험용 그림 파일을 만든다(줄무늬, alpha가 True면 한쪽 구석이 투명)."""
    channels = 4 if alpha else 3
    rows = []
    for y in range(height):
        row = bytearray([0])
        for x in range(width):
            v = 200 if (x // 16 + y // 16) % 2 else 120
            row += bytes((v, v // 2, 80))
            if alpha:
                row.append(0 if (x < width // 3 and y < height // 3) else 255)
        rows.append(bytes(row))

    def chunk(kind, data):
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", width, height, 8, 6 if alpha else 2, 0, 0, 0)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header)
                + chunk(b"IDAT", zlib.compress(b"".join(rows), 6)) + chunk(b"IEND", b""))


class Layer:
    def __init__(self, name, visible=True):
        self.name = name
        self.visible = visible


class Texture:
    def __init__(self, name, w, h, alpha=False):
        self.name = name
        self.dimensions = (w, h, 1.0 / w, 1.0 / h)
        self.use_alpha_channel = alpha

        self._alpha = alpha

    def write(self, filename):
        # 실제 부품처럼 그림 파일을 써 준다. 시험이 빨리 끝나도록 크기는 4분의 1로 한다.
        w, h = self.dimensions[0] // 4, self.dimensions[1] // 4
        write_png(filename, w, h, self._alpha)


class Material:
    def __init__(self, name, color, texture=None, opacity=1.0):
        self.name = name
        self.color = color
        self.opacity = opacity
        self.texture = texture if texture else False


class Edge:
    def __init__(self, smooth):
        self._smooth = smooth

    def GetSmooth(self):
        return self._smooth


class Face:
    def __init__(self, verts, material=None, smooth=False):
        self._verts = verts
        self.material = material
        self.st_scale = (1.0, 1.0)
        self.edges = [Edge(False), Edge(smooth)]

    @property
    def tessfaces(self):
        n = len(self._verts)
        tris = [(0, i, i + 1) for i in range(1, n - 1)]
        uvs = [(v[0], v[1]) for v in self._verts]
        return list(self._verts), tris, uvs


class Entities:
    def __init__(self):
        self._faces, self._groups, self._instances = [], [], []

    faces = property(lambda self: iter(self._faces))
    groups = property(lambda self: iter(self._groups))
    instances = property(lambda self: iter(self._instances))


class Component:
    def __init__(self, name):
        self.name = name
        self.entities = Entities()


class Group:
    def __init__(self, name, transform, material=None, layer=None, hidden=False):
        self.name, self.transform, self.material = name, transform, material
        self.layer, self.hidden = layer, hidden
        self.entities = Entities()


class Instance:
    def __init__(self, definition, transform, material=None, layer=None, hidden=False, name=""):
        self.definition, self.transform, self.material = definition, transform, material
        self.layer, self.hidden, self.name = layer, hidden, name


def transform(x=0.0, y=0.0, z=0.0, sx=1.0, sy=1.0, sz=1.0, deg=0.0):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return [[c * sx, -s * sy, 0, x], [s * sx, c * sy, 0, y], [0, 0, sz, z], [0, 0, 0, 1]]


def box_faces(material=None):
    """가로 세로 높이가 1인 상자의 여섯 면"""
    p = [(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0), (0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)]
    quads = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return [Face([p[i] for i in q], material) for q in quads]


class Model:
    def __init__(self):
        self.layer0 = Layer("Layer0")
        self.layer_off = Layer("hidden stuff", visible=False)
        self._layers = [self.layer0, self.layer_off]
        self.mat = {
            "ground": Material("ground", (230, 230, 235, 255)),
            "road": Material("road", (90, 90, 95, 255), Texture("road.png", 1024, 1024)),
            "wall": Material("wall", (200, 180, 150, 255), Texture("wall.png", 6000, 3000, True)),
            "unused": Material("unused", (10, 10, 10, 255), Texture("unused.png", 512, 512)),
            "roof": Material("roof", (60, 60, 70, 255)),
            "leaf": Material("leaf", (40, 120, 60, 255)),
        }
        self.entities = Entities()

        # 땅(400 x 300)과 그 위에 5cm 올라온 도로
        ground = Group("ground", transform(), layer=self.layer0)
        ground.entities._faces.append(Face([(-200, -150, 0), (200, -150, 0), (200, 150, 0), (-200, 150, 0)], self.mat["ground"]))
        road = Group("road", transform(z=0.05), layer=self.layer0)
        road.entities._faces.append(Face([(-10, -150, 0), (10, -150, 0), (10, 150, 0), (-10, 150, 0)], self.mat["road"]))
        self.entities._groups += [ground, road]

        # 건물: 재질을 물려받는 벽과 지붕 재질이 정해진 윗면
        box = Component("box")
        faces = box_faces()
        faces[1].material = self.mat["roof"]
        box.entities._faces += faces
        # 나무: 줄기와 잎(안에 든 부품)
        leaf = Component("leaf_ball")
        leaf.entities._faces += box_faces(self.mat["leaf"])
        for face in leaf.entities._faces:
            face.edges = [Edge(True)]  # 잎은 매끈한 면으로 표시해 둔다
        tree = Component("tree")
        tree.entities._faces += box_faces()
        tree.entities._instances.append(Instance(leaf, transform(-1, -1, 1, 3, 3, 3)))
        self._defs = [box, leaf, tree]

        for i in range(8):
            for side in (-1, 1):
                x = side * (30 + (i % 3) * 8)
                self.entities._instances.append(
                    Instance(box, transform(x, -130 + i * 34, 0, 20, 24, 12 + i * 4, deg=side * 5), self.mat["wall"], self.layer0)
                )
        for i in range(60):
            self.entities._instances.append(Instance(tree, transform(-14 if i % 2 else 13, -145 + i * 4.8, 0, 1, 1, 4)))
        # 숨긴 것과 꺼진 레이어의 것은 결과에 나오면 안 된다
        self.entities._instances.append(Instance(box, transform(0, 0, 0, 50, 50, 300), self.mat["wall"], hidden=True))
        self.entities._instances.append(Instance(box, transform(100, 0, 0, 50, 50, 300), self.mat["wall"], self.layer_off))

    @staticmethod
    def from_file(filename):
        return Model()

    materials = property(lambda self: iter(self.mat.values()))
    layers = property(lambda self: iter(self._layers))
    component_definitions = property(lambda self: iter(self._defs))
