/**
 * 받은 소품 모델(glb)을 장면에 놓는 부품.
 *
 * 모델마다 크기와 기준점이 제각각이라, 읽어 온 뒤에 '바닥 가운데가 기준점, 높이(또는 너비)가 원하는 값'이
 * 되도록 맞춘다. 같은 모델을 여러 자리에 놓을 때는 한 번에 그리는 방식(InstancedMesh)을 써서 가볍다.
 * 재질에는 장면 공통 효과(눈, 따뜻한 빛)를 입혀 도시 모델과 어울리게 한다.
 */
import { useLayoutEffect, useMemo, useRef } from 'react'
import { useGLTF } from '@react-three/drei'
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Matrix4,
  Object3D,
  Vector3,
  type InstancedMesh,
  type Material,
  type Mesh,
  type MeshStandardMaterial,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { NearChunk, splitIntoChunks } from '../chunks'
import { addSnow } from '../snowMaterial'

export interface PropPlacement {
  x: number
  y: number
  z: number
  /** 돌린 각도(라디안). 0이면 모델의 앞(+z)이 남쪽을 본다 */
  turn?: number
  scale?: number
}

export interface PropModelOptions {
  /** 이 높이(m)가 되도록 크기를 맞춘다 */
  height?: number
  /** 높이 대신, 바닥의 긴 변이 이 길이(m)가 되도록 맞춘다 */
  width?: number
  /** 모델 높이의 이 비율만큼 땅속에 묻는다 (받침대가 달린 모델용) */
  sink?: number
  /** 모델을 미리 돌려 둔다(라디안). 앞이 +z를 보지 않는 모델을 바로잡는다 */
  preTurn?: number
  /** 색의 진하기 (기본 0.85). 원색이 도시 모델과 따로 놀지 않게 조금 낮춘다 */
  saturation?: number
  /** 눈이 쌓이는 정도 (기본 1, 0이면 쌓이지 않는다) */
  snowAmount?: number
  /** 따뜻한 빛을 받는 정도 */
  warmth?: number
  castShadow?: boolean
  /** 모델 높이의 이 비율보다 위에 있는 조각은 뺀다 (택시의 지붕 표시등을 떼어 승용차로 쓸 때) */
  dropAbove?: number
}

export interface Part {
  geometry: BufferGeometry
  material: Material
}

const partCache = new Map<string, Part[]>()

/** 모델을 '재질별로 합친 덩어리' 몇 개로 바꾼다. 크기와 기준점도 이때 맞춘다. */
function buildParts(scene: Object3D, options: PropModelOptions, cacheKey: string): Part[] {
  const cached = partCache.get(cacheKey)
  if (cached) return cached

  scene.updateMatrixWorld(true)
  const box = new Box3().setFromObject(scene)
  const size = box.getSize(new Vector3())
  const center = box.getCenter(new Vector3())
  const scale = options.height
    ? options.height / size.y
    : options.width
      ? options.width / Math.max(size.x, size.z)
      : 1
  // 바닥 가운데를 기준점으로 옮기고 → (필요하면 돌리고) → 크기를 맞춘다.
  const normalize = new Matrix4()
    .makeScale(scale, scale, scale)
    .multiply(new Matrix4().makeRotationY(options.preTurn ?? 0))
    .multiply(new Matrix4().makeTranslation(-center.x, -box.min.y - size.y * (options.sink ?? 0), -center.z))

  // 같은 재질을 쓰는 조각끼리 모은다.
  const groups = new Map<Material, BufferGeometry[]>()
  scene.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const transform = new Matrix4().multiplyMatrices(normalize, mesh.matrixWorld)
    materials.forEach((material, index) => {
      // 조각의 삼각형 가운데 이 재질이 맡은 범위 (재질이 하나면 전부)
      const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry
      const total = source.getAttribute('position').count
      let start = 0
      let count = total
      if (materials.length > 1) {
        const group = mesh.geometry.groups.find((g) => g.materialIndex === index)
        if (!group) return
        start = group.start
        count = Math.min(group.count, total - start)
      }
      // 합치려면 조각들이 같은 종류의 정보만 갖고 있어야 한다: 위치, 방향, (있으면) 그림 좌표.
      // 압축된 모델은 숫자가 정수로 들어 있을 수 있어서, 모두 소수로 풀어 새로 담는다.
      const geometry = new BufferGeometry()
      for (const name of ['position', 'normal', 'uv']) {
        const attribute = source.getAttribute(name)
        if (!attribute) continue
        const size = attribute.itemSize
        const values = new Float32Array(count * size)
        for (let i = 0; i < count; i++) {
          for (let c = 0; c < size; c++) values[i * size + c] = attribute.getComponent(start + i, c)
        }
        geometry.setAttribute(name, new BufferAttribute(values, size))
      }
      geometry.applyMatrix4(transform)
      if (!geometry.getAttribute('normal')) geometry.computeVertexNormals()
      if (options.dropAbove !== undefined) dropTrianglesAbove(geometry, size.y * scale * (options.dropAbove - (options.sink ?? 0)))
      const list = groups.get(material) ?? []
      list.push(geometry)
      groups.set(material, list)
    })
  })

  const parts: Part[] = []
  for (const [source, geometries] of groups) {
    // 그림 좌표가 없는 조각이 섞여 있으면 모두에서 뺀다.
    if (!geometries.every((g) => g.getAttribute('uv'))) geometries.forEach((g) => g.deleteAttribute('uv'))
    const geometry = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false)
    if (!geometry) continue
    geometry.computeBoundingSphere()
    const material = (source as MeshStandardMaterial).clone()
    // 장난감처럼 번들거리지 않게: 금속 느낌을 빼고 표면을 거칠게 한다.
    if ('metalness' in material) {
      material.metalness = 0
      material.roughness = Math.max(material.roughness, 0.75)
    }
    addSnow(material, {
      saturation: options.saturation ?? 0.85,
      snowAmount: options.snowAmount,
      warmth: options.warmth,
    })
    parts.push({ geometry, material })
  }
  partCache.set(cacheKey, parts)
  return parts
}

