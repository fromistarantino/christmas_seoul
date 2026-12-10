/**
 * 달빛무지개분수: 다리의 양쪽 가장자리에 줄지은 노즐에서 물줄기가 강으로 쏟아진다.
 *
 * 그리는 방법
 *  - 물줄기: 노즐마다 길쭉한 띠 하나. 띠의 마디마다 "노즐을 떠난 지 몇 초 된 물"의 자리를 그래픽 카드가 계산한다
 *    (던진 공처럼 포물선으로 떨어진다). 노즐이 흔들리면, 먼저 떠난 물은 떠날 때의 방향대로 날아가므로 물줄기가 물결처럼 휜다.
 *    노즐 480개가 그리기 한 번이다.
 *  - 조명: 노즐의 자리에 따라 무지개색이 정해지고, 색이 옆으로 흘러간다(fountainLight.ts의 식. 강물도 같은 식을 쓴다).
 *    빛은 더해서 그리고(가산 혼합), 물 자체는 옅게 가려서 그린다. 그래서 낮에는 조명 없이 흰 물만 보인다.
 *  - 물보라: 물줄기가 강에 닿는 자리의 튀는 물과, 그 위로 피어오르는 옅은 물안개. 노즐의 작은 등도 같이 그린다(점으로).
 *
 * 세기와 춤은 세계의 시계에서 나온다(world/fountain.ts, world/fountainShow.ts). 모두에게 같은 순간에 같은 모습이다.
 * 화질 단계가 낮으면 노즐을 절반만 그린다.
 */
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  MathUtils,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector2,
  Vector4,
  type PerspectiveCamera,
} from 'three'
import { env } from '../env'
import { FOUNTAIN_COLOR_GLSL, fountainUniforms } from '../fountainLight'
import { quality } from '../quality'
import type { FountainNow, FountainShape } from '../../world/fountain'
import { FOUNTAIN_WAVES, fountainMotion } from '../../world/fountainShow'

/** 다리 한쪽의 노즐 수 */
const NOZZLES = 240
/** 물줄기 하나의 마디 수와, 띠가 따라가는 시간(초. 이보다 오래된 물은 이미 강에 닿았다) */
const SEGMENTS = 14
const FLIGHT_SECONDS = 2.9
/** 화질 단계(0 높음, 1 중간, 2 낮음)에 따라 그리는 노즐의 몫 */
const SHARE_BY_QUALITY = [1, 1, 0.5]

/** 물줄기의 움직임: 물줄기 띠와 물보라가 같은 식을 쓴다 */
const MOTION_GLSL = /* glsl */ `
  uniform vec4 uLine;
  uniform vec4 uGeom;
  uniform float uWaterY;
  uniform float uLevel;
  uniform vec4 uWave;
  uniform vec4 uSway;
  uniform vec4 uPitch;
  uniform vec2 uBase;
  uniform float uShift;
  uniform vec2 uClip;
  const float G = 9.8;

  // 그리지 않는 노즐인지(화질이 낮을 때 빼는 노즐, 다리가 끝난 곳의 노즐)
  bool hidden(float s01, float rank, float share) {
    float along = uGeom.x + s01 * uGeom.y;
    return rank > share || along < uClip.x || along > uClip.y;
  }

  // 노즐의 자리 (s01: 줄의 처음 0 ~ 끝 1, side: 동쪽 +1 / 서쪽 -1)
  vec3 nozzle(float s01, float side) {
    float along = uGeom.x + s01 * uGeom.y;
    vec2 n = vec2(-uLine.w, uLine.z);
    vec2 p = uLine.xy + uLine.zw * along + n * side * uGeom.z;
    return vec3(p.x, uGeom.w, p.y);
  }

  // tau초 전에 노즐을 떠난 물의 처음 속도. 세기와 방향이 다리를 따라 파도친다.
  vec3 launchVelocity(float s01, float side, float seed, float tau, out float power) {
    float s = s01 * uGeom.y + uShift;
    power = uBase.x + uWave.x * sin(s * uWave.y - uWave.z + uWave.w * tau);
    power *= (0.9 + 0.2 * seed) * pow(uLevel, 0.7);
    float sway = uSway.x * sin(s * uSway.y - uSway.z + uSway.w * tau) + (seed - 0.5) * 0.05;
    float pitch = uBase.y + uPitch.x * sin(s * uPitch.y - uPitch.z + uPitch.w * tau);
    float speed = 4.0 + 7.0 * power;
    vec2 n = vec2(-uLine.w, uLine.z) * side;
    vec2 h = n * cos(sway) + uLine.zw * sin(sway);
    return vec3(h.x * cos(pitch), sin(pitch), h.y * cos(pitch)) * speed;
  }
`

