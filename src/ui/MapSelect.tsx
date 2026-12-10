/**
 * 버스 노선도. 정류장의 노선도 판 앞에서 스페이스를 누르면 열린다.
 *
 * 실제 방위대로 그린다: 흥인지문이 위(북쪽), 세빛섬이 아래(남쪽), 그 사이를 한강이 가로지르고
 * 반포대교가 강을 건너는 선이다. 여의도는 한강을 따라 서쪽(왼쪽)에 있다.
 * 정류장 셋은 누를 수 있는 단추다. 지금 있는 곳은 '현재 위치'로 누를 수 없고,
 * 나머지 두 곳은 마우스를 올리면 이름, 지금 있는 사람 수, 버스가 오기까지 남은 시간을 보여 준다.
 * 목적지를 누르면 그 버스를 기다리는 상태가 된다(취소할 수 있다). 버스가 서면 정류장 가까이에 있는 사람만 올라탄다.
 * Esc를 누르거나 바깥을 누르면 닫힌다(고른 목적지는 그대로 남는다). 정류장에서 멀리 걸어가도 닫힌다.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { ACTIVE_MAP } from '../maps'
import { BUS, busPhase, stopName } from '../world/busTrip'
import { worldNow } from '../world/time'
import { world } from '../world/worldState'

/** 판을 연 자리에서 이만큼(m) 넘게 멀어지면 저절로 닫힌다 */
const CLOSE_BEYOND = 5

/** 노선도 위의 정류장 자리(가로 400, 세로 300의 그림 안) */
const STOPS: { id: string; x: number; y: number; side: 'left' | 'right' }[] = [
  { id: 'dongdaemun', x: 292, y: 62, side: 'left' },
  { id: 'banpo', x: 292, y: 236, side: 'left' },
  { id: 'yeouido', x: 92, y: 214, side: 'right' },
]

function arrivalText(to: string, nowMs: number): string {
  const phase = busPhase(to, nowMs)
  if (phase.state === 'boarding') return '탑승 중'
  if (phase.secondsToArrive <= BUS.approachSeconds) return '곧 도착'
  return `${Math.ceil(phase.secondsToArrive)}초 후 도착`
}

