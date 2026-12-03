/**
 * 사람이 많을 때: 누구를 자세히 그릴지 정한다.
 *
 * 캐릭터 하나는 도형 스무 개 남짓으로 되어 있어, 300명을 모두 그렇게 그리면 화면이 버겁다.
 * 그래서 보고 있는 자리에서 가까운 수십 명만 자세히(팔다리의 움직임, 몸짓, 닉네임까지) 그리고,
 * 나머지는 같은 모양의 가벼운 판을 한꺼번에 묶어 그린다(CrowdImpostors).
 */
import { quality, type QualityLevel } from '../scene/quality'
import { getShown } from '../world/bikes'
import type { CharacterState } from '../world/characters'

/** 화질 단계별로, 자세히 그리는 캐릭터의 수 */
const DETAILED_COUNT: Record<QualityLevel, number> = { 0: 30, 1: 20, 2: 12 }
/** 닉네임을 띄우는 캐릭터의 수. 사람이 몰려 있을 때 이름표가 서로 겹쳐 읽을 수 없게 되는 것을 막는다 */
const NAMED_COUNT = 14
/** 이미 자세히 그리고 있는 캐릭터는 이만큼(m) 더 가까운 것으로 쳐서, 경계에서 자꾸 바뀌지 않게 한다 */
const KEEP_BIAS = 1.5
/** 앉아 있거나 자전거를 탄 캐릭터는 가벼운 판으로는 그 모습을 낼 수 없어서, 이만큼(m) 더 가까운 것으로 친다 */
const POSE_BIAS = 6

let detailed = new Set<string>()
/** 닉네임을 띄울 캐릭터. null이면 모두 띄운다(사람이 적을 때) */
let named: Set<string> | null = null
/** 다른 캐릭터가 '자세히 그리는 수'보다 많은지. 많지 않으면 모두 자세히 그린다 */
let crowded = false
const listeners = new Set<() => void>()
const order: { id: string; score: number }[] = []

export const crowd = {
  /** 이 캐릭터를 자세히 그릴지 */
  isDetailed(id: string): boolean {
    return !crowded || detailed.has(id)
  },

  /** 이 캐릭터의 닉네임을 띄울지 */
  isNamed(id: string): boolean {
    return named === null || named.has(id)
  },

  /** 누구를 자세히 그릴지 다시 정한다. (x, z)는 보고 있는 자리다. 1초에 서너 번 부른다 */
  update(characters: readonly CharacterState[], x: number, z: number) {
    const limit = DETAILED_COUNT[quality.getLevel()]
    order.length = 0
    for (const c of characters) {
      if (c.isLocal) continue
      const pose = getShown(c.id) ?? c
      let score = Math.hypot(pose.x - x, pose.z - z)
      if (detailed.has(c.id)) score -= KEEP_BIAS
      if (c.spotId || c.ride) score -= POSE_BIAS
      order.push({ id: c.id, score })
    }
    const nowCrowded = order.length > limit
    let changed = nowCrowded !== crowded
    crowded = nowCrowded
    if (order.length > NAMED_COUNT) order.sort((a, b) => a.score - b.score)
    // 닉네임: 가까운 몇 명만 띄운다.
    if (order.length <= NAMED_COUNT) {
      if (named !== null) changed = true
      named = null
    } else {
      const next = new Set<string>()
      for (let i = 0; i < NAMED_COUNT; i++) {
        next.add(order[i].id)
        if (!named?.has(order[i].id)) changed = true
      }
      named = next
    }
    if (!crowded) {
      if (detailed.size > 0) detailed = new Set()
    } else {
      const next = new Set<string>()
      for (let i = 0; i < limit; i++) {
        next.add(order[i].id)
        if (!detailed.has(order[i].id)) changed = true
      }
      if (next.size !== detailed.size) changed = true
      detailed = next
    }
    if (changed) for (const fn of listeners) fn()
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}
