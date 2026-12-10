/**
 * 위치가 있는 소리: 모닥불 타는 소리, 포장마차의 지글거림, 지나가는 버스와 차.
 * 음원 파일 없이 잡음을 걸러서 만든다.
 *
 * 가까이 가면 커지고 멀어지면 작아지며, 먼 소리는 높은 음이 깎여 아련하게 들린다.
 * 화면이 보는 방향을 기준으로 왼쪽·오른쪽 스피커에 나뉘어 들린다.
 */
import { createMood, sampleMood } from '../scene/mood'
import { ACTIVE_MAP } from '../maps'
import { BANPO_FOUNTAIN, FOUNTAIN_MAP, nearestFountainPoint } from '../world/fountain'
import { BONFIRES, STALL_GROUPS, STOVES } from '../world/places'
import { world } from '../world/worldState'
import { movingSounds } from './soundField'

export interface Listener {
  x: number
  z: number
  /** 카메라가 캐릭터 둘레의 어느 쪽에 있는지(라디안). 화면은 그 반대쪽을 본다 */
  yaw: number
}

/** 소리가 나는 길 하나: 원음 → (거리에 따른) 필터 → 크기 → 좌우 → 출력 */
interface Voice {
  gain: GainNode
  filter: BiquadFilterNode
  pan: StereoPannerNode
}

function createVoice(ctx: AudioContext, source: AudioNode, output: AudioNode): Voice {
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 12000
  const gain = ctx.createGain()
  gain.gain.value = 0
  const pan = ctx.createStereoPanner()
  source.connect(filter).connect(gain).connect(pan).connect(output)
  return { gain, filter, pan }
}

/** 듣는 자리에서 본 소리의 크기와 방향을 voice에 반영한다. */
function place(ctx: AudioContext, voice: Voice, listener: Listener, x: number, z: number, level: number, range: number) {
  const dx = x - listener.x
  const dz = z - listener.z
  const distance = Math.hypot(dx, dz)
  const near = Math.max(1 - distance / range, 0)
  voice.gain.gain.setTargetAtTime(level * near * near, ctx.currentTime, 0.12)
  // 먼 소리는 높은 음이 깎인다.
  voice.filter.frequency.setTargetAtTime(500 + 11000 * Math.pow(near, 1.8), ctx.currentTime, 0.15)
  // 화면의 오른쪽 방향: 카메라가 보는 방향(-sin, -cos)을 시계 방향으로 90도 돌린 것
  const rightX = Math.cos(listener.yaw)
  const rightZ = -Math.sin(listener.yaw)
  const side = distance > 0.5 ? (dx * rightX + dz * rightZ) / distance : 0
  voice.pan.pan.setTargetAtTime(Math.max(Math.min(side * 0.8, 1), -1), ctx.currentTime, 0.12)
}

/** 반복해서 트는 잡음 조각을 만든다. fill이 표본 하나하나의 값을 정한다 */
function loopBuffer(ctx: AudioContext, seconds: number, fill: (i: number, n: number) => number): AudioBufferSourceNode {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = fill(i, data.length)
  // 이음매가 튀지 않게 끝을 처음으로 부드럽게 잇는다.
  const fade = Math.floor(ctx.sampleRate * 0.3)
  for (let i = 0; i < fade; i++) {
    const f = i / fade
    data[i] = data[i] * f + data[data.length - fade + i] * (1 - f)
  }
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.loopEnd = seconds - 0.3
  source.start()
  return source
}

/** 여러 자리 가운데 듣는 사람에게 가장 가까운 것. 같은 소리가 나는 거점이 여러 곳이라, 가까운 한 곳의 소리만 낸다 */
function nearestOf<T extends { x: number; z: number }>(places: T[], listener: Listener): T {
  let best = places[0]
  let bestDistance = Infinity
  for (const place of places) {
    const d = Math.hypot(place.x - listener.x, place.z - listener.z)
    if (d < bestDistance) {
      bestDistance = d
      best = place
    }
  }
  return best
}

export interface SpatialSounds {
  /** 0.1초쯤마다 부른다 */
  update(listener: Listener): void
}

