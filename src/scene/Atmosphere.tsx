/**
 * 하늘, 해, 달, 별, 빛, 안개.
 * 매 프레임 월드 상태에서 지금 시각을 읽어, 그 시각에 맞는 모습으로 전부 맞춘다.
 */
import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Fog,
  MathUtils,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
  type DirectionalLight,
  type Group,
  type HemisphereLight,
  type Sprite,
} from 'three'
import { world } from '../world/worldState'
import { moonDirection, sunDirection } from './celestial'
import { createSkyLook, sampleSky } from './skyPalette'

/** 해, 달, 별을 그리는 거리 (카메라가 볼 수 있는 한계 2000보다 안쪽) */
const SKY_RADIUS = 900
/**
 * 빛 세기 보정값. three.js는 물리 기반으로 빛을 계산해서, 색표(skyPalette)에 적은
 * 세기 1이 '표면이 제 색으로 보이는 밝기'가 되려면 원주율만큼 곱해 줘야 한다.
 */
const LIGHT_SCALE = Math.PI
/** 그림자를 만드는 빛이 바라보는 중심점 */
const LIGHT_TARGET = new Vector3(0, 0, -10)

// ---------- 하늘 돔: 머리 위를 덮는 큰 구 ----------

const skyVertexShader = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    // 카메라가 움직여도 하늘은 항상 가장 먼 곳에 있도록 한다.
    vec4 pos = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
    gl_Position = pos.xyww;
  }
`

const skyFragmentShader = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uGlow;
  uniform float uGlowPower;
  uniform vec3 uSunDir;
  varying vec3 vDir;

  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;

    // 지평선에서 머리 위로 갈수록 색이 바뀐다. 지평선 아래는 안개색 그대로.
    float up = pow(clamp(h, 0.0, 1.0), 0.45);
    vec3 col = mix(uHorizon, uZenith, up);

    // 해 주변에 번지는 노을빛. 지평선 가까이에서 더 강하다.
    float toSun = max(dot(dir, normalize(uSunDir)), 0.0);
    float glow = pow(toSun, 5.0) * 0.55 + pow(toSun, 48.0) * 0.6;
    glow *= mix(1.0, 0.2, smoothstep(0.0, 0.6, max(h, 0.0)));
    col += uGlow * glow * uGlowPower;

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// ---------- 별 ----------

const starVertexShader = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vTwinkle;
  void main() {
    // 별마다 다른 박자로 느리게 반짝인다.
    vTwinkle = 0.65 + 0.35 * sin(uTime * (0.6 + aPhase * 0.9) + aPhase * 40.0);
    vec4 pos = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
    gl_Position = pos.xyww;
    gl_PointSize = aSize * uPixelRatio;
  }
`

const starFragmentShader = /* glsl */ `
  uniform float uOpacity;
  varying float vTwinkle;
  void main() {
    // 네모난 점을 둥글고 부드럽게 깎는다.
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.1, d);
    gl_FragColor = vec4(vec3(0.9, 0.93, 1.0), a * vTwinkle * uOpacity);
  }
`

