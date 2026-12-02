/**
 * 전구 줄: 가로등과 가로등 사이에 늘어진 줄에 작은 전구가 달려 있다.
 */
import { useMemo } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import { LAMP_HEIGHT, LAMP_POSITIONS, seededRandom } from '../layout'
import { GlowPoints, type GlowPoint } from './GlowPoints'

/** 줄이 가운데에서 처지는 깊이(m) */
const SAG = 1.0
/** 전구 사이 간격(m) */
const SPACING = 0.75

const BULB_COLORS: [number, number, number][] = [
  [1.0, 0.78, 0.5],
  [1.0, 0.7, 0.4],
  [1.0, 0.85, 0.62],
]

export function StringLights() {
  const { bulbs, wire } = useMemo(() => {
    const rand = seededRandom(31)
    const bulbs: GlowPoint[] = []
    const wirePoints: number[] = []

    for (let i = 0; i < LAMP_POSITIONS.length - 1; i++) {
      const [x1, z1] = LAMP_POSITIONS[i]
      const [x2, z2] = LAMP_POSITIONS[i + 1]
      // 같은 줄(같은 x)에 있는 이웃 가로등끼리만 잇는다.
      if (x1 !== x2) continue

      const length = Math.hypot(x2 - x1, z2 - z1)
      const steps = Math.round(length / SPACING)
      // 한 구간의 전구는 비슷한 때에 켜지되, 조금씩 어긋나게 한다.
      const spanOrder = rand()
      const top = LAMP_HEIGHT - 0.35
      let prev: [number, number, number] | null = null

      for (let s = 0; s <= steps; s++) {
        const f = s / steps
        // 포물선 모양으로 처진다: 양 끝은 0, 가운데가 가장 깊다.
        const y = top - SAG * 4 * f * (1 - f)
        const point: [number, number, number] = [x1 + (x2 - x1) * f, y, z1 + (z2 - z1) * f]
        if (prev) wirePoints.push(...prev, ...point)
        prev = point
        if (s > 0 && s < steps) {
          bulbs.push({
            position: [point[0], point[1] - 0.08, point[2]],
            color: BULB_COLORS[Math.floor(rand() * BULB_COLORS.length)],
            size: 0.55,
            order: Math.min(Math.max(spanOrder + (rand() - 0.5) * 0.15, 0), 1),
          })
        }
      }
    }

    const wire = new BufferGeometry()
    wire.setAttribute('position', new BufferAttribute(new Float32Array(wirePoints), 3))
    return { bulbs, wire }
  }, [])

  return (
    <group>
      <lineSegments geometry={wire}>
        <lineBasicMaterial color="#1c1f28" />
      </lineSegments>
      <GlowPoints points={bulbs} intensity={1.5} twinkle={0.45} core={0.45} snowSpread={1.2} />
    </group>
  )
}
