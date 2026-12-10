/**
 * 효과음 파일을 끼워 넣는 자리.
 *
 * 지금 효과음은 전부 코드로 만든 임시 소리다. 받은 음원 파일이 생기면 코드를 고치지 않고 바꿀 수 있게,
 * public/audio/sfx/ 폴더에 파일을 넣고 같은 폴더의 sounds.json에 한 줄을 적으면 그 소리가 파일로 바뀐다.
 *
 *   { "name": "meow", "file": "cat-meow.mp3", "title": "...", "author": "...", "source": "주소", "license": "...", "gain": 1 }
 *
 * name은 아래 SFX_NAMES 가운데 하나다(목록과 쓰이는 곳은 docs/효과음-목록.md). gain은 크기(기본 1).
 * 적혀 있지 않은 소리는 지금처럼 코드로 만든 소리가 난다. 적은 내용은 크레딧 화면에도 나온다.
 */
export const SFX_NAMES = [
  'meow',
  'bikeBell',
  'coin',
  'clap',
  'slurp',
  'handBell',
  'plowBeep',
  'horn',
  'lightTone',
  'globeShake',
  'chime',
  'deepBell',
  'dingDong',
  'fireworkBoom',
  'fireworkLaunch',
  'fireworkCrackle',
  'buskerSax',
] as const
export type SfxName = (typeof SFX_NAMES)[number]

export interface SfxEntry {
  name: string
  file: string
  title?: string
  author?: string
  source?: string
  license?: string
  gain?: number
}

const FOLDER = `${import.meta.env.BASE_URL}audio/sfx/`
const sounds = new Map<string, { buffer: AudioBuffer; gain: number }>()
let manifest: Promise<SfxEntry[]> | null = null
let loading: Promise<void> | null = null

/** sounds.json을 읽는다(한 번만). 없거나 형식이 틀리면 빈 목록 */
export function readSfxManifest(): Promise<SfxEntry[]> {
  manifest ??= fetch(`${FOLDER}sounds.json`)
    .then((response) => (response.ok ? response.json() : []))
    .then((list: unknown) =>
      Array.isArray(list)
        ? (list as SfxEntry[]).filter((entry) => entry && typeof entry.name === 'string' && typeof entry.file === 'string')
        : [],
    )
    .catch(() => [])
  return manifest
}

/** 적혀 있는 파일들을 받아 소리 낼 준비를 한다. 받지 못한 파일은 건너뛴다(그 소리는 코드로 만든 소리가 난다) */
export function loadSfx(ctx: AudioContext): Promise<void> {
  loading ??= readSfxManifest().then(async (entries) => {
    await Promise.all(
      entries.map(async (entry) => {
        try {
          const response = await fetch(FOLDER + encodeURIComponent(entry.file))
          if (!response.ok) return
          const buffer = await ctx.decodeAudioData(await response.arrayBuffer())
          sounds.set(entry.name, { buffer, gain: typeof entry.gain === 'number' ? entry.gain : 1 })
        } catch {
          // 읽지 못한 파일은 없는 것으로 친다.
        }
      }),
    )
  })
  return loading
}

/** 준비된 파일 효과음의 이름들 (확인용) */
export function loadedSfxNames(): string[] {
  return [...sounds.keys()]
}

/** 이 이름의 파일이 준비되어 있으면 그 소리 자료 */
export function sfxSound(name: SfxName): { buffer: AudioBuffer; gain: number } | undefined {
  return sounds.get(name)
}

/**
 * 파일로 받은 효과음을 낸다. 그 이름의 파일이 없으면 false를 돌려주고 아무 소리도 내지 않는다(부른 쪽이 코드로 만든 소리를 낸다).
 * @param level 크기 (0~1. 멀수록 작게 할 때 쓴다)
 * @param pan 왼쪽(-1)~오른쪽(1)
 * @param delay 몇 초 뒤에 낼지
 * @param rate 빠르기(음 높이). 1이 원래대로
 */
export function playSfx(ctx: AudioContext, output: AudioNode, name: SfxName, level = 1, pan = 0, delay = 0, rate = 1): boolean {
  const sound = sounds.get(name)
  if (!sound) return false
  const source = ctx.createBufferSource()
  source.buffer = sound.buffer
  source.playbackRate.value = rate
  const gain = ctx.createGain()
  gain.gain.value = Math.max(level, 0) * sound.gain
  const panner = ctx.createStereoPanner()
  panner.pan.value = Math.max(-1, Math.min(1, pan))
  source.connect(gain).connect(panner).connect(output)
  source.onended = () => panner.disconnect()
  source.start(ctx.currentTime + Math.max(delay, 0))
  return true
}
