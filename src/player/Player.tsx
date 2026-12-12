/**
 * 내 캐릭터: 입력을 읽어 걷고 몸짓을 하며, 3인칭 카메라가 뒤를 따라간다.
 */
import { filmShot } from '../film/filmShot'
import { readAdminLook } from '../admin/adminLook'
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  AdditiveBlending,
  Color,
  MathUtils,
  Plane,
  Raycaster,
  Vector2,
  Vector3,
  type Group,
  type PerspectiveCamera,
  type Mesh,
  type MeshBasicMaterial,
} from 'three'
import { flyMode } from '../admin/flyMode'
import { isEating } from '../world/activity'
import { LIE_DOWN_SECONDS } from '../world/angels'
import { audioEngine } from '../audio/audioEngine'
import { Character, createMotion } from '../character/Character'
import { createFeel, syncMotion } from '../character/motionFromState'
import { input } from '../input/input'
import { env } from '../scene/env'
import { introCameraPull } from '../scene/intro'
import { RiddenBike } from '../scene/props/Bikes'
import { RiddenSled } from '../scene/props/SledHill'
import { requestSpot } from '../scene/warmLight'
import {
  BIKE_SLIP_MAX,
  BIKE_SPEED,
  BIKE_TURN_SPEED,
  getShown,
  OLD_SERVER_BIKE_SPEED,
  pedalTurn,
  rearSeatOf,
  setShown,
  TANDEM_PAIR_SPEED,
  TANDEM_SPEED,
} from '../world/bikes'
import { getTrip } from '../world/busTrip'
import { inRinkArea, isOnIce, SKATE_FAST_SPEED, SKATE_GLIDE, SKATE_PUSH, SKATE_SPEED, skatePartner, SPIN_RATE } from '../world/skate'
import {
  inSledRun,
  onSledHill,
  OLD_SERVER_SLED_SPEED,
  SLED,
  SLED_DRAG,
  SLED_HEADING,
  SLED_MIN_SPEED,
  SLED_PAIR_SPEED,
  SLED_PULL,
  SLED_SPEED,
  SLED_STARTS,
  SLED_STEER_HALF,
  SLED_STEER_SPEED,
  sledAtPile,
  sledRearSeat,
  sledSlope,
  sledWaiting,
} from '../world/sled'
import { randomLook } from '../world/characters'
import {
  canStand,
  clearLine,
  findPath,
  groundHeight,
  isOnStairs,
  isSolid,
  lastMoveBlock,
  moveWithCollision,
  noteBlock,
  PATH_MARGIN,
  snapToWalkable,
  SPAWN_POINT,
  terrainAbove,
} from '../world/walkArea'
import { BUS_STOP, BUS_STOP_SHAPE, busStopPoint } from '../world/places'
import { viewPoint } from '../world/viewPoint'
import { world, type Interactable } from '../world/worldState'
import { worldNow } from '../world/time'

/** 걷는 속도(m/s). 광장 끝에서 끝까지 1분 남짓 걸린다. */
const WALK_SPEED = 1.9
/** 달리는 속도(m/s). Shift를 누른 채 움직이거나, 같은 곳을 두 번 클릭하면 달린다. 조용한 곳이라 너무 빠르지 않게 둔다. */
const RUN_SPEED = 3.2
/** 충돌 계산에 쓰는 몸 반지름(m) */
const BODY_RADIUS = 0.4
/** 한 걸음의 길이(m) */
const STEP_LENGTH = 0.55
/** 달릴 때의 한 걸음(m) */
const RUN_STEP_LENGTH = 0.85
/** 이 시간(ms) 안에 다시 클릭하면 '두 번 클릭'으로 본다 */
const DOUBLE_CLICK_MS = 450

/** 카메라가 캐릭터에서 떨어진 거리(m): 처음 값과, 줌으로 바꿀 수 있는 범위 */
const CAMERA_DISTANCE = 6.5
const CAMERA_DISTANCE_MIN = 2.5
const CAMERA_DISTANCE_MAX = 14
/** 키보드(+, -)로 줌 하는 빠르기 */
const KEY_ZOOM_SPEED = 1.1
/** 카메라가 바라보는 높이: 캐릭터 머리보다 조금 위를 봐서 하늘이 넉넉히 보이게 한다. */
const CAMERA_TARGET_HEIGHT = 1.7
/** 마우스 1픽셀당 시점이 도는 각도 */
const LOOK_SENSITIVITY = 0.005
/** 방향키로 시점이 도는 빠르기(라디안/초): 좌우, 위아래 */
const TURN_SPEED = 1.7
const TILT_SPEED = 0.9
/** 카메라 높낮이 각도의 한계 (라디안) */
const PITCH_MIN = -0.34
const PITCH_MAX = 1.15

/** 관리자의 날아다니기: 빠르기(m/s), Shift를 눌렀을 때의 빠르기, 휠 한 칸에 나아가는 거리의 배율 */
const FLY_SPEED = 14
const FLY_FAST_SPEED = 55
const FLY_WHEEL = 45
/** 날 때 올려다보고 내려다볼 수 있는 한계 (라디안): 거의 똑바로 위아래까지 */
const FLY_PITCH_LIMIT = 1.5
/** 날 수 있는 높이의 범위(m)와, 맵 가운데에서 벗어날 수 있는 거리(m) */
const FLY_HEIGHT_MIN = -6.5
const FLY_HEIGHT_MAX = 600
const FLY_RANGE = 1500
/** 날 때 땅에서 띄워 두는 높이(m) */
const FLY_CLEARANCE = 0.8

/** 자전거의 앞등이 길에 드리우는 빛의 색 */
const BIKE_LAMP = new Color('#ffe2b0')

/** 두 각도 사이의 가장 짧은 회전량 (-파이 ~ +파이) */
function shortestAngle(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}


/**
 * 테스트용: 주소에 ?look=방위,기울기 를 붙이면 카메라가 그 쪽을 보며 시작한다.
 * 방위는 도(0 = 북, 90 = 동, 180 = 남, 270 = 서), 기울기는 내려다보는 각도(도)다.
 */
/** 처음 서는 자리. 버스를 타고 왔으면 정류장의 문 앞에서, 대기소 쪽을 보며 시작한다 */
function startPose(): { x: number; z: number; heading: number } {
  if (!getTrip()) return SPAWN_POINT
  const door = busStopPoint(BUS_STOP_SHAPE.board.forward, BUS_STOP_SHAPE.board.right)
  return { x: door.x, z: door.z, heading: BUS_STOP.heading + Math.PI }
}

function startView(): { yaw: number; pitch: number } {
  const param = new URLSearchParams(window.location.search).get('look')
  const [compass, tilt] = param ? param.split(',').map(Number) : [NaN, NaN]
  return {
    // 따로 정하지 않으면 캐릭터의 등 뒤에서 본다(첫 맵에서는 동쪽에 서서 서쪽의 흥인지문을 본다).
    yaw: Number.isFinite(compass) ? (-compass * Math.PI) / 180 : startPose().heading + Math.PI,
    pitch: Number.isFinite(tilt) ? (tilt * Math.PI) / 180 : 0.17,
  }
}

