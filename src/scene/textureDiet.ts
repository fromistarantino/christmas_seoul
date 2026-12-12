/**
 * 스마트폰에서 모델의 그림(텍스처)이 쓰는 메모리를 줄인다.
 *
 * 흥인지문 지도는 그림이 600장쯤 되고, 풀어 놓으면 450MB를 넘는다(그래픽 메모리에 한 벌, 브라우저에 한 벌 더).
 * 메모리가 4GB인 폰에서는 이만큼을 쓰면 브라우저가 페이지를 닫아 버린다. 그래서 폰에서는
 *   1. 큰 그림을 받자마자 작게 줄이고 (그래픽 메모리에 올라가기 전에)
 *   2. 그래픽 메모리에 올린 뒤에는 브라우저 쪽의 사본을 버린다
 * 컴퓨터에서는 아무 일도 하지 않는다.
 *
 * 얼마나 줄일지는 같은 장면을 크기별로 찍어 견주어 정했다: 건물의 그림은 512를 256으로 줄여도 폰 화면에서는
 * 벽에 바짝 붙어야 차이가 보이는데, 청계천 가에서 쓰는 그래픽 메모리는 900MB에서 300MB쯤으로 줄어든다.
 *
 * 주소에 ?tex=512,256 처럼 적으면 줄이는 크기를 바꿔 볼 수 있다(흥인지문, 그 밖의 건물 순서. 0은 줄이지 않음).
 */
import type { Mesh, Object3D, Texture } from 'three'
import { IS_LOW_POWER } from '../input/device'

/** 폰에서 그림의 긴 변을 이 크기(점)까지로 줄인다: 흥인지문 / 정밀한 판의 건물 / 그 밖의 모델(소품 등) */
const DEFAULT_CAP = { gate: 512, near: 256, other: 384 }

const CAP: { gate: number; near: number; other: number } | null = (() => {
  const text = new URLSearchParams(window.location.search).get('tex')
  if (text !== null) {
    const [gate, near] = text.split(',').map(Number)
    if (Number.isFinite(gate) && gate >= 0) {
      const rest = Number.isFinite(near) && near >= 0 ? near : gate
      return { gate, near: rest, other: rest && Math.max(rest, DEFAULT_CAP.other) }
    }
  }
  return IS_LOW_POWER ? DEFAULT_CAP : null
})()

/** 폰인지(그림을 줄이고 사본을 버리는지) */
export const TEXTURE_DIET = CAP !== null

/** 그림 한 장의 원본을 담는 것 (여러 재질이 한 장을 나눠 쓸 수 있다) */
type ImageSource = Texture['source']

type Picture = (HTMLImageElement | ImageBitmap | HTMLCanvasElement) & { close?: () => void }

/** 재질에서 그림이 들어가는 자리들 */
const SLOTS = ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap'] as const

/** 모델이 쓰는 그림을 모두 찾는다: 그림마다 어느 구간(gate 등)의 덩어리가 쓰는지도 함께 */
function collectTextures(scene: Object3D): Map<Texture, string> {
  const found = new Map<Texture, string>()
  scene.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    // 도시 모델의 덩어리에는 구역 이름이 적혀 있다. 구간이 적혀 있지 않으면 정밀한 판이다.
    const group = mesh.userData.district === undefined ? '' : ((mesh.userData.group as string | undefined) ?? 'near')
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const slot of SLOTS) {
        const texture = (material as unknown as Record<string, Texture | null | undefined>)[slot]
        if (texture?.isTexture && texture.image) found.set(texture, group)
      }
    }
  })
  return found
}

