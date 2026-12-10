/**
 * 환경음. 음원 파일 없이 코드로 직접 소리를 만든다.
 *  - 먼 도시의 낮은 웅웅거림 (걸러 낸 잡음)
 *  - 가끔 멀리서 들리는 종소리 (여러 높이의 음을 겹쳐 만든 소리)
 */

/** 낮게 깔리는 잡음을 계속 내보낸다. 돌려받은 GainNode로 크기를 조절한다. */
export function startCityHum(ctx: AudioContext, output: AudioNode): GainNode {
  // 8초 길이의 '갈색 잡음'(낮은 소리가 많은 잡음)을 만들어 반복 재생한다.
  const seconds = 8
  const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  let last = 0
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1
    last = (last + 0.02 * white) / 1.02
    data[i] = last * 3.5
  }
  // 반복되는 이음매가 튀지 않게 끝과 처음을 부드럽게 잇는다.
  const fade = Math.floor(ctx.sampleRate * 0.5)
  for (let i = 0; i < fade; i++) {
    const f = i / fade
    data[i] = data[i] * f + data[data.length - fade + i] * (1 - f)
  }

  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.loopEnd = seconds - 0.5

  const lowpass = ctx.createBiquadFilter()
  lowpass.type = 'lowpass'
  lowpass.frequency.value = 340

  // 바람처럼 아주 느리게 커졌다 작아진다.
  const swell = ctx.createGain()
  swell.gain.value = 0.8
  const lfo = ctx.createOscillator()
  lfo.frequency.value = 0.06
  const lfoDepth = ctx.createGain()
  lfoDepth.gain.value = 0.2
  lfo.connect(lfoDepth).connect(swell.gain)

  const volume = ctx.createGain()
  volume.gain.value = 0
  source.connect(lowpass).connect(swell).connect(volume).connect(output)
  source.start()
  lfo.start()
  return volume
}

/**
 * 눈 밟는 소리 한 번: 아주 짧은 잡음을 걸러서 '뽀득' 하는 느낌을 낸다.
 * 걸음마다 높이와 크기가 조금씩 달라서 기계적으로 들리지 않는다.
 */
export function playSnowStep(ctx: AudioContext, output: AudioNode) {
  const duration = 0.11
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) {
    const f = i / data.length
    // 빠르게 커졌다가 서서히 사라지는 잡음
    data[i] = (Math.random() * 2 - 1) * Math.min(f * 12, 1) * Math.pow(1 - f, 2)
  }
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.playbackRate.value = 0.8 + Math.random() * 0.4

  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 1100 + Math.random() * 500
  band.Q.value = 0.9

  const gain = ctx.createGain()
  gain.gain.value = 0.16 + Math.random() * 0.06
  source.connect(band).connect(gain).connect(output)
  source.start()
}

/** 종의 울림을 이루는 음들: [기본음에 대한 높이 비율, 크기, 사라지는 시간(초)] */
const BELL_PARTIALS: [number, number, number][] = [
  [0.5, 0.3, 7],
  [1, 1, 5.5],
  [1.19, 0.55, 4],
  [1.5, 0.35, 3.2],
  [2, 0.45, 2.6],
  [2.51, 0.2, 1.8],
  [3.01, 0.15, 1.3],
  [4.17, 0.08, 0.9],
]

/** 멀리서 들리는 종을 한 번 친다. */
function strikeBell(ctx: AudioContext, output: AudioNode, when: number, loudness: number) {
  const base = 330
  for (const [ratio, level, decay] of BELL_PARTIALS) {
    const osc = ctx.createOscillator()
    osc.frequency.value = base * ratio
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, when)
    gain.gain.linearRampToValueAtTime(level * loudness, when + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + decay)
    osc.connect(gain).connect(output)
    osc.start(when)
    osc.stop(when + decay + 0.1)
  }
}

/**
 * 가끔 종이 두세 번 울리게 한다. 돌려받은 함수를 부르면 멈춘다.
 * 첫 종은 30초쯤 뒤, 그 뒤로는 1분 반~3분에 한 번.
 */
