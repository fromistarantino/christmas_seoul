/**
 * 따뜻한 빛 지도.
 *
 * 가로등이나 전구는 화면에서 '빛나 보이는 점'일 뿐이라 주변의 벽, 바닥, 캐릭터를 물들이지 못한다.
 * 그래서 빛이 닿는 자리를 위에서 내려다본 작은 그림(텍스처)에 둥근 그라데이션으로 그려 두고,
 * 모든 재질의 셰이더가 '내 자리에 빛이 얼마나 오는가'를 이 그림에서 읽어 따뜻한 색을 더한다.
 * 실제 조명을 하나도 추가하지 않고도 수백 개의 가로등이 주변을 물들인다.
 *
 * 두 가지 빛을 다룬다.
 *  1) 지도에 그리는 빛: 가로등처럼 많고 가만히 있는 것. 자리(WarmSource)를 모아 한 번 그린다.
 *  2) 따로 계산하는 빛(spot): 큰 트리, 모닥불처럼 밝기가 실시간으로 바뀌는 몇 개. 최대 SPOT_COUNT개.
 */
import { CanvasTexture, ClampToEdgeWrapping, Color, LinearFilter, NoColorSpace, Vector3, Vector4 } from 'three'

/** 지도가 덮는 네모의 한 변(m)과 가운데. 맵을 읽은 뒤 setWarmMapArea로 그 맵의 땅에 맞춘다. */
let WARM_MAP_SIZE = 440
const WARM_MAP_CENTER: [number, number] = [45, 70]
/** 지도의 한 변 화소 수. 1m에 화소 하나 반쯤이면 가로등 빛의 둥근 모양이 부드럽게 나온다 */
const RESOLUTION = 1408

/** 실시간으로 밝기가 바뀌는 빛의 최대 개수 (셰이더 안의 숫자와 같아야 한다) */
export const SPOT_COUNT = 6

/** 지도에 그리는 빛 하나 */
export interface WarmSource {
  x: number
  z: number
  /** 빛이 닿는 반지름(m) */
  radius: number
  /** 빛의 색 (#rrggbb) */
  color: string
  /** 세기 (0~1) */
  strength: number
  /** 한쪽으로 길게 쏟아지는 빛일 때: 방향(라디안)과 길이 배율. 가게 문 앞에 쓴다 */
  stretch?: { angle: number; length: number }
  /** 빛의 무리. 무리마다 켜진 정도를 따로 바꿀 수 있다(가게는 심야에 어두워진다). 기본은 'lamp' */
  group?: WarmGroup
}

/** 빛의 무리: 가로등 / 가게 문과 진열창 / 포장마차 / 큰 트리 */
export type WarmGroup = 'lamp' | 'shop' | 'stall' | 'tree'

/** 지도에 그릴 빛의 자리 전체. 거점(포장마차, 가게 문 등)이 생기면 여기에 더하고 refreshWarmMap()을 부른다 */
export const warmSources: WarmSource[] = []

/** 무리별로 켜진 정도 (0~1). setWarmGroupLevel로 바꾼다 */
const groupLevel: Record<WarmGroup, number> = { lamp: 1, shop: 1, stall: 1, tree: 1 }
let dirty = false

/** 기본 조명색: 2700K대의 따뜻한 전구색 */
export const LAMP_COLOR = '#ffb46b'

const canvas = document.createElement('canvas')
canvas.width = canvas.height = RESOLUTION
const texture = new CanvasTexture(canvas)
texture.colorSpace = NoColorSpace
texture.wrapS = texture.wrapT = ClampToEdgeWrapping
texture.minFilter = texture.magFilter = LinearFilter
texture.generateMipmaps = false
// 그림의 위아래를 뒤집지 않아야 '아래 = +z' 좌표가 그대로 맞는다.
texture.flipY = false

/** 모든 재질의 셰이더가 함께 쓰는 값 */
/** 강물에 비치게 할 불꽃의 수 */
export const BURST_COUNT = 3

