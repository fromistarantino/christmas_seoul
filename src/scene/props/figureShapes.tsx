/**
 * 빛 축제 조형물과 얼음 조각이 함께 쓰는 단순한 모양들: 별, 초승달, 눈꽃, 사슴.
 *
 * 모델 파일 없이 기본 도형(상자, 원기둥, 공)과 눌러 뽑은 평면 도형으로 만든다.
 * 재질은 쓰는 쪽에서 넘겨준다(빛 조형물은 스스로 빛나는 재질, 얼음 조각은 반투명한 얼음 재질).
 * 모든 모양은 가운데가 원점이고, 사슴만 발바닥이 y = 0이다. 납작한 모양은 z 쪽을 본다.
 */
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ExtrudeGeometry, Matrix4, Shape, type BufferGeometry, type Group, type Material, type Mesh } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * 안에 든 도형들을 재질마다 하나의 덩어리로 합쳐서 그린다.
 * 사슴 한 마리가 도형 스무 개쯤이라, 그대로 두면 조형물마다 그리는 횟수가 너무 많아진다.
 * 처음 한 번만 합치므로, 안의 도형은 만든 뒤에 움직이거나 바뀌지 않는 것이어야 한다.
 */
export function Baked({ children, castShadow = false }: { children: ReactNode; castShadow?: boolean }) {
  const source = useRef<Group>(null)
  const [baked, setBaked] = useState<{ geometry: BufferGeometry; material: Material }[] | null>(null)
  useLayoutEffect(() => {
    const root = source.current
    if (!root) return
    root.updateMatrixWorld(true)
    const inverse = new Matrix4().copy(root.matrixWorld).invert()
    const byMaterial = new Map<Material, BufferGeometry[]>()
    root.traverse((object) => {
      const mesh = object as Mesh
      if (!mesh.isMesh) return
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
      geometry.applyMatrix4(new Matrix4().multiplyMatrices(inverse, mesh.matrixWorld))
      for (const name of Object.keys(geometry.attributes)) {
        if (name !== 'position' && name !== 'normal' && name !== 'uv') geometry.deleteAttribute(name)
      }
      const material = mesh.material as Material
      const list = byMaterial.get(material) ?? []
      list.push(geometry)
      byMaterial.set(material, list)
    })
    const result: { geometry: BufferGeometry; material: Material }[] = []
    for (const [material, list] of byMaterial) {
      const geometry = mergeGeometries(list)
      for (const part of list) part.dispose()
      if (geometry) result.push({ geometry, material })
    }
    setBaked(result)
    return () => {
      for (const item of result) item.geometry.dispose()
    }
  }, [])
  if (!baked) return <group ref={source}>{children}</group>
  return (
    <>
      {baked.map((item, i) => (
        <mesh key={i} geometry={item.geometry} material={item.material} castShadow={castShadow} />
      ))}
    </>
  )
}

/** 꼭짓점이 다섯인 별을 두께만큼 눌러 뽑은 모양 */
export function starGeometry(radius: number, depth: number, inner = 0.46): ExtrudeGeometry {
  const shape = new Shape()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? radius : radius * inner
    const angle = Math.PI / 2 + (i / 10) * Math.PI * 2
    if (i === 0) shape.moveTo(Math.cos(angle) * r, Math.sin(angle) * r)
    else shape.lineTo(Math.cos(angle) * r, Math.sin(angle) * r)
  }
  shape.closePath()
  const geometry = new ExtrudeGeometry(shape, { depth, bevelEnabled: false })
  geometry.translate(0, 0, -depth / 2)
  return geometry
}

/** 초승달: 큰 원에서 오른쪽으로 치우친 작은 원을 뺀 모양 */
export function moonGeometry(radius: number, depth: number): ExtrudeGeometry {
  const innerRadius = radius * 0.8
  const shift = radius * 0.45
  // 두 원이 만나는 점
  const meetX = (radius * radius - innerRadius * innerRadius + shift * shift) / (2 * shift)
  const meetY = Math.sqrt(Math.max(radius * radius - meetX * meetX, 0))
  const outer = Math.atan2(meetY, meetX)
  const inner = Math.atan2(meetY, meetX - shift)
  const shape = new Shape()
  shape.absarc(0, 0, radius, outer, Math.PI * 2 - outer, false)
  shape.absarc(shift, 0, innerRadius, Math.PI * 2 - inner, inner, true)
  shape.closePath()
  const geometry = new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 20 })
  geometry.translate(-radius * 0.2, 0, -depth / 2)
  return geometry
}

export function StarFigure({ material, radius = 1, depth = 0.22 }: { material: Material; radius?: number; depth?: number }) {
  const geometry = useMemo(() => starGeometry(radius, depth), [radius, depth])
  return <mesh geometry={geometry} material={material} />
}