export function startBells(ctx: AudioContext, output: AudioNode): () => void {
  // 멀리서 들리는 느낌: 높은 소리를 깎는다.
  const distance = ctx.createBiquadFilter()
  distance.type = 'lowpass'
  distance.frequency.value = 1700
  distance.connect(output)

  let timer = 0
  const ring = () => {
    const strikes = 2 + Math.floor(Math.random() * 2)
    for (let i = 0; i < strikes; i++) {
      strikeBell(ctx, distance, ctx.currentTime + 0.05 + i * 2.6, 0.035)
    }
    timer = window.setTimeout(ring, (90 + Math.random() * 90) * 1000)
  }
  timer = window.setTimeout(ring, (25 + Math.random() * 15) * 1000)
  return () => window.clearTimeout(timer)
}

/**
 * 작고 맑은 종소리: 큰 트리에 불이 켜지는 순간에 난다.
 * 높은 음 몇 개가 차례로 울리는 썰매 방울 같은 소리다.
 */
export function playChime(ctx: AudioContext, output: AudioNode, loudness = 0.1) {
  const notes = [1318.5, 1568, 2093, 2637] // 미, 솔, 도, 미
  notes.forEach((frequency, i) => {
    const when = ctx.currentTime + 0.02 + i * 0.16
    for (const [ratio, level, decay] of [[1, 1, 1.6], [2.76, 0.35, 0.7], [5.4, 0.15, 0.35]] as const) {
      const osc = ctx.createOscillator()
      osc.frequency.value = frequency * ratio
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0, when)
      gain.gain.linearRampToValueAtTime(level * loudness, when + 0.006)
      gain.gain.exponentialRampToValueAtTime(0.0001, when + decay)
      osc.connect(gain).connect(output)
      osc.start(when)
      osc.stop(when + decay + 0.1)
    }
  })
}

/**
 * 자전거 벨: '따르릉'. 작은 쇠종을 망치가 빠르게 여러 번 두드리는 소리다.
 * 음원 파일 없이 만든다(높은 음 몇 개를 짧게 여러 번 울린다). pan은 왼쪽(-1)~오른쪽(1).
 */
export function playBikeBell(ctx: AudioContext, output: AudioNode, loudness = 0.09, pan = 0) {
  const panner = ctx.createStereoPanner()
  panner.pan.value = pan
  panner.connect(output)
  // '따' 한 번, 잠깐 쉬고 '르릉'으로 잘게 여러 번
  const strikes = [0, 0.13, 0.175, 0.22, 0.265, 0.31, 0.355, 0.4]
  strikes.forEach((offset, i) => {
    const when = ctx.currentTime + 0.02 + offset
    const hit = i === 0 ? 1 : 0.75 - i * 0.04
    for (const [frequency, level, decay] of [[2350, 1, 0.5], [3540, 0.5, 0.34], [5870, 0.22, 0.16]] as const) {
      const osc = ctx.createOscillator()
      osc.frequency.value = frequency * (1 + (i % 2) * 0.004)
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0, when)
      gain.gain.linearRampToValueAtTime(level * hit * loudness, when + 0.004)
      gain.gain.exponentialRampToValueAtTime(0.0001, when + decay)
      osc.connect(gain).connect(panner)
      osc.start(when)
      osc.stop(when + decay + 0.05)
    }
  })
  window.setTimeout(() => panner.disconnect(), 1500)
}