const jetVertex = /* glsl */ `
  attribute float aS;
  attribute float aSide;
  attribute vec2 aRibbon;
  attribute vec2 aSeed;
  uniform float uPixel;
  uniform float uShare;
  varying float vTau;
  varying float vAcross;
  varying float vS;
  varying float vSeed;
  varying float vFill;
  varying float vWorldY;
  varying float vDist;
  ${MOTION_GLSL}
  const float FLIGHT = ${FLIGHT_SECONDS.toFixed(2)};

  void main() {
    float tau = aRibbon.x * FLIGHT;
    float power;
    vec3 velocity = launchVelocity(aS, aSide, aSeed.x, tau, power);
    vec3 p = nozzle(aS, aSide) + velocity * tau;
    p.y -= 0.5 * G * tau * tau;
    vec3 tangent = normalize(velocity + vec3(0.0, -G * tau, 0.0));
    vec3 toCamera = cameraPosition - p;
    float dist = length(toCamera);
    vec3 across = normalize(cross(tangent, toCamera));
    // 물줄기는 떨어지면서 퍼진다. 멀리서는 화면의 한 점보다 가늘어지지 않게 넓히고, 넓힌 만큼 옅게 그린다(깜빡임을 막는다).
    float width = mix(0.08, 0.4, pow(aRibbon.x, 0.8)) * (0.7 + 0.5 * power);
    float shown = max(width, dist * uPixel * 1.3);
    vFill = width / shown;
    p += across * aRibbon.y * shown;

    vTau = tau;
    vAcross = aRibbon.y;
    vS = aS * uGeom.y + uShift;
    vSeed = aSeed.x;
    vWorldY = p.y;
    vDist = dist;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    // 그리지 않는 노즐은 화면 밖으로 보낸다
    if (hidden(aS, aSeed.y, uShare)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`

