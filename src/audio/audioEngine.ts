/**
 * 소리 엔진: 음악 재생목록, 환경음, 음량.
 *
 * 브라우저는 사용자가 무언가 누르기 전에는 소리를 내지 못하게 막는다.
 * 그래서 start()는 반드시 버튼 클릭 같은 사용자 동작 안에서 불러야 한다.
 */
import { loadSfx, playSfx, sfxSound } from './sfx'
import { createBusker, playClap, playCoin, playGlobeShake, playHandBell, playHorn, playLightTone, playPlowBeep, playSlurp } from './street'
import { BUSKER, BUSKER_HEAR_DISTANCE, SANTA } from '../world/streetNpc'
import playlist, { type Track } from 'virtual:playlist'
import { createMood, sampleMood } from '../scene/mood'
import { world } from '../world/worldState'
import { worldNow } from '../world/time'
import { getTrip } from '../world/busTrip'
import { playBikeBell, playChime, playMeow, playDeepBell, playDingDong, playFireworkBoom,
  playFireworkCrackle,
  playFireworkLaunch, playSnowStep, startBells, startBusRide,
  startSkate, startCityHum } from './ambient'
import { createEnsemblePlayer, type EnsemblePlayer } from './ensemblePlayer'
import { createSpatialSounds, type SpatialSounds } from './spatial'

export interface SoundState {
  /** 한 번이라도 소리를 시작했는지 */
  started: boolean
  /** 소리가 켜져 있는지 */
  on: boolean
  /** 음량 (0~1) */
  volume: number
  /** 지금 재생 중인 곡 번호 (곡이 없으면 -1) */
  trackIndex: number
}

const STORAGE_KEY = 'christmas-seoul-sound'

function loadVolume(): number {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    if (typeof saved.volume === 'number') return Math.min(Math.max(saved.volume, 0), 1)
  } catch {
    // 저장된 값을 읽지 못해도 기본값으로 계속한다.
  }
  return 0.6
}

let state: SoundState = {
  started: false,
  on: false,
  volume: loadVolume(),
  trackIndex: playlist.length > 0 ? 0 : -1,
}
const listeners = new Set<() => void>()
const mood = createMood()
/** 마지막으로 반영한 관리자의 곡 선택 번호 */
let appliedMusicSerial = world.getMusicSelection().serial

function setState(patch: Partial<SoundState>) {
  state = { ...state, ...patch }
  for (const fn of listeners) fn()
}

// 소리가 지나가는 길:
//   음악 ─┐
//   환경음 ┴→ 먹먹함 필터 → 전체 음량 → 스피커
let ctx: AudioContext | null = null
let master: GainNode | null = null
let muffle: BiquadFilterNode | null = null
let humVolume: GainNode | null = null
let musicElement: HTMLAudioElement | null = null
let musicGain: GainNode | null = null
/** 불꽃놀이 동안 음악을 낮추는 정도(0~1)와, 마지막으로 '펑' 소리를 잡아 둔 때 */
let musicDuck = 0
let lastBoomAt = 0
let ensemble: EnsemblePlayer | null = null
let spatial: SpatialSounds | null = null
/** 듣는 자리: 내 캐릭터의 위치와 화면이 보는 방향. 위치가 있는 소리의 크기와 좌우를 정하는 데 쓴다 */
const listener = { x: 0, z: 0, yaw: 0 }
let failedInARow = 0
/** 버스 안의 소리(엔진, 와이퍼). 타고 있지 않으면 null */
let busRide: ReturnType<typeof startBusRide> | null = null
let busRideWanted = false
/** 스케이트 소리(처음 얼음에 올라설 때 만든다) */
let skate: ReturnType<typeof startSkate> | null = null
let busker: ReturnType<typeof createBusker> | null = null
/** 악사에게 가까운 정도(0~1)와, 산타의 종을 마지막으로 울린 박자 */
let buskerNear = 0
/** 악사의 색소폰을 파일로 받았을 때: 되풀이해 트는 소리와 그 크기 */
let saxLoop: { source: AudioBufferSourceNode; gain: GainNode } | null = null
let lastBellBeat = -1

