/**
 * 도로를 지나가는 버스.
 * 정해진 길을 따라 천천히 달리고, 밤에는 창문과 전조등에 불이 켜진다.
 * 어디를 어떻게 달리는지(횡단보도 앞에서 멈추는 것 포함)는 traffic.ts가 계산한다.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { MeshBasicMaterial, MeshStandardMaterial, type Group } from 'three'
import { env } from '../env'
import { ROAD_HEIGHT } from '../layout'
import { addSnow } from '../snowMaterial'
import { getVehicles, type Vehicle } from './traffic'


// 서울 버스의 색: 파랑(간선)과 초록(지선). 글자나 표지는 넣지 않는다.
const BODY_COLORS = ['#2f6fbf', '#3a9a5c', '#2f6fbf', '#3a9a5c']

interface BusLights {
  windows: MeshBasicMaterial
  head: MeshBasicMaterial
  tail: MeshBasicMaterial
}

function Bus({ vehicle, lights }: { vehicle: Vehicle; lights: BusLights }) {
  const windows = lights.windows
  const group = useRef<Group>(null)
  const body = useMemo(() => {
    const material = new MeshStandardMaterial({ color: BODY_COLORS[vehicle.variant % BODY_COLORS.length], roughness: 0.6 })
    addSnow(material)
    return material
  }, [vehicle.variant])

  useFrame(() => {
    if (!group.current) return
    // 어디에 있는지는 traffic.ts가 계산해 둔다.
    group.current.visible = vehicle.visible
    if (!vehicle.visible) return
    group.current.position.set(vehicle.x, ROAD_HEIGHT, vehicle.z)
    group.current.rotation.y = vehicle.heading
    group.current.scale.setScalar(vehicle.scale)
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

  const buses = useMemo(() => getVehicles('bus'), [])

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
      {buses.map((vehicle) => (
        <Bus key={vehicle.id} vehicle={vehicle} lights={lights} />
      ))}
    </group>
  )
}
