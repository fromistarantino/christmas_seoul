/**
 * 머무는 자리(거점): 모닥불 자리, 포장마차 골목, 드럼통 난로, 거리 합주 자리, 벤치.
 * 어디에 몇 개를 놓을지는 world/places.ts에 있고, 여기서는 그 자리마다 모습을 만든다.
 * 받은 에셋에 있는 것(모닥불, 벤치, 눈사람, 탁자)은 모델을 쓰고,
 * 없는 것(포장마차, 드럼통 난로, 악기)은 코드로 만든 도형이다.
 */
import { Suspense, useMemo, useRef, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, type Group } from 'three'
import { groundHeight } from '../../world/walkArea'
import {
  BENCHES,
  BONFIRES,
  spotId,
  spotIdsOfHub,
  STAGES,
  STALLS,
  STOVES,
  TABLES,
  type BonfirePlace,
  type InstrumentPlace,
  type StagePlace,
  type StallPlace,
} from '../../world/places'
import { world } from '../../world/worldState'
import { env } from '../env'
import { sceneData } from '../sceneData'
import { addSnow } from '../snowMaterial'
import { requestSpot } from '../warmLight'
import { Fire } from './Fire'
import { GlowPoints, type GlowPoint } from './GlowPoints'
import { PropModel } from './PropModel'
import { Steam } from './Steam'
import { viewPoint } from '../../world/viewPoint'

/** 장면 공통 효과(눈, 따뜻한 빛)를 입힌 재질을 만든다 */
function sceneMaterial(color: string, options: Parameters<typeof addSnow>[1] = {}, roughness = 0.9) {
  const material = new MeshStandardMaterial({ color, roughness })
  addSnow(material, options)
  return material
}

/** 불이 일렁이는 정도: 느린 물결 둘과 빠른 떨림 하나를 섞는다 (0.75~1.15쯤) */
function flicker(time: number, seed: number): number {
  return 0.95 + Math.sin(time * 2.3 + seed) * 0.08 + Math.sin(time * 5.7 + seed * 2.1) * 0.06 + Math.sin(time * 13.1 + seed * 3.7) * 0.05
}

/** 이 거리(m) 안으로 다가오면 거점의 물건을 그리고, HIDE_BEYOND보다 멀어지면 그리지 않는다 */
const SHOW_WITHIN = 130
const HIDE_BEYOND = 145

/**
 * 멀리 있는 거점의 물건은 그리지 않는다.
 * 포장마차 하나가 도형 서른 개쯤이라, 아홉 곳을 늘 다 그리면 느린 컴퓨터에 부담이 된다.
 * 멀리서는 전구와 바닥의 불빛(따로 그린다)만 보여도 충분하다.
 */
function NearOnly({ x, z, children }: { x: number; z: number; children: ReactNode }) {
  const group = useRef<Group>(null)
  useFrame(() => {
    const me = viewPoint
    if (!group.current) return
    const distance = Math.hypot(me.x - x, me.z - z)
    // 경계에서 깜빡이지 않게, 나타나는 거리와 사라지는 거리를 다르게 둔다.
    if (group.current.visible ? distance > HIDE_BEYOND : distance < SHOW_WITHIN) group.current.visible = !group.current.visible
  })
  return <group ref={group}>{children}</group>
}

/** 포장마차가 불을 밝힌 정도: 어두울 때만 켜고, 심야에는 줄인다 */
function stallGlow(): number {
  return env.lampLevel * (0.12 + 0.88 * env.mood.stall)
}

// ---------------------------------------------------------------- 모닥불
const FIRE_COLOR = new Color('#ff9440')

/** 한 거점에 모인 사람 수를 세는 함수를 만든다 (최대 4명까지 센다) */
function crowdCounter(hub: string): () => number {
  const ids = spotIdsOfHub(hub)
  return () => {
    let count = 0
    for (const id of ids) count += world.countAtSpot(id)
    return Math.min(count, 4)
  }
}

