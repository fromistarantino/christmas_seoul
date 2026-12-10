/**
 * 거리의 소리: 악사의 색소폰, 산타의 손종, 동전, 박수, 제설차의 삐삐 소리와 경적.
 * 전부 음원 파일 없이 코드로 만든 임시 소리다(받은 음원이 생기면 바꾼다).
 */

/** 색소폰 가락: "고요한 밤"(1818년 곡. 저작권이 끝났다). [음 높이(미디 번호), 길이(박)] */
const TUNE: [number, number][] = [
  [67, 1.5], [69, 0.5], [67, 1], [64, 3],
  [67, 1.5], [69, 0.5], [67, 1], [64, 3],
  [74, 2], [74, 1], [71, 3],
  [72, 2], [72, 1], [67, 3],
  [69, 2], [69, 1], [72, 1.5], [71, 0.5], [69, 1],
  [67, 1.5], [69, 0.5], [67, 1], [64, 3],
  [69, 2], [69, 1], [72, 1.5], [71, 0.5], [69, 1],
  [67, 1.5], [69, 0.5], [67, 1], [64, 3],
  [74, 2], [74, 1], [77, 1.5], [74, 0.5], [71, 1],
  [72, 3], [76, 3],
  [72, 1.5], [67, 0.5], [64, 1], [67, 1.5], [65, 0.5], [62, 1],
  [60, 6],
  // 한 번 불고 잠깐 쉰다
  [0, 6],
]
/** 한 박의 길이(초)와, 테너 색소폰의 음역으로 내리는 정도(반음) */
const BEAT = 0.66
const TRANSPOSE = -7
const STARTS: number[] = []
let total = 0
for (const [, beats] of TUNE) {
  STARTS.push(total)
  total += beats * BEAT
}

/**
 * 악사의 색소폰. 가락의 어디를 불고 있는지는 모두가 같이 쓰는 시계에서 정하므로, 같은 순간에 같은 음이 들린다.
 * update를 자주(0.1초마다) 부르면 곧 불 음을 미리 예약한다.
 */
export function createBusker(ctx: AudioContext, output: AudioNode): { update(nowMs: number, near: number): void } {
  const volume = ctx.createGain()
  volume.gain.value = 0
  const body = ctx.createBiquadFilter()
  body.type = 'lowpass'
  body.frequency.value = 1500
  body.Q.value = 1.2
  body.connect(volume).connect(output)
  let lastKey = ''

  function play(midi: number, when: number, seconds: number) {
    const frequency = 440 * Math.pow(2, (midi + TRANSPOSE - 69) / 12)
    const gain = ctx.createGain()
    const hold = Math.max(seconds - 0.08, 0.1)
    gain.gain.setValueAtTime(0, when)
    gain.gain.linearRampToValueAtTime(1, when + 0.07)
    gain.gain.setValueAtTime(0.85, when + hold * 0.6)
    gain.gain.linearRampToValueAtTime(0, when + hold)
    gain.connect(body)
    // 떨림: 음이 자리를 잡은 뒤에 서서히 깊어진다
    const vibrato = ctx.createOscillator()
    vibrato.frequency.value = 5.2
    const depth = ctx.createGain()
    depth.gain.setValueAtTime(0, when)
    depth.gain.linearRampToValueAtTime(frequency * 0.012, when + Math.min(0.5, hold))
    vibrato.connect(depth)
    for (const [type, level] of [['sawtooth', 0.55], ['square', 0.22]] as const) {
      const osc = ctx.createOscillator()
      osc.type = type
      osc.frequency.value = frequency
      depth.connect(osc.frequency)
      const part = ctx.createGain()
      part.gain.value = level
      osc.connect(part).connect(gain)
      osc.start(when)
      osc.stop(when + hold + 0.05)
    }
    vibrato.start(when)
    vibrato.stop(when + hold + 0.05)
  }

  return {
    update(nowMs, near) {
      volume.gain.setTargetAtTime(0.085 * near, ctx.currentTime, 0.5)
      if (near <= 0.01) return
      const at = (nowMs / 1000) % total
      const lap = Math.floor(nowMs / 1000 / total)
      // 앞으로 0.25초 안에 시작하는 음을 예약한다.
      for (let i = 0; i < TUNE.length; i++) {
        const wait = STARTS[i] - at
        if (wait < 0 || wait >= 0.25 || TUNE[i][0] === 0) continue
        const key = `${lap}:${i}`
        if (key === lastKey) continue
        lastKey = key
        play(TUNE[i][0], ctx.currentTime + wait, TUNE[i][1] * BEAT)
      }
    },
  }
}