// 버스를 타고 맵을 옮길 때 화면을 새로 열어도 음악이 이어지도록, 듣던 곡과 자리를 같은 탭 안에만 적어 둔다.
const TRAVEL_KEY = 'christmas-seoul-music'
/** 버스를 타고 왔을 때: 이어서 틀 곡과 자리(초) */
let resumeAt: { trackIndex: number; time: number } | null = null
/** 버스를 타기 전에 소리가 켜져 있었는지 */
let resumeOn = false
try {
  const saved = JSON.parse(window.sessionStorage.getItem(TRAVEL_KEY) ?? 'null')
  window.sessionStorage.removeItem(TRAVEL_KEY)
  if (saved && getTrip() && Date.now() - saved.at < 3 * 60 * 1000 && Number.isInteger(saved.trackIndex) && typeof saved.time === 'number') {
    resumeAt = { trackIndex: saved.trackIndex, time: saved.time }
    resumeOn = saved.on === true
  }
} catch {
  // 저장소를 못 쓰면 첫 곡부터 다시 튼다.
}
window.addEventListener('pagehide', () => {
  if (!state.started || !musicElement) return
  try {
    window.sessionStorage.setItem(TRAVEL_KEY, JSON.stringify({ trackIndex: state.trackIndex, time: musicElement.currentTime, on: state.on, at: Date.now() }))
  } catch {
    // 위와 같다
  }
})

function trackUrl(track: Track): string {
  return `${import.meta.env.BASE_URL}audio/${encodeURIComponent(track.file)}`
}

function playTrack(index: number) {
  if (!musicElement || playlist.length === 0) return
  const i = ((index % playlist.length) + playlist.length) % playlist.length
  setState({ trackIndex: i })
  musicElement.src = trackUrl(playlist[i])
  // 버스를 타고 왔으면 듣던 자리에서 이어서 튼다.
  if (resumeAt && resumeAt.trackIndex === i) {
    const time = resumeAt.time
    const element = musicElement
    element.addEventListener('loadedmetadata', () => {
      if (time < element.duration - 1) element.currentTime = time
    }, { once: true })
  }
  resumeAt = null
  // 소리가 꺼져 있으면 곡만 바꿔 두고, 다시 켤 때 재생한다.
  if (!state.on) return
  // 재생이 막히거나 실패해도 오류로 멈추지 않는다.
  musicElement.play().catch(() => {})
}

function applyMasterVolume() {
  if (!ctx || !master) return
  master.gain.setTargetAtTime(state.on ? state.volume : 0, ctx.currentTime, 0.15)
}

/**
 * 눈이 펑펑 올 때 이 높이(Hz) 위의 소리가 깎인다. 낮출수록 더 먹먹하다.
 * 처음에는 1300이었는데 음악이 답답하게 들려서, 음악은 또렷하고 반짝이는 높은 소리만 누그러지는 값으로 올렸다.
 */
const MUFFLE_HEAVY_HZ = 4800

/** 날씨와 시간에 맞춰 소리의 느낌을 바꾼다. */
function syncWithWorld() {
  if (!ctx || !muffle || !humVolume) return
  const snow = world.getSnowAmount()
  // 눈이 펑펑 오면 높은 소리가 조금 깎여 포근하게 먹먹해진다 (18000Hz → MUFFLE_HEAVY_HZ).
  const cutoff = 18000 * Math.pow(MUFFLE_HEAVY_HZ / 18000, Math.pow(snow, 1.3))
  muffle.frequency.setTargetAtTime(cutoff, ctx.currentTime, 0.4)

  // 도시 소음의 크기는 시간대별 분위기 표를 따른다: 저녁까지는 북적이고 심야에는 고요하다.
  sampleMood(world.getCycleSeconds(), mood)
  humVolume.gain.setTargetAtTime(0.11 * mood.sound, ctx.currentTime, 1)
}