export function createSpatialSounds(ctx: AudioContext, output: AudioNode): SpatialSounds {
  // 장작 타는 소리: 낮게 깔리는 불길 소리 위에 '탁, 타닥' 하는 튀는 소리가 드문드문 얹힌다.
  let roar = 0
  const crackle = () =>
    loopBuffer(ctx, 7, () => {
      roar = (roar + 0.03 * (Math.random() * 2 - 1)) / 1.03
      const pop = Math.random() < 0.0009 ? (Math.random() * 2 - 1) * 2.4 : 0
      return roar * 1.6 + pop + (Math.random() * 2 - 1) * 0.015
    })
  // 지글거리는 소리: 높은 잡음이 잘게 떨린다.
  const sizzle = loopBuffer(ctx, 5, (i) => (Math.random() * 2 - 1) * (0.55 + 0.45 * Math.sin(i * 0.004) * Math.sin(i * 0.00071)))
  const sizzleHigh = ctx.createBiquadFilter()
  sizzleHigh.type = 'highpass'
  sizzleHigh.frequency.value = 3200
  sizzle.connect(sizzleHigh)
  // 차가 지나가는 소리: 낮은 엔진 소리와 눈길을 구르는 바퀴 소리
  let rumble = 0
  const engine = () =>
    loopBuffer(ctx, 6, () => {
      rumble = (rumble + 0.025 * (Math.random() * 2 - 1)) / 1.025
      return rumble * 3 + (Math.random() * 2 - 1) * 0.05
    })

  const bonfire = createVoice(ctx, crackle(), output)
  const stove = createVoice(ctx, crackle(), output)
  const stalls = createVoice(ctx, sizzleHigh, output)
  // 가장 가까운 차 두 대의 소리만 낸다.
  const vehicles = [createVoice(ctx, engine(), output), createVoice(ctx, engine(), output)]

  // 무지개분수의 물소리: 쏟아지는 물의 '쏴' 하는 소리(가운데 음역의 잡음). 분수가 있는 맵에서만 만든다.
  let fountain: Voice | null = null
  if (ACTIVE_MAP.id === FOUNTAIN_MAP) {
    const rush = loopBuffer(ctx, 6, () => Math.random() * 2 - 1)
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 1100
    band.Q.value = 0.4
    rush.connect(band)
    fountain = createVoice(ctx, band, output)
  }
  const fountainPoint = { x: 0, z: 0 }

  const mood = createMood()

  return {
    update(listener) {
      sampleMood(world.getCycleSeconds(), mood)
      if (fountain) {
        // 물줄기가 강에 닿는 줄에서 가장 가까운 곳에서 소리가 난다. 가까이 가면 커진다.
        const level = world.getFountainLevel()
        if (level > 0.001) {
          nearestFountainPoint(BANPO_FOUNTAIN, listener.x, listener.z, fountainPoint)
          place(ctx, fountain, listener, fountainPoint.x, fountainPoint.z, 0.34 * level, 190)
        } else {
          fountain.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.3)
        }
      }
      const fire = nearestOf(BONFIRES, listener)
      place(ctx, bonfire, listener, fire.x, fire.z, 0.5, 24)
      // 난로와 포장마차는 영업을 쉬는 심야에 조용해진다.
      const nearStove = nearestOf(STOVES, listener)
      place(ctx, stove, listener, nearStove.x, nearStove.z, 0.26 * (0.3 + 0.7 * mood.stall), 14)
      const nearStalls = nearestOf(STALL_GROUPS, listener)
      place(ctx, stalls, listener, nearStalls.x, nearStalls.z, 0.07 * mood.stall, 20)

      // 지나가는 차: 듣는 자리에서 가장 가까운 둘을 골라 소리를 붙인다.
      const nearest: { x: number; z: number; level: number; d: number }[] = []
      for (const sound of movingSounds()) {
        if (sound.level <= 0) continue
        const d = Math.hypot(sound.x - listener.x, sound.z - listener.z)
        if (d > 80) continue
        nearest.push({ ...sound, d })
      }
      nearest.sort((a, b) => a.d - b.d)
      vehicles.forEach((voice, i) => {
        const sound = nearest[i]
        if (sound) place(ctx, voice, listener, sound.x, sound.z, 0.42 * sound.level, 80)
        else voice.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.3)
      })
    },
  }
}
