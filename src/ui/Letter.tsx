/**
 * 선물 상자에서 나온 편지 한 장. 연 사람의 화면에만 펼쳐진다.
 * 편지지는 그림 파일 없이 화면 꾸밈(CSS)으로 그리고, 글꼴은 컴퓨터에 있는 것을 쓴다.
 * 클릭하거나 스페이스, 엔터, Esc를 누르면 접힌다. 상자에서 멀리 걸어가도 접힌다.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { world } from '../world/worldState'

/** 편지를 받은 자리에서 이만큼(m) 넘게 멀어지면 저절로 접힌다 */
const CLOSE_BEYOND = 6

export function Letter() {
  const letter = useSyncExternalStore(world.subscribeLetter, world.getLetter)

  useEffect(() => {
    if (!letter) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'Escape') return
      // 스페이스가 '가까운 것 쓰기'로도 전해져 상자가 다시 열리지 않게, 여기서 멈춘다.
      e.preventDefault()
      e.stopPropagation()
      world.closeLetter()
    }
    window.addEventListener('keydown', onKeyDown, true)
    const me = world.getLocalCharacter()
    const from = me ? { x: me.x, z: me.z } : null
    const timer = window.setInterval(() => {
      const now = world.getLocalCharacter()
      if (from && now && Math.hypot(now.x - from.x, now.z - from.z) > CLOSE_BEYOND) world.closeLetter()
    }, 400)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.clearInterval(timer)
    }
  }, [letter])

  if (!letter) return null
  return (
    <div className="letter-backdrop" onClick={() => world.closeLetter()}>
      <div className="letter" key={letter.serial} role="dialog" aria-label="편지">
        <div className="letter-seal" aria-hidden="true" />
        <p className="letter-text">{letter.text}</p>
        <p className="letter-from">크리스마스 서울에서</p>
        <p className="letter-hint">아무 곳이나 누르면 접혀요</p>
      </div>
    </div>
  )
}
