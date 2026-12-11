/**
 * 기기에서 직접 재 보는 도구: 화면의 점 배율(해상도)과 한 장을 그리는 데 걸리는 시간의 관계.
 *
 *   ?bench=1   1분쯤 스스로 설정(배율, 빛 번짐, 가장자리 다듬기)을 바꿔 가며 재고, 표와 권하는 설정을 화면에 보여 준다
 *   ?perf=1    걸어 다니는 동안 화면 위에 작은 계기판을 띄운다(1초에 몇 장, 한 장에 몇 밀리초, 멈춘 횟수)
 *
 * 재는 법: 한 장을 그리기 시작할 때와, 그래픽 장치가 그 장을 다 그렸을 때의 시각을 잰다.
 * 브라우저는 보통 그리기 명령만 넘기고 기다리지 않으므로, 재는 동안에는 '다 그릴 때까지 기다려라'(finish)를 시킨다.
 * 그래서 재는 동안에는 평소보다 조금 느리다. 평소 화면에는 아무 영향이 없다(이 옵션을 붙였을 때만 동작한다).
 *
 * 한 장의 시간은 두 가지 일의 합으로 본다.
 *   배율과 상관없는 일   그리기 명령을 보내는 일, 캐릭터와 눈의 계산 (도시 모델의 덩어리 수에 달렸다)
 *   점 수에 비례하는 일   화면의 점을 칠하는 일 (배율의 제곱에 비례한다: 2배면 점이 4배)
 * 여러 배율에서 잰 값에 '시간 = 고정 + 비례 x 배율²'을 맞춰 두 값을 구한다.
 * 한 장의 시간을 '준비'(그리라고 시키기까지)와 '칠하기'(그래픽 장치가 다 칠할 때까지)로도 나눠 적는다.
 */
import { addAfterEffect, addEffect } from '@react-three/fiber'
import type { WebGLRenderer } from 'three'

const params = new URLSearchParams(window.location.search)

/** 재는 화면인지: bench(스스로 재기) / hud(계기판) / 아니면 null */
export const PERF_MODE: 'bench' | 'hud' | null = params.get('bench') === '1' ? 'bench' : params.get('perf') === '1' ? 'hud' : null

/** 도시 모델 묶음의 이름: 재는 동안 숨겨 볼 때 이 이름으로 찾는다 (scene/CityModel.tsx) */
export const CITY_NAME = 'city-model'

/** 한 가지 설정에서 잰 결과 */
export interface BenchRow {
  /** 표에 적는 이름 */
  label: string
  /** 화면의 점 배율 */
  ratio: number
  /** 빛 번짐(후처리)을 켰는지 */
  effects: boolean
  /** 가장자리 다듬기(겹쳐 찍는 횟수). 0이면 끔 */
  samples: number
  /** 재는 동안 숨긴 것: none 없음 / gate 흥인지문 / light 먼 건물의 가벼운 판 / city 도시 전체 */
  hide: 'none' | 'gate' | 'light' | 'city'
  /** 한 장을 그리는 데 걸린 시간(ms): 느린 10%를 뺀 평균, 느린 5%의 경계, 가장 느린 것 */
  typical: number
  slow: number
  worst: number
  /** 그 가운데 '준비'에 든 시간(ms): 움직임 계산과, 그래픽 장치에 그리라고 시키는 일. 나머지는 그래픽 장치가 칠하는 시간 */
  prepare: number
}

/** 화면에 보여 줄 것 */
export interface PerfView {
  /** 진행 상황을 알리는 한 줄 */
  status: string
  rows: BenchRow[]
  /** 맞춘 식: 한 장의 시간 = fixed + perRatio x 배율² (ms). 못 맞췄으면 null */
  fit: { fixed: number; perRatio: number } | null
  /** 그림자를 한 번 다시 계산하는 데 드는 시간(ms). 재지 못했으면 null */
  shadowMs: number | null
  /** 한 장에 그리기 명령을 몇 번 보냈는지 (재기 시작할 때) */
  calls: number
  /** 다 쟀는지 */
  done: boolean
  /** 계기판에 띄울 한 줄 */
  hud: string
}

let view: PerfView = { status: '', rows: [], fit: null, shadowMs: null, calls: 0, done: false, hud: '' }
const viewListeners = new Set<() => void>()

/** 재는 동안 빛 번짐을 켤지 (App.tsx가 읽는다) */
let effectsOn = true
/** 재는 동안 가장자리 다듬기를 몇 번으로 할지. null이면 평소대로 (App.tsx가 읽는다) */
let samplesOverride: number | null = null

