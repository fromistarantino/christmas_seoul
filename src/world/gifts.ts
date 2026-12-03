/**
 * 월드 상태의 일부: 선물 상자와 편지.
 * 상자를 열면 뚜껑이 잠깐 열렸다 닫히고(다른 사람에게도 보인다), 연 사람의 화면에만 편지가 한 장 펼쳐진다.
 * 받은 편지는 어디에도 저장하지 않는다. 몇 개를 열었는지도 세지 않는다.
 */
import { registerInteractables } from './interact'
import { LETTERS } from './letters'
import { GIFT_BOXES } from './places'

/** 상자의 뚜껑이 열려 있는 시간(초) */
export const GIFT_OPEN_SECONDS = 4.5
/** 방금 본 편지 몇 장은 바로 다시 나오지 않는다 */
const AVOID_RECENT = 8

/** 상자마다: 마지막으로 열린 시각(세계의 시각, ms) */
const openedAt: number[] = GIFT_BOXES.map(() => -Infinity)
/** 지금 펼쳐져 있는 편지. serial은 새 편지가 나올 때마다 늘어난다 */
let letter: { text: string; serial: number } | null = null
let serial = 0
const recent: number[] = []
const listeners = new Set<() => void>()

registerInteractables(
  GIFT_BOXES.map((box, index) => ({
    id: `gift-${index}`,
    kind: 'gift' as const,
    x: box.x,
    z: box.z,
    reach: 2.3,
    label: '선물 상자 열기',
    index,
  })),
)

/** 상자가 열렸다고 적는다 (내가 열었을 때와, 다른 사람이 열었다고 전해 받았을 때). */
export function markGiftOpened(index: number, nowMs: number) {
  if (index >= 0 && index < openedAt.length) openedAt[index] = nowMs
}

/** 상자가 마지막으로 열린 시각 */
export function giftOpenedAt(index: number): number {
  return openedAt[index] ?? -Infinity
}

/** 편지를 한 장 뽑아 펼친다. 방금 본 편지들은 피한다. */
export function drawLetter() {
  let pick = Math.floor(Math.random() * LETTERS.length)
  for (let tries = 0; tries < 20 && recent.includes(pick); tries++) pick = Math.floor(Math.random() * LETTERS.length)
  recent.push(pick)
  if (recent.length > Math.min(AVOID_RECENT, LETTERS.length - 1)) recent.shift()
  letter = { text: LETTERS[pick], serial: ++serial }
  for (const fn of listeners) fn()
}

export function getLetter(): { text: string; serial: number } | null {
  return letter
}

export function closeLetter() {
  if (!letter) return
  letter = null
  for (const fn of listeners) fn()
}

export function subscribeLetter(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
