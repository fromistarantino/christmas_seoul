/**
 * 길고양이의 모습. 공, 원뿔, 원통 같은 단순한 도형으로 만든다.
 * 어디에 있고 무엇을 하는지는 월드 상태(world/cats.ts)가 정하고, 여기서는 그에 맞는 몸짓을 그린다:
 * 걷기, 앉기, 털 고르기, 웅크려 자기, 달아나기, 다가오는 사람 쳐다보기,
 * 쪼그려 앉은 사람에게 다가와 몸 비비기(머리 위에 작은 하트), 옆에 앉기, 조금 따라가기.
 * 울 때는 그 자리에서 소리가 난다.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { MathUtils, MeshBasicMaterial, MeshStandardMaterial, Shape, ShapeGeometry, type Group, type Mesh } from 'three'
import { audioEngine } from '../../audio/audioEngine'
import { worldNow } from '../../world/time'
import { groundHeight } from '../../world/walkArea'
import { world, type CatState } from '../../world/worldState'
import { env } from '../env'
import { addSnow } from '../snowMaterial'

/** 털 무늬별 색: [몸, 배와 발끝, 귀 안쪽] */
const COATS: Record<CatState['coat'], [string, string, string]> = {
  cheese: ['#d98f3c', '#f6e2c4', '#f0b0a0'],
  mackerel: ['#7b7c82', '#d9d6cf', '#e0a8a0'],
  tuxedo: ['#27262b', '#f2efe8', '#d99a96'],
}

/** 하트 모양(가로 1쯤). 모든 고양이가 함께 쓴다 */
let heartGeometry: ShapeGeometry | null = null
function getHeartGeometry(): ShapeGeometry {
  if (!heartGeometry) {
    const shape = new Shape()
    shape.moveTo(0, -0.45)
    shape.bezierCurveTo(-0.75, 0.05, -0.5, 0.62, 0, 0.28)
    shape.bezierCurveTo(0.5, 0.62, 0.75, 0.05, 0, -0.45)
    heartGeometry = new ShapeGeometry(shape, 8)
  }
  return heartGeometry
}

