/**
 * 거리 합주의 악보와 박자.
 *
 * 곡은 저작권이 끝난 옛 캐럴 세 곡이다(징글벨 1857, 고요한 밤 1818, Deck the Halls 전래 곡).
 * 음원 파일 없이 음표를 적어 두고, 소리는 audio/ensemblePlayer.ts가 코드로 만든다.
 *
 * 박자는 모두가 함께 쓰는 시계(실제 시각)에서 나온다. 그래서 누가 언제 악기 앞에 서든
 * 같은 곡의 같은 마디에 들어가게 되고, 동시 접속에서도 서로의 연주가 어긋나지 않는다.
 */
import type { InstrumentKind } from './places'

/** 소리 하나: 몇 번째 박에, 어떤 소리를, 얼마나 길고 세게 */
export interface NoteEvent {
  beat: number
  /** note: 음 높이가 있는 소리, kick: 큰북, brush: 작은북, shake: 방울 */
  kind: 'note' | 'kick' | 'brush' | 'shake'
  /** 음 높이 (MIDI 번호, 가온 도 = 60) */
  midi: number
  /** 길이(박)와 세기(0~1) */
  length: number
  velocity: number
}

export interface Song {
  title: string
  /** 1분에 몇 박인지 */
  bpm: number
  /** 한 마디가 몇 박인지 */
  meter: number
  /** 곡 전체의 박 수 */
  beats: number
  parts: Record<InstrumentKind, NoteEvent[]>
}

// 음 이름 → MIDI 번호
const N: Record<string, number> = { B3: 59, C4: 60, D4: 62, E4: 64, F4: 65, 'F#4': 66, G4: 67, A4: 69, B4: 71, C5: 72, D5: 74, E5: 76, F5: 77 }
/** 화음의 밑음 (가온 도 아래 옥타브) */
const CHORD_ROOT: Record<string, number> = { C: 48, D: 50, Dm: 50, F: 53, G: 55, Am: 57 }
const MINOR = new Set(['Dm', 'Am'])

/** "E4 1, G4 1.5" 같은 글을 [음, 길이] 목록으로 바꾼다 */
function melody(text: string): [number, number][] {
  return text
    .split(/[,|]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [name, length] = part.split(/\s+/)
      return [N[name], Number(length)]
    })
}

function buildSong(title: string, bpm: number, meter: number, melodyText: string, chords: string[]): Song {
  const notes = melody(melodyText)
  const parts: Record<InstrumentKind, NoteEvent[]> = { piano: [], guitar: [], bells: [], drum: [] }
  // 가락: 종은 한 옥타브 위에서 또렷하게, 피아노는 제 높이에서 부드럽게 함께 친다.
  let beat = 0
  for (const [midi, length] of notes) {
    parts.bells.push({ beat, kind: 'note', midi: midi + 12, length, velocity: 0.9 })
    parts.piano.push({ beat, kind: 'note', midi, length, velocity: 0.55 })
    beat += length
  }
  const beats = chords.length * meter
  chords.forEach((chord, bar) => {
    const start = bar * meter
    const root = CHORD_ROOT[chord]
    const third = root + (MINOR.has(chord) ? 3 : 4)
    const fifth = root + 7
    // 피아노 왼손: 밑음을 깔고 화음을 펼쳐 친다.
    parts.piano.push({ beat: start, kind: 'note', midi: root - 12, length: meter, velocity: 0.5 })
    const arpeggio = meter === 3 ? [root, third + 12, fifth] : [root, fifth, third + 12, fifth]
    arpeggio.forEach((midi, i) => parts.piano.push({ beat: start + i, kind: 'note', midi, length: 1, velocity: 0.34 }))
    // 기타: 첫 박에 밑음, 나머지 박에 화음을 가볍게 쓸어 친다.
    for (let i = 0; i < meter; i++) {
      const strum = meter === 3 ? i > 0 : i % 2 === 1
      if (!strum) {
        parts.guitar.push({ beat: start + i, kind: 'note', midi: root, length: 1, velocity: 0.75 })
      } else {
        ;[root + 12, third + 12, fifth + 12].forEach((midi, k) =>
          parts.guitar.push({ beat: start + i + k * 0.03, kind: 'note', midi, length: 0.9, velocity: 0.5 }),
        )
      }
    }
    // 북: 큰북과 작은북이 번갈아 치고, 썰매 방울이 잘게 흔들린다.
    for (let i = 0; i < meter; i++) {
      const strong = meter === 3 ? i === 0 : i % 2 === 0
      parts.drum.push({ beat: start + i, kind: strong ? 'kick' : 'brush', midi: 0, length: 0.2, velocity: strong ? 0.9 : 0.6 })
      parts.drum.push({ beat: start + i, kind: 'shake', midi: 0, length: 0.1, velocity: 0.5 })
      if (meter === 4) parts.drum.push({ beat: start + i + 0.5, kind: 'shake', midi: 0, length: 0.1, velocity: 0.3 })
    }
  })
  return { title, bpm, meter, beats, parts }
}

