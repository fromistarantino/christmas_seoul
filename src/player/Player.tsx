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
import { input } from '../input/input'
import { randomLook } from '../world/characters'
import { resolveCollision, SPAWN_POINT } from '../world/walkArea'
import { world } from '../world/worldState'

/** 걷는 속도(m/s). 광장 끝에서 끝까지 1분 남짓 걸린다. */
const WALK_SPEED = 1.9
/** 충돌 계산에 쓰는 몸 반지름(m) */
const BODY_RADIUS = 0.4
/** 한 걸음의 길이(m) */
const STEP_LENGTH = 0.55

/** 카메라가 캐릭터에서 떨어진 거리(m) */
const CAMERA_DISTANCE = 6.5
/** 카메라가 바라보는 높이: 캐릭터 머리보다 조금 위를 봐서 하늘이 넉넉히 보이게 한다. */
const CAMERA_TARGET_HEIGHT = 1.7
/** 마우스 1픽셀당 시점이 도는 각도 */
const LOOK_SENSITIVITY = 0.005
/** 방향키로 시점이 도는 빠르기(라디안/초): 좌우, 위아래 */
const TURN_SPEED = 1.7
const TILT_SPEED = 0.9
/** 카메라 높낮이 각도의 한계 (라디안) */
const PITCH_MIN = -0.16
const PITCH_MAX = 1.15

