/**
 * 테스트용 주소 옵션. 주소 뒤에 붙여서 쓴다.
 *
 *   ?speed=60      시간을 60배로 돌린다 (하루가 30초)
 *   ?time=night    그 시간대 한가운데에 시간을 멈춘다 (day / dusk / night / dawn)
 *   ?time=600      하루 중 600초 시점에 시간을 멈춘다
 *   ?snow=heavy    눈의 단계를 정한다 (none / light / heavy)
 *   ?debug=1       개발자 도구에서 window.__world로 월드 상태를 볼 수 있다
 *
 * 테스트용 키: 1 = 눈 그침, 2 = 눈 조금, 3 = 눈 펑펑
 *
 * 5단계에서 관리자 패널이 생기면 이 파일은 없앤다.
 */
import { PHASES, PHASE_START, type PhaseId } from '../world/clock'
import { world, type SnowLevel } from '../world/worldState'

const SNOW_LEVELS: SnowLevel[] = ['none', 'light', 'heavy']

export function applyDevParams() {
  const params = new URLSearchParams(window.location.search)

  const speed = Number(params.get('speed'))
  if (params.has('speed') && Number.isFinite(speed) && speed > 0) {
    world.setTimeSpeed(speed)
  }

  const timeParam = params.get('time')
  if (timeParam) {
    const phase = PHASES.find((p) => p.id === (timeParam as PhaseId))
    if (phase) {
      world.freezeTimeAt(PHASE_START[phase.id] + phase.seconds / 2)
    } else if (Number.isFinite(Number(timeParam))) {
      world.freezeTimeAt(Number(timeParam))
    }
  }

  // ?debug=1 이면 브라우저 개발자 도구에서 월드 상태를 들여다볼 수 있다.
  if (params.has('debug')) (window as unknown as { __world: typeof world }).__world = world

  const snow = params.get('snow') as SnowLevel | null
  if (snow && SNOW_LEVELS.includes(snow)) world.setSnowLevel(snow, true)

  window.addEventListener('keydown', (e) => {
    if (e.key === '1') world.setSnowLevel('none')
    if (e.key === '2') world.setSnowLevel('light')
    if (e.key === '3') world.setSnowLevel('heavy')
  })
}
