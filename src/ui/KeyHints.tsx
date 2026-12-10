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

export function KeyHints() {
  // 관리자가 날아다니는 동안에는 나는 법을 알려 준다.
  const flying = useSyncExternalStore(flyMode.subscribe, flyMode.isOn)
  const [flyNote, setFlyNote] = useState('')
  // 눈이 그친 지 오래되면 눈사람 안내가 흐려진다.
  const [canBuild, setCanBuild] = useState(true)
  // 가까이에 쓸 수 있는 자리가 있으면 그 안내가 뜬다(앉기, 손 쬐기, 음식 받기, 연주하기).
  const [spotLabel, setSpotLabel] = useState('')
  // 안내 앞에 붙는 키의 이름. 거의 늘 스페이스다(눈썰매는 출발과 방향 잡기가 다른 키다).
  const [spotKey, setSpotKey] = useState('스페이스')
  useEffect(() => {
    const id = window.setInterval(() => {
      setFlyNote(flyMode.getNote())
      setCanBuild(world.canBuildSnowman())
      const using = world.getLocalSpot()
      const near = using ? null : world.getNearbyUse()
      const me = world.getLocalCharacter()
      const ride = me?.ride
      if (me && (ride === 'sled' || ride === 'sledback')) {
        // 눈썰매: 꼭대기에서는 출발하는 법을, 내려가는 동안에는 방향 잡는 법을 알려 준다.
        const driver = ride === 'sled' ? me : me.rideWith ? world.getCharacter(me.rideWith) : undefined
        const waiting = !!driver && sledWaiting(driver)
        setSpotKey(ride === 'sledback' ? '스페이스' : waiting ? 'W' : 'A D')
        setSpotLabel(ride === 'sledback' ? (waiting ? '썰매에서 내리기' : '') : waiting ? '출발 · 스페이스로 내리기' : '방향 잡기')
        return
      }
      if (me?.lie) {
        // 눈 위에 누워 있을 때
        setSpotKey('X')
        setSpotLabel('누르고 있으면 팔다리 휘젓기 · 스페이스로 일어나기')
        return
      }
      if (using?.swing !== undefined) {
        setSpotKey('X')
        setSpotLabel('발 구르기 · 스페이스로 일어나기')
        return
      }
      if (me && isCooking(me, worldNow())) {
        setSpotKey('5초')
        setSpotLabel('라면이 끓고 있어요')
        return
      }
      setSpotKey('스페이스')
      if (ride) {
        // 자전거를 타고 있을 때: 내리는 법을 알려 주고, 계단에 막혔으면 그 까닭도 알려 준다.
        const block = getLastBlock()
        const atStairs = ride !== 'back' && block.reason === 'stairs' && performance.now() - block.atMs < 2500
        setSpotLabel(ride === 'back' ? '뒷자리에서 내리기' : atStairs ? '내리기 (계단은 걸어서 가요)' : '따릉이에서 내리기 · B 벨')
        return
      }
      // 악사의 악기 케이스 앞에서는 박수 치는 법을 알려 준다.
      if (!using && !near && me && !me.crouch && BUSKER && Math.hypot(BUSKER.propX - me.x, BUSKER.propZ - me.z) < 5) {
        setSpotKey('T')
        setSpotLabel('박수 치기')
        return
      }
      // 라면을 들고 있는데 가까이에 앉을 곳이 없으면: 앉아서 먹는다고 알려 준다.
      if (!using && !near && me && heldFood(me, worldNow()) === 'ramen') {
        setSpotKey('라면')
        setSpotLabel('탁자나 벤치에 앉으면 먹어요')
        return
      }
      // 고양이가 가까이 있으면(다른 쓸 것이 없을 때) 쪼그려 앉는 법을 알려 준다.
      if (!using && !near && me) {
        const cat = me.crouch || world.getCats().some((c) => Math.hypot(c.x - me.x, c.z - me.z) < 6)
        if (cat) {
          setSpotKey('C')
          setSpotLabel(me.crouch ? '일어나기' : '쪼그려 앉아 고양이 부르기')
          return
        }
      }
      setSpotLabel(using ? LEAVE_LABEL[using.kind] : !near ? '' : 'item' in near ? near.item.label : near.spot.label)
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

  return (
    <>
      {spotLabel && (
        <div className="spot-hint" aria-live="polite">
          <kbd>{spotKey}</kbd>
          {spotLabel}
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
