/**
 * 모델 바깥과 밑으로 이어지는 눈 덮인 땅.
 *  - 바깥: 에셋의 땅을 감싼 네모 둘레로 멀리까지 깐 네 조각
 *  - 밑: 에셋의 땅 밑에 까는 판. 모델의 땅에 틈이 있어도 받쳐 준다. 물길(길보다 낮은 곳)은 덮지 않아서 물이 보인다.
 *        물길의 모양은 걷는 구역 지도(walk.json의 under)에 네모 여러 개로 적혀 있다.
 */
import { useMemo } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import { walkMeta } from '../world/walkArea'

/** 판의 높이(m): 길(0)보다 살짝 아래 */
const GROUND_Y = -0.2
/** 바깥으로 까는 거리(m) */
const FAR = 2000

export function OuterGround() {
  const geometry = useMemo(() => {
    const [minX, maxX, minZ, maxZ] = walkMeta.outer
    const rects: [number, number, number, number][] = [
      [minX - FAR, maxX + FAR, minZ - FAR, minZ], // 북쪽
      [minX - FAR, maxX + FAR, maxZ, maxZ + FAR], // 남쪽
      [minX - FAR, minX, minZ, maxZ], // 서쪽
      [maxX, maxX + FAR, minZ, maxZ], // 동쪽
      ...walkMeta.under,
    ]
    const positions = new Float32Array(rects.length * 18)
    const normals = new Float32Array(rects.length * 18)
    rects.forEach(([x0, x1, z0, z1], i) => {
      // 네모 하나 = 삼각형 둘 (위를 보는 면)
      positions.set([x0, GROUND_Y, z0, x0, GROUND_Y, z1, x1, GROUND_Y, z1, x0, GROUND_Y, z0, x1, GROUND_Y, z1, x1, GROUND_Y, z0], i * 18)
      for (let v = 0; v < 6; v++) normals[i * 18 + v * 3 + 1] = 1
    })
    const built = new BufferGeometry()
    built.setAttribute('position', new BufferAttribute(positions, 3))
    built.setAttribute('normal', new BufferAttribute(normals, 3))
    return built
  }, [])

  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial color="#eef2f7" roughness={1} />
    </mesh>
  )
}
