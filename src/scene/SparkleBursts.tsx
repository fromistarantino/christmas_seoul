/**
 * 반짝임: 가까운 두 캐릭터가 같은 몸짓(손 흔들기, 인사)을 하면
 * 둘 사이에서 작은 빛 알갱이들이 퍼졌다가 사라진다.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, BufferAttribute, BufferGeometry, type Points } from 'three'
import { world } from '../world/worldState'
import { createGlowTexture } from './textures'

/** 한 번에 퍼지는 알갱이 수 */
const PER_BURST = 24
/** 동시에 보일 수 있는 반짝임 수 */
const MAX_BURSTS = 6
/** 알갱이가 살아 있는 시간(초) */
const LIFE = 1.6

interface Particle {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  age: number
}

export function SparkleBursts() {
  const points = useRef<Points>(null)
  const texture = useMemo(createGlowTexture, [])
  const total = PER_BURST * MAX_BURSTS

  const { geometry, particles } = useMemo(() => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(total * 3), 3))
    g.setAttribute('color', new BufferAttribute(new Float32Array(total * 3), 3))
    const particles: Particle[] = Array.from({ length: total }, () => ({
      x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, age: LIFE,
    }))
    return { geometry: g, particles }
  }, [total])

  const nextBurst = useRef(0)

  useEffect(
    () =>
      world.onSparkle((e) => {
        const start = (nextBurst.current % MAX_BURSTS) * PER_BURST
        nextBurst.current++
        for (let i = 0; i < PER_BURST; i++) {
          const p = particles[start + i]
          // 사방으로, 조금 위쪽으로 퍼진다.
          const angle = Math.random() * Math.PI * 2
          const speed = 0.25 + Math.random() * 0.7
          p.x = e.x
          p.y = e.y
          p.z = e.z
          p.vx = Math.cos(angle) * speed
          p.vz = Math.sin(angle) * speed
          p.vy = 0.3 + Math.random() * 0.8
          p.age = Math.random() * 0.15
        }
      }),
    [particles],
  )

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const position = geometry.getAttribute('position') as BufferAttribute
    const color = geometry.getAttribute('color') as BufferAttribute
    let alive = false
    particles.forEach((p, i) => {
      if (p.age >= LIFE) {
        color.setXYZ(i, 0, 0, 0)
        return
      }
      alive = true
      p.age += dt
      p.vy -= 0.5 * dt // 천천히 가라앉는다
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt
      position.setXYZ(i, p.x, p.y, p.z)
      // 더하기 방식이라 색을 어둡게 하면 흐려진다. 끝으로 갈수록 사라지며 깜빡인다.
      const life = 1 - p.age / LIFE
      const k = life * life * (0.7 + 0.3 * Math.sin(p.age * 30 + i))
      // 1보다 밝은 값은 블룸으로 번져서 반짝여 보인다.
      color.setXYZ(i, 3.2 * k, 2.3 * k, 1.0 * k)
    })
    position.needsUpdate = true
    color.needsUpdate = true
    if (points.current) points.current.visible = alive
  })

  return (
    <points ref={points} geometry={geometry} frustumCulled={false} visible={false} renderOrder={6}>
      <pointsMaterial
        map={texture}
        size={0.5}
        sizeAttenuation
        vertexColors
        transparent
        depthWrite={false}
        blending={AdditiveBlending}
        fog={false}
      />
    </points>
  )
}
