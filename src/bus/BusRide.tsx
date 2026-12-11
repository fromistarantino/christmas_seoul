/**
 * 버스 안 장면: 다른 맵으로 가는 동안 로딩 화면 대신 보이는 화면.
 *
 * 맵의 3D 화면과는 따로 그리는 작은 장면이다(도화지가 하나 더 있다). 이 장면이 보이는 동안 뒤에서
 * 목적지 맵을 불러오고, 다 불러온 뒤에 버스가 정류장에 선다. 문이 열리면 화면이 걷히고 맵에서 걷기 시작한다.
 *
 *  - 자리는 저절로 정해진다(서버가 빈자리를 준다). 빈자리를 누르면 옮겨 앉는다.
 *  - 마우스를 끌면 둘러본다. Q 손 흔들기, E 인사, R 웃기는 그대로 된다.
 *  - 같은 버스를 탄 사람들이 함께 보인다. 사람이 적으면 NPC 승객이 두세 명 타고 있다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { MathUtils, Vector3, type Group } from 'three'
import { audioEngine } from '../audio/audioEngine'
import { Character, createMotion } from '../character/Character'
import { Effects } from '../scene/Effects'
import { refreshEnv } from '../scene/env'
import { FrameCap, useFrameloop } from '../scene/FrameCap'
import { ViewFit } from '../scene/ViewFit'
import { quality } from '../scene/quality'
import { IS_TOUCH } from '../input/device'
import { BUS, finishRide, getTrip, rideSeconds, stopName, type BusTrip } from '../world/busTrip'
import { isSmiling, randomLook, type CharacterLook } from '../world/characters'
import { worldNow } from '../world/time'
import { world, type CharacterState } from '../world/worldState'
import { BusInterior } from './BusInterior'
import { RideScenery } from './RideScenery'
import { CEILING_Y, FLOOR_Y, HALF_LENGTH, HALF_WIDTH, RIDE_SPEED, SEATS, SEAT_HEIGHT, ride, stepRide } from './rideState'

/** 문이 열리고 화면이 걷히기 시작할 때까지(ms)와, 걷히는 데 걸리는 시간(ms, styles.css의 .ride-layer와 같다) */
const DOOR_OPEN_MS = 1700
const FADE_MS = 900
/** 카메라가 내 머리에서 떨어진 거리(m) */
const CAMERA_BACK = 1.35
/** 카메라를 어깨 너머로 비켜 놓는 거리(m)와 머리보다 높이는 거리(m): 내 캐릭터가 화면 한가운데를 가리지 않게 한다 */
const CAMERA_SIDE = 0.5
const CAMERA_UP = 0.36

/** 둘러보는 방향: 마우스를 끌면 바뀐다. yaw 0은 버스의 앞쪽 */
const view = { yaw: 0, pitch: 0.14, set: false, back: CAMERA_BACK }
/** 카메라가 이보다 가까우면(m) 내 캐릭터를 그리지 않는다: 내 눈으로 보는 것처럼 된다 */
const FIRST_PERSON_WITHIN = 0.55

/** 번호가 같으면 늘 같은 값이 나오는 무작위 */
function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

interface Seating {
  /** 내가 앉은 자리 */
  mine: number
  /** 같은 버스를 탄 사람들 */
  others: { id: string; seat: number; state: CharacterState }[]
  /** NPC 승객 */
  npcs: { seat: number; look: CharacterLook }[]
}

