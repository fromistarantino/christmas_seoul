/**
 * 장면의 재질에 공통으로 입히는 효과.
 * 기존 재질(MeshStandardMaterial)의 셰이더에 몇 줄을 끼워 넣는 방식이라, 재질의 다른 성질은 그대로 남는다.
 *
 *  - 눈: 위를 향한 면(지붕, 바닥, 담장 위)이 눈으로 하얗게 덮인다. 눈이 오면 두꺼워지고 그치면 줄어든다.
 *  - 따뜻한 빛: 가로등과 전구의 빛이 주변 표면에 묻는다(warmLight.ts의 빛 지도를 읽는다).
 *  - 눈 반짝임: 눈 표면에 작은 반짝임이 인다. 낮에는 햇빛에, 밤에는 가까운 조명에.
 *  - 창문 불빛: 밤에 건물 창문에 불이 켜진다. 켜진 비율은 시간대에 따라 달라진다.
 */
import { Color, type MeshStandardMaterial } from 'three'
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
  ...warmUniforms,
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
  defines.SPOT_COUNT = SPOT_COUNT
  material.defines = defines

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, snowUniforms)

    // 꼭짓점 셰이더: 세계 좌표를 조각 셰이더로 넘긴다.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSnowWorld;')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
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
        uniform float uSnowCover;
        uniform float uWindowsLit;
        uniform float uSparkle;
        uniform vec3 uSparkleColor;
        uniform sampler2D uWarmMap;
        uniform vec4 uWarmRect;
        uniform float uWarmLevel;
        uniform vec4 uSpotPos[SPOT_COUNT];
        uniform vec3 uSpotColor[SPOT_COUNT];
        uniform vec3 uFlash;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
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
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.93, 0.98), snowMask * 0.94);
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
          #ifdef SNOW_WINDOWS_GRID
            float windowShape = step(0.2, windowUv.x) * step(windowUv.x, 0.8) * step(0.25, windowUv.y) * step(windowUv.y, 0.8);
            totalEmissiveRadiance += windowColor * windowShape * smoothstep(2.0, 4.0, vSnowWorld.y) * windowPower;
          #else
            // 텍스처에서 어둡고 붉지 않은 부분을 유리창으로 본다.
            // 벽돌 줄눈 같은 가는 무늬가 반짝이지 않도록, 흐릿하게 뭉갠 그림에서 찾는다.
            #ifdef USE_MAP
              vec3 glassTexel = texture2D(map, vMapUv, 3.5).rgb;
            #else
              vec3 glassTexel = snowBase;
            #endif
            float glassLum = dot(glassTexel, vec3(0.299, 0.587, 0.114));
            float glass = smoothstep(0.2, 0.07, glassLum) * step(glassTexel.r, glassTexel.b + 0.03);
            totalEmissiveRadiance += windowColor * glass * windowPower * 1.5;
          #endif
        #endif`,
      )
  }
  material.needsUpdate = true
}
