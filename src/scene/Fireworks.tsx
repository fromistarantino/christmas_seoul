/**
 * 자정의 불꽃놀이와 그에 따른 연출.
 * 언제 무엇이 터지는지는 월드 상태(world/midnight.ts)에 미리 정해져 있고, 여기서는 그것을 그린다.
 *  - 종소리와 함께 큰 트리가 꺼졌다가, 평소보다 밝게 다시 켜진다
 *  - 불꽃이 터질 때마다 하늘, 눈 바닥, 건물 벽이 그 색으로 잠깐 번쩍인다
 * 불꽃 알갱이의 움직임은 그래픽 카드에서 계산한다. 여섯 발까지 동시에 떠 있을 수 있다.
 */
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, BufferAttribute, BufferGeometry, ShaderMaterial, Vector3, Vector4, type PerspectiveCamera } from 'three'
import { audioEngine } from '../audio/audioEngine'
import { EVENT_SECONDS, SHELLS, TREE_RELIGHT_AT } from '../world/midnight'
import { world } from '../world/worldState'
import { seededRandom } from './layout'
import { setTreeShow } from './treeLight'
import { warmUniforms } from './warmLight'

/** 동시에 떠 있을 수 있는 불꽃 수와, 한 발의 알갱이 수 */
const SLOTS = 6
const SPARKS = 150
/** 쏘아 올려 터지기까지(초), 터진 뒤 사라지기까지(초) */
const RISE_SECONDS = 1.3
const BURST_SECONDS = 2.9

