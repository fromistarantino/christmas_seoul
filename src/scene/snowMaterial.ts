/**
 * 장면의 재질에 공통으로 입히는 효과.
 * 기존 재질(MeshStandardMaterial)의 셰이더에 몇 줄을 끼워 넣는 방식이라, 재질의 다른 성질은 그대로 남는다.
 *
 *  - 눈: 위를 향한 면(지붕, 바닥, 담장 위)이 눈으로 하얗게 덮인다. 눈이 오면 두꺼워지고 그치면 줄어든다.
 *  - 제설한 도로: 차도와 횡단보도는 눈을 치운 것처럼 바닥이 드러나고, 가장자리에 밀려난 눈이 군데군데 쌓인다(roadMap.ts의 도로 지도를 읽는다).
 *  - 따뜻한 빛: 가로등과 전구의 빛이 주변 표면에 묻는다(warmLight.ts의 빛 지도를 읽는다).
 *  - 눈 반짝임: 눈 표면에 작은 반짝임이 인다. 낮에는 햇빛에, 밤에는 가까운 조명에.
 *  - 창문 불빛: 밤에 건물 창문에 불이 켜진다. 켜진 비율은 시간대에 따라 달라진다.
 */
import { Color, Vector4, type DataArrayTexture, type MeshStandardMaterial } from 'three'
import { ACTIVE_MAP } from '../maps'
import { roadUniforms } from './roadMap'
import { SPOT_COUNT, warmUniforms } from './warmLight'

/** 모든 재질이 함께 쓰는 값. 매 프레임 한 번만 갱신하면 전부에 적용된다. */
export const snowUniforms = {
  /** 쌓인 눈의 양 (0~1) */
  uSnowCover: { value: 0.7 },
  /** 창문 중 불이 켜진 비율 (0~1) */
  uWindowsLit: { value: 0 },
  /** 눈 반짝임의 세기와 색 */
  uSparkle: { value: 0 },
  uSparkleColor: { value: new Color('#fff6e0') },
  /** 흐르는 시간(초). 창문 속의 작은 움직임에 쓴다 */
  uSceneTime: { value: 0 },
  /** 도시 모델에서 그리지 않을 상자 (minX, maxX, minZ, maxZ): 새로 놓은 계단이 강가의 난간을 지나는 틈 */
  uCutBox: { value: new Vector4(0, 0, 0, 0) },
  /** 1이면 밝고 푸른 그림(하늘이 비친 유리 벽)에도 창문 불빛을 켠다. 맵 묶음의 skyGlass가 정한다 */
  uSkyGlass: { value: ACTIVE_MAP.skyGlass ? 1 : 0 },
  ...warmUniforms,
  ...roadUniforms,
}

interface SceneShadingOptions {
  /** 눈이 쌓이는지. 캐릭터처럼 눈이 쌓이면 안 되는 것은 false */
  snow?: boolean
  /**
   * 밤의 창문 불빛을 그리는 방법
   *  'grid'  벽을 칸으로 나눠 칸마다 창문을 그린다 (텍스처가 없는 먼 건물용)
   *  'glass' 텍스처에서 어둡고 푸르스름한 부분(유리창)을 찾아 불을 켠다 (가까운 건물용)
   */
  windows?: 'grid' | 'glass'
  /** 따뜻한 빛을 받는 정도 (기본 1). 캐릭터는 조금 더 받게 해서 어둠 속에서 살아나게 한다 */
  warmth?: number
  /** 눈이 쌓이는 정도 (기본 1). 큰 트리처럼 눈에 하얗게 묻히면 안 되는 것은 줄인다 */
  snowAmount?: number
  /** 색의 진하기 (기본 1). 받은 소품의 원색이 도시 모델과 따로 놀지 않게 조금 낮춘다 */
  saturation?: number
  /** 가장자리에 도는 약한 빛 (기본 0). 캐릭터가 어두운 배경에서 떨어져 보이게 한다 */
  rim?: number
  /** uCutBox 상자 안은 그리지 않는다 (도시 모델용) */
  cut?: boolean
  /** 차도의 눈을 치우고 가장자리에 밀려난 눈을 그린다 (도시 모델용) */
  road?: boolean
  /**
   * 그림을 '그림 묶음'(층층이 쌓은 텍스처 배열)에서 읽는다. 여러 덩어리를 하나로 합친 재질에 쓴다(mergeLight.ts).
   * 꼭짓점마다 layerUv(그림의 자리 u, v와 몇 번째 층인지)가 적혀 있어야 한다.
   */
  mapLayers?: DataArrayTexture
}

