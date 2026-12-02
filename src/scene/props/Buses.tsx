/**
 * 도로를 지나가는 버스.
 * 정해진 길을 따라 천천히 달리고, 밤에는 창문과 전조등에 불이 켜진다.
 * 버스는 걷는 구역 밖의 차도로만 다녀서 캐릭터와 부딪히지 않는다.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CatmullRomCurve3, MeshBasicMaterial, MeshStandardMaterial, Vector3, type Group } from 'three'
import { env } from '../env'
import { BUS_ROUTES, ROAD_HEIGHT } from '../layout'
import { reportMovingSound } from '../../audio/soundField'
import { addSnow } from '../snowMaterial'

/** 버스의 빠르기(m/s) */
const SPEED = 8.5
/** 길 가운데에서 오른쪽 차로까지의 거리(m) */
const LANE_OFFSET = 3.3
/** 길의 양 끝에서 이 거리(m) 동안 서서히 나타나고 사라진다 */
const FADE_DISTANCE = 30

// 서울 버스의 색: 파랑(간선)과 초록(지선). 글자나 표지는 넣지 않는다.
const BODY_COLORS = ['#2f6fbf', '#3a9a5c', '#2f6fbf', '#3a9a5c']

interface BusPlan {
  route: CatmullRomCurve3
  length: number
  /** +1이면 길의 정방향, -1이면 반대 방향 */
  direction: 1 | -1
  /** 출발 시각을 어긋나게 하는 값(m) */
  startAt: number
  color: string
}

interface BusLights {
  windows: MeshBasicMaterial
  head: MeshBasicMaterial
  tail: MeshBasicMaterial
}

