/**
 * 코드로 직접 그리는 그림(텍스처) 모음. 외부 이미지 파일을 쓰지 않는다.
 */
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import { seededRandom } from './layout'

function makeCanvas(size: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  return { canvas, ctx: canvas.getContext('2d')! }
}

/** 가운데가 밝고 가장자리로 갈수록 사라지는 둥근 빛 번짐 */
export function createGlowTexture(): CanvasTexture {
  const size = 128
  const { canvas, ctx } = makeCanvas(size)
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,0.9)')
  g.addColorStop(0.25, 'rgba(255,255,255,0.35)')
  g.addColorStop(0.6, 'rgba(255,255,255,0.08)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** 바닥에 떨어지는 빛 웅덩이: 검은 바탕 위의 부드러운 원 (더하기 방식으로 그린다) */
export function createPoolTexture(): CanvasTexture {
  const size = 128
  const { canvas, ctx } = makeCanvas(size)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, size, size)
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.3, 'rgba(255,255,255,0.55)')
  g.addColorStop(0.65, 'rgba(255,255,255,0.15)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** 가장자리만 살짝 부드러운 둥근 원판 (해) */
export function createDiscTexture(): CanvasTexture {
  const size = 128
  const { canvas, ctx } = makeCanvas(size)
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.8, 'rgba(255,255,255,1)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** 옅은 얼룩이 있는 보름달 */
export function createMoonTexture(): CanvasTexture {
  const size = 256
  const { canvas, ctx } = makeCanvas(size)
  const c = size / 2
  const edge = ctx.createRadialGradient(c, c, 0, c, c, c)
  edge.addColorStop(0, 'rgba(255,252,240,1)')
  edge.addColorStop(0.9, 'rgba(250,246,230,1)')
  edge.addColorStop(1, 'rgba(250,246,230,0)')
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, size, size)
  // 달의 바다(어두운 얼룩) 몇 개
  ctx.fillStyle = 'rgba(190,196,215,0.35)'
  const spots: [number, number, number][] = [
    [0.38, 0.36, 0.14],
    [0.6, 0.3, 0.09],
    [0.55, 0.58, 0.16],
    [0.32, 0.62, 0.07],
    [0.7, 0.5, 0.06],
  ]
  for (const [x, y, r] of spots) {
    ctx.beginPath()
    ctx.arc(x * size, y * size, r * size, 0, Math.PI * 2)
    ctx.fill()
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/**
 * 건물 창문 불빛: 검은 바탕에 군데군데 불 켜진 창이 있는 그림.
 * 가로 8칸, 세로 8층이 한 장이며 반복해서 붙인다.
 */
export function createWindowTexture(seed: number): CanvasTexture {
  const size = 128
  const cells = 8
  const cell = size / cells
  const { canvas, ctx } = makeCanvas(size)
  const rand = seededRandom(seed)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, size, size)
  const warm = ['#ffd9a0', '#ffc27a', '#ffe6c0', '#ffb469']
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      if (rand() > 0.42) continue
      ctx.globalAlpha = 0.45 + rand() * 0.55
      ctx.fillStyle = warm[Math.floor(rand() * warm.length)]
      ctx.fillRect(col * cell + 3, row * cell + 4, cell - 6, cell - 8)
    }
  }
  ctx.globalAlpha = 1
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  return texture
}
