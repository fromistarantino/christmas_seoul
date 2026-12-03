/**
 * 입김: 추운 야외에서 캐릭터의 입가에 하얀 김이 서린다.
 * 모닥불, 난로, 포장마차 가까이에서는 사라진다(따뜻해서). 밤과 눈 오는 날에 더 짙다.
 * 캐릭터마다 3~4초에 한 번 숨을 내쉬고, 그때마다 작은 김 덩어리 몇 개가 앞으로 퍼지며 사라진다.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BufferAttribute, BufferGeometry, Color, ShaderMaterial, type PerspectiveCamera } from 'three'
import { env } from '../scene/env'
import { cosinessAt } from '../world/activity'
import { getSpot } from '../world/places'
import { groundHeight } from '../world/walkArea'
import { viewPoint } from '../world/viewPoint'
import { world } from '../world/worldState'

/** 한 번 내쉴 때 나오는 김 덩어리 수와, 동시에 떠 있을 수 있는 숨의 수 */
const PUFFS = 3
const BREATHS = 24
/** 김이 사라지기까지 걸리는 시간(초) */
const LIFE = 1.9

const vertexShader = /* glsl */ `
  attribute vec3 aDir;
  attribute float aBorn;
  attribute float aRand;
  uniform float uNow;
  uniform float uScale;
  uniform float uStrength;
  varying float vAlpha;

  void main() {
    float life = (uNow - aBorn) / ${LIFE.toFixed(1)};
    vec3 p = position;
    float alpha = 0.0;
    float size = 0.0;
    if (aBorn > 0.0 && life >= 0.0 && life < 1.0) {
      // 앞으로 나가다 느려지며 살짝 떠오르고, 커지면서 옅어진다.
      p += aDir * (1.0 - exp(-life * 3.0)) * (0.28 + aRand * 0.2);
      p.y += life * 0.16;
      size = 0.16 + life * 0.38 + aRand * 0.07;
      alpha = smoothstep(0.0, 0.12, life) * pow(1.0 - life, 1.5) * uStrength;
    }
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(-mv.z, 0.1);
    gl_PointSize = alpha > 0.0 ? clamp(size * uScale / dist, 1.0, 160.0) : 0.0;
    // 카메라 코앞에서는 화면을 가리지 않게 흐려진다.
    vAlpha = alpha * smoothstep(0.7, 2.5, dist);
  }
`

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = pow(max(1.0 - d, 0.0), 1.5) * vAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

/** 이 거리(m) 안에 있는 캐릭터의 입김만 그린다 */
const BREATH_WITHIN = 40

export function Breath() {
  const count = BREATHS * PUFFS
  const { geometry, position, dir, born } = useMemo(() => {
    const position = new BufferAttribute(new Float32Array(count * 3), 3)
    const dir = new BufferAttribute(new Float32Array(count * 3), 3)
    const born = new BufferAttribute(new Float32Array(count), 1)
    const rand = new Float32Array(count)
    for (let i = 0; i < count; i++) rand[i] = Math.random()
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', position)
    geometry.setAttribute('aDir', dir)
    geometry.setAttribute('aBorn', born)
    geometry.setAttribute('aRand', new BufferAttribute(rand, 1))
    return { geometry, position, dir, born }
  }, [count])

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { uNow: { value: 0 }, uScale: { value: 500 }, uStrength: { value: 0.3 }, uColor: { value: new Color() } },
        transparent: true,
        depthWrite: false,
      }),
    [],
  )

  /** 캐릭터마다 다음 숨을 내쉴 시각(초) */
  const nextBreath = useRef(new Map<string, number>())
  const slot = useRef(0)
  const white = useMemo(() => new Color('#ffffff'), [])

  useFrame((state) => {
    // 0은 '아직 쓰지 않은 칸'을 뜻하므로 시각은 1초부터 센다.
    const now = state.clock.elapsedTime + 1
    const camera = state.camera as PerspectiveCamera
    material.uniforms.uNow.value = now
    material.uniforms.uScale.value = state.gl.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360))
    // 추울수록 김이 짙다: 밤과 새벽, 눈 오는 날.
    material.uniforms.uStrength.value = 0.32 + 0.3 * env.lampLevel + 0.1 * env.snow
    // 김의 색은 주변 빛을 따른다: 낮에는 희고 밤에는 푸르스름하다.
    const brightness = Math.min(0.3 + env.look.ambientIntensity * 0.9 + env.look.lightIntensity * 0.25, 1)
    material.uniforms.uColor.value.copy(env.look.ambient).lerp(white, 0.6).multiplyScalar(brightness)

    let changed = false
    for (const c of world.getCharacters()) {
      const due = nextBreath.current.get(c.id)
      if (due === undefined) {
        nextBreath.current.set(c.id, now + Math.random() * 3)
        continue
      }
      if (now < due) continue
      nextBreath.current.set(c.id, now + 3 + Math.random() * 1.2)
      // 멀리 있는 사람의 입김은 보이지 않으므로 그리지 않는다(사람이 많을 때 가까운 사람의 김이 밀려나지 않게).
      if (Math.abs(c.x - viewPoint.x) > BREATH_WITHIN || Math.abs(c.z - viewPoint.z) > BREATH_WITHIN) continue
      // 따뜻한 곳에서는 입김이 나지 않는다.
      if (cosinessAt(c.x, c.z) > 0.3) continue
      // 입의 자리: 얼굴 앞, 앉아 있으면 그만큼 높다.
      const seat = getSpot(c.spotId)?.seatHeight ?? 0
      const fx = Math.sin(c.heading)
      const fz = Math.cos(c.heading)
      const y = groundHeight(c.x, c.z) + 0.84 + Math.max(seat - 0.1, 0)
      for (let k = 0; k < PUFFS; k++) {
        const i = slot.current * PUFFS + k
        position.setXYZ(i, c.x + fx * 0.36, y, c.z + fz * 0.36)
        // 덩어리마다 조금씩 다른 쪽으로 퍼진다.
        dir.setXYZ(i, fx + (Math.random() - 0.5) * 0.5, (Math.random() - 0.3) * 0.3, fz + (Math.random() - 0.5) * 0.5)
        born.setX(i, now + k * 0.12)
      }
      slot.current = (slot.current + 1) % BREATHS
      changed = true
    }
    if (changed) {
      position.needsUpdate = true
      dir.needsUpdate = true
      born.needsUpdate = true
    }
  })

  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={5} />
}
