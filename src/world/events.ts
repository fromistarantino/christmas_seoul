/**
 * 행사 안내: 곧 시작하는 행사를 "불꽃놀이까지 N분"처럼 알려 준다(버스 정류장의 전광판이 읽는다).
 * 행사 시각은 world/schedule.ts 한 곳에 있다.
 */
import { ACTIVE_MAP } from '../maps'
import { SCHEDULE } from './schedule'
import { world } from './worldState'

/** 행사가 이만큼(하루 안 시각, 초) 앞으로 다가오면 안내를 띄운다 */
export const EVENT_NOTICE_SECONDS = SCHEDULE.noticeSeconds

/** 달빛무지개분수가 있는 맵 */
export const FOUNTAIN_MAP = 'banpo'

function untilText(name: string, seconds: number): string {
  return seconds < 60 ? `${name} 곧 시작` : `${name}까지 ${Math.ceil(seconds / 60)}분`
}

/** 지금 띄울 행사 안내 글. 없으면 빈 목록 */
export function eventNotices(nowMs: number): string[] {
  const list: string[] = []
  if (world.getMidnightElapsed(nowMs) !== null) list.push('지금 불꽃놀이 중')
  const fountainOn = world.getFountainLevel(nowMs) > 0
  if (fountainOn) list.push(ACTIVE_MAP.id === FOUNTAIN_MAP ? '지금 무지개분수 가동 중' : '세빛섬 무지개분수 가동 중')
  if (world.isTimeFrozen()) return list
  const fireworks = world.getSecondsUntilMidnight(nowMs)
  if (world.getMidnightElapsed(nowMs) === null && fireworks <= EVENT_NOTICE_SECONDS) list.push(untilText('불꽃놀이', fireworks))
  const fountain = world.getSecondsUntilFountain(nowMs)
  if (!fountainOn && fountain <= EVENT_NOTICE_SECONDS) list.push(untilText('무지개분수', fountain))
  return list
}