export const perfStore = {
  getView(): PerfView {
    return view
  },
  setView(patch: Partial<PerfView>) {
    view = { ...view, ...patch }
    for (const fn of viewListeners) fn()
  },
  getEffects(): boolean {
    return effectsOn
  },
  setEffects(on: boolean) {
    if (effectsOn === on) return
    effectsOn = on
    for (const fn of viewListeners) fn()
  },
  getSamples(): number | null {
    return samplesOverride
  },
  setSamples(samples: number | null) {
    if (samplesOverride === samples) return
    samplesOverride = samples
    for (const fn of viewListeners) fn()
  },
  subscribe(listener: () => void): () => void {
    viewListeners.add(listener)
    return () => viewListeners.delete(listener)
  },
}

/** 한 장이 끝날 때마다 불린다: 그 장을 그리는 데 걸린 시간, 앞 장이 끝난 뒤로 흐른 시간, 그리는 시간 가운데 '준비'에 든 시간(ms) */
type FrameListener = (workMs: number, gapMs: number, prepareMs: number) => void
const frameListeners = new Set<FrameListener>()

export function onFrame(listener: FrameListener): () => void {
  frameListeners.add(listener)
  return () => frameListeners.delete(listener)
}

/** 매 장마다 그림자를 다시 계산하게 할지 (그림자의 값을 잴 때만 켠다) */
let forceShadow = false
export function setForceShadow(on: boolean) {
  forceShadow = on
}

/**
 * 3D 화면의 한 장 한 장을 재기 시작한다. 돌려받은 함수를 부르면 멈춘다.
 * (재는 옵션을 붙이지 않았으면 부르지 않는다)
 */
export function startProbe(gl: WebGLRenderer): () => void {
  const pixel = new Uint8Array(4)
  let startedAt = 0
  let endedAt = 0
  // 그리기 전
  const stopBefore = addEffect(() => {
    startedAt = performance.now()
    if (forceShadow) gl.shadowMap.needsUpdate = true
  })
  // 그린 뒤: 그래픽 장치가 정말 다 그릴 때까지 기다린 다음 시각을 잰다.
  const stopAfter = addAfterEffect(() => {
    if (startedAt === 0) return
    // 여기까지가 '준비': 움직임 계산과, 그래픽 장치에 그리라고 시키는 일
    const prepared = performance.now()
    const context = gl.getContext()
    gl.setRenderTarget(null)
    context.finish()
    // finish만으로는 기다려 주지 않는 브라우저가 있어서, 점 하나를 읽어 와 확실히 기다린다.
    context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel)
    const now = performance.now()
    const work = now - startedAt
    const gap = endedAt ? now - endedAt : 0
    endedAt = now
    const prepare = prepared - startedAt
    startedAt = 0
    for (const fn of frameListeners) fn(work, gap, prepare)
  })
  return () => {
    stopBefore()
    stopAfter()
  }
}

/** 잰 값들에서 느린 10%를 뺀 평균, 느린 5%의 경계, 가장 느린 것을 구한다. */
export function summarize(samples: number[]): { typical: number; slow: number; worst: number } {
  if (samples.length === 0) return { typical: 0, slow: 0, worst: 0 }
  const sorted = [...samples].sort((a, b) => a - b)
  const kept = sorted.slice(0, Math.max(1, Math.floor(sorted.length * 0.9)))
  return {
    typical: kept.reduce((sum, value) => sum + value, 0) / kept.length,
    slow: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))],
    worst: sorted[sorted.length - 1],
  }
}

/**
 * '시간 = 고정 + 비례 x 배율²'을 잰 값에 맞춘다(가장 덜 어긋나는 직선 찾기).
 * 배율이 두 가지 이상이어야 맞출 수 있다.
 */
export function fitRows(rows: BenchRow[]): { fixed: number; perRatio: number } | null {
  if (rows.length < 2) return null
  const xs = rows.map((row) => row.ratio * row.ratio)
  const ys = rows.map((row) => row.typical)
  const meanX = xs.reduce((sum, value) => sum + value, 0) / xs.length
  const meanY = ys.reduce((sum, value) => sum + value, 0) / ys.length
  let spread = 0
  let together = 0
  for (let i = 0; i < xs.length; i++) {
    spread += (xs[i] - meanX) ** 2
    together += (xs[i] - meanX) * (ys[i] - meanY)
  }
  if (spread === 0) return null
  const perRatio = Math.max(0, together / spread)
  return { fixed: Math.max(0, meanY - perRatio * meanX), perRatio }
}
