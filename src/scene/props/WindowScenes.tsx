/**
 * 창문 속 풍경.
 * 길에 면한 건물 벽 몇 곳에 작은 창을 달고, 그 안에 따뜻한 실내가 들여다보이게 한다:
 * 반짝이는 트리, 벽난로 불빛, 식탁에 둘러앉은 가족, 창가의 고양이, TV 불빛, 창에 붙인 눈꽃 장식.
 *
 * 실제 실내를 만들지 않는다. 그림 석 장(안쪽 벽, 가운데 물건, 불빛)을 코드로 그려 두고,
 * 창유리 한 장의 셰이더가 '보는 각도에 따라 그림을 조금씩 밀어서' 깊이가 있는 것처럼 보이게 한다(시차 효과).
 * 가까운 것(가운데 물건)은 조금, 먼 것(안쪽 벽)은 많이 밀려서, 지나가며 보면 방 안을 들여다보는 느낌이 난다.
 *
 * 초저녁에 하나씩 켜지고, 밤이 깊으면 몇 곳은 꺼진다(창마다 켜지는 때가 조금씩 다르다).
 * 창의 자리는 맵마다 scripts/map_tools/window_spots.py가 모델의 평평한 벽을 찾아 정해 둔 것이다.
 * 그리는 양: 창유리와 창틀을 각각 한 번에 모아 그린다(그리기 두 번, 창 하나에 삼각형 60개쯤).
 */
import { useLayoutEffect, useMemo, useRef } from 'react'
import {
  BoxGeometry,
  CanvasTexture,
  ClampToEdgeWrapping,
  InstancedBufferAttribute,
  LinearFilter,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  type InstancedMesh,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ACTIVE_MAP } from '../../maps'
import { addSnow, snowUniforms } from '../snowMaterial'

/** 창의 크기(m): 가로, 세로. scripts/map_tools/window_spots.py의 값과 같아야 한다 */
const WIN_W = 1.5
const WIN_H = 1.2
/** 장면의 종류 수와, 그림 한 칸의 화소 수 */
const KINDS = 6
const CELL = 256

// ---------------------------------------------------------------- 그림 그리기

type Ctx = CanvasRenderingContext2D

function glow(c: Ctx, x: number, y: number, radius: number, color: string, strength = 1) {
  const g = c.createRadialGradient(x, y, 0, x, y, radius)
  g.addColorStop(0, color)
  g.addColorStop(1, 'rgba(0,0,0,0)')
  c.globalAlpha = strength
  c.fillStyle = g
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  c.globalAlpha = 1
}

function roundRect(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fill()
}

/** 사람의 뒷모습 실루엣: 둥근 머리와 어깨 */
function person(c: Ctx, x: number, y: number, size: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y - size * 1.15, size * 0.62, 0, Math.PI * 2)
  c.fill()
  roundRect(c, x - size, y - size * 0.6, size * 2, size * 2.4, size * 0.8)
}

