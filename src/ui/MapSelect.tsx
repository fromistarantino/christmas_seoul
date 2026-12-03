/**
 * 맵을 고르는 판. 버스 정류장의 버스 문 앞에서 스페이스를 누르면 열린다.
 * 갈 수 있는 맵은 누를 수 있고, 아직 만들지 않은 맵은 '준비 중'으로 흐리게 나온다.
 * 맵을 고르면 화면이 어두워졌다가 그 맵의 버스 정류장에서 다시 시작한다.
 * Esc를 누르거나 바깥을 누르면 닫힌다. 버스에서 멀리 걸어가도 닫힌다.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { ACTIVE_MAP, listedMaps, PLANNED_MAPS, travelTo } from '../maps'
import { world } from '../world/worldState'

/** 판을 연 자리에서 이만큼(m) 넘게 멀어지면 저절로 닫힌다 */
const CLOSE_BEYOND = 5
/** 맵을 고른 뒤 화면이 어두워지는 시간(ms). styles.css의 map-travel-fade와 같아야 한다 */
const FADE_MS = 900

export function MapSelect() {
  const open = useSyncExternalStore(world.subscribeMapSelect, world.isMapSelectOpen)
  // 고른 맵의 이름표. 고르면 화면이 어두워지고, 다 어두워지면 떠난다.
  const [leavingFor, setLeavingFor] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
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
      const now = world.getLocalCharacter()
      if (from && now && Math.hypot(now.x - from.x, now.z - from.z) > CLOSE_BEYOND) world.closeMapSelect()
    }, 400)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.clearInterval(timer)
    }
  }, [open])

  useEffect(() => {
    if (!leavingFor) return
    const timer = window.setTimeout(() => travelTo(leavingFor), FADE_MS)
    return () => window.clearTimeout(timer)
  }, [leavingFor])

  if (leavingFor) return <div className="map-travel-fade" aria-live="polite">버스가 출발합니다…</div>
  if (!open) return null

  const maps = listedMaps()
  return (
    <div className="map-backdrop" onClick={() => world.closeMapSelect()}>
      <div className="map-panel" role="dialog" aria-label="어디로 갈까요" onClick={(e) => e.stopPropagation()}>
        <h2 className="map-title">어디로 갈까요?</h2>
        <p className="map-sub">버스를 타고 다른 동네로 갑니다</p>
        <ul className="map-list">
          {maps.map((map) => {
            const here = map.id === ACTIVE_MAP.id
            return (
              <li key={map.id}>
                <button
                  type="button"
                  className={here ? 'map-card map-card-here' : 'map-card'}
                  disabled={here}
                  onClick={() => setLeavingFor(map.id)}
                >
                  <span className="map-name">{map.name}</span>
                  <span className="map-note">{map.note}</span>
                  <span className="map-tag">{here ? '지금 여기' : '가기'}</span>
                </button>
              </li>
            )
          })}
          {Array.from({ length: PLANNED_MAPS }, (_, i) => (
            <li key={`soon-${i}`}>
              <div className="map-card map-card-soon" aria-disabled="true">
                <span className="map-name">새로운 동네</span>
                <span className="map-tag">준비 중</span>
              </div>
            </li>
          ))}
        </ul>
        <button type="button" className="map-close" onClick={() => world.closeMapSelect()}>
          내리기 (Esc)
        </button>
      </div>
    </div>
  )
}
