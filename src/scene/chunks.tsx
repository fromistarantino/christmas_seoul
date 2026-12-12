/**
 * 맵이 넓어서, 가로등·나무·장식을 맵 전체에서 한 덩어리로 그리면 화면에 안 보이는 먼 것까지 늘 그리게 된다.
 * 그래서 자리를 네모 칸(CHUNK_SIZE m)으로 나눠 칸마다 따로 묶어 그린다.
 *  - 카메라에 안 들어오는 칸은 three.js가 알아서 건너뛴다(칸마다 둘레 공이 따로 있어서).
 *  - 내 캐릭터에서 멀리 떨어진 칸은 아예 그리지 않는다(NearChunk).
 */
import { filmShot } from '../film/filmShot'
import { useRef, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import type { Group } from 'three'
import { viewPoint } from '../world/viewPoint'

/** 칸의 한 변(m) */
export const CHUNK_SIZE = 110
/** 칸의 가장자리가 이 거리(m) 안에 들어오면 그리고, HIDE_BEYOND보다 멀어지면 그리지 않는다 */
const SHOW_WITHIN = 150
const HIDE_BEYOND = 170

export interface Chunk<T> {
  key: string
  /** 칸의 가운데 */
  x: number
  z: number
  items: T[]
}

/** 자리 목록을 칸별로 나눈다. */
export function splitIntoChunks<T extends { x: number; z: number }>(items: readonly T[], size = CHUNK_SIZE): Chunk<T>[] {
  const chunks = new Map<string, Chunk<T>>()
  for (const item of items) {
    const cx = Math.floor(item.x / size)
    const cz = Math.floor(item.z / size)
    const key = `${cx},${cz}`
    let chunk = chunks.get(key)
    if (!chunk) {
      chunk = { key, x: (cx + 0.5) * size, z: (cz + 0.5) * size, items: [] }
      chunks.set(key, chunk)
    }
    chunk.items.push(item)
  }
  return [...chunks.values()]
}

/** 내 캐릭터가 이 칸에서 멀리 있으면 안의 것을 그리지 않는다. */
export function NearChunk({ x, z, size = CHUNK_SIZE, children }: { x: number; z: number; size?: number; children: ReactNode }) {
  const group = useRef<Group>(null)
  useFrame(() => {
    const me = viewPoint
    if (!group.current) return
    // 칸의 가장자리까지의 거리 (칸 안에 있으면 0)
    const dx = Math.max(Math.abs(me.x - x) - size / 2, 0)
    const dz = Math.max(Math.abs(me.z - z) - size / 2, 0)
    // 촬영용 카메라가 켜져 있으면(높은 곳에서 맵 전체를 본다) 멀리 있는 칸도 그린다.
    const distance = filmShot.on ? 0 : Math.hypot(dx, dz)
    // 경계에서 깜빡이지 않게, 나타나는 거리와 사라지는 거리를 다르게 둔다.
    if (group.current.visible ? distance > HIDE_BEYOND : distance < SHOW_WITHIN) group.current.visible = !group.current.visible
  })
  return <group ref={group}>{children}</group>
}
