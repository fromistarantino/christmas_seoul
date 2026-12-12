/**
 * 테스트용 주소 옵션. 주소 뒤에 붙여서 쓴다.
 *
 *   ?speed=60      시간을 60배로 돌린다 (하루가 30초)
 *   ?time=night    그 시간대 한가운데에 시간을 멈춘다 (day / dusk / night / dawn)
 *   ?time=600      하루 중 600초 시점에 시간을 멈춘다
 *   ?snow=heavy    눈의 단계를 정한다 (none / light / heavy / heavy2 / heavy3. 뒤의 둘은 펑펑의 2배, 3배)
 *   ?festival=0    빛 축제 조형물, 얼음 조각, 스노우볼을 그리지 않는다 (얼마나 무거운지 견줄 때)
 *   ?touch=1       컴퓨터에서도 스마트폰처럼 조이스틱과 버튼이 나온다. ?touch=0 은 그 반대 (input/device.ts에서 읽는다)
 *   ?fps=30        1초에 30장까지만 그린다(절전). ?fps=60 은 제한 없이 (scene/frameRate.ts에서 읽는다)
 *   ?bench=1       1분쯤 설정(화면의 점 배율, 빛 번짐, 가장자리 다듬기)을 바꿔 가며 한 장을 그리는 시간을 재고, 표와 권하는 설정을 보여 준다 (dev/perf.ts)
 *   ?perf=1        걸어 다니는 동안 계기판을 띄운다: 1초에 몇 장, 한 장에 몇 ms, 멈춘 횟수 (dev/perf.ts)
 *   ?aa=4         가장자리 다듬기를 4번 겹쳐 찍기로 켠다. ?aa=0 은 끈다 (폰은 끄고 컴퓨터는 켜는 것이 기본. scene/quality.ts)
 *   ?tex=512,256   모델의 그림(텍스처)을 이 크기까지 줄여서 쓴다(흥인지문, 그 밖의 건물 순서). 폰에서는 적지 않아도 이 값으로 줄인다 (scene/textureDiet.ts)
 *   ?view=700     촬영용: 눈이 펑펑 와도 700m까지 보인다(안개가 그보다 가까이 오지 않는다). 내 화면에서만 달라지고, 동시 접속 버전에서도 듣는다 (scene/env.ts)
 *   ?film=phone   촬영용: 컴퓨터에서 휴대폰처럼 조이스틱과 버튼이 나오고(화질은 컴퓨터 그대로), 키보드로 움직이면 조이스틱이 따라 움직인다 (input/device.ts)
 *   ?frame=phone  촬영용: 위의 화면을 휴대폰 크기(440x956)의 틀 안에 띄운다. 관리자 패널의 "촬영"에서 켜고 끈다 (film/phoneFrame.ts)
 *   ?merge=0     먼 건물의 덩어리를 칸별로 합치지 않고 원래대로 따로 그린다 (비교용. scene/mergeLight.ts)
 *   ?debug=1       화면 위에 서버 연결 상태가 나온다. 개발자 도구에서 window.__world(월드 상태), window.__scene(소품 자리), window.__stats(한 장을 그리는 데 든 그리기 횟수와 삼각형 수)도 볼 수 있다
 *   ?city=0        큰 도시 모델 없이 소품만 그린다 (App.tsx에서 읽는다)
 *   ?look=방위,기울기  카메라가 그 쪽을 보며 시작한다. 방위는 도(0 북, 90 동, 180 남, 270 서) (Player.tsx에서 읽는다)
 *   ?midnight=1    들어오자마자 자정 이벤트를 시작한다
 *   ?fountain=1    들어오자마자 무지개분수를 켠다. ?fountain=60 처럼 숫자를 적으면 그만큼(초) 지난 장면부터 본다
 *   ?plow=1       들어오자마자 제설차가 길에 나온다. ?plow=40 처럼 숫자를 적으면 그만큼(초) 달린 자리에서 시작한다
 *   ?fx=0          빛 번짐 같은 후처리 효과를 끈다 (App.tsx에서 읽는다)
 *   ?spawn=x,z     그 자리 근처에서 시작한다 (sceneData.ts에서 읽는다)
 *
 * 날씨, 시간, 음악은 관리자 패널(?admin=1)에서 바꾼다.
 * 이 옵션들은 화면을 빠르게 확인하기 위한 것이다.
 * 동시 접속 버전에서는 시간과 날씨를 서버가 정하므로 speed, time, snow, midnight 옵션은 듣지 않는다.
 */
import { flyMode } from '../admin/flyMode'
import { loadedSfxNames } from '../audio/sfx'
import { filmShot } from '../film/filmShot'
import * as characters from '../world/characters'
import { PHASES, PHASE_START, type PhaseId } from '../world/clock'
import { getVehicles, plow, sendPlowNow } from '../scene/props/traffic'
import { sceneData } from '../scene/sceneData'
import * as walkArea from '../world/walkArea'
import { world, type SnowLevel } from '../world/worldState'

const SNOW_LEVELS: SnowLevel[] = ['none', 'light', 'heavy']

export function applyDevParams() {
  const params = new URLSearchParams(window.location.search)

  // ?debug=1 이면 브라우저 개발자 도구에서 월드 상태를 들여다볼 수 있다.
  if (params.has('debug')) {
    const debug = window as unknown as { __world: typeof world; __scene: typeof sceneData }
    debug.__world = world
    ;(debug as unknown as { __film: typeof filmShot }).__film = filmShot
    ;(debug as unknown as { __fly: typeof flyMode }).__fly = flyMode
    // 촬영용: 캐릭터를 원하는 자리에 세우고 몸짓을 시킬 때 쓴다(썸네일 사진).
    ;(debug as unknown as { __chars: typeof characters }).__chars = characters
    debug.__scene = sceneData
    ;(debug as unknown as { __cars: () => unknown }).__cars = () => getVehicles('car')
    ;(debug as unknown as { __walk: typeof walkArea }).__walk = walkArea
    ;(debug as unknown as { __plow: typeof plow }).__plow = plow
    ;(debug as unknown as { __sfx: typeof loadedSfxNames }).__sfx = loadedSfxNames
  }
  // ?plow=1 이면 제설차를 바로 내보낸다(제설차는 각자의 화면에서 움직이는 배경이라 동시 접속에서도 쓸 수 있다).
  if (params.has('plow')) {
    const skip = Number(params.get('plow'))
    sendPlowNow(Number.isFinite(skip) && skip > 1 ? skip : 0)
  }
  // 동시 접속 버전에서는 시간과 날씨를 서버가 정한다. 주소 옵션으로는 바꿀 수 없다.
  if (world.isOnlineBuild()) return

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

  // ?midnight=1 이면 들어오자마자 자정 이벤트(종, 트리, 불꽃놀이)를 시작한다.
  if (params.has('midnight')) world.startMidnightEvent()
  // ?fountain=1 이면 들어오자마자 무지개분수를 켠다. 1보다 큰 수는 그만큼 지난 장면부터.
  if (params.has('fountain')) {
    const skip = Number(params.get('fountain'))
    world.startFountain(Number.isFinite(skip) && skip > 1 ? skip : 0)
  }

  const snow = params.get('snow')
  if (snow === 'heavy2' || snow === 'heavy3') world.setSnowLevel('heavy', true, snow === 'heavy2' ? 2 : 3)
  else if (snow && SNOW_LEVELS.includes(snow as SnowLevel)) world.setSnowLevel(snow as SnowLevel, true)
}
