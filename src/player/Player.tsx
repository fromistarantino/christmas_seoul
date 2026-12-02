/**
 * 내 캐릭터: 입력을 읽어 걷고, 3인칭 카메라가 뒤를 따라간다.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { MathUtils, Vector3, type Group } from 'three'
import { audioEngine } from '../audio/audioEngine'
import { Character, createMotion, randomLook } from '../character/Character'
import { input } from '../input/input'
import { resolveCollision, SPAWN_POINT } from './collision'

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
/** 카메라 높낮이 각도의 한계 (라디안) */
const PITCH_MIN = -0.16
const PITCH_MAX = 1.15

/** 두 각도 사이의 가장 짧은 회전량 (-파이 ~ +파이) */
function shortestAngle(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

export function Player() {
  const { camera, gl } = useThree()
  const group = useRef<Group>(null)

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
  })
  const scratch = useMemo(() => ({ move: { x: 0, y: 0 }, look: { x: 0, y: 0 } }), [])

  // 3D 화면 위에서의 키보드와 마우스 입력을 받기 시작한다.
  useEffect(() => input.attach(gl.domElement), [gl])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const s = state.current

    // 1) 시점: 드래그한 만큼 카메라가 캐릭터 둘레를 돈다.
    const drag = input.consumeLook(scratch.look)
    s.cameraYaw -= drag.x * LOOK_SENSITIVITY
    s.cameraPitch = MathUtils.clamp(s.cameraPitch + drag.y * LOOK_SENSITIVITY, PITCH_MIN, PITCH_MAX)

    // 2) 이동: 화면이 보는 방향을 기준으로 앞뒤좌우를 정한다.
    const move = input.getMove(scratch.move)
    const moving = move.x !== 0 || move.y !== 0
    if (moving) {
      const forwardX = -Math.sin(s.cameraYaw)
      const forwardZ = -Math.cos(s.cameraYaw)
      const rightX = Math.cos(s.cameraYaw)
      const rightZ = -Math.sin(s.cameraYaw)
      const dirX = forwardX * move.y + rightX * move.x
      const dirZ = forwardZ * move.y + rightZ * move.x

      s.position.x += dirX * WALK_SPEED * dt
      s.position.z += dirZ * WALK_SPEED * dt
      resolveCollision(s.position, BODY_RADIUS)

      // 가는 방향으로 몸을 부드럽게 돌린다.
      const targetHeading = Math.atan2(dirX, dirZ)
      s.heading += shortestAngle(s.heading, targetHeading) * Math.min(dt * 10, 1)

      motion.stride += (WALK_SPEED * dt * Math.PI) / STEP_LENGTH
    }
    // 걷기와 서 있기 사이를 부드럽게 오간다.
    motion.walk = MathUtils.damp(motion.walk, moving ? 1 : 0, 10, dt)

    // 발이 땅에 닿는 순간마다 눈 밟는 소리를 낸다.
    const step = Math.floor(motion.stride / Math.PI)
    if (step !== s.lastStep) {
      s.lastStep = step
      audioEngine.footstep()
    }

    if (group.current) {
      group.current.position.copy(s.position)
      group.current.rotation.y = s.heading
    }

    // 3) 카메라: 캐릭터를 조금 늦게 따라가서 움직임이 부드럽다.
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
    <group ref={group} position={[SPAWN_POINT.x, 0, SPAWN_POINT.z]} rotation-y={Math.PI}>
      <Character look={look} motion={motion} />
    </group>
  )
}