/** 고양이 울음 한 번("야옹"): 음이 올라갔다 내려오는 짧은 소리. 코드로 만든 임시 소리다 */
export function playMeow(ctx: AudioContext, output: AudioNode, loudness = 0.07, pan = 0) {
  const when = ctx.currentTime + 0.02
  const length = 0.5 + Math.random() * 0.15
  const pitch = 560 + Math.random() * 120
  const panner = ctx.createStereoPanner()
  panner.pan.value = pan
  // 입 모양이 바뀌는 느낌: 걸러 내는 음역이 올라갔다 내려온다
  const mouth = ctx.createBiquadFilter()
  mouth.type = 'bandpass'
  mouth.Q.value = 3.5
  mouth.frequency.setValueAtTime(900, when)
  mouth.frequency.linearRampToValueAtTime(1900, when + length * 0.35)
  mouth.frequency.linearRampToValueAtTime(1100, when + length)
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, when)
  gain.gain.linearRampToValueAtTime(loudness, when + 0.06)
  gain.gain.setValueAtTime(loudness, when + length * 0.55)
  gain.gain.exponentialRampToValueAtTime(0.0001, when + length)
  mouth.connect(gain).connect(panner).connect(output)
  for (const [ratio, level] of [[1, 1], [2, 0.5], [3, 0.28]] as const) {
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(pitch * ratio * 0.82, when)
    osc.frequency.linearRampToValueAtTime(pitch * ratio * 1.12, when + length * 0.3)
    osc.frequency.linearRampToValueAtTime(pitch * ratio * 0.74, when + length)
    const part = ctx.createGain()
    part.gain.value = level
    osc.connect(part).connect(mouth)
    osc.start(when)
    osc.stop(when + length + 0.05)
  }
  window.setTimeout(() => panner.disconnect(), 1500)
}

/** 낮고 긴 종소리 한 번: 자정을 알리는 종 (가까이에서 치는 큰 종) */
export function playDeepBell(ctx: AudioContext, output: AudioNode, loudness = 0.16) {
  const when = ctx.currentTime + 0.03
  const base = 110
  for (const [ratio, level, decay] of BELL_PARTIALS) {
    const osc = ctx.createOscillator()
    osc.frequency.value = base * ratio
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, when)
    gain.gain.linearRampToValueAtTime(level * loudness, when + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + decay * 1.8)
    osc.connect(gain).connect(output)
    osc.start(when)
    osc.stop(when + decay * 1.8 + 0.1)
  }
}

/**
 * 불꽃이 터지는 소리: 멀리서 '펑' 하고 울린 뒤 잘게 타닥거린다.
 * @param size 불꽃의 크기 (1이 기준). 클수록 낮고 크게 울린다
 */
export function playFireworkBoom(ctx: AudioContext, output: AudioNode, size = 1, delay = 0.3, loudness = 1) {
  // 빛보다 소리가 늦게 온다(거리만큼).
  const when = ctx.currentTime + delay + Math.random() * 0.06
  size = Math.min(Math.max(size, 0.4), 1.6)
  const thump = ctx.createOscillator()
  thump.frequency.setValueAtTime(95 / size, when)
  thump.frequency.exponentialRampToValueAtTime(34, when + 0.5)
  const thumpGain = ctx.createGain()
  thumpGain.gain.setValueAtTime(0, when)
  thumpGain.gain.linearRampToValueAtTime(0.26 * size * loudness, when + 0.015)
  thumpGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.9)
  thump.connect(thumpGain).connect(output)
  thump.start(when)
  thump.stop(when + 1)

  // 타닥거리는 잔소리: 짧은 잡음을 여러 번
  const length = 1.3
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * length), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) {
    const f = i / data.length
    const crackle = Math.random() < 0.012 + 0.03 * (1 - f) ? 1 : 0.12
    data[i] = (Math.random() * 2 - 1) * crackle * Math.pow(1 - f, 1.6)
  }
  const source = ctx.createBufferSource()
  source.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 2400
  filter.Q.value = 0.6
  const gain = ctx.createGain()
  gain.gain.value = 0.07 * size * loudness
  source.connect(filter).connect(gain).connect(output)
  source.start(when + 0.05)
}

/**
 * 불꽃을 쏘아 올리는 소리: 멀리서 '툭' 하고 나서 가늘게 '슈욱' 올라간다.
 * 음원 파일 없이 만든 임시 소리다(효과음 파일을 받으면 바꾼다).
 */