/** 안쪽 벽: 벽지와 마루. 장면마다 벽의 색과 걸린 것이 다르다 */
function drawBack(c: Ctx, kind: number) {
  const wall = ['#f0c283', '#d99556', '#efc88c', '#e6b877', '#7d6a66', '#f2cd95'][kind]
  const shade = ['#d79a58', '#a9612f', '#d39f5e', '#c48f4f', '#4f4350', '#dba865'][kind]
  const g = c.createLinearGradient(0, 0, 0, CELL)
  g.addColorStop(0, wall)
  g.addColorStop(1, shade)
  c.fillStyle = g
  c.fillRect(0, 0, CELL, CELL)
  // 마루와 걸레받이
  c.fillStyle = kind === 4 ? '#3a2c30' : '#7b4b2b'
  c.fillRect(0, 208, CELL, 48)
  c.fillStyle = kind === 4 ? '#56434a' : '#f4e2c0'
  c.fillRect(0, 202, CELL, 7)

  if (kind === 0) {
    // 트리가 있는 방: 벽에 액자 둘과 가랜드
    c.fillStyle = '#8a5a34'
    c.fillRect(34, 60, 46, 56)
    c.fillRect(182, 74, 40, 40)
    c.fillStyle = '#f7e7c6'
    c.fillRect(39, 65, 36, 46)
    c.fillStyle = '#c9dbe6'
    c.fillRect(187, 79, 30, 30)
    c.strokeStyle = '#3f7a4d'
    c.lineWidth = 5
    c.beginPath()
    c.moveTo(0, 26)
    c.quadraticCurveTo(64, 52, 128, 28)
    c.quadraticCurveTo(192, 52, 256, 26)
    c.stroke()
  } else if (kind === 1) {
    // 벽난로: 벽돌 틀과 선반, 걸어 둔 양말
    c.fillStyle = '#8d4a33'
    roundRect(c, 58, 84, 140, 124, 6)
    c.fillStyle = '#6f3525'
    for (let row = 0; row < 6; row++) for (let col = 0; col < 5; col++) c.fillRect(62 + col * 28 + (row % 2) * 12, 90 + row * 20, 22, 2)
    c.fillStyle = '#1c1210'
    roundRect(c, 86, 122, 84, 86, 30)
    c.fillStyle = '#f1dcc0'
    c.fillRect(46, 74, 164, 12)
    for (const [x, color] of [[84, '#c0392b'], [128, '#2e7d4f'], [172, '#c0392b']] as const) {
      c.fillStyle = color
      roundRect(c, x - 8, 86, 16, 26, 5)
      c.fillStyle = '#f7f2ea'
      c.fillRect(x - 9, 86, 18, 6)
    }
  } else if (kind === 2) {
    // 식탁이 있는 방: 창과 선반
    c.fillStyle = '#9a6a3c'
    c.fillRect(24, 96, 70, 8)
    c.fillStyle = '#c0392b'
    c.fillRect(34, 78, 12, 18)
    c.fillStyle = '#2e7d4f'
    c.fillRect(52, 72, 14, 24)
    c.fillStyle = '#e8d8b8'
    c.fillRect(72, 82, 14, 14)
    c.fillStyle = '#8a5a34'
    c.fillRect(170, 56, 56, 66)
    c.fillStyle = '#31456b'
    c.fillRect(176, 62, 44, 54)
  } else if (kind === 3) {
    // 책장이 있는 방
    c.fillStyle = '#7a4c2c'
    c.fillRect(140, 30, 96, 172)
    const books = ['#c0392b', '#2e7d4f', '#d8a23a', '#3b5b8c', '#e8d8b8', '#8c4a6b']
    for (let shelf = 0; shelf < 4; shelf++) {
      c.fillStyle = '#4f2f1a'
      c.fillRect(146, 36 + shelf * 42, 84, 34)
      for (let b = 0; b < 8; b++) {
        c.fillStyle = books[(b * 5 + shelf * 3) % books.length]
        c.fillRect(148 + b * 10, 42 + shelf * 42 + ((b * 7 + shelf) % 3) * 2, 8, 28 - ((b * 7 + shelf) % 3) * 2)
      }
    }
    // 벽의 작은 액자
    c.fillStyle = '#8a5a34'
    c.fillRect(40, 64, 50, 40)
    c.fillStyle = '#f7e7c6'
    c.fillRect(45, 69, 40, 30)
  } else if (kind === 4) {
    // TV가 있는 방: 낮은 장 위의 TV(화면은 불빛 그림에 있다)
    c.fillStyle = '#2a2126'
    roundRect(c, 70, 76, 116, 76, 5)
    c.fillStyle = '#3d2f2c'
    c.fillRect(54, 160, 148, 44)
    c.fillStyle = '#57433c'
    c.fillRect(60, 168, 64, 30)
    c.fillRect(132, 168, 64, 30)
  } else {
    // 눈꽃 장식을 붙인 창: 양쪽으로 걷어 둔 커튼과 벽의 리스
    c.fillStyle = '#b5443a'
    c.beginPath()
    c.moveTo(0, 0)
    c.lineTo(70, 0)
    c.quadraticCurveTo(52, 110, 14, 204)
    c.lineTo(0, 204)
    c.fill()
    c.beginPath()
    c.moveTo(256, 0)
    c.lineTo(186, 0)
    c.quadraticCurveTo(204, 110, 242, 204)
    c.lineTo(256, 204)
    c.fill()
    c.strokeStyle = '#2e7d4f'
    c.lineWidth = 12
    c.beginPath()
    c.arc(128, 92, 30, 0, Math.PI * 2)
    c.stroke()
    c.fillStyle = '#c0392b'
    roundRect(c, 118, 114, 20, 12, 4)
  }
}