export const warmUniforms = {
  uWarmMap: { value: texture },
  /** (지도의 왼쪽 위 x, z, 1 / 한 변의 길이, 화소 하나의 크기) */
  uWarmRect: {
    value: new Vector4(
      WARM_MAP_CENTER[0] - WARM_MAP_SIZE / 2,
      WARM_MAP_CENTER[1] - WARM_MAP_SIZE / 2,
      1 / WARM_MAP_SIZE,
      1 / RESOLUTION,
    ),
  },
  /** 지도의 빛 전체가 켜진 정도 (0~1) */
  uWarmLevel: { value: 0 },
  /** 따로 계산하는 빛: (x, y, z, 반지름) */
  uSpotPos: { value: Array.from({ length: SPOT_COUNT }, () => new Vector4(0, -1000, 0, 1)) },
  /** 따로 계산하는 빛의 색 x 세기 */
  uSpotColor: { value: Array.from({ length: SPOT_COUNT }, () => new Vector3()) },
  /** 주변에 은은하게 물드는 빛 (불꽃놀이가 터질 때) */
  uFlash: { value: new Color(0, 0, 0) },
  /** 강물에 비치는 불꽃: 가장 밝은 것 셋의 자리와 (색 x 세기) */
  uBurstPos: { value: Array.from({ length: BURST_COUNT }, () => new Vector3(0, -1000, 0)) },
  uBurstColor: { value: Array.from({ length: BURST_COUNT }, () => new Vector3()) },
}

/**
 * 지도가 덮을 범위를 정한다: 땅의 네모 [minX, maxX, minZ, maxZ]를 감싸는 정사각형.
 * 맵을 읽은 직후에 한 번 부른다(맵마다 땅의 넓이가 다르다).
 */
export function setWarmMapArea(land: [number, number, number, number]) {
  WARM_MAP_SIZE = Math.max(land[1] - land[0], land[3] - land[2], 100) + 20
  WARM_MAP_CENTER[0] = (land[0] + land[1]) / 2
  WARM_MAP_CENTER[1] = (land[2] + land[3]) / 2
  warmUniforms.uWarmRect.value.set(
    WARM_MAP_CENTER[0] - WARM_MAP_SIZE / 2,
    WARM_MAP_CENTER[1] - WARM_MAP_SIZE / 2,
    1 / WARM_MAP_SIZE,
    1 / RESOLUTION,
  )
  dirty = true
}

/**
 * 어떤 자리에 따뜻한 빛이 얼마나 오는지 대강 알려 준다 (0~1).
 * 캐릭터가 '불빛 가까이 있는지'처럼 코드에서 물어볼 때 쓴다. 지도의 무리 밝기는 반영하지 않는다.
 */
export function warmthAt(x: number, z: number): number {
  let total = 0
  for (const source of warmSources) {
    const d = Math.hypot(source.x - x, source.z - z) / source.radius
    if (d < 1) total += source.strength * (1 - d) * (1 - d)
  }
  return Math.min(total, 1)
}

/** 빛의 자리가 바뀌었을 때 부른다. 다음 프레임에 지도를 다시 그린다. */
export function refreshWarmMap() {
  dirty = true
}

/**
 * 한 무리의 빛이 켜진 정도를 바꾼다. 매 프레임 불러도 된다.
 * 눈에 띄게(5% 넘게) 달라졌을 때만 지도를 다시 그린다.
 */
export function setWarmGroupLevel(group: WarmGroup, level: number) {
  const stepped = Math.round(Math.min(Math.max(level, 0), 1) * 20) / 20
  if (stepped === groupLevel[group]) return
  groupLevel[group] = stepped
  dirty = true
}

/** 다시 그릴 일이 있으면 그린다. env가 프레임마다 한 번 부른다. */
export function flushWarmMap() {
  if (!dirty) return
  dirty = false
  drawWarmMap(warmSources)
}