function Bus({ plan, lights }: { plan: BusPlan; lights: BusLights }) {
  const windows = lights.windows
  const group = useRef<Group>(null)
  const scratch = useMemo(() => ({ point: new Vector3(), tangent: new Vector3() }), [])
  const lapState = useRef({ lap: -1, running: true })
  const soundId = useMemo(() => `bus-${plan.startAt}-${plan.direction}`, [plan])
  const body = useMemo(() => {
    const material = new MeshStandardMaterial({ color: plan.color, roughness: 0.6 })
    addSnow(material)
    return material
  }, [plan.color])

  useFrame((state) => {
    if (!group.current) return
    // 길을 끝까지 가면 처음으로 돌아간다. 끝과 끝 사이에 잠깐 쉬는 구간을 둔다.
    const loop = plan.length + 60
    const distance = state.clock.elapsedTime * SPEED + plan.startAt
    const travelled = distance % loop
    // 이번 바퀴를 달릴지는 출발할 때 한 번 정한다: 차가 드문 시간대에는 건너뛰는 바퀴가 많다.
    const lap = Math.floor(distance / loop)
    if (lap !== lapState.current.lap) {
      const chance = Math.abs(Math.sin(lap * 91.7 + plan.startAt * 0.37)) // 바퀴마다 정해진 값(0~1)
      lapState.current = { lap, running: chance < env.mood.traffic }
    }
    if (travelled > plan.length || !lapState.current.running) {
      group.current.visible = false
      reportMovingSound(soundId, 0, 0, 0)
      return
    }
    group.current.visible = true
    const u = plan.direction === 1 ? travelled / plan.length : 1 - travelled / plan.length
    plan.route.getPointAt(u, scratch.point)
    plan.route.getTangentAt(u, scratch.tangent).multiplyScalar(plan.direction)
    // 진행 방향의 오른쪽으로 비켜서 달린다.
    const rightX = -scratch.tangent.z
    const rightZ = scratch.tangent.x
    group.current.position.set(
      scratch.point.x + rightX * LANE_OFFSET,
      ROAD_HEIGHT,
      scratch.point.z + rightZ * LANE_OFFSET,
    )
    group.current.rotation.y = Math.atan2(scratch.tangent.x, scratch.tangent.z)
    // 지나가는 소리가 이 자리에서 나게 한다(버스는 승용차보다 크게 들린다).
    reportMovingSound(soundId, group.current.position.x, group.current.position.z, 1)
    // 양 끝에서는 작아졌다가 커지며 자연스럽게 나타나고 사라진다(멀어서 눈에 잘 띄지 않는다).
    const edge = Math.min(travelled, plan.length - travelled)
    group.current.scale.setScalar(Math.min(edge / FADE_DISTANCE, 1) * 0.999 + 0.001)
  })

  return (
    // 버스는 +z 방향이 앞이다. 길이 11m, 폭 2.5m, 높이 3.1m
    <group ref={group} visible={false}>
      {/* 몸통 */}
      <mesh position={[0, 1.75, 0]} material={body}>
        <boxGeometry args={[2.5, 2.6, 11]} />
      </mesh>
      {/* 옆 창문 띠와 앞뒤 유리 */}
      <mesh position={[0, 2.25, 0]} material={windows}>
        <boxGeometry args={[2.54, 0.95, 9.6]} />
      </mesh>
      <mesh position={[0, 2.1, 0]} material={windows}>
        <boxGeometry args={[2.1, 1.2, 11.04]} />
      </mesh>
      {/* 바퀴 */}
      {[-3.4, 3.2].map((wz) =>
        [-1.15, 1.15].map((wx) => (
          <mesh key={`${wz}${wx}`} position={[wx, 0.5, wz]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.5, 0.5, 0.3, 12]} />
            <meshStandardMaterial color="#1c1c20" roughness={0.9} />
          </mesh>
        )),
      )}
      {/* 전조등과 후미등 */}
      {[-0.85, 0.85].map((lx) => (
        <group key={lx}>
          <mesh position={[lx, 0.95, 5.52]} material={lights.head}>
            <sphereGeometry args={[0.16, 8, 8]} />
          </mesh>
          <mesh position={[lx, 1.0, -5.52]} material={lights.tail}>
            <sphereGeometry args={[0.13, 8, 8]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

export function Buses() {
  // 창문 재질은 모든 버스가 함께 쓴다. 밤에는 실내등이 켜진 것처럼 따뜻하게 빛난다.
  const lights = useMemo<BusLights>(
    () => ({ windows: new MeshBasicMaterial(), head: new MeshBasicMaterial(), tail: new MeshBasicMaterial() }),
    [],
  )

  const plans = useMemo<BusPlan[]>(() => {
    const list: BusPlan[] = []
    BUS_ROUTES.forEach((points, r) => {
      const route = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal')
      const length = route.getLength()
      // 길마다 양방향으로 두 대씩, 서로 다른 때에 출발한다.
      for (let i = 0; i < 4; i++) {
        list.push({
          route,
          length,
          direction: i % 2 === 0 ? 1 : -1,
          startAt: (i * (length + 60)) / 4 + r * 130,
          color: BODY_COLORS[(r * 2 + i) % BODY_COLORS.length],
        })
      }
    })
    return list
  }, [])

  useFrame(() => {
    // 낮: 어두운 유리색, 밤: 호박색 실내등 (1보다 큰 값은 블룸으로 번진다)
    const on = env.lampLevel
    lights.windows.color.setRGB(0.16 + on * 1.75, 0.2 + on * 1.0, 0.26 + on * 0.22)
    // 전조등은 따뜻한 흰색, 후미등은 붉은색. 낮에는 꺼진 등으로 보인다.
    lights.head.color.setRGB(0.85 + on * 2.3, 0.85 + on * 1.8, 0.8 + on * 0.8)
    lights.tail.color.setRGB(0.5 + on * 1.9, 0.08 + on * 0.16, 0.06 + on * 0.1)
  })

  return (
    <group>
      {plans.map((plan, i) => (
        <Bus key={i} plan={plan} lights={lights} />
      ))}
    </group>
  )
}