function Bonfire({ place, index }: { place: BonfirePlace; index: number }) {
  const { x, z } = place
  const y = groundHeight(x, z)
  // 불가에 사람이 많을수록 불이 조금 커진다.
  const crowd = useMemo(() => crowdCounter(`bonfire-${index}`), [index])
  // 낮에는 불빛이 약하고, 밤에는 환하다.
  const strength = () => (0.62 + 0.38 * env.lampLevel) * (1 + crowd() * 0.09)
  const smoke = useMemo(() => [{ x, y: y + 0.9, z, size: 1.3, rise: 4.2 }], [x, y, z])

  useFrame((state) => {
    const f = flicker(state.clock.elapsedTime, 1.3 + index * 2.7)
    // 낮의 햇빛 아래에서는 불빛이 거의 묻히고, 어두워질수록 둘레를 넓게 물들인다.
    const power = (0.22 + 0.95 * env.lampLevel) * f * (1 + crowd() * 0.08)
    requestSpot(x, y + 0.7, z, 11 + crowd() * 0.6, FIRE_COLOR, power)
  })

  return (
    <NearOnly x={x} z={z}>
      <Fire position={[x, y + 0.22, z]} size={0.95} power={strength} sparks={16} />
      {/* 낮에는 장작 연기가 보인다. 밤에는 어둠에 묻힌다 */}
      <Steam sources={smoke} strength={() => 0.34 - env.lampLevel * 0.2} tint={0.62} />
    </NearOnly>
  )
}

function Bonfires() {
  const logs = useMemo(() => BONFIRES.map((fire) => ({ x: fire.x, y: groundHeight(fire.x, fire.z), z: fire.z })), [])
  return (
    <group>
      <PropModel file="props/bonfire.glb" width={1.7} placements={logs} snowAmount={0.25} saturation={1} warmth={1.6} />
      {BONFIRES.map((place, i) => (
        <Bonfire key={i} place={place} index={i} />
      ))}
    </group>
  )
}

// ---------------------------------------------------------------- 포장마차
const TENT = '#e2681f'

