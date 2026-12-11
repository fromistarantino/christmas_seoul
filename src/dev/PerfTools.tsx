/**
 * 기기에서 직접 재 보는 도구의 화면 쪽(dev/perf.ts).
 *   PerfProbe  3D 화면 안에 넣는다: 한 장 한 장을 재고, ?bench=1 이면 배율을 바꿔 가며 스스로 잰다
 *   PerfPanel  화면 위에 얹는다: 재는 중의 안내, 다 잰 뒤의 표와 권하는 배율, ?perf=1 의 계기판
 */
import { useEffect, useSyncExternalStore } from 'react'
import { useThree } from '@react-three/fiber'
import { ACTIVE_MAP } from '../maps'
import { quality } from '../scene/quality'
import { fitRows, onFrame, PERF_MODE, perfStore, setForceShadow, startProbe, summarize, type BenchRow } from './perf'

/** 재 볼 배율들 (기기가 낼 수 있는 배율까지만) */
const RATIOS = [1, 1.5, 2, 2.5, 3]
/** 배율을 바꾼 뒤 자리 잡기를 기다리는 시간과, 재는 시간 (ms) */
const SETTLE_MS = 1300
const MEASURE_MS = 3500
/** 한 장이 이보다 오래 걸리면 '멈춤'으로 센다 (ms) */
const STALL_MS = 100

/** 절전(1초에 30장)과 부드럽게(60장)에서 한 장에 쓸 수 있는 시간(ms) */
const BUDGET_30 = 1000 / 30
const BUDGET_60 = 1000 / 60
/** 권하는 배율을 고를 때: 한 장의 시간이 쓸 수 있는 시간의 이만큼을 넘지 않는 가장 높은 배율 (남는 시간이 있어야 덜 뜨겁고 덜 끊긴다) */
const COMFORT_SHARE = 0.6

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

export function PerfProbe() {
  const gl = useThree((state) => state.gl)
  const setDpr = useThree((state) => state.setDpr)
  const size = useThree((state) => state.size)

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
    /** 정해진 시간 동안 한 장의 시간을 모은다. */
    const collect = async (ms: number): Promise<number[]> => {
      const samples: number[] = []
      const stop = onFrame((work) => samples.push(work))
      await sleep(ms)
      stop()
      return samples
    }
    const run = async () => {
      perfStore.setView({ status: '맵을 불러오는 중이에요. 화면을 건드리지 말고 기다려 주세요.' })
      // 로딩 화면이 걷히고 조금 뒤(모델과 그림을 다 올린 뒤)에 시작한다.
      while (!cancelled && document.querySelector('.loading-screen')) await sleep(300)
      await sleep(6000)
      const ratios = RATIOS.filter((ratio) => ratio <= (window.devicePixelRatio || 1) + 0.01)
      const steps = [true, false].flatMap((effects) => ratios.map((ratio) => ({ effects, ratio })))
      const rows: BenchRow[] = []
      for (let i = 0; i < steps.length && !cancelled; i++) {
        const { effects, ratio } = steps[i]
        perfStore.setView({ status: `재는 중 ${i + 1}/${steps.length + 1} · 배율 ${ratio} · 빛 번짐 ${effects ? '켬' : '끔'}` })
        // 빛 번짐을 켜고 끈 직후에는 화면을 다시 짜느라 잠깐 느리다: 그때는 더 오래 기다린다.
        const switched = perfStore.getEffects() !== effects
        perfStore.setEffects(effects)
        setDpr(ratio)
        await sleep(switched ? SETTLE_MS * 2.5 : SETTLE_MS)
        const stats = summarize(await collect(MEASURE_MS))
        rows.push({ ratio, effects, pixels: Math.round(size.width * ratio) * Math.round(size.height * ratio), ...stats })
        perfStore.setView({ rows: [...rows] })
      }
      if (cancelled) return
      // 그림자의 값: 매 장마다 다시 계산하게 해서, 평소와의 차이를 본다.
      const baseRatio = ratios.includes(1.5) ? 1.5 : ratios[0]
      perfStore.setView({ status: `재는 중 ${steps.length + 1}/${steps.length + 1} · 그림자` })
      perfStore.setEffects(true)
      setDpr(baseRatio)
      await sleep(SETTLE_MS)
      setForceShadow(true)
      const withShadow = summarize(await collect(2500)).typical
      setForceShadow(false)
      const base = rows.find((row) => row.effects && row.ratio === baseRatio)
      if (cancelled) return
      setDpr(quality.pixelRatio())
      perfStore.setView({
        status: '다 쟀어요. 이 화면을 찍어서(스크린샷) 보내 주세요.',
        fit: fitRows(rows.filter((row) => row.effects)),
        shadowMs: base ? Math.max(0, withShadow - base.typical) : null,
        done: true,
      })
    }
    void run()
    return () => {
      cancelled = true
      setForceShadow(false)
    }
    // 화면 크기는 재기 시작할 때의 것을 쓴다(재는 도중에 폰을 돌리지 않는다고 본다). 그래서 size는 아래 목록에 넣지 않는다.
  }, [gl, setDpr])

  return null
}

