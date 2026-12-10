/**
 * 거리에 서 있는 사람들: 색소폰 부는 악사(세빛섬 맵)와 종 울리는 산타 모금원(흥인지문 맵).
 *
 * 둘 다 우리 캐릭터와 같은 몸(Character)에 옷 색과 소품만 다르게 입혔다.
 *  - 악사: 남색 외투와 목도리, 손에 색소폰. 앞에 열어 둔 악기 케이스. 가로등 아래에 선다(가로등은 sceneData가 세운다).
 *  - 산타: 빨간 옷과 흰 수염, 손종. 옆에 세 다리 받침대에 건 빨간 냄비와 "사랑의 모금" 글자(단체 이름이나 로고는 없다).
 * 누가 박수를 치거나 인사하면 고개 숙여 답한다(언제 답하는지는 world/streetNpc.ts가 정한다).
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, MathUtils, SRGBColorSpace } from 'three'
import { Character, createMotion } from '../../character/Character'
import { npcBowTime, STREET_NPCS, type StreetNpc } from '../../world/streetNpc'
import { worldNow } from '../../world/time'
import { groundHeight } from '../../world/walkArea'
import { env } from '../env'

/** 냄비에 붙이는 글자판 */
function makeSign(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 96
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#f6efe2'
  ctx.fillRect(0, 0, 256, 96)
  ctx.strokeStyle = '#b3282a'
  ctx.lineWidth = 6
  ctx.strokeRect(5, 5, 246, 86)
  ctx.font = "700 44px system-ui, 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif"
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#b3282a'
  ctx.fillText('사랑의 모금', 128, 50)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** 열어 둔 색소폰 케이스: 바닥에 놓인 아래짝과 뒤로 젖힌 뚜껑, 안에 동전 몇 닢 */
function InstrumentCase() {
  return (
    <group>
      <mesh position={[0, 0.07, 0]} castShadow>
        <boxGeometry args={[0.92, 0.14, 0.4]} />
        <meshStandardMaterial color="#2b2622" roughness={0.8} />
      </mesh>
      {/* 안감 */}
      <mesh position={[0, 0.145, 0]}>
        <boxGeometry args={[0.84, 0.012, 0.33]} />
        <meshStandardMaterial color="#8c2230" roughness={0.95} />
      </mesh>
      {/* 뒤로 젖힌 뚜껑 */}
      <group position={[0, 0.14, -0.2]} rotation={[-1.2, 0, 0]}>
        <mesh position={[0, 0.2, 0]} castShadow>
          <boxGeometry args={[0.92, 0.4, 0.05]} />
          <meshStandardMaterial color="#2b2622" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.2, 0.028]}>
          <boxGeometry args={[0.84, 0.33, 0.01]} />
          <meshStandardMaterial color="#8c2230" roughness={0.95} />
        </mesh>
      </group>
      {/* 동전 */}
      {[[-0.22, 0.05], [0.05, -0.06], [0.2, 0.07], [-0.02, 0.1], [0.3, -0.04]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.156, z]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.028, 10]} />
          <meshStandardMaterial color={i % 2 ? '#d9b45a' : '#c9c9c9'} metalness={0.6} roughness={0.4} />
        </mesh>
      ))}
    </group>
  )
}

/** 모금 냄비: 세 다리 받침대에 건 빨간 냄비와 글자판 */
function DonationPot() {
  const sign = useMemo(makeSign, [])
  const legs = [0, 1, 2].map((i) => (i / 3) * Math.PI * 2 + Math.PI / 6)
  return (
    <group>
      {legs.map((angle, i) => {
        // 다리: 꼭대기(높이 1.3m)에서 바닥의 세 점으로 벌어진다.
        const spread = 0.42
        const tilt = Math.atan2(spread, 1.3)
        return (
          <group key={i} rotation={[0, angle, 0]}>
            <mesh position={[0, 0.65, spread / 2]} rotation={[tilt, 0, 0]} castShadow>
              <cylinderGeometry args={[0.016, 0.02, Math.hypot(1.3, spread), 6]} />
              <meshStandardMaterial color="#3a3531" roughness={0.6} metalness={0.4} />
            </mesh>
          </group>
        )
      })}
      {/* 냄비를 매단 줄 */}
      <mesh position={[0, 1.06, 0]}>
        <cylinderGeometry args={[0.006, 0.006, 0.44, 4]} />
        <meshStandardMaterial color="#3a3531" />
      </mesh>
      {/* 냄비: 아래가 둥글고 위에 동전 구멍이 있는 뚜껑 */}
      <mesh position={[0, 0.72, 0]} castShadow>
        <sphereGeometry args={[0.2, 14, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        <meshStandardMaterial color="#c4312b" roughness={0.45} metalness={0.2} emissive="#7a1512" emissiveIntensity={0.35} />
      </mesh>
      <mesh position={[0, 0.78, 0]} castShadow>
        <cylinderGeometry args={[0.2, 0.2, 0.12, 14]} />
        <meshStandardMaterial color="#c4312b" roughness={0.45} metalness={0.2} emissive="#7a1512" emissiveIntensity={0.35} />
      </mesh>
      <mesh position={[0, 0.845, 0]}>
        <cylinderGeometry args={[0.205, 0.205, 0.015, 14]} />
        <meshStandardMaterial color="#8f1f1d" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.855, 0]}>
        <boxGeometry args={[0.11, 0.004, 0.018]} />
        <meshBasicMaterial color="#1a1412" />
      </mesh>
      {/* 글자판: 냄비 앞에 건다 */}
      <mesh position={[0, 0.5, 0.1]} rotation={[-0.12, 0, 0]}>
        <planeGeometry args={[0.42, 0.158]} />
        <meshStandardMaterial map={sign} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.5, 0.096]} rotation={[-0.12, Math.PI, 0]}>
        <planeGeometry args={[0.42, 0.158]} />
        <meshStandardMaterial color="#f6efe2" roughness={0.9} />
      </mesh>
    </group>
  )
}

function Npc({ npc }: { npc: StreetNpc }) {
  const motion = useRef(createMotion()).current
  motion.act = npc.kind === 'busker' ? 'sax' : 'ring'
  motion.cold = 0.55

  useFrame((_, delta) => {
    // 눈이 오면 모자와 어깨에 눈이 쌓이고, 그치면 서서히 녹는다.
    const target = MathUtils.clamp(env.snow * 1.5, 0, 0.9)
    motion.snowy += (target - motion.snowy) * Math.min(delta * 0.08, 1)
    // 답례 인사
    const bow = npcBowTime(npc.kind, worldNow())
    motion.gesture = bow >= 0 ? 'bow' : null
    motion.gestureTime = Math.max(bow, 0)
    motion.smile = bow >= 0 ? 1 : 0
  })

  const y = groundHeight(npc.x, npc.z)
  const propY = groundHeight(npc.propX, npc.propZ)
  return (
    <group>
      <group position={[npc.x, y, npc.z]} rotation={[0, npc.heading, 0]}>
        <Character look={npc.look} motion={motion} hideName />
      </group>
      {/* 소품은 사람과 같은 쪽을 본다 */}
      <group position={[npc.propX, propY, npc.propZ]} rotation={[0, npc.heading, 0]}>
        {npc.kind === 'busker' ? <InstrumentCase /> : <DonationPot />}
      </group>
    </group>
  )
}

export function StreetNpcs() {
  if (STREET_NPCS.length === 0) return null
  return (
    <group>
      {STREET_NPCS.map((npc) => (
        <Npc key={npc.kind} npc={npc} />
      ))}
    </group>
  )
}
