/**
 * 눈이 쌓이는 재질.
 * 기존 재질의 셰이더에 몇 줄을 끼워 넣어, 위를 향한 면(지붕, 바닥, 담장 위)이 눈으로 하얗게 덮이게 한다.
 * 쌓인 정도는 월드 상태의 '쌓인 눈' 값을 따라가서, 눈이 오면 서서히 두꺼워지고 그치면 줄어든다.
 *
 * 먼 건물에는 밤에 창문 불빛이 켜지는 효과도 같은 방법으로 넣는다.
 */
import type { MeshStandardMaterial } from 'three'

/** 모든 눈 재질이 함께 쓰는 값. 매 프레임 한 번만 갱신하면 전부에 적용된다. */
export const snowUniforms = {
  uSnowCover: { value: 0.7 },
  uLampLevel: { value: 0 },
}

interface SnowOptions {
  /**
   * 밤의 창문 불빛을 그리는 방법
   *  'grid'  벽을 칸으로 나눠 칸마다 창문을 그린다 (텍스처가 없는 먼 건물용)
   *  'glass' 텍스처에서 어둡고 푸르스름한 부분(유리창)을 찾아 불을 켠다 (가까운 건물용)
   */
  windows?: 'grid' | 'glass'
  /** 밤에 가로등 빛을 받은 것처럼 제 색으로 은은하게 빛나는 정도 (0이면 안 빛남) */
  streetGlow?: number
}

export function addSnow(material: MeshStandardMaterial, options: SnowOptions = {}) {
  if (material.userData.snowReady) return
  material.userData.snowReady = true
  const defines: Record<string, unknown> = { ...material.defines }
  if (options.windows === 'grid') defines.SNOW_WINDOWS_GRID = ''
  if (options.windows === 'glass') defines.SNOW_WINDOWS_GLASS = ''
  if (options.streetGlow) defines.SNOW_STREET_GLOW = options.streetGlow.toFixed(3)
  material.defines = defines

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnowCover = snowUniforms.uSnowCover
    shader.uniforms.uLampLevel = snowUniforms.uLampLevel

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

    // 조각 셰이더: 위를 향한 면일수록, 쌓인 눈이 많을수록 흰색을 섞는다.
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vSnowWorld;\nuniform float uSnowCover;\nuniform float uLampLevel;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        vec3 snowBase = diffuseColor.rgb;   // 눈이 덮이기 전의 제 색
        vec3 snowNormal = inverseTransformDirection(normal, viewMatrix);
        // 방향값이 깨진 꼭짓점이 섞여 있어도 화면 전체로 번지지 않게 막는다.
        if (!(dot(snowNormal, snowNormal) > 0.0)) snowNormal = vec3(0.0, 1.0, 0.0);
        // 자리마다 조금씩 다르게 쌓여서 경계가 자연스럽다.
        float snowPatchy = sin(vSnowWorld.x * 1.7) * sin(vSnowWorld.z * 1.3) * 0.07
          + sin(vSnowWorld.x * 7.1 + vSnowWorld.z * 5.3) * 0.035;
        float snowMask = smoothstep(0.62 - uSnowCover * 0.3, 0.92 - uSnowCover * 0.22, snowNormal.y + snowPatchy)
          * smoothstep(0.0, 0.2, uSnowCover);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.93, 0.98), snowMask * 0.94);
        roughnessFactor = mix(roughnessFactor, 1.0, snowMask);
        totalEmissiveRadiance *= 1.0 - snowMask * 0.85;

        #ifdef SNOW_STREET_GLOW
          // 가로등과 전구의 빛이 주변에 번진 느낌: 밤에 제 색이 따뜻하게 살짝 떠오른다.
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.8, 0.6) * uLampLevel * SNOW_STREET_GLOW;
        #endif

        #if defined(SNOW_WINDOWS_GRID) || defined(SNOW_WINDOWS_GLASS)
          // 벽을 가로 2.8m, 세로 3.2m 칸으로 나누고, 칸마다 불을 켤지 말지 정한다.
          float wall = 1.0 - smoothstep(0.2, 0.5, abs(snowNormal.y));
          vec2 wallDir = normalize(snowNormal.xz + vec2(1e-5));
          float along = dot(vSnowWorld.xz, vec2(-wallDir.y, wallDir.x));
          vec2 windowCell = vec2(floor(along / 2.8), floor(vSnowWorld.y / 3.2));
          vec2 windowUv = vec2(fract(along / 2.8), fract(vSnowWorld.y / 3.2));
          float windowRand = fract(sin(dot(windowCell, vec2(12.9898, 78.233))) * 43758.5453);
          vec3 windowColor = mix(vec3(1.0, 0.7, 0.4), vec3(1.0, 0.87, 0.68), fract(windowRand * 7.0));
          float windowPower = wall * uLampLevel * (0.45 + 0.7 * fract(windowRand * 13.0));
          #ifdef SNOW_WINDOWS_GRID
            // 칸마다 창문 하나를 그리고 열에 여섯은 불을 켠다.
            float windowShape = step(0.2, windowUv.x) * step(windowUv.x, 0.8) * step(0.25, windowUv.y) * step(windowUv.y, 0.8);
            totalEmissiveRadiance += windowColor * step(0.4, windowRand) * windowShape
              * smoothstep(2.0, 4.0, vSnowWorld.y) * windowPower;
          #else
            // 텍스처에서 어둡고 붉지 않은 부분을 유리창으로 보고, 열에 일곱 칸은 불을 켠다.
            // 벽돌 줄눈 같은 가는 무늬가 반짝이지 않도록, 흐릿하게 뭉갠 그림에서 찾는다.
            #ifdef USE_MAP
              vec3 glassTexel = texture2D(map, vMapUv, 3.5).rgb;
            #else
              vec3 glassTexel = snowBase;
            #endif
            float glassLum = dot(glassTexel, vec3(0.299, 0.587, 0.114));
            float glass = smoothstep(0.2, 0.07, glassLum) * step(glassTexel.r, glassTexel.b + 0.03);
            totalEmissiveRadiance += windowColor * step(0.3, windowRand) * glass * windowPower * 1.3;
          #endif
        #endif`,
      )
  }
  material.needsUpdate = true
}
