/**
 * 눈 위에 남은 눈 천사 자국.
 * 누웠던 자리에 머리, 몸, 두 날개(팔이 쓸고 간 자리), 치마(다리가 쓸고 간 자리) 모양으로 눈이 눌려 있다.
 * 3분 동안 남고 끝에 서서히 흐려진다. 눈이 펑펑 오면 더 빨리 덮인다. 맵마다 15개까지(world/angels.ts).
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, InstancedBufferAttribute, Object3D, PlaneGeometry, ShaderMaterial, type InstancedMesh } from 'three'
import { ANGEL_FADE_SECONDS, ANGEL_SECONDS, MAX_ANGELS } from '../world/angels'
import { worldNow } from '../world/time'
import { groundHeight } from '../world/walkArea'
import { world } from '../world/worldState'
import { env } from './env'

/** 자국의 크기(m): 좌우(날개 끝에서 끝)와 앞뒤(발에서 머리) */
const WIDTH = 1.9
const LENGTH = 1.7

/** 천사 모양의 그림: 흰 곳이 눌린 자리다. 그림의 위쪽이 머리다. */
function makeShape(): CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, size, size)
  ctx.fillStyle = '#fff'
  ctx.filter = 'blur(5px)'
  const cx = size / 2
  // 날개: 어깨를 중심으로 팔이 쓸고 간 부채꼴
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(cx + side * 22, 100)
    ctx.arc(cx + side * 22, 100, 84, side > 0 ? -1.0 : Math.PI - 0.75, side > 0 ? 0.75 : Math.PI + 1.0)
    ctx.closePath()
    ctx.fill()
  }
  // 치마: 다리가 쓸고 간 부채꼴
  ctx.beginPath()
  ctx.moveTo(cx, 120)
  ctx.arc(cx, 120, 112, Math.PI / 2 - 0.42, Math.PI / 2 + 0.42)
  ctx.closePath()
  ctx.fill()
  // 몸과 머리
  ctx.beginPath()
  ctx.ellipse(cx, 118, 30, 44, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(cx, 50, 30, 0, Math.PI * 2)
  ctx.fill()
  return new CanvasTexture(canvas)
}

const vertexShader = /* glsl */ `
  attribute float aFade;
  varying vec2 vUv;
  varying float vFade;
  void main() {
    vUv = uv;
    vFade = aFade;
    gl_Position = aFade <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D uShape;
  uniform float uCover;
  varying vec2 vUv;
  varying float vFade;
  void main() {
    float shape = texture2D(uShape, vUv).r;
    float a = shape * vFade * uCover * 0.62;
    if (a < 0.004) discard;
    // 눈이 눌려 그늘진 색(발자국과 같은 남색). 가장자리는 조금 더 짙어 윤곽이 읽힌다.
    float edge = smoothstep(0.15, 0.5, shape) * (1.0 - smoothstep(0.5, 0.95, shape));
    gl_FragColor = vec4(0.06, 0.09, 0.2, a * (0.75 + edge * 0.5));
  }
`

const scratch = new Object3D()

export function SnowAngels() {
  const mesh = useRef<InstancedMesh>(null)
  const seen = useRef(-1)

  const { geometry, fade, material } = useMemo(() => {
    // 바닥에 눕힌 네모. 그림의 위쪽(머리)이 -z, 곧 캐릭터가 누운 쪽(등 뒤)을 향한다.
    const geometry = new PlaneGeometry(WIDTH, LENGTH).rotateX(-Math.PI / 2)
    const fade = new InstancedBufferAttribute(new Float32Array(MAX_ANGELS), 1)
    geometry.setAttribute('aFade', fade)
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { uShape: { value: makeShape() }, uCover: { value: 1 } },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
    return { geometry, fade, material }
  }, [])

  useFrame(() => {
    const m = mesh.current
    if (!m) return
    const angels = world.getAngels()
    const now = worldNow()
    // 눈이 펑펑 오면 자국이 더 빨리 덮인다(남는 시간이 절반까지 줄어든다).
    const life = ANGEL_SECONDS * (1 - 0.5 * Math.min(Math.max(env.snowFlakes - 0.6, 0) / 0.6, 1))
    if (seen.current !== world.getAngelsVersion()) {
      seen.current = world.getAngelsVersion()
      angels.forEach((angel, i) => {
        scratch.position.set(angel.x, groundHeight(angel.x, angel.z) + 0.035, angel.z)
        scratch.rotation.set(0, angel.heading, 0)
        scratch.updateMatrix()
        m.setMatrixAt(i, scratch.matrix)
      })
      m.count = angels.length
      m.instanceMatrix.needsUpdate = true
    }
    angels.forEach((angel, i) => {
      const age = (now - angel.bornMs) / 1000
      // 일어나는 동안(0.6초) 서서히 드러나고, 끝에는 서서히 사라진다.
      fade.setX(i, Math.min(Math.max(age / 0.6, 0), 1) * Math.min(Math.max((life - age) / ANGEL_FADE_SECONDS, 0), 1))
    })
    fade.needsUpdate = true
    material.uniforms.uCover.value = Math.min(env.snowCover * 1.6, 1)
  })

  return <instancedMesh ref={mesh} args={[geometry, material, MAX_ANGELS]} frustumCulled={false} renderOrder={2} />
}
