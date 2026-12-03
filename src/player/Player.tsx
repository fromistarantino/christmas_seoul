/**
 * 내 캐릭터: 입력을 읽어 걷고 몸짓을 하며, 3인칭 카메라가 뒤를 따라간다.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  AdditiveBlending,
  MathUtils,
  Plane,
  Raycaster,
  Vector2,
  Vector3,
  type Group,
  type Mesh,
  type MeshBasicMaterial,
} from 'three'
import { audioEngine } from '../audio/audioEngine'
import { Character, createMotion } from '../character/Character'
import { createFeel, syncMotion } from '../character/motionFromState'
import { input } from '../input/input'
import { introCameraPull } from '../scene/intro'
import { randomLook } from '../world/characters'
import {
  clearLine,
  findPath,
  groundHeight,
  isSolid,
  lastMoveBlock,
  moveWithCollision,
  noteBlock,
  PATH_MARGIN,
  snapToWalkable,
  SPAWN_POINT,
  terrainAbove,
} from '../world/walkArea'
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

/** 두 각도 사이의 가장 짧은 회전량 (-파이 ~ +파이) */
function shortestAngle(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

/** 처음에 바라보는 방향: 서쪽의 흥인지문 */
const START_HEADING = -Math.PI / 2

/**
 * 테스트용: 주소에 ?look=방위,기울기 를 붙이면 카메라가 그 쪽을 보며 시작한다.
 * 방위는 도(0 = 북, 90 = 동, 180 = 남, 270 = 서), 기울기는 내려다보는 각도(도)다.
 */
function startView(): { yaw: number; pitch: number } {
  const param = new URLSearchParams(window.location.search).get('look')
  const [compass, tilt] = param ? param.split(',').map(Number) : [NaN, NaN]
  return {
    yaw: Number.isFinite(compass) ? (-compass * Math.PI) / 180 : Math.PI / 2,
    pitch: Number.isFinite(tilt) ? (tilt * Math.PI) / 180 : 0.17,
  }
}

export function Player() {
  const { camera, gl } = useThree()
  const group = useRef<Group>(null)
  const marker = useRef<Mesh>(null)

  // 입장할 때 목도리와 모자 색이 무작위로 정해진다.
  const look = useMemo(() => randomLook(), [])
  const motion = useMemo(createMotion, [])
  const feel = useMemo(createFeel, [])

  const state = useRef({
    position: new Vector3(SPAWN_POINT.x, 0, SPAWN_POINT.z),
    /** 캐릭터가 바라보는 방향. 0이면 +z(남쪽), -파이/2면 -x(서쪽, 흥인지문 쪽) */
    heading: START_HEADING,
    /** 카메라가 캐릭터 둘레의 어느 쪽에 있는지. 파이/2면 동쪽에 서서 서쪽(흥인지문)을 본다. */
    cameraYaw: startView().yaw,
    cameraPitch: startView().pitch,
    /** 부드럽게 따라가는 카메라 중심점 */
    cameraTarget: new Vector3(SPAWN_POINT.x, CAMERA_TARGET_HEIGHT, SPAWN_POINT.z),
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
    /** 불꽃놀이가 시작될 때 시점을 들어 올리는 연출에 쓰는 값 */
    fireworksSeen: false,
    liftPitchUntil: 0,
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
    world.enterLocalCharacter(look, SPAWN_POINT.x, SPAWN_POINT.z, START_HEADING)
    return () => world.leaveLocalCharacter()
  }, [look])

  useFrame((frame, delta) => {
    const dt = Math.min(delta, 0.05)
    const s = state.current
    const now = worldNow()
    const me = world.getCharacters().find((c) => c.isLocal)
    const gesture = me ? world.getActiveGesture(me, now) : null
    // 눈사람을 짓는 3초 동안은 자리를 지킨다.
    const busy = gesture === 'build'

    // 동시 접속: 서버가 내 위치를 받아들이지 않았으면(너무 빨랐거나 자리가 찼을 때) 알려 준 자리로 돌아간다.
    const corrected = world.consumeCorrection()
    if (corrected) {
      s.position.set(corrected.x, s.position.y, corrected.z)
      s.goal = null
      noteBlock('server')
    }

    // 1) 시점: 방향키나 드래그로 카메라가 캐릭터 둘레를 돈다.
    const turn = input.getTurn(scratch.turn)
    const drag = input.consumeLook(scratch.look)
    s.cameraYaw -= turn.x * TURN_SPEED * dt + drag.x * LOOK_SENSITIVITY
    s.cameraPitch = MathUtils.clamp(
      s.cameraPitch - turn.y * TILT_SPEED * dt + drag.y * LOOK_SENSITIVITY,
      PITCH_MIN,
      PITCH_MAX,
    )
    // 줌: 휠, 두 손가락 벌리기, + 와 - 키. 한 번에 일정한 비율로 가까워지고 멀어진다.
    const zoomBy = input.consumeZoom() + input.getZoomHeld() * KEY_ZOOM_SPEED * dt
    if (zoomBy !== 0) s.zoomGoal = MathUtils.clamp(s.zoomGoal * Math.exp(zoomBy), CAMERA_DISTANCE_MIN, CAMERA_DISTANCE_MAX)
    s.zoomShown = MathUtils.damp(s.zoomShown, s.zoomGoal, 9, dt)
    // 불꽃놀이가 시작되면 시점을 한 번 살짝 들어 하늘이 보이게 한다(그 뒤로는 마음대로 움직일 수 있다).
    const fireworks = world.isFireworksOn(now)
    if (fireworks && !s.fireworksSeen) s.liftPitchUntil = now + 2500
    s.fireworksSeen = fireworks
    if (now < s.liftPitchUntil && turn.y === 0 && drag.y === 0) {
      s.cameraPitch = MathUtils.damp(s.cameraPitch, Math.min(s.cameraPitch, -0.22), 2.5, dt)
    }

    // 자리에서 일어난다: 앉아 있었다면 의자 앞으로 나온다.
    const standUp = () => {
      const exit = world.leaveLocalSpot()
      if (exit && snapToWalkable(exit, BODY_RADIUS)) s.position.set(exit.x, s.position.y, exit.z)
    }
    let spot = world.getLocalSpot()

    // 2) 몸짓 키와 자리 쓰기 키
    for (const action of input.consumeActions()) {
      if (action === 'use') {
        if (spot) {
          standUp()
          spot = null
        } else {
          // 가까운 것을 쓴다: 선물 상자 열기, 또는 자리 쓰기(앉기, 손 쬐기, 음식 받기, 연주하기)
          const target = world.getNearbyUse()
          if (target && 'item' in target) {
            if (world.useInteractable(target.item) && me) {
              s.goal = null
              s.heading = me.heading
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
        // 앉은 채로는 눈사람을 지을 수 없다.
        if (!spot && world.buildSnowman()) s.goal = null
      } else if (action === 'smile') {
        world.smileLocalCharacter()
      } else {
        world.gestureLocalCharacter(action)
      }
    }
    // 앉아 있거나 연주하는 동안은 그 자리에 머문다. 걸으려 하면 일어난다.
    const seated = !!spot && spot.kind !== 'warm'

    // 3) 땅을 클릭하면 그 자리가 목적지가 된다.
    if (input.consumeClick(scratch.click) && !busy) {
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
    if (!busy && (move.x !== 0 || move.y !== 0)) {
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
    } else if (!busy && s.goal) {
      // 거쳐 갈 점에 닿으면 다음 점으로 넘어간다.
      while (s.path.length > 1) {
        const near = Math.hypot(s.path[0].x - s.position.x, s.path[0].z - s.position.z)
        // 다음 점까지 곧게 갈 수 있게 되면 모퉁이를 끝까지 찍지 않고 넘어간다.
        if (near < 0.3 || (near < 1.5 && clearLine(s.position.x, s.position.z, s.path[1].x, s.path[1].z, BODY_RADIUS + PATH_MARGIN))) s.path.shift()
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
      if (!next || (s.path.length === 1 && dist < 0.12) || s.blockedSeconds > 0.6) {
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

    const moving = (dirX !== 0 || dirZ !== 0) && !(seated && spot)
    // 달리기: 키보드로 움직일 때는 Shift, 클릭으로 갈 때는 두 번 클릭.
    const running = moving && (s.goal ? s.runToGoal : input.isRunHeld())
    if (moving) {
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
    motion.walk = MathUtils.damp(motion.walk, moving ? 1 : 0, 10, dt)
    motion.run = MathUtils.damp(motion.run, running ? 1 : 0, 7, dt)
    if (me) syncMotion(motion, feel, me, now, dt, moving)

    // 발이 땅에 닿는 순간마다 눈 밟는 소리를 내고, 눈 위에 발자국을 찍는다.
    const step = Math.floor(motion.stride / Math.PI)
    if (step !== s.lastStep) {
      s.lastStep = step
      audioEngine.footstep()
      // 왼발과 오른발이 번갈아 찍힌다.
      const side = step % 2 === 0 ? 0.11 : -0.11
      world.addFootprint(s.position.x + Math.cos(s.heading) * side, s.position.z - Math.sin(s.heading) * side, s.heading)
    }
    audioEngine.setListener(s.position.x, s.position.z, s.cameraYaw)

    // 바닥 높이(포장 바닥과 잔디의 턱)를 부드럽게 따라간다.
    s.position.y = MathUtils.damp(s.position.y, groundHeight(s.position.x, s.position.z), 14, dt)
    world.moveLocalCharacter(s.position.x, s.position.z, s.heading)
    if (group.current) {
      group.current.position.copy(s.position)
      group.current.rotation.y = s.heading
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
    camera.position.set(
      s.cameraTarget.x + sinYaw * flat,
      Math.max(s.cameraTarget.y + Math.sin(pitch) * s.cameraDistance, s.position.y + 0.35),
      s.cameraTarget.z + cosYaw * flat,
    )
    camera.lookAt(s.cameraTarget)
  })

  return (
    <>
      <group ref={group} position={[SPAWN_POINT.x, 0, SPAWN_POINT.z]} rotation-y={START_HEADING}>
        <Character look={look} motion={motion} />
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
