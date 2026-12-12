/**
 * 먼 건물(가벼운 판)의 덩어리를 합쳐서 그리기 횟수를 줄인다.
 *
 * 가벼운 판은 건물 면마다 덩어리가 따로 있어서(흥인지문 맵은 1,100개), 한 장을 그릴 때 그리기 명령을 300번쯤 보낸다.
 * 폰에서 재 보니 이것이 한 장의 1/4(6ms)이었다. 삼각형은 적은데(13만 개) 명령의 횟수가 많아서 무거웠다.
 * 덩어리마다 그림(텍스처)이 달라서 그냥은 합칠 수 없다. 그래서
 *   1. 그림 220장을 '그림 묶음'(텍스처 배열: 같은 크기의 그림을 층층이 쌓은 것) 하나로 만들고
 *   2. 꼭짓점마다 "몇 번째 층의 그림을 쓰는지"를 적어 넣은 뒤
 *   3. 구역을 넷으로 나눈 칸(75m)마다 덩어리를 하나로 합친다.
 * 한 장에 모아 붙이는 방법(아틀라스)은 쓸 수 없다. 벽돌처럼 되풀이해 까는 그림이 많은데, 한 장에 모으면 되풀이할 수 없기 때문이다.
 *
 * 합치는 것은 그림이 있고 불투명한 덩어리뿐이다(전체의 96%). 유리와 단색 덩어리는 몇 개 안 되어 그대로 둔다.
 */
import {
  BufferAttribute,
  BufferGeometry,
  DataArrayTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type Object3D,
  type Texture,
} from 'three'
import { TEXTURE_DIET } from './textureDiet'

/** 그림 묶음의 한 층의 크기(점). 가벼운 판의 그림은 긴 변이 128이다 */
const LAYER_SIZE = 128
/** 구역(150m)을 한 변에 몇 칸으로 나눠 합칠지. 칸이 작을수록 화면 밖의 것을 덜 그리지만 그리기 횟수는 늘어난다 */
const CELLS_PER_DISTRICT = 2
const DISTRICT_SIZE = 150
/** 그림 묶음에 쌓을 수 있는 층의 수. 어느 기기든 256층까지는 된다고 정해져 있어서 그만큼만 쓴다 */
const MAX_LAYERS = 256

/** 합칠 수 있는 덩어리인지: 가벼운 판이고, 그림이 있고, 불투명하고, 특별한 설정이 없는 재질 */
function mergeable(mesh: Mesh): boolean {
  if (mesh.userData.group !== 'lo' || mesh.userData.district === 'G' || mesh.userData.merged) return false
  const material = mesh.material as MeshStandardMaterial
  if (Array.isArray(material) || !material.isMeshStandardMaterial) return false
  const map = material.map
  if (!map || !map.image || material.transparent || material.alphaTest > 0 || material.vertexColors) return false
  if (material.emissiveMap || material.normalMap || material.roughnessMap || material.metalnessMap || material.aoMap) return false
  if (map.wrapS !== RepeatWrapping || map.wrapT !== RepeatWrapping || map.flipY || map.channel !== 0) return false
  if (map.repeat.x !== 1 || map.repeat.y !== 1 || map.offset.x !== 0 || map.offset.y !== 0 || map.rotation !== 0) return false
  const geometry = mesh.geometry
  return Boolean(geometry.index && geometry.getAttribute('position') && geometry.getAttribute('normal') && geometry.getAttribute('uv'))
}