const jetFragment = /* glsl */ `
  varying float vTau;
  varying float vAcross;
  varying float vS;
  varying float vSeed;
  varying float vFill;
  varying float vWorldY;
  varying float vDist;
  uniform float uWaterY;
  uniform float uTime;
  uniform float uShow;
  uniform float uLight;
  uniform vec3 uWaterColor;
  uniform vec2 uFog;
  ${FOUNTAIN_COLOR_GLSL}

  void main() {
    if (vWorldY < uWaterY) discard;
    float edge = 1.0 - vAcross * vAcross;
    // 물줄기의 결: 떠난 때에 따라 굵고 가는 마디가 생겨 물과 함께 흘러 내려간다. 떨어질수록 더 끊어진다.
    float born = uTime - vTau;
    float strand = 0.5 + 0.5 * sin(born * 9.0 + vSeed * 40.0) * sin(born * 3.7 + vSeed * 17.0);
    float breakup = mix(1.0, 0.35 + 0.65 * strand, smoothstep(0.15, 1.5, vTau));
    float a = edge * breakup * vFill * uShow;
    // 조명은 노즐에서 비춘다: 노즐 가까이가 가장 밝고, 떨어지면서 어두워진다.
    float lamp = 0.45 + 1.7 * exp(-vTau * 1.25);
    float core = edge * edge;
    vec3 light = (fountainColor(vS) * (0.65 + 0.35 * core) + vec3(core * core * 0.3)) * lamp * uLight;
    // 눈발과 안개 속으로 멀어지면 흐려진다(빛이라 완전히 사라지지는 않는다)
    float far = 1.0 - 0.8 * smoothstep(uFog.x, uFog.y, vDist);
    float water = 0.42 * a;
    gl_FragColor = vec4(light * a * 1.15 + uWaterColor * water, water) * far;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const sprayVertex = /* glsl */ `
  attribute float aS;
  attribute float aSide;
  attribute vec2 aSeed;
  attribute float aKind;
  uniform float uScale;
  uniform float uShare;
  uniform float uTime;
  varying float vS;
  varying float vKind;
  varying float vAlpha;
  varying float vDist;
  ${MOTION_GLSL}

  float hash(float n) {
    return fract(sin(n * 127.1) * 43758.5453);
  }

  void main() {
    vec3 p = nozzle(aS, aSide);
    float size = 0.5;
    float alpha = 1.0;
    float power = 1.0;
    if (aKind > 0.5) {
      // 물이 강에 닿는 자리: 날아간 시간을 두 번 어림해서(떠날 때의 세기가 시간에 따라 다르므로) 구한다.
      float drop = uGeom.w - uWaterY;
      float flight = 2.1;
      vec3 velocity = vec3(0.0);
      for (int i = 0; i < 2; i++) {
        velocity = launchVelocity(aS, aSide, aSeed.x, flight, power);
        flight = (velocity.y + sqrt(velocity.y * velocity.y + 2.0 * G * drop)) / G;
      }
      velocity = launchVelocity(aS, aSide, aSeed.x, flight, power);
      p += velocity * flight;
      p.y = uWaterY;
      if (aKind < 1.5) {
        // 튀는 물: 짧게 솟았다 떨어지기를 되풀이한다
        float life = fract(uTime * 1.6 + aSeed.x * 7.0);
        float round = floor(uTime * 1.6 + aSeed.x * 7.0);
        p.xz += (vec2(hash(round + aSeed.x * 31.0), hash(round * 1.7 + aSeed.x * 53.0)) - 0.5) * 2.2;
        p.y += 0.2 + 4.0 * life * (1.0 - life) * (0.5 + 1.3 * power);
        size = (0.8 + 1.3 * life) * (0.5 + 0.7 * power);
        alpha = (1.0 - life) * 0.85;
      } else {
        // 물안개: 천천히 피어올라 바람에 밀려간다
        float life = fract(uTime * 0.2 + aSeed.x * 3.0);
        float round = floor(uTime * 0.2 + aSeed.x * 3.0);
        p.xz += (vec2(hash(round + aSeed.x * 11.0), hash(round * 1.3 + aSeed.x * 71.0)) - 0.5) * 5.0 + vec2(2.2, 0.8) * life;
        p.y += 0.6 + 6.0 * life;
        size = 3.5 + 5.5 * life;
        alpha = sin(life * 3.14159) * 0.16 * (0.4 + 0.8 * power);
      }
    }
    vec4 view = viewMatrix * vec4(p, 1.0);
    vDist = -view.z;
    float px = size * uScale / max(-view.z, 1.0);
    // 멀리서는 한 점보다 작아지지 않게 하고, 그만큼 옅게 그린다
    float shown = max(px, 1.6);
    vAlpha = alpha * (px / shown) * (px / shown);
    vS = aS * uGeom.y + uShift;
    vKind = aKind;
    gl_PointSize = min(shown, 260.0);
    gl_Position = projectionMatrix * view;
    // 화질이 낮으면 노즐의 일부와 물안개를 그리지 않는다
    if (hidden(aS, aSeed.y, uShare) || (aKind > 1.5 && uShare < 0.9)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`

const sprayFragment = /* glsl */ `
  varying float vS;
  varying float vKind;
  varying float vAlpha;
  varying float vDist;
  uniform float uShow;
  uniform float uLight;
  uniform vec3 uWaterColor;
  uniform vec2 uFog;
  ${FOUNTAIN_COLOR_GLSL}

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c) * 2.0;
    if (d > 1.0) discard;
    float soft = (1.0 - d) * (1.0 - d);
    vec3 hue = fountainColor(vS);
    float far = 1.0 - 0.8 * smoothstep(uFog.x, uFog.y, vDist);
    vec4 color;
    if (vKind < 0.5) {
      // 노즐의 등: 작고 밝은 점
      color = vec4((hue * 1.6 + vec3(soft * 0.8)) * soft * uLight, 0.0);
    } else {
      float a = soft * vAlpha;
      float water = a * (vKind < 1.5 ? 0.5 : 0.35);
      color = vec4(hue * a * uLight * (vKind < 1.5 ? 1.5 : 0.8) + uWaterColor * water, water);
    }
    gl_FragColor = color * uShow * far;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

interface Props {
  /** 분수가 놓인 자리. 프레임마다 묻는다(버스 장면에서는 다리가 움직인다) */
  shape: () => FountainShape
  /** 분수의 지금 모습(켜진 정도와 지난 시간) */
  now: () => FountainNow
  /** true면 강물(Water.tsx)에 비치는 빛의 값도 채운다 */
  lightWater?: boolean
}

export function RainbowFountain({ shape, now, lightWater = false }: Props) {
  const jetGeometry = useMemo(() => {
    const perJet = (SEGMENTS + 1) * 2
    const count = NOZZLES * 2 * perJet
    const s = new Float32Array(count)
    const side = new Float32Array(count)
    const ribbon = new Float32Array(count * 2)
    const seed = new Float32Array(count * 2)
    const index: number[] = []
    let v = 0
    for (let n = 0; n < NOZZLES * 2; n++) {
      const nozzle = n >> 1
      const along = (nozzle + 0.5) / NOZZLES
      // 노즐마다 조금씩 다른 세기와 결. 둘째 수는 화질이 낮을 때 한 칸 걸러 하나씩 빼는 데 쓴다.
      const random = Math.abs(Math.sin(n * 91.7 + 3.1) * 43758.5453) % 1
      const rank = nozzle % 2 === 0 ? 0.25 : 0.75
      const first = v
      for (let k = 0; k <= SEGMENTS; k++) {
        for (const across of [-1, 1]) {
          s[v] = along
          side[v] = n % 2 === 0 ? 1 : -1
          // 마디는 노즐 가까이에 촘촘하게 둔다(처음에 많이 휜다)
          ribbon[v * 2] = Math.pow(k / SEGMENTS, 1.25)
          ribbon[v * 2 + 1] = across
          seed[v * 2] = random
          seed[v * 2 + 1] = rank
          v++
        }
      }
      for (let k = 0; k < SEGMENTS; k++) {
        const a = first + k * 2
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3))
    g.setAttribute('aS', new BufferAttribute(s, 1))
    g.setAttribute('aSide', new BufferAttribute(side, 1))
    g.setAttribute('aRibbon', new BufferAttribute(ribbon, 2))
    g.setAttribute('aSeed', new BufferAttribute(seed, 2))
    g.setIndex(index)
    return g
  }, [])

  const sprayGeometry = useMemo(() => {
    // 노즐마다: 등 하나(0), 튀는 물 둘(1), 물안개 하나(2)
    const kinds = [0, 1, 1, 2]
    const count = NOZZLES * 2 * kinds.length
    const s = new Float32Array(count)
    const side = new Float32Array(count)
    const seed = new Float32Array(count * 2)
    const kind = new Float32Array(count)
    let v = 0
    for (let n = 0; n < NOZZLES * 2; n++) {
      const nozzle = n >> 1
      const random = Math.abs(Math.sin(n * 91.7 + 3.1) * 43758.5453) % 1
      kinds.forEach((k, j) => {
        s[v] = (nozzle + 0.5) / NOZZLES
        side[v] = n % 2 === 0 ? 1 : -1
        // 튀는 물 두 개는 서로 다른 수를 써서 엇갈린 때에, 조금 다른 자리에서 솟는다
        seed[v * 2] = j === 2 ? (random + 0.5) % 1 : random
        seed[v * 2 + 1] = nozzle % 2 === 0 ? 0.25 : 0.75
        kind[v] = k
        v++
      })
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3))
    g.setAttribute('aS', new BufferAttribute(s, 1))
    g.setAttribute('aSide', new BufferAttribute(side, 1))
    g.setAttribute('aSeed', new BufferAttribute(seed, 2))
    g.setAttribute('aKind', new BufferAttribute(kind, 1))
    return g
  }, [])

  const { jetMaterial, sprayMaterial } = useMemo(() => {
    // 두 재질이 같은 값을 함께 쓴다
    const shared = {
      uLine: { value: new Vector4(0, 0, 0, 1) },
      uGeom: { value: new Vector4(0, 1, 1, 0) },
      uWaterY: { value: 0 },
      uLevel: { value: 0 },
      uWave: { value: new Vector4() },
      uSway: { value: new Vector4() },
      uPitch: { value: new Vector4() },
      uBase: { value: new Vector2() },
      uShift: { value: 0 },
      uClip: { value: new Vector2(-1e9, 1e9) },
      uTime: { value: 0 },
      uShow: { value: 0 },
      uLight: { value: 1 },
      uShare: { value: 1 },
      uWaterColor: { value: new Color() },
      uFog: { value: new Vector2(80, 750) },
      uFountainHue: fountainUniforms.uFountainHue,
    }
    const common = {
      transparent: true,
      depthWrite: false,
      // 빛은 더하고, 물은 옅게 가린다: 색 = 내 색 + 뒤의 색 × (1 - 내 불투명도)
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      fog: false,
    } as const
    const jet = new ShaderMaterial({
      ...common,
      vertexShader: jetVertex,
      fragmentShader: jetFragment,
      side: DoubleSide,
      uniforms: { ...shared, uPixel: { value: 0.001 } },
    })
    const spray = new ShaderMaterial({
      ...common,
      vertexShader: sprayVertex,
      fragmentShader: sprayFragment,
      uniforms: { ...shared, uScale: { value: 500 } },
    })
    jet.visible = false
    spray.visible = false
    return { jetMaterial: jet, sprayMaterial: spray }
  }, [])

  useFrame((state) => {
    const { level, elapsed } = now()
    const light = fountainUniforms.uFountainGeom.value
    if (level <= 0.001) {
      jetMaterial.visible = false
      sprayMaterial.visible = false
      if (lightWater) light.w = 0
      return
    }
    const where = shape()
    const motion = fountainMotion(elapsed)
    const u = jetMaterial.uniforms
    ;(u.uLine.value as Vector4).set(where.origin[0], where.origin[1], where.dir[0], where.dir[1])
    ;(u.uGeom.value as Vector4).set(where.start, where.length, where.halfWidth, where.nozzleY)
    u.uWaterY.value = where.waterY
    u.uShift.value = where.shift ?? 0
    ;(u.uClip.value as Vector2).set(where.clip?.[0] ?? -1e9, where.clip?.[1] ?? 1e9)
    u.uLevel.value = level
    // 파도: (세기, 다리를 따라 촘촘한 정도, 지금까지 흘러간 양, 흘러가는 빠르기)
    ;(u.uWave.value as Vector4).set(motion.wave, FOUNTAIN_WAVES.wave.k, FOUNTAIN_WAVES.wave.omega * elapsed, FOUNTAIN_WAVES.wave.omega)
    ;(u.uSway.value as Vector4).set(motion.sway, FOUNTAIN_WAVES.sway.k, FOUNTAIN_WAVES.sway.omega * elapsed, FOUNTAIN_WAVES.sway.omega)
    ;(u.uPitch.value as Vector4).set(motion.pitchWave, FOUNTAIN_WAVES.pitch.k, FOUNTAIN_WAVES.pitch.omega * elapsed, FOUNTAIN_WAVES.pitch.omega)
    ;(u.uBase.value as Vector2).set(motion.power, motion.pitch)
    u.uTime.value = elapsed
    u.uShow.value = MathUtils.smoothstep(level, 0, 0.12)
    // 조명은 가로등처럼 어두워지면 켜진다. 낮에는 물만 흐른다.
    const lamp = MathUtils.clamp(env.lampLevel, 0, 1)
    u.uLight.value = lamp * (1 - MathUtils.clamp(env.snow, 0, 1) * 0.25)
    u.uShare.value = SHARE_BY_QUALITY[quality.getLevel()] ?? 1
    // 물 자체의 색: 하늘빛을 받은 흰 물. 밤에는 어둡다.
    ;(u.uWaterColor.value as Color).copy(env.look.horizon).lerp(env.look.light, 0.35).multiplyScalar((0.25 + 0.75 * (1 - lamp)) * 0.88)
    ;(u.uFog.value as Vector2).set(env.fogNear, env.fogFar)
    const hue = fountainUniforms.uFountainHue.value
    hue.set(motion.hueFreq, motion.huePhase, motion.saturation, 9 + 9 * motion.power)

    const camera = state.camera as PerspectiveCamera
    const half = Math.tan((camera.fov * Math.PI) / 360)
    const height = state.gl.domElement.height
    u.uPixel.value = (2 * half) / height
    sprayMaterial.uniforms.uScale.value = height / (2 * half)

    if (lightWater) {
      fountainUniforms.uFountainLine.value.set(where.origin[0], where.origin[1], where.dir[0], where.dir[1])
      light.set(where.start, where.length, where.halfWidth, level * lamp)
    }
    jetMaterial.visible = true
    sprayMaterial.visible = true
  })

  return (
    <>
      <mesh geometry={jetGeometry} material={jetMaterial} frustumCulled={false} renderOrder={5} />
      <points geometry={sprayGeometry} material={sprayMaterial} frustumCulled={false} renderOrder={5} />
    </>
  )
}
