/**
 * 버스 정류장: 서 있는 버스 한 대, 지붕이 있는 대기소, 표지판.
 * 버스는 움직이지 않는다. 문 앞에서 스페이스를 누르면 다른 맵을 고르는 판이 열린다(world/mapTravel.ts).
 * 자리는 맵 묶음의 busStop, 생김새의 치수는 world/places.ts의 BUS_STOP_SHAPE에 있다.
 * 모양은 모두 단순한 도형이다. 글자나 상표는 넣지 않는다.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, MeshBasicMaterial, MeshStandardMaterial, type Group } from 'three'
import { BUS_STOP, BUS_STOP_SHAPE, busStopPoint } from '../../world/places'
import { groundHeight } from '../../world/walkArea'
import { world } from '../../world/worldState'
import { env } from '../env'
import { ROAD_HEIGHT } from '../layout'
import { addSnow } from '../snowMaterial'
import { requestSpot } from '../warmLight'

/** 이 거리(m) 안에서만 그린다 */
const SHOW_WITHIN = 180
const GLOW_COLOR = new Color('#ffc27a')

export function BusStop() {
  const root = useRef<Group>(null)
  const shape = BUS_STOP_SHAPE
  // 보도의 높이: 대기소가 선 자리의 바닥
  const shelterAt = busStopPoint(shape.shelter.forward, shape.shelter.right)
  const walkY = groundHeight(shelterAt.x, shelterAt.z)

  const materials = useMemo(() => {
    const body = new MeshStandardMaterial({ color: '#c8343a', roughness: 0.6 })
    addSnow(body)
    const trim = new MeshStandardMaterial({ color: '#f4ede0', roughness: 0.7 })
    addSnow(trim, { snow: false })
    const dark = new MeshStandardMaterial({ color: '#1c1c20', roughness: 0.9 })
    addSnow(dark, { snow: false })
    const metal = new MeshStandardMaterial({ color: '#39404d', roughness: 0.55, metalness: 0.3 })
    addSnow(metal, { snow: false })
    const roof = new MeshStandardMaterial({ color: '#2f6f5a', roughness: 0.7 })
    addSnow(roof)
    const wood = new MeshStandardMaterial({ color: '#8a5a36', roughness: 0.85 })
    addSnow(wood, { snowAmount: 0.5 })
    const glass = new MeshStandardMaterial({ color: '#bcd6e6', roughness: 0.2, transparent: true, opacity: 0.32, depthWrite: false })
    addSnow(glass, { snow: false })
    const sign = new MeshStandardMaterial({ color: '#2f6fbf', roughness: 0.6 })
    addSnow(sign, { snow: false })
    const wreath = new MeshStandardMaterial({ color: '#2f7d4f', roughness: 0.9 })
    addSnow(wreath, { snowAmount: 0.4 })
    // 스스로 빛나는 것들: 창문, 열린 문 안, 전조등, 대기소의 등 (색은 매 프레임 정한다)
    const windows = new MeshBasicMaterial()
    const door = new MeshBasicMaterial()
    const head = new MeshBasicMaterial()
    const tail = new MeshBasicMaterial()
    const lamp = new MeshBasicMaterial()
    const bow = new MeshBasicMaterial({ color: '#d8343a' })
    return { body, trim, dark, metal, roof, wood, glass, sign, wreath, windows, door, head, tail, lamp, bow }
  }, [])

  useFrame(() => {
    const me = world.getLocalCharacter()
    if (!root.current || !me) return
    root.current.visible = Math.hypot(me.x - BUS_STOP.x, me.z - BUS_STOP.z) < SHOW_WITHIN
    if (!root.current.visible) return
    // 낮: 어두운 유리색, 밤: 호박색 실내등 (1보다 큰 값은 블룸으로 번진다)
    const on = env.lampLevel
    materials.windows.color.setRGB(0.16 + on * 1.75, 0.2 + on * 1.0, 0.26 + on * 0.22)
    // 열린 문 안은 낮에도 조금 밝다(안으로 들어오라는 듯이).
    materials.door.color.setRGB(0.55 + on * 0.75, 0.42 + on * 0.48, 0.26 + on * 0.12)
    // 서 있는 버스라 전조등은 약하게만 켠다.
    materials.head.color.setRGB(0.85 + on * 0.9, 0.85 + on * 0.7, 0.8 + on * 0.3)
    materials.tail.color.setRGB(0.5 + on * 1.2, 0.08 + on * 0.1, 0.06 + on * 0.06)
    materials.lamp.color.setRGB(0.5 + on * 2.0, 0.45 + on * 1.3, 0.38 + on * 0.5)
    // 밤에는 대기소와 문 앞이 따뜻하게 밝다.
    const door = busStopPoint(shape.doorForward, 2.2)
    requestSpot(shelterAt.x, walkY + 2.2, shelterAt.z, 7.5, GLOW_COLOR, on * 0.9)
    requestSpot(door.x, walkY + 1.6, door.z, 5.5, GLOW_COLOR, on * 0.7)
  })

  const { shelter, sign } = shape
  const half = shelter.length / 2
  return (
    // 이 묶음 안에서는 +z가 버스의 앞, -x가 버스의 오른쪽(보도 쪽)이다.
    <group ref={root} position={[BUS_STOP.x, 0, BUS_STOP.z]} rotation-y={BUS_STOP.heading}>
      {/* ---------- 서 있는 버스: 길이 11m, 폭 2.5m, 높이 3.1m ---------- */}
      <group position={[0, ROAD_HEIGHT, 0]}>
        <mesh position={[0, 1.75, 0]} material={materials.body} castShadow>
          <boxGeometry args={[2.5, 2.6, 11]} />
        </mesh>
        {/* 허리의 흰 띠 */}
        <mesh position={[0, 1.2, 0]} material={materials.trim}>
          <boxGeometry args={[2.53, 0.22, 11.03]} />
        </mesh>
        {/* 옆 창문 띠와 앞뒤 유리 */}
        <mesh position={[0, 2.25, 0]} material={materials.windows}>
          <boxGeometry args={[2.54, 0.95, 9.6]} />
        </mesh>
        <mesh position={[0, 2.1, 0]} material={materials.windows}>
          <boxGeometry args={[2.1, 1.2, 11.04]} />
        </mesh>
        {/* 열린 앞문: 안에서 불빛이 새어 나온다 */}
        <mesh position={[-1.262, 1.45, shape.doorForward]} material={materials.door}>
          <boxGeometry args={[0.03, 2.1, 1.05]} />
        </mesh>
        {/* 접혀 열린 문짝 두 장 */}
        {[-0.6, 0.6].map((dz) => (
          <mesh key={dz} position={[-1.42, 1.45, shape.doorForward + dz]} material={materials.metal}>
            <boxGeometry args={[0.34, 2.05, 0.05]} />
          </mesh>
        ))}
        {/* 문 아래의 발판 */}
        <mesh position={[-1.45, 0.32, shape.doorForward]} material={materials.dark}>
          <boxGeometry args={[0.4, 0.08, 1.05]} />
        </mesh>
        {/* 바퀴 */}
        {[-3.4, 3.2].map((wz) =>
          [-1.15, 1.15].map((wx) => (
            <mesh key={`${wz}${wx}`} position={[wx, 0.5, wz]} rotation-z={Math.PI / 2} material={materials.dark}>
              <cylinderGeometry args={[0.5, 0.5, 0.3, 12]} />
            </mesh>
          )),
        )}
        {/* 전조등과 후미등 */}
        {[-0.85, 0.85].map((lx) => (
          <group key={lx}>
            <mesh position={[lx, 0.95, 5.52]} material={materials.head}>
              <sphereGeometry args={[0.16, 8, 8]} />
            </mesh>
            <mesh position={[lx, 1.0, -5.52]} material={materials.tail}>
              <sphereGeometry args={[0.13, 8, 8]} />
            </mesh>
          </group>
        ))}
        {/* 앞에 단 작은 리스와 붉은 리본 */}
        <mesh position={[0, 1.05, 5.55]} material={materials.wreath}>
          <torusGeometry args={[0.36, 0.11, 8, 18]} />
        </mesh>
        <mesh position={[0, 0.72, 5.62]} material={materials.bow}>
          <boxGeometry args={[0.26, 0.14, 0.06]} />
        </mesh>
      </group>

      {/* ---------- 대기소: 기둥 넷, 지붕, 유리 뒷벽, 긴 의자 ---------- */}
      <group position={[-shelter.right, walkY, shelter.forward]}>
        {[-half + 0.1, half - 0.1].map((pz) =>
          [-0.7, 0.7].map((px) => (
            <mesh key={`${pz}${px}`} position={[px, 1.2, pz]} material={materials.metal} castShadow>
              <boxGeometry args={[0.09, 2.4, 0.09]} />
            </mesh>
          )),
        )}
        {/* 지붕: 보도 쪽으로 살짝 기울었다 */}
        <mesh position={[0, 2.46, 0]} rotation-z={0.05} material={materials.roof} castShadow>
          <boxGeometry args={[shelter.depth + 0.5, 0.1, shelter.length + 0.3]} />
        </mesh>
        {/* 지붕 밑의 등 */}
        <mesh position={[0, 2.36, 0]} material={materials.lamp}>
          <boxGeometry args={[0.16, 0.05, shelter.length - 0.8]} />
        </mesh>
        {/* 유리 뒷벽(버스에서 먼 쪽)과 한쪽 옆벽 */}
        <mesh position={[-0.7, 1.3, 0]} material={materials.glass}>
          <boxGeometry args={[0.04, 1.9, shelter.length - 0.25]} />
        </mesh>
        <mesh position={[0, 1.3, -half + 0.1]} material={materials.glass}>
          <boxGeometry args={[1.36, 1.9, 0.04]} />
        </mesh>
        {/* 긴 의자 */}
        <mesh position={[-0.42, 0.46, 0]} material={materials.wood} castShadow>
          <boxGeometry args={[0.42, 0.07, shelter.length - 1.2]} />
        </mesh>
        {[-half + 0.9, half - 0.9].map((pz) => (
          <mesh key={pz} position={[-0.42, 0.22, pz]} material={materials.metal}>
            <boxGeometry args={[0.34, 0.44, 0.07]} />
          </mesh>
        ))}
      </group>

      {/* ---------- 표지판: 기둥 위의 파란 판에 흰 버스 그림 ---------- */}
      <group position={[-sign.right, walkY, sign.forward]}>
        <mesh position={[0, 1.4, 0]} material={materials.metal} castShadow>
          <cylinderGeometry args={[0.045, 0.055, 2.8, 8]} />
        </mesh>
        {/* 판은 보도를 따라 걷는 사람에게 보이도록 길과 직각으로 선다 */}
        <group position={[0, 2.5, 0]}>
          <mesh material={materials.sign}>
            <boxGeometry args={[0.72, 0.72, 0.06]} />
          </mesh>
          {[-0.04, 0.04].map((face) => (
            <group key={face} position={[0, 0, face]}>
              <mesh position={[0, 0.03, 0]} material={materials.trim}>
                <boxGeometry args={[0.46, 0.3, 0.012]} />
              </mesh>
              {[-0.13, 0.13].map((wx) => (
                <mesh key={wx} position={[wx, -0.15, 0]} rotation-x={Math.PI / 2} material={materials.dark}>
                  <cylinderGeometry args={[0.06, 0.06, 0.016, 10]} />
                </mesh>
              ))}
              <mesh position={[0, 0.08, face > 0 ? 0.004 : -0.004]} material={materials.sign}>
                <boxGeometry args={[0.38, 0.1, 0.012]} />
              </mesh>
            </group>
          ))}
        </group>
        <mesh position={[0, 2.95, 0]} material={materials.lamp}>
          <sphereGeometry args={[0.09, 10, 8]} />
        </mesh>
      </group>
    </group>
  )
}
