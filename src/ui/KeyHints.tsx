/**
 * 화면 아래의 작은 조작 안내.
 */
import { heldFood, isCooking } from '../world/activity'
import { worldNow } from '../world/time'
import { BUSKER } from '../world/streetNpc'
import { sledWaiting } from '../world/sled'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { flyMode } from '../admin/flyMode'
import { getLastBlock } from '../world/walkArea'
import { world } from '../world/worldState'
import { IS_TOUCH } from '../input/device'
import type { Action } from '../input/input'
import { TouchButton } from './TouchControls'

interface Hint {
  keys: string[]
  label: string
  /** 눈이 쌓여 있을 때만 쓸 수 있는 키인지 */
  needsSnow?: boolean
}

const HINTS: Hint[] = [
  // 자주 쓰는 것만 둔다. 나머지(클릭 이동, 둘러보기, 줌)는 ? 도움말에 있다.
  { keys: ['W', 'A', 'S', 'D'], label: '걷기' },
  { keys: ['Shift'], label: '달리기' },
  { keys: ['Q'], label: '손 흔들기' },
  { keys: ['E'], label: '인사' },
  { keys: ['R'], label: '웃기' },
  { keys: ['F'], label: '눈사람', needsSnow: true },
  { keys: ['H'], label: '숨기기' },
  { keys: ['?'], label: '도움말' },
]

/** 관리자가 날아다니는 동안의 안내 */
const FLY_HINTS: Hint[] = [
  { keys: ['W', 'A', 'S', 'D'], label: '날기' },
  { keys: ['E'], label: '위로' },
  { keys: ['Q'], label: '아래로' },
  { keys: ['Shift'], label: '빠르게' },
  { keys: ['스페이스'], label: '여기에 내려서기' },
  { keys: ['V'], label: '캐릭터로 돌아가기' },
]

/** 자리를 쓰고 있을 때, 다시 누르면 무엇을 하게 되는지 */
const LEAVE_LABEL = { seat: '일어나기', warm: '그만 쬐기', instrument: '연주 그만하기', stall: '', pose: '자리에서 나오기' } as const

/** 터치 화면에서 안내 대신 뜨는 버튼 하나: 누르면 action을 하고, hold가 있으면 누르고 있는 동안 그 키를 누른 것으로 친다 */
interface TouchAct {
  label: string
  action?: Action
  hold?: string
}

/** 지금 화면 아래 가운데에 띄울 안내 */
interface SpotHint {
  /** 안내 앞에 붙는 키의 이름. 거의 늘 스페이스다(눈썰매는 출발과 방향 잡기가 다른 키다) */
  key: string
  label: string
  /** 터치 화면에서 대신 뜨는 버튼들. 없으면 touchLabel(없으면 label)을 글자로만 보여 준다 */
  acts?: TouchAct[]
  touchLabel?: string
}

const NO_HINT: SpotHint = { key: '스페이스', label: '' }