function panned(ctx: AudioContext, output: AudioNode, pan: number, seconds: number): AudioNode {
  const panner = ctx.createStereoPanner()
  panner.pan.value = pan
  panner.connect(output)
  window.setTimeout(() => panner.disconnect(), seconds * 1000 + 300)
  return panner
}

/** 산타의 손종: "딸랑딸랑" 두 번씩 두 번 */
export function playHandBell(ctx: AudioContext, output: AudioNode, loudness: number, pan: number) {
  const out = panned(ctx, output, pan, 1.6)
  ;[0, 0.14, 0.5, 0.64].forEach((offset, i) => {
    const when = ctx.currentTime + 0.02 + offset
    for (const [frequency, level, decay] of [[1760, 1, 0.5], [2640, 0.55, 0.32], [4180, 0.3, 0.2]] as const) {
      const osc = ctx.createOscillator()
      osc.frequency.value = frequency * (1 + (i % 2) * 0.006)
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0, when)
      gain.gain.linearRampToValueAtTime(level * loudness, when + 0.004)
      gain.gain.exponentialRampToValueAtTime(0.0001, when + decay)
      osc.connect(gain).connect(out)
      osc.start(when)
      osc.stop(when + decay + 0.05)
    }
  })
}

/** 동전이 냄비에 떨어지는 소리 */
export function playCoin(ctx: AudioContext, output: AudioNode, loudness = 0.07) {
  ;[0, 0.09, 0.15].forEach((offset, i) => {
    const when = ctx.currentTime + 0.25 + offset
    const osc = ctx.createOscillator()
    osc.frequency.value = [3100, 4200, 3700][i]
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, when)
    gain.gain.linearRampToValueAtTime(loudness * (1 - i * 0.25), when + 0.003)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.22)
    osc.connect(gain).connect(output)
    osc.start(when)
    osc.stop(when + 0.3)
  })
}

/** 박수: 짧은 소음을 여섯 번 */
export function playClap(ctx: AudioContext, output: AudioNode, loudness = 0.09) {
  const length = Math.floor(ctx.sampleRate * 0.05)
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2)
  for (let i = 0; i < 6; i++) {
    const when = ctx.currentTime + 0.12 + i * 0.242
    const source = ctx.createBufferSource()
    source.buffer = buffer
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 1500 + (i % 2) * 300
    band.Q.value = 0.8
    const gain = ctx.createGain()
    gain.gain.value = loudness
    source.connect(band).connect(gain).connect(output)
    source.start(when)
  }
}

/** 라면 먹는 소리: "후루룩" (위로 올라가는 숨소리 같은 소음) */
export function playSlurp(ctx: AudioContext, output: AudioNode, loudness = 0.05) {
  const seconds = 0.42
  const length = Math.floor(ctx.sampleRate * seconds)
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) {
    // 후루룩의 떨림: 소음을 빠르게 끊어 준다
    const flutter = 0.6 + 0.4 * Math.sin((i / ctx.sampleRate) * Math.PI * 2 * 26)
    data[i] = (Math.random() * 2 - 1) * flutter
  }
  const when = ctx.currentTime + 0.05
  const source = ctx.createBufferSource()
  source.buffer = buffer
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = 2.2
  band.frequency.setValueAtTime(700, when)
  band.frequency.exponentialRampToValueAtTime(2600, when + seconds)
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, when)
  gain.gain.linearRampToValueAtTime(loudness, when + 0.08)
  gain.gain.setValueAtTime(loudness, when + seconds - 0.12)
  gain.gain.linearRampToValueAtTime(0, when + seconds)
  source.connect(band).connect(gain).connect(output)
  source.start(when)
}

