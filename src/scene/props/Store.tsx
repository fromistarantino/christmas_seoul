/**
 * 작은 편의점과 한강 라면 조리기(여의도 맵).
 *
 * 그리는 것
 *  - 가게: 흰 벽의 작은 상자 건물. 앞면은 큰 유리창(안의 진열대가 보인다)과 문, 위에는 "편의점" 간판과 차양.
 *    특정 상표의 이름, 색 띠, 로고는 쓰지 않았다. 밤에는 유리창과 간판이 밝게 켜지고 가게 앞이 환해진다.
 *  - 라면 조리기: 가게 앞 차양 아래의 조리대. 누가 라면을 끓이는 동안 냄비에서 김이 오르고 표시등이 깜빡인다.
 * 먹는 탁자는 맵의 tables에 있고 Hubs.tsx가 그린다. 라면을 받는 규칙은 world/activity.ts에 있다.
 * 외부 모델을 쓰지 않고 상자와 원통으로 만들었다.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, Color, MeshBasicMaterial, MeshStandardMaterial, SRGBColorSpace, type Group } from 'three'
import { isCooking } from '../../world/activity'
import { STORE, STORES, storePoint, type StorePlace } from '../../world/places'
import { worldNow } from '../../world/time'
import { groundHeight } from '../../world/walkArea'
import { world } from '../../world/worldState'
import { env } from '../env'
import { addSnow } from '../snowMaterial'
import { requestSpot } from '../warmLight'

const FONT = "system-ui, 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif"
const SHOP_LIGHT = new Color('#fff1d6')

/** 유리창 너머로 보이는 가게 안: 진열대와 알록달록한 물건들 */
function makeInside(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#f3ead8'
  ctx.fillRect(0, 0, 512, 256)
  const colors = ['#d9534f', '#f0ad4e', '#5bc0de', '#5cb85c', '#e8e2d0', '#c97fb5', '#f6d55c', '#3c8dbc']
  let n = 0
  for (let row = 0; row < 4; row++) {
    const y = 26 + row * 56
    // 선반
    ctx.fillStyle = '#b9ab90'
    ctx.fillRect(0, y + 40, 512, 6)
    for (let x = 8; x < 500; ) {
      const w = 14 + ((n * 7) % 5) * 5
      const h = 22 + ((n * 5) % 4) * 5
      ctx.fillStyle = colors[(n * 3 + row) % colors.length]
      ctx.fillRect(x, y + 40 - h, w, h)
      x += w + 4
      n++
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function makeSign(text: string, width: number, height: number, background: string, color: string, size: number): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = background
  ctx.fillRect(0, 0, width, height)
  ctx.font = `700 ${size}px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  ctx.fillText(text, width / 2, height / 2 + size * 0.04)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function Shop({ place }: { place: StorePlace }) {
  const steam = useRef<Group>(null)
  const cooking = useRef(0)
  const y = groundHeight(place.x, place.z)
  const { width, depth, height, awning } = STORE
  const front = depth / 2
  const cooker = storePoint(place, STORE.cookerSide, STORE.cookerForward)

  const materials = useMemo(() => {
    const wall = new MeshStandardMaterial({ color: '#eef0f2', roughness: 0.8 })
    addSnow(wall, { snowAmount: 0.8 })
    const trim = new MeshStandardMaterial({ color: '#3f6f5a', roughness: 0.7 })
    addSnow(trim, { snowAmount: 0.8 })
    const metal = new MeshStandardMaterial({ color: '#c9ced4', roughness: 0.4, metalness: 0.5 })
    addSnow(metal, { snow: false })
    const dark = new MeshStandardMaterial({ color: '#33373d', roughness: 0.7 })
    addSnow(dark, { snow: false })
    // 유리창(가게 안)과 간판은 빛을 받지 않고 스스로 빛난다: 낮에는 은은하게, 밤에는 환하게
    const inside = new MeshBasicMaterial({ map: makeInside() })
    const sign = new MeshBasicMaterial({ map: makeSign('편의점', 512, 96, '#3f6f5a', '#ffffff', 64) })
    const ramenSign = new MeshBasicMaterial({ map: makeSign('한강 라면', 256, 80, '#f6efe2', '#c4472b', 46) })
    const lamp = new MeshBasicMaterial({ color: '#ff8a2e' })
    return { wall, trim, metal, dark, inside, sign, ramenSign, lamp }
  }, [])

  useFrame((frame, delta) => {
    const on = env.lampLevel
    materials.inside.color.setScalar(0.55 + on * 1.25)
    materials.sign.color.setScalar(0.8 + on * 0.9)
    materials.ramenSign.color.setScalar(0.8 + on * 0.5)
    // 가게 앞을 밝히는 빛
    const pool = storePoint(place, 0, front + 1.6)
    requestSpot(pool.x, y + 2.2, pool.z, 10, SHOP_LIGHT, on * 1.2)

    // 누가 조리기 앞에서 라면을 끓이는 중인지
    const now = worldNow()
    let busy = false
    for (const c of world.getCharacters()) {
      if (isCooking(c, now) && Math.hypot(c.x - cooker.x, c.z - cooker.z) < 4) {
        busy = true
        break
      }
    }
    cooking.current += ((busy ? 1 : 0) - cooking.current) * Math.min(delta * 2.5, 1)
    const t = frame.clock.elapsedTime
    materials.lamp.color.setRGB(0.5 + cooking.current * (1.4 + Math.sin(t * 9) * 0.8), 0.3 + cooking.current * 0.5, 0.12)
    steam.current?.children.forEach((puff, i) => {
      const rise = (t * 0.6 + i / 5) % 1
      puff.position.set(Math.sin(t * 1.1 + i * 1.7) * 0.06, rise * 0.75, Math.cos(t * 0.9 + i) * 0.05)
      // 끓이지 않을 때도 냄비에서 김이 아주 조금 오른다.
      puff.scale.setScalar((0.5 + rise * 1.3) * (1 - rise) * (0.25 + cooking.current * 0.9))
    })
  })

  return (
    <group position={[place.x, y, place.z]} rotation-y={place.heading}>
      {/* 건물 */}
      <mesh position={[0, height / 2, 0]} material={materials.wall} castShadow receiveShadow>
        <boxGeometry args={[width, height, depth]} />
      </mesh>
      {/* 지붕 테두리 */}
      <mesh position={[0, height + 0.08, 0]} material={materials.trim} castShadow>
        <boxGeometry args={[width + 0.3, 0.16, depth + 0.3]} />
      </mesh>
      {/* 앞면: 유리창(안의 진열대)과 문 */}
      <mesh position={[-0.75, 1.2, front + 0.011]} material={materials.inside}>
        <planeGeometry args={[3.5, 1.75]} />
      </mesh>
      <mesh position={[-0.75, 0.2, front + 0.02]} material={materials.trim}>
        <boxGeometry args={[3.7, 0.3, 0.04]} />
      </mesh>
      {/* 창틀 */}
      {[-2.55, -0.75, 1.05].map((x) => (
        <mesh key={x} position={[x, 1.2, front + 0.03]} material={materials.dark}>
          <boxGeometry args={[0.06, 1.8, 0.05]} />
        </mesh>
      ))}
      {/* 문: 유리문 */}
      <mesh position={[1.75, 1.05, front + 0.011]} material={materials.inside}>
        <planeGeometry args={[1.0, 2.0]} />
      </mesh>
      <mesh position={[1.75, 1.05, front + 0.03]} material={materials.dark}>
        <boxGeometry args={[0.05, 2.05, 0.05]} />
      </mesh>
      {/* 간판 */}
      <mesh position={[0, height - 0.32, front + 0.06]} material={materials.sign}>
        <planeGeometry args={[width - 0.5, 0.5]} />
      </mesh>
      {/* 차양: 가게 앞으로 뻗은 지붕. 아래에 조리기가 있다 */}
      <mesh position={[0, height - 0.72, front + awning / 2]} rotation-x={0.1} material={materials.trim} castShadow>
        <boxGeometry args={[width + 0.1, 0.07, awning]} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (width / 2 - 0.1), (height - 0.8) / 2, front + awning - 0.1]} material={materials.dark}>
          <cylinderGeometry args={[0.035, 0.035, height - 0.8, 6]} />
        </mesh>
      ))}

      {/* 라면 조리기: 조리대, 화구와 은박 냄비, 표시등, 작은 안내판 */}
      <group position={[STORE.cookerSide, 0, STORE.cookerForward]}>
        <mesh position={[0, 0.42, 0]} material={materials.metal} castShadow>
          <boxGeometry args={[0.9, 0.84, 0.6]} />
        </mesh>
        <mesh position={[0, 0.87, 0]} material={materials.dark}>
          <boxGeometry args={[0.94, 0.06, 0.64]} />
        </mesh>
        {/* 화구 */}
        <mesh position={[-0.15, 0.92, 0.02]} material={materials.dark}>
          <cylinderGeometry args={[0.16, 0.18, 0.05, 14]} />
        </mesh>
        {/* 은박 냄비 */}
        <mesh position={[-0.15, 0.99, 0.02]} material={materials.metal}>
          <cylinderGeometry args={[0.15, 0.11, 0.1, 14]} />
        </mesh>
        {/* 물 나오는 기둥과 표시등 */}
        <mesh position={[0.28, 1.12, -0.18]} material={materials.metal}>
          <boxGeometry args={[0.22, 0.46, 0.2]} />
        </mesh>
        <mesh position={[0.28, 1.24, -0.07]} material={materials.lamp}>
          <sphereGeometry args={[0.035, 8, 6]} />
        </mesh>
        {/* 안내판 */}
        <mesh position={[0, 0.5, 0.305]} material={materials.ramenSign}>
          <planeGeometry args={[0.7, 0.22]} />
        </mesh>
        {/* 냄비에서 오르는 김 */}
        <group ref={steam} position={[-0.15, 1.06, 0.02]}>
          {[0, 1, 2, 3, 4].map((i) => (
            <mesh key={i}>
              <sphereGeometry args={[0.11, 8, 6]} />
              <meshBasicMaterial color="#ffffff" transparent opacity={0.3} depthWrite={false} />
            </mesh>
          ))}
        </group>
      </group>
      {/* 쓰레기통과 상자 더미: 가게 옆의 살림 */}
      <mesh position={[-width / 2 - 0.45, 0.4, 0.9]} material={materials.dark} castShadow>
        <cylinderGeometry args={[0.28, 0.24, 0.8, 10]} />
      </mesh>
      <mesh position={[-width / 2 + 0.5, 0.22, front + 0.45]} rotation-y={0.2} material={materials.trim} castShadow>
        <boxGeometry args={[0.55, 0.44, 0.45]} />
      </mesh>
    </group>
  )
}

export function Stores() {
  if (STORES.length === 0) return null
  return (
    <group>
      {STORES.map((place, i) => (
        <Shop key={i} place={place} />
      ))}
    </group>
  )
}
