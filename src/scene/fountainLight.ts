/**
 * 달빛무지개분수의 빛을 여러 재질이 함께 쓰기 위한 값.
 *
 * 분수(props/RainbowFountain.tsx)가 프레임마다 이 값을 채우고, 강물(props/Water.tsx)이 같은 값을 읽어
 * 물줄기가 떨어지는 자리의 강물을 같은 색으로 물들인다. 분수가 없는 맵에서는 세기가 0이라 아무 일도 없다.
 */
import { Vector4 } from 'three'

export const fountainUniforms = {
  /** 다리의 가운데 선: 기준점 (x, z)과 뻗은 방향 (x, z) */
  uFountainLine: { value: new Vector4(0, 0, 0, 1) },
  /** 첫 노즐까지의 거리, 노즐이 늘어선 길이, 가운데 선에서 노즐까지의 거리, 강물에 비치는 빛의 세기(0이면 꺼짐) */
  uFountainGeom: { value: new Vector4(0, 1, 1, 0) },
  /** 색: 띠의 잦기(1m에 몇 바퀴), 흘러간 양(바퀴), 진하기, 물줄기가 닿는 자리까지의 거리(m) */
  uFountainHue: { value: new Vector4(0.005, 0, 1, 16) },
}

/**
 * 노즐의 자리(첫 노즐에서 잰 거리 s, m)에 따른 조명의 색. 분수와 강물이 같은 식을 쓴다.
 * 무지개의 색상환을 다리를 따라 펼치고, 시간에 따라 옆으로 흘려 보낸다.
 */
export const FOUNTAIN_COLOR_GLSL = /* glsl */ `
  uniform vec4 uFountainHue;
  vec3 fountainColor(float s) {
    float h = fract(s * uFountainHue.x - uFountainHue.y);
    vec3 c = clamp(abs(fract(h + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
    // 순색은 어둡게 보이는 색(파랑, 보라)이 있어서 조금 밝혀 준다
    c = mix(c, vec3(1.0), 0.12);
    return mix(vec3(1.0), c, uFountainHue.z);
  }
`