function Stall({ stall, index, tent, glowPanel }: { stall: StallPlace; index: number; tent: MeshStandardMaterial; glowPanel: MeshBasicMaterial }) {
  const y = groundHeight(stall.x, stall.z)
  const wood = useMemo(() => sceneMaterial('#7d5234'), [])
  const metal = useMemo(() => sceneMaterial('#3b3b42', { snow: false }, 0.5), [])
  const roof = useMemo(() => sceneMaterial(TENT, { snowAmount: 0.75, warmth: 0.6 }), [])
  const bread = useMemo(() => sceneMaterial('#c88a3a', { snow: false, warmth: 1.4 }), [])
  const fishcake = useMemo(() => sceneMaterial('#dcb886', { snow: false, warmth: 1.4 }), [])
  const stick = useMemo(() => sceneMaterial('#c9a777', { snow: false }), [])
  const broth = useMemo(() => sceneMaterial('#a9773f', { snow: false, warmth: 1.5 }, 0.3), [])

  return (
    // 포장마차는 +z가 손님 쪽이다. 폭 2.7m, 깊이 1.8m, 높이 2.3m
    <group position={[stall.x, y, stall.z]} rotation-y={stall.heading}>
      {/* 네 귀퉁이의 기둥 */}
      {[-1.3, 1.3].map((px) =>
        [-0.8, 0.85].map((pz) => (
          <mesh key={`${px}${pz}`} position={[px, 1.05, pz]} material={metal} castShadow>
            <cylinderGeometry args={[0.035, 0.035, 2.1, 6]} />
          </mesh>
        )),
      )}
      {/* 천막 지붕: 앞으로 살짝 기울었고 위에 눈이 얹힌다 */}
      <mesh position={[0, 2.18, 0.05]} rotation-x={0.1} material={roof} castShadow>
        <boxGeometry args={[2.9, 0.07, 2.05]} />
      </mesh>
      {/* 뒤와 양옆의 천막 벽: 안의 전구 빛을 받아 주황빛으로 비친다 */}
      <mesh position={[0, 1.12, -0.82]} material={tent}>
        <boxGeometry args={[2.66, 2.0, 0.03]} />
      </mesh>
      {[-1.31, 1.31].map((px) => (
        <mesh key={px} position={[px, 1.12, -0.1]} material={tent}>
          <boxGeometry args={[0.03, 2.0, 1.45]} />
        </mesh>
      ))}
      {/* 앞에 늘어진 천막 자락 */}
      <mesh position={[0, 1.98, 0.98]} material={tent}>
        <boxGeometry args={[2.86, 0.32, 0.03]} />
      </mesh>
      {/* 안쪽의 빛: 벽 안쪽에 겹쳐 놓은 밝은 판 (밤에만 보인다) */}
      <mesh position={[0, 1.2, -0.79]} material={glowPanel}>
        <planeGeometry args={[2.5, 1.7]} />
      </mesh>

      {/* 조리대 */}
      <mesh position={[0, 0.48, 0.35]} material={wood} castShadow>
        <boxGeometry args={[2.5, 0.96, 0.85]} />
      </mesh>
      <mesh position={[0, 0.98, 0.35]} material={metal}>
        <boxGeometry args={[2.56, 0.04, 0.92]} />
      </mesh>

      {stall.food === 'bungeoppang' ? (
        <group position={[-0.5, 1.02, 0.35]}>
          {/* 붕어빵 틀과 갓 구운 붕어빵 */}
          <mesh material={metal}>
            <boxGeometry args={[0.95, 0.07, 0.55]} />
          </mesh>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <group key={i} position={[-0.3 + (i % 3) * 0.3, 0.07, i < 3 ? -0.13 : 0.13]} rotation-y={0.3 + i * 0.4}>
              <mesh scale={[1, 0.42, 0.62]} material={bread}>
                <sphereGeometry args={[0.1, 10, 8]} />
              </mesh>
              {/* 꼬리 */}
              <mesh position={[-0.11, 0, 0]} rotation-z={Math.PI / 2} scale={[0.5, 1, 1]} material={bread}>
                <coneGeometry args={[0.07, 0.09, 4]} />
              </mesh>
            </group>
          ))}
          {/* 옆에 쌓아 둔 봉투 더미 */}
          <mesh position={[1.25, 0.1, 0.05]} material={stick}>
            <boxGeometry args={[0.3, 0.2, 0.22]} />
          </mesh>
        </group>
      ) : (
        <group position={[-0.5, 1.0, 0.35]}>
          {/* 어묵 솥: 국물과 꼬치 */}
          <mesh position={[0, 0.13, 0]} material={metal}>
            <boxGeometry args={[1.0, 0.26, 0.6]} />
          </mesh>
          <mesh position={[0, 0.265, 0]} rotation-x={-Math.PI / 2} material={broth}>
            <planeGeometry args={[0.92, 0.52]} />
          </mesh>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <group key={i} position={[-0.36 + i * 0.12, 0.3, -0.05 + (i % 2) * 0.12]} rotation={[0.25 - (i % 3) * 0.2, 0, 0.12 - (i % 2) * 0.24]}>
              <mesh position={[0, 0.16, 0]} material={stick}>
                <cylinderGeometry args={[0.008, 0.008, 0.46, 5]} />
              </mesh>
              <mesh position={[0, 0.02, 0]} scale={[1, 1, 0.45]} material={fishcake}>
                <cylinderGeometry args={[0.035, 0.035, 0.2, 8]} />
              </mesh>
            </group>
          ))}
          {/* 종이컵 줄 */}
          <mesh position={[1.25, 0.11, 0.05]} material={stick}>
            <cylinderGeometry args={[0.07, 0.055, 0.22, 10]} />
          </mesh>
        </group>
      )}
      {/* 가운데에 매단 알전구 */}
      <mesh position={[0.2, 1.86, 0.2]}>
        <sphereGeometry args={[0.07, 10, 8]} />
        <meshBasicMaterial color={index % 2 === 0 ? '#ffd9a0' : '#ffe2b4'} />
      </mesh>
    </group>
  )
}