export function MapSelect() {
  const open = useSyncExternalStore(world.subscribeMapSelect, world.isMapSelectOpen)
  const destination = useSyncExternalStore(world.subscribeMapSelect, world.getBusDestination)
  const boarding = useSyncExternalStore(world.subscribeMapSelect, world.getBoarding)
  // 1초에 몇 번 다시 그려 남은 시간을 줄인다.
  const [now, setNow] = useState(() => worldNow())
  // 맵마다 지금 있는 사람 수. 서버에 물어본다(혼자 접속했거나 예전 서버면 비어 있다).
  const [people, setPeople] = useState<Record<string, number>>({})
  const [hover, setHover] = useState<string | null>(null)

  useEffect(() => {
    if (!open && !destination) return
    const timer = window.setInterval(() => setNow(worldNow()), 250)
    return () => window.clearInterval(timer)
  }, [open, destination])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    world.fetchPeopleByMap().then((counts) => {
      if (!cancelled) setPeople(counts)
    })
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        world.closeMapSelect()
      } else if (e.code === 'Space') {
        // 스페이스가 '가까운 것 쓰기'로 전해져 판이 다시 열리지 않게, 여기서 멈춘다(누를 수 있는 칸에서는 그 칸을 누른다).
        e.stopPropagation()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    const me = world.getLocalCharacter()
    const from = me ? { x: me.x, z: me.z } : null
    const timer = window.setInterval(() => {
      const here = world.getLocalCharacter()
      if (from && here && Math.hypot(here.x - from.x, here.z - from.z) > CLOSE_BEYOND) world.closeMapSelect()
    }, 400)
    return () => {
      cancelled = true
      window.removeEventListener('keydown', onKeyDown, true)
      window.clearInterval(timer)
    }
  }, [open])

  if (boarding) {
    return (
      <div className="map-travel-fade" aria-live="polite">
        {stopName(boarding)}행 버스에 탑니다…
      </div>
    )
  }

  if (!open) {
    // 노선도를 닫은 뒤에도, 고른 버스가 언제 오는지 화면 위쪽에 작게 알려 준다.
    if (!destination) return null
    return (
      <div className="bus-wait" aria-live="polite">
        <span className="bus-wait-dot" aria-hidden="true" />
        {stopName(destination)}행 · {arrivalText(destination, now)}
        <span className="bus-wait-note">정류장 가까이에 있으면 탑니다</span>
      </div>
    )
  }

  const shown = hover ?? destination
  return (
    <div className="map-backdrop" onClick={() => world.closeMapSelect()}>
      <div className="route-panel" role="dialog" aria-label="버스 노선도" onClick={(e) => e.stopPropagation()}>
        <h2 className="route-title">버스 노선도</h2>
        <div className="route-map">
          <svg viewBox="0 0 400 300" aria-hidden="true">
            {/* 한강: 서쪽에서 동쪽으로 흐르는 넓은 띠 */}
            <path d="M-10 168 C 80 132, 170 196, 260 158 S 380 150, 410 172 L 410 206 C 380 184, 330 190, 260 196 S 90 166, -10 204 Z" className="route-river" />
            <text x="356" y="184" className="route-river-name">한강</text>
            {/* 노선: 흥인지문 - (반포대교) - 세빛섬, 세빛섬 - 여의도, 흥인지문 - 여의도 */}
            <path d="M292 62 L292 236" className="route-line" />
            <path d="M292 236 C 230 250, 150 236, 92 214" className="route-line" />
            <path d="M292 62 C 200 80, 120 130, 92 214" className="route-line" />
            {/* 반포대교: 강을 건너는 자리에 다리 난간을 그린다 */}
            <path d="M284 150 L284 200 M300 150 L300 200" className="route-bridge" />
            <text x="308" y="178" className="route-bridge-name">반포대교</text>
            {/* 북쪽 표시 */}
            <text x="24" y="34" className="route-north">N ↑</text>
          </svg>
          {STOPS.map((stop) => {
            const here = stop.id === ACTIVE_MAP.id
            const picked = stop.id === destination
            const className = ['route-stop', `route-stop-${stop.side}`, here ? 'is-here' : '', picked ? 'is-picked' : ''].join(' ')
            return (
              <button
                key={stop.id}
                type="button"
                className={className}
                style={{ left: `${(stop.x / 400) * 100}%`, top: `${(stop.y / 300) * 100}%` }}
                disabled={here}
                onMouseEnter={() => setHover(stop.id)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(stop.id)}
                onBlur={() => setHover(null)}
                onClick={() => world.chooseBusDestination(picked ? null : stop.id)}
              >
                <span className="route-bulb" aria-hidden="true" />
                <span className="route-name">
                  {stopName(stop.id)}
                  {here && <em>현재 위치</em>}
                </span>
              </button>
            )
          })}
        </div>

        <div className="route-info" aria-live="polite">
          {destination && (!hover || hover === destination) ? (
            <>
              <strong>{stopName(destination)}행 버스가 곧 도착합니다</strong>
              <span>
                ({arrivalText(destination, now)}) 정류장 가까이에서 기다리면 탑니다
              </span>
              <button type="button" className="route-cancel" onClick={() => world.chooseBusDestination(null)}>
                취소
              </button>
            </>
          ) : shown && shown !== ACTIVE_MAP.id ? (
            <>
              <strong>{stopName(shown)}</strong>
              <span>
                {people[shown] !== undefined && `지금 ${people[shown]}명 · `}
                {arrivalText(shown, now)}
              </span>
            </>
          ) : (
            <span>가고 싶은 정류장을 누르세요</span>
          )}
        </div>

        <div className="route-foot">
          <span>배차간격 {BUS.intervalSeconds}초</span>
          <button type="button" className="map-close" onClick={() => world.closeMapSelect()}>
            닫기 (Esc)
          </button>
        </div>
      </div>
    </div>
  )
}
