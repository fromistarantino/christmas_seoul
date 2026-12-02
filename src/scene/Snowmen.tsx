/**
 * 눈사람.
 * 3초에 걸쳐 아래 눈덩이 → 위 눈덩이 → 얼굴 순서로 만들어지고,
 * 사라질 때는 스르르 작아진다.
 */
import { useRef, useSyncExternalStore } from 'react'
import { useFrame } from '@react-three/fiber'
import { MathUtils, type Group } from 'three'
import { SNOWMAN_BUILD_SECONDS, SNOWMAN_FADE_SECONDS } from '../world/snowmen'
import { groundHeight } from '../world/walkArea'
import { world, type Snowman } from '../world/worldState'
import { worldNow } from '../world/time'

const SNOW = '#f6f9fd'
const COAL = '#2e2a2a'
const CARROT = '#f08a3a'
const TWIG = '#6b4a35'

/** 0에서 1로 커지다가 끝에서 살짝 넘쳤다 돌아오는 곡선 (통 하고 생기는 느낌) */
function popIn(t: number): number {
  const x = MathUtils.clamp(t, 0, 1)
  const c = 1.9
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2)
}

function SnowmanMesh({ snowman }: { snowman: Snowman }) {
  const root = useRef<Group>(null)
  const bottom = useRef<Group>(null)
  const top = useRef<Group>(null)
  const face = useRef<Group>(null)

  useFrame(() => {
    const now = worldNow()
    // 짓기 진행도: 0~1은 아래, 1~2는 위, 2~3은 얼굴
    const stage = ((now - snowman.startedMs) / 1000 / SNOWMAN_BUILD_SECONDS) * 3
    const bottomScale = popIn(stage / 0.8)
    const topScale = popIn((stage - 1) / 0.8)
    const faceScale = popIn((stage - 2) / 0.7)

    if (bottom.current) bottom.current.scale.setScalar(Math.max(bottomScale, 0.001))
    if (top.current) {
      top.current.visible = stage > 1
      top.current.scale.setScalar(Math.max(topScale, 0.001))
    }
    if (face.current) {
      face.current.visible = stage > 2
      face.current.scale.setScalar(Math.max(faceScale, 0.001))
    }

    // 사라질 때는 전체가 작아진다.
    const fade = 1 - MathUtils.clamp((now - snowman.removeAtMs) / 1000 / SNOWMAN_FADE_SECONDS, 0, 1)
    if (root.current) root.current.scale.setScalar(Math.max(fade * fade, 0.001))
  })

  return (
    // 눈사람은 +z 방향(지은 사람 쪽)을 바라본다.
    <group
      ref={root}
      position={[snowman.x, groundHeight(snowman.x, snowman.z), snowman.z]}
      rotation-y={snowman.heading}
    >
      {/* 아래 눈덩이 */}
      <group ref={bottom} position={[0, 0.36, 0]}>
        <mesh castShadow receiveShadow>
          <sphereGeometry args={[0.42, 20, 16]} />
          <meshStandardMaterial color={SNOW} roughness={1} />
        </mesh>
      </group>

      {/* 위 눈덩이(머리) */}
      <group ref={top} position={[0, 0.94, 0]} visible={false}>
        <mesh castShadow receiveShadow>
          <sphereGeometry args={[0.3, 20, 16]} />
          <meshStandardMaterial color={SNOW} roughness={1} />
        </mesh>

        {/* 얼굴과 꾸밈: 눈, 당근 코, 목도리, 나뭇가지 팔, 단추 */}
        <group ref={face} visible={false}>
          <mesh position={[-0.1, 0.07, 0.27]}>
            <sphereGeometry args={[0.035, 10, 8]} />
            <meshStandardMaterial color={COAL} roughness={0.6} />
          </mesh>
          <mesh position={[0.1, 0.07, 0.27]}>
            <sphereGeometry args={[0.035, 10, 8]} />
            <meshStandardMaterial color={COAL} roughness={0.6} />
          </mesh>
          <mesh position={[0, -0.01, 0.37]} rotation-x={Math.PI / 2}>
            <coneGeometry args={[0.045, 0.2, 10]} />
            <meshStandardMaterial color={CARROT} roughness={0.8} />
          </mesh>
          <mesh position={[0, -0.27, 0]} rotation-x={Math.PI / 2} castShadow>
            <torusGeometry args={[0.2, 0.065, 10, 20]} />
            <meshStandardMaterial color={snowman.scarfColor} roughness={0.9} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              position={[side * 0.52, -0.38, 0]}
              rotation-z={side * -1.0}
              castShadow
            >
              <cylinderGeometry args={[0.018, 0.024, 0.5, 6]} />
              <meshStandardMaterial color={TWIG} roughness={1} />
            </mesh>
          ))}
          {[-0.42, -0.6].map((y) => (
            <mesh key={y} position={[0, y, y === -0.42 ? 0.385 : 0.415]}>
              <sphereGeometry args={[0.03, 8, 8]} />
              <meshStandardMaterial color={COAL} roughness={0.6} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  )
}

export function Snowmen() {
  const snowmen = useSyncExternalStore(world.subscribeSnowmen, world.getSnowmen)
  return (
    <>
      {snowmen.map((s) => (
        <SnowmanMesh key={s.id} snowman={s} />
      ))}
    </>
  )
}