export function Player() {
  const { camera, gl } = useThree()
  const group = useRef<Group>(null)
  const marker = useRef<Mesh>(null)

  // 입장할 때 목도리와 모자 색이 무작위로 정해진다. 버스를 타고 왔으면 타기 전의 차림 그대로다.
  // 관리자가 옷을 골라 두었으면(관리자 패널의 "옷") 그 모자와 목도리를 입는다. 닉네임은 그대로 무작위다.
  const look = useMemo(() => {
    const base = getTrip()?.look ?? randomLook()
    const chosen = readAdminLook()
    return chosen ? { ...base, ...chosen } : base
  }, [])
  const motion = useMemo(createMotion, [])
  const feel = useMemo(createFeel, [])

  const state = useRef({
    position: new Vector3(startPose().x, 0, startPose().z),
    /** 캐릭터가 바라보는 방향. 0이면 +z(남쪽), -파이/2면 -x(서쪽, 흥인지문 쪽) */
    heading: startPose().heading,
    /** 카메라가 캐릭터 둘레의 어느 쪽에 있는지. 파이/2면 동쪽에 서서 서쪽(흥인지문)을 본다. */
    cameraYaw: startView().yaw,
    cameraPitch: startView().pitch,
    /** 부드럽게 따라가는 카메라 중심점 */
    cameraTarget: new Vector3(startPose().x, CAMERA_TARGET_HEIGHT, startPose().z),
    lastStep: 0,
    /** 클릭해서 가고 있는 목적지 (없으면 null) */
    goal: null as { x: number; z: number } | null,
    /** 목적지까지 장애물을 돌아가며 거쳐 갈 점들. 마지막 점이 목적지다 */
    path: [] as { x: number; z: number }[],
    /** 가다가 막혀서 길을 다시 찾아본 적이 있는지 (한 번만 다시 찾는다) */
    replanned: false,
    /** 클릭한 목적지까지 달려갈지 (두 번 클릭했을 때) */
    runToGoal: false,
    /** 클릭한 물건(선물 상자 등): 그 앞에 닿으면 쓴다 */
    useOnArrival: null as Interactable | null,
    lastClickMs: 0,
    /** 목적지로 가다가 막혀 있던 시간(초) */
    blockedSeconds: 0,
    /** 목적지 표시가 보이는 정도 (0~1) */
    markerShown: 0,
    /** 지금 카메라가 떨어져 있는 거리. 건물에 막히면 줄어든다. */
    cameraDistance: CAMERA_DISTANCE,
    /** 줌으로 고른 거리와, 그 값을 부드럽게 따라가는 거리 */
    zoomGoal: CAMERA_DISTANCE,
    zoomShown: CAMERA_DISTANCE,
    /** 눈 천사: 눕기 시작한 시각. 라면: 마지막으로 후루룩 소리를 낸 젓가락의 번호 */
    liedAtMs: 0,
    lastSip: -1,
    /** 자전거: 지금 빠르기(m/s)와, 마지막 바퀴 자국을 찍은 뒤 간 거리(m) */
    rideSpeed: 0,
    /** 자전거가 실제로 나아가는 쪽(라디안). 눈길에서 급하게 꺾으면 몸이 향한 쪽보다 조금 늦게 따라온다 */
    rideDir: 0,
    rideTrack: 0,
    /** 스케이트: 미끄러지는 속도(m/s), 지난 장면에 얼음 위였는지, 마지막으로 비틀거린 시각 */
    skateVX: 0,
    skateVZ: 0,
    wasOnIce: false,
    wobbleAt: 0,
    /** 눈썰매: 출발했는지, 좌우로 흐르는 속도(m/s) */
    sledGo: false,
    sledVZ: 0,
    /** 같이 돌기: 도는 원의 가운데와 반지름, 시작한 각도와 시각. 돌고 있지 않으면 null */
    spin: null as { x: number; z: number; radius: number; angle: number; atMs: number } | null,
    /** 불꽃놀이가 시작될 때 시점을 들어 올리는 연출에 쓰는 값 */
    fireworksSeen: false,
    seatedLift: false,
    liftPitchUntil: 0,
    /** 관리자의 날아다니기: 지난 장면에 날고 있었는지, 카메라의 자리, 내려다보는 각도 */
    flying: false,
    flyPosition: new Vector3(),
    flyPitch: 0,
  })
  const scratch = useMemo(
    () => ({
      move: { x: 0, y: 0 },
      turn: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      click: new Vector2(),
      raycaster: new Raycaster(),
      ground: new Plane(new Vector3(0, 1, 0), 0),
      hit: new Vector3(),
    }),
    [],
  )

  // 3D 화면 위에서의 키보드와 마우스 입력을 받기 시작한다.
  useEffect(() => input.attach(gl.domElement), [gl])

  // 세계에 내 캐릭터를 들여보낸다.
  useEffect(() => {
    const start = startPose()
    world.enterLocalCharacter(look, start.x, start.z, start.heading)
    return () => world.leaveLocalCharacter()
  }, [look])

  useFrame((frame, delta) => {
    const dt = Math.min(delta, 0.05)
    const s = state.current
    const now = worldNow()
    const me = world.getCharacters().find((c) => c.isLocal)
    const gesture = me ? world.getActiveGesture(me, now) : null
    // 눈사람을 짓는 3초, 넘어져 있는 동안, 같이 도는 동안은 스스로 움직이지 않는다.
    const busy = gesture === 'build' || gesture === 'fall' || gesture === 'spin' || gesture === 'crash'

    // 동시 접속: 서버가 내 위치를 받아들이지 않았으면(너무 빨랐거나 자리가 찼을 때) 알려 준 자리로 돌아간다.
    const corrected = world.consumeCorrection()
    // (예전 판 서버는 얼음 위와 눈 언덕의 자리를 받아 주지 않을 수 있다. 그때는 되돌리지 않고 혼자 탄다)
    const playArea = isOnIce(s.position.x, s.position.z) || (me?.ride === 'sled' && inSledRun(s.position.x, s.position.z))
    if (corrected && !(playArea && !world.knowsPlayAreas())) {
      s.position.set(corrected.x, s.position.y, corrected.z)
      s.goal = null
      noteBlock('server')
    }

    // 관리자의 날아다니기: 켜는 순간, 지금 카메라가 있는 자리에서 날기 시작한다.
    if (flyMode.isOn() && !flyMode.isAllowed()) flyMode.set(false)
    const flying = flyMode.isOn()
    if (flying && !s.flying) {
      s.flyPosition.copy(camera.position)
      s.flyPitch = s.cameraPitch
    }
    s.flying = flying

    // 1) 시점: 방향키나 드래그로 카메라가 캐릭터 둘레를 돈다. (날 때는 카메라가 제자리에서 고개를 돌린다)
    const turn = input.getTurn(scratch.turn)
    const drag = input.consumeLook(scratch.look)
    s.cameraYaw -= turn.x * TURN_SPEED * dt + drag.x * LOOK_SENSITIVITY
    const tilt = -turn.y * TILT_SPEED * dt + drag.y * LOOK_SENSITIVITY
    if (flying) s.flyPitch = MathUtils.clamp(s.flyPitch + tilt, -FLY_PITCH_LIMIT, FLY_PITCH_LIMIT)
    else s.cameraPitch = MathUtils.clamp(s.cameraPitch + tilt, PITCH_MIN, PITCH_MAX)
    // 줌: 휠, 두 손가락 벌리기, + 와 - 키. 한 번에 일정한 비율로 가까워지고 멀어진다. (날 때는 보는 쪽으로 나아가고 물러난다)
    const zoomBy = input.consumeZoom() + input.getZoomHeld() * KEY_ZOOM_SPEED * dt
    if (zoomBy !== 0 && !flying) s.zoomGoal = MathUtils.clamp(s.zoomGoal * Math.exp(zoomBy), CAMERA_DISTANCE_MIN, CAMERA_DISTANCE_MAX)
    s.zoomShown = MathUtils.damp(s.zoomShown, s.zoomGoal, 9, dt)
    // 불꽃놀이가 시작되면 시점을 한 번 살짝 들어 하늘이 보이게 한다(그 뒤로는 마음대로 움직일 수 있다).
    const fireworks = world.isFireworksOn(now)
    if (fireworks && !s.fireworksSeen) s.liftPitchUntil = now + 2500
    s.fireworksSeen = fireworks
    if (now < s.liftPitchUntil && turn.y === 0 && drag.y === 0) {
      s.cameraPitch = MathUtils.damp(s.cameraPitch, Math.min(s.cameraPitch, -0.22), 2.5, dt)
    }
    // 불꽃놀이 동안 자리에 앉으면(벤치, 그네, 눈밭) 시점이 하늘 쪽으로 조금 더 올라간다.
    const seatedNow = world.getLocalSpot()?.kind === 'seat'
    if (fireworks && seatedNow && !s.seatedLift) s.liftPitchUntil = Math.max(s.liftPitchUntil, now + 3000)
    s.seatedLift = fireworks && seatedNow
    if (s.seatedLift && now < s.liftPitchUntil && turn.y === 0 && drag.y === 0) {
      s.cameraPitch = MathUtils.damp(s.cameraPitch, Math.min(s.cameraPitch, -0.36), 2.5, dt)
    }

    // 자리에서 일어난다: 앉아 있었다면 의자 앞으로 나온다.
    const standUp = () => {
      const exit = world.leaveLocalSpot()
      if (exit && snapToWalkable(exit, BODY_RADIUS)) s.position.set(exit.x, s.position.y, exit.z)
    }
    let spot = world.getLocalSpot()

    // 자전거에서 내린다. 자전거가 그 자리에 서 있으니(뒷자리에서 내릴 때도) 자전거의 옆으로 내려선다.
    const dismount = () => {
      if (!world.leaveRide()) return
      s.rideSpeed = 0
      motion.lean = 0
      for (const side of [-0.9, 0.9]) {
        const x = s.position.x + Math.cos(s.heading) * side
        const z = s.position.z - Math.sin(s.heading) * side
        if (canStand(x, z, BODY_RADIUS)) {
          s.position.x = x
          s.position.z = z
          return
        }
      }
      snapToWalkable(s.position, BODY_RADIUS)
    }

    // 2) 몸짓 키와 자리 쓰기 키
    for (const action of input.consumeActions()) {
      if (action === 'fly') {
        // 관리자만: 날아다니기를 켜고 끈다(권한이 없으면 아무 일도 일어나지 않는다).
        flyMode.toggle()
      } else if (flying) {
        // 나는 동안에는 Q와 E가 오르내리는 키다. 스페이스는 카메라 아래에 캐릭터를 내려놓는다.
        if (action === 'use') flyMode.requestLanding()
      } else if (action === 'use') {
        if (me?.lie) {
          // 눈 위에 누워 있었다: 일어난다(휘저었으면 천사 자국이 남는다).
          world.setLocalLie(0)
        } else if (spot) {
          standUp()
          spot = null
        } else if (me?.ride === 'sled' || me?.ride === 'sledback') {
          // 눈썰매: 꼭대기에서 출발하기 전에만 내릴 수 있다(내려가는 동안에는 끝까지 간다).
          const driver = me.ride === 'sled' ? me : me.rideWith ? world.getCharacter(me.rideWith) : undefined
          if (!driver || sledWaiting(getShown(driver.id) ?? driver)) dismount()
        } else if (me?.ride) {
          dismount()
        } else {
          // 가까운 것을 쓴다: 선물 상자 열기, 자전거 타기, 또는 자리 쓰기(앉기, 손 쬐기, 음식 받기, 연주하기)
          const target = world.getNearbyUse()
          if (target && 'item' in target) {
            if (world.useInteractable(target.item) && me) {
              if (target.item.kind === 'donate') audioEngine.coin()
              s.goal = null
              s.heading = me.heading
              s.rideSpeed = 0
            }
            continue
          }
          const used = world.useNearbySpot()
          if (used && me) {
            s.goal = null
            s.heading = me.heading
            if (used.kind === 'seat' || used.kind === 'instrument' || used.kind === 'pose') s.position.set(used.x, s.position.y, used.z)
            spot = world.getLocalSpot()
          }
        }
      } else if (action === 'build') {
        // 앉은 채로, 자전거를 탄 채로는 눈사람을 지을 수 없다.
        if (!spot && !me?.ride && world.buildSnowman()) s.goal = null
      } else if (action === 'smile') {
        world.smileLocalCharacter()
      } else if (action === 'crouch') {
        // 쪼그려 앉기(고양이를 부른다): 다시 누르거나 움직이면 일어난다. 얼음 위에서는 하지 않는다.
        if (!spot && !me?.ride && !gesture && !isOnIce(s.position.x, s.position.z)) {
          if (world.setLocalCrouch(!me?.crouch)) s.goal = null
        }
      } else if (action === 'angel') {
        if (spot?.swing !== undefined) {
          // 그네에 앉아 있을 때: 발을 굴러 잠깐 더 크게 흔든다.
          world.gestureLocalCharacter('swing')
        } else if (!spot && !me?.ride && !me?.lie && !gesture && !isOnIce(s.position.x, s.position.z)) {
          // 눈 천사: 눈이 쌓인 곳에서 뒤로 눕는다. 누운 채로 X를 누르고 있으면 팔다리를 휘젓는다.
          if (world.setLocalLie(1)) {
            s.goal = null
            s.liedAtMs = now
            audioEngine.footstep()
          }
        }
      } else if (action === 'clap') {
        // 박수: 악사 앞에서 치면 악사가 인사로 답한다.
        if (!spot && !me?.ride && world.gestureLocalCharacter('clap')) audioEngine.clap()
      } else if (action === 'bell') {
        // 자전거를 운전하는 동안에만 벨이 울린다.
        world.ringLocalBell()
      } else {
        world.gestureLocalCharacter(action)
      }
    }
    // 날다가 내려서기: 카메라 아래에서 가장 가까운 걸을 수 있는 자리로 캐릭터를 옮기고, 날기를 끝낸다.
    if (flying && flyMode.consumeLanding()) {
      const landing = { x: s.flyPosition.x, z: s.flyPosition.z }
      if (!world.allowsAdminJump()) {
        flyMode.say('서버가 아직 예전 판이라 내려설 수 없어요 (V로 돌아갈 수 있어요)')
      } else if (!snapToWalkable(landing, BODY_RADIUS)) {
        flyMode.say('이 아래에는 걸을 수 있는 자리가 없어요')
      } else {
        if (spot) {
          world.leaveLocalSpot()
          spot = null
        }
        if (me?.ride) dismount()
        s.position.set(landing.x, groundHeight(landing.x, landing.z), landing.z)
        s.goal = null
        s.path = []
        s.useOnArrival = null
        s.cameraTarget.set(landing.x, s.position.y + CAMERA_TARGET_HEIGHT, landing.z)
        s.cameraPitch = MathUtils.clamp(s.flyPitch, PITCH_MIN, PITCH_MAX)
        world.jumpLocalCharacter(landing.x, landing.z, s.heading)
        flyMode.set(false)
      }
    }

    // 앉아 있거나 연주하는 동안은 그 자리에 머문다. 걸으려 하면 일어난다.
    const seated = !!spot && spot.kind !== 'warm'

    // 2인용 자전거의 뒷자리: 운전하는 사람이 화면에 보이는 자리를 그대로 따라간다. 스스로 움직이지는 않는다.
    let passenger = false
    if (me?.ride === 'back' || me?.ride === 'sledback') {
      const driver = me.rideWith ? world.getCharacter(me.rideWith) : undefined
      if (!driver || driver.ride !== (me.ride === 'back' ? 'tandem' : 'sled')) {
        if (me.ride === 'sledback' && sledAtPile(s.position.x - 1)) {
          // 썰매가 눈 더미에 박혔다: 나도 함께 눈에 박혔다가 털고 일어난다.
          world.leaveRide()
          world.gestureLocalCharacter('crash', true)
          audioEngine.footstep()
        } else {
          // 운전하던 사람이 내렸거나 나갔다: 자전거가 사라지고 나도 내린다.
          dismount()
        }
      } else {
        passenger = true
        const pose = getShown(driver.id)
        const seat = me.ride === 'back' ? rearSeatOf(pose ?? driver) : sledRearSeat(pose ?? driver)
        s.position.x = seat.x
        s.position.z = seat.z
        s.heading = (pose ?? driver).heading
        if (pose) {
          motion.stride = pose.stride
          motion.lean = pose.lean
        }
        s.goal = null
        s.useOnArrival = null
      }
    }

    // 3) 땅을 클릭하면 그 자리가 목적지가 된다.
    if (input.consumeClick(scratch.click) && !busy && !passenger && !flying) {
      // 빠르게 두 번 클릭하면 그 자리까지 달려간다.
      const clickedAt = performance.now()
      s.runToGoal = clickedAt - s.lastClickMs < DOUBLE_CLICK_MS
      s.lastClickMs = clickedAt
      if (spot) {
        standUp()
        spot = null
      }
      // 캐릭터가 선 높이의 평면과 만나는 점을 클릭한 자리로 본다.
      scratch.ground.constant = -s.position.y
      scratch.raycaster.setFromCamera(scratch.click, camera)
      // 선물 상자 같은 물건을 직접 클릭했으면: 닿는 거리면 바로 쓰고, 멀면 그 앞까지 걸어가서 쓴다.
      const ray = scratch.raycaster.ray
      const pointed = world.getInteractableOnRay(ray.origin.x, ray.origin.y, ray.origin.z, ray.direction.x, ray.direction.y, ray.direction.z)
      s.useOnArrival = null
      if (pointed && Math.hypot(pointed.x - s.position.x, pointed.z - s.position.z) <= pointed.reach) {
        if (world.useInteractable(pointed) && me) s.heading = me.heading
        s.goal = null
      } else if (pointed) {
        // 물건 쪽으로, 닿는 거리의 조금 안쪽까지 간다.
        const away = Math.hypot(s.position.x - pointed.x, s.position.z - pointed.z)
        const stop = Math.min(pointed.reach * 0.7, 1.4)
        const goal = { x: pointed.x + ((s.position.x - pointed.x) / away) * stop, z: pointed.z + ((s.position.z - pointed.z) / away) * stop }
        if (snapToWalkable(goal, BODY_RADIUS)) {
          s.goal = goal
          s.blockedSeconds = 0
          s.replanned = false
          s.path = findPath(s.position, goal, BODY_RADIUS, world.getSnowmanObstacles()) ?? [goal]
          s.goal = s.path[s.path.length - 1]
          s.useOnArrival = pointed
        }
      } else if (scratch.raycaster.ray.intersectPlane(scratch.ground, scratch.hit)) {
        // 갈 수 없는 곳을 눌렀으면 가장 가까운 갈 수 있는 자리로 바꾼다.
        const goal = { x: scratch.hit.x, z: scratch.hit.z }
        if (snapToWalkable(goal, BODY_RADIUS)) {
          s.goal = goal
          s.blockedSeconds = 0
          s.replanned = false
          // 나무나 소품, 건물의 모퉁이를 돌아가는 길을 찾는다. 찾지 못하면 그쪽으로 곧장 걸어 본다.
          s.path = findPath(s.position, goal, BODY_RADIUS, world.getSnowmanObstacles()) ?? [goal]
          // 끝까지 갈 수 없는 곳이면, 갈 수 있는 데까지만 간다.
          s.goal = s.path[s.path.length - 1]
        }
      }
    }

    // 4) 이동 방향 정하기: 키보드가 우선이고, 없으면 클릭한 목적지로 간다.
    const move = input.getMove(scratch.move)
    let dirX = 0
    let dirZ = 0
    if (flying) {
      // 날아다니기: W와 S는 보는 쪽으로(위아래까지) 나아가고 물러난다. A와 D는 옆으로, E와 Q는 곧게 위아래로 간다.
      const flat = Math.cos(s.flyPitch)
      const lookX = -Math.sin(s.cameraYaw) * flat
      const lookY = -Math.sin(s.flyPitch)
      const lookZ = -Math.cos(s.cameraYaw) * flat
      const step = (input.isRunHeld() ? FLY_FAST_SPEED : FLY_SPEED) * dt
      const ahead = move.y * step - zoomBy * FLY_WHEEL
      const fly = s.flyPosition
      fly.x = MathUtils.clamp(fly.x + lookX * ahead + Math.cos(s.cameraYaw) * move.x * step, -FLY_RANGE, FLY_RANGE)
      fly.z = MathUtils.clamp(fly.z + lookZ * ahead - Math.sin(s.cameraYaw) * move.x * step, -FLY_RANGE, FLY_RANGE)
      fly.y = MathUtils.clamp(fly.y + lookY * ahead + input.getLift() * step, FLY_HEIGHT_MIN, FLY_HEIGHT_MAX)
      // 땅속으로는 들어가지 않는다(건물 속은 지나갈 수 있다).
      if (terrainAbove(fly.x, fly.z, fly.y - FLY_CLEARANCE)) fly.y = groundHeight(fly.x, fly.z) + FLY_CLEARANCE
      // 촬영용: 정해 준 자리와 방향이 있으면 그것을 따른다(film/filmShot.ts).
      if (filmShot.on) {
        fly.set(filmShot.x, filmShot.y, filmShot.z)
        s.cameraYaw = filmShot.yaw
        s.flyPitch = filmShot.pitch
        // 화각을 따로 정했으면 그것을 쓴다(썸네일처럼 당겨 찍는 구도).
        const lens = camera as PerspectiveCamera
        if (filmShot.fov > 0 && lens.isPerspectiveCamera && lens.fov !== filmShot.fov) {
          lens.fov = filmShot.fov
          lens.updateProjectionMatrix()
        }
      }
    } else if (!busy && !passenger && (move.x !== 0 || move.y !== 0)) {
      if (spot) {
        standUp()
        spot = null
      }
      // 화면이 보는 방향을 기준으로 앞뒤좌우를 정한다.
      s.goal = null
      s.useOnArrival = null
      const forwardX = -Math.sin(s.cameraYaw)
      const forwardZ = -Math.cos(s.cameraYaw)
      dirX = forwardX * move.y + Math.cos(s.cameraYaw) * move.x
      dirZ = forwardZ * move.y - Math.sin(s.cameraYaw) * move.x
    } else if (!busy && !passenger && s.goal) {
      // 자전거는 제자리에서 돌 수 없어서, 거쳐 갈 점과 목적지에 조금 넉넉하게 닿은 것으로 본다.
      const loose = me?.ride ? 0.4 : 0
      // 거쳐 갈 점에 닿으면 다음 점으로 넘어간다.
      while (s.path.length > 1) {
        const near = Math.hypot(s.path[0].x - s.position.x, s.path[0].z - s.position.z)
        // 다음 점까지 곧게 갈 수 있게 되면 모퉁이를 끝까지 찍지 않고 넘어간다.
        if (near < 0.3 + loose || (near < 1.5 && clearLine(s.position.x, s.position.z, s.path[1].x, s.path[1].z, BODY_RADIUS + PATH_MARGIN))) s.path.shift()
        else break
      }
      if (s.blockedSeconds > 0.6 && !s.replanned) {
        // 가는 길에 무언가(새로 생긴 눈사람 등)가 막고 있다: 길을 한 번 다시 찾아본다.
        s.replanned = true
        s.blockedSeconds = 0
        s.path = findPath(s.position, s.goal, BODY_RADIUS, world.getSnowmanObstacles()) ?? []
        if (s.path.length > 0) s.goal = s.path[s.path.length - 1]
      }
      const next = s.path[0]
      const dx = next ? next.x - s.position.x : 0
      const dz = next ? next.z - s.position.z : 0
      const dist = Math.hypot(dx, dz)
      if (!next || (s.path.length === 1 && dist < 0.12 + loose) || s.blockedSeconds > 0.6) {
        // 도착했거나, 장애물에 막혀 더 갈 수 없다.
        s.goal = null
        s.path = []
        // 물건을 클릭해서 온 것이면, 닿는 거리에 들어왔을 때 쓴다.
        const arrived = s.useOnArrival
        s.useOnArrival = null
        if (arrived && Math.hypot(arrived.x - s.position.x, arrived.z - s.position.z) <= arrived.reach) {
          if (world.useInteractable(arrived) && me) s.heading = me.heading
        }
      } else if (dist > 0) {
        dirX = dx / dist
        dirZ = dz / dist
      }
    }

    const driving = me?.ride === 'solo' || me?.ride === 'tandem'
    const wantMove = dirX !== 0 || dirZ !== 0
    // 눈 천사: 다 누운 뒤에는 X를 누르고 있는 동안 팔다리를 휘젓는다. 움직이려 하면 일어난다.
    if (me?.lie) {
      if (wantMove || spot || me.ride) world.setLocalLie(0)
      else if (now - s.liedAtMs > LIE_DOWN_SECONDS * 1000) world.setLocalLie(input.isHeld('KeyX') ? 2 : 1)
    }
    // 라면을 먹는 동안: 한 젓가락마다 후루룩 소리
    if (me && isEating(me, now)) {
      const sip = Math.floor(now / 2400 - 0.2)
      if (sip !== s.lastSip) {
        s.lastSip = sip
        audioEngine.slurp()
      }
    }
    // 움직이거나, 자리에 앉거나, 무엇을 타면 쪼그려 앉기는 풀린다.
    if (me?.crouch && (wantMove || spot || me.ride || gesture)) world.setLocalCrouch(false)
    const sledding = me?.ride === 'sled' && !!SLED
    const moving = wantMove && !(seated && spot) && !driving && !sledding
    // 달리기: 키보드로 움직일 때는 Shift, 클릭으로 갈 때는 두 번 클릭.
    const running = moving && (s.goal ? s.runToGoal : input.isRunHeld())
    if (sledding && me && SLED) {
      if (!s.sledGo) {
        // 꼭대기: 가장 가까운 썰매 자리로 옮겨 앉는다. 앞으로 가는 키(또는 땅 클릭)로 출발한다.
        let start = SLED_STARTS[0]
        for (const p of SLED_STARTS) if (Math.hypot(p.x - s.position.x, p.z - s.position.z) < Math.hypot(start.x - s.position.x, start.z - s.position.z)) start = p
        const away = Math.hypot(start.x - s.position.x, start.z - s.position.z)
        const reach = Math.min(3 * dt, away)
        if (away > 0.001) {
          s.position.x += ((start.x - s.position.x) / away) * reach
          s.position.z += ((start.z - s.position.z) / away) * reach
        }
        s.heading += shortestAngle(s.heading, SLED_HEADING) * Math.min(dt * 8, 1)
        s.rideSpeed = 0
        s.sledVZ = 0
        if (wantMove && away < 0.1) {
          s.sledGo = true
          s.rideSpeed = SLED_MIN_SPEED
          audioEngine.footstep()
        }
      } else {
        // 비탈이 끄는 만큼 빨라지고, 평지에서는 서서히 느려진다. 둘이 타면 조금 더 빠르다.
        const pair = world.hasPassenger()
        let top = pair ? SLED_PAIR_SPEED : SLED_SPEED
        if (!world.knowsPlayAreas()) top = Math.min(top, OLD_SERVER_SLED_SPEED)
        const pull = SLED_PULL * (pair ? 1.12 : 1) * sledSlope(s.position.x, s.position.z)
        s.rideSpeed = MathUtils.clamp(s.rideSpeed + (pull - SLED_DRAG * s.rideSpeed) * dt, SLED_MIN_SPEED, top)
        // 좌우로만 조금 방향을 잡을 수 있다.
        s.sledVZ = MathUtils.damp(s.sledVZ, wantMove ? MathUtils.clamp(dirZ, -1, 1) * SLED_STEER_SPEED : 0, 4, dt)
        const z = MathUtils.clamp(s.position.z + s.sledVZ * dt, SLED.z - SLED_STEER_HALF, SLED.z + SLED_STEER_HALF)
        if (z === s.position.z) s.sledVZ = 0
        s.position.z = z
        s.position.x -= s.rideSpeed * dt
        s.heading = Math.atan2(-s.rideSpeed, s.sledVZ)
        motion.roll += s.rideSpeed * dt
        motion.lean = MathUtils.damp(motion.lean, -s.sledVZ * 0.1, 6, dt)
        audioEngine.setSkate((s.rideSpeed / SLED_SPEED) * 0.7)
        if (sledAtPile(s.position.x)) {
          // 눈 더미에 푹 박힌다. 눈을 털고 일어나면 썰매는 꼭대기로 돌아간다.
          world.leaveRide()
          world.gestureLocalCharacter('crash', true)
          audioEngine.setSkate(0)
          audioEngine.footstep()
          s.rideSpeed = 0
          s.sledGo = false
          motion.lean = 0
        }
      }
      s.goal = null
      s.useOnArrival = null
    } else if (driving && me) {
      // 자전거: 몸이 향한 쪽으로만 나아가고, 가려는 쪽으로 서서히 방향을 튼다. 서서히 빨라지고 서서히 멈춘다.
      let top = me.ride === 'solo' ? BIKE_SPEED : world.hasPassenger() ? TANDEM_PAIR_SPEED : TANDEM_SPEED
      if (!world.allowsBikeSpeed()) top = Math.min(top, OLD_SERVER_BIKE_SPEED)
      let target = 0
      let turned = 0
      if (wantMove) {
        const diff = shortestAngle(s.heading, Math.atan2(dirX, dirZ))
        turned = MathUtils.clamp(diff, -BIKE_TURN_SPEED * dt, BIKE_TURN_SPEED * dt)
        s.heading += turned
        // 크게 꺾을 때는 속도를 줄여서 좁게 돈다.
        target = top * Math.max(0.2, Math.cos(diff))
        // 목적지에 다 와 가면 속도를 줄인다.
        if (s.goal && s.path.length <= 1) target = Math.min(target, Math.hypot(s.goal.x - s.position.x, s.goal.z - s.position.z) * 2.2 + 0.7)
      }
      s.rideSpeed = MathUtils.damp(s.rideSpeed, target, target > s.rideSpeed ? 1.8 : 3.2, dt)
      if (!wantMove && s.rideSpeed < 0.15) s.rideSpeed = 0
      // 눈길: 빠르게 달리며 급하게 꺾을수록 바퀴가 덜 물려서, 나아가는 쪽이 몸보다 늦게 따라온다(살짝 미끄러진다).
      const slip = dt > 0 ? MathUtils.clamp((Math.abs(turned) / dt / BIKE_TURN_SPEED) * (s.rideSpeed / top), 0, 1) : 0
      if (s.rideSpeed < 0.6) s.rideDir = s.heading
      else s.rideDir += shortestAngle(s.rideDir, s.heading) * (1 - Math.exp(-MathUtils.lerp(16, 3, slip) * dt))
      const off = shortestAngle(s.heading, s.rideDir)
      if (Math.abs(off) > BIKE_SLIP_MAX) s.rideDir = s.heading + Math.sign(off) * BIKE_SLIP_MAX
      const stepLength = s.rideSpeed * dt
      let moved = 0
      if (stepLength > 0) {
        const beforeX = s.position.x
        const beforeZ = s.position.z
        const went = moveWithCollision(s.position, Math.sin(s.rideDir) * stepLength, Math.cos(s.rideDir) * stepLength, BODY_RADIUS, world.getSnowmanObstacles())
        if (isOnStairs(s.position.x, s.position.z) || inRinkArea(s.position.x, s.position.z) || onSledHill(s.position.x, s.position.z)) {
          // 계단은 자전거로 오르내릴 수 없다: 내려서 걸어가야 한다. 스케이트장과 눈 언덕에도 자전거로는 들어갈 수 없다.
          s.position.x = beforeX
          s.position.z = beforeZ
          s.rideSpeed = 0
          noteBlock('stairs')
        } else if (!went) {
          noteBlock(lastMoveBlock())
        }
        moved = Math.hypot(s.position.x - beforeX, s.position.z - beforeZ)
        // 벽에 비스듬히 닿으면 미끄러지며 속도를 잃는다.
        if (moved < stepLength * 0.5) s.rideSpeed *= 0.85
        if (s.goal && wantMove) s.blockedSeconds = moved < stepLength * 0.25 ? s.blockedSeconds + dt : 0
        motion.roll += moved
        // 발을 구르는 동안에만 페달이 돈다(손을 놓으면 바퀴만 굴러간다).
        if (wantMove) motion.stride += pedalTurn(moved)
        // 눈 위에 바퀴 자국을 남긴다.
        s.rideTrack += moved
        if (s.rideTrack > 0.45) {
          s.rideTrack = 0
          world.addFootprint(s.position.x - Math.sin(s.heading) * 0.5, s.position.z - Math.cos(s.heading) * 0.5, s.heading)
        }
      } else if (s.goal && wantMove) {
        s.blockedSeconds += dt
      }
      // 도는 쪽으로 몸과 자전거가 살짝 기운다.
      const lean = MathUtils.clamp((-turned / dt) * s.rideSpeed * 0.022, -0.3, 0.3)
      motion.lean = MathUtils.damp(motion.lean, lean, 6, dt)
      // 밤에는 앞등이 길을 조금 비춘다.
      requestSpot(s.position.x + Math.sin(s.heading) * 2.4, s.position.y + 0.5, s.position.z + Math.cos(s.heading) * 2.4, 4.5, BIKE_LAMP, env.lampLevel * 0.45)
    } else if (!passenger) {
      s.rideSpeed = 0
      s.sledGo = false
      motion.lean = MathUtils.damp(motion.lean, 0, 10, dt)
    }
    // 스케이트장: 얼음 위에서는 걷지 않고 미끄러진다. 서서히 빨라지고, 키를 떼도 한동안 미끄러진다.
    const onIce = !flying && !spot && !me?.ride && isOnIce(s.position.x, s.position.z)
    let gliding = false
    if (onIce && me) {
      if (!s.wasOnIce) {
        // 걸어 들어온 빠르기를 이어받는다.
        const carried = moving ? (running ? RUN_SPEED : WALK_SPEED) : 0
        s.skateVX = dirX * carried
        s.skateVZ = dirZ * carried
      }
      const partnerId = skatePartner(me.id)
      const partner = partnerId ? world.getCharacter(partnerId) : undefined
      const partnerSpins = !!partner && world.getActiveGesture(partner, now) === 'spin'
      // 짝이 같이 돌기를 시작하면 나도 함께 돈다.
      if (partnerSpins && !gesture) world.gestureLocalCharacter('spin')
      if (partner && (gesture === 'spin' || partnerSpins)) {
        // 같이 돌기: 두 사람의 한가운데를 축으로 원을 그리며 돈다.
        if (!s.spin) {
          const x = (s.position.x + partner.x) / 2
          const z = (s.position.z + partner.z) / 2
          const radius = MathUtils.clamp(Math.hypot(s.position.x - x, s.position.z - z), 0.55, 1.1)
          s.spin = { x, z, radius, angle: Math.atan2(s.position.x - x, s.position.z - z), atMs: now }
        }
        const angle = s.spin.angle + SPIN_RATE * ((now - s.spin.atMs) / 1000)
        const x = s.spin.x + Math.sin(angle) * s.spin.radius
        const z = s.spin.z + Math.cos(angle) * s.spin.radius
        if (canStand(x, z, BODY_RADIUS) && isOnIce(x, z)) {
          s.position.x = x
          s.position.z = z
        }
        // 도는 쪽을 보고, 다 돌면 그 쪽으로 천천히 미끄러져 나간다.
        s.heading = angle + Math.PI / 2
        s.skateVX = Math.sin(s.heading) * 1.4
        s.skateVZ = Math.cos(s.heading) * 1.4
        s.goal = null
        gliding = true
      } else {
        s.spin = null
        const speed = Math.hypot(s.skateVX, s.skateVZ)
        if (gesture === 'fall') {
          // 넘어지면 금세 멈춘다.
          const keep = Math.exp(-5 * dt)
          s.skateVX *= keep
          s.skateVZ *= keep
        } else if (wantMove && !busy) {
          // 급하게 되돌아가려 하면 비틀거린다.
          if (speed > 2.2 && (s.skateVX * dirX + s.skateVZ * dirZ) / speed < -0.25 && now - s.wobbleAt > 1600) {
            s.wobbleAt = now
            world.gestureLocalCharacter('wobble')
          }
          const top = (s.goal ? s.runToGoal : input.isRunHeld()) ? SKATE_FAST_SPEED : SKATE_SPEED
          const push = 1 - Math.exp(-SKATE_PUSH * dt)
          s.skateVX += (dirX * top - s.skateVX) * push
          s.skateVZ += (dirZ * top - s.skateVZ) * push
        } else {
          const keep = Math.exp(-SKATE_GLIDE * dt)
          s.skateVX *= keep
          s.skateVZ *= keep
          if (speed < 0.08) s.skateVX = s.skateVZ = 0
        }
        const want = Math.hypot(s.skateVX, s.skateVZ) * dt
        if (want > 0.0005) {
          const beforeX = s.position.x
          const beforeZ = s.position.z
          moveWithCollision(s.position, s.skateVX * dt, s.skateVZ * dt, BODY_RADIUS, world.getSnowmanObstacles())
          const moved = Math.hypot(s.position.x - beforeX, s.position.z - beforeZ)
          if (moved < want * 0.4 && want / dt > 2.4 && gesture !== 'fall') {
            // 가장자리에 정면으로 부딪혔다: 엉덩방아를 찧고 2초 뒤에 일어난다.
            s.skateVX = s.skateVZ = 0
            s.goal = null
            world.gestureLocalCharacter('fall', true)
            audioEngine.footstep()
          } else if (moved < want * 0.97) {
            // 비스듬히 닿았다: 가장자리를 따라 흐르며 속도를 잃는다.
            s.skateVX = ((s.position.x - beforeX) / dt) * 0.9
            s.skateVZ = ((s.position.z - beforeZ) / dt) * 0.9
          }
          if (s.goal) s.blockedSeconds = moved < want * 0.25 ? s.blockedSeconds + dt : 0
          // 미끄러지는 쪽으로 몸이 천천히 돈다(방향 전환이 느리다).
          if (want / dt > 0.5) s.heading += shortestAngle(s.heading, Math.atan2(s.skateVX, s.skateVZ)) * Math.min(dt * 5, 1)
          // 발로 미는 동안에만 다리가 움직인다. 키를 떼면 그대로 미끄러진다.
          if (wantMove) motion.stride += (moved * Math.PI) / 1.5
          gliding = want / dt > 0.4
        }
        // 클릭해서 가는 중이면, 다 와 갈 때 미는 것을 멈추고 미끄러져 선다.
        if (s.goal && s.path.length <= 1 && Math.hypot(s.goal.x - s.position.x, s.goal.z - s.position.z) < 1.6) s.goal = null
      }
      audioEngine.setSkate(gliding && gesture !== 'fall' ? Math.hypot(s.skateVX, s.skateVZ) / SKATE_FAST_SPEED : 0)
    } else {
      if (s.wasOnIce) audioEngine.setSkate(0)
      s.skateVX = s.skateVZ = 0
      s.spin = null
    }
    s.wasOnIce = onIce
    if (moving && !onIce) {
      const beforeX = s.position.x
      const beforeZ = s.position.z
      const stepLength = (running ? RUN_SPEED : WALK_SPEED) * dt
      if (!moveWithCollision(s.position, dirX * stepLength, dirZ * stepLength, BODY_RADIUS, world.getSnowmanObstacles())) {
        noteBlock(lastMoveBlock())
      }

      if (s.goal) {
        const moved = Math.hypot(s.position.x - beforeX, s.position.z - beforeZ)
        s.blockedSeconds = moved < stepLength * 0.25 ? s.blockedSeconds + dt : 0
      }

      // 가는 방향으로 몸을 부드럽게 돌린다.
      const targetHeading = Math.atan2(dirX, dirZ)
      s.heading += shortestAngle(s.heading, targetHeading) * Math.min(dt * 10, 1)
      motion.stride += (stepLength * Math.PI) / MathUtils.lerp(STEP_LENGTH, RUN_STEP_LENGTH, motion.run)
    }
    // 걷기와 서 있기 사이를 부드럽게 오간다.
    motion.walk = MathUtils.damp(motion.walk, (onIce ? gliding : moving) ? 1 : 0, 10, dt)
    motion.run = MathUtils.damp(motion.run, running && !onIce ? 1 : 0, 7, dt)
    if (me) syncMotion(motion, feel, me, now, dt, (onIce ? gliding : moving) || s.rideSpeed > 0.5 || passenger)

    // 발이 땅에 닿는 순간마다 눈 밟는 소리를 내고, 눈 위에 발자국을 찍는다. (자전거를 타고 있을 때는 아니다)
    const step = Math.floor(motion.stride / Math.PI)
    if (step !== s.lastStep) {
      s.lastStep = step
      // (자전거를 탈 때와 얼음 위에서는 발자국이 없다. 얼음에는 스케이트 자국이 남는다: SkateRink.tsx)
      if (!me?.ride && !onIce) {
        audioEngine.footstep()
        // 왼발과 오른발이 번갈아 찍힌다.
        const side = step % 2 === 0 ? 0.11 : -0.11
        world.addFootprint(s.position.x + Math.cos(s.heading) * side, s.position.z - Math.sin(s.heading) * side, s.heading)
      }
    }
    // 소리는 보고 있는 자리에서 듣는다(날 때는 카메라가 있는 곳).
    viewPoint.x = flying ? s.flyPosition.x : s.position.x
    viewPoint.z = flying ? s.flyPosition.z : s.position.z
    audioEngine.setListener(viewPoint.x, viewPoint.z, s.cameraYaw)

    // 바닥 높이(포장 바닥과 잔디의 턱)를 부드럽게 따라간다.
    s.position.y = MathUtils.damp(s.position.y, groundHeight(s.position.x, s.position.z), 14, dt)
    world.moveLocalCharacter(s.position.x, s.position.z, s.heading)
    // 뒷자리에 탄 사람이 나를 그대로 따라올 수 있게, 화면에 보이는 자리를 적어 둔다.
    if (me) setShown(me.id, s.position.x, s.position.z, s.heading, motion.stride, motion.roll, motion.lean)
    if (group.current) {
      group.current.position.copy(s.position)
      group.current.rotation.set(0, s.heading, me?.ride ? motion.lean : 0)
    }

    // 5) 목적지 표시: 가는 동안 바닥에 작은 고리가 보인다.
    s.markerShown = MathUtils.damp(s.markerShown, s.goal ? 1 : 0, 8, dt)
    if (marker.current) {
      marker.current.visible = s.markerShown > 0.01
      if (s.goal) marker.current.position.set(s.goal.x, groundHeight(s.goal.x, s.goal.z) + 0.1, s.goal.z)
      const pulse = 1 + Math.sin(frame.clock.elapsedTime * 5) * 0.08
      marker.current.scale.setScalar(pulse * (0.6 + 0.4 * s.markerShown))
      ;(marker.current.material as MeshBasicMaterial).opacity = s.markerShown * 0.75
    }

    // 6) 카메라: 캐릭터를 조금 늦게 따라가서 움직임이 부드럽다.
    s.cameraTarget.y = s.position.y + CAMERA_TARGET_HEIGHT
    s.cameraTarget.x = MathUtils.damp(s.cameraTarget.x, s.position.x, 8, dt)
    s.cameraTarget.z = MathUtils.damp(s.cameraTarget.z, s.position.z, 8, dt)
    //    카메라와 캐릭터 사이에 건물이나 두꺼운 벽이 끼면, 그 앞까지만 물러난다.
    const sinYaw = Math.sin(s.cameraYaw)
    const cosYaw = Math.cos(s.cameraYaw)
    const flatPerMeter = Math.cos(s.cameraPitch)
    // 첫 접속 연출: 조금 멀고 높은 곳에서 시작해 캐릭터 뒤로 다가온다.
    const pull = introCameraPull()
    const wanted = s.zoomShown + pull * 4.5
    const pitch = s.cameraPitch + pull * 0.16
    let allowed = wanted
    for (let dist = 0.5; dist <= wanted; dist += 0.25) {
      const reach = dist * flatPerMeter
      const probeX = s.cameraTarget.x + sinYaw * reach
      const probeZ = s.cameraTarget.z + cosYaw * reach
      // 건물 속과, 땅속(물가에 내려가 있을 때 머리 위의 길과 축대)에는 카메라가 들어가지 않는다.
      if (isSolid(probeX, probeZ) || terrainAbove(probeX, probeZ, s.cameraTarget.y + Math.sin(pitch) * dist - 0.25)) {
        allowed = Math.max(dist - 0.5, 1.2)
        break
      }
    }
    // 막히면 빨리 다가가고, 풀리면 천천히 물러난다.
    s.cameraDistance = MathUtils.damp(s.cameraDistance, allowed, allowed < s.cameraDistance ? 18 : 3, dt)
    const flat = flatPerMeter * s.cameraDistance
    if (flying) {
      // 날아다니는 동안에는 카메라가 캐릭터를 떠나 제 자리에서 본다. (캐릭터 쪽 값은 그대로 두어, 돌아가면 전과 같다)
      const flyFlat = Math.cos(s.flyPitch)
      camera.position.copy(s.flyPosition)
      scratch.hit.set(s.flyPosition.x - sinYaw * flyFlat, s.flyPosition.y - Math.sin(s.flyPitch), s.flyPosition.z - cosYaw * flyFlat)
      camera.lookAt(scratch.hit)
      flyMode.report(s.flyPosition.x, s.flyPosition.y, s.flyPosition.z)
      return
    }
    camera.position.set(
      s.cameraTarget.x + sinYaw * flat,
      Math.max(s.cameraTarget.y + Math.sin(pitch) * s.cameraDistance, s.position.y + 0.35),
      s.cameraTarget.z + cosYaw * flat,
    )
    camera.lookAt(s.cameraTarget)
  })

  return (
    <>
      <group ref={group} position={[startPose().x, 0, startPose().z]} rotation-y={startPose().heading}>
        <Character look={look} motion={motion} />
        <RiddenBike character={world.getLocalCharacter} drive={motion} />
        <RiddenSled character={world.getLocalCharacter} />
      </group>

      {/* 클릭한 목적지를 알려 주는 고리 */}
      <mesh ref={marker} rotation-x={-Math.PI / 2} visible={false} renderOrder={3}>
        <ringGeometry args={[0.28, 0.4, 32]} />
        <meshBasicMaterial
          color="#ffd9a0"
          transparent
          opacity={0}
          blending={AdditiveBlending}
          depthWrite={false}
          fog={false}
        />
      </mesh>
    </>
  )
}