function Stalls() {
  // 천막 재질은 모든 포장마차가 함께 쓴다. 밤에는 안에서 불을 켠 것처럼 스스로 빛난다.
  const tent = useMemo(() => {
    const material = new MeshStandardMaterial({ color: TENT, roughness: 0.85, emissive: '#ff7a2a', emissiveIntensity: 0, side: DoubleSide })
    addSnow(material, { snow: false, warmth: 0.5 })
    return material
  }, [])
  const glowPanel = useMemo(() => new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0 }), [])

  // 천막 앞자락에 매단 전구 줄과, 가운데 알전구의 빛 번짐
  const bulbs = useMemo<GlowPoint[]>(() => {
    const points: GlowPoint[] = []
    STALLS.forEach((stall, s) => {
      const y = groundHeight(stall.x, stall.z)
      const fx = Math.sin(stall.heading)
      const fz = Math.cos(stall.heading)
      const sx = Math.cos(stall.heading)
      const sz = -Math.sin(stall.heading)
      for (let i = 0; i < 9; i++) {
        const along = -1.32 + (i / 8) * 2.64
        points.push({
          position: [stall.x + sx * along + fx * 1.0, y + 1.78 - Math.sin((i / 8) * Math.PI) * 0.1, stall.z + sz * along + fz * 1.0],
          color: i % 3 === 0 ? [1.0, 0.5, 0.25] : [1.0, 0.78, 0.46],
          size: 0.42,
          order: 0.2 + s * 0.12,
          phase: s * 0.31,
        })
      }
      points.push({
        position: [stall.x + sx * 0.2 + fx * 0.2, y + 1.86, stall.z + sz * 0.2 + fz * 0.2],
        color: [1.0, 0.72, 0.4],
        size: 3.4,
        order: 0.15 + s * 0.1,
        phase: s * 0.31,
      })
    })
    return points
  }, [])

  useFrame(() => {
    const glow = stallGlow()
    tent.emissiveIntensity = glow * 0.85
    glowPanel.color.setRGB(1.0, 0.6, 0.28).multiplyScalar(glow * 1.3)
    glowPanel.opacity = Math.min(glow * 1.2, 0.85)
  })

  return (
    <group>
      {STALLS.map((stall, i) => (
        <NearOnly key={i} x={stall.x} z={stall.z}>
          <Stall stall={stall} index={i} tent={tent} glowPanel={glowPanel} />
        </NearOnly>
      ))}
      <GlowPoints points={bulbs} intensity={1.25} twinkle={0.05} breathe={0.25} core={0.4} snowSpread={0.8} gain={() => 0.15 + 0.85 * env.mood.stall} />
      {/* 솥과 불판의 김: 영업 중일 때 넉넉히 오르고, 쉬는 심야에는 가늘어진다 */}
      <Steam sources={sceneData.stallSteam} strength={() => 0.12 + 0.5 * env.mood.stall} />
    </group>
  )
}

// ---------------------------------------------------------------- 드럼통 난로
const STOVE_COLOR = new Color('#ff8a3c')