export function playFireworkLaunch(ctx: AudioContext, output: AudioNode, delay = 0.3, loudness = 1) {
  const when = ctx.currentTime + delay
  const thud = ctx.createOscillator()
  thud.frequency.setValueAtTime(70, when)
  thud.frequency.exponentialRampToValueAtTime(40, when + 0.18)
  const thudGain = ctx.createGain()
  thudGain.gain.setValueAtTime(0, when)
  thudGain.gain.linearRampToValueAtTime(0.09 * loudness, when + 0.01)
  thudGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.28)
  thud.connect(thudGain).connect(output)
  thud.start(when)
  thud.stop(when + 0.3)

  const length = 1.1
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * length), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const hiss = ctx.createBufferSource()
  hiss.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.Q.value = 6
  filter.frequency.setValueAtTime(900, when)
  filter.frequency.exponentialRampToValueAtTime(2600, when + length)
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, when)
  gain.gain.linearRampToValueAtTime(0.02 * loudness, when + 0.15)
  gain.gain.exponentialRampToValueAtTime(0.0001, when + length)
  hiss.connect(filter).connect(gain).connect(output)
  hiss.start(when)
}

/**
 * 지글거리는 소리: 반짝이 불꽃과 금빛 폭포가 타닥타닥 타는 소리.
 * @param seconds 이어지는 시간(초)
 */
export function playFireworkCrackle(ctx: AudioContext, output: AudioNode, delay = 0.3, loudness = 1, seconds = 1.8) {
  const when = ctx.currentTime + delay
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) {
    const f = i / data.length
    // 처음에 일어났다가 천천히 잦아드는 잘디잔 터짐
    const shape = Math.min(f * 6, 1) * Math.pow(1 - f, 1.2)
    data[i] = (Math.random() * 2 - 1) * (Math.random() < 0.05 ? 1 : 0.06) * shape
  }
  const source = ctx.createBufferSource()
  source.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = 'highpass'
  filter.frequency.value = 2200
  const gain = ctx.createGain()
  gain.gain.value = 0.09 * loudness
  source.connect(filter).connect(gain).connect(output)
  source.start(when)
}

/**
 * 버스 도착 안내음: '띵동'. 높은 음 하나와 조금 낮은 음 하나가 차례로 울린다.
 * 음원 파일 없이 만든 임시 소리다(효과음 파일을 받으면 바꾼다).
 */
export function playDingDong(ctx: AudioContext, output: AudioNode, loudness = 0.1) {
  const notes = [659.3, 523.3] // 미, 도
  notes.forEach((frequency, i) => {
    const when = ctx.currentTime + 0.02 + i * 0.42
    for (const [ratio, level, decay] of [[1, 1, 1.3], [2, 0.3, 0.8], [3, 0.12, 0.4]] as const) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = frequency * ratio
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0, when)
      gain.gain.linearRampToValueAtTime(level * loudness, when + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, when + decay)
      osc.connect(gain).connect(output)
      osc.start(when)
      osc.stop(when + decay + 0.1)
    }
  })
}

/**
 * 버스 안의 소리: 낮게 웅웅거리는 엔진과, 일정한 박자로 유리를 닦는 와이퍼.
 * 둘 다 작게 깔린다. 돌려받은 함수를 부르면 서서히 멎는다. speed(0~1)로 엔진 소리의 높이를 바꾼다.
 */
/**
 * 스케이트가 얼음을 긁는 소리: 높은 음역의 잡음이 발을 밀 때마다 '스윽' 하고 커졌다 작아진다.
 * setSpeed(0~1)로 빠르기를 알리면 그만큼 커진다. 0이면 소리가 나지 않는다.
 */