/** 가운데의 물건: 안쪽 벽보다 창에 가까이 있는 것들(투명한 바탕) */
function drawMid(c: Ctx, kind: number) {
  if (kind === 0) {
    // 트리와 선물 상자
    c.fillStyle = '#6b4226'
    c.fillRect(118, 204, 20, 30)
    for (const [y, half] of [[64, 44], [106, 60], [150, 78]] as const) {
      c.fillStyle = y === 106 ? '#2c7a48' : '#256a3e'
      c.beginPath()
      c.moveTo(128, y - 44)
      c.lineTo(128 + half, y + 56)
      c.lineTo(128 - half, y + 56)
      c.fill()
    }
    for (const [x, y, w, h, color] of [[40, 214, 40, 30, '#c0392b'], [176, 208, 46, 36, '#3b5b8c'], [210, 222, 30, 22, '#d8a23a']] as const) {
      c.fillStyle = color
      roundRect(c, x, y, w, h, 3)
      c.fillStyle = '#f7f2ea'
      c.fillRect(x + w / 2 - 3, y, 6, h)
    }
  } else if (kind === 1) {
    // 벽난로 앞의 안락의자(뒷모습)와 작은 탁자
    c.fillStyle = '#5a2f2a'
    roundRect(c, 150, 120, 92, 136, 22)
    c.fillStyle = '#6d3a33'
    roundRect(c, 140, 176, 112, 80, 14)
    c.fillStyle = '#3a2418'
    c.fillRect(20, 196, 52, 6)
    c.fillRect(42, 202, 8, 54)
    c.fillStyle = '#f7f2ea'
    roundRect(c, 34, 180, 18, 16, 3)
  } else if (kind === 2) {
    // 식탁에 둘러앉은 가족: 큰 사람 둘과 작은 사람 둘, 식탁 위의 그릇
    person(c, 62, 170, 24, '#4a2b2f')
    person(c, 196, 168, 26, '#3c2a3e')
    person(c, 110, 182, 17, '#5a3340')
    person(c, 150, 184, 16, '#463049')
    c.fillStyle = '#8a5a34'
    roundRect(c, 14, 196, 228, 16, 6)
    c.fillStyle = '#6b4226'
    c.fillRect(30, 212, 12, 44)
    c.fillRect(214, 212, 12, 44)
    for (const x of [70, 128, 186]) {
      c.fillStyle = '#f7f2ea'
      c.beginPath()
      c.ellipse(x, 194, 16, 5, 0, 0, Math.PI * 2)
      c.fill()
    }
    c.fillStyle = '#c0392b'
    roundRect(c, 120, 172, 16, 20, 4)
  } else if (kind === 3) {
    // 창턱 안쪽에 앉아 밖을 보는 고양이와 작은 화분
    c.fillStyle = '#f1dcc0'
    c.fillRect(0, 214, CELL, 42)
    c.fillStyle = '#2f2a33'
    c.beginPath()
    c.ellipse(104, 186, 34, 32, 0, 0, Math.PI * 2)
    c.fill()
    c.beginPath()
    c.arc(104, 138, 22, 0, Math.PI * 2)
    c.fill()
    for (const side of [-1, 1]) {
      c.beginPath()
      c.moveTo(104 + side * 20, 132)
      c.lineTo(104 + side * 17, 104)
      c.lineTo(104 + side * 4, 122)
      c.fill()
    }
    c.strokeStyle = '#2f2a33'
    c.lineWidth = 9
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(134, 204)
    c.quadraticCurveTo(176, 210, 166, 180)
    c.stroke()
    c.fillStyle = '#b5553a'
    roundRect(c, 196, 186, 34, 30, 4)
    c.fillStyle = '#2e7d4f'
    for (const [x, y] of [[204, 176], [214, 164], [224, 178]] as const) {
      c.beginPath()
      c.ellipse(x, y, 8, 14, 0, 0, Math.PI * 2)
      c.fill()
    }
  } else if (kind === 4) {
    // 소파 등받이 너머로 보이는 두 사람의 뒷머리
    person(c, 96, 196, 24, '#1f1a24')
    person(c, 160, 200, 21, '#241d28')
    c.fillStyle = '#35262f'
    roundRect(c, 30, 196, 196, 70, 18)
  } else {
    // 창유리에 붙인 종이 눈꽃(깊이 0: 유리에 붙어 있다)
    c.strokeStyle = 'rgba(255,255,255,0.92)'
    c.lineCap = 'round'
    for (const [x, y, r] of [[62, 70, 30], [186, 92, 36], [112, 176, 26], [206, 196, 20], [40, 190, 16], [136, 52, 15]] as const) {
      c.lineWidth = Math.max(r * 0.12, 2.5)
      for (let arm = 0; arm < 6; arm++) {
        const a = (arm / 6) * Math.PI * 2
        const dx = Math.cos(a)
        const dy = Math.sin(a)
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(x + dx * r, y + dy * r)
        // 가지 끝의 작은 갈래
        for (const side of [-1, 1]) {
          const b = a + side * 0.8
          c.moveTo(x + dx * r * 0.6, y + dy * r * 0.6)
          c.lineTo(x + dx * r * 0.6 + Math.cos(b) * r * 0.3, y + dy * r * 0.6 + Math.sin(b) * r * 0.3)
        }
        c.stroke()
      }
    }
  }
}