function createStarGeometry(count: number): BufferGeometry {
  const positions = new Float32Array(count * 3)
  const sizes = new Float32Array(count)
  const phases = new Float32Array(count)
  // 매번 같은 별자리가 나오도록, 정해진 씨앗으로 난수를 만든다.
  let seed = 20241225
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  const v = new Vector3()
  for (let i = 0; i < count; i++) {
    // 지평선보다 조금 위쪽 하늘에만 뿌린다.
    const y = 0.06 + rand() * 0.94
    const r = Math.sqrt(1 - y * y)
    const a = rand() * Math.PI * 2
    v.set(Math.cos(a) * r, y, Math.sin(a) * r)
    positions.set([v.x, v.y, v.z], i * 3)
    sizes[i] = 1.2 + Math.pow(rand(), 3) * 2.6
    phases[i] = rand()
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('aSize', new BufferAttribute(sizes, 1))
  geometry.setAttribute('aPhase', new BufferAttribute(phases, 1))
  return geometry
}

// ---------- 해와 달에 쓰는 그림(코드로 직접 그린다) ----------

/** 가운데가 밝고 가장자리로 갈수록 사라지는 둥근 빛 번짐 */
function createGlowTexture(): CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,0.9)')
  g.addColorStop(0.25, 'rgba(255,255,255,0.35)')
  g.addColorStop(0.6, 'rgba(255,255,255,0.08)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** 가장자리만 살짝 부드러운 둥근 원판 (해) */
function createDiscTexture(): CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.8, 'rgba(255,255,255,1)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** 옅은 얼룩이 있는 보름달 */
function createMoonTexture(): CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const c = size / 2
  const edge = ctx.createRadialGradient(c, c, 0, c, c, c)
  edge.addColorStop(0, 'rgba(255,252,240,1)')
  edge.addColorStop(0.9, 'rgba(250,246,230,1)')
  edge.addColorStop(1, 'rgba(250,246,230,0)')
  ctx.fillStyle = edge
  ctx.fillRect(0, 0, size, size)
  // 달의 바다(어두운 얼룩) 몇 개
  ctx.fillStyle = 'rgba(190,196,215,0.35)'
  const spots: [number, number, number][] = [
    [0.38, 0.36, 0.14],
    [0.6, 0.3, 0.09],
    [0.55, 0.58, 0.16],
    [0.32, 0.62, 0.07],
    [0.7, 0.5, 0.06],
  ]
  for (const [x, y, r] of spots) {
    ctx.beginPath()
    ctx.arc(x * size, y * size, r * size, 0, Math.PI * 2)
    ctx.fill()
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

// ---------- 본체 ----------

export function Atmosphere() {
  const { scene, camera, gl } = useThree()

  const skyGroup = useRef<Group>(null)
  const sunCore = useRef<Sprite>(null)
  const sunGlow = useRef<Sprite>(null)
  const moonCore = useRef<Sprite>(null)
  const moonGlow = useRef<Sprite>(null)
  const keyLight = useRef<DirectionalLight>(null)
  const ambientLight = useRef<HemisphereLight>(null)

  const skyMaterial = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: skyVertexShader,
        fragmentShader: skyFragmentShader,
        uniforms: {
          uZenith: { value: new Color() },
          uHorizon: { value: new Color() },
          uGlow: { value: new Color() },
          uGlowPower: { value: 0 },
          uSunDir: { value: new Vector3(0, 1, 0) },
        },
        side: BackSide,
        depthWrite: false,
        fog: false,
      }),
    [],
  )

  const starGeometry = useMemo(() => createStarGeometry(1400), [])
  const starMaterial = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: starVertexShader,
        fragmentShader: starFragmentShader,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0 },
          uPixelRatio: { value: 1 },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        fog: false,
      }),
    [],
  )

  const glowTexture = useMemo(createGlowTexture, [])
  const discTexture = useMemo(createDiscTexture, [])
  const moonTexture = useMemo(createMoonTexture, [])

  // 매 프레임 새로 만들지 않도록 계산용 그릇을 미리 만들어 둔다.
  const scratch = useMemo(
    () => ({
      look: createSkyLook(),
      sunDir: new Vector3(),
      moonDir: new Vector3(),
      white: new Color('#ffffff'),
      fog: new Fog('#dde3ea', 80, 750),
    }),
    [],
  )

  useFrame((state) => {
    const t = world.getCycleSeconds()
    const { look, sunDir, moonDir, white, fog } = scratch
    sampleSky(t, look)
    sunDirection(t, sunDir)
    moonDirection(t, moonDir)

    // 하늘색
    const u = skyMaterial.uniforms
    u.uZenith.value.copy(look.zenith)
    u.uHorizon.value.copy(look.horizon)
    u.uGlow.value.copy(look.glow)
    u.uGlowPower.value = look.glowPower
    u.uSunDir.value.copy(sunDir)

    // 안개색은 지평선 색과 같게 해서, 먼 땅이 하늘로 자연스럽게 녹아들게 한다.
    if (scene.fog !== fog) scene.fog = fog
    fog.color.copy(look.horizon)

    // 별
    starMaterial.uniforms.uTime.value = state.clock.elapsedTime
    starMaterial.uniforms.uOpacity.value = look.stars
    starMaterial.uniforms.uPixelRatio.value = gl.getPixelRatio()

    // 하늘 전체는 카메라를 따라다닌다(아무리 걸어도 해와 달에 가까워지지 않게).
    skyGroup.current?.position.copy(camera.position)

    // 해: 지평선 아래로 내려가면 서서히 사라진다.
    const sunVisible = MathUtils.smoothstep(sunDir.y, -0.05, 0.03)
    if (sunCore.current && sunGlow.current) {
      sunCore.current.position.copy(sunDir).multiplyScalar(SKY_RADIUS)
      sunGlow.current.position.copy(sunCore.current.position)
      sunCore.current.material.color.copy(look.light).lerp(white, 0.45)
      sunCore.current.material.opacity = sunVisible
      sunGlow.current.material.color.copy(look.glow)
      sunGlow.current.material.opacity = sunVisible * (0.35 + 0.4 * look.glowPower)
      sunCore.current.visible = sunGlow.current.visible = sunVisible > 0.001
    }

    // 달
    const moonVisible = MathUtils.smoothstep(moonDir.y, -0.05, 0.03)
    if (moonCore.current && moonGlow.current) {
      moonCore.current.position.copy(moonDir).multiplyScalar(SKY_RADIUS)
      moonGlow.current.position.copy(moonCore.current.position)
      moonCore.current.material.opacity = moonVisible
      moonGlow.current.material.opacity = moonVisible * 0.5
      moonCore.current.visible = moonGlow.current.visible = moonVisible > 0.001
    }

    // 그림자를 만드는 빛: 해가 떠 있으면 해, 아니면 달의 방향에서 비춘다.
    // 지평선 근처에서는 세기가 0에 가까워서, 해에서 달로 넘어가는 순간이 눈에 띄지 않는다.
    if (keyLight.current) {
      const activeDir = sunDir.y >= moonDir.y ? sunDir : moonDir
      const height = MathUtils.smoothstep(activeDir.y, 0.0, 0.12)
      keyLight.current.position.copy(activeDir).multiplyScalar(220).add(LIGHT_TARGET)
      keyLight.current.target.position.copy(LIGHT_TARGET)
      keyLight.current.target.updateMatrixWorld()
      keyLight.current.color.copy(look.light)
      keyLight.current.intensity = look.lightIntensity * height * LIGHT_SCALE
    }

    // 사방에서 들어오는 은은한 빛
    if (ambientLight.current) {
      ambientLight.current.color.copy(look.ambient)
      // 눈 덮인 땅이 빛을 많이 되비추므로, 아래에서 올라오는 빛도 넉넉하게 준다.
      ambientLight.current.groundColor.copy(look.ambient).multiplyScalar(0.85)
      ambientLight.current.intensity = look.ambientIntensity * LIGHT_SCALE
    }
  })

  return (
    <>
      <group ref={skyGroup}>
        {/* 하늘 돔: 가장 먼저 그려서 나머지가 그 위에 그려지게 한다 */}
        <mesh material={skyMaterial} renderOrder={-1000} frustumCulled={false}>
          <sphereGeometry args={[1, 32, 16]} />
        </mesh>
        <points
          geometry={starGeometry}
          material={starMaterial}
          renderOrder={-999}
          frustumCulled={false}
        />

        {/* 해 */}
        <sprite ref={sunGlow} scale={[520, 520, 1]} renderOrder={-998}>
          <spriteMaterial
            map={glowTexture}
            transparent
            depthWrite={false}
            blending={AdditiveBlending}
            fog={false}
            toneMapped={false}
          />
        </sprite>
        <sprite ref={sunCore} scale={[64, 64, 1]} renderOrder={-997}>
          <spriteMaterial
            map={discTexture}
            transparent
            depthWrite={false}
            fog={false}
            toneMapped={false}
          />
        </sprite>

        {/* 달 */}
        <sprite ref={moonGlow} scale={[300, 300, 1]} renderOrder={-998}>
          <spriteMaterial
            map={glowTexture}
            color="#b9c8ff"
            transparent
            depthWrite={false}
            blending={AdditiveBlending}
            fog={false}
            toneMapped={false}
          />
        </sprite>
        <sprite ref={moonCore} scale={[58, 58, 1]} renderOrder={-997}>
          <spriteMaterial
            map={moonTexture}
            transparent
            depthWrite={false}
            fog={false}
            toneMapped={false}
          />
        </sprite>
      </group>

      <hemisphereLight ref={ambientLight} />
      {/* 실시간 그림자는 이 빛 하나만 만든다 */}
      <directionalLight
        ref={keyLight}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.05}
      >
        <orthographicCamera attach="shadow-camera" args={[-120, 120, 120, -120, 1, 600]} />
      </directionalLight>
    </>
  )
}
