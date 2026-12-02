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

/** 지도가 덮는 네모의 한 변(m)과 가운데. 걷는 구역과 그 둘레를 덮는다. 맵을 넓히면 이 값을 키운다. */
export const WARM_MAP_SIZE = 420
export const WARM_MAP_CENTER: [number, number] = [-25, 30]
/** 지도의 한 변 화소 수 */
const RESOLUTION = 512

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
}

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
  /** 화면 전체에 잠깐 더해지는 빛 (불꽃놀이 같은 순간에 쓴다) */
  uFlash: { value: new Color(0, 0, 0) },
}

/** 빛의 자리들을 지도에 다시 그린다. 자리가 바뀔 때만 부른다. */
export function drawWarmMap(sources: WarmSource[]) {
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
    gradient.addColorStop(0, `rgba(${rgb},${source.strength})`)
    gradient.addColorStop(0.25, `rgba(${rgb},${source.strength * 0.55})`)
    gradient.addColorStop(0.6, `rgba(${rgb},${source.strength * 0.16})`)
    gradient.addColorStop(1, `rgba(${rgb},0)`)
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.arc(0, 0, radius, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  texture.needsUpdate = true
}

/**
 * 따로 계산하는 빛 하나를 정한다. 매 프레임 불러도 된다.
 * @param power 0이면 꺼진 것. 1보다 크면 그만큼 더 밝다.
 */
export function setSpot(index: number, x: number, y: number, z: number, radius: number, color: Color, power: number) {
  if (index < 0 || index >= SPOT_COUNT) return
  warmUniforms.uSpotPos.value[index].set(x, y, z, radius)
  warmUniforms.uSpotColor.value[index].set(color.r * power, color.g * power, color.b * power)
}

/** 따로 계산하는 빛의 번호표. 부품들이 서로 겹치지 않게 여기서 정해 둔다. */
export const SPOT = {
  tree: 0,
  bonfire: 1,
  stall: 2,
  stove: 3,
  stage: 4,
  spare: 5,
} as const
