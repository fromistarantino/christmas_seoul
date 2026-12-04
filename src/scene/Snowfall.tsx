/**
 * 내리는 눈.
 * 눈송이 수천 개의 움직임을 그래픽 카드(GPU)에서 계산해서 가볍다.
 * 눈송이는 카메라 둘레의 상자 안에서만 내리고, 상자를 벗어나면 반대편에서 다시 나타난다.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ShaderMaterial,
  Vector2,
  Vector3,
  type PerspectiveCamera,
} from 'three'
import { MAX_SNOW_BOOST } from '../world/worldState'
import { env } from './env'
import { seededRandom } from './layout'
import { quality } from './quality'
import { SPOT_COUNT, warmUniforms } from './warmLight'

/** '펑펑'일 때 보이는 눈송이 개수 */
const HEAVY_COUNT = 9000
/** 준비해 두는 눈송이 개수: 펑펑의 3배까지 쏟아질 수 있다. 그리는 것은 지금 보이는 만큼뿐이다. */
const FLAKE_COUNT = HEAVY_COUNT * MAX_SNOW_BOOST
/** 눈송이가 하나씩 나타나고 사라지는 폭 (전체 눈송이에 대한 비율) */
const FADE_BAND = 0.02
/** 눈이 내리는 상자의 크기(m) */
const BOX = new Vector3(46, 30, 46)

