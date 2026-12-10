/**
 * 청계천의 물.
 *
 * 에셋의 물은 반투명 재질이라 변환할 때 빠졌고, 그 자리에 눈 덮인 바닥만 보였다.
 * 그래서 물 높이에 넓은 판 하나를 깔고, 그 위에 어두운 물과 잔물결, 불빛의 반사를 그린다.
 * 판은 맵의 땅 전체 밑에 깔려 있지만, 땅과 물가의 단이 판보다 높아서 물이 있는 자리만 보인다.
 * (물길이 굽어 있어도, 맵이 바뀌어도 판의 모양을 따로 맞출 필요가 없다)
 *
 * 불빛의 반사는 실제 반사가 아니라 흉내다(가볍다):
 *  - 가로등과 가게 불빛: 따뜻한 빛 지도(warmLight.ts)를 '보는 방향의 건너편'으로 몇 번 건너뛰며 읽어,
 *    건너편의 빛이 내 쪽으로 길게 늘어져 보이게 한다.
 *  - 모닥불, 트리, 해와 달: 잔물결에 흔들리는 반짝임(정반사)으로 그린다.
 *  - 무지개분수: 물줄기가 떨어지는 띠가 조명의 색으로 물들고, 그 빛이 바깥으로 길게 늘어진다(fountainLight.ts).
 */
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, ShaderMaterial, UniformsLib, UniformsUtils, Vector3 } from 'three'
import { ACTIVE_MAP } from '../../maps'
import { env } from '../env'
import { FOUNTAIN_COLOR_GLSL, fountainUniforms } from '../fountainLight'
import { walkMeta } from '../../world/walkArea'
import { SPOT_COUNT, warmUniforms, BURST_COUNT } from '../warmLight'

/** 물의 높이(m). 맵 묶음에 적혀 있다(첫 맵은 에셋의 물 높이 -6.9보다 살짝 위, 물가의 아랫단 -6.5보다 아래). 물이 없는 맵은 null */
const WATER_Y = ACTIVE_MAP.waterHeight
/** 판을 땅의 네모보다 이만큼(m) 더 넓게 깐다(물길이 맵 끝에서 뚝 끊겨 보이지 않게) */
const MARGIN = 60

const vertexShader = /* glsl */ `
  varying vec3 vWorld;
  #include <fog_pars_vertex>
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`