/** 두 각도 사이의 가장 짧은 회전량 (-파이 ~ +파이) */
function shortestAngle(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

const GROUND = new Plane(new Vector3(0, 1, 0), 0)

export function Player() {
  const { camera, gl } = useThree()
  const group = useRef<Group>(null)
  const marker = useRef<Mesh>(null)

  // 입장할 때 목도리와 모자 색이 무작위로 정해진다.
  const look = useMemo(() => randomLook(), [])
  const motion = useMemo(createMotion, [])

  const state = useRef({
    position: new Vector3(SPAWN_POINT.x, 0, SPAWN_POINT.z),
    /** 캐릭터가 바라보는 방향. 0이면 +z(남쪽), 파이면 -z(북쪽, 광화문 쪽) */
    heading: Math.PI,
    /** 카메라가 캐릭터 둘레의 어느 쪽에 있는지. 0이면 남쪽에서 북쪽을 본다. */
    cameraYaw: 0,
    cameraPitch: 0.17,
    /** 부드럽게 따라가는 카메라 중심점 */
    cameraTarget: new Vector3(SPAWN_POINT.x, CAMERA_TARGET_HEIGHT, SPAWN_POINT.z),
    lastStep: 0,
    /** 클릭해서 가고 있는 목적지 (없으면 null) */
    goal: null as { x: number; z: number } | null,
    /** 목적지로 가다가 막혀 있던 시간(초) */
    blockedSeconds: 0,
    /** 목적지 표시가 보이는 정도 (0~1) */
    markerShown: 0,
  })
  const scratch = useMemo(
    () => ({
      move: { x: 0, y: 0 },
      turn: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      click: new Vector2(),
      raycaster: new Raycaster(),
      hit: new Vector3(),
    }),
    [],
  )

  // 3D 화면 위에서의 키보드와 마우스 입력을 받기 시작한다.
  useEffect(() => input.attach(gl.domElement), [gl])

  // 세계에 내 캐릭터를 들여보낸다.
  useEffect(() => {
    world.enterLocalCharacter(look, SPAWN_POINT.x, SPAWN_POINT.z, Math.PI)
    return () => world.leaveLocalCharacter()
  }, [look])

  useFrame((frame, delta) => {
    const dt = Math.min(delta, 0.05)
    const s = state.current
    const now = Date.now()
    const me = world.getCharacters().find((c) => c.isLocal)
    const gesture = me ? world.getActiveGesture(me, now) : null
    // 눈사람을 짓는 3초 동안은 자리를 지킨다.
    const busy = gesture === 'build'

    // 1) 시점: 방향키나 드래그로 카메라가 캐릭터 둘레를 돈다.
    const turn = input.getTurn(scratch.turn)
    const drag = input.consumeLook(scratch.look)
    s.cameraYaw -= turn.x * TURN_SPEED * dt + drag.x * LOOK_SENSITIVITY
    s.cameraPitch = MathUtils.clamp(
      s.cameraPitch - turn.y * TILT_SPEED * dt + drag.y * LOOK_SENSITIVITY,
      PITCH_MIN,
      PITCH_MAX,
    )

    // 2) 몸짓 키
    for (const action of input.consumeActions()) {
      if (action === 'build') {
        if (world.buildSnowman()) s.goal = null
      } else {
        world.gestureLocalCharacter(action)
      }
    }

    // 3) 땅을 클릭하면 그 자리가 목적지가 된다.
    if (input.consumeClick(scratch.click) && !busy) {
      scratch.raycaster.setFromCamera(scratch.click, camera)
      if (scratch.raycaster.ray.intersectPlane(GROUND, scratch.hit)) {
        // 갈 수 없는 곳을 눌렀으면 가장 가까운 갈 수 있는 자리로 바꾼다.
        const goal = { x: scratch.hit.x, z: scratch.hit.z }
        resolveCollision(goal, BODY_RADIUS, world.getSnowmanObstacles())
        s.goal = goal
        s.blockedSeconds = 0
      }
    }

    // 4) 이동 방향 정하기: 키보드가 우선이고, 없으면 클릭한 목적지로 간다.
    const move = input.getMove(scratch.move)
    let dirX = 0
    let dirZ = 0
    if (!busy && (move.x !== 0 || move.y !== 0)) {
      // 화면이 보는 방향을 기준으로 앞뒤좌우를 정한다.
      s.goal = null
      const forwardX = -Math.sin(s.cameraYaw)
      const forwardZ = -Math.cos(s.cameraYaw)
      dirX = forwardX * move.y + Math.cos(s.cameraYaw) * move.x
      dirZ = forwardZ * move.y - Math.sin(s.cameraYaw) * move.x
    } else if (!busy && s.goal) {
      const dx = s.goal.x - s.position.x
      const dz = s.goal.z - s.position.z
      const dist = Math.hypot(dx, dz)
      if (dist < 0.12 || s.blockedSeconds > 0.6) {
        // 도착했거나, 장애물에 막혀 더 갈 수 없다.
        s.goal = null
      } else {
        dirX = dx / dist
        dirZ = dz / dist
      }
    }

    const moving = dirX !== 0 || dirZ !== 0
    if (moving) {
      const beforeX = s.position.x
      const beforeZ = s.position.z
      const stepLength = WALK_SPEED * dt
      s.position.x += dirX * stepLength
      s.position.z += dirZ * stepLength
      resolveCollision(s.position, BODY_RADIUS, world.getSnowmanObstacles())

      if (s.goal) {
        const moved = Math.hypot(s.position.x - beforeX, s.position.z - beforeZ)
        s.blockedSeconds = moved < stepLength * 0.25 ? s.blockedSeconds + dt : 0
      }

      // 가는 방향으로 몸을 부드럽게 돌린다.
      const targetHeading = Math.atan2(dirX, dirZ)
      s.heading += shortestAngle(s.heading, targetHeading) * Math.min(dt * 10, 1)
      motion.stride += (stepLength * Math.PI) / STEP_LENGTH
    }
    // 걷기와 서 있기 사이를 부드럽게 오간다.
    motion.walk = MathUtils.damp(motion.walk, moving ? 1 : 0, 10, dt)
    motion.gesture = gesture
    motion.gestureTime = me && gesture ? (now - me.gestureStartedMs) / 1000 : 0

    // 발이 땅에 닿는 순간마다 눈 밟는 소리를 낸다.
    const step = Math.floor(motion.stride / Math.PI)
    if (step !== s.lastStep) {
      s.lastStep = step
      audioEngine.footstep()
    }

    world.moveLocalCharacter(s.position.x, s.position.z, s.heading)
    if (group.current) {
      group.current.position.copy(s.position)
      group.current.rotation.y = s.heading
    }

    // 5) 목적지 표시: 가는 동안 바닥에 작은 고리가 보인다.
    s.markerShown = MathUtils.damp(s.markerShown, s.goal ? 1 : 0, 8, dt)
    if (marker.current) {
      marker.current.visible = s.markerShown > 0.01
      if (s.goal) marker.current.position.set(s.goal.x, 0.12, s.goal.z)
      const pulse = 1 + Math.sin(frame.clock.elapsedTime * 5) * 0.08
      marker.current.scale.setScalar(pulse * (0.6 + 0.4 * s.markerShown))
      ;(marker.current.material as MeshBasicMaterial).opacity = s.markerShown * 0.75
    }

    // 6) 카메라: 캐릭터를 조금 늦게 따라가서 움직임이 부드럽다.
    s.cameraTarget.x = MathUtils.damp(s.cameraTarget.x, s.position.x, 8, dt)
    s.cameraTarget.z = MathUtils.damp(s.cameraTarget.z, s.position.z, 8, dt)
    const flat = Math.cos(s.cameraPitch) * CAMERA_DISTANCE
    camera.position.set(
      s.cameraTarget.x + Math.sin(s.cameraYaw) * flat,
      Math.max(s.cameraTarget.y + Math.sin(s.cameraPitch) * CAMERA_DISTANCE, 0.35),
      s.cameraTarget.z + Math.cos(s.cameraYaw) * flat,
    )
    camera.lookAt(s.cameraTarget)
  })

  return (
    <>
      <group ref={group} position={[SPAWN_POINT.x, 0, SPAWN_POINT.z]} rotation-y={Math.PI}>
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
