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
  /** 벽면에 밤의 창문 불빛을 그릴지 (먼 건물용) */
  windows?: boolean
}

export function addSnow(material: MeshStandardMaterial, options: SnowOptions = {}) {
  if (material.userData.snowReady) return
  material.userData.snowReady = true
  if (options.windows) material.defines = { ...material.defines, SNOW_WINDOWS: '' }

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

        #ifdef SNOW_WINDOWS
          // 벽을 가로 2.8m, 세로 3.2m 칸으로 나눠 칸마다 창문 하나를 그리고, 일부만 불을 켠다.
          float wall = 1.0 - smoothstep(0.2, 0.5, abs(snowNormal.y));
          vec2 wallDir = normalize(snowNormal.xz + vec2(1e-5));
          float along = dot(vSnowWorld.xz, vec2(-wallDir.y, wallDir.x));
          vec2 windowCell = vec2(floor(along / 2.8), floor(vSnowWorld.y / 3.2));
          vec2 windowUv = vec2(fract(along / 2.8), fract(vSnowWorld.y / 3.2));
          float windowRand = fract(sin(dot(windowCell, vec2(12.9898, 78.233))) * 43758.5453);
          float windowLit = step(0.6, windowRand);
          float windowShape = step(0.2, windowUv.x) * step(windowUv.x, 0.8) * step(0.25, windowUv.y) * step(windowUv.y, 0.8);
          vec3 windowColor = mix(vec3(1.0, 0.7, 0.4), vec3(1.0, 0.87, 0.68), fract(windowRand * 7.0));
          totalEmissiveRadiance += windowColor * windowLit * windowShape * wall
            * smoothstep(2.0, 4.0, vSnowWorld.y) * uLampLevel * (0.45 + 0.7 * fract(windowRand * 13.0));
        #endif`,
      )
  }
  material.needsUpdate = true
}