/** 그림 한 장을 작게 다시 만든다. 줄일 필요가 없으면 null */
async function shrink(image: Picture, cap: number): Promise<Picture | null> {
  const longest = Math.max(image.width, image.height)
  if (!cap || longest <= cap) return null
  const scale = cap / longest
  const width = Math.max(1, Math.round(image.width * scale))
  const height = Math.max(1, Math.round(image.height * scale))
  try {
    const small = await createImageBitmap(image, {
      resizeWidth: width,
      resizeHeight: height,
      resizeQuality: 'high',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    })
    if (small.width === width && small.height === height) return small
    small.close()
  } catch {
    // 이 방법을 모르는 브라우저는 아래의 방법으로 줄인다.
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return null
  context.drawImage(image, 0, 0, width, height)
  return canvas
}

/** 브라우저 쪽에 풀어 둔 그림을 버린다. */
function discard(image: Picture | null | undefined) {
  if (!image) return
  if (typeof image.close === 'function') image.close()
  else if ('getContext' in image) image.width = image.height = 0
}

/** 한 번에 몇 장씩 줄일지 (한꺼번에 다 하면 그 순간 메모리를 많이 쓴다) */
const AT_ONCE = 4

/** 모델의 큰 그림을 작게 바꾼다. 그래픽 메모리에 올라가기 전에 끝내야 한다. */
async function shrinkScene(scene: Object3D): Promise<void> {
  if (!CAP) return
  const sources = new Map<ImageSource, number>()
  for (const [texture, group] of collectTextures(scene)) {
    const cap = group === 'gate' ? CAP.gate : group === 'near' ? CAP.near : CAP.other
    // 같은 그림을 여러 재질이 나눠 쓰면 더 큰 쪽에 맞춘다.
    sources.set(texture.source, Math.max(sources.get(texture.source) ?? 0, cap || Infinity))
  }
  const jobs = [...sources]
  const work = async () => {
    for (let job = jobs.pop(); job; job = jobs.pop()) {
      const [source, cap] = job
      const image = source.data as Picture
      const small = Number.isFinite(cap) ? await shrink(image, cap) : null
      if (!small) continue
      source.data = small
      source.needsUpdate = true
      discard(image)
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, work))
}

/** 다 읽은 모델에서 우리가 쓰는 부분 */
interface LoadedModel {
  scenes: Object3D[]
}

/** 모델을 읽는 도구에 끼우는 부품(GLTFLoader 플러그인)에서 우리가 쓰는 부분 */
interface DietPlugin {
  name: string
  afterRoot(result: LoadedModel): Promise<void>
}

/** 모델을 읽는 도구. three의 것과 drei가 쓰는 것, 두 가지가 있어서 필요한 부분만 적는다 */
interface PluginHost {
  register(callback: (parser: any) => any): unknown
}

/** 모델을 다 읽은 뒤, 화면에 넘기기 전에 그림을 줄이는 끼움 부품 */
function dietPlugin(): DietPlugin {
  return {
    name: 'CHRISTMAS_SEOUL_texture_diet',
    afterRoot: (result) => Promise.all(result.scenes.map(shrinkScene)).then(() => undefined),
  }
}

/** 모델을 읽는 도구에 '그림 줄이기'를 붙인다. 폰이 아니면 아무것도 붙이지 않는다. */
export function withTextureDiet(loader: PluginHost) {
  if (CAP) loader.register(dietPlugin)
}

/**
 * 그래픽 메모리에 올라간 그림은 브라우저 쪽의 사본을 버리게 해 둔다(폰에서만).
 * 버린 뒤에는 다시 올릴 수 없으므로, 재질을 복사해 쓰지 않는 모델(도시 모델)에만 쓴다.
 * 그래픽 장치가 초기화되면 그림을 다시 올려야 하는데, 그때는 페이지를 새로 연다(App.tsx).
 */
export function releaseAfterUpload(scene: Object3D) {
  if (!CAP) return
  const waiting = new Map<ImageSource, number>()
  const textures = [...collectTextures(scene).keys()]
  for (const texture of textures) waiting.set(texture.source, (waiting.get(texture.source) ?? 0) + 1)
  for (const texture of textures) {
    texture.onUpdate = () => {
      texture.onUpdate = null as unknown as Texture['onUpdate']
      const left = (waiting.get(texture.source) ?? 1) - 1
      waiting.set(texture.source, left)
      // 같은 그림을 쓰는 재질이 모두 올라간 뒤에 버린다.
      if (left <= 0) discard(texture.source.data as Picture)
    }
  }
}

/** 모델이 쓰는 그림들 (그래픽 메모리에 미리 조금씩 올려 둘 때 쓴다) */
export function texturesOf(scene: Object3D): Texture[] {
  return [...collectTextures(scene).keys()]
}