const vertexShader = /* glsl */ `
  attribute vec4 aRand;
  uniform float uTime;
  uniform float uFall;
  uniform vec2 uDrift;
  uniform float uAmount;
  uniform float uShown;
  uniform float uBlizzard;
  uniform float uScale;
  uniform vec3 uCenter;
  uniform vec3 uBox;
  uniform sampler2D uWarmMap;
  uniform vec4 uWarmRect;
  uniform float uWarmLevel;
  uniform vec4 uSpotPos[SPOT_COUNT];
  uniform vec3 uSpotColor[SPOT_COUNT];
  uniform vec3 uFlash;
  varying float vAlpha;
  varying vec3 vWarm;

  void main() {
    vec3 p = position * uBox;

    // 떨어지고, 바람에 밀리고, 살랑살랑 흔들린다.
    p.y -= uFall * mix(1.0, 1.9, aRand.x);
    p.xz += uDrift * (0.6 + 0.8 * aRand.y);
    p.x += sin(uTime * (0.6 + aRand.z) + aRand.w * 6.2832) * 0.35;
    p.z += cos(uTime * (0.5 + aRand.y) + aRand.x * 6.2832) * 0.35;

    // 상자 밖으로 나가면 반대편으로 돌아온다.
    vec3 rel = mod(p - uCenter, uBox) - uBox * 0.5;
    vec3 world = uCenter + rel;
    vec4 mv = modelViewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(-mv.z, 0.1);

    // 눈의 양에 따라 앞쪽 순서의 눈송이만 보인다(aRand.w는 순서). 양이 늘면 하나씩 서서히 나타난다.
    float shown = smoothstep(0.0, FADE_BAND, uShown - aRand.w * (1.0 - FADE_BAND));
    // 상자 가장자리에서는 흐려져서, 돌아오는 순간이 눈에 띄지 않는다.
    float edge = 1.0 - smoothstep(0.75, 1.0, length(rel.xz) / (uBox.x * 0.5));

    // 펑펑의 2배, 3배로 쏟아질 때는 송이도 조금 더 굵다.
    float size = mix(0.05, 0.11, aRand.z) * mix(1.0, 1.35, uAmount) * (1.0 + 0.18 * uBlizzard);
    float px = size * uScale / dist;
    gl_PointSize = clamp(px, 1.5, 16.0);
    // 카메라 코앞의 눈송이는 화면을 가리지 않게 흐려진다.
    float near = smoothstep(0.6, 2.5, dist);
    vAlpha = shown * edge * near * clamp(px / 1.5, 0.35, 1.0);

    // 가로등과 트리 가까이를 지나는 눈송이만 그 빛을 받아 호박색으로 빛난다(빛 지도를 다시 쓴다).
    // 가로등 빛은 등 높이 아래에서만 닿는다.
    vec3 warm = texture2D(uWarmMap, (world.xz - uWarmRect.xy) * uWarmRect.z).rgb
      * uWarmLevel * (1.0 - smoothstep(3.0, 8.0, world.y));
    for (int i = 0; i < SPOT_COUNT; i++) {
      float fall = max(1.0 - distance(uSpotPos[i].xyz, world) / uSpotPos[i].w, 0.0);
      warm += uSpotColor[i] * fall * fall;
    }
    vWarm = warm * 1.9 + uFlash * 1.5;
  }
`

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;
  varying vec3 vWarm;

  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = smoothstep(1.0, 0.25, d) * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(uColor + vWarm, a * 0.9);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function Snowfall() {
  const geometry = useMemo(() => {
    const rand = seededRandom(1225)
    const positions = new Float32Array(FLAKE_COUNT * 3)
    const rands = new Float32Array(FLAKE_COUNT * 4)
    for (let i = 0; i < FLAKE_COUNT * 3; i++) positions[i] = rand()
    for (let i = 0; i < FLAKE_COUNT * 4; i++) rands[i] = rand()
    // 네 번째 값은 '나타나는 순서'다. 차례대로 매겨 두면 지금 보이는 눈송이까지만 그릴 수 있다.
    for (let i = 0; i < FLAKE_COUNT; i++) rands[i * 4 + 3] = (i + rands[i * 4 + 3]) / FLAKE_COUNT
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(positions, 3))
    g.setAttribute('aRand', new BufferAttribute(rands, 4))
    return g
  }, [])

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        defines: { SPOT_COUNT, FADE_BAND },
        uniforms: {
          ...warmUniforms,
          uTime: { value: 0 },
          uFall: { value: 0 },
          uDrift: { value: new Vector2() },
          uAmount: { value: 0 },
          uShown: { value: 0 },
          uBlizzard: { value: 0 },
          uScale: { value: 500 },
          uCenter: { value: new Vector3() },
          uBox: { value: BOX },
          uColor: { value: new Color('#ffffff') },
        },
        transparent: true,
        depthWrite: false,
      }),
    [],
  )

  // 떨어진 거리와 바람에 밀린 거리를 계속 더해 간다.
  // (속도가 바뀌어도 눈송이가 갑자기 튀지 않게 하려는 것)
  const motion = useRef({ fall: 0, driftX: 0, driftZ: 0 })
  const white = useMemo(() => new Color('#ffffff'), [])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1)
    const u = material.uniforms
    const camera = state.camera as PerspectiveCamera
    const time = state.clock.elapsedTime

    // 펑펑의 2배, 3배로 쏟아지는 정도 (0 = 펑펑까지, 1 = 3배)
    const blizzard = Math.min(Math.max((env.snowFlakes - 1) / (MAX_SNOW_BOOST - 1), 0), 1)
    // 펑펑 올수록 조금 더 빨리 떨어진다.
    const m = motion.current
    m.fall += dt * (1.1 + env.snow * 0.9 + blizzard * 0.5)
    // 바람: 느리게 방향이 바뀌며 살짝 민다. 쏟아질 때는 눈발이 더 비스듬히 날린다.
    m.driftX += dt * (0.5 + Math.sin(time * 0.07) * 0.5) * (0.6 + env.snow + blizzard * 0.9)
    m.driftZ += dt * Math.cos(time * 0.05) * (0.35 + blizzard * 0.25)

    u.uTime.value = time
    u.uFall.value = m.fall
    u.uDrift.value.set(m.driftX, m.driftZ)
    u.uAmount.value = env.snow
    u.uBlizzard.value = blizzard
    // 보이는 눈송이의 비율. 화질 단계가 낮으면 절반만 보인다.
    const shown = Math.min(env.snowFlakes / MAX_SNOW_BOOST, 1) * quality.snowShare()
    u.uShown.value = shown
    u.uScale.value =
      state.gl.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360))
    // 상자의 중심은 카메라보다 조금 위: 위쪽 하늘에 눈이 더 많이 보이게.
    u.uCenter.value.copy(camera.position)
    u.uCenter.value.y += BOX.y * 0.3

    // 눈송이 색: 주변 빛을 따라간다. 밤에는 어둡고 푸르스름하게, 낮에는 희게.
    const brightness = Math.min(0.45 + env.look.ambientIntensity * 0.6, 1)
    u.uColor.value.copy(env.look.ambient).lerp(white, 0.6).multiplyScalar(brightness)

    material.visible = env.snow > 0.001
    // 보이는 눈송이까지만 그린다(순서가 뒤인 눈송이는 어차피 투명하다).
    geometry.setDrawRange(0, Math.min(FLAKE_COUNT, Math.ceil((shown / (1 - FADE_BAND)) * FLAKE_COUNT) + 1))
  })

  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={5} />
}
