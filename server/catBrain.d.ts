/** server/catBrain.js의 모양(화면 쪽 코드가 같은 파일을 불러 쓴다) */
export type CatMoodName = 'walk' | 'sit' | 'groom' | 'curl' | 'flee' | 'approach' | 'rub' | 'beside' | 'follow'
export const CAT_MOODS: CatMoodName[]
export const CAT_PLACES: Record<string, { homes: number[][]; warm: number[][]; shelters: number[][] }>

export interface BrainCatState {
  id: string
  coat: 'cheese' | 'mackerel' | 'tuxedo'
  x: number
  z: number
  heading: number
  mood: CatMoodName
  /** 따르고 있는 사람의 이름표. 없으면 null */
  friend: string | null
  moodStartedMs: number
}
export interface BrainCat {
  state: BrainCatState
}
export interface BrainPerson {
  id: string
  x: number
  z: number
  speed: number
  crouch: boolean
}
export function createCats(mapId: string, nowMs: number, rand: () => number, snap?: (p: { x: number; z: number }) => void): BrainCat[]
export function tickCats(
  cats: BrainCat[],
  ctx: {
    now: number
    dt: number
    people: BrainPerson[]
    activity: number
    fireOn: number
    heavySnow: boolean
    walkable: (x: number, z: number) => boolean
    rand: () => number
    emit?: (type: 'meow', index: number) => void
  },
): void