/** 누가 어디에 앉았는지를 0.3초마다 다시 살핀다 */
function useSeating(trip: BusTrip): [Seating, (seat: number) => void] {
  const chosen = useRef<number | null>(null)
  const npcSeats = useRef<number[]>([])
  const signature = useRef('')
  const [seating, setSeating] = useState<Seating>({ mine: 0, others: [], npcs: [] })

  const refresh = useCallback(() => {
    const others = world
      .getBusPassengers()
      .map((state) => ({ id: state.id, seat: MathUtils.clamp(Math.round(state.x), 0, BUS.capacity - 1), state }))
    const taken = new Set(others.map((o) => o.seat))
    // 내 자리: 옮겨 앉은 자리 → 서버가 준 자리 → 남은 자리 가운데 첫 자리
    let mine = chosen.current ?? world.getBusSeat()
    if (mine < 0 || taken.has(mine)) {
      mine = SEATS.findIndex((_, i) => !taken.has(i) && !npcSeats.current.includes(i))
      if (mine < 0) mine = 0
      if (chosen.current !== null) chosen.current = null
    }
    // NPC 승객: 사람이 적을 때만. 자리는 버스의 번호로 정해서, 같이 탄 사람들에게 같은 자리로 보인다.
    const wanted = Math.max(0, BUS.npcPassengers - others.length)
    let npcs = npcSeats.current.filter((seat) => !taken.has(seat) && seat !== mine).slice(0, wanted)
    if (npcs.length < wanted) {
      const random = seeded(trip.slot * 7919 + 17)
      const order = SEATS.map((_, i) => ({ i, r: random() })).sort((a, b) => a.r - b.r)
      for (const { i } of order) {
        if (npcs.length >= wanted) break
        if (!taken.has(i) && i !== mine && !npcs.includes(i)) npcs = [...npcs, i]
      }
    }
    npcSeats.current = npcs
    const next = `${mine}|${others.map((o) => `${o.id}:${o.seat}`).join(',')}|${npcs.join(',')}`
    if (next === signature.current) return
    signature.current = next
    ride.seat = mine
    setSeating({ mine, others, npcs: npcs.map((seat) => ({ seat, look: { ...randomLook(seeded(trip.slot * 31 + seat * 101 + 5)), name: undefined } })) })
  }, [trip])

  useEffect(() => {
    refresh()
    const timer = window.setInterval(refresh, 300)
    return () => window.clearInterval(timer)
  }, [refresh])

  const pick = useCallback(
    (seat: number) => {
      chosen.current = seat
      world.sendBusSeat(seat)
      refresh()
    },
    [refresh],
  )
  return [seating, pick]
}

/** 자리에 앉은 캐릭터 한 명. state가 있으면 그 사람의 몸짓과 웃음을 따라 한다 */
function Passenger({ seat, look, state, local, wavesBack }: { seat: number; look: CharacterLook; state?: () => CharacterState | undefined; local?: boolean; wavesBack?: boolean }) {
  const motion = useMemo(() => {
    const m = createMotion()
    m.pose = 'sit'
    m.seatHeight = SEAT_HEIGHT
    m.cold = 0.15
    m.cozy = 0.35
    return m
  }, [])
  const reply = useRef({ seen: 0, startMs: 0 })
  const group = useRef<Group>(null)

  useFrame(() => {
    const now = worldNow()
    // 내 눈으로 볼 때는 내 캐릭터를 그리지 않는다
    if (local && group.current) group.current.visible = view.back > FIRST_PERSON_WITHIN
    const who = state?.()
    if (who) {
      motion.gesture = world.getActiveGesture(who, now)
      motion.gestureTime = motion.gesture ? (now - who.gestureStartedMs) / 1000 : 0
      motion.smile = isSmiling(who, now) ? 1 : 0
    } else if (wavesBack) {
      // NPC 승객: 내가 손을 흔들면 조금 뒤에 마주 흔들어 준다
      const me = world.getLocalCharacter()
      const r = reply.current
      if (me && me.gesture === 'wave' && me.gestureStartedMs !== r.seen && now - me.gestureStartedMs < 1500) {
        r.seen = me.gestureStartedMs
        r.startMs = now + 500 + seat * 60
      }
      const since = (now - r.startMs) / 1000
      const waving = r.startMs > 0 && since > 0 && since < 1.8
      motion.gesture = waving ? 'wave' : null
      motion.gestureTime = waving ? since : 0
      motion.smile = r.startMs > 0 && since > 0 && since < 3 ? 1 : 0
    }
  })

  const at = SEATS[seat]
  return (
    <group ref={group} position={[at.x, FLOOR_Y, at.z]}>
      <Character look={look} motion={motion} hideName={local} />
    </group>
  )
}

/** 운전하는 사람 */
function Driver() {
  const motion = useMemo(() => {
    const m = createMotion()
    m.pose = 'sit'
    m.seatHeight = SEAT_HEIGHT
    m.cozy = 0.3
    return m
  }, [])
  return (
    <group position={[0.8, FLOOR_Y, HALF_LENGTH - 1.15]}>
      <Character look={{ scarfColor: '#f2c14e', hatColor: '#2c4a7c' }} motion={motion} hideName />
    </group>
  )
}

