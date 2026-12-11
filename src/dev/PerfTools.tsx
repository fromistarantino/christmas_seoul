/**
 * 기기에서 직접 재 보는 도구의 화면 쪽(dev/perf.ts).
 *   PerfProbe  3D 화면 안에 넣는다: 한 장 한 장을 재고, ?bench=1 이면 배율을 바꿔 가며 스스로 잰다
 *   PerfPanel  화면 위에 얹는다: 재는 중의 안내, 다 잰 뒤의 표와 권하는 배율, ?perf=1 의 계기판
 */
import { useEffect, useSyncExternalStore } from 'react'
import { useThree } from '@react-three/fiber'
import { ACTIVE_MAP } from '../maps'
import { quality } from '../scene/quality'
import { CITY_NAME, fitRows, onFrame, PERF_MODE, perfStore, setForceShadow, startProbe, summarize, type BenchRow } from './perf'

/** 재는 동안 잠깐 숨겨 볼 것: 없음 / 흥인지문(덩어리는 적고 삼각형이 많다) / 먼 건물의 가벼운 판(덩어리가 많고 삼각형은 적다) / 도시 전체 */
type Hidden = 'none' | 'gate' | 'light' | 'city'

/** 재 볼 설정 하나 */
interface Step {
  label: string
  ratio: number
  effects: boolean
  /** 가장자리 다듬기(겹쳐 찍는 횟수) */
  samples: number
  hide: Hidden
}

/**
 * 재 볼 설정들 (기기가 낼 수 있는 배율까지만 잰다).
 * 처음에는 3배까지 쟀는데, 메모리가 4GB인 폰에서 두 번째로 재다가 브라우저가 닫혔다. 그래서 실제로 쓸 2배까지만 잰다.
 * 마지막에 처음 것을 한 번 더 잰다: 재는 동안 폰이 뜨거워져 느려진 만큼을 알 수 있다.
 */
const STEPS: Step[] = [
  { label: '1배', ratio: 1, effects: true, samples: 0, hide: 'none' },
  { label: '1.5배', ratio: 1.5, effects: true, samples: 0, hide: 'none' },
  { label: '1.75배 (보통)', ratio: 1.75, effects: true, samples: 0, hide: 'none' },
  { label: '2배 (선명하게)', ratio: 2, effects: true, samples: 0, hide: 'none' },
  { label: '1.75배, 다듬기 2', ratio: 1.75, effects: true, samples: 2, hide: 'none' },
  { label: '1.75배, 다듬기 4', ratio: 1.75, effects: true, samples: 4, hide: 'none' },
  { label: '1.5배, 번짐 끔 (가볍게)', ratio: 1.5, effects: false, samples: 0, hide: 'none' },
  { label: '1.5배, 흥인지문 숨김', ratio: 1.5, effects: true, samples: 0, hide: 'gate' },
  { label: '1.5배, 먼 건물 숨김', ratio: 1.5, effects: true, samples: 0, hide: 'light' },
  { label: '1.5배, 도시 숨김', ratio: 1.5, effects: true, samples: 0, hide: 'city' },
  { label: '1배 다시', ratio: 1, effects: true, samples: 0, hide: 'none' },
]
/** 맞춘 식과 값의 차이를 구할 때 기준으로 삼는 설정의 이름 */
const BASE = '1.5배'
/** 설정을 바꾼 뒤 자리 잡기를 기다리는 시간과, 재는 시간 (ms) */
const SETTLE_MS = 1300
const MEASURE_MS = 3000
/** 한 장이 이보다 오래 걸리면 '멈춤'으로 센다 (ms) */
const STALL_MS = 100

/** 절전(1초에 30장)에서 한 장에 쓸 수 있는 시간(ms) */
const BUDGET_30 = 1000 / 30
/** 권하는 설정을 고를 때: 한 장의 시간이 쓸 수 있는 시간의 이만큼을 넘지 않는 것 (남는 시간이 있어야 덜 뜨겁고 덜 끊긴다) */
const COMFORT_SHARE = 0.8

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

