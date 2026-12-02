/**
 * 빛나는 점 묶음: 전구, 가로등의 빛 번짐, 트리 장식을 한 번에 그린다.
 * 점마다 켜지는 순서가 달라 초저녁에 하나씩 켜지고, 느리게 반짝인다.
 * 실제 조명이 아니라 '빛나 보이는 점'이라서 수백 개를 그려도 가볍다.
 */
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  ShaderMaterial,
  type PerspectiveCamera,
} from 'three'
import { env } from '../env'

export interface GlowPoint {
  position: [number, number, number]
  /** 색 [r, g, b] (0~1) */
  color: [number, number, number]
  /** 빛 번짐의 지름(m) */
  size: number
  /** 켜지는 순서 (0 = 가장 먼저, 1 = 가장 나중) */
  order: number
  /** 숨 쉬는 박자 (0~1). 같은 값을 준 점들은 함께 밝아졌다 어두워진다. 없으면 점마다 다르다 */
  phase?: number
}

const vertexShader = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aOrder;
  attribute float aPhase;
  uniform float uLevel;
  uniform float uTime;
  uniform float uScale;
  uniform float uTwinkle;
  uniform float uBreathe;
  uniform float uSizeBoost;
  uniform float uFogNear;
  uniform float uFogFar;
  varying vec3 vColor;
  varying float vPower;

  void main() {
    // 차례가 되면 켜진다 (env.ts의 lampOn과 같은 식)
    float on = smoothstep(aOrder * 0.9, aOrder * 0.9 + 0.1, uLevel);
    // 전구마다 다른 박자로 느리게 반짝인다
    float twinkle = 1.0 - uTwinkle * (0.5 + 0.5 * sin(uTime * (0.5 + aPhase * 1.3) + aPhase * 50.0));
    // 숨 쉬기: 깜빡이지 않고, 6~8초에 한 번 천천히 밝아졌다 어두워진다
    twinkle *= 1.0 - uBreathe * (0.5 + 0.5 * sin(uTime * 0.85 + aPhase * 6.2832));

    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(-mv.z, 0.1);

    // 멀수록 작게. 너무 작아지면 크기 대신 밝기를 줄여서 깜빡거림을 막는다.
    float px = aSize * uSizeBoost * uScale / dist;
    float tiny = clamp(px / 2.5, 0.0, 1.0);
    gl_PointSize = on > 0.001 ? clamp(px, 2.5, 320.0) : 0.0;

    // 안개 속에서는 먼 빛이 흐려진다
    float fog = 1.0 - 0.9 * smoothstep(uFogNear, uFogFar, dist);

    vColor = aColor;
    vPower = on * twinkle * tiny * fog;
  }
`

const fragmentShader = /* glsl */ `
  uniform float uIntensity;
  uniform float uCore;
  varying vec3 vColor;
  varying float vPower;

  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    // 넓게 번지는 빛 + 가운데의 밝은 알맹이
    float halo = pow(max(1.0 - d, 0.0), 2.4);
    float core = smoothstep(uCore, 0.0, d);
    vec3 col = vColor * (halo * 0.55 + core * 1.8) * uIntensity * vPower;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

interface GlowPointsProps {
  points: GlowPoint[]
  /** 전체 밝기 */
  intensity?: number
  /** 반짝임의 정도 (0 = 안 반짝임, 1 = 완전히 꺼졌다 켜짐) */
  twinkle?: number
  /** 숨 쉬듯 천천히 밝아졌다 어두워지는 정도 (0~1). 깜빡임 대신 쓴다 */
  breathe?: number
  /** 켜진 정도를 따로 정한다. 없으면 가로등과 함께 켜진다(env.lampLevel) */
  level?: () => number
  /** 전체 밝기에 곱하는 값 (트리의 점등 연출 같은 데 쓴다) */
  gain?: () => number
  /** 가운데 알맹이의 크기 (0~1, 점 전체에 대한 비율) */
  core?: number
  /** 눈이 많이 올 때 빛이 더 넓게 번지는 정도 */
  snowSpread?: number
}

export function GlowPoints({
  points,
  intensity = 1,
  twinkle = 0.3,
  breathe = 0,
  level,
  gain,
  core = 0.35,
  snowSpread = 0.6,
}: GlowPointsProps) {
  const geometry = useMemo(() => {
    const n = points.length
    const positions = new Float32Array(n * 3)
    const colors = new Float32Array(n * 3)
    const sizes = new Float32Array(n)
    const orders = new Float32Array(n)
    const phases = new Float32Array(n)
    points.forEach((p, i) => {
      positions.set(p.position, i * 3)
      colors.set(p.color, i * 3)
      sizes[i] = p.size
      orders[i] = p.order
      // 점마다 다른 반짝임 박자 (자리에서 계산해 항상 같은 값이 나온다)
      phases[i] = p.phase ?? Math.abs(Math.sin(i * 12.9898 + p.position[0] * 78.233)) % 1
    })
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(positions, 3))
    g.setAttribute('aColor', new BufferAttribute(colors, 3))
    g.setAttribute('aSize', new BufferAttribute(sizes, 1))
    g.setAttribute('aOrder', new BufferAttribute(orders, 1))
    g.setAttribute('aPhase', new BufferAttribute(phases, 1))
    return g
  }, [points])

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          uLevel: { value: 0 },
          uTime: { value: 0 },
          uScale: { value: 500 },
          uTwinkle: { value: twinkle },
          uBreathe: { value: breathe },
          uSizeBoost: { value: 1 },
          uIntensity: { value: intensity },
          uCore: { value: core },
          uFogNear: { value: 80 },
          uFogFar: { value: 750 },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [twinkle, breathe, intensity, core],
  )

  useFrame((state) => {
    const u = material.uniforms
    const camera = state.camera as PerspectiveCamera
    const on = level ? level() : env.lampLevel
    u.uLevel.value = on
    u.uIntensity.value = intensity * (gain ? gain() : 1)
    u.uTime.value = state.clock.elapsedTime
    // 1m 크기의 물체가 1m 거리에서 화면에 몇 픽셀로 보이는지
    u.uScale.value =
      state.gl.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360))
    u.uSizeBoost.value = 1 + env.snow * snowSpread
    u.uFogNear.value = env.fogNear
    u.uFogFar.value = env.fogFar
    material.visible = on > 0.001
  })

  return <points geometry={geometry} material={material} frustumCulled={false} />
}