const vertexShader = /* glsl */ `
  attribute vec3 aDir;
  attribute vec2 aRand;
  attribute float aSlot;
  uniform vec4 uShell[SLOTS];     // (x, y, z, 터진 뒤 지난 시간)
  uniform vec4 uShellColor[SLOTS]; // (r, g, b, 크기)
  uniform float uScale;
  varying vec3 vColor;
  varying float vPower;

  void main() {
    int slot = int(aSlot + 0.5);
    vec4 shell = uShell[slot];
    vec4 tint = uShellColor[slot];
    float t = shell.w;
    vec3 p = shell.xyz;
    float power = 0.0;
    float size = 0.0;
    bool rocket = aRand.y > 1.5;

    if (t < 0.0 && t > -${RISE_SECONDS.toFixed(1)}) {
      // 쏘아 올리는 중: 알갱이 하나만 가는 꼬리를 끌며 올라간다.
      if (rocket) {
        float rise = 1.0 + t / ${RISE_SECONDS.toFixed(1)};
        p.y = mix(2.0, shell.y, 1.0 - (1.0 - rise) * (1.0 - rise));
        power = 0.7;
        size = 1.4;
      }
    } else if (t >= 0.0 && t < ${BURST_SECONDS.toFixed(1)} && !rocket) {
      // 터진 뒤: 사방으로 퍼지다가 느려지고, 천천히 가라앉으며 사라진다.
      float speed = 34.0 * tint.a * (0.55 + 0.45 * aRand.x);
      p += aDir * speed * (1.0 - exp(-t * 2.2)) / 2.2;
      p.y -= 2.2 * t * t;
      float life = t / ${BURST_SECONDS.toFixed(1)};
      // 사라지기 직전에 잘게 반짝인다.
      float twinkle = 0.75 + 0.25 * sin(t * 30.0 + aRand.x * 60.0) * smoothstep(0.4, 0.9, life);
      power = pow(1.0 - life, 1.4) * twinkle * (t < 0.12 ? 2.0 : 1.0);
      size = mix(2.4, 1.3, life) * (0.7 + 0.6 * aRand.x);
    }

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = power > 0.0 ? clamp(size * uScale / max(-mv.z, 0.1), 1.5, 40.0) : 0.0;
    vColor = mix(tint.rgb, vec3(1.0, 0.95, 0.85), rocket ? 0.6 : 0.25 * (1.0 - min(t * 3.0, 1.0)));
    vPower = power;
  }
`

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vPower;

  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = pow(max(1.0 - d, 0.0), 2.0);
    gl_FragColor = vec4(vColor * a * vPower * 2.6, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function Fireworks() {
  const geometry = useMemo(() => {
    const rand = seededRandom(2025)
    const n = SLOTS * SPARKS
    const positions = new Float32Array(n * 3)
    const dirs = new Float32Array(n * 3)
    const rands = new Float32Array(n * 2)
    const slots = new Float32Array(n)
    const dir = new Vector3()
    for (let i = 0; i < n; i++) {
      // 공의 겉면에서 고르게 뽑은 방향
      dir.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1)
      if (dir.lengthSq() < 0.01) dir.set(0, 1, 0)
      dir.normalize()
      dirs.set([dir.x, dir.y, dir.z], i * 3)
      // 슬롯마다 첫 알갱이는 쏘아 올리는 불꽃이다(둘째 값이 2).
      rands.set([rand(), i % SPARKS === 0 ? 2 : rand()], i * 2)
      slots[i] = Math.floor(i / SPARKS)
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(positions, 3))
    g.setAttribute('aDir', new BufferAttribute(dirs, 3))
    g.setAttribute('aRand', new BufferAttribute(rands, 2))
    g.setAttribute('aSlot', new BufferAttribute(slots, 1))
    return g
  }, [])

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        defines: { SLOTS },
        uniforms: {
          uShell: { value: Array.from({ length: SLOTS }, () => new Vector4(0, 0, 0, -99)) },
          uShellColor: { value: Array.from({ length: SLOTS }, () => new Vector4(1, 1, 1, 1)) },
          uScale: { value: 500 },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        fog: false,
      }),
    [],
  )

  /** 지난 프레임까지 처리한 진행 시간(초). 소리와 트리 연출을 한 번씩만 일으키는 데 쓴다 */
  const last = useRef(-1)

  useFrame((state) => {
    const elapsed = world.getMidnightElapsed()
    const flash = warmUniforms.uFlash.value
    if (elapsed === null) {
      if (last.current >= 0) {
        // 끝났다: 트리와 번쩍임을 평소로 돌린다.
        last.current = -1
        setTreeShow(null)
        flash.setRGB(0, 0, 0)
      }
      material.visible = false
      return
    }
    const before = last.current
    last.current = elapsed
    const crossed = (at: number) => before < at && elapsed >= at

    // 종소리와 트리: 자정에 낮고 긴 종이 울리며 트리가 꺼지고, 잠시 뒤 평소보다 밝게 다시 켜진다.
    if (crossed(0)) audioEngine.deepBell()
    if (crossed(2.6)) audioEngine.deepBell()
    if (elapsed < TREE_RELIGHT_AT) setTreeShow({ on: false, boost: 1 })
    else if (elapsed < EVENT_SECONDS - 6) setTreeShow({ on: true, boost: 1.7 })
    else setTreeShow({ on: true, boost: 1 })

    // 불꽃: 지금 떠 있는 것들을 여섯 자리에 나눠 담는다.
    const shells = material.uniforms.uShell.value as Vector4[]
    const colors = material.uniforms.uShellColor.value as Vector4[]
    for (const shell of shells) shell.w = -99
    let r = 0
    let g = 0
    let b = 0
    SHELLS.forEach((shell, k) => {
      const t = elapsed - shell.at
      if (t < -RISE_SECONDS || t > BURST_SECONDS) return
      const slot = k % SLOTS
      shells[slot].set(shell.x, shell.y, shell.z, t)
      colors[slot].set(shell.color[0], shell.color[1], shell.color[2], shell.size)
      if (crossed(shell.at)) audioEngine.fireworkBoom(shell.size)
      // 터지는 순간 하늘과 땅이 그 색으로 번쩍였다가 빠르게 가라앉는다.
      if (t >= 0) {
        const glow = Math.exp(-t * 2.4) * 0.1 * shell.size
        r += shell.color[0] * glow
        g += shell.color[1] * glow
        b += shell.color[2] * glow
      }
    })
    flash.setRGB(r, g, b)

    const camera = state.camera as PerspectiveCamera
    material.uniforms.uScale.value = state.gl.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360))
    material.visible = true
  })

  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={7} />
}
