/**
 * 김: 맨홀, 환풍구, 포장마차에서 피어오르는 하얀 김.
 * 낮에는 희고, 밤에는 가까운 조명의 색(주황빛)을 머금는다. 따뜻한 빛 지도를 읽어서 색을 정한다.
 * 김 덩어리 하나하나의 움직임은 그래픽 카드에서 계산한다.
 */
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { BufferAttribute, BufferGeometry, Color, ShaderMaterial, type PerspectiveCamera } from 'three'
import { env } from '../env'
import { seededRandom } from '../layout'
import type { SteamSource } from '../sceneData'
import { SPOT_COUNT, warmUniforms } from '../warmLight'

/** 김이 나는 자리 하나에 떠 있는 덩어리 수 */
const PUFFS_PER_SOURCE = 9

const vertexShader = /* glsl */ `
  attribute vec4 aSource;   // 자리(x, y, z)와 크기
  attribute vec3 aRand;     // 덩어리마다 다른 값 셋
  attribute float aRise;
  uniform float uTime;
  uniform float uScale;
  uniform float uStrength;
  uniform vec3 uDayColor;
  uniform sampler2D uWarmMap;
  uniform vec4 uWarmRect;
  uniform float uWarmLevel;
  uniform vec4 uSpotPos[SPOT_COUNT];
  uniform vec3 uSpotColor[SPOT_COUNT];
  uniform vec3 uFlash;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    // 덩어리는 아래에서 태어나 올라가며 커지고 옅어진다. 다 올라가면 다시 아래에서 시작한다.
    float life = fract(uTime * (0.16 + aRand.x * 0.1) + aRand.y);
    vec3 p = aSource.xyz;
    p.y += life * aRise;
    // 바람에 살짝 밀리고 좌우로 흔들린다.
    p.x += (sin(uTime * 0.7 + aRand.z * 6.28) * 0.25 + 0.35) * life * aSource.w * 0.6 + (aRand.x - 0.5) * 0.3 * aSource.w;
    p.z += cos(uTime * 0.6 + aRand.y * 6.28) * 0.25 * life * aSource.w + (aRand.z - 0.5) * 0.3 * aSource.w;

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(-mv.z, 0.1);
    gl_PointSize = clamp(aSource.w * (0.45 + life * 1.3) * uScale / dist, 1.0, 420.0);

    // 가까운 조명의 색: 빛 지도 + 따로 계산하는 빛
    vec3 warm = texture2D(uWarmMap, (p.xz - uWarmRect.xy) * uWarmRect.z).rgb * uWarmLevel * 1.4;
    for (int i = 0; i < SPOT_COUNT; i++) {
      float fall = max(1.0 - distance(uSpotPos[i].xyz, p) / uSpotPos[i].w, 0.0);
      warm += uSpotColor[i] * fall * fall;
    }
    vColor = uDayColor + (warm + uFlash) * 0.9;
    // 태어날 때 서서히 나타나고, 올라가며 사라진다. 카메라 코앞에서는 흐려진다.
    vAlpha = smoothstep(0.0, 0.15, life) * pow(1.0 - life, 1.5) * uStrength * smoothstep(0.8, 3.0, dist);
  }
`

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = pow(max(1.0 - d, 0.0), 1.6) * vAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vColor, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

interface SteamProps {
  sources: SteamSource[]
  /** 김의 짙기 (0~1). 함수로 주면 시간에 따라 바꿀 수 있다 */
  strength?: number | (() => number)
  /** 색에 곱하는 값. 장작 연기처럼 회색빛이 돌게 할 때 쓴다 (기본 1 = 흰 김) */
  tint?: number
}

export function Steam({ sources, strength = 0.3, tint = 1 }: SteamProps) {
  const geometry = useMemo(() => {
    const rand = seededRandom(515)
    const n = sources.length * PUFFS_PER_SOURCE
    const positions = new Float32Array(n * 3)
    const source = new Float32Array(n * 4)
    const rands = new Float32Array(n * 3)
    const rise = new Float32Array(n)
    sources.forEach((s, si) => {
      for (let k = 0; k < PUFFS_PER_SOURCE; k++) {
        const i = si * PUFFS_PER_SOURCE + k
        positions.set([s.x, s.y, s.z], i * 3)
        source.set([s.x, s.y, s.z, s.size], i * 4)
        rands.set([rand(), (k + rand() * 0.6) / PUFFS_PER_SOURCE, rand()], i * 3)
        rise[i] = s.rise * (0.8 + rand() * 0.4)
      }
    })
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(positions, 3))
    g.setAttribute('aSource', new BufferAttribute(source, 4))
    g.setAttribute('aRand', new BufferAttribute(rands, 3))
    g.setAttribute('aRise', new BufferAttribute(rise, 1))
    return g
  }, [sources])

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        defines: { SPOT_COUNT },
        uniforms: {
          uTime: { value: 0 },
          uScale: { value: 500 },
          uStrength: { value: 0.3 },
          uDayColor: { value: new Color() },
          ...warmUniforms,
        },
        transparent: true,
        depthWrite: false,
      }),
    [],
  )

  const white = useMemo(() => new Color('#ffffff'), [])
  useFrame((state) => {
    const u = material.uniforms
    const camera = state.camera as PerspectiveCamera
    u.uTime.value = state.clock.elapsedTime
    u.uScale.value = state.gl.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360))
    u.uStrength.value = typeof strength === 'function' ? strength() : strength
    // 조명이 없는 곳의 김: 주변 빛을 따라 낮에는 희고 밤에는 어두운 푸른빛이다.
    const brightness = Math.min(0.2 + env.look.ambientIntensity * 0.95 + env.look.lightIntensity * 0.25, 1)
    u.uDayColor.value.copy(env.look.ambient).lerp(white, 0.55).multiplyScalar(brightness * tint)
    material.visible = u.uStrength.value > 0.005
  })

  if (sources.length === 0) return null
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={4} />
}