/** 불빛: 검은 바탕에 빛나는 것만 그린다. 셰이더가 일렁이게 해서 더한다 */
function drawLights(c: Ctx, kind: number) {
  c.fillStyle = '#000'
  c.fillRect(0, 0, CELL, CELL)
  if (kind === 0) {
    // 트리의 전구와 꼭대기의 별 (가운데 물건과 같은 깊이)
    const colors = ['#ff5a3c', '#ffd24a', '#5ad1ff', '#7dff8a', '#ff8ad1', '#ffffff']
    const dots: [number, number][] = [
      [128, 44], [112, 70], [144, 78], [128, 96], [98, 110], [158, 116], [120, 128], [142, 144], [86, 150], [170, 156],
      [106, 164], [132, 172], [154, 186], [72, 192], [96, 196], [184, 196], [118, 198], [140, 202],
    ]
    dots.forEach(([x, y], i) => glow(c, x, y, 11, colors[i % colors.length]))
    glow(c, 128, 20, 20, '#fff1a8')
    c.fillStyle = '#fff6c8'
    c.beginPath()
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2
      const r = i % 2 === 0 ? 11 : 4.5
      c.lineTo(128 + Math.cos(a) * r, 20 + Math.sin(a) * r)
    }
    c.fill()
  } else if (kind === 1) {
    // 벽난로의 불길과 그 둘레의 붉은 빛
    glow(c, 128, 176, 120, '#ff7a2a', 0.55)
    for (const [x, y, w, h, color] of [[128, 184, 30, 46, '#ff8a1e'], [110, 192, 16, 30, '#ff6a14'], [148, 190, 16, 34, '#ff6a14'], [128, 192, 16, 30, '#ffe07a']] as const) {
      c.fillStyle = color
      c.beginPath()
      c.moveTo(x - w / 2, y + 14)
      c.quadraticCurveTo(x - w / 2, y - h / 3, x, y - h)
      c.quadraticCurveTo(x + w / 2, y - h / 3, x + w / 2, y + 14)
      c.fill()
    }
  } else if (kind === 2) {
    // 식탁 위에 매달린 등
    glow(c, 128, 60, 110, '#ffd9a0', 0.6)
    c.fillStyle = '#fff3d6'
    c.beginPath()
    c.moveTo(104, 62)
    c.lineTo(152, 62)
    c.lineTo(140, 36)
    c.lineTo(116, 36)
    c.fill()
    c.fillRect(126, 0, 4, 36)
  } else if (kind === 3) {
    // 책장 옆의 스탠드
    glow(c, 60, 150, 90, '#ffd9a0', 0.55)
    c.fillStyle = '#fff0cc'
    c.beginPath()
    c.moveTo(40, 160)
    c.lineTo(80, 160)
    c.lineTo(72, 128)
    c.lineTo(48, 128)
    c.fill()
  } else if (kind === 4) {
    // TV 화면과 방에 번지는 푸른 빛
    glow(c, 128, 114, 150, '#7fb0ff', 0.5)
    c.fillStyle = '#cfe2ff'
    roundRect(c, 76, 82, 104, 64, 3)
    c.fillStyle = '#9cc0ff'
    c.fillRect(76, 120, 104, 26)
  } else {
    // 커튼 사이의 따뜻한 등불과 리스의 작은 전구
    glow(c, 128, 150, 120, '#ffd9a0', 0.5)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      glow(c, 128 + Math.cos(a) * 30, 92 + Math.sin(a) * 30, 7, i % 2 ? '#ffd24a' : '#ff5a3c')
    }
  }
}

