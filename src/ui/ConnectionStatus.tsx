/**
 * 연결 상태 안내 (확인용). 주소 뒤에 ?debug=1 을 붙였을 때만 화면 위쪽에 나온다.
 * 다른 사람과 만나지지 않을 때, 어디에서 막혔는지 알려 준다.
 * 그 아래 줄에는 지금 선 자리와, 걷다가 마지막으로 막힌 이유가 나온다.
 */
import { useEffect, useState } from 'react'
import { getLastBlock, groundHeight, type BlockReason } from '../world/walkArea'
import { world } from '../world/worldState'

/** 주소에 ?debug 가 붙어 있는지 */
export function isDebugMode(): boolean {
  return new URLSearchParams(window.location.search).has('debug')
}

/** 서버가 연결을 끊으면서 알려 준 이유를 풀어 쓴다 */
const REASONS: Record<string, string> = {
  hello: '서버가 입장 신호를 받아들이지 않았어요',
  'too many': '같은 곳에서 너무 많이 접속했어요',
  flood: '신호를 너무 많이 보내서 끊겼어요',
}

/** 서버와의 연결이 지금 어떤 상태인지, 막혔다면 어디에서 막혔는지 (관리자 패널도 함께 쓴다) */
export function describeConnection(): string {
  const t = world.getConnectionTrace()
  if (!t.enabled) return '혼자 접속하는 버전이에요 (이 화면에는 서버 주소가 들어 있지 않아요. Ctrl+F5로 새로 받아 보세요)'
  if (t.online) return `서버에 연결됨 · 같은 방의 다른 사람 ${t.others}명`
  if (t.full) return '지금은 사람이 가득 찼어요. 혼자 접속한 채로 있다가 자리가 나면 함께 보여요 (30초마다 다시 물어봐요)'
  if (t.wrongMap) return '서버가 아직 이 맵을 몰라요. 이 맵에서는 혼자 접속한 채로 있어요 (서버가 새 판으로 바뀌면 함께 보여요)'
  const tries = `${t.attempts}번째 시도`
  if (!t.lastClose) return `서버에 연결하는 중… (${tries})`
  if (!t.lastClose.opened) {
    return `서버까지 길이 열리지 않았어요 (${tries}, 번호 ${t.lastClose.code}). 서버가 깨어나는 중이거나, 이 네트워크가 실시간 연결을 막고 있어요`
  }
  // 가장 흔한 경우: 사이트 주소가 바뀌었는데(도메인 연결 등) 서버에 그 주소를 알려 주지 않았다.
  if (t.lastClose.reason === 'origin') {
    return `서버가 이 사이트 주소를 허락하지 않았어요. Render의 ALLOWED_ORIGINS에 ${window.location.origin} 을 더해 주세요 (쉼표로 구분)`
  }
  const reason = REASONS[t.lastClose.reason] ?? `이유: ${t.lastClose.reason || '알 수 없음'}`
  return `서버가 연결을 끊었어요 (${tries}, 번호 ${t.lastClose.code}). ${reason}`
}

/** 걷다가 막힌 이유를 풀어 쓴다 */
const BLOCKS: Record<BlockReason, string> = {
  edge: '걷는 구역의 끝(벽, 차도, 물가)',
  prop: '나무나 소품',
  step: '높이 차이(축대, 턱)',
  snowman: '눈사람',
  server: '서버가 자리를 되돌림',
  stairs: '계단(자전거로는 갈 수 없음)',
}

/** 지금 선 자리와, 마지막으로 막힌 이유 */
function describePlace(): string {
  const me = world.getLocalCharacter()
  if (!me) return ''
  const place = `자리 ${me.x.toFixed(1)}, ${me.z.toFixed(1)} (높이 ${groundHeight(me.x, me.z).toFixed(1)})`
  const block = getLastBlock()
  if (!block.reason) return `${place} · 아직 막힌 적 없음`
  const ago = Math.round((performance.now() - block.atMs) / 1000)
  return `${place} · ${ago}초 전에 막힘: ${BLOCKS[block.reason]}`
}

export function ConnectionStatus() {
  const [text, setText] = useState(describeConnection)
  const [place, setPlace] = useState('')
  useEffect(() => {
    const timer = window.setInterval(() => {
      setText(describeConnection())
      setPlace(describePlace())
    }, 500)
    return () => window.clearInterval(timer)
  }, [])
  return (
    <div className="connection-status" role="status">
      {text}
      {place && <div className="connection-place">{place}</div>}
    </div>
  )
}
