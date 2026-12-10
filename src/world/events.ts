/**
 * 행사 안내: 곧 시작하는 행사를 "불꽃놀이까지 N분"처럼 알려 준다(버스 정류장의 전광판이 읽는다).
 * 행사 시각은 world/midnight.ts(불꽃놀이)에 있다.
 */
import { world } from './worldState'

/** 행사가 이만큼(하루 안 시각, 초) 앞으로 다가오면 안내를 띄운다: 3분 */
export const EVENT_NOTICE_SECONDS = 180

function minutesText(seconds: number): string {
  return seconds < 60 ? '곧 시작' : `${Math.ceil(seconds / 60)}분`
}

/** 지금 띄울 행사 안내 글. 없으면 빈 목록 */
export function eventNotices(nowMs: number): string[] {
  const list: string[] = []
  if (world.isTimeFrozen()) return list
  const fireworks = world.getSecondsUntilMidnight(nowMs)
  if (world.getMidnightElapsed(nowMs) !== null) list.push('지금 불꽃놀이 중')
  else if (fireworks <= EVENT_NOTICE_SECONDS) list.push(fireworks < 60 ? '불꽃놀이 곧 시작' : `불꽃놀이까지 ${minutesText(fireworks)}`)
  return list
}
