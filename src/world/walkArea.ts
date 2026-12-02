/**
 * 걸어 다닐 수 있는 구역과 단순 충돌 처리.
 * 지금은 임시 지형에 맞춘 값이다. 6단계에서 실제 광화문 모델의 바닥에 맞춰 바꾼다.
 */
import { LAMP_POSITIONS, TREE_POSITION } from '../scene/layout'

/** 걸을 수 있는 네모 구역 (광장 바닥). 이 밖은 보이지 않는 벽이다. */
export const WALK_BOUNDS = { minX: -21.5, maxX: 21.5, minZ: -51.5, maxZ: 71 }

/** 통과할 수 없는 둥근 장애물 [x, z, 반지름] */
const OBSTACLES: [number, number, number][] = [
  // 크리스마스 트리
  [TREE_POSITION[0], TREE_POSITION[1], 3.4],
  // 구역 안쪽에 선 가로등 기둥
  ...LAMP_POSITIONS.map(([x, z]): [number, number, number] => [x, z, 0.3]),
]

/** 처음 들어오는 자리: 광장 남쪽, 광화문이 정면으로 보이는 곳 */
export const SPAWN_POINT = { x: 0, z: 54 }

/** 움직이는 장애물(눈사람 등) 하나 */
export interface RoundObstacle {
  x: number
  z: number
  radius: number
}

/**
 * 캐릭터가 가려는 자리(pos)를 실제로 갈 수 있는 자리로 고쳐 준다.
 * 벽이나 장애물에 닿으면 그 표면을 따라 미끄러지듯 움직이게 된다.
 * @param radius 캐릭터의 몸 반지름
 * @param extra 그때그때 달라지는 장애물(눈사람 등)
 */
export function resolveCollision(
  pos: { x: number; z: number },
  radius: number,
  extra?: readonly RoundObstacle[],
) {
  const pushOut = (ox: number, oz: number, or: number) => {
    // 겹쳤으면 겹친 만큼 바깥으로 밀어낸다.
    const dx = pos.x - ox
    const dz = pos.z - oz
    const minDist = or + radius
    const distSq = dx * dx + dz * dz
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq) || 0.0001
      pos.x = ox + (dx / dist) * minDist
      pos.z = oz + (dz / dist) * minDist
    }
  }
  for (const [ox, oz, or] of OBSTACLES) pushOut(ox, oz, or)
  if (extra) for (const o of extra) pushOut(o.x, o.z, o.radius)

  // 구역 가장자리의 보이지 않는 벽
  pos.x = Math.min(Math.max(pos.x, WALK_BOUNDS.minX + radius), WALK_BOUNDS.maxX - radius)
  pos.z = Math.min(Math.max(pos.z, WALK_BOUNDS.minZ + radius), WALK_BOUNDS.maxZ - radius)
}