/** 그림들을 같은 크기의 층으로 쌓아 그림 묶음을 만든다. */
function buildLayers(textures: Texture[]): DataArrayTexture | null {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = LAYER_SIZE
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  const layerBytes = LAYER_SIZE * LAYER_SIZE * 4
  const data = new Uint8Array(layerBytes * textures.length)
  textures.forEach((texture, layer) => {
    context.clearRect(0, 0, LAYER_SIZE, LAYER_SIZE)
    // 크기가 다른 그림은 층의 크기에 맞춰 늘린다(그림의 자리는 0~1의 비율로 적혀 있어서 늘려도 맞는다).
    context.drawImage(texture.image as CanvasImageSource, 0, 0, LAYER_SIZE, LAYER_SIZE)
    data.set(context.getImageData(0, 0, LAYER_SIZE, LAYER_SIZE).data, layer * layerBytes)
  })
  const layers = new DataArrayTexture(data, LAYER_SIZE, LAYER_SIZE, textures.length)
  layers.colorSpace = SRGBColorSpace
  layers.wrapS = layers.wrapT = RepeatWrapping
  layers.magFilter = LinearFilter
  layers.minFilter = LinearMipmapLinearFilter
  layers.generateMipmaps = true
  layers.needsUpdate = true
  // 폰에서는 그래픽 메모리에 올린 뒤 브라우저 쪽 사본을 버린다(textureDiet.ts와 같은 까닭).
  if (TEXTURE_DIET) {
    layers.onUpdate = () => {
      layers.onUpdate = null as unknown as Texture['onUpdate']
      ;(layers.image as { data: Uint8Array | null }).data = null
    }
  }
  return layers
}

/** 한 칸에 모인 덩어리들을 하나의 덩어리로 만든다. 위치는 바탕 모델의 좌표로 옮겨 적는다. */
function mergeCell(meshes: Mesh[], layerOf: Map<Texture['source'], number>, toBase: Matrix4): BufferGeometry {
  let vertexCount = 0
  let indexCount = 0
  for (const mesh of meshes) {
    vertexCount += mesh.geometry.getAttribute('position').count
    indexCount += mesh.geometry.index!.count
  }
  const positions = new Float32Array(vertexCount * 3)
  const normals = new Int8Array(vertexCount * 3)
  /** 그림의 자리(u, v)와 몇 번째 층인지 */
  const layerUvs = new Float32Array(vertexCount * 3)
  const indices = new Uint32Array(indexCount)
  const point = new Vector3()
  const matrix = new Matrix4()
  const normalMatrix = new Matrix3()
  let vertexAt = 0
  let indexAt = 0
  for (const mesh of meshes) {
    const geometry = mesh.geometry
    const position = geometry.getAttribute('position')
    const normal = geometry.getAttribute('normal')
    const uv = geometry.getAttribute('uv')
    const layer = layerOf.get((mesh.material as MeshStandardMaterial).map!.source) ?? 0
    matrix.multiplyMatrices(toBase, mesh.matrixWorld)
    normalMatrix.getNormalMatrix(matrix)
    for (let i = 0; i < position.count; i++) {
      const at = (vertexAt + i) * 3
      point.fromBufferAttribute(position, i).applyMatrix4(matrix)
      positions[at] = point.x
      positions[at + 1] = point.y
      positions[at + 2] = point.z
      point.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize()
      normals[at] = Math.round(point.x * 127)
      normals[at + 1] = Math.round(point.y * 127)
      normals[at + 2] = Math.round(point.z * 127)
      layerUvs[at] = uv.getX(i)
      layerUvs[at + 1] = uv.getY(i)
      layerUvs[at + 2] = layer
    }
    const index = geometry.index!
    for (let i = 0; i < index.count; i++) indices[indexAt + i] = index.getX(i) + vertexAt
    vertexAt += position.count
    indexAt += index.count
  }
  const merged = new BufferGeometry()
  merged.setAttribute('position', new BufferAttribute(positions, 3))
  merged.setAttribute('normal', new BufferAttribute(normals, 3, true))
  merged.setAttribute('layerUv', new BufferAttribute(layerUvs, 3))
  merged.setIndex(new BufferAttribute(indices, 1))
  merged.computeBoundingSphere()
  merged.computeBoundingBox()
  return merged
}

/**
 * 바탕 모델 안의 가벼운 판을 칸별로 합친다. 합친 덩어리는 바탕 모델에 넣고, 원래 덩어리는 뺀다.
 * 같은 모델에 두 번 불려도 한 번만 합친다. 합치지 못하면(그림 묶음을 만들 수 없을 때) 그대로 둔다.
 */