/**
 * 재질에 장면 공통 효과를 입힌다.
 * (이름은 처음에 눈만 입히던 때의 것이다. 지금은 따뜻한 빛과 창문 불빛도 함께 맡는다)
 */
export function addSnow(material: MeshStandardMaterial, options: SceneShadingOptions = {}) {
  if (material.userData.snowReady) return
  material.userData.snowReady = true
  const defines: Record<string, unknown> = { ...material.defines }
  if (options.snow === false) defines.SCENE_NO_SNOW = ''
  if (options.windows === 'grid') defines.SNOW_WINDOWS_GRID = ''
  if (options.windows === 'glass') defines.SNOW_WINDOWS_GLASS = ''
  defines.SCENE_WARMTH = (options.warmth ?? 1).toFixed(3)
  if (options.snowAmount !== undefined) defines.SCENE_SNOW_AMOUNT = options.snowAmount.toFixed(3)
  if (options.saturation !== undefined) defines.SCENE_SATURATION = options.saturation.toFixed(3)
  if (options.rim) defines.SCENE_RIM = options.rim.toFixed(3)
  if (options.cut) defines.SCENE_CUT = ''
  if (options.road) defines.SCENE_ROAD = ''
  if (options.mapLayers) defines.SCENE_MAP_LAYERS = ''
  defines.SPOT_COUNT = SPOT_COUNT
  material.defines = defines

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, snowUniforms)
    if (options.mapLayers) shader.uniforms.uMapLayers = { value: options.mapLayers }

    // 꼭짓점 셰이더: 세계 좌표를 조각 셰이더로 넘긴다.
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vSnowWorld;
        #ifdef SCENE_MAP_LAYERS
          attribute vec3 layerUv;
          varying vec3 vLayerUv;
        #endif`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        #ifdef SCENE_MAP_LAYERS
          vLayerUv = layerUv;
        #endif
        #ifdef USE_INSTANCING
          vSnowWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vSnowWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vSnowWorld;
        #ifdef SCENE_MAP_LAYERS
          uniform sampler2DArray uMapLayers;
          varying vec3 vLayerUv;
        #endif
        uniform float uSnowCover;
        uniform float uWindowsLit;
        uniform float uSkyGlass;
        uniform float uSparkle;
        uniform vec3 uSparkleColor;
        uniform sampler2D uWarmMap;
        uniform vec4 uWarmRect;
        uniform float uWarmLevel;
        uniform vec4 uSpotPos[SPOT_COUNT];
        uniform vec3 uSpotColor[SPOT_COUNT];
        uniform vec3 uFlash;
        uniform float uSceneTime;
        uniform vec4 uCutBox;
        #ifdef SCENE_ROAD
          uniform sampler2D uRoadMap;
          uniform vec4 uRoadRect;
          uniform vec4 uRoadScale;
          // 자리마다 다른 값(0~1)이 부드럽게 이어지는 무늬. 눈이 남은 자리와 쌓인 자리를 고르는 데 쓴다.
          float roadHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float roadNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(roadHash(i), roadHash(i + vec2(1.0, 0.0)), f.x), mix(roadHash(i + vec2(0.0, 1.0)), roadHash(i + vec2(1.0, 1.0)), f.x), f.y);
          }
        #endif`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `#include <map_fragment>
        #ifdef SCENE_MAP_LAYERS
          // 합친 덩어리: 꼭짓점에 적힌 층의 그림을 읽는다.
          diffuseColor *= texture(uMapLayers, vLayerUv);
        #endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        #ifdef SCENE_CUT
          // 계단이 난간을 지나는 틈: 길 높이에서 2.5m 위까지의 난간을 지운다.
          if (vSnowWorld.x > uCutBox.x && vSnowWorld.x < uCutBox.y && vSnowWorld.z > uCutBox.z && vSnowWorld.z < uCutBox.w
              && vSnowWorld.y > 0.12 && vSnowWorld.y < 2.6) discard;
        #endif
        #ifdef SCENE_SATURATION
          diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))), diffuseColor.rgb, float(SCENE_SATURATION));
        #endif
        vec3 snowBase = diffuseColor.rgb;   // 눈이 덮이기 전의 제 색
        vec3 snowNormal = inverseTransformDirection(normal, viewMatrix);
        // 방향값이 깨진 꼭짓점이 섞여 있어도 화면 전체로 번지지 않게 막는다.
        if (!(dot(snowNormal, snowNormal) > 0.0)) snowNormal = vec3(0.0, 1.0, 0.0);

        // ---------- 눈 ----------
        #ifdef SCENE_NO_SNOW
          float snowMask = 0.0;
        #else
          // 자리마다 조금씩 다르게 쌓여서 경계가 자연스럽다.
          float snowPatchy = sin(vSnowWorld.x * 1.7) * sin(vSnowWorld.z * 1.3) * 0.07
            + sin(vSnowWorld.x * 7.1 + vSnowWorld.z * 5.3) * 0.035;
          float snowMask = smoothstep(0.62 - uSnowCover * 0.3, 0.92 - uSnowCover * 0.22, snowNormal.y + snowPatchy)
            * smoothstep(0.0, 0.2, uSnowCover);
          #ifdef SCENE_SNOW_AMOUNT
            snowMask *= float(SCENE_SNOW_AMOUNT);
          #endif
          vec3 snowColor = vec3(0.9, 0.93, 0.98);
          #ifdef SCENE_ROAD
            // ---------- 제설한 도로 ----------
            // 도로 지도에서 '차도 가장자리까지의 거리'와 '차도 바닥의 높이'를 읽는다.
            vec2 roadUv = (vSnowWorld.xz - uRoadRect.xy) * uRoadRect.zw;
            vec4 roadTexel = textureLod(uRoadMap, roadUv, 0.0);
            float roadIn = uRoadScale.w * step(0.0, roadUv.x) * step(roadUv.x, 1.0) * step(0.0, roadUv.y) * step(roadUv.y, 1.0);
            // 차도 바닥 높이 근처의 면만 다룬다(차 지붕, 육교, 다리 밑의 바닥은 그대로 둔다).
            float roadY = uRoadScale.y + roadTexel.g * uRoadScale.z;
            roadIn *= 1.0 - smoothstep(0.4, 0.75, abs(vSnowWorld.y - roadY));
            // 가장자리가 자로 그은 듯하지 않게 거리를 조금 흔든다. (+ 차도 안쪽, - 바깥쪽, m)
            float roadWobble = (roadNoise(vSnowWorld.xz * 0.9) - 0.5) * 0.5 + (roadNoise(vSnowWorld.xz * 2.9 + 3.0) - 0.5) * 0.14;
            float roadDist = (roadTexel.r * 255.0 - 128.0) / 127.0 * uRoadScale.x + roadWobble;

            // 1) 차도 안: 눈을 걷어 낸다. 얇게 남은 눈이 군데군데 얼룩처럼 보이고, 눈이 내리는 동안에는 조금 더 남는다.
            float roadClear = smoothstep(0.0, 0.4, roadDist) * roadIn;
            float roadLeft = smoothstep(0.42, 0.85, roadNoise(vSnowWorld.xz * 0.27) * 0.65 + roadNoise(vSnowWorld.xz * 0.71 + 5.0) * 0.35);
            roadLeft = (0.03 + 0.2 * roadLeft) * (0.55 + 0.75 * uSnowCover);
            snowMask *= mix(1.0, roadLeft, roadClear);
            // 눈 녹은 물에 젖은 아스팔트: 조금 어둡고 덜 거칠다.
            diffuseColor.rgb *= 1.0 - 0.2 * roadClear;
            roughnessFactor = mix(roughnessFactor, 0.72, roadClear * 0.6);

            // 2) 차도 바깥 0~1.5m: 밀려난 눈. 몇 미터씩 이어지다 끊기고, 띠의 가운데가 가장 높다.
            float bankT = clamp(-roadDist / 1.5, 0.0, 1.0);
            float bankHere = smoothstep(0.36, 0.6, roadNoise(vSnowWorld.xz * 0.23 + 17.0));
            float bank = sin(bankT * 3.1416) * bankHere * step(roadDist, 0.0) * roadIn * smoothstep(0.35, 0.7, snowNormal.y);
            if (bank > 0.002) {
              // 옆 칸과의 거리 차이로 '차도 쪽 방향'을 알아내, 눈 더미의 비탈이 빛을 다르게 받게 한다(실제로 솟지는 않는다).
              float bankGx = textureLod(uRoadMap, roadUv + vec2(uRoadRect.z, 0.0), 0.0).r - roadTexel.r;
              float bankGz = textureLod(uRoadMap, roadUv + vec2(0.0, uRoadRect.w), 0.0).r - roadTexel.r;
              vec2 bankDir = vec2(bankGx, bankGz) / max(length(vec2(bankGx, bankGz)), 1e-4);
              // (비탈을 너무 세우면 밤에 빛을 등진 쪽이 검은 줄로 보여서 완만하게 둔다)
              float bankSlope = cos(bankT * 3.1416) * smoothstep(0.0, 0.35, bank) * 0.5;
              vec3 bankNormal = normalize(vec3(bankDir.x * bankSlope, 1.0, bankDir.y * bankSlope) + vec3(roadNoise(vSnowWorld.xz * 2.3) - 0.5, 0.0, roadNoise(vSnowWorld.zx * 2.3) - 0.5) * 0.25);
              normal = normalize(mix(normal, (viewMatrix * vec4(bankNormal, 0.0)).xyz, smoothstep(0.0, 0.3, bank)));
              snowNormal = inverseTransformDirection(normal, viewMatrix);
            }
            // 밀려난 눈은 내린 눈이 줄어든 뒤에도 남는다.
            float bankMask = smoothstep(0.08, 0.45, bank) * (0.72 + 0.28 * smoothstep(0.0, 0.3, uSnowCover));
            snowMask = max(snowMask, bankMask);
            // 차도 끝에 닿은 눈은 흙탕물이 튀어 잿빛이다.
            float roadSlush = (1.0 - smoothstep(0.0, 0.32, abs(roadDist + 0.05))) * roadIn;
            snowColor = mix(snowColor, vec3(0.66, 0.67, 0.7), roadSlush * 0.55);
            // 더미의 볼록한 느낌: 가운데가 조금 더 밝고 발치가 조금 어둡다.
            snowColor *= 1.0 + (bank - 0.35) * 0.1 * bankMask;
          #endif
          diffuseColor.rgb = mix(diffuseColor.rgb, snowColor, snowMask * 0.94);
          roughnessFactor = mix(roughnessFactor, 1.0, snowMask);
          totalEmissiveRadiance *= 1.0 - snowMask * 0.85;
        #endif

        // ---------- 따뜻한 빛 ----------
        // 1) 빛 지도: 내 자리(위에서 본 좌표)에 가로등 빛이 얼마나 오는지 읽는다.
        vec2 warmUv = (vSnowWorld.xz - uWarmRect.xy) * uWarmRect.z;
        vec3 warmHere = texture2D(uWarmMap, warmUv).rgb;
        // 옆 화소와의 차이로 '빛이 오는 방향'을 알아내, 빛을 마주 보는 벽이 더 밝게 한다.
        float warmStep = uWarmRect.w * 2.0;
        float warmGx = dot(texture2D(uWarmMap, warmUv + vec2(warmStep, 0.0)).rgb, vec3(0.333)) - dot(warmHere, vec3(0.333));
        float warmGz = dot(texture2D(uWarmMap, warmUv + vec2(0.0, warmStep)).rgb, vec3(0.333)) - dot(warmHere, vec3(0.333));
        vec2 warmDir = vec2(warmGx, warmGz);
        float warmFacing = 0.62 + 0.38 * clamp(dot(snowNormal.xz, warmDir / max(length(warmDir), 1e-4)) * 1.6, -1.0, 1.0);
        warmFacing = mix(warmFacing, 1.0, clamp(snowNormal.y, 0.0, 1.0));
        // 가로등 빛은 높이 올라갈수록 약해진다(지붕까지 물들이지 않는다).
        float warmHeight = 1.0 - smoothstep(2.5, 12.0, vSnowWorld.y);
        vec3 warmLight = warmHere * warmFacing * warmHeight * uWarmLevel * 1.5;

        // 2) 따로 계산하는 빛: 큰 트리, 모닥불처럼 밝기가 바뀌는 몇 개
        for (int i = 0; i < SPOT_COUNT; i++) {
          vec3 toSpot = uSpotPos[i].xyz - vSnowWorld;
          float spotDist = length(toSpot);
          float spotFall = max(1.0 - spotDist / uSpotPos[i].w, 0.0);
          float spotFacing = 0.45 + 0.55 * max(dot(snowNormal, toSpot / max(spotDist, 1e-3)), 0.0);
          warmLight += uSpotColor[i] * spotFall * spotFall * spotFacing;
        }
        warmLight += uFlash;
        // 표면의 제 색에 빛을 곱해 더한다(빛을 받은 것과 같은 결과).
        totalEmissiveRadiance += diffuseColor.rgb * warmLight * float(SCENE_WARMTH);
        #ifdef SCENE_RIM
          // 가장자리 빛: 보는 방향과 비스듬한 면에 주변 조명색이 아주 약하게 돈다.
          float rimEdge = pow(1.0 - max(dot(normalize(vViewPosition), normal), 0.0), 3.0);
          totalEmissiveRadiance += (vec3(0.16, 0.19, 0.3) * uWarmLevel + warmLight * 0.6) * rimEdge * float(SCENE_RIM);
        #endif

        // ---------- 눈 반짝임 ----------
        #ifndef SCENE_NO_SNOW
          // 눈 표면을 4cm 칸으로 나눠 아주 일부만 반짝이게 한다. 걸으면 반짝이는 자리가 바뀐다.
          float sparkleDist = length(vViewPosition);
          vec2 sparkleCell = floor(vSnowWorld.xz * 24.0);
          float sparkleRand = fract(sin(dot(sparkleCell, vec2(127.1, 311.7))) * 43758.5453);
          float sparkle = step(0.9915, sparkleRand) * snowMask * (1.0 - smoothstep(5.0, 26.0, sparkleDist))
            * (0.5 + 0.5 * sin(sparkleRand * 600.0 + dot(cameraPosition.xz, vec2(1.3, 1.7)) * 2.2));
          totalEmissiveRadiance += (uSparkleColor * uSparkle + warmLight * 2.5) * sparkle;
        #endif

        // ---------- 창문 불빛 ----------
        #if defined(SNOW_WINDOWS_GRID) || defined(SNOW_WINDOWS_GLASS)
          // 벽을 가로 2.8m, 세로 3.2m 칸으로 나누고, 칸마다 불을 켤지 말지 정한다.
          // 켜진 비율(uWindowsLit)이 오르면 칸이 하나씩 차례로 켜진다.
          float wall = 1.0 - smoothstep(0.2, 0.5, abs(snowNormal.y));
          vec2 wallDir = normalize(snowNormal.xz + vec2(1e-5));
          float along = dot(vSnowWorld.xz, vec2(-wallDir.y, wallDir.x));
          vec2 windowCell = vec2(floor(along / 2.8), floor(vSnowWorld.y / 3.2));
          vec2 windowUv = vec2(fract(along / 2.8), fract(vSnowWorld.y / 3.2));
          float windowRand = fract(sin(dot(windowCell, vec2(12.9898, 78.233))) * 43758.5453);
          float windowOn = smoothstep(windowRand - 0.02, windowRand + 0.02, uWindowsLit);
          vec3 windowColor = mix(vec3(1.0, 0.66, 0.36), vec3(1.0, 0.84, 0.62), fract(windowRand * 7.0));
          float windowPower = wall * windowOn * (0.5 + 0.7 * fract(windowRand * 13.0));

          // 가까운 창 몇 개에는 사는 사람의 기척을 넣는다: 지나가는 그림자, 작은 트리의 불빛.
          float lifeKind = fract(windowRand * 31.7);
          float lifeNear = 1.0 - smoothstep(35.0, 75.0, length(vViewPosition));
          float lifeShade = 0.0;
          vec3 lifeGlow = vec3(0.0);
          if (lifeNear > 0.0 && lifeKind < 0.3) {
            if (lifeKind < 0.15) {
              // 창 안쪽을 천천히 오가는 사람의 그림자 (창 밖으로 나가 있는 시간도 있다)
              float walkX = 0.5 + 0.85 * sin(uSceneTime * (0.1 + lifeKind) + windowRand * 40.0);
              float body = smoothstep(0.13, 0.08, abs(windowUv.x - walkX)) * step(windowUv.y, 0.6);
              float headShape = smoothstep(0.085, 0.06, length((windowUv - vec2(walkX, 0.66)) * vec2(1.0, 1.15)));
              lifeShade = max(body, headShape) * 0.7 * lifeNear;
            } else {
              // 창가에 세워 둔 작은 트리: 세모 안에 색색의 점이 숨 쉬듯 밝아졌다 어두워진다
              vec2 treeUv = (windowUv - vec2(0.3 + 0.4 * fract(windowRand * 5.3), 0.27)) / vec2(0.2, 0.34);
              float inTree = step(abs(treeUv.x), 1.0 - treeUv.y) * step(0.0, treeUv.y);
              vec2 dotGrid = treeUv * vec2(3.0, 6.0);
              float dotRand = fract(sin(dot(floor(dotGrid) + windowCell, vec2(41.3, 17.7))) * 9731.3);
              float dotShape = smoothstep(0.42, 0.15, length(fract(dotGrid) - 0.5)) * step(0.35, dotRand);
              vec3 dotColor = dotRand < 0.6 ? vec3(1.0, 0.25, 0.18) : dotRand < 0.75 ? vec3(0.3, 0.9, 0.4) : dotRand < 0.9 ? vec3(1.0, 0.75, 0.25) : vec3(0.4, 0.6, 1.0);
              float dotBreath = 0.55 + 0.45 * sin(uSceneTime * 1.1 + dotRand * 20.0);
              lifeGlow = dotColor * inTree * dotShape * dotBreath * 2.2 * lifeNear * windowOn * wall;
            }
          }
          #ifdef SNOW_WINDOWS_GRID
            float windowShape = step(0.2, windowUv.x) * step(windowUv.x, 0.8) * step(0.25, windowUv.y) * step(windowUv.y, 0.8);
            float windowHigh = smoothstep(2.0, 4.0, vSnowWorld.y);
            totalEmissiveRadiance += (windowColor * windowPower * (1.0 - lifeShade) + lifeGlow) * windowShape * windowHigh;
          #else
            // 텍스처에서 어둡고 붉지 않은 부분을 유리창으로 본다.
            // 벽돌 줄눈 같은 가는 무늬가 반짝이지 않도록, 흐릿하게 뭉갠 그림에서 찾는다.
            #ifdef USE_MAP
              vec3 glassTexel = texture2D(map, vMapUv, 3.5).rgb;
            #elif defined(SCENE_MAP_LAYERS)
              vec3 glassTexel = texture(uMapLayers, vLayerUv, 3.5).rgb;
            #else
              vec3 glassTexel = snowBase;
            #endif
            float glassLum = dot(glassTexel, vec3(0.299, 0.587, 0.114));
            float glass = smoothstep(0.2, 0.07, glassLum) * step(glassTexel.r, glassTexel.b + 0.03);
            // 하늘이 비친 유리 벽(밝고 푸른 그림): 칸칸이 켜지 않고, 층마다 밝기가 조금씩 다른 은은한 빛을 낸다.
            // (둥글게 휜 벽에서는 칸이 비스듬한 줄무늬로 보여서 칸을 쓰지 않는다) 이런 벽이 있는 맵에서만 켠다.
            float skyGlass = smoothstep(0.06, 0.16, glassTexel.b - glassTexel.r) * uSkyGlass;
            float floorRand = fract(sin(floor(vSnowWorld.y / 3.2) * 91.7) * 43758.5453);
            float floorEdge = smoothstep(0.0, 0.08, fract(vSnowWorld.y / 3.2)) * smoothstep(1.0, 0.92, fract(vSnowWorld.y / 3.2));
            vec3 skyGlow = mix(vec3(1.0, 0.7, 0.4), vec3(1.0, 0.86, 0.66), floorRand) * (0.22 + 0.3 * floorRand) * (0.6 + 0.4 * floorEdge);
            totalEmissiveRadiance += skyGlow * skyGlass * wall * min(uWindowsLit * 2.5, 1.0);
            totalEmissiveRadiance += (windowColor * windowPower * 1.5 * (1.0 - lifeShade) + lifeGlow) * glass;
          #endif
        #endif`,
      )
  }
  material.needsUpdate = true
}
