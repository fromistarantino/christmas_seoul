/**
 * 눈 위의 발자국.
 * 걸음마다 작고 어두운 자국이 찍히고, 1~2분에 걸쳐 새 눈에 덮여 사라진다(눈이 많이 오면 더 빨리).
 * 눈이 쌓여 있지 않으면 찍히지 않는다. 자국은 월드 상태에 있고, 여기서는 한 번에 모아 그린다.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { InstancedBufferAttribute, Object3D, PlaneGeometry, ShaderMaterial, type InstancedMesh } from 'three'
import { FOOTPRINT_CAPACITY } from '../world/activity'
import { groundHeight } from '../world/walkArea'
import { world } from '../world/worldState'
import { env } from './env'
import { worldNow } from '../world/time'

const vertexShader = /* glsl */ `
  attribute float aBorn;
  uniform float uNow;
  uniform float uLife;
  varying vec2 vUv;
  varying float vFade;

  void main() {
    vUv = uv;
    float age = (uNow - aBorn) / uLife;
    // 찍힌 직후가 가장 또렷하고, 천천히 옅어진다.
    vFade = aBorn < 0.0 ? 0.0 : (1.0 - smoothstep(0.35, 1.0, age));
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform float uCover;
  varying vec2 vUv;
  varying float vFade;

  void main() {
    // 가운데가 짙고 가장자리가 부드러운 길쭉한 자국
    float d = length((vUv - 0.5) * 2.0);
    float a = smoothstep(1.0, 0.45, d) * vFade * uCover * 0.42;
    if (a < 0.004) discard;
    // 눈이 눌려 그늘진 색: 어두운 남색
    gl_FragColor = vec4(0.05, 0.07, 0.17, a);
  }
`

export function Footprints() {
  const mesh = useRef<InstancedMesh>(null)
  const seen = useRef(-1)
  /** 시각을 작은 수로 다루기 위한 기준점 */
  const baseMs = useMemo(() => worldNow(), [])

  const { geometry, born } = useMemo(() => {
    // 바닥에 눕힌 작은 네모. 길이 방향(+z)이 걷는 방향이다.
    const geometry = new PlaneGeometry(0.2, 0.3).rotateX(-Math.PI / 2)
    const born = new InstancedBufferAttribute(new Float32Array(FOOTPRINT_CAPACITY).fill(-1), 1)
    geometry.setAttribute('aBorn', born)
    return { geometry, born }
  }, [])

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { uNow: { value: 0 }, uLife: { value: 100 }, uCover: { value: 1 } },
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    [],
  )

  const dummy = useMemo(() => new Object3D(), [])
  useFrame(() => {
    const now = worldNow()
    material.uniforms.uNow.value = (now - baseMs) / 1000
    material.uniforms.uLife.value = world.getFootprintSeconds(now)
    // 눈이 거의 녹았으면 자국도 보이지 않는다.
    material.uniforms.uCover.value = Math.min(Math.max((env.snowCover - 0.1) / 0.25, 0), 1)

    // 새 발자국이 생겼을 때만 자리를 다시 채운다.
    const serial = world.getFootprintSerial()
    if (serial === seen.current || !mesh.current) return
    seen.current = serial
    const prints = world.getFootprints()
    for (let i = 0; i < FOOTPRINT_CAPACITY; i++) {
      const print = prints[i]
      if (!print) {
        born.setX(i, -1)
        continue
      }
      dummy.position.set(print.x, groundHeight(print.x, print.z) + 0.035, print.z)
      dummy.rotation.set(0, print.heading, 0)
      dummy.updateMatrix()
      mesh.current.setMatrixAt(i, dummy.matrix)
      born.setX(i, Math.max((print.bornMs - baseMs) / 1000, 0))
    }
    mesh.current.instanceMatrix.needsUpdate = true
    born.needsUpdate = true
  })

  return <instancedMesh ref={mesh} args={[geometry, material, FOOTPRINT_CAPACITY]} frustumCulled={false} renderOrder={2} />
}