/** 제설차가 움직일 때 내는 "삐-" 한 번 */
export function playPlowBeep(ctx: AudioContext, output: AudioNode, loudness: number, pan: number) {
  const out = panned(ctx, output, pan, 0.6)
  const when = ctx.currentTime + 0.02
  const osc = ctx.createOscillator()
  osc.type = 'square'
  osc.frequency.value = 1180
  const soft = ctx.createBiquadFilter()
  soft.type = 'lowpass'
  soft.frequency.value = 2600
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, when)
  gain.gain.linearRampToValueAtTime(loudness, when + 0.01)
  gain.gain.setValueAtTime(loudness, when + 0.3)
  gain.gain.linearRampToValueAtTime(0, when + 0.34)
  osc.connect(soft).connect(gain).connect(out)
  osc.start(when)
  osc.stop(when + 0.4)
}

/** 가벼운 경적: "빵" 한 번(짧게 두 음) */
export function playHorn(ctx: AudioContext, output: AudioNode, loudness: number, pan: number) {
  const out = panned(ctx, output, pan, 0.8)
  const when = ctx.currentTime + 0.02
  const soft = ctx.createBiquadFilter()
  soft.type = 'lowpass'
  soft.frequency.value = 1800
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, when)
  gain.gain.linearRampToValueAtTime(loudness, when + 0.02)
  gain.gain.setValueAtTime(loudness, when + 0.32)
  gain.gain.linearRampToValueAtTime(0, when + 0.4)
  soft.connect(gain).connect(out)
  for (const frequency of [392, 494]) {
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.value = frequency
    osc.connect(soft)
    osc.start(when)
    osc.stop(when + 0.45)
  }
}

/**
 * 빛 조형물에 다가갔을 때의 소리: 유리잔을 문지른 듯한 맑은 음 둘이 잇달아 울린다.
 * step은 조형물의 번호로, 조형물마다 음이 다르다(5음 음계라 어느 것이 겹쳐도 어울린다).
 */
export function playLightTone(ctx: AudioContext, output: AudioNode, step: number, loudness = 0.05, pan = 0) {
  const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5]
  const panner = ctx.createStereoPanner()
  panner.pan.value = pan
  panner.connect(output)
  const first = scale[((step % scale.length) + scale.length) % scale.length]
  ;[first, first * 1.5].forEach((frequency, i) => {
    const when = ctx.currentTime + 0.03 + i * 0.22
    for (const [ratio, level] of [[1, 1], [2, 0.3], [3.01, 0.08]] as const) {
      const osc = ctx.createOscillator()
      osc.frequency.value = frequency * ratio
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0, when)
      gain.gain.linearRampToValueAtTime(loudness * level, when + 0.05)
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 1.8)
      osc.connect(gain).connect(panner)
      osc.start(when)
      osc.stop(when + 1.9)
    }
  })
}

/** 스노우볼을 흔드는 소리: 작은 방울 같은 높은 음 몇 개가 흩어져 울린다 */
export function playGlobeShake(ctx: AudioContext, output: AudioNode, loudness = 0.03) {
  for (let i = 0; i < 7; i++) {
    const when = ctx.currentTime + 0.02 + i * 0.07 + Math.random() * 0.04
    const osc = ctx.createOscillator()
    osc.frequency.value = 2200 + Math.random() * 2600
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, when)
    gain.gain.linearRampToValueAtTime(loudness * (0.5 + Math.random() * 0.5), when + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.5)
    osc.connect(gain).connect(output)
    osc.start(when)
    osc.stop(when + 0.55)
  }
}