function DrumStove({ place, index }: { place: { x: number; z: number }; index: number }) {
  const { x, z } = place
  const y = groundHeight(x, z)
  const barrel = useMemo(() => sceneMaterial('#4b3d36', { snow: false, warmth: 0.8 }, 0.75), [])
  const ember = useMemo(() => new MeshBasicMaterial(), [])
  const crowd = useMemo(() => crowdCounter(`stove-${index}`), [index])
  // 난로는 포장마차와 함께 움직인다: 영업을 쉬는 심야에는 불씨만 남는다.
  const level = () => 0.25 + 0.75 * env.mood.stall

  useFrame((state) => {
    const f = flicker(state.clock.elapsedTime, 4.1 + index * 1.9)
    const power = (0.2 + 0.8 * env.lampLevel) * level() * f * (1 + crowd() * 0.08)
    requestSpot(x, y + 1.0, z, 7.5 + crowd() * 0.4, STOVE_COLOR, power * 0.9)
    // 구멍으로 보이는 불빛 (1보다 큰 값은 블룸으로 번진다)
    ember.color.setRGB(1.0, 0.42, 0.12).multiplyScalar((0.5 + 1.9 * level()) * f)
  })

  return (
    <group position={[x, y, z]}>
      {/* 드럼통과 받침 */}
      <mesh position={[0, 0.56, 0]} material={barrel} castShadow>
        <cylinderGeometry args={[0.31, 0.31, 0.86, 16, 1, true]} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[Math.cos(i * 2.1) * 0.24, 0.07, Math.sin(i * 2.1) * 0.24]} material={barrel}>
          <boxGeometry args={[0.1, 0.14, 0.1]} />
        </mesh>
      ))}
      {/* 통의 테 두 줄 */}
      {[0.38, 0.78].map((h) => (
        <mesh key={h} position={[0, h, 0]} rotation-x={Math.PI / 2} material={barrel}>
          <torusGeometry args={[0.315, 0.018, 6, 20]} />
        </mesh>
      ))}
      {/* 숨구멍으로 보이는 불빛 */}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <mesh key={i} position={[Math.cos(i * 1.047) * 0.312, 0.3 + (i % 2) * 0.16, Math.sin(i * 1.047) * 0.312]} rotation-y={-i * 1.047 + Math.PI / 2} material={ember}>
          <planeGeometry args={[0.09, 0.07]} />
        </mesh>
      ))}
      {/* 통 안의 숯불 */}
      <mesh position={[0, 0.9, 0]} rotation-x={-Math.PI / 2} material={ember}>
        <circleGeometry args={[0.29, 16]} />
      </mesh>
      <Fire position={[0, 0.9, 0]} size={0.5} power={() => (0.55 + 0.45 * env.lampLevel) * level()} sparks={6} />
    </group>
  )
}

// ---------------------------------------------------------------- 거리 합주 자리
const STAGE_COLOR = new Color('#ffc37a')

/** 거치대 위의 기타: 누군가 연주하는 동안에는 보이지 않는다(연주자가 안고 있다) */
function GuitarOnStand({ stage, children }: { stage: number; children: ReactNode }) {
  const group = useRef<Group>(null)
  const id = spotId.instrument(stage, 'guitar')
  useFrame(() => {
    if (group.current) group.current.visible = world.countAtSpot(id) === 0
  })
  return <group ref={group}>{children}</group>
}