/** 장면 여섯 개의 그림 석 장씩을 한 장에 모아 그린다: 가로로 장면, 세로로 (안쪽 벽, 가운데 물건, 불빛) */
function makeAtlas(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = CELL * KINDS
  canvas.height = CELL * 3
  const c = canvas.getContext('2d')!
  const painters = [drawBack, drawMid, drawLights]
  for (let kind = 0; kind < KINDS; kind++) {
    painters.forEach((paint, row) => {
      c.save()
      c.beginPath()
      c.rect(kind * CELL, row * CELL, CELL, CELL)
      c.clip()
      c.translate(kind * CELL, row * CELL)
      paint(c, kind)
      c.restore()
    })
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping
  // 칸끼리 번지지 않게 작게 줄인 그림(밉맵)을 쓰지 않는다.
  texture.minFilter = texture.magFilter = LinearFilter
  texture.generateMipmaps = false
  return texture
}

// ---------------------------------------------------------------- 셰이더

const vertexShader = /* glsl */ `
  attribute vec3 aInfo;   // (장면의 종류, 켜지는 문턱, 창마다 다른 수)
  varying vec2 vUv;
  varying vec3 vView;
  varying vec3 vInfo;

  void main() {
    vUv = uv;
    vInfo = aInfo;
    mat4 toWorld = modelMatrix * instanceMatrix;
    vec4 world = toWorld * vec4(position, 1.0);
    // 창의 방향: 오른쪽, 위, 바깥. 보는 방향을 이 셋으로 나눠 적어 둔다.
    vec3 right = normalize(mat3(toWorld) * vec3(1.0, 0.0, 0.0));
    vec3 outward = normalize(mat3(toWorld) * vec3(0.0, 0.0, 1.0));
    vec3 look = world.xyz - cameraPosition;
    vView = vec3(dot(look, right), look.y, dot(look, outward));
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform float uWindowsLit;
  uniform float uSceneTime;
  uniform vec2 uSize;
  varying vec2 vUv;
  varying vec3 vView;
  varying vec3 vInfo;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  // 그림 한 칸을 읽는다. row: 0 안쪽 벽, 1 가운데 물건, 2 불빛
  vec4 cell(float kind, float row, vec2 uv) {
    vec2 inside = clamp(uv, 0.006, 0.994);
    return texture2D(uAtlas, vec2((kind + inside.x) / ${KINDS}.0, 1.0 - (row + 1.0 - inside.y) / 3.0));
  }

  void main() {
    float kind = floor(vInfo.x + 0.5);
    float seed = vInfo.z;
    // 초저녁에 창마다 다른 때에 켜지고, 밤이 깊어 창문 불빛이 줄면 늦게 켜진 창부터 꺼진다.
    float lit = smoothstep(vInfo.y - 0.025, vInfo.y + 0.025, uWindowsLit);

    // 시차: 방 안쪽으로 1m 들어갈 때 보는 줄이 옆과 위로 벗어나는 거리(m)
    vec3 look = normalize(vView);
    vec2 slope = look.xy / max(-look.z, 0.3);
    vec2 onGlass = (vUv - 0.5) * uSize;
    // 가운데 물건의 깊이(m): 장면마다 다르다. 눈꽃 장식은 유리에 붙어 있다(0).
    float midDepth = kind < 0.5 ? 0.45 : kind < 1.5 ? 0.5 : kind < 2.5 ? 0.4 : kind < 3.5 ? 0.14 : kind < 4.5 ? 0.35 : 0.0;
    vec2 uvBack = (onGlass + slope * 1.1) / (uSize * 1.7) + 0.5;
    vec2 uvMid = (onGlass + slope * midDepth) / (uSize * (1.0 + midDepth * 0.6)) + 0.5;

    vec3 back = cell(kind, 0.0, uvBack).rgb;
    // 그림 밖으로 벗어난 곳은 방의 옆벽이다: 어둡게 한다.
    vec2 over = max(abs(uvBack - 0.5) - 0.5, 0.0);
    back *= 1.0 - smoothstep(0.0, 0.12, max(over.x, over.y)) * 0.55;
    vec4 mid = cell(kind, 1.0, uvMid);
    mid.a *= step(abs(uvMid.x - 0.5), 0.5) * step(abs(uvMid.y - 0.5), 0.5);

    // 불빛: 트리의 전구는 가운데 물건과 함께, 나머지는 안쪽 벽과 함께 움직인다.
    vec2 uvGlow = kind < 0.5 ? uvMid : uvBack;
    vec3 glow = cell(kind, 2.0, uvGlow).rgb;
    float flicker = 0.9 + 0.1 * sin(uSceneTime * 0.7 + seed * 6.0);
    vec3 tint = vec3(1.0);
    if (kind < 0.5) {
      // 트리: 전구가 저마다 다른 박자로 숨 쉬듯 밝아졌다 어두워진다.
      flicker = 0.5 + 0.5 * sin(uSceneTime * 1.6 + hash(floor(uvGlow * 22.0)) * 6.28);
      flicker = 0.35 + 0.9 * flicker;
    } else if (kind < 1.5) {
      // 벽난로: 불길이 잘게 일렁인다.
      flicker = 0.8 + 0.14 * sin(uSceneTime * 7.3 + seed * 9.0) + 0.1 * sin(uSceneTime * 12.7 + uvGlow.y * 14.0) + 0.06 * sin(uSceneTime * 3.1);
    } else if (kind > 3.5 && kind < 4.5) {
      // TV: 장면이 바뀔 때마다 밝기와 색이 달라진다.
      float shot = floor(uSceneTime * 0.9 + seed * 10.0);
      flicker = 0.55 + 0.6 * hash(vec2(shot, seed));
      tint = mix(vec3(0.7, 0.85, 1.25), vec3(1.2, 0.95, 0.8), hash(vec2(shot, seed + 3.0)));
    }
    // 방 전체의 밝기도 불빛을 따라 아주 조금 흔들린다(벽난로와 TV).
    float room = (kind > 0.5 && kind < 1.5) || (kind > 3.5 && kind < 4.5) ? 0.82 + 0.18 * flicker : 1.0;

    vec3 inside = mix(back * room, mid.rgb * (0.75 + 0.25 * room), mid.a);
    inside += glow * tint * flicker * (kind < 0.5 ? 1.0 : 1.0 - mid.a * 0.85) * 1.5;

    // 꺼진 창: 어두운 유리에 하늘빛이 조금 비친다.
    vec3 dark = mix(vec3(0.035, 0.05, 0.08), vec3(0.1, 0.13, 0.19), vUv.y * 0.6 + 0.2 * smoothstep(0.3, 0.9, vUv.x + vUv.y * 0.4));
    // 눈꽃 장식은 불이 꺼져도 유리에 희게 남는다.
    if (kind > 4.5) dark = mix(dark, vec3(0.55, 0.6, 0.68), mid.a * 0.8);
    vec3 color = mix(dark, inside * 1.25, lit);

    // 유리: 아래 귀퉁이에 낀 성에와 비스듬한 반사
    vec2 corner = vec2(min(vUv.x, 1.0 - vUv.x) * uSize.x, vUv.y * uSize.y);
    float frost = (1.0 - smoothstep(0.0, 0.34, length(corner))) * 0.7 + (1.0 - smoothstep(0.0, 0.1, vUv.y * uSize.y)) * 0.35;
    frost *= 0.75 + 0.25 * hash(floor(vUv * 70.0));
    color = mix(color, vec3(0.86, 0.9, 0.96) * (0.45 + 0.55 * lit), clamp(frost, 0.0, 1.0) * 0.6);
    float streak = smoothstep(0.03, 0.0, abs(fract((vUv.x - vUv.y * 0.5) * 1.3 + 0.2) - 0.5) - 0.06);
    color += vec3(0.05, 0.06, 0.08) * streak * (1.0 - lit * 0.6);

    // 창살: 세로 한 줄, 가로 한 줄
    float bar = max(step(abs(onGlass.x), 0.022), step(abs(onGlass.y - uSize.y * 0.12), 0.022));
    color = mix(color, vec3(0.16, 0.1, 0.07) * (1.0 + lit * 0.5), bar);

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// ---------------------------------------------------------------- 창

/** 창틀: 네 변의 틀, 아래의 창턱, 위의 작은 처마 */
function makeFrame() {
  const bar = 0.09
  const depth = 0.16
  const parts = [
    new BoxGeometry(WIN_W + bar * 2, bar, depth).translate(0, WIN_H / 2 + bar / 2, 0),
    new BoxGeometry(WIN_W + bar * 2, bar, depth).translate(0, -WIN_H / 2 - bar / 2, 0),
    new BoxGeometry(bar, WIN_H, depth).translate(-WIN_W / 2 - bar / 2, 0, 0),
    new BoxGeometry(bar, WIN_H, depth).translate(WIN_W / 2 + bar / 2, 0, 0),
    // 창턱과 처마는 조금 더 튀어나와서 눈이 얹힌다.
    new BoxGeometry(WIN_W + 0.42, 0.07, 0.3).translate(0, -WIN_H / 2 - bar - 0.035, 0.07),
    new BoxGeometry(WIN_W + 0.3, 0.06, 0.24).translate(0, WIN_H / 2 + bar + 0.03, 0.04),
  ]
  const merged = mergeGeometries(parts)!
  for (const part of parts) part.dispose()
  return merged
}

export function WindowScenes() {
  const spots = ACTIVE_MAP.windows ?? []
  const panes = useRef<InstancedMesh>(null)
  const frames = useRef<InstancedMesh>(null)

  const { paneGeometry, paneMaterial, frameGeometry, frameMaterial } = useMemo(() => {
    const paneGeometry = new PlaneGeometry(WIN_W, WIN_H)
    const info = new Float32Array(Math.max(spots.length, 1) * 3)
    spots.forEach((spot, i) => {
      // 켜지는 문턱: 창문 불빛(0~1)이 이 값을 넘으면 켜진다. 0.08~0.5에 고루 퍼뜨려서 하나씩 켜지고,
      // 밤이 깊어 불빛이 0.2쯤으로 줄면 문턱이 높은 창(절반쯤)은 꺼진다.
      const order = (i * 7 + 3) % Math.max(spots.length, 1)
      info[i * 3] = spot.kind
      info[i * 3 + 1] = 0.08 + (order / Math.max(spots.length - 1, 1)) * 0.42
      info[i * 3 + 2] = ((i * 37) % 17) / 17
    })
    paneGeometry.setAttribute('aInfo', new InstancedBufferAttribute(info, 3))
    const paneMaterial = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uAtlas: { value: makeAtlas() },
        // 도시의 창문 불빛과 같은 값을 그대로 쓴다(env가 프레임마다 고친다).
        uWindowsLit: snowUniforms.uWindowsLit,
        uSceneTime: snowUniforms.uSceneTime,
        uSize: { value: [WIN_W, WIN_H] },
      },
    })
    const frameMaterial = new MeshStandardMaterial({ color: '#4a3324', roughness: 0.85 })
    addSnow(frameMaterial, { warmth: 1 })
    return { paneGeometry, paneMaterial, frameGeometry: makeFrame(), frameMaterial }
  }, [spots])

  useLayoutEffect(() => {
    const dummy = new Object3D()
    spots.forEach((spot, i) => {
      dummy.rotation.set(0, Math.atan2(spot.nx, spot.nz), 0)
      // 창틀은 벽에 조금 묻히고, 유리는 벽에서 살짝 떠 있다(벽과 겹쳐 깜빡이지 않게).
      dummy.position.set(spot.x + spot.nx * 0.05, spot.y, spot.z + spot.nz * 0.05)
      dummy.updateMatrix()
      frames.current?.setMatrixAt(i, dummy.matrix)
      dummy.position.set(spot.x + spot.nx * 0.07, spot.y, spot.z + spot.nz * 0.07)
      dummy.updateMatrix()
      panes.current?.setMatrixAt(i, dummy.matrix)
    })
    for (const mesh of [frames.current, panes.current]) {
      if (!mesh) continue
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }, [spots])

  if (spots.length === 0) return null
  return (
    <>
      <instancedMesh ref={frames} args={[frameGeometry, frameMaterial, spots.length]} castShadow receiveShadow />
      <instancedMesh ref={panes} args={[paneGeometry, paneMaterial, spots.length]} />
    </>
  )
}
