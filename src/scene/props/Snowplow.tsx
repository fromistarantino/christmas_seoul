/**
 * 제설차. 4~5분에 한 번 도로를 천천히 지나가며 눈을 민다(언제, 어디를 가는지는 traffic.ts가 계산한다).
 *
 * 그리는 것
 *  - 주황색 트럭: 앞의 비스듬한 삽, 짐칸의 제설제 더미, 지붕에서 도는 주황 경광등, 전조등과 후미등.
 *  - 운전석 창 안의 기사 실루엣: 가까이에 캐릭터가 있으면 손을 흔든다.
 *  - 삽 끝에서 길가로 튀는 눈, 지나간 길가에 남는 눈 더미(시간이 지나면 낮아져 사라진다).
 * 소리: 움직이는 동안 "삐- 삐-", 사람이 앞에 있거나 손을 흔들면 가벼운 경적.
 * 외부 모델을 쓰지 않고 상자와 원통으로 만들었다.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, MeshBasicMaterial, MeshStandardMaterial, Object3D, type Group, type InstancedMesh } from 'three'
import { audioEngine } from '../../audio/audioEngine'
import { worldNow } from '../../world/time'
import { world } from '../../world/worldState'
import { env } from '../env'
import { ROAD_HEIGHT } from '../layout'
import { getVehicles, PILE_SECONDS, plow, PLOW } from './traffic'

const BODY = '#e8912d'
const DARK = '#2c2f36'
/** 한꺼번에 그리는 눈 더미의 수 */
const MAX_PILES = 260
/** 삽 끝에서 튀는 눈 알갱이의 수 */
const SPRAY = 16

const scratch = new Object3D()

