/**
 * 선물 상자: 가까이 가면 살짝 들썩이고, 열면 뚜껑이 젖혀지며 안에서 빛이 새어 나온다.
 * 자리는 world/places.ts의 GIFT_BOXES, 열고 닫히는 때는 world/gifts.ts가 갖고 있다.
 * 모양은 상자, 리본, 매듭 모두 단순한 도형이다.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, MathUtils, MeshBasicMaterial, MeshStandardMaterial, type Group } from 'three'
import { GIFT_OPEN_SECONDS } from '../../world/gifts'
import { GIFT_BOXES } from '../../world/places'
import { worldNow } from '../../world/time'
import { groundHeight } from '../../world/walkArea'
import { world } from '../../world/worldState'
import { env } from '../env'
import { addSnow } from '../snowMaterial'
import { requestSpot } from '../warmLight'
import { viewPoint } from '../../world/viewPoint'

/** 상자의 색들: 자리마다 번갈아 쓴다 [상자, 리본] */
const COLORS: [string, string][] = [
  ['#c8343a', '#f2c14e'],
  ['#2f7d5b', '#f4ede0'],
  ['#3d5fa8', '#f2c14e'],
  ['#c8343a', '#f4ede0'],
  ['#8a4fb0', '#f2c14e'],
]
const GLOW_COLOR = new Color('#ffd58a')
/** 이 거리(m) 안에서만 그린다 */
const SHOW_WITHIN = 120
/** 이 거리(m) 안으로 다가오면 들썩인다 */
const NOTICE_WITHIN = 7

function GiftBox({ index }: { index: number }) {
  const { x, z } = GIFT_BOXES[index]
  const y = groundHeight(x, z)
  const root = useRef<Group>(null)
  const body = useRef<Group>(null)
  const lid = useRef<Group>(null)
  const [boxColor, ribbonColor] = COLORS[index % COLORS.length]

  const materials = useMemo(() => {
    const box = new MeshStandardMaterial({ color: boxColor, roughness: 0.75 })
    addSnow(box, { warmth: 1.1 })
    const ribbon = new MeshStandardMaterial({ color: ribbonColor, roughness: 0.5, emissive: new Color(ribbonColor), emissiveIntensity: 0 })
    addSnow(ribbon, { snow: false, warmth: 1.1 })
    // 열렸을 때 상자 안에서 보이는 빛 (1보다 큰 값은 블룸으로 번진다)
    const inside = new MeshBasicMaterial({ color: '#000000' })
    return { box, ribbon, inside }
  }, [boxColor, ribbonColor])

  useFrame((state) => {
    const me = viewPoint
    if (!root.current) return
    const distance = Math.hypot(me.x - x, me.z - z)
    root.current.visible = distance < SHOW_WITHIN
    if (!root.current.visible) return
    const t = state.clock.elapsedTime + index * 1.7
    const sinceOpen = (worldNow() - world.getGiftOpenedAt(index)) / 1000
    // 열리는 정도: 빠르게 젖혀졌다가, 끝날 때 천천히 닫힌다.
    const open =
      sinceOpen >= 0 && sinceOpen < GIFT_OPEN_SECONDS
        ? MathUtils.smoothstep(sinceOpen, 0, 0.35) * (1 - MathUtils.smoothstep(sinceOpen, GIFT_OPEN_SECONDS - 0.8, GIFT_OPEN_SECONDS))
        : 0
    // 가까이 가면 2초에 한 번쯤 통통 들썩인다. 열려 있는 동안은 가만히 있는다.
    const near = 1 - MathUtils.smoothstep(distance, NOTICE_WITHIN * 0.6, NOTICE_WITHIN)
    const beat = Math.max(Math.sin(t * 3.1), 0) * MathUtils.smoothstep(Math.sin(t * 0.9), 0.2, 0.8)
    const hop = beat * near * (1 - open)
    if (body.current) {
      body.current.position.y = hop * 0.09
      body.current.rotation.z = Math.sin(t * 12) * 0.05 * hop
    }
    if (lid.current) lid.current.rotation.x = -open * 1.9 - hop * 0.12
    // 밤에는 리본이 은은하게 빛나서 멀리서도 눈에 띈다.
    const night = env.lampLevel
    materials.ribbon.emissiveIntensity = night * (0.5 + 0.2 * Math.sin(t * 1.3)) + open * 0.8
    materials.inside.color.setRGB(1.0, 0.82, 0.5).multiplyScalar(open * 2.6)
    requestSpot(x, y + 0.8, z, 4.5 + open * 3, GLOW_COLOR, night * 0.35 + open * 1.1)
  })

  return (
    <group ref={root} position={[x, y, z]} rotation-y={index * 1.3}>
      <group ref={body}>
        {/* 상자 몸통과 세로 리본 */}
        <mesh position={[0, 0.3, 0]} material={materials.box} castShadow>
          <boxGeometry args={[0.72, 0.6, 0.72]} />
        </mesh>
        <mesh position={[0, 0.3, 0]} material={materials.ribbon}>
          <boxGeometry args={[0.735, 0.605, 0.13]} />
        </mesh>
        <mesh position={[0, 0.3, 0]} material={materials.ribbon}>
          <boxGeometry args={[0.13, 0.605, 0.735]} />
        </mesh>
        {/* 상자 안의 빛 */}
        <mesh position={[0, 0.58, 0]} rotation-x={-Math.PI / 2} material={materials.inside}>
          <planeGeometry args={[0.64, 0.64]} />
        </mesh>
        {/* 뚜껑: 뒤쪽 모서리를 축으로 젖혀진다 */}
        <group ref={lid} position={[0, 0.6, -0.39]}>
          <group position={[0, 0, 0.39]}>
            <mesh position={[0, 0.07, 0]} material={materials.box} castShadow>
              <boxGeometry args={[0.8, 0.14, 0.8]} />
            </mesh>
            <mesh position={[0, 0.07, 0]} material={materials.ribbon}>
              <boxGeometry args={[0.815, 0.145, 0.14]} />
            </mesh>
            <mesh position={[0, 0.07, 0]} material={materials.ribbon}>
              <boxGeometry args={[0.14, 0.145, 0.815]} />
            </mesh>
            {/* 매듭: 고리 둘과 가운데 매듭 */}
            <mesh position={[-0.13, 0.22, 0]} rotation={[0, 0, 0.5]} scale={[1, 0.62, 1]} material={materials.ribbon}>
              <torusGeometry args={[0.11, 0.04, 8, 16]} />
            </mesh>
            <mesh position={[0.13, 0.22, 0]} rotation={[0, 0, -0.5]} scale={[1, 0.62, 1]} material={materials.ribbon}>
              <torusGeometry args={[0.11, 0.04, 8, 16]} />
            </mesh>
            <mesh position={[0, 0.18, 0]} material={materials.ribbon}>
              <sphereGeometry args={[0.06, 10, 8]} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  )
}

export function GiftBoxes() {
  return (
    <>
      {GIFT_BOXES.map((_, index) => (
        <GiftBox key={index} index={index} />
      ))}
    </>
  )
}