export function PerfProbe() {
  const gl = useThree((state) => state.gl)
  const setDpr = useThree((state) => state.setDpr)
  const scene = useThree((state) => state.scene)

  // 한 장 한 장을 재기 시작한다.
  useEffect(() => startProbe(gl), [gl])

  // 계기판(?perf=1): 최근의 값을 0.5초마다 한 줄로 알린다.
  useEffect(() => {
    if (PERF_MODE !== 'hud') return
    const works: number[] = []
    /** 최근 30초의 멈춤: [일어난 시각, 길이] */
    let stalls: [number, number][] = []
    let frames = 0
    const stop = onFrame((work, gap) => {
      frames++
      works.push(work)
      if (works.length > 90) works.shift()
      if (gap > STALL_MS) stalls.push([performance.now(), gap])
    })
    const timer = window.setInterval(() => {
      const now = performance.now()
      stalls = stalls.filter(([at]) => now - at < 30000)
      const longest = stalls.reduce((max, [, length]) => Math.max(max, length), 0)
      const { typical } = summarize(works)
      perfStore.setView({
        hud: `${frames * 2}장/초 · 한 장 ${typical.toFixed(1)}ms · 배율 ${gl.getPixelRatio().toFixed(2)} · 화질 ${quality.getLevel()}단계 · 멈춤 ${stalls.length}번${longest ? ` (가장 길게 ${Math.round(longest)}ms)` : ''} (최근 30초)`,
      })
      frames = 0
    }, 500)
    return () => {
      stop()
      window.clearInterval(timer)
    }
  }, [gl])

  // 스스로 재기(?bench=1)
  useEffect(() => {
    if (PERF_MODE !== 'bench') return
    let cancelled = false
    /** 정해진 시간 동안 한 장의 시간과, 그 가운데 준비에 든 시간을 모은다. */
    const collect = async (ms: number): Promise<{ works: number[]; prepares: number[] }> => {
      const works: number[] = []
      const prepares: number[] = []
      const stop = onFrame((work, _gap, prepare) => {
        works.push(work)
        prepares.push(prepare)
      })
      await sleep(ms)
      stop()
      return { works, prepares }
    }
    /**
     * 도시 모델의 한 부분을 잠깐 숨긴다. 도시 모델은 보일지 말지를 스스로 계속 고쳐 쓰므로(CityModel.tsx),
     * 그것과 부딪히지 않게 '카메라에 보이는 층'에서 빼는 방법으로 숨긴다.
     */
    const hide = (what: Hidden) => {
      const city = scene.getObjectByName(CITY_NAME)
      if (!city) return
      city.visible = what !== 'city'
      city.traverse((object) => {
        const group = object.userData.group as string | undefined
        const hidden = (what === 'gate' && group === 'gate') || (what === 'light' && group === 'lo')
        if (hidden) object.layers.disable(0)
        else object.layers.enable(0)
      })
    }
    /** 설정을 바꾸고 자리 잡기를 기다린다. */
    const apply = async (step: Step) => {
      // 빛 번짐이나 다듬기를 바꾼 직후에는 화면을 다시 짜느라 잠깐 느리다: 그때는 더 오래 기다린다.
      const switched = perfStore.getEffects() !== step.effects || (perfStore.getSamples() ?? quality.effectSamples()) !== step.samples
      perfStore.setEffects(step.effects)
      perfStore.setSamples(step.samples)
      hide(step.hide)
      setDpr(step.ratio)
      await sleep(switched ? SETTLE_MS * 2.5 : SETTLE_MS)
    }
    const run = async () => {
      perfStore.setView({ status: '맵을 불러오는 중이에요. 화면을 건드리지 말고 기다려 주세요.' })
      // 로딩 화면이 걷히고 조금 뒤(모델과 그림을 다 올린 뒤)에 시작한다.
      while (!cancelled && document.querySelector('.loading-screen')) await sleep(300)
      await sleep(6000)
      const steps = STEPS.filter((step) => step.ratio <= (window.devicePixelRatio || 1) + 0.01)
      // 한 장에 그리기 명령을 몇 번 보내는지 세어 둔다(준비 시간은 이 횟수에 달렸다).
      gl.info.autoReset = false
      gl.info.reset()
      await new Promise<void>((resolve) => {
        const stop = onFrame(() => {
          stop()
          resolve()
        })
      })
      perfStore.setView({ calls: gl.info.render.calls })
      gl.info.autoReset = true
      // 첫 설정은 재기 전에 한 번 돌려 둔다(처음 재는 값만 유난히 느리게 나오지 않게).
      await apply(steps[0])
      await sleep(1500)
      const rows: BenchRow[] = []
      for (let i = 0; i < steps.length && !cancelled; i++) {
        const step = steps[i]
        perfStore.setView({ status: `재는 중 ${i + 1}/${steps.length + 1} · ${step.label}` })
        await apply(step)
        const { works, prepares } = await collect(MEASURE_MS)
        rows.push({ ...step, ...summarize(works), prepare: summarize(prepares).typical })
        perfStore.setView({ rows: [...rows] })
      }
      if (cancelled) return
      // 그림자의 값: 매 장마다 다시 계산하게 해서, 평소와의 차이를 본다.
      const base = rows.find((row) => row.label === BASE) ?? rows[0]
      perfStore.setView({ status: `재는 중 ${steps.length + 1}/${steps.length + 1} · 그림자` })
      await apply(base)
      setForceShadow(true)
      const withShadow = summarize((await collect(2500)).works).typical
      setForceShadow(false)
      if (cancelled) return
      perfStore.setSamples(null)
      setDpr(quality.pixelRatio())
      perfStore.setView({
        status: '다 쟀어요. 이 화면을 찍어서(스크린샷) 보내 주세요.',
        fit: fitRows(rows.filter(isPlain)),
        shadowMs: Math.max(0, withShadow - base.typical),
        done: true,
      })
    }
    void run()
    return () => {
      cancelled = true
      setForceShadow(false)
      perfStore.setSamples(null)
      hide('none')
    }
  }, [gl, scene, setDpr])

  return null
}

