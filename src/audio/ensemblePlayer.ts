/**
 * 거리 합주의 소리. 음원 파일 없이, 악보(world/ensemble.ts)의 음표를 코드로 소리 낸다.
 *
 * 누군가 악기 앞에서 연주하고 있으면 그 악기의 파트만 들린다. 여럿이 모이면 합주가 된다.
 * 합주 자리가 여러 곳이면 자리마다 따로 소리를 낸다(같은 시계를 쓰므로 곡과 박자는 어디서나 같다).
 * 박자는 모두가 함께 쓰는 시계에서 나오므로, 조금 앞의 음표를 미리 예약해 두는 방식으로 정확히 맞춘다.
 */
import { listCharacters } from '../world/characters'
import { ensembleTimeAt, type NoteEvent } from '../world/ensemble'
import { getSpot, STAGES, type InstrumentKind } from '../world/places'
import { worldNow } from '../world/time'

/** 이만큼(밀리초) 앞의 음표까지 미리 예약한다 */
const LOOKAHEAD_MS = 260
/** 이 거리(m) 밖에서는 합주가 들리지 않는다 */
export const ENSEMBLE_RANGE = 55

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

let noise: AudioBuffer | null = null
function noiseBuffer(ctx: AudioContext): AudioBuffer {
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  return noise
}

/** 음 하나를 예약한다: 악기마다 소리의 결이 다르다 */
function playNote(ctx: AudioContext, output: AudioNode, part: InstrumentKind, event: NoteEvent, when: number, beatSeconds: number) {
  const gain = ctx.createGain()
  gain.connect(output)
  const v = event.velocity

  if (event.kind !== 'note') {
    // 북과 방울: 걸러 낸 잡음과 낮은 '둥' 소리
    if (event.kind === 'kick') {
      const osc = ctx.createOscillator()
      osc.frequency.setValueAtTime(130, when)
      osc.frequency.exponentialRampToValueAtTime(48, when + 0.16)
      gain.gain.setValueAtTime(0.5 * v, when)
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.3)
      osc.connect(gain)
      osc.start(when)
      osc.stop(when + 0.32)
      return
    }
    const source = ctx.createBufferSource()
    source.buffer = noiseBuffer(ctx)
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = event.kind === 'shake' ? 7200 : 2100
    filter.Q.value = event.kind === 'shake' ? 3 : 0.8
    const length = event.kind === 'shake' ? 0.07 : 0.16
    gain.gain.setValueAtTime((event.kind === 'shake' ? 0.11 : 0.2) * v, when)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + length)
    source.connect(filter).connect(gain)
    source.start(when)
    source.stop(when + length + 0.02)
    return
  }

  const hz = midiToHz(event.midi)
  const held = Math.max(event.length * beatSeconds, 0.12)
  if (part === 'bells') {
    // 종: 맑은 기본음에 높은 배음을 얹고 길게 울린다
    for (const [ratio, level, decay] of [[1, 1, 1.5], [2.76, 0.3, 0.7], [5.4, 0.12, 0.3]] as const) {
      const osc = ctx.createOscillator()
      osc.frequency.value = hz * ratio
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, when)
      g.gain.linearRampToValueAtTime(0.16 * level * v, when + 0.005)
      g.gain.exponentialRampToValueAtTime(0.0001, when + decay)
      osc.connect(g).connect(gain)
      osc.start(when)
      osc.stop(when + decay + 0.05)
    }
  } else if (part === 'piano') {
    // 피아노: 부드러운 두 소리를 겹쳐, 빠르게 치고 천천히 사라지게 한다
    const decay = Math.min(held + 0.9, 2.2)
    for (const [type, detune, level] of [['triangle', 0, 0.2], ['sine', 4, 0.12]] as const) {
      const osc = ctx.createOscillator()
      osc.type = type
      osc.frequency.value = hz
      osc.detune.value = detune
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, when)
      g.gain.linearRampToValueAtTime(level * v, when + 0.008)
      g.gain.exponentialRampToValueAtTime(0.0001, when + decay)
      osc.connect(g).connect(gain)
      osc.start(when)
      osc.stop(when + decay + 0.05)
    }
  } else {
    // 기타: 밝은 소리를 뜯자마자 필터로 깎아 '통' 하는 줄 소리를 낸다
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.value = hz
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(3200, when)
    filter.frequency.exponentialRampToValueAtTime(500, when + 0.35)
    gain.gain.setValueAtTime(0, when)
    gain.gain.linearRampToValueAtTime(0.13 * v, when + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 1.1)
    osc.connect(filter).connect(gain)
    osc.start(when)
    osc.stop(when + 1.15)
  }
}

