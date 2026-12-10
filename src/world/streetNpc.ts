/**
 * 월드 상태의 일부: 거리에 서 있는 사람들 (색소폰 부는 악사, 종 울리는 산타 모금원).
 *
 * 둘 다 정해진 자리에 늘 서 있다(걷지 않는다). 그래서 서버가 알 것이 없고, 화면마다 같은 자리에 같은 모습으로 보인다.
 *  - 악사(세빛섬 맵): 가로등 아래에서 색소폰을 분다. 15m 안으로 가면 배경 음악이 줄고 색소폰이 들린다.
 *    악기 케이스 앞에서 박수(T)를 치면 고개 숙여 인사한다.
 *  - 산타(흥인지문 맵): 손종을 흔든다. 옆의 모금 냄비 앞에서 스페이스로 동전을 넣거나 인사(E)하면 꾸벅 답한다.
 *    실제 모금은 없고, 횟수도 세지 않는다.
 *
 * 인사하는 때는 가까이 있는 캐릭터의 몸짓(박수, 인사)을 보고 정한다. 몸짓은 모두에게 전해지므로 답례도 모두에게 보인다.
 */
import { ACTIVE_MAP } from '../maps'
import { activeGesture, GESTURE_SECONDS, listCharacters, type CharacterLook } from './characters'
import { registerInteractables } from './interact'

export interface StreetNpc {
  kind: 'busker' | 'santa'
  x: number
  z: number
  heading: number
  look: CharacterLook
  /** 앞에 놓인 것(악기 케이스, 모금 냄비)의 자리 */
  propX: number
  propZ: number
  /** 이 사람 옆에 세우는 가로등의 자리 (없으면 null) */
  lamp: { x: number; z: number } | null
}

/** 맵마다 서 있는 사람: [x, z, 바라보는 방향] */
const PLACES: Record<string, { busker?: [number, number, number]; santa?: [number, number, number] }> = {
  // 달빛광장의 서쪽 가장자리. 광장 쪽(동쪽)을 보고 분다
  banpo: { busker: [-46, 21.5, Math.PI / 2] },
  // 흥인지문 광장의 북쪽, 정류장에서 광장으로 들어오는 길목. 광장 쪽(남쪽)을 본다
  dongdaemun: { santa: [-6, -20, 0] },
}

const ahead = (x: number, z: number, heading: number, forward: number, right: number) => ({
  x: x + Math.sin(heading) * forward + Math.cos(heading) * right,
  z: z + Math.cos(heading) * forward - Math.sin(heading) * right,
})

function make(): StreetNpc[] {
  const here = PLACES[ACTIVE_MAP.id]
  const list: StreetNpc[] = []
  if (here?.busker) {
    const [x, z, heading] = here.busker
    const box = ahead(x, z, heading, 1.15, 0)
    const lamp = ahead(x, z, heading, -0.7, -0.9)
    list.push({ kind: 'busker', x, z, heading, look: { coatColor: '#3d4763', scarfColor: '#d9a441', hatColor: '#5b4636' }, propX: box.x, propZ: box.z, lamp })
  }
  if (here?.santa) {
    const [x, z, heading] = here.santa
    const pot = ahead(x, z, heading, 0.35, -1.05)
    list.push({ kind: 'santa', x, z, heading, look: { coatColor: '#c4312b', scarfColor: '#f4f1ea', hatColor: '#c4312b', beard: true }, propX: pot.x, propZ: pot.z, lamp: null })
  }
  return list
}

export const STREET_NPCS: readonly StreetNpc[] = make()
export const BUSKER = STREET_NPCS.find((n) => n.kind === 'busker') ?? null
export const SANTA = STREET_NPCS.find((n) => n.kind === 'santa') ?? null

/** 악사의 연주가 들리기 시작하는 거리(m) */
export const BUSKER_HEAR_DISTANCE = 15
/** 답례 인사: 이 거리(m) 안에서 한 박수 / 인사에 답한다 */
const CLAP_DISTANCE = 5.5
const BOW_DISTANCE = 3.4

/** 마지막으로 인사를 시작한 시각 */
const bowAt: Record<StreetNpc['kind'], number> = { busker: -1e9, santa: -1e9 }
/** 이미 답한 몸짓(캐릭터 이름표 + 시작 시각) */
const answered = new Set<string>()

/** 그 사람이 지금 인사하고 있으면, 인사를 시작한 뒤 지난 시간(초). 아니면 -1 */
export function npcBowTime(kind: StreetNpc['kind'], nowMs: number): number {
  const t = (nowMs - bowAt[kind]) / 1000
  return t >= 0 && t < GESTURE_SECONDS.bow ? t : -1
}

/** 그 사람이 마지막으로 인사를 시작한 시각(소리를 내는 쪽이 바뀐 것을 알아본다) */
export function npcBowStartedAt(kind: StreetNpc['kind']): number {
  return bowAt[kind]
}

/** 매 프레임 부른다: 가까이에서 박수를 치거나 인사한 사람이 있으면 답례를 시작한다. */
export function tickStreetNpcs(nowMs: number) {
  if (STREET_NPCS.length === 0) return
  for (const c of listCharacters()) {
    const gesture = activeGesture(c, nowMs)
    if (gesture !== 'clap' && gesture !== 'bow') continue
    const key = `${c.id}:${c.gestureStartedMs}`
    if (answered.has(key)) continue
    for (const npc of STREET_NPCS) {
      const want = npc.kind === 'busker' ? 'clap' : 'bow'
      const reach = npc.kind === 'busker' ? CLAP_DISTANCE : BOW_DISTANCE
      if (gesture !== want || Math.hypot(c.x - npc.propX, c.z - npc.propZ) > reach) continue
      answered.add(key)
      // 몸짓을 조금 본 뒤에 답한다.
      bowAt[npc.kind] = Math.max(nowMs, c.gestureStartedMs + (npc.kind === 'busker' ? 900 : 350))
    }
  }
  if (answered.size > 200) answered.clear()
}

/** 지나갈 수 없는 것들: 서 있는 사람과 그 앞의 물건 */
export function streetObstacles(): { x: number; z: number; radius: number }[] {
  return STREET_NPCS.flatMap((npc) => [
    { x: npc.x, z: npc.z, radius: 0.42 },
    { x: npc.propX, z: npc.propZ, radius: npc.kind === 'busker' ? 0.5 : 0.38 },
  ])
}

// 모금 냄비: 스페이스로 동전을 넣는다(캐릭터가 꾸벅 인사하고, 산타가 답한다).
if (SANTA) {
  registerInteractables([{ id: 'donate-pot', kind: 'donate', x: SANTA.propX, z: SANTA.propZ, reach: 1.7, label: '동전 넣기', index: 0 }])
}
