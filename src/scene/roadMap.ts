/**
 * 제설한 도로 지도.
 *
 * 눈은 위를 향한 면이면 어디에나 쌓이게 되어 있어서(snowMaterial.ts), 차도와 횡단보도까지 하얗게 덮여 길을 알아보기 어려웠다.
 * 그래서 '어디가 차도인지'를 위에서 내려다본 작은 그림(road.png)으로 만들어 두고(scripts/build_model.py),
 * 도시 모델의 셰이더가 이 그림을 읽어 차도 위의 눈을 걷어 내고 가장자리에 밀려난 눈을 그린다.
 *
 * 그림의 값 (0.5~1m 칸, 북쪽이 첫 줄):
 *   빨강 = 차도 가장자리에서의 거리. 128이 가장자리, 클수록 차도 안쪽 (255 = range m 안쪽, 1 = range m 바깥)
 *   초록 = 그 차도 바닥의 높이. y = heightBase + 값 x heightStep. 차 지붕이나 다리 위아래를 가르는 데 쓴다
 */
import { ClampToEdgeWrapping, DataTexture, LinearFilter, NoColorSpace, RGFormat, UnsignedByteType, Vector4 } from 'three'
import { mapFile } from '../maps'
import { setRoadCells, type RoadMeta } from '../world/roads'

function makeTexture(data: Uint8Array, width: number, height: number): DataTexture {
  const texture = new DataTexture(data, width, height, RGFormat, UnsignedByteType)
  texture.colorSpace = NoColorSpace
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping
  texture.minFilter = texture.magFilter = LinearFilter
  texture.generateMipmaps = false
  // 줄을 뒤집지 않는다: 첫 줄이 북쪽(-z)이어야 좌표가 그대로 맞는다.
  texture.flipY = false
  texture.unpackAlignment = 1
  texture.needsUpdate = true
  return texture
}

/** 모든 재질의 셰이더가 함께 쓰는 값. 지도가 없는 맵에서는 uRoadScale.w가 0이라 아무 일도 하지 않는다 */
export const roadUniforms = {
  uRoadMap: { value: makeTexture(new Uint8Array([1, 0]), 1, 1) },
  /** (지도의 왼쪽 위 x, z, 1 / 가로 길이, 1 / 세로 길이) */
  uRoadRect: { value: new Vector4(0, 0, 1, 1) },
  /** (거리의 범위 m, 높이의 바닥값, 높이 한 단계 x 255, 켜짐 0/1) */
  uRoadScale: { value: new Vector4(4, 0, 1, 0) },
}

/** 지금 맵의 도로 지도를 읽는다. walk.json에 road 항목이 없는 맵(차도가 없는 맵)은 그냥 지나간다. */
export async function loadRoadMap(roadMeta: RoadMeta | undefined): Promise<void> {
  if (!roadMeta) return
  try {
    // 그림의 색 값을 숫자 그대로 읽어야 하므로, 색 보정과 투명도 처리를 끄고 푼다.
    const blob = await (await fetch(mapFile('road.png'))).blob()
    const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
    const canvas = document.createElement('canvas')
    canvas.width = roadMeta.width
    canvas.height = roadMeta.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(bitmap, 0, 0)
    const pixels = ctx.getImageData(0, 0, roadMeta.width, roadMeta.height).data
    const count = roadMeta.width * roadMeta.height
    // 빨강과 초록만 쓴다(그래픽 카드의 메모리를 절반만 쓴다).
    const data = new Uint8Array(count * 2)
    for (let i = 0; i < count; i++) {
      data[i * 2] = pixels[i * 4]
      data[i * 2 + 1] = pixels[i * 4 + 1]
    }
    roadUniforms.uRoadMap.value.dispose()
    roadUniforms.uRoadMap.value = makeTexture(data, roadMeta.width, roadMeta.height)
    roadUniforms.uRoadRect.value.set(
      roadMeta.minX,
      roadMeta.minZ,
      1 / (roadMeta.width * roadMeta.cell),
      1 / (roadMeta.height * roadMeta.cell),
    )
    roadUniforms.uRoadScale.value.set(roadMeta.range, roadMeta.heightBase, roadMeta.heightStep * 255, 1)
    setRoadCells(roadMeta, data)
  } catch {
    // 도로 지도를 못 읽어도 사이트는 그대로 돈다(차도에도 눈이 덮일 뿐이다).
  }
}
