/**
 * 행사 시간표. 하루(30분) 안에서 무엇이 언제 일어나는지를 **이 파일 한 곳**에서 정한다.
 *
 * 하루 30분 = 낮 8분 → 초저녁 5분 → 밤 14분 → 새벽 3분 (world/clock.ts).
 * 아래의 '분'은 하루가 시작한 뒤(낮의 시작)로 지난 시간이다.
 *
 *   9분쯤   초저녁: 가로등, 정류장, 창문이 하나씩 켜진다 (켜지는 곡선은 scene/env.ts의 lampLevelAt)
 *   14분    달빛무지개분수 1회차 (2분)
 *   20분    밤 한가운데("자정"): 종소리 → 불꽃놀이 (90초)
 *   24분    달빛무지개분수 2회차 (2분)
 *   4~5분마다 제설차
 *
 * 값을 바꾸면 화면과 전광판의 안내가 함께 바뀐다. 불꽃놀이 시각과 길이는 서버(server/server.js의
 * MIDNIGHT_CYCLE, EVENT_SECONDS)에도 같은 값이 있으니 함께 바꾼다. 불꽃놀이와 분수가 겹치지 않게 둔다.
 */
export const SCHEDULE = {
  /** 불꽃놀이: 시작하는 때(분), 길이(초), 그 앞의 종소리와 트리 연출(초) */
  fireworks: { startMinute: 20, seconds: 90, introSeconds: 6 },
  /** 달빛무지개분수(세빛섬·반포대교): 시작하는 때들(분)과 한 번의 길이(초), 서서히 켜지고 꺼지는 시간(초) */
  fountain: { startMinutes: [14, 24], seconds: 120, fadeSeconds: 8 },
  /** 제설차가 지나가는 간격(초) */
  snowplowEverySeconds: 270,
  /** 행사 몇 초 전부터 정류장 전광판에 "○○까지 N분"을 띄우는지 */
  noticeSeconds: 180,
}

/** 불꽃놀이 행사 전체의 길이(초): 종소리 + 불꽃 + 여운 뒤의 잠깐 */
export const FIREWORKS_EVENT_SECONDS = SCHEDULE.fireworks.introSeconds + SCHEDULE.fireworks.seconds + 4