function Cat({ cat }: { cat: CatState }) {
  const heart = useRef<Mesh>(null)
  const heartMaterial = useMemo(() => new MeshBasicMaterial({ color: '#ff6f8f', transparent: true, opacity: 0, depthWrite: false, fog: false }), [])
  const root = useRef<Group>(null)
  const body = useRef<Group>(null)
  const head = useRef<Group>(null)
  const tail = useRef<Group>(null)
  const tailTip = useRef<Group>(null)
  const legs = useRef<(Mesh | null)[]>([])
  const shown = useRef({ x: cat.x, z: cat.z, heading: cat.heading, stride: 0, sit: 0, curl: 0, groom: 0, headYaw: 0, rub: 0, love: 0 })
  const seed = useMemo(() => Math.random() * 50, [])

  const materials = useMemo(() => {
    const [fur, belly, ear] = COATS[cat.coat]
    const make = (color: string) => {
      const material = new MeshStandardMaterial({ color, roughness: 1 })
      addSnow(material, { snow: false, warmth: 1.3, rim: 0.7 })
      return material
    }
    // 눈은 밤에 조명을 받아 반짝인다.
    return { fur: make(fur), belly: make(belly), ear: make(ear), eye: new MeshBasicMaterial() }
  }, [cat.coat])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime + seed
    const s = shown.current
    const beforeX = s.x
    const beforeZ = s.z
    // (서버가 움직이는 고양이는 자리가 1초에 5번 온다. 조금 느긋하게 따라가야 매끄럽다)
    s.x = MathUtils.damp(s.x, cat.x, 9, dt)
    s.z = MathUtils.damp(s.z, cat.z, 9, dt)
    s.heading += Math.atan2(Math.sin(cat.heading - s.heading), Math.cos(cat.heading - s.heading)) * Math.min(dt * 10, 1)
    const moved = Math.hypot(s.x - beforeX, s.z - beforeZ)
    const speed = moved / dt
    s.stride += moved * 14
    const walking = MathUtils.clamp(speed / 0.6, 0, 1)

    s.sit = MathUtils.damp(s.sit, cat.mood === 'sit' || cat.mood === 'groom' || cat.mood === 'beside' ? 1 : 0, 6, dt)
    s.rub = MathUtils.damp(s.rub, cat.mood === 'rub' ? 1 : 0, 5, dt)
    // 하트: 몸을 비비는 동안과, 옆에 앉은 뒤 몇 초 동안 떠 있다.
    const loving = cat.mood === 'rub' || (cat.mood === 'beside' && worldNow() - cat.moodStartedMs < 4000)
    s.love = MathUtils.damp(s.love, loving ? 1 : 0, 4, dt)
    s.curl = MathUtils.damp(s.curl, cat.mood === 'curl' ? 1 : 0, 3, dt)
    s.groom = MathUtils.damp(s.groom, cat.mood === 'groom' ? 1 : 0, 5, dt)

    if (root.current) {
      root.current.position.set(s.x, groundHeight(s.x, s.z), s.z)
      root.current.rotation.y = s.heading
      // 몸을 비빌 때는 사람 쪽으로 몸을 기댄다.
      root.current.rotation.z = Math.sin(t * 2.6) * 0.1 * s.rub + 0.12 * s.rub
    }
    if (heart.current) {
      heart.current.visible = s.love > 0.02
      const bob = Math.sin(t * 2.2) * 0.02
      heart.current.position.set(0, 0.56 + bob + s.love * 0.06, 0.12)
      heart.current.scale.setScalar(0.11 * (0.6 + 0.4 * s.love) * (1 + Math.sin(t * 5) * 0.08))
      // 하트는 늘 화면을 마주 본다.
      heart.current.quaternion.copy(state.camera.quaternion)
      if (root.current) heart.current.quaternion.premultiply(root.current.quaternion.clone().invert())
      heartMaterial.opacity = s.love * 0.95
    }
    if (body.current) {
      // 앉으면 엉덩이가 내려가 몸이 비스듬히 서고, 웅크리면 납작하고 둥글게 말린다. 잘 때는 느리게 숨 쉰다.
      const breath = 1 + Math.sin(t * 1.4) * 0.03 * s.curl
      body.current.rotation.x = -0.62 * s.sit * (1 - s.curl)
      body.current.position.y = 0.2 - 0.045 * s.sit - 0.09 * s.curl + Math.abs(Math.sin(s.stride)) * 0.012 * walking
      body.current.position.z = -0.04 * s.sit
      body.current.scale.set(1 + 0.25 * s.curl, (1 - 0.15 * s.curl) * breath, 1 - 0.12 * s.curl)
    }
    // 다리: 걸을 때 앞뒤로 엇갈려 움직인다. 웅크리면 몸 아래로 숨는다.
    legs.current.forEach((leg, i) => {
      if (!leg) return
      const front = i < 2
      const phase = s.stride + (i % 2 === 0 ? 0 : Math.PI) + (front ? 0 : Math.PI)
      leg.rotation.x = Math.sin(phase) * 0.55 * walking + (front ? 0 : 0.9 * s.sit)
      leg.position.y = 0.085 - 0.05 * s.curl - (front ? 0 : 0.03 * s.sit)
      leg.position.z = (front ? 0.13 : -0.12) + (front ? -0.03 : 0.07) * s.sit
      leg.scale.y = 1 - 0.6 * s.curl
    })
    if (head.current) {
      // 사람을 쳐다본다: 고개를 그쪽으로 돌린다(몸은 그대로).
      let yaw = 0
      if (cat.lookAt && cat.mood !== 'curl' && cat.mood !== 'flee') {
        const want = Math.atan2(cat.lookAt.x - s.x, cat.lookAt.z - s.z)
        yaw = MathUtils.clamp(Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading)), -1.3, 1.3)
      }
      s.headYaw = MathUtils.damp(s.headYaw, yaw, 5, dt)
      // 털 고르기: 고개를 숙여 앞발을 핥는 동작을 되풀이한다.
      const lick = Math.max(Math.sin(t * 5), 0) * s.groom
      head.current.rotation.y = s.headYaw * (1 - s.groom * 0.7)
      head.current.rotation.x = 0.5 * s.groom + lick * 0.25 + 0.7 * s.curl
      head.current.position.set(0.05 * s.curl, 0.31 + 0.05 * s.sit * (1 - s.curl) - 0.15 * s.curl - lick * 0.015, 0.2 - 0.05 * s.sit - 0.02 * s.curl)
    }
    if (tail.current && tailTip.current) {
      // 꼬리: 걸을 때는 세우고, 앉으면 바닥에 눕혀 끝만 까딱이고, 웅크리면 몸을 감싼다.
      const flick = Math.sin(t * 2.3) * 0.25 + Math.sin(t * 0.7) * 0.2
      tail.current.rotation.x = MathUtils.lerp(-0.9 - walking * 0.5 - s.rub * 0.6, 0.9, Math.max(s.sit, s.curl))
      tail.current.rotation.y = flick * 0.4 + 1.6 * s.curl + 0.9 * s.sit * (1 - s.curl)
      tailTip.current.rotation.x = -0.5 + flick * 0.5 * (1 - s.curl)
      tailTip.current.rotation.y = 0.9 * s.curl + flick * 0.5 * s.sit
    }
    // 자는 동안에는 눈을 감는다.
    materials.eye.color.setRGB(0.75, 0.95, 0.4).multiplyScalar((0.35 + env.lampLevel * 1.3) * (1 - s.curl))
  })

  return (
    // 고양이는 +z 방향을 본다. 몸길이 50cm쯤. 캐릭터 옆에서 눈에 띄도록 조금 키웠다.
    <group ref={root} scale={1.2}>
      <mesh ref={heart} geometry={getHeartGeometry()} material={heartMaterial} visible={false} renderOrder={3} />
      <mesh position={[0, 0.01, 0]} rotation-x={-Math.PI / 2} renderOrder={1}>
        <circleGeometry args={[0.2, 14]} />
        <meshBasicMaterial color="#0a1026" transparent opacity={0.22} depthWrite={false} />
      </mesh>
      {[[-0.055, 0.13], [0.055, 0.13], [-0.055, -0.12], [0.055, -0.12]].map(([x, z], i) => (
        <mesh key={i} ref={(mesh) => { legs.current[i] = mesh }} position={[x, 0.085, z]} material={i < 2 ? materials.belly : materials.fur}>
          <cylinderGeometry args={[0.024, 0.02, 0.17, 6]} />
        </mesh>
      ))}
      <group ref={body} position={[0, 0.2, 0]}>
        <mesh scale={[0.1, 0.095, 0.2]} material={materials.fur}>
          <sphereGeometry args={[1, 14, 10]} />
        </mesh>
        {/* 가슴의 흰 털 */}
        <mesh position={[0, -0.02, 0.13]} scale={[0.07, 0.07, 0.08]} material={materials.belly}>
          <sphereGeometry args={[1, 10, 8]} />
        </mesh>
        {/* 꼬리: 두 마디 */}
        <group ref={tail} position={[0, 0.03, -0.18]}>
          <mesh position={[0, 0, -0.07]} rotation-x={Math.PI / 2} material={materials.fur}>
            <cylinderGeometry args={[0.02, 0.022, 0.15, 6]} />
          </mesh>
          <group ref={tailTip} position={[0, 0, -0.14]}>
            <mesh position={[0, 0, -0.065]} rotation-x={Math.PI / 2} material={materials.fur}>
              <cylinderGeometry args={[0.012, 0.02, 0.14, 6]} />
            </mesh>
          </group>
        </group>
      </group>
      <group ref={head} position={[0, 0.31, 0.2]}>
        <mesh scale={[1.08, 0.92, 0.95]} material={materials.fur}>
          <sphereGeometry args={[0.085, 14, 10]} />
        </mesh>
        {/* 주둥이 */}
        <mesh position={[0, -0.025, 0.065]} scale={[1.2, 0.8, 0.8]} material={materials.belly}>
          <sphereGeometry args={[0.035, 8, 6]} />
        </mesh>
        {/* 귀 */}
        {[-0.05, 0.05].map((x) => (
          <group key={x} position={[x, 0.075, -0.005]} rotation-z={x < 0 ? 0.25 : -0.25}>
            <mesh material={materials.fur}>
              <coneGeometry args={[0.032, 0.06, 4]} />
            </mesh>
            <mesh position={[0, -0.005, 0.008]} scale={0.6} material={materials.ear}>
              <coneGeometry args={[0.032, 0.06, 4]} />
            </mesh>
          </group>
        ))}
        {/* 눈 */}
        {[-0.034, 0.034].map((x) => (
          <mesh key={x} position={[x, 0.012, 0.074]} scale={[1, 1.2, 0.5]} material={materials.eye}>
            <sphereGeometry args={[0.013, 8, 6]} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

export function Cats() {
  const cats = world.getCats()
  // 고양이가 울면 그 자리에서 소리가 난다.
  useEffect(() => world.onMeow((cat) => audioEngine.meow(cat.x, cat.z)), [])
  return (
    <>
      {cats.map((cat) => (
        <Cat key={cat.id} cat={cat} />
      ))}
    </>
  )
}
