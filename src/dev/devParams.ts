/**
 * 테스트용 주소 옵션. 주소 뒤에 붙여서 쓴다.
 *
 *   ?speed=60      시간을 60배로 돌린다 (하루가 30초)
 *   ?time=night    그 시간대 한가운데에 시간을 멈춘다 (day / dusk / night / dawn)
 *   ?time=600      하루 중 600초 시점에 시간을 멈춘다
 *
 * 5단계에서 관리자 패널이 생기면 이 파일은 없앤다.
 */
import { PHASES, PHASE_START, type PhaseId } from '../world/clock'
import { world } from '../world/worldState'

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
}