function createGraph() {
  ctx = new AudioContext()
  master = ctx.createGain()
  master.gain.value = 0
  master.connect(ctx.destination)

  muffle = ctx.createBiquadFilter()
  muffle.type = 'lowpass'
  muffle.frequency.value = 18000
  muffle.connect(master)
  // 받은 효과음 파일이 있으면 미리 받아 둔다(없으면 코드로 만든 소리를 쓴다).
  void loadSfx(ctx)

  // 음악
  musicElement = new Audio()
  musicElement.preload = 'auto'
  musicGain = ctx.createGain()
  musicGain.gain.value = 0.8
  ctx.createMediaElementSource(musicElement).connect(musicGain).connect(muffle)
  // 한 곡이 끝나면 다음 곡으로, 마지막 곡 다음에는 처음으로 돌아간다.
  musicElement.addEventListener('ended', () => playTrack(state.trackIndex + 1))
  musicElement.addEventListener('playing', () => {
    failedInARow = 0
  })
  // 파일이 깨졌거나 없으면 건너뛴다. 전부 실패하면 그만둔다.
  musicElement.addEventListener('error', () => {
    failedInARow++
    if (failedInARow < playlist.length) playTrack(state.trackIndex + 1)
  })

  // 환경음
  humVolume = startCityHum(ctx, muffle)
  startBells(ctx, muffle)

  // 거리 합주: 누군가 악기를 연주하면 그 파트가 들린다.
  ensemble = createEnsemblePlayer(ctx, muffle)
  // 위치가 있는 소리: 모닥불, 포장마차, 지나가는 버스와 차
  spatial = createSpatialSounds(ctx, muffle)
  window.setInterval(() => {
    if (!ctx || !ensemble || !musicGain) return
    ensemble.update(listener.x, listener.z)
    spatial?.update(listener)
    // 거리의 악사: 15m 안으로 들어가면 배경 음악이 서서히 줄고 색소폰이 들린다.
    if (BUSKER && muffle) {
      const distance = Math.hypot(BUSKER.x - listener.x, BUSKER.z - listener.z)
      buskerNear = state.on ? Math.min(Math.max((BUSKER_HEAR_DISTANCE - distance) / (BUSKER_HEAR_DISTANCE - 4), 0), 1) : 0
      const sax = sfxSound('buskerSax')
      if (sax) {
        // 받은 색소폰 음원: 모두의 시계에 맞춘 자리에서 시작해 되풀이한다. 가까울수록 크게.
        if (buskerNear > 0 && !saxLoop) {
          const source = ctx.createBufferSource()
          source.buffer = sax.buffer
          source.loop = true
          const gain = ctx.createGain()
          gain.gain.value = 0
          source.connect(gain).connect(muffle)
          source.start(0, (worldNow() / 1000) % sax.buffer.duration)
          saxLoop = { source, gain }
        }
        saxLoop?.gain.gain.setTargetAtTime(0.5 * sax.gain * buskerNear, ctx.currentTime, 0.5)
      } else {
        if (buskerNear > 0 && !busker) busker = createBusker(ctx, muffle)
        busker?.update(worldNow(), buskerNear)
      }
    }
    // 산타의 손종: 2.4초마다 "딸랑딸랑". 가까울수록 크게 들린다.
    if (SANTA && muffle && state.on) {
      const beat = Math.floor(worldNow() / 2400)
      const distance = Math.hypot(SANTA.x - listener.x, SANTA.z - listener.z)
      if (beat !== lastBellBeat && distance < 38) {
        const near = 1 - distance / 38
        if (!playSfx(ctx, muffle, 'handBell', near * near, sideOf(SANTA.x, SANTA.z))) playHandBell(ctx, muffle, 0.06 * near * near, sideOf(SANTA.x, SANTA.z))
      }
      lastBellBeat = beat
    }
    // 합주나 악사의 연주가 가까이 들릴 때는 배경 음악을 줄여 연주가 주인공이 되게 한다.
    musicGain.gain.setTargetAtTime(
      0.8 * (1 - 0.35 * musicDuck) * (1 - 0.8 * Math.min(ensemble.presence() * 1.6, 1)) * (1 - 0.8 * buskerNear),
      ctx.currentTime,
      0.6,
    )
  }, 100)

  syncWithWorld()
  window.setInterval(syncWithWorld, 400)
}