/** 빛의 자리들을 지도에 다시 그린다. */
function drawWarmMap(sources: WarmSource[]) {
  const ctx = canvas.getContext('2d')!
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, RESOLUTION, RESOLUTION)
  // 겹치는 빛은 더해진다.
  ctx.globalCompositeOperation = 'lighter'
  const scale = RESOLUTION / WARM_MAP_SIZE
  const left = WARM_MAP_CENTER[0] - WARM_MAP_SIZE / 2
  const top = WARM_MAP_CENTER[1] - WARM_MAP_SIZE / 2
  const color = new Color()

  for (const source of sources) {
    const px = (source.x - left) * scale
    const py = (source.z - top) * scale
    const radius = source.radius * scale
    if (px < -radius || py < -radius || px > RESOLUTION + radius || py > RESOLUTION + radius) continue
    const strength = source.strength * groupLevel[source.group ?? 'lamp']
    if (strength <= 0.004) continue
    color.set(source.color)
    const rgb = `${Math.round(color.r * 255)},${Math.round(color.g * 255)},${Math.round(color.b * 255)}`
    ctx.save()
    ctx.translate(px, py)
    if (source.stretch) {
      ctx.rotate(source.stretch.angle)
      ctx.scale(source.stretch.length, 1)
    }
    // 가운데가 밝고 바깥으로 갈수록 부드럽게 사라진다.
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius)
    gradient.addColorStop(0, `rgba(${rgb},${strength})`)
    gradient.addColorStop(0.25, `rgba(${rgb},${strength * 0.55})`)
    gradient.addColorStop(0.6, `rgba(${rgb},${strength * 0.16})`)
    gradient.addColorStop(1, `rgba(${rgb},0)`)
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.arc(0, 0, radius, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  texture.needsUpdate = true
}

/** 따로 계산하는 빛을 하나 달라는 요청 */
interface SpotRequest {
  x: number
  y: number
  z: number
  radius: number
  r: number
  g: number
  b: number
  power: number
  /** 보는 자리에서 빛의 가장자리까지의 거리 (고를 때 쓴다) */
  gap: number
}

const requests: SpotRequest[] = []
let requestCount = 0
const chosen: SpotRequest[] = []

/** 이 거리(m)보다 가까운 빛은 온전히 켜고, FADE_END보다 먼 빛은 끈다. 사이에서는 서서히 줄인다 */
const FADE_START = 55
const FADE_END = 90

/**
 * 따로 계산하는 빛을 하나 요청한다. 큰 트리, 모닥불, 난로, 합주 조명이 매 프레임 부른다.
 * 요청은 몇 개든 할 수 있지만 셰이더가 계산하는 것은 SPOT_COUNT개뿐이라,
 * 보는 사람에게 가까운 것부터 골라 쓴다(assignSpots). 먼 거점은 빛 지도에 그려 둔 옅은 빛만 남는다.
 * @param power 0이면 꺼진 것. 1보다 크면 그만큼 더 밝다.
 */
export function requestSpot(x: number, y: number, z: number, radius: number, color: Color, power: number) {
  if (power <= 0.001) return
  const request = (requests[requestCount] ??= { x: 0, y: 0, z: 0, radius: 1, r: 0, g: 0, b: 0, power: 0, gap: 0 })
  requestCount++
  request.x = x
  request.y = y
  request.z = z
  request.radius = radius
  request.r = color.r
  request.g = color.g
  request.b = color.b
  request.power = power
}

/**
 * 지난 프레임에 모인 요청 가운데 보는 자리(viewX, viewZ)에 가까운 것을 골라 셰이더에 넘긴다.
 * env가 프레임마다 한 번 부른다.
 */
export function assignSpots(viewX: number, viewZ: number) {
  chosen.length = 0
  for (let i = 0; i < requestCount; i++) {
    const request = requests[i]
    request.gap = Math.hypot(request.x - viewX, request.z - viewZ) - request.radius
    if (request.gap < FADE_END) chosen.push(request)
  }
  requestCount = 0
  chosen.sort((a, b) => a.gap - b.gap)
  for (let i = 0; i < SPOT_COUNT; i++) {
    const request = chosen[i]
    if (!request) {
      warmUniforms.uSpotPos.value[i].set(0, -1000, 0, 1)
      warmUniforms.uSpotColor.value[i].set(0, 0, 0)
      continue
    }
    // 멀어질수록 서서히 줄여서, 골라 쓰는 빛이 바뀌는 순간이 눈에 띄지 않게 한다.
    const fade = 1 - Math.min(Math.max((request.gap - FADE_START) / (FADE_END - FADE_START), 0), 1)
    const power = request.power * fade * fade * (3 - 2 * fade)
    warmUniforms.uSpotPos.value[i].set(request.x, request.y, request.z, request.radius)
    warmUniforms.uSpotColor.value[i].set(request.r * power, request.g * power, request.b * power)
  }
}