export const SONGS: Song[] = [
  buildSong(
    '징글벨',
    112,
    4,
    `E4 1, E4 1, E4 2 | E4 1, E4 1, E4 2 | E4 1, G4 1, C4 1.5, D4 0.5 | E4 4 |
     F4 1, F4 1, F4 1.5, F4 0.5 | F4 1, E4 1, E4 1, E4 0.5, E4 0.5 | E4 1, D4 1, D4 1, E4 1 | D4 2, G4 2 |
     E4 1, E4 1, E4 2 | E4 1, E4 1, E4 2 | E4 1, G4 1, C4 1.5, D4 0.5 | E4 4 |
     F4 1, F4 1, F4 1.5, F4 0.5 | F4 1, E4 1, E4 1, E4 0.5, E4 0.5 | G4 1, G4 1, F4 1, D4 1 | C4 4`,
    ['C', 'C', 'C', 'C', 'F', 'C', 'Dm', 'G', 'C', 'C', 'C', 'C', 'F', 'C', 'G', 'C'],
  ),
  buildSong(
    '고요한 밤',
    84,
    3,
    `G4 1.5, A4 0.5, G4 1 | E4 3 | G4 1.5, A4 0.5, G4 1 | E4 3 | D5 2, D5 1 | B4 3 | C5 2, C5 1 | G4 3 |
     A4 2, A4 1 | C5 1.5, B4 0.5, A4 1 | G4 1.5, A4 0.5, G4 1 | E4 3 | A4 2, A4 1 | C5 1.5, B4 0.5, A4 1 | G4 1.5, A4 0.5, G4 1 | E4 3 |
     D5 2, D5 1 | F5 1.5, D5 0.5, B4 1 | C5 3 | E5 3 | C5 1.5, G4 0.5, E4 1 | G4 1.5, F4 0.5, D4 1 | C4 3 | C4 3`,
    ['C', 'C', 'C', 'C', 'G', 'G', 'C', 'C', 'F', 'F', 'C', 'C', 'F', 'F', 'C', 'C', 'G', 'G', 'C', 'C', 'C', 'G', 'C', 'C'],
  ),
  buildSong(
    'Deck the Halls',
    120,
    4,
    `G4 1.5, F4 0.5, E4 1, D4 1 | C4 1, D4 1, E4 1, C4 1 | D4 0.5, E4 0.5, F4 0.5, D4 0.5, E4 1.5, D4 0.5 | C4 1, B3 1, C4 2 |
     G4 1.5, F4 0.5, E4 1, D4 1 | C4 1, D4 1, E4 1, C4 1 | D4 0.5, E4 0.5, F4 0.5, D4 0.5, E4 1.5, D4 0.5 | C4 1, B3 1, C4 2 |
     D4 1.5, E4 0.5, F4 1, D4 1 | E4 1.5, F4 0.5, G4 1, D4 1 | E4 0.5, F#4 0.5, G4 1, A4 0.5, B4 0.5, C5 1 | B4 1, A4 1, G4 2 |
     G4 1.5, F4 0.5, E4 1, D4 1 | C4 1, D4 1, E4 1, C4 1 | A4 0.5, A4 0.5, A4 0.5, A4 0.5, G4 1.5, F4 0.5 | E4 1, D4 1, C4 2`,
    ['C', 'C', 'G', 'C', 'C', 'C', 'G', 'C', 'G', 'C', 'D', 'G', 'C', 'C', 'F', 'C'],
  ),
]

/** 곡과 곡 사이에 쉬는 박 수 */
const REST_BEATS = 4

interface Slot {
  song: Song
  startMs: number
  lengthMs: number
  beatMs: number
}

// 세 곡이 차례로 이어지는 시간표. 실제 시각을 이 길이로 나눈 나머지로 '지금 어느 곡의 몇 번째 박인지'를 안다.
const SLOTS: Slot[] = []
let totalMs = 0
for (const song of SONGS) {
  const beatMs = 60000 / song.bpm
  const lengthMs = (song.beats + REST_BEATS) * beatMs
  SLOTS.push({ song, startMs: totalMs, lengthMs, beatMs })
  totalMs += lengthMs
}

export interface EnsembleTime {
  song: Song
  /** 곡 안에서 지금 몇 번째 박인지 (소수). 곡의 박 수를 넘으면 쉬는 중이다 */
  beat: number
  /** 한 박의 길이(밀리초) */
  beatMs: number
  /** 이 곡이 시작한 실제 시각(밀리초) */
  songStartMs: number
}

/** 지금 어느 곡의 몇 번째 박인지. 모두가 같은 시계를 쓰므로 모두에게 같은 답이 나온다. */
export function ensembleTimeAt(nowMs: number): EnsembleTime {
  const position = ((nowMs % totalMs) + totalMs) % totalMs
  const slot = SLOTS.find((s) => position < s.startMs + s.lengthMs) ?? SLOTS[0]
  return {
    song: slot.song,
    beat: (position - slot.startMs) / slot.beatMs,
    beatMs: slot.beatMs,
    songStartMs: nowMs - (position - slot.startMs),
  }
}