/** 카메라: 내 자리의 머리 뒤에서, 끌어서 정한 방향을 바라본다. 버스 밖으로는 나가지 않는다 */
function RideCamera() {
  const camera = useThree((state) => state.camera)
  const head = useMemo(() => new Vector3(), [])
  const dir = useMemo(() => new Vector3(), [])
  const spot = useMemo(() => new Vector3(), [])
  const placed = useRef(false)

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const seat = SEATS[ride.seat] ?? SEATS[0]
    if (!view.set) {
      // 처음에는 창 쪽 앞을 바라본다
      view.yaw = seat.x > 0 ? 0.55 : -0.55
      view.set = true
    }
    head.set(seat.x, FLOOR_Y + SEAT_HEIGHT + 0.95, seat.z)
    dir.set(Math.sin(view.yaw) * Math.cos(view.pitch), -Math.sin(view.pitch), Math.cos(view.yaw) * Math.cos(view.pitch))
    // 휠로 다가가면 어깨 너머에서 내 눈높이로 옮겨 간다
    const far = view.back / CAMERA_BACK
    spot.copy(head).addScaledVector(dir, -view.back)
    // 통로 쪽 어깨 너머로 비켜선다(왼쪽 자리면 오른쪽 어깨, 오른쪽 자리면 왼쪽 어깨)
    const shoulder = (seat.x > 0 ? -CAMERA_SIDE : CAMERA_SIDE) * far
    spot.x += Math.cos(view.yaw) * shoulder
    spot.z -= Math.sin(view.yaw) * shoulder
    spot.y += CAMERA_UP * far
    spot.x = MathUtils.clamp(spot.x, -HALF_WIDTH + 0.16, HALF_WIDTH - 0.16)
    spot.y = MathUtils.clamp(spot.y, FLOOR_Y + 0.7, CEILING_Y - 0.3)
    spot.z = MathUtils.clamp(spot.z, -HALF_LENGTH + 0.2, HALF_LENGTH - 0.6)
    if (!placed.current) {
      camera.position.copy(spot)
      placed.current = true
    } else {
      // 자리를 옮기면 카메라가 미끄러지듯 따라간다
      camera.position.x = MathUtils.damp(camera.position.x, spot.x, 6, dt)
      camera.position.y = MathUtils.damp(camera.position.y, spot.y, 6, dt)
      camera.position.z = MathUtils.damp(camera.position.z, spot.z, 6, dt)
    }
    // 달릴 때 아주 조금 흔들린다
    const shake = (ride.speed / RIDE_SPEED) * 0.006
    camera.position.y += Math.sin(performance.now() * 0.021) * shake
    spot.copy(camera.position).add(dir)
    camera.lookAt(spot)
  })
  return null
}

/** 매 프레임: 세계의 시간과 날씨를 읽고, 버스를 달리게 한다 */
function RideDriver({ mapReady, onStopped }: { mapReady: React.RefObject<boolean>; onStopped: () => void }) {
  const fired = useRef(false)
  useFrame((_, delta) => {
    refreshEnv()
    stepRide(rideSeconds(), Math.min(delta, 0.5), mapReady.current === true)
    audioEngine.setBusSpeed(ride.speed / RIDE_SPEED)
    if (ride.stopped && !fired.current) {
      fired.current = true
      onStopped()
    }
  }, -2)
  return null
}

interface BusRideProps {
  /** 목적지 맵을 다 불러왔는지 */
  mapReady: boolean
  /** 빛 번짐 효과를 쓸지 */
  effects: boolean
}