/** 평소대로 그린 설정인지 (빛 번짐 켬, 다듬기 끔, 다 보임, 처음 잰 것): 배율과 시간의 관계는 이것들로 맞춘다 */
function isPlain(row: BenchRow): boolean {
  return row.effects && row.samples === 0 && row.hide === 'none' && !row.label.includes('다시')
}

/** 두 설정의 한 장 시간의 차이(ms). 둘 중 하나라도 재지 못했으면 null */
function gap(rows: BenchRow[], from: string, to: string): number | null {
  const a = rows.find((row) => row.label === from)
  const b = rows.find((row) => row.label === to)
  return a && b ? a.typical - b.typical : null
}

/** 절전(30장)에서 여유 있게 돌아가는 설정 가운데 가장 선명한 것. 없으면 null */
function comfortable(rows: BenchRow[]): BenchRow | null {
  const fits = rows.filter((row) => row.hide === 'none' && row.typical <= BUDGET_30 * COMFORT_SHARE)
  // 배율이 높은 것을 먼저, 같으면 빛 번짐을 켠 것, 다듬기를 켠 것을 먼저 고른다.
  fits.sort((a, b) => b.ratio - a.ratio || Number(b.effects) - Number(a.effects) || b.samples - a.samples)
  return fits[0] ?? null
}

const ms = (value: number | null) => (value === null ? '-' : `${value >= 0 ? '+' : ''}${value.toFixed(1)}ms`)

export function PerfPanel() {
  const view = useSyncExternalStore(perfStore.subscribe, perfStore.getView)
  if (PERF_MODE === 'hud') return view.hud ? <div className="perf-hud">{view.hud}</div> : null
  if (PERF_MODE !== 'bench') return null

  const rows = view.rows
  const pick = comfortable(rows)
  return (
    <div className="perf-panel">
      <strong>{view.status}</strong>
      {rows.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>설정</th>
              <th>한 장(ms)</th>
              <th>준비</th>
              <th>칠하기</th>
              <th>느린 5%</th>
              <th>쓰는 힘</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <td>{row.label}</td>
                <td>{row.typical.toFixed(1)}</td>
                <td>{row.prepare.toFixed(1)}</td>
                <td>{(row.typical - row.prepare).toFixed(1)}</td>
                <td>{row.slow.toFixed(0)}</td>
                <td>{Math.round((row.typical / BUDGET_30) * 100)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {view.done && (
        <ul>
          <li>준비 = 그리기 명령을 보내기까지 · 칠하기 = 그 뒤 그래픽 장치가 일하는 시간 · 쓰는 힘 = 33ms(30장) 가운데 쓴 몫</li>
          {view.fit && (
            <li>
              한 장의 시간 = {view.fit.fixed.toFixed(1)}ms(배율과 상관없는 일) + {view.fit.perRatio.toFixed(2)}ms x 배율²(점을 칠하는 일)
            </li>
          )}
          <li>빛 번짐의 값(1.5배): {ms(gap(rows, BASE, '1.5배, 번짐 끔 (가볍게)'))}</li>
          <li>
            가장자리 다듬기의 값(1.75배): 2번 {ms(gap(rows, '1.75배, 다듬기 2', '1.75배 (보통)'))}, 4번 {ms(gap(rows, '1.75배, 다듬기 4', '1.75배 (보통)'))}
          </li>
          <li>
            도시 모델의 값(1.5배): 전체 {ms(gap(rows, BASE, '1.5배, 도시 숨김'))} · 흥인지문 {ms(gap(rows, BASE, '1.5배, 흥인지문 숨김'))} · 먼 건물 {ms(gap(rows, BASE, '1.5배, 먼 건물 숨김'))}
          </li>
          <li>재는 동안 느려진 정도(폰이 뜨거워진 만큼): {ms(gap(rows, '1배 다시', '1배'))}</li>
          {view.shadowMs !== null && <li>그림자를 한 번 다시 계산하는 값: {ms(view.shadowMs)}</li>}
          <li>절전(30장)에서 여유 있는 가장 선명한 설정: {pick ? pick.label : '없음(가장 가벼운 설정도 버겁다)'}</li>
          <li>
            {ACTIVE_MAP.name} · 화면 {window.innerWidth}x{window.innerHeight} · 기기 배율 {window.devicePixelRatio} · 그리기 {view.calls}번
          </li>
        </ul>
      )}
    </div>
  )
}