export function Snowplow() {
  const vehicle = useMemo(() => getVehicles('plow')[0] ?? null, [])
  const group = useRef<Group>(null)
  const beacon = useRef<Group>(null)
  const arm = useRef<Group>(null)
  const spray = useRef<Group>(null)
  const piles = useRef<InstancedMesh>(null)
  const lights = useMemo(
    () => ({
      head: new MeshBasicMaterial(),
      tail: new MeshBasicMaterial(),
      beacon: new MeshBasicMaterial({ color: '#ff9a2e' }),
      // 차체와 삽: 밤에도 주황색이 읽히도록 스스로 조금 빛난다(가로등 빛이 닿는 것처럼)
      body: new MeshStandardMaterial({ color: BODY, roughness: 0.58, emissive: BODY }),
      blade: new MeshStandardMaterial({ color: '#f1c232', roughness: 0.5, metalness: 0.2, emissive: '#f1c232' }),
      beam: new MeshBasicMaterial({ color: '#ff8a1e', transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false }),
    }),
    [],
  )
  const state = useRef({ honks: 0, lastBeep: -1, wave: 0 }).current

  useFrame((frame, delta) => {
    if (!vehicle) return
    const now = worldNow()
    const t = frame.clock.elapsedTime

    // 길가의 눈 더미: 생긴 뒤로 천천히 낮아진다.
    const mesh = piles.current
    if (mesh) {
      let count = 0
      for (const pile of plow.piles) {
        const age = (now - pile.bornMs) / 1000
        if (age < 0 || age > PILE_SECONDS || count >= MAX_PILES) continue
        // 처음 1.5초 동안 쌓이고, 그 뒤로 서서히 낮아진다.
        const size = Math.min(age / 1.5, 1) * Math.pow(1 - age / PILE_SECONDS, 0.7) * env.snowCover
        scratch.position.set(pile.x, ROAD_HEIGHT - 0.03, pile.z)
        scratch.rotation.set(0, pile.seed * 6.28, 0)
        scratch.scale.set((0.75 + pile.seed * 0.5) * (0.55 + size * 0.45), (0.3 + pile.seed * 0.22) * size, (0.6 + pile.seed * 0.3) * (0.55 + size * 0.45))
        scratch.updateMatrix()
        mesh.setMatrixAt(count++, scratch.matrix)
      }
      mesh.count = count
      mesh.instanceMatrix.needsUpdate = true
    }

    const g = group.current
    if (!g) return
    g.visible = vehicle.visible
    if (!vehicle.visible) {
      state.honks = plow.honks
      return
    }
    g.position.set(vehicle.x, ROAD_HEIGHT, vehicle.z)
    g.rotation.y = vehicle.heading
    g.scale.setScalar(vehicle.scale)

    // 경광등: 빙글빙글 돈다.
    if (beacon.current) beacon.current.rotation.y = t * 5.5
    const on = env.lampLevel
    lights.head.color.setRGB(0.85 + on * 2.2, 0.85 + on * 1.7, 0.8 + on * 0.75)
    lights.tail.color.setRGB(0.5 + on * 1.9, 0.08 + on * 0.14, 0.06 + on * 0.08)
    lights.beacon.color.setRGB(1.6 + on * 1.6, 0.75 + on * 0.5, 0.12)
    lights.beam.opacity = 0.25 + on * 0.45
    lights.body.emissiveIntensity = lights.blade.emissiveIntensity = 0.04 + on * 0.3

    // 기사: 가까이(22m)에 캐릭터가 있으면 손을 흔든다.
    let near = false
    for (const person of world.getCharacters()) {
      if (Math.hypot(person.x - vehicle.x, person.z - vehicle.z) < 22) {
        near = true
        break
      }
    }
    state.wave += ((near ? 1 : 0) - state.wave) * Math.min(delta * 4, 1)
    if (arm.current) arm.current.rotation.z = -0.5 * state.wave + Math.sin(t * 7) * 0.45 * state.wave

    // 삽 끝에서 길가로 튀는 눈: 달리는 동안에만
    if (spray.current) {
      const strength = Math.min(vehicle.speed / PLOW.speed, 1) * Math.min(env.snowCover * 2, 1)
      spray.current.visible = strength > 0.1
      spray.current.children.forEach((child, i) => {
        const phase = (t * 1.6 + i / SPRAY) % 1
        const side = (i % 4) * 0.12
        child.position.set(-phase * (1.3 + side), Math.sin(phase * Math.PI) * (0.55 + side) + 0.1, -phase * 0.9 + ((i * 7) % 5) * 0.08)
        child.scale.setScalar((1 - phase * 0.6) * strength)
      })
    }

    // 소리: 움직이는 동안 1.3초마다 "삐-", 경적은 traffic.ts가 센 만큼
    const beat = Math.floor(now / 1300)
    if (beat !== state.lastBeep) {
      state.lastBeep = beat
      if (vehicle.speed > 0.4) audioEngine.plowBeep(vehicle.x, vehicle.z)
    }
    if (plow.honks !== state.honks) {
      state.honks = plow.honks
      audioEngine.horn(vehicle.x, vehicle.z)
    }
  })

  if (!vehicle) return null
  const half = PLOW.length / 2
  return (
    <group>
      {/* 차는 +z 방향이 앞이다. 기준점은 바퀴가 닿는 바닥 가운데다. */}
      <group ref={group} visible={false}>
        {/* 차대와 바퀴 */}
        <mesh position={[0, 0.62, -0.3]} castShadow>
          <boxGeometry args={[2.1, 0.3, PLOW.length - 1.4]} />
          <meshStandardMaterial color={DARK} roughness={0.8} />
        </mesh>
        {[-0.98, 0.98].map((x) =>
          [1.9, -1.2, -2.5].map((z) => (
            <mesh key={`${x}:${z}`} position={[x, 0.48, z]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.48, 0.48, 0.34, 14]} />
              <meshStandardMaterial color="#1b1c20" roughness={0.9} />
            </mesh>
          )),
        )}
        {/* 운전실 */}
        <mesh position={[0, 1.62, 1.75]} castShadow>
          <boxGeometry args={[2.3, 1.75, 1.9]} />
          <primitive object={lights.body} attach="material" />
        </mesh>
        {/* 앞 유리와 옆 창 */}
        <mesh position={[0, 1.98, 2.71]}>
          <boxGeometry args={[1.95, 0.78, 0.04]} />
          <meshStandardMaterial color="#27364a" roughness={0.2} metalness={0.3} />
        </mesh>
        {[-1.16, 1.16].map((x) => (
          <mesh key={x} position={[x, 1.98, 1.85]}>
            <boxGeometry args={[0.04, 0.72, 1.2]} />
            <meshStandardMaterial color="#27364a" roughness={0.2} metalness={0.3} />
          </mesh>
        ))}
        {/* 기사 실루엣: 인도 쪽(오른쪽) 창에 머리와 흔드는 손이 보인다 */}
        <group position={[-1.19, 1.86, 1.85]}>
          <mesh position={[0, 0.1, 0.15]}>
            <sphereGeometry args={[0.2, 10, 8]} />
            <meshBasicMaterial color="#0d1016" />
          </mesh>
          <mesh position={[0, -0.22, 0.15]}>
            <boxGeometry args={[0.03, 0.34, 0.5]} />
            <meshBasicMaterial color="#0d1016" />
          </mesh>
          <group ref={arm} position={[-0.01, -0.12, -0.25]} rotation={[0, Math.PI / 2, 0]}>
            <mesh position={[0, 0.2, 0]}>
              <boxGeometry args={[0.09, 0.4, 0.03]} />
              <meshBasicMaterial color="#0d1016" />
            </mesh>
            <mesh position={[0, 0.44, 0]}>
              <sphereGeometry args={[0.085, 8, 6]} />
              <meshBasicMaterial color="#0d1016" />
            </mesh>
          </group>
        </group>
        {/* 짐칸과 제설제 더미 */}
        <mesh position={[0, 1.4, -1.55]} castShadow>
          <boxGeometry args={[2.3, 1.2, 4.3]} />
          <primitive object={lights.body} attach="material" />
        </mesh>
        <mesh position={[0, 2.0, -1.55]} scale={[1, 0.4, 1.9]}>
          <sphereGeometry args={[1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#e9eef2" roughness={1} emissive="#a9a2b5" emissiveIntensity={0.35} />
        </mesh>
        {/* 뒤의 빗금 판 */}
        <mesh position={[0, 1.2, -half + 0.04]}>
          <boxGeometry args={[2.1, 0.5, 0.04]} />
          <meshStandardMaterial color="#f1c232" roughness={0.6} />
        </mesh>
        {/* 삽: 비스듬히 달려서 눈을 오른쪽(길가)으로 민다 */}
        <group position={[0, 0.5, half + 0.55]} rotation={[0, 0.38, 0]}>
          <mesh rotation={[0.25, 0, 0]} castShadow>
            <boxGeometry args={[3.5, 0.95, 0.1]} />
            <primitive object={lights.blade} attach="material" />
          </mesh>
          <mesh position={[0, -0.42, 0.12]}>
            <boxGeometry args={[3.5, 0.12, 0.1]} />
            <meshStandardMaterial color={DARK} roughness={0.6} />
          </mesh>
          {/* 삽 앞에 밀려 쌓인 눈 */}
          <mesh position={[-0.3, -0.25, 0.35]} scale={[1.5, 0.3, 0.35]}>
            <sphereGeometry args={[1, 10, 6]} />
            <meshStandardMaterial color="#f4f7fa" roughness={1} emissive="#a9a2b5" emissiveIntensity={0.35} />
          </mesh>
        </group>
        {/* 삽을 잡는 팔 */}
        <mesh position={[0, 0.6, half + 0.1]}>
          <boxGeometry args={[1.2, 0.16, 0.9]} />
          <meshStandardMaterial color={DARK} roughness={0.7} />
        </mesh>
        {/* 삽 오른쪽 끝에서 튀는 눈 */}
        <group ref={spray} position={[-1.7, 0.2, half + 0.1]}>
          {Array.from({ length: SPRAY }, (_, i) => (
            <mesh key={i}>
              <sphereGeometry args={[0.13, 6, 5]} />
              <meshStandardMaterial color="#ffffff" roughness={1} emissive="#a9a2b5" emissiveIntensity={0.45} />
            </mesh>
          ))}
        </group>
        {/* 경광등: 지붕 위에서 돈다 */}
        <mesh position={[0, 2.56, 1.75]} material={lights.beacon}>
          <cylinderGeometry args={[0.14, 0.16, 0.2, 10]} />
        </mesh>
        <group ref={beacon} position={[0, 2.58, 1.75]}>
          {[0, Math.PI].map((angle) => (
            <mesh key={angle} rotation={[0, angle, 0]} position={[Math.sin(angle) * 0.75, 0, Math.cos(angle) * 0.75]} material={lights.beam}>
              <boxGeometry args={[0.22, 0.16, 1.5]} />
            </mesh>
          ))}
        </group>
        {/* 전조등과 후미등 */}
        {[-0.85, 0.85].map((x) => (
          <group key={x}>
            <mesh position={[x, 1.02, 2.72]} material={lights.head}>
              <sphereGeometry args={[0.14, 8, 6]} />
            </mesh>
            <mesh position={[x, 0.85, -half + 0.05]} material={lights.tail}>
              <sphereGeometry args={[0.11, 8, 6]} />
            </mesh>
          </group>
        ))}
      </group>
      {/* 길가의 눈 더미 */}
      <instancedMesh ref={piles} args={[undefined, undefined, MAX_PILES]} frustumCulled={false} receiveShadow>
        <sphereGeometry args={[1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#f2f5f9" roughness={1} emissive="#a9a2b5" emissiveIntensity={0.42} />
      </instancedMesh>
    </group>
  )
}