/** 가까이에 쓸 수 있는 것, 타고 있는 것에 따라 지금 띄울 안내를 고른다. */
function readSpotHint(): SpotHint {
  const using = world.getLocalSpot()
  const near = using ? null : world.getNearbyUse()
  const me = world.getLocalCharacter()
  const ride = me?.ride
  if (me && (ride === 'sled' || ride === 'sledback')) {
    // 눈썰매: 꼭대기에서는 출발하는 법을, 내려가는 동안에는 방향 잡는 법을 알려 준다.
    const driver = ride === 'sled' ? me : me.rideWith ? world.getCharacter(me.rideWith) : undefined
    const waiting = !!driver && sledWaiting(driver)
    if (ride === 'sledback') return waiting ? { key: '스페이스', label: '썰매에서 내리기', acts: [{ label: '썰매에서 내리기', action: 'use' }] } : NO_HINT
    if (waiting) {
      return {
        key: 'W',
        label: '출발 · 스페이스로 내리기',
        acts: [
          { label: '출발', hold: 'KeyW' },
          { label: '내리기', action: 'use' },
        ],
      }
    }
    return { key: 'A D', label: '방향 잡기', touchLabel: '조이스틱을 좌우로 밀어 방향 잡기' }
  }
  if (me?.lie) {
    // 눈 위에 누워 있을 때
    return {
      key: 'X',
      label: '누르고 있으면 팔다리 휘젓기 · 스페이스로 일어나기',
      // 터치 화면에는 눕기와 팔다리 휘젓기 버튼을 두지 않는다. 누워 있게 됐을 때 일어나는 버튼만 띄운다.
      acts: [{ label: '일어나기', action: 'use' }],
    }
  }
  if (using?.swing !== undefined) {
    return {
      key: 'X',
      label: '발 구르기 · 스페이스로 일어나기',
      acts: [
        { label: '발 구르기', action: 'angel' },
        { label: '일어나기', action: 'use' },
      ],
    }
  }
  if (me && isCooking(me, worldNow())) return { key: '5초', label: '라면이 끓고 있어요' }
  if (ride) {
    // 자전거를 타고 있을 때: 내리는 법을 알려 주고, 계단에 막혔으면 그 까닭도 알려 준다.
    if (ride === 'back') return { key: '스페이스', label: '뒷자리에서 내리기', acts: [{ label: '뒷자리에서 내리기', action: 'use' }] }
    const block = getLastBlock()
    const atStairs = block.reason === 'stairs' && performance.now() - block.atMs < 2500
    return {
      key: '스페이스',
      label: atStairs ? '내리기 (계단은 걸어서 가요)' : '따릉이에서 내리기 · B 벨',
      acts: [
        { label: atStairs ? '내리기 (계단은 걸어서 가요)' : '따릉이에서 내리기', action: 'use' },
        { label: '벨', action: 'bell' },
      ],
    }
  }
  // 악사의 악기 케이스 앞에서는 박수 치는 법을 알려 준다.
  if (!using && !near && me && !me.crouch && BUSKER && Math.hypot(BUSKER.propX - me.x, BUSKER.propZ - me.z) < 5) {
    return { key: 'T', label: '박수 치기', acts: [{ label: '박수 치기', action: 'clap' }] }
  }
  // 라면을 들고 있는데 가까이에 앉을 곳이 없으면: 앉아서 먹는다고 알려 준다.
  if (!using && !near && me && heldFood(me, worldNow()) === 'ramen') return { key: '라면', label: '탁자나 벤치에 앉으면 먹어요' }
  // 고양이가 가까이 있으면(다른 쓸 것이 없을 때) 쪼그려 앉는 법을 알려 준다.
  if (!using && !near && me) {
    const cat = me.crouch || world.getCats().some((c) => Math.hypot(c.x - me.x, c.z - me.z) < 6)
    if (cat) {
      const label = me.crouch ? '일어나기' : '쪼그려 앉아 고양이 부르기'
      return { key: 'C', label, acts: [{ label, action: 'crouch' }] }
    }
  }
  const label = using ? LEAVE_LABEL[using.kind] : !near ? '' : 'item' in near ? near.item.label : near.spot.label
  return label ? { key: '스페이스', label, acts: [{ label, action: 'use' }] } : NO_HINT
}

export function KeyHints() {
  // 관리자가 날아다니는 동안에는 나는 법을 알려 준다.
  const flying = useSyncExternalStore(flyMode.subscribe, flyMode.isOn)
  const [flyNote, setFlyNote] = useState('')
  // 눈이 그친 지 오래되면 눈사람 안내가 흐려진다.
  const [canBuild, setCanBuild] = useState(true)
  // 가까이에 쓸 수 있는 자리가 있으면 그 안내가 뜬다(앉기, 손 쬐기, 음식 받기, 연주하기).
  const [hint, setHint] = useState<SpotHint>(NO_HINT)
  useEffect(() => {
    // 같은 안내면 화면을 다시 그리지 않도록, 글자로 바꿔 견주어 본다.
    let shown = JSON.stringify(NO_HINT)
    const id = window.setInterval(() => {
      setFlyNote(flyMode.getNote())
      setCanBuild(world.canBuildSnowman())
      const next = readSpotHint()
      const text = JSON.stringify(next)
      if (text === shown) return
      shown = text
      setHint(next)
    }, 250)
    return () => window.clearInterval(id)
  }, [])

  if (flying) {
    return (
      <>
        {flyNote && (
          <div className="spot-hint" aria-live="polite">
            {flyNote}
          </div>
        )}
        <KeyHintBar hints={FLY_HINTS} canBuild />
      </>
    )
  }

  // 터치 화면: 키 이름 대신, 누를 수 있는 버튼으로 띄운다. 아래의 키 안내 줄은 없다(조이스틱과 버튼이 그 자리에 있다).
  if (IS_TOUCH) {
    if (!hint.label) return null
    return (
      <div className="spot-hint spot-touch" aria-live="polite">
        {hint.acts
          ? hint.acts.map((act) => (
              <TouchButton key={act.label} className="spot-button" action={act.action} hold={act.hold} keyCode={act.action === 'use' ? 'Space' : undefined}>
                {act.label}
              </TouchButton>
            ))
          : <span className="spot-note">{hint.touchLabel ?? hint.label}</span>}
      </div>
    )
  }

  return (
    <>
      {hint.label && (
        <div className="spot-hint" aria-live="polite">
          <kbd>{hint.key}</kbd>
          {hint.label}
        </div>
      )}
      <KeyHintBar hints={HINTS} canBuild={canBuild} />
    </>
  )
}

function KeyHintBar({ hints, canBuild }: { hints: Hint[]; canBuild: boolean }) {
  return (
    <div className="key-hints" aria-label="조작 안내">
      {hints.map((hint) => (
        <span
          className={hint.needsSnow && !canBuild ? 'key-hint key-hint-off' : 'key-hint'}
          key={hint.label}
        >
          {hint.keys.map((key) => (
            <kbd key={key}>{key}</kbd>
          ))}
          {hint.label}
        </span>
      ))}
    </div>
  )
}
