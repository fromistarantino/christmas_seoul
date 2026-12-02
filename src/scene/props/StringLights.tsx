/**
 * 길 위를 건너가는 전구줄.
 * 가로등과 가로등 사이에 줄이 축 늘어져 걸리고, 따뜻한 색 전구가 촘촘히 달린다.
 * 전구는 깜빡이지 않고, 줄마다 다른 박자로 숨 쉬듯 천천히 밝아졌다 어두워진다.
 */
import { useMemo } from 'react'
import { BufferAttribute, BufferGeometry, LineBasicMaterial } from 'three'
import { seededRandom } from '../layout'
import { sceneData } from '../sceneData'
import { GlowPoints, type GlowPoint } from './GlowPoints'

/** 전구 사이의 간격(m) */
const BULB_GAP = 0.62

const BULB_COLORS: [number, number, number][] = [
  [1.0, 0.78, 0.46],
  [1.0, 0.78, 0.46],
  [1.0, 0.7, 0.36],
  [1.0, 0.84, 0.6],
]

/** 줄의 처짐: 길수록 더 처진다 */
function sagOf(length: number): number {
  return 0.35 + length * 0.055
}

export function StringLights() {
  const spans = sceneData.strings

  const { bulbs, wire } = useMemo(() => {
    const rand = seededRandom(3131)
    const bulbs: GlowPoint[] = []
    const wirePoints: number[] = []
    for (const span of spans) {
      const [ax, ay, az] = span.from
      const [bx, by, bz] = span.to
      const length = Math.hypot(bx - ax, bz - az)
      const sag = sagOf(length)
      const at = (t: number): [number, number, number] => [
        ax + (bx - ax) * t,
        // 가운데가 가장 낮은 곡선(포물선)으로 늘어진다
        ay + (by - ay) * t - sag * 4 * t * (1 - t),
        az + (bz - az) * t,
      ]
      const count = Math.max(Math.floor(length / BULB_GAP), 2)
      const phase = rand()
      const order = 0.15 + rand() * 0.7
      for (let i = 1; i < count; i++) {
        const [x, y, z] = at(i / count)
        bulbs.push({
          position: [x, y - 0.07, z],
          color: BULB_COLORS[Math.floor(rand() * BULB_COLORS.length)],
          size: 0.46,
          // 줄의 한쪽 끝에서 반대쪽으로 차례로 켜진다
          order: Math.min(order + (i / count) * 0.12, 1),
          phase,
        })
      }
      // 줄 자체: 짧은 선분을 이어서 곡선을 만든다
      const segments = 14
      for (let i = 0; i < segments; i++) {
        wirePoints.push(...at(i / segments), ...at((i + 1) / segments))
      }
    }
    const wire = new BufferGeometry()
    wire.setAttribute('position', new BufferAttribute(new Float32Array(wirePoints), 3))
    return { bulbs, wire }
  }, [spans])

  const wireMaterial = useMemo(() => new LineBasicMaterial({ color: '#1c1d26' }), [])

  if (spans.length === 0) return null
  return (
    <group>
      <lineSegments geometry={wire} material={wireMaterial} frustumCulled={false} />
      <GlowPoints points={bulbs} intensity={1.35} twinkle={0.06} breathe={0.38} core={0.42} snowSpread={1.0} />
    </group>
  )
}