// 관리자가 곡을 고르면 그 곡을 튼다. 아직 소리를 시작하지 않았으면 시작할 곡만 바꿔 둔다.
world.subscribe(() => {
  const selection = world.getMusicSelection()
  if (selection.serial === appliedMusicSerial || playlist.length === 0) return
  appliedMusicSerial = selection.serial
  if (state.started) playTrack(selection.trackIndex)
  else setState({ trackIndex: ((selection.trackIndex % playlist.length) + playlist.length) % playlist.length })
})

/** (x, z)가 화면의 왼쪽(-0.8)~오른쪽(0.8) 어디에서 들리는지 */
function sideOf(x: number, z: number): number {
  const dx = x - listener.x
  const dz = z - listener.z
  const distance = Math.hypot(dx, dz)
  if (distance < 0.5) return 0
  return Math.max(-0.8, Math.min(0.8, (-dx * Math.cos(listener.yaw) + dz * Math.sin(listener.yaw)) / distance))
}

export const audioEngine = {
  /** 재생목록 (public/audio 폴더에서 자동으로 만들어진다) */
  playlist,

  getState(): SoundState {
    return state
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },

  /** 소리를 처음 시작한다. 사용자 동작(클릭) 안에서 불러야 한다. */
  start() {
    if (state.started) {
      // 화면을 새로 연 직후처럼 브라우저가 소리를 막아 두었을 수 있다: 사용자가 무언가 누른 지금 다시 튼다.
      if (state.on && ctx?.state === 'suspended') {
        void ctx.resume()
        if (musicElement?.src && musicElement.paused) musicElement.play().catch(() => {})
      }
      return
    }
    try {
      createGraph()
    } catch {
      // 소리를 쓸 수 없는 환경이면 조용히 포기한다.
      return
    }
    setState({ started: true, on: true })
    applyMasterVolume()
    playTrack(resumeAt ? resumeAt.trackIndex : state.trackIndex)
    if (busRideWanted) this.setBusRide(true)
  },

  /**
   * 버스를 타고 온 화면에서, 타기 전에 소리가 켜져 있었으면 누르지 않아도 바로 이어서 튼다.
   * 브라우저가 막으면(사용자가 아직 아무것도 누르지 않았다고 보면) 처음 누르는 순간에 이어진다.
   */
  resumeAfterTravel() {
    if (resumeOn && !state.started) this.start()
  },

  /** 버스 안의 소리(엔진, 와이퍼)를 켜거나 끈다 */
  setBusRide(on: boolean) {
    busRideWanted = on
    if (on && !busRide && ctx && muffle) busRide = startBusRide(ctx, muffle)
    if (!on && busRide) {
      busRide.stop()
      busRide = null
    }
  },

  /** 스케이트의 빠르기(0~1)를 알린다: 얼음을 긁는 소리가 따라 커진다. 0이면 조용하다 */
  setSkate(speed: number) {
    if (!ctx || !muffle) return
    if (!skate) {
      if (speed <= 0) return
      skate = startSkate(ctx, muffle)
    }
    skate.setSpeed(state.on ? speed : 0)
  },

  /** 버스의 빠르기(0~1)를 알린다: 엔진 소리가 따라 바뀐다 */
  setBusSpeed(speed: number) {
    busRide?.setSpeed(speed)
  },

  /** 버스 도착 안내음 '띵동'. (x, z)의 정류장에서 울린다: 멀수록 작게 */
  busChime(x: number, z: number) {
    if (!ctx || !muffle || !state.on) return
    const near = Math.max(1 - Math.hypot(x - listener.x, z - listener.z) / 40, 0)
    if (near > 0 && !playSfx(ctx, muffle, 'dingDong', near)) playDingDong(ctx, muffle, 0.11 * near)
  },

  /** 버스 안에서 듣는 안내음(내릴 때) */
  dingDong() {
    if (!ctx || !muffle || !state.on) return
    if (!playSfx(ctx, muffle, 'dingDong', 0.75)) playDingDong(ctx, muffle, 0.08)
  },

  /** 소리를 켜거나 끈다. */
  setOn(on: boolean) {
    if (!state.started) {
      if (on) this.start()
      return
    }
    setState({ on })
    applyMasterVolume()
    if (on) {
      void ctx?.resume()
      if (musicElement?.src) musicElement.play().catch(() => {})
    } else {
      musicElement?.pause()
    }
  },

  /** 음량을 바꾼다 (0~1). */
  setVolume(volume: number) {
    const v = Math.min(Math.max(volume, 0), 1)
    setState({ volume: v })
    applyMasterVolume()
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ volume: v }))
    } catch {
      // 저장하지 못해도 이번 접속에서는 그대로 동작한다.
    }
  },

  /** 눈 밟는 소리를 한 번 낸다. 소리가 꺼져 있으면 아무 일도 하지 않는다. */
  footstep() {
    if (!ctx || !muffle || !state.on) return
    playSnowStep(ctx, muffle)
  },

  /** 듣는 자리(내 캐릭터의 위치와 카메라의 방향)를 알린다. 매 프레임 불러도 된다. */
  setListener(x: number, z: number, yaw: number) {
    listener.x = x
    listener.z = z
    listener.yaw = yaw
  },

  /** 자전거 벨. (x, z)에서 울린다: 멀수록 작게, 화면이 보는 방향을 기준으로 왼쪽·오른쪽에서 들린다 */
  bikeBell(x: number, z: number) {
    if (!ctx || !muffle || !state.on) return
    const dx = x - listener.x
    const dz = z - listener.z
    const distance = Math.hypot(dx, dz)
    const near = Math.max(1 - distance / 45, 0)
    if (near <= 0) return
    // 화면의 오른쪽 방향(카메라는 yaw 쪽에 있고, 화면은 그 반대쪽을 본다)
    const side = distance < 0.5 ? 0 : (-dx * Math.cos(listener.yaw) + dz * Math.sin(listener.yaw)) / distance
    const pan = Math.max(-0.8, Math.min(0.8, side))
    if (!playSfx(ctx, muffle, 'bikeBell', near * near, pan)) playBikeBell(ctx, muffle, 0.09 * near * near, pan)
  },

  /** 동전 소리(모금 냄비)와 박수 소리. 내가 했을 때만 낸다 */
  coin() {
    if (ctx && muffle && state.on && !playSfx(ctx, muffle, 'coin')) playCoin(ctx, muffle)
  },
  clap() {
    if (ctx && muffle && state.on && !playSfx(ctx, muffle, 'clap')) playClap(ctx, muffle)
  },
  /** 라면을 먹는 소리. 내가 먹을 때만 낸다 */
  slurp() {
    if (ctx && muffle && state.on && !playSfx(ctx, muffle, 'slurp')) playSlurp(ctx, muffle)
  },

  /** 제설차의 "삐-" 소리와 경적. (x, z)에서 난다 */
  plowBeep(x: number, z: number) {
    if (!ctx || !muffle || !state.on) return
    const near = Math.max(1 - Math.hypot(x - listener.x, z - listener.z) / 55, 0)
    if (near > 0 && !playSfx(ctx, muffle, 'plowBeep', near * near, sideOf(x, z))) playPlowBeep(ctx, muffle, 0.035 * near * near, sideOf(x, z))
  },
  /** 빛 조형물에 다가갔을 때의 맑은 소리 */
  lightTone(step: number, x: number, z: number) {
    if (!ctx || !muffle || !state.on) return
    // 파일로 받았을 때는 조형물마다 빠르기(음 높이)를 조금씩 달리한다.
    const rate = [1, 1.122, 1.26, 1.498, 1.682, 2][((step % 6) + 6) % 6]
    if (!playSfx(ctx, muffle, 'lightTone', 1, sideOf(x, z), 0, rate)) playLightTone(ctx, muffle, step, 0.05, sideOf(x, z))
  },
  /** 스노우볼을 흔드는 소리 */
  globeShake() {
    if (!ctx || !muffle || !state.on) return
    if (!playSfx(ctx, muffle, 'globeShake')) playGlobeShake(ctx, muffle)
  },
  horn(x: number, z: number) {
    if (!ctx || !muffle || !state.on) return
    const near = Math.max(1 - Math.hypot(x - listener.x, z - listener.z) / 70, 0)
    if (near > 0 && !playSfx(ctx, muffle, 'horn', near, sideOf(x, z))) playHorn(ctx, muffle, 0.09 * near, sideOf(x, z))
  },

  /** 고양이 울음. (x, z)에서 난다: 멀수록 작게 */
  meow(x: number, z: number) {
    if (!ctx || !muffle || !state.on) return
    const dx = x - listener.x
    const dz = z - listener.z
    const distance = Math.hypot(dx, dz)
    const near = Math.max(1 - distance / 22, 0)
    if (near <= 0) return
    const side = distance < 0.5 ? 0 : (-dx * Math.cos(listener.yaw) + dz * Math.sin(listener.yaw)) / distance
    const pan = Math.max(-0.8, Math.min(0.8, side))
    if (!playSfx(ctx, muffle, 'meow', near * near, pan)) playMeow(ctx, muffle, 0.075 * near * near, pan)
  },

  /** 작고 맑은 종소리 (트리에 불이 켜질 때) */
  chime() {
    if (!ctx || !muffle || !state.on) return
    if (!playSfx(ctx, muffle, 'chime')) playChime(ctx, muffle)
  },

  /** 불꽃이 터지는 소리 */
  fireworkBoom(size: number, delay = 0.3, loudness = 1) {
    if (!ctx || !muffle || !state.on) return
    // 연달아 터질 때 소리가 한꺼번에 몰리지 않게, 아주 가까운 때의 것은 건너뛴다
    const at = ctx.currentTime + delay
    if (at - lastBoomAt < 0.11 && size < 0.9) return
    lastBoomAt = at
    if (!playSfx(ctx, muffle, 'fireworkBoom', Math.min(size, 1.4) * loudness, 0, delay)) playFireworkBoom(ctx, muffle, size, delay, loudness)
  },

  /** 불꽃을 쏘아 올리는 소리와 지글거리는 소리 (delay초 뒤에 들린다: 멀수록 늦다) */
  fireworkLaunch(delay: number, loudness: number) {
    if (!ctx || !muffle || !state.on) return
    if (!playSfx(ctx, muffle, 'fireworkLaunch', loudness, 0, delay)) playFireworkLaunch(ctx, muffle, delay, loudness)
  },
  fireworkCrackle(delay: number, loudness: number, seconds: number) {
    if (!ctx || !muffle || !state.on) return
    if (!playSfx(ctx, muffle, 'fireworkCrackle', loudness, 0, delay)) playFireworkCrackle(ctx, muffle, delay, loudness, seconds)
  },

  /** 불꽃놀이 동안 배경음악을 살짝 낮춘다 (0 = 평소, 1 = 낮춤) */
  setMusicDuck(amount: number) {
    if (musicDuck === amount) return
    musicDuck = amount
    if (ctx && musicGain) musicGain.gain.setTargetAtTime(0.8 * (1 - 0.35 * musicDuck), ctx.currentTime, 1.2)
  },

  /** 낮고 긴 종소리 (자정) */
  deepBell() {
    if (!ctx || !muffle || !state.on) return
    if (!playSfx(ctx, muffle, 'deepBell')) playDeepBell(ctx, muffle)
  },

}