export function MoonFigure({ material, radius = 1, depth = 0.22 }: { material: Material; radius?: number; depth?: number }) {
  const geometry = useMemo(() => moonGeometry(radius, depth), [radius, depth])
  return <mesh geometry={geometry} material={material} rotation-z={0.35} />
}

/** 눈꽃: 막대 셋이 가운데에서 엇갈리고, 가지마다 작은 곁가지가 둘씩 붙는다 */
export function SnowflakeFigure({ material, radius = 1, thick = 0.12 }: { material: Material; radius?: number; thick?: number }) {
  const twigs = useMemo(() => {
    const list: { x: number; y: number; turn: number; length: number }[] = []
    for (let arm = 0; arm < 6; arm++) {
      const angle = Math.PI / 2 + (arm / 6) * Math.PI * 2
      for (const [along, length] of [[0.55, 0.36], [0.8, 0.22]] as const) {
        for (const side of [-1, 1]) {
          const turn = angle + side * 0.95
          const half = (radius * length) / 2
          list.push({
            x: Math.cos(angle) * radius * along + Math.cos(turn) * half,
            y: Math.sin(angle) * radius * along + Math.sin(turn) * half,
            turn,
            length: radius * length,
          })
        }
      }
    }
    return list
  }, [radius])
  return (
    <group>
      {[0, 1, 2].map((k) => (
        <mesh key={k} material={material} rotation-z={Math.PI / 2 + (k / 3) * Math.PI}>
          <boxGeometry args={[radius * 2, thick, thick]} />
        </mesh>
      ))}
      {twigs.map((twig, i) => (
        <mesh key={i} material={material} position={[twig.x, twig.y, 0]} rotation-z={twig.turn}>
          <boxGeometry args={[twig.length, thick * 0.8, thick * 0.8]} />
        </mesh>
      ))}
      <mesh material={material} rotation-z={Math.PI / 6}>
        <cylinderGeometry args={[radius * 0.16, radius * 0.16, thick * 1.2, 6]} />
      </mesh>
    </group>
  )
}

/**
 * 사슴: 서서 고개를 든 모습. +x 쪽을 보고, 키는 뿔 끝까지 2.5m쯤이다. 발바닥이 y = 0.
 */
export function DeerFigure({ material }: { material: Material }) {
  return (
    <group>
      {/* 몸통 */}
      <mesh material={material} position={[0, 1.2, 0]} rotation-z={Math.PI / 2}>
        <capsuleGeometry args={[0.3, 0.85, 4, 12]} />
      </mesh>
      {/* 다리 넷 */}
      {[-0.5, 0.5].map((x) =>
        [-0.15, 0.15].map((z) => (
          <mesh key={`${x},${z}`} material={material} position={[x, 0.5, z]}>
            <cylinderGeometry args={[0.075, 0.055, 1.0, 8]} />
          </mesh>
        )),
      )}
      {/* 목과 머리 */}
      <mesh material={material} position={[0.72, 1.66, 0]} rotation-z={-0.45}>
        <cylinderGeometry args={[0.13, 0.19, 0.8, 10]} />
      </mesh>
      <mesh material={material} position={[0.98, 2.06, 0]} scale={[1.35, 0.9, 0.85]}>
        <sphereGeometry args={[0.2, 14, 10]} />
      </mesh>
      {/* 귀 */}
      {[-1, 1].map((side) => (
        <mesh key={side} material={material} position={[0.84, 2.2, side * 0.17]} rotation-x={side * 0.9}>
          <coneGeometry args={[0.06, 0.22, 6]} />
        </mesh>
      ))}
      {/* 뿔: 줄기 하나에 곁가지 둘 */}
      {[-1, 1].map((side) => (
        <group key={side} position={[0.86, 2.2, side * 0.09]} rotation-x={side * 0.32}>
          <mesh material={material} position={[-0.06, 0.3, 0]} rotation-z={0.2}>
            <cylinderGeometry args={[0.025, 0.035, 0.62, 6]} />
          </mesh>
          <mesh material={material} position={[0.03, 0.33, 0]} rotation-z={-0.75}>
            <cylinderGeometry args={[0.02, 0.025, 0.3, 6]} />
          </mesh>
          <mesh material={material} position={[-0.2, 0.52, 0]} rotation-z={0.95}>
            <cylinderGeometry args={[0.02, 0.025, 0.28, 6]} />
          </mesh>
        </group>
      ))}
      {/* 꼬리 */}
      <mesh material={material} position={[-0.74, 1.36, 0]}>
        <sphereGeometry args={[0.1, 8, 6]} />
      </mesh>
    </group>
  )
}
