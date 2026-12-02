/**
 * 세계의 시계.
 *
 * 시간, 날씨, 몸짓, 눈사람, 합주의 박자는 모두 '지금 몇 시인가'에 기대고 있다.
 * 혼자 접속할 때는 내 컴퓨터의 시계를 그대로 쓰고, 동시 접속일 때는 서버의 시계에 맞춘다.
 * 컴퓨터마다 시계가 몇 초씩 다를 수 있어서, 서버와의 차이를 재어 더해 주는 것이다.
 * 세계에 관한 시각이 필요한 곳에서는 Date.now() 대신 worldNow()를 쓴다.
 */

/** 서버 시계 - 내 시계 (밀리초). 혼자 접속할 때는 0 */
let offsetMs = 0

export function worldNow(): number {
  return Date.now() + offsetMs
}

/** 서버와 잰 시계의 차이를 알린다. */
export function setClockOffset(ms: number) {
  offsetMs = ms
}