export function startSkate(ctx: AudioContext, output: AudioNode): { setSpeed(speed: number): void } {
  const length = ctx.sampleRate * 2
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
  const noise = ctx.createBufferSource()
  noise.buffer = buffer
  noise.loop = true
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 3800
  band.Q.value = 0.9
  // 발을 번갈아 미는 박자로 소리가 오르내린다
  const stroke = ctx.createGain()
  stroke.gain.value = 0.55
  const lfo = ctx.createOscillator()
  lfo.frequency.value = 1.3
  const depth = ctx.createGain()
  depth.gain.value = 0.45
  lfo.connect(depth).connect(stroke.gain)
  const volume = ctx.createGain()
  volume.gain.value = 0
  noise.connect(band).connect(stroke).connect(volume).connect(output)
  noise.start()
  lfo.start()
  return {
    setSpeed(speed) {
      const s = Math.min(Math.max(speed, 0), 1)
      volume.gain.setTargetAtTime(0.05 * s, ctx.currentTime, 0.15)
      band.frequency.setTargetAtTime(3000 + 1800 * s, ctx.currentTime, 0.2)
      lfo.frequency.setTargetAtTime(0.9 + 0.8 * s, ctx.currentTime, 0.3)
    },
  }
}

export function startBusRide(ctx: AudioContext, output: AudioNode): { setSpeed(speed: number): void; stop(): void } {
  const out = ctx.createGain()
  out.gain.value = 0
  out.gain.setTargetAtTime(1, ctx.currentTime, 0.8)
  out.connect(output)

  // 엔진: 낮은 톱니파 둘을 낮게 걸러 웅웅거리게 한다
  const engineFilter = ctx.createBiquadFilter()
  engineFilter.type = 'lowpass'
  engineFilter.frequency.value = 150
  const engineGain = ctx.createGain()
  engineGain.gain.value = 0.05
  engineFilter.connect(engineGain).connect(out)
  const engines = [52, 78.5].map((frequency) => {
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.value = frequency
    osc.connect(engineFilter)
    osc.start()
    return osc
  })

  // 길을 달리는 소리와 와이퍼에 쓰는 바람 소리(잡음)
  const length = ctx.sampleRate * 2
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
  const noise = ctx.createBufferSource()
  noise.buffer = buffer
  noise.loop = true
  const roadFilter = ctx.createBiquadFilter()
  roadFilter.type = 'lowpass'
  roadFilter.frequency.value = 320
  const roadGain = ctx.createGain()
  roadGain.gain.value = 0.02
  noise.connect(roadFilter).connect(roadGain).connect(out)
  const wiperFilter = ctx.createBiquadFilter()
  wiperFilter.type = 'bandpass'
  wiperFilter.frequency.value = 900
  wiperFilter.Q.value = 1.2
  const wiperGain = ctx.createGain()
  wiperGain.gain.value = 0
  noise.connect(wiperFilter).connect(wiperGain).connect(out)
  noise.start()
  // 와이퍼: 1.5초마다 '쓱' 갔다가 '쓱' 돌아온다
  const wipe = () => {
    const t = ctx.currentTime
    for (const [offset, tone] of [[0, 1000], [0.62, 780]] as const) {
      wiperFilter.frequency.setValueAtTime(tone, t + offset)
      wiperGain.gain.setValueAtTime(0.0001, t + offset)
      wiperGain.gain.linearRampToValueAtTime(0.012, t + offset + 0.12)
      wiperGain.gain.linearRampToValueAtTime(0.0001, t + offset + 0.42)
    }
  }
  const wiperTimer = window.setInterval(wipe, 1500)

  return {
    setSpeed(speed: number) {
      const s = Math.min(Math.max(speed, 0), 1)
      engines[0].frequency.setTargetAtTime(44 + s * 12, ctx.currentTime, 0.4)
      engines[1].frequency.setTargetAtTime(66 + s * 18, ctx.currentTime, 0.4)
      roadGain.gain.setTargetAtTime(0.004 + s * 0.02, ctx.currentTime, 0.4)
    },
    stop() {
      window.clearInterval(wiperTimer)
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.5)
      window.setTimeout(() => {
        for (const osc of engines) osc.stop()
        noise.stop()
        out.disconnect()
      }, 2500)
    },
  }
}