const fragmentShader = /* glsl */ `
  varying vec3 vWorld;
  uniform sampler2D uWarmMap;
  uniform vec4 uWarmRect;
  uniform float uWarmLevel;
  uniform vec4 uSpotPos[SPOT_COUNT];
  uniform vec3 uSpotColor[SPOT_COUNT];
  uniform vec3 uFlash;
  uniform vec3 uBurstPos[BURST_COUNT];
  uniform vec3 uBurstColor[BURST_COUNT];
  uniform vec3 uSky;
  uniform vec3 uDeep;
  uniform vec3 uOrbDir;
  uniform vec3 uOrbColor;
  uniform float uTime;
  uniform vec4 uFountainLine;
  uniform vec4 uFountainGeom;
  ${FOUNTAIN_COLOR_GLSL}
  #include <common>
  #include <fog_pars_fragment>

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  // 부드럽게 이어지는 잡음 (0~1)
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }

  void main() {
    vec3 toCamera = cameraPosition - vWorld;
    float distance = length(toCamera);
    vec3 view = toCamera / distance;
    vec2 p = vWorld.xz;

    // 잔물결: 물은 서쪽에서 동쪽(+x)으로 천천히 흐른다. 큰 물결과 잔 물결을 겹친다.
    vec2 flow = vec2(uTime * 0.45, 0.0);
    vec2 ripple = vec2(
      noise(p * vec2(0.8, 2.1) - flow) - 0.5,
      noise(p * vec2(1.1, 2.4) - flow * 0.8 + 7.3) - 0.5
    ) + 0.5 * vec2(
      noise(p * vec2(2.9, 6.3) - flow * 2.0 + 3.1) - 0.5,
      noise(p * vec2(3.4, 5.6) - flow * 1.6 + 11.7) - 0.5
    );
    // 멀리서는 물결이 뭉개져 잔잔해 보인다(자글거림을 막는다).
    float calm = 1.0 - smoothstep(30.0, 110.0, distance) * 0.7;
    vec3 normal = normalize(vec3(ripple.x * 0.55 * calm, 1.0, ripple.y * 0.55 * calm));

    // 비스듬히 볼수록 하늘이 많이 비치고, 내려다볼수록 어두운 물속이 보인다.
    float facing = max(dot(view, normal), 0.0);
    float fresnel = 0.06 + 0.94 * pow(1.0 - facing, 4.0);
    vec3 color = mix(uDeep, uSky, fresnel * 0.85);

    // 가로등과 가게 불빛의 반사: 건너편의 빛이 내 쪽으로 길게 늘어진다.
    vec2 away = -view.xz / max(length(view.xz), 1e-4);
    vec3 lamps = vec3(0.0);
    for (int k = 0; k < 5; k++) {
      float reach = 2.5 + float(k) * 4.0;
      vec2 q = p + away * reach + ripple * (1.2 + reach * 0.3);
      lamps += texture2D(uWarmMap, (q - uWarmRect.xy) * uWarmRect.z).rgb * (1.0 - float(k) * 0.14);
    }
    // 물결의 마루에서만 밝게 비쳐서 빛이 잘게 부서져 보인다.
    float crest = 0.2 + 1.5 * pow(smoothstep(-0.25, 0.55, ripple.x + ripple.y), 2.0);
    color += lamps * 0.34 * uWarmLevel * crest * (0.3 + 0.7 * fresnel);

    // 모닥불과 트리의 반짝임
    vec3 mirror = reflect(-view, normal);
    for (int i = 0; i < SPOT_COUNT; i++) {
      vec3 toSpot = uSpotPos[i].xyz - vWorld;
      float spotDistance = length(toSpot);
      float fall = max(1.0 - spotDistance / (uSpotPos[i].w * 3.0), 0.0);
      float shine = pow(max(dot(mirror, toSpot / max(spotDistance, 1e-3)), 0.0), 24.0);
      color += uSpotColor[i] * shine * fall * 1.6;
    }
    // 해와 달의 윤슬
    float glint = pow(max(dot(mirror, uOrbDir), 0.0), 90.0);
    color += uOrbColor * glint;
    // 불꽃놀이: 물 전체가 은은하게 물들고, 터진 불꽃이 물결에 길게 부서져 비친다.
    color += uFlash * (0.25 + 0.75 * fresnel);
    for (int i = 0; i < BURST_COUNT; i++) {
      vec3 toBurst = normalize(uBurstPos[i] - vWorld);
      float shine = pow(max(dot(mirror, toBurst), 0.0), 55.0);
      color += uBurstColor[i] * shine * (0.35 + 0.65 * fresnel);
    }
    // 무지개분수: 물줄기가 떨어지는 띠가 조명의 색으로 물들고, 그 빛이 물결에 부서지며 바깥으로 늘어진다.
    if (uFountainGeom.w > 0.001) {
      vec2 rel = p + ripple * 5.0 - uFountainLine.xy;
      float s = dot(rel, uFountainLine.zw) - uFountainGeom.x;
      float off = dot(rel, vec2(-uFountainLine.w, uFountainLine.z));
      float inRange = smoothstep(-20.0, 4.0, s) * (1.0 - smoothstep(uFountainGeom.y - 4.0, uFountainGeom.y + 20.0, s));
      // 다리의 가장자리에서 바깥으로 잰 거리와, 물줄기가 닿는 거리
      float outward = abs(off) - uFountainGeom.z;
      float land = uFountainHue.w;
      float band = exp(-pow((outward - land) / (land * 0.45), 2.0));
      float tail = exp(-max(outward - land, 0.0) / 30.0) * smoothstep(0.0, land, outward);
      color += fountainColor(clamp(s, 0.0, uFountainGeom.y)) * uFountainGeom.w * inRange * (band * 0.5 + tail * 0.3 * crest) * (0.4 + 0.6 * fresnel);
    }

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

export function Water() {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        defines: { SPOT_COUNT, BURST_COUNT },
        fog: true,
        uniforms: {
          ...UniformsUtils.clone(UniformsLib.fog),
          // 빛 지도와 따로 계산하는 빛은 다른 재질과 같은 값을 함께 쓴다.
          uWarmMap: warmUniforms.uWarmMap,
          uWarmRect: warmUniforms.uWarmRect,
          uWarmLevel: warmUniforms.uWarmLevel,
          uSpotPos: warmUniforms.uSpotPos,
          uSpotColor: warmUniforms.uSpotColor,
          uFlash: warmUniforms.uFlash,
          uBurstPos: warmUniforms.uBurstPos,
          uBurstColor: warmUniforms.uBurstColor,
          uFountainLine: fountainUniforms.uFountainLine,
          uFountainGeom: fountainUniforms.uFountainGeom,
          uFountainHue: fountainUniforms.uFountainHue,
          uSky: { value: new Color() },
          uDeep: { value: new Color() },
          uOrbDir: { value: new Vector3(0, 1, 0) },
          uOrbColor: { value: new Color() },
          uTime: { value: 0 },
        },
      }),
    [],
  )

  useFrame((state) => {
    const u = material.uniforms
    u.uTime.value = state.clock.elapsedTime % 3600
    // 물에 비치는 하늘: 지평선 쪽의 색. 물속은 그보다 훨씬 어둡고 푸르다.
    u.uSky.value.copy(env.look.horizon).lerp(env.look.zenith, 0.35)
    u.uDeep.value.copy(env.look.zenith).multiplyScalar(0.16)
    u.uDeep.value.b += 0.012
    u.uDeep.value.g += 0.008
    // 해가 떠 있으면 해, 아니면 달이 물에 비친다. 눈이 펑펑 오는 흐린 날에는 약해진다.
    const sunUp = env.sunDir.y > 0.02
    u.uOrbDir.value.copy(sunUp ? env.sunDir : env.moonDir)
    const strength = (sunUp ? 0.9 : 0.5) * env.look.lightIntensity * (1 - env.snow * 0.7)
    u.uOrbColor.value.copy(env.look.light).multiplyScalar(Math.max(strength, 0))
  })

  const [west, east, north, south] = walkMeta.outer
  if (WATER_Y === null) return null
  return (
    <mesh position={[(west + east) / 2, WATER_Y, (north + south) / 2]} rotation-x={-Math.PI / 2} material={material}>
      <planeGeometry args={[east - west + MARGIN * 2, south - north + MARGIN * 2]} />
    </mesh>
  )
}