/** 꼭짓점 하나라도 limit 높이보다 위에 있는 삼각형을 지운다. */
function dropTrianglesAbove(geometry: BufferGeometry, limit: number) {
  const names = Object.keys(geometry.attributes)
  const position = geometry.getAttribute('position')
  const keep: number[] = []
  for (let i = 0; i < position.count; i += 3) {
    if (Math.max(position.getY(i), position.getY(i + 1), position.getY(i + 2)) <= limit) keep.push(i, i + 1, i + 2)
  }
  for (const name of names) {
    const attribute = geometry.getAttribute(name)
    const size = attribute.itemSize
    const values = new Float32Array(keep.length * size)
    keep.forEach((from, to) => {
      for (let c = 0; c < size; c++) values[to * size + c] = attribute.getComponent(from, c)
    })
    geometry.setAttribute(name, new BufferAttribute(values, size))
  }
}

/** 모델을 읽어 '크기를 맞추고 재질별로 합친 덩어리'로 돌려준다. 직접 mesh로 그릴 때 쓴다. */
export function usePropParts(file: string, options: PropModelOptions): Part[] {
  const url = `${import.meta.env.BASE_URL}models/${file}`
  const { scene } = useGLTF(url)
  const key = `${file}|${JSON.stringify(options)}`
  return useMemo(() => buildParts(scene, options, key), [scene, key]) // eslint-disable-line react-hooks/exhaustive-deps
}

function PartInstances({ part, placements, castShadow }: { part: Part; placements: PropPlacement[]; castShadow: boolean }) {
  const mesh = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const dummy = new Object3D()
    placements.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z)
      dummy.rotation.set(0, p.turn ?? 0, 0)
      dummy.scale.setScalar(p.scale ?? 1)
      dummy.updateMatrix()
      mesh.current!.setMatrixAt(i, dummy.matrix)
    })
    mesh.current!.instanceMatrix.needsUpdate = true
    mesh.current!.computeBoundingSphere()
  }, [placements])
  return (
    <instancedMesh
      ref={mesh}
      args={[part.geometry, part.material, placements.length]}
      castShadow={castShadow}
      receiveShadow
    />
  )
}

/** 놓는 개수가 이보다 많으면 칸별로 나눠 그린다 */
const CHUNK_ABOVE = 4

interface PropModelProps extends PropModelOptions {
  /** public/models 아래의 경로. 예: 'holiday/wreath.glb' */
  file: string
  placements: PropPlacement[]
}

/** 모델 하나를 여러 자리에 놓는다. Suspense 안에서 써야 한다(읽는 동안 기다린다). */
export function PropModel({ file, placements, castShadow = false, ...options }: PropModelProps) {
  const url = `${import.meta.env.BASE_URL}models/${file}`
  const { scene } = useGLTF(url)
  const key = `${file}|${JSON.stringify(options)}`
  const parts = useMemo(() => buildParts(scene, options, key), [scene, key]) // eslint-disable-line react-hooks/exhaustive-deps
  // 많이 놓는 것은 칸별로 나눠서, 먼 칸은 그리지 않는다(scene/chunks.tsx).
  const chunks = useMemo(() => (placements.length > CHUNK_ABOVE ? splitIntoChunks(placements) : null), [placements])
  if (placements.length === 0) return null
  if (chunks) {
    return (
      <>
        {chunks.map((chunk) => (
          <NearChunk key={chunk.key} x={chunk.x} z={chunk.z}>
            {parts.map((part, i) => (
              <PartInstances key={i} part={part} placements={chunk.items} castShadow={castShadow} />
            ))}
          </NearChunk>
        ))}
      </>
    )
  }
  return (
    <>
      {parts.map((part, i) => (
        <PartInstances key={i} part={part} placements={placements} castShadow={castShadow} />
      ))}
    </>
  )
}