export function BusRide({ mapReady, effects }: BusRideProps) {
  const trip = getTrip()!
  const [phase, setPhase] = useState<'ride' | 'arrived' | 'leaving' | 'gone'>('ride')
  const [seating, pickSeat] = useSeating(trip)
  const ready = useRef(mapReady)
  ready.current = mapReady
  const layer = useRef<HTMLDivElement>(null)

  // 소리: 이어 듣던 음악을 다시 틀고, 나지막한 엔진 소리와 와이퍼 소리를 낸다.
  useEffect(() => {
    audioEngine.resumeAfterTravel()
    audioEngine.setBusRide(true)
    return () => audioEngine.setBusRide(false)
  }, [])

  // 몸짓 키: 버스 안에서도 손 흔들기, 인사, 웃기가 된다(걷는 키는 잠겨 있다).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.code === 'KeyQ') world.gestureLocalCharacter('wave')
      else if (event.code === 'KeyE') world.gestureLocalCharacter('bow')
      else if (event.code === 'KeyR') world.smileLocalCharacter()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // 둘러보기: 누른 채 끌면 방향이 바뀐다.
  useEffect(() => {
    const target = layer.current
    if (!target) return
    let dragging = false
    let lastX = 0
    let lastY = 0
    const down = (event: PointerEvent) => {
      dragging = true
      lastX = event.clientX
      lastY = event.clientY
    }
    const move = (event: PointerEvent) => {
      if (!dragging) return
      view.yaw -= (event.clientX - lastX) * 0.0045
      view.pitch = MathUtils.clamp(view.pitch + (event.clientY - lastY) * 0.0035, -0.55, 0.7)
      view.set = true
      lastX = event.clientX
      lastY = event.clientY
    }
    const up = () => {
      dragging = false
    }
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      view.back = MathUtils.clamp(view.back + event.deltaY * 0.0022, 0, CAMERA_BACK)
    }
    target.addEventListener('wheel', wheel, { passive: false })
    target.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      target.removeEventListener('wheel', wheel)
      target.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [])

  // 정류장에 섰다: 문이 열리고, 화면이 걷히고, 맵에서 걷기 시작한다.
  const onStopped = useCallback(() => {
    setPhase('arrived')
    audioEngine.dingDong()
    window.setTimeout(() => setPhase('leaving'), DOOR_OPEN_MS)
    window.setTimeout(() => {
      finishRide()
      document.body.style.cursor = ''
      setPhase('gone')
    }, DOOR_OPEN_MS + FADE_MS)
  }, [])

  const isFree = useCallback(
    (seat: number) => seat !== seating.mine && !seating.others.some((o) => o.seat === seat) && !seating.npcs.some((n) => n.seat === seat),
    [seating],
  )
  const localState = useCallback(() => world.getLocalCharacter(), [])

  // 1초에 그리는 장수: 절전이면 30장까지만(scene/frameRate.ts)
  const frameloop = useFrameloop()

  if (phase === 'gone') return null
  return (
    <div ref={layer} className={phase === 'leaving' ? 'ride-layer is-leaving' : 'ride-layer'}>
      <Canvas frameloop={frameloop} dpr={quality.pixelRatio()} camera={{ fov: 62, near: 0.08, far: 3200, position: [0, 2.6, 0] }}>
        <FrameCap />
        <ViewFit wide={62} tall={78} />
        <RideDriver mapReady={ready} onStopped={onStopped} />
        <RideScenery />
        <BusInterior to={trip.to} onPickSeat={pickSeat} isFree={isFree} />
        <Driver />
        <Passenger key={`me-${seating.mine}`} seat={seating.mine} look={trip.look} state={localState} local />
        {seating.others.map((other) => (
          <Passenger key={`${other.id}-${other.seat}`} seat={other.seat} look={other.state.look} state={() => other.state} />
        ))}
        {seating.npcs.map((npc) => (
          <Passenger key={`npc-${npc.seat}`} seat={npc.seat} look={npc.look} wavesBack />
        ))}
        <RideCamera />
        {effects && <Effects />}
      </Canvas>

      <div className="ride-top" role="status" aria-live="polite">
        {phase === 'ride' ? (
          <>
            <span>다음 정류장</span>
            <b>{stopName(trip.to)}</b>
          </>
        ) : (
          <>
            <b>{stopName(trip.to)}</b>
            <span>에 도착했습니다</span>
          </>
        )}
      </div>
      <div className="ride-from">{stopName(trip.from)} 출발</div>
      {IS_TOUCH ? (
        <>
          <div className="ride-hint">끌어서 둘러보기 · 빈자리를 누르면 옮겨 앉기</div>
          {/* 터치 화면: 몸짓 버튼. 누른 것이 둘러보기로 번지지 않게 여기서 멈춘다 */}
          <div className="touch-actions" onPointerDown={(e) => e.stopPropagation()}>
            <button type="button" className="touch-button" onClick={() => world.gestureLocalCharacter('wave')}>
              손 흔들기
            </button>
            <button type="button" className="touch-button" onClick={() => world.gestureLocalCharacter('bow')}>
              인사
            </button>
            <button type="button" className="touch-button" onClick={() => world.smileLocalCharacter()}>
              웃기
            </button>
          </div>
        </>
      ) : (
        <div className="ride-hint">끌어서 둘러보기 · 휠로 다가가기 · 빈자리를 누르면 옮겨 앉기 · Q 손 흔들기 · E 인사 · R 웃기</div>
      )}
      {/* 처음에는 어두웠다가 밝아진다: 타기 전 화면이 어두워진 데서 이어진다 */}
      <div className="ride-cover" aria-hidden="true" />
    </div>
  )
}