/** 그 예산(ms) 안에서 넉넉히 돌아가는 가장 높은 배율. 없으면 null */
function comfortable(rows: BenchRow[], budget: number): number | null {
  const fits = rows.filter((row) => row.effects && row.typical <= budget * COMFORT_SHARE)
  return fits.length ? Math.max(...fits.map((row) => row.ratio)) : null
}

export function PerfPanel() {
  const view = useSyncExternalStore(perfStore.subscribe, perfStore.getView)
  if (PERF_MODE === 'hud') return view.hud ? <div className="perf-hud">{view.hud}</div> : null
  if (PERF_MODE !== 'bench') return null

  const withEffects = view.rows.filter((row) => row.effects)
  const pick30 = comfortable(view.rows, BUDGET_30)
  const pick60 = comfortable(view.rows, BUDGET_60)
  return (
    <div className="perf-panel">
      <strong>{view.status}</strong>
      {view.rows.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>배율</th>
              <th>점(만)</th>
              <th>빛 번짐</th>
              <th>한 장(ms)</th>
              <th>느린 5%</th>
              <th>가장 느린</th>
              <th>30장일 때 쓰는 힘</th>
            </tr>
          </thead>
          <tbody>
            {view.rows.map((row) => (
              <tr key={`${row.ratio}-${row.effects}`}>
                <td>{row.ratio}</td>
                <td>{Math.round(row.pixels / 10000)}</td>
                <td>{row.effects ? '켬' : '끔'}</td>
                <td>{row.typical.toFixed(1)}</td>
                <td>{row.slow.toFixed(0)}</td>
                <td>{row.worst.toFixed(0)}</td>
                <td>{Math.round((row.typical / BUDGET_30) * 100)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {view.done && (
        <ul>
          {view.fit && (
            <li>
              한 장의 시간 = {view.fit.fixed.toFixed(1)}ms(배율과 상관없는 일) + {view.fit.perRatio.toFixed(2)}ms x 배율²(점을 칠하는 일)
            </li>
          )}
          {view.shadowMs !== null && <li>그림자를 한 번 다시 계산하는 값: {view.shadowMs.toFixed(1)}ms</li>}
          <li>절전(30장)에서 넉넉한 배율: {pick30 ?? '없음(가장 낮은 배율도 버겁다)'}</li>
          <li>부드럽게(60장)에서 넉넉한 배율: {pick60 ?? '없음(60장은 버겁다)'}</li>
          <li>
            {ACTIVE_MAP.name} · 화면 {window.innerWidth}x{window.innerHeight} · 기기 배율 {window.devicePixelRatio} · {withEffects.length}가지 배율
          </li>
        </ul>
      )}
    </div>
  )
}
