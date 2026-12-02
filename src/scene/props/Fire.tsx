/**
 * 불꽃과 불티: 모닥불과 드럼통 난로에 쓴다.
 * 작은 빛 덩어리들이 아래에서 태어나 일렁이며 올라가다 사라진다. 움직임은 그래픽 카드에서 계산한다.
 * 실제 조명이 아니라 '빛나 보이는 점'이고, 주변을 물들이는 것은 warmLight의 따로 계산하는 빛이 맡는다.
 */
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, BufferAttribute, BufferGeometry, ShaderMaterial, type PerspectiveCamera } from 'three'
import { seededRandom } from '../layout'

const vertexShader = /* glsl */ `
  attribute vec4 aRand;   // (빠르기, 시작 박자, 흔들림, 종류: 0 불꽃 / 1 불티)
  uniform float uTime;
  uniform float uScale;
  uniform float uSize;
  uniform float uPower;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float spark = aRand.w;
    // 불꽃은 빠르게 짧게, 불티는 느리게 높이 올라간다.
    float life = fract(uTime * mix(0.9 + aRand.x * 0.7, 0.22 + aRand.x * 0.2, spark) + aRand.y);
    vec3 p = position * uSize * mix(1.0, 0.6, spark);
    // 올라갈수록 가운데로 모여 불꽃 모양이 된다.
    p.xz *= mix(1.0 - life * 0.75, 1.0 + life * 1.6, spark);
    p.y += life * uSize * mix(1.25 * (0.6 + uPower * 0.4), 4.5, spark);
    float sway = sin(uTime * (2.0 + aRand.z * 3.0) + aRand.y * 40.0);
    p.x += sway * uSize * mix(0.06, 0.45 * life, spark);
    p.z += cos(uTime * (1.7 + aRand.x * 2.0) + aRand.z * 30.0) * uSize * mix(0.06, 0.35 * life, spark);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(-mv.z, 0.1);
    float size = mix(0.62 * (1.0 - life * 0.65), 0.07, spark) * uSize;
    gl_PointSize = clamp(size * uScale / dist, 1.5, 300.0);

    // 아래는 노랗고 뜨겁게, 위로 갈수록 주황에서 붉게 식는다.
    vec3 flame = mix(vec3(1.0, 0.78, 0.36), vec3(1.0, 0.3, 0.06), smoothstep(0.0, 0.8, life));
    vColor = mix(flame * 1.5, vec3(1.0, 0.6, 0.2) * 2.4, spark);
    float fade = mix(smoothstep(0.0, 0.08, life) * (1.0 - life), smoothstep(0.0, 0.05, life) * pow(1.0 - life, 0.7), spark);
    vAlpha = fade * uPower * mix(0.55, 1.0, spark);
  }
`

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = pow(max(1.0 - d, 0.0), 1.5) * vAlpha;
    gl_FragColor = vec4(vColor * a, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

interface FireProps {
  position: [number, number, number]
  /** 불의 크기(m). 불꽃 밑동의 너비쯤 된다 */
  size: number
  /** 불의 세기 (0~1.5). 함수로 주면 매 프레임 읽는다 */
  power: () => number
  /** 불티의 수 */
  sparks?: number
}

export function Fire({ position, size, power, sparks = 14 }: FireProps) {
  const geometry = useMemo(() => {
    const rand = seededRandom(Math.round(position[0] * 31 + position[2] * 17) + 99)
    const flames = 26
    const n = flames + sparks
    const positions = new Float32Array(n * 3)
    const rands = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      // 밑동의 둥근 자리 안에서 태어난다
      const a = rand() * Math.PI * 2
      const r = Math.sqrt(rand()) * 0.42
      positions.set([Math.cos(a) * r, rand() * 0.12, Math.sin(a) * r], i * 3)
      rands.set([rand(), rand(), rand(), i < flames ? 0 : 1], i * 4)
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(positions, 3))
    g.setAttribute('aRand', new BufferAttribute(rands, 4))
    return g
  }, [position, sparks])

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { uTime: { value: 0 }, uScale: { value: 500 }, uSize: { value: size }, uPower: { value: 1 } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [size],
  )

  useFrame((state) => {
    const camera = state.camera as PerspectiveCamera
    material.uniforms.uTime.value = state.clock.elapsedTime
    material.uniforms.uScale.value = state.gl.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360))
    material.uniforms.uPower.value = power()
  })

  return <points position={position} geometry={geometry} material={material} frustumCulled={false} renderOrder={6} />
}