export function mergeLightPieces(base: Object3D) {
  base.updateWorldMatrix(true, true)
  const meshes: Mesh[] = []
  base.traverse((object) => {
    const mesh = object as Mesh
    if (mesh.isMesh && mergeable(mesh)) meshes.push(mesh)
  })
  if (meshes.length === 0) return

  // 재질의 거칠기 같은 값은 가장 많이 쓰인 것을 따른다. 다른 값을 쓰는 덩어리는 합치지 않고 그대로 둔다.
  const counts = new Map<string, number>()
  const keyOf = (material: MeshStandardMaterial) => `${material.roughness}|${material.metalness}|${material.side}|${material.color.getHexString()}`
  for (const mesh of meshes) {
    const key = keyOf(mesh.material as MeshStandardMaterial)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const commonKey = [...counts].sort((a, b) => b[1] - a[1])[0][0]
  const candidates = meshes.filter((mesh) => keyOf(mesh.material as MeshStandardMaterial) === commonKey)
  const sample = candidates[0].material as MeshStandardMaterial

  // 그림 묶음: 그림 한 장이 한 층. 층이 모자라면 남는 그림을 쓰는 덩어리는 합치지 않고 그대로 둔다.
  const layerOf = new Map<Texture['source'], number>()
  const textures: Texture[] = []
  const chosen: Mesh[] = []
  for (const mesh of candidates) {
    const map = (mesh.material as MeshStandardMaterial).map!
    if (!layerOf.has(map.source)) {
      if (textures.length >= MAX_LAYERS) continue
      layerOf.set(map.source, textures.length)
      textures.push(map)
    }
    chosen.push(mesh)
  }
  let layers: DataArrayTexture | null = null
  try {
    layers = buildLayers(textures)
  } catch {
    // 그림을 읽어 올 수 없으면 합치지 않는다.
  }
  if (!layers) return

  const material = new MeshStandardMaterial({ roughness: sample.roughness, metalness: sample.metalness, color: sample.color, side: sample.side ?? DoubleSide })
  material.name = 'city-light-merged'
  // 장면 공통 효과(snowMaterial.ts)가 이 재질은 그림 묶음에서 그림을 읽도록 알려 준다.
  material.userData.mapLayers = layers

  // 칸별로 모은다: 구역 이름 + 구역 안의 칸
  const cells = new Map<string, { district: string; meshes: Mesh[] }>()
  const center = new Vector3()
  for (const mesh of chosen) {
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
    center.copy(mesh.geometry.boundingSphere!.center).applyMatrix4(mesh.matrixWorld)
    const size = DISTRICT_SIZE / CELLS_PER_DISTRICT
    const district = mesh.userData.district as string
    const key = `${district}:${Math.floor(center.x / size)}:${Math.floor(center.z / size)}`
    let cell = cells.get(key)
    if (!cell) cells.set(key, (cell = { district, meshes: [] }))
    cell.meshes.push(mesh)
  }

  const toBase = new Matrix4().copy(base.matrixWorld).invert()
  for (const cell of cells.values()) {
    const merged = new Mesh(mergeCell(cell.meshes, layerOf, toBase), material)
    merged.name = `city-light-${cell.district}`
    merged.userData = { group: 'lo', district: cell.district, kind: 'tex', merged: true }
    base.add(merged)
  }
  // 원래 덩어리와 그림은 더 쓰지 않는다(그래픽 메모리에 올라간 적이 없으므로 떼어 내기만 하면 된다).
  for (const mesh of chosen) {
    mesh.removeFromParent()
    mesh.geometry.dispose()
  }
  const stillUsed = new Set<Texture['source']>()
  base.traverse((object) => {
    const map = ((object as Mesh).material as MeshStandardMaterial | undefined)?.map
    if (map) stillUsed.add(map.source)
  })
  for (const texture of textures) {
    if (stillUsed.has(texture.source)) continue
    texture.dispose()
    // 줄여 둔 그림(ImageBitmap)은 브라우저가 쥐고 있는 메모리를 바로 돌려준다.
    const image = texture.image as { close?: () => void } | null
    if (image && typeof image.close === 'function') image.close()
  }
}
