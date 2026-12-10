/**
 * 다른 캐릭터들: 월드 상태에 있는 '내가 아닌' 캐릭터를 모두 그린다.
 * 지금은 NPC이고, 동시 접속이 되면 다른 접속자들이 같은 방식으로 그려진다.
 */
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import { MathUtils, type Group } from 'three'
import { RiddenBike } from '../scene/props/Bikes'
import { RiddenSled } from '../scene/props/SledHill'
import { clearShown, getShown, isBackSeat, isBikeRide, pedalTurn, rearSeatOf, setShown } from '../world/bikes'
import { sledRearSeat } from '../world/sled'
import { groundHeight } from '../world/walkArea'
import { world, type CharacterState } from '../world/worldState'
import { Character, createMotion } from './Character'
import { crowd } from './crowd'
import { CrowdImpostors } from './CrowdImpostors'
import { createFeel, syncMotion } from './motionFromState'
import { worldNow } from '../world/time'

/** 한 걸음의 길이(m) */
const STEP_LENGTH = 0.55
/** 달릴 때의 한 걸음(m)과, 이보다 빠르면(m/s) 달리는 것으로 보는 속도 */
const RUN_STEP_LENGTH = 0.85
const RUN_ABOVE = 2.5

function OtherCharacter({ character }: { character: CharacterState }) {
  const group = useRef<Group>(null)
  const motion = useMemo(createMotion, [])
  const feel = useMemo(createFeel, [])
  const lastStep = useRef(0)
  const shown = useRef({ x: character.x, z: character.z, heading: character.heading, track: 0, sway: 0 })
  // 사람이 많을 때는 가까운 캐릭터만 자세히 그린다. 나머지는 가벼운 판으로 한꺼번에 그려진다(CrowdImpostors).
  const detailed = useSyncExternalStore(crowd.subscribe, () => crowd.isDetailed(character.id))
  // 닉네임도 가까운 몇 명만 띄운다(몰려 있으면 이름표끼리 겹쳐서 읽을 수 없다).
  const named = useSyncExternalStore(crowd.subscribe, () => crowd.isNamed(character.id))
  useEffect(() => () => clearShown(character.id), [character.id])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const s = shown.current
    // 전해 받은 위치를 부드럽게 따라간다(위치가 띄엄띄엄 들어와도 매끄럽게 보인다).
    const beforeX = s.x
    const beforeZ = s.z
    const beforeHeading = s.heading
    // 2인용 자전거의 뒷자리에 탄 사람은, 운전하는 사람이 화면에 보이는 자리를 그대로 따라간다.
    const driverPose = isBackSeat(character.ride) && character.rideWith ? getShown(character.rideWith) : undefined
    if (driverPose) {
      const seat = character.ride === 'back' ? rearSeatOf(driverPose) : sledRearSeat(driverPose)
      s.x = seat.x
      s.z = seat.z
      s.heading = driverPose.heading
    } else {
      if (Math.hypot(character.x - s.x, character.z - s.z) > 20) {
        // 아주 멀리 옮겨졌으면(먼 곳에서 다시 나타난 NPC 등) 미끄러져 오지 않고 바로 그 자리에 선다.
        s.x = character.x
        s.z = character.z
      } else {
        // 멀리 있는 사람은 위치가 드물게 온다. 오는 간격이 길수록 천천히 따라가서, 가다 서다 하지 않고 고르게 움직인다.
        const follow = MathUtils.clamp(1200 / (character.netGapMs ?? 100), 1.2, 12)
        s.x = MathUtils.damp(s.x, character.x, follow, dt)
        s.z = MathUtils.damp(s.z, character.z, follow, dt)
      }
      const turn = Math.atan2(Math.sin(character.heading - s.heading), Math.cos(character.heading - s.heading))
      s.heading += turn * Math.min(dt * 8, 1)
    }

    // 실제로 움직인 거리로 걷는 모습을 만든다.
    const moved = Math.hypot(s.x - beforeX, s.z - beforeZ)
    if (!detailed) {
      // 가벼운 판: 자리와 걸음 박자만 적어 둔다. (lean 자리에는 '걷고 있는 정도'를 넣어, 걸을 때만 뒤뚱거리게 한다)
      motion.stride += (moved * Math.PI) / STEP_LENGTH
      s.sway = MathUtils.damp(s.sway, moved / dt > 0.3 ? 1 : 0, 8, dt)
      setShown(character.id, s.x, s.z, s.heading, motion.stride, motion.roll, s.sway)
      return
    }
    const riding = isBikeRide(character.ride)
    const sledding = !riding && !!character.ride
    const walking = moved / dt > 0.3 && !riding && !sledding
    if (riding) {
      // 자전거: 걷는 모습 대신 페달을 밟고, 도는 쪽으로 몸이 기운다.
      motion.run = 0
      motion.roll += moved
      if (driverPose) {
        motion.stride = driverPose.stride
        motion.lean = driverPose.lean
      } else {
        if (moved / dt > 0.8) motion.stride += pedalTurn(moved)
        const turned = Math.atan2(Math.sin(s.heading - beforeHeading), Math.cos(s.heading - beforeHeading))
        motion.lean = MathUtils.damp(motion.lean, MathUtils.clamp((-turned / dt) * (moved / dt) * 0.022, -0.3, 0.3), 6, dt)
        // 눈 위에 바퀴 자국을 남긴다.
        s.track += moved
        if (s.track > 0.45) {
          s.track = 0
          world.addFootprint(s.x - Math.sin(s.heading) * 0.5, s.z - Math.cos(s.heading) * 0.5, s.heading)
        }
      }
    } else if (sledding) {
      // 눈썰매: 앉은 채로 미끄러진다. 방향을 잡는 쪽으로 몸이 조금 기운다.
      motion.run = 0
      motion.roll += moved
      if (driverPose) motion.lean = driverPose.lean
      else {
        const turned = Math.atan2(Math.sin(s.heading - beforeHeading), Math.cos(s.heading - beforeHeading))
        motion.lean = MathUtils.damp(motion.lean, MathUtils.clamp((-turned / dt) * 0.12, -0.2, 0.2), 6, dt)
      }
    } else {
      // 다른 사람이 달리는지는 따로 전해 받지 않고, 움직이는 빠르기로 안다.
      motion.run = MathUtils.damp(motion.run, moved / dt > RUN_ABOVE ? 1 : 0, 5, dt)
      motion.stride += (moved * Math.PI) / MathUtils.lerp(STEP_LENGTH, RUN_STEP_LENGTH, motion.run)
      motion.lean = 0
    }
    motion.walk = MathUtils.damp(motion.walk, walking ? 1 : 0, 10, dt)
    syncMotion(motion, feel, character, worldNow(), dt, walking || ((riding || sledding) && moved / dt > 0.5))
    setShown(character.id, s.x, s.z, s.heading, motion.stride, motion.roll, motion.lean)

    // 걸음마다 눈 위에 발자국을 찍는다.
    const step = Math.floor(motion.stride / Math.PI)
    if (step !== lastStep.current) {
      lastStep.current = step
      if (walking) {
        const side = step % 2 === 0 ? 0.11 : -0.11
        world.addFootprint(s.x + Math.cos(s.heading) * side, s.z - Math.sin(s.heading) * side, s.heading)
      }
    }

    if (group.current) {
      group.current.position.set(s.x, groundHeight(s.x, s.z), s.z)
      group.current.rotation.set(0, s.heading, riding ? motion.lean : 0)
    }
  })

  return (
    <group ref={group} position={[character.x, 0, character.z]} rotation-y={character.heading}>
      {detailed && (
        <>
          <Character look={character.look} motion={motion} hideName={!named} />
          <RiddenBike character={() => character} drive={motion} />
          <RiddenSled character={() => character} />
        </>
      )}
    </group>
  )
}

export function OtherCharacters() {
  const characters = useSyncExternalStore(world.subscribeCharacters, world.getCharacters)
  return (
    <>
      {characters
        .filter((c) => !c.isLocal)
        .map((c) => (
          <OtherCharacter key={c.id} character={c} />
        ))}
      <CrowdImpostors />
    </>
  )
}