export interface EnsemblePlayer {
  /** 0.1초쯤마다 부른다. 듣는 자리(내 캐릭터)를 주면 거리에 맞춰 크기가 달라진다 */
  update(listenerX: number, listenerZ: number): void
  /** 지금 합주가 얼마나 크게 들리는지 (0~1). 배경 음악을 줄이는 데 쓴다 */
  presence(): number
}

export function createEnsemblePlayer(ctx: AudioContext, output: AudioNode): EnsemblePlayer {
  // 합주 자리마다 소리의 길을 따로 둔다: 크기 → (거리에 따른) 필터 → 출력
  const buses = STAGES.map(() => {
    const bus = ctx.createGain()
    bus.gain.value = 0
    // 멀리서 들을 때는 높은 소리가 깎여 아련하게 들린다.
    const distance = ctx.createBiquadFilter()
    distance.type = 'lowpass'
    distance.frequency.value = 16000
    bus.connect(distance).connect(output)
    return { bus, distance, active: new Set<InstrumentKind>(), volume: 0 }
  })

  /** 여기까지의 음표는 이미 예약했다 (실제 시각, 밀리초) */
  let scheduledUntilMs = 0
  let heard = 0

  return {
    update(listenerX, listenerZ) {
      // 지금 누가 어느 자리에서 어떤 악기를 연주하고 있는지
      for (const b of buses) b.active.clear()
      for (const c of listCharacters()) {
        const spot = getSpot(c.spotId)
        if (!spot?.instrument) continue
        const stage = Number(spot.hub.split('-')[1])
        buses[stage]?.active.add(spot.instrument)
      }
      heard = 0
      buses.forEach((b, s) => {
        const d = Math.hypot(listenerX - STAGES[s].x, listenerZ - STAGES[s].z)
        const near = Math.max(1 - d / ENSEMBLE_RANGE, 0)
        b.volume = b.active.size > 0 ? near * near : 0
        heard = Math.max(heard, b.volume)
        b.bus.gain.setTargetAtTime(b.volume, ctx.currentTime, 0.2)
        b.distance.frequency.setTargetAtTime(900 + 15000 * Math.pow(near, 2.5), ctx.currentTime, 0.3)
      })

      const nowMs = worldNow()
      const untilMs = nowMs + LOOKAHEAD_MS
      if (heard < 0.002) {
        scheduledUntilMs = untilMs
        return
      }
      const fromMs = Math.max(scheduledUntilMs, nowMs)
      if (untilMs <= fromMs) return
      const time = ensembleTimeAt(fromMs)
      const fromBeat = time.beat
      const toBeat = fromBeat + (untilMs - fromMs) / time.beatMs
      for (const b of buses) {
        if (b.volume < 0.002) continue
        for (const part of b.active) {
          for (const event of time.song.parts[part]) {
            if (event.beat < fromBeat || event.beat >= toBeat) continue
            const atMs = time.songStartMs + event.beat * time.beatMs
            playNote(ctx, b.bus, part, event, ctx.currentTime + Math.max(atMs - nowMs, 0) / 1000, time.beatMs / 1000)
          }
        }
      }
      scheduledUntilMs = untilMs
    },
    presence() {
      return heard
    },
  }
}