function Instrument({ place, stage }: { place: InstrumentPlace; stage: number }) {
  const y = groundHeight(place.x, place.z)
  const darkWood = useMemo(() => sceneMaterial('#3b2620', { snowAmount: 0.5 }, 0.6), [])
  const lightWood = useMemo(() => sceneMaterial('#c58a4c', { snowAmount: 0.3, warmth: 1.2 }, 0.6), [])
  const ivory = useMemo(() => sceneMaterial('#f1ead9', { snow: false, warmth: 1.2 }, 0.5), [])
  const black = useMemo(() => sceneMaterial('#1c1b20', { snow: false }, 0.5), [])
  const brass = useMemo(() => sceneMaterial('#d8a63a', { snow: false, warmth: 1.5 }, 0.35), [])
  const red = useMemo(() => sceneMaterial('#b23a30', { snowAmount: 0.3, warmth: 1.2 }, 0.7), [])
  const cushion = useMemo(() => sceneMaterial('#8a2f33', { snow: false }, 0.9), [])

  // 연주자는 원점에 서서 +z(악기 쪽)를 본다. 악기는 0.75m 앞에 있다.
  return (
    <group position={[place.x, y, place.z]} rotation-y={place.heading}>
      {place.kind === 'piano' && (
        <>
          {/* 업라이트 피아노: 몸통, 건반, 검은 건반 줄 */}
          <mesh position={[0, 0.6, 0.95]} material={darkWood} castShadow>
            <boxGeometry args={[1.4, 1.2, 0.42]} />
          </mesh>
          <mesh position={[0, 0.66, 0.66]} material={darkWood}>
            <boxGeometry args={[1.4, 0.1, 0.3]} />
          </mesh>
          <mesh position={[0, 0.725, 0.63]} material={ivory}>
            <boxGeometry args={[1.26, 0.03, 0.2]} />
          </mesh>
          {Array.from({ length: 12 }, (_, i) => (
            <mesh key={i} position={[-0.56 + i * 0.1 + (i % 3 === 2 ? 0.03 : 0), 0.75, 0.68]} material={black}>
              <boxGeometry args={[0.035, 0.03, 0.11]} />
            </mesh>
          ))}
          {/* 의자 */}
          <mesh position={[0, 0.17, 0]} material={darkWood}>
            <cylinderGeometry args={[0.2, 0.17, 0.34, 12]} />
          </mesh>
          <mesh position={[0, 0.36, 0]} material={cushion}>
            <cylinderGeometry args={[0.22, 0.22, 0.05, 12]} />
          </mesh>
        </>
      )}
      {place.kind === 'guitar' && (
        // 거치대에 세워 둔 통기타. 누가 들고 연주하는 동안에는 거치대가 비어 있다(GuitarOnStand).
        <group position={[0, 0, 0.72]}>
          <GuitarOnStand stage={stage}>
          <mesh position={[0, 0.42, 0]} scale={[1, 1.15, 0.36]} material={lightWood} castShadow>
            <sphereGeometry args={[0.2, 14, 10]} />
          </mesh>
          <mesh position={[0, 0.68, 0]} scale={[1, 1, 0.42]} material={lightWood}>
            <sphereGeometry args={[0.15, 14, 10]} />
          </mesh>
          <mesh position={[0, 0.5, -0.075]} material={black}>
            <cylinderGeometry args={[0.055, 0.055, 0.01, 12]} />
          </mesh>
          <mesh position={[0, 1.05, 0]} material={darkWood}>
            <boxGeometry args={[0.05, 0.62, 0.035]} />
          </mesh>
          <mesh position={[0, 1.4, 0]} material={darkWood}>
            <boxGeometry args={[0.075, 0.13, 0.04]} />
          </mesh>
          </GuitarOnStand>
          {/* 거치대 */}
          {[-0.16, 0.16].map((sx) => (
            <mesh key={sx} position={[sx, 0.12, 0.04]} rotation-z={sx > 0 ? 0.5 : -0.5} material={black}>
              <cylinderGeometry args={[0.012, 0.012, 0.34, 5]} />
            </mesh>
          ))}
        </group>
      )}
      {place.kind === 'bells' && (
        // 틀에 매단 종 다섯 개: 왼쪽이 크고 낮은 음
        <group position={[0, 0, 0.7]}>
          {[-0.62, 0.62].map((sx) => (
            <mesh key={sx} position={[sx, 0.66, 0]} material={darkWood} castShadow>
              <boxGeometry args={[0.06, 1.32, 0.06]} />
            </mesh>
          ))}
          <mesh position={[0, 1.3, 0]} material={darkWood}>
            <boxGeometry args={[1.36, 0.06, 0.06]} />
          </mesh>
          {[0, 1, 2, 3, 4].map((i) => {
            const size = 0.15 - i * 0.017
            return (
              <group key={i} position={[-0.44 + i * 0.22, 1.27 - size * 1.5, 0]}>
                <mesh material={brass}>
                  <cylinderGeometry args={[size * 0.45, size, size * 1.5, 12, 1, true]} />
                </mesh>
                <mesh position={[0, size * 0.75, 0]} material={brass}>
                  <sphereGeometry args={[size * 0.45, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
                </mesh>
              </group>
            )
          })}
        </group>
      )}
      {place.kind === 'drum' && (
        <>
          {/* 큰북, 작은북, 심벌 */}
          <mesh position={[0, 0.3, 0.74]} material={red} castShadow>
            <cylinderGeometry args={[0.32, 0.32, 0.46, 16]} />
          </mesh>
          <mesh position={[0, 0.54, 0.74]} material={ivory}>
            <cylinderGeometry args={[0.3, 0.3, 0.02, 16]} />
          </mesh>
          <mesh position={[-0.52, 0.62, 0.52]} material={red}>
            <cylinderGeometry args={[0.19, 0.19, 0.16, 14]} />
          </mesh>
          <mesh position={[-0.52, 0.71, 0.52]} material={ivory}>
            <cylinderGeometry args={[0.18, 0.18, 0.02, 14]} />
          </mesh>
          <mesh position={[-0.52, 0.3, 0.52]} material={black}>
            <cylinderGeometry args={[0.015, 0.015, 0.6, 5]} />
          </mesh>
          <mesh position={[0.52, 0.5, 0.6]} material={black}>
            <cylinderGeometry args={[0.015, 0.015, 1.0, 5]} />
          </mesh>
          <mesh position={[0.52, 1.02, 0.6]} rotation-x={0.12} material={brass}>
            <cylinderGeometry args={[0.24, 0.24, 0.012, 16]} />
          </mesh>
          {/* 의자 */}
          <mesh position={[0, 0.17, 0]} material={black}>
            <cylinderGeometry args={[0.03, 0.14, 0.34, 8]} />
          </mesh>
          <mesh position={[0, 0.36, 0]} material={cushion}>
            <cylinderGeometry args={[0.2, 0.2, 0.05, 12]} />
          </mesh>
        </>
      )}
    </group>
  )
}

function Stage({ stage, index }: { stage: StagePlace; index: number }) {
  const fx = Math.sin(stage.heading)
  const fz = Math.cos(stage.heading)
  // 조명 기둥은 연주자들 뒤에 선다.
  const poleX = stage.pole.x
  const poleZ = stage.pole.z
  const poleY = groundHeight(poleX, poleZ)
  const metal = useMemo(() => sceneMaterial('#262a36', {}, 0.7), [])
  const head = useMemo(() => new MeshBasicMaterial(), [])
  const playerIds = useMemo(() => stage.instruments.map((instrument) => spotId.instrument(index, instrument.kind)), [stage, index])

  // 기둥 꼭대기에서 양옆으로 늘어뜨린 전구 줄
  const { bulbs, stakes } = useMemo(() => {
    const bulbs: GlowPoint[] = []
    const stakes: [number, number, number][] = []
    const sideX = Math.cos(stage.heading)
    const sideZ = -Math.sin(stage.heading)
    // 한 줄로 선 자리는 옆으로 길어서 말뚝도 더 벌려 세운다.
    const spread = stage.layout === 'row' ? 4.6 : 4.2
    const forward = stage.layout === 'row' ? 0.2 : 0.6
    for (const side of [-1, 1]) {
      const ex = stage.x + sideX * side * spread + fx * forward
      const ez = stage.z + sideZ * side * spread + fz * forward
      const ey = groundHeight(ex, ez)
      stakes.push([ex, ey, ez])
      for (let i = 1; i < 12; i++) {
        const t = i / 12
        bulbs.push({
          position: [poleX + (ex - poleX) * t, poleY + 3.5 + (ey + 2.2 - poleY - 3.5) * t - 0.5 * 4 * t * (1 - t), poleZ + (ez - poleZ) * t],
          color: [1.0, 0.78, 0.46],
          size: 0.44,
          order: 0.3 + t * 0.1,
          phase: side * 0.25 + 0.5,
        })
      }
    }
    bulbs.push({ position: [poleX, poleY + 3.6, poleZ], color: [1.0, 0.72, 0.42], size: 3.2, order: 0.25 })
    return { bulbs, stakes }
  }, [stage, fx, fz, poleX, poleY, poleZ])

  useFrame(() => {
    // 누군가 연주하고 있으면 조명이 조금 더 밝아진다.
    let playing = 0
    for (const id of playerIds) playing += world.countAtSpot(id)
    const power = env.lampLevel * (0.6 + Math.min(playing, 4) * 0.12)
    requestSpot(stage.x - fx * 0.8, groundHeight(stage.x, stage.z) + 2.6, stage.z - fz * 0.8, 9.5, STAGE_COLOR, power)
    head.color.setRGB(1.0, 0.74, 0.45).multiplyScalar(0.25 + env.lampLevel * 3.0)
  })

  return (
    <group>
      {stage.instruments.map((place) => (
        <Instrument key={place.kind} place={place} stage={index} />
      ))}
      <mesh position={[poleX, poleY + 1.8, poleZ]} material={metal} castShadow>
        <cylinderGeometry args={[0.05, 0.08, 3.6, 8]} />
      </mesh>
      <mesh position={[poleX, poleY + 3.6, poleZ]} material={head}>
        <sphereGeometry args={[0.22, 12, 10]} />
      </mesh>
      {stakes.map(([sx, sy, sz], i) => (
        <mesh key={i} position={[sx, sy + 1.1, sz]} material={metal}>
          <cylinderGeometry args={[0.035, 0.05, 2.2, 6]} />
        </mesh>
      ))}
      <GlowPoints points={bulbs} intensity={1.3} twinkle={0.05} breathe={0.35} core={0.4} snowSpread={0.9} />
    </group>
  )
}

// ---------------------------------------------------------------- 벤치, 탁자, 눈사람 (받은 에셋)
function Furniture() {
  const wood = useMemo(
    () => BENCHES.filter((b) => b.model === 'wood').map((b) => ({ x: b.x, y: groundHeight(b.x, b.z), z: b.z, turn: b.heading })),
    [],
  )
  const kenney = useMemo(
    () => BENCHES.filter((b) => b.model === 'kenney').map((b) => ({ x: b.x, y: groundHeight(b.x, b.z), z: b.z, turn: b.heading, scale: 1.3 })),
    [],
  )
  const tables = useMemo(() => TABLES.map((t) => ({ x: t.x, y: groundHeight(t.x, t.z), z: t.z, turn: t.heading })), [])
  const snowmen = useMemo(
    () =>
      BONFIRES.filter((fire) => fire.snowman).map((fire) => {
        const at = fire.snowman!
        // 불을 바라보게 세운다
        return { x: at.x, y: groundHeight(at.x, at.z), z: at.z, turn: Math.atan2(fire.x - at.x, fire.z - at.z) }
      }),
    [],
  )
  return (
    <>
      {/* 나무 벤치(Ev Amitay): 원래 -x를 보고 있어서 앞이 +z가 되게 돌려 쓴다 */}
      <PropModel file="props/bench.glb" width={1.55} preTurn={Math.PI / 2} placements={wood} snowAmount={0.55} castShadow />
      <PropModel file="holiday/bench.glb" placements={kenney} snowAmount={0.55} castShadow />
      <PropModel file="props/park-bench.glb" width={1.9} placements={tables} snowAmount={0.6} castShadow />
      {/* 눈사람(FloopBadModels123): 원래 +x를 보고 있다 */}
      <PropModel file="props/snowman.glb" height={1.55} preTurn={-Math.PI / 2} placements={snowmen} snowAmount={0} saturation={1} castShadow />
    </>
  )
}

export function Hubs() {
  return (
    <group>
      <Stalls />
      {STOVES.map((place, i) => (
        <NearOnly key={i} x={place.x} z={place.z}>
          <DrumStove place={place} index={i} />
        </NearOnly>
      ))}
      {STAGES.map((stage, i) => (
        <NearOnly key={i} x={stage.x} z={stage.z}>
          <Stage stage={stage} index={i} />
        </NearOnly>
      ))}
      <Suspense fallback={null}>
        <Bonfires />
        <Furniture />
      </Suspense>
    </group>
  )
}
