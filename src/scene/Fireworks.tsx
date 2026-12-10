/**
 * 불꽃놀이: 강 한가운데의 바지선에서 쏘아 올리는 크고 웅장한 불꽃.
 *
 * 언제 무엇이 터지는지는 월드 상태(world/fireworksShow.ts)에 미리 정해져 있고, 여기서는 그것을 그린다.
 *  - 알갱이의 자리는 그래픽 카드(셰이더)에서 "터진 뒤 지난 시간 + 처음 방향"으로 계산한다. CPU는 알갱이를 하나씩 움직이지 않는다.
 *  - 꼬리: 같은 알갱이를 조금씩 이른 시각의 자리에 여러 번 그려서 잔상을 만든다.
 *  - 화면 전체를 하얗게 덮는 번쩍임은 없다. 터질 때 그 색이 눈밭과 강물, 연기에 은은하게 물들 뿐이다.
 *  - 소리는 거리만큼 늦게 온다(빛이 먼저, 소리가 나중).
 *  - 종소리와 큰 트리의 연출(꺼졌다가 밝게 켜짐)도 여기서 맡는다.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, BufferAttribute, BufferGeometry, MathUtils, NormalBlending, ShaderMaterial, Vector3, Vector4, type PerspectiveCamera } from 'three'
import { audioEngine } from '../audio/audioEngine'
import { ACTIVE_MAP } from '../maps'
import { fireworksSite, KIND_ID, KIND_MOTION, SHELL_SLOTS, SHOW, type FireworksSite } from '../world/fireworksShow'
import { FIREWORKS_EVENT_SECONDS, SCHEDULE } from '../world/schedule'
import { world } from '../world/worldState'
import { env } from './env'
import { seededRandom } from './layout'
import { quality } from './quality'
import { setTreeShow } from './treeLight'
import { BURST_COUNT, warmUniforms } from './warmLight'

/** 불꽃 한 발의 알갱이: 불티 256개 × 꼬리 6마디. 꼬리가 없는 종류는 1536개가 모두 따로 흩어진다 */
const SPARKS = 256
const TRAIL = 6
const PER_SLOT = SPARKS * TRAIL
/** 화질 단계마다 그리는 알갱이의 비율. 느린 컴퓨터에서는 줄어든다 */
const SHARE_BY_QUALITY = [1, 0.65, 0.4]
/** 연기 뭉치가 남아 있는 시간(초)과, 같은 때에 떠 있을 수 있는 수 */
const SMOKE_SECONDS = 14
const SMOKE_SLOTS = 24
/** 소리의 빠르기(m/초): 멀수록 소리가 늦게 온다 */
const SOUND_SPEED = 340
/** 터지는 빛이 눈밭과 강물에 물드는 세기의 한계. 화면이 번쩍이지 않게 낮게 둔다 */
const TINT_MAX = 0.06

const vertexShader = /* glsl */ `
  attribute vec3 aDir;   // 불티의 방향 (꼬리 마디끼리 같다)
  attribute vec3 aDir2;  // 알갱이마다 다른 방향 (꼬리가 없는 종류가 쓴다)
  attribute vec4 aRand;  // 알갱이마다 다른 수 넷. 넷째는 화질에 따라 덜어 내는 데 쓴다
  attribute float aSlot;
  attribute float aTrail;
  uniform vec4 uShellA[SLOTS]; // (x, y, z, 터진 뒤 지난 시간)
  uniform vec4 uShellB[SLOTS]; // (처음 색, 반지름)
  uniform vec4 uShellC[SLOTS]; // (나중 색, 종류)
  uniform vec4 uShellD[SLOTS]; // (공기 저항, 처지는 세기, 꼬리 간격, 보이는 시간)
  uniform vec4 uShellE[SLOTS]; // (무늬의 수, 올라가는 시간, 물의 높이, 줄의 방향)
  uniform float uScale;
  uniform float uShare;
  uniform float uDim;
  uniform float uTime;
  varying vec3 vColor;
  varying float vPower;

  float hash1(float n) { return fract(sin(n * 127.1 + 31.7) * 43758.5453); }
  // 번호마다 다른, 공의 겉면 위의 방향
  vec3 sphereDir(float n) {
    float z = 1.0 - 2.0 * hash1(n);
    float a = 6.2832 * hash1(n + 17.0);
    float r = sqrt(max(1.0 - z * z, 0.0));
    return vec3(r * cos(a), z, r * sin(a));
  }
  // 저항을 받으며 나아간 거리의 비율(0→1)과, 저항을 받으며 떨어진 거리
  float reach(float t, float k) { return 1.0 - exp(-k * t); }
  float fall(float t, float k, float g) { return g / k * (t - (1.0 - exp(-k * t)) / k); }

  void main() {
    int slot = int(aSlot + 0.5);
    vec4 A = uShellA[slot];
    vec4 B = uShellB[slot];
    vec4 C = uShellC[slot];
    vec4 D = uShellD[slot];
    vec4 E = uShellE[slot];
    float kind = C.w;
    float radius = B.w;
    float k = D.x;
    float g = D.y;
    float life = D.w;
    float seed = E.x * 91.0;
    vec3 p = A.xyz;
    float power = 0.0;
    float size = 0.0;
    vec3 color = B.rgb;

    if (aRand.w > uShare) {
      // 화질을 낮춘 컴퓨터에서는 알갱이를 덜어 낸다
    } else if (A.w < 0.0 && A.w > -E.y) {
      // 쏘아 올리는 중: 가는 빛줄기가 흔들리며 올라가고, 뒤로 불티가 떨어진다.
      if (aRand.z < 0.035) {
        float back = aRand.x * 0.55;                 // 머리보다 이만큼(초) 뒤처진 불티
        float tau = (A.w + E.y - back) / E.y;        // 0(수면) → 1(꼭대기)
        if (tau > 0.0) {
          float up = 1.0 - (1.0 - tau) * (1.0 - tau);
          p.y = mix(E.z, A.y, up);
          p.x += sin(tau * 9.0 + seed) * 1.6 + aDir2.x * back * 5.0;
          p.z += cos(tau * 7.0 + seed) * 1.6 + aDir2.z * back * 5.0;
          p.y -= back * back * 9.0;
          power = 1.3 * (1.0 - back / 0.55) * (1.0 - back / 0.55) + (aRand.x < 0.06 ? 1.6 : 0.0);
          size = 1.0 + (aRand.x < 0.06 ? 1.2 : 0.0);
          color = vec3(1.0, 0.8, 0.5);
        }
      }
    } else if (A.w >= 0.0 && A.w < life) {
      bool tailed = D.z > 0.0;
      // 꼬리 마디: 조금 이른 시각의 자리를 그린다
      float t = A.w - (tailed ? aTrail * D.z : 0.0);
      float fade = tailed ? pow(1.0 - aTrail / ${TRAIL.toFixed(1)}, 1.6) : 1.0;
      vec3 dir = tailed ? aDir : aDir2;
      float speed = 0.74 + 0.26 * aRand.x;
      float lifeT = A.w / life;

      if (t > 0.0) {
        if (kind < 0.5) {
          // 모란: 선명한 공
        } else if (kind < 1.5) {
          // 국화: 꼬리를 끄는 공
        } else if (kind < 2.5) {
          // 버들: 위로 솟았다가 길게 흘러내린다
          dir = normalize(dir + vec3(0.0, 0.35, 0.0));
          speed = 0.45 + 0.55 * aRand.x;
        } else if (kind < 3.5) {
          // 야자: 굵은 줄기 여덟 가닥
          float stem = floor(aRand.y * 8.0);
          vec3 axis = sphereDir(stem + seed);
          axis.y = abs(axis.y) * 0.8 + 0.25;
          dir = normalize(axis + aDir2 * 0.06);
          speed = 0.35 + 0.65 * aRand.x;
        } else if (kind < 5.5) {
          // 고리와 이중 고리: 기울어진 원 위의 점
          float a = aRand.y * 6.2832;
          vec3 n = normalize(sphereDir(seed + 3.0) + vec3(0.0, 0.0, 1.5));
          vec3 u = normalize(cross(n, vec3(0.0, 1.0, 0.0)));
          vec3 v = cross(n, u);
          float inner = (kind > 4.5 && aRand.z > 0.5) ? 0.55 : 1.0;
          dir = (u * cos(a) + v * sin(a)) * inner + aDir2 * 0.02;
          speed = 1.0;
        } else if (kind < 6.5) {
          // 하트: 보는 쪽을 향해 선 하트 모양
          float a = aRand.y * 6.2832;
          float sa = sin(a);
          float hx = 16.0 * sa * sa * sa; // (pow는 음수에서 값을 내지 못한다)
          float hy = 13.0 * cos(a) - 5.0 * cos(2.0 * a) - 2.0 * cos(3.0 * a) - cos(4.0 * a);
          vec3 right = vec3(cos(E.w), 0.0, sin(E.w));
          dir = (right * hx + vec3(0.0, 1.0, 0.0) * (hy + 2.5)) / 17.0 + aDir2 * 0.02;
          speed = 1.0;
        } else if (kind < 7.5) {
          // 다단: 조각 열네 개가 날아가다가 한 번 더 터진다
          float piece = floor(aRand.y * 14.0);
          vec3 axis = sphereDir(piece + seed);
          float split = 0.85;
          p += axis * radius * 0.8 * reach(min(t, split), k);
          if (t > split) {
            p += aDir2 * radius * 0.34 * reach(t - split, 2.4);
          } else if (aRand.x > 0.1) {
            fade = 0.0;
          }
          dir = vec3(0.0);
        }

        if (kind > 8.5) {
          // 나이아가라: 가로로 긴 줄에서 금빛이 끊임없이 쏟아진다
          vec3 line = vec3(cos(E.w), 0.0, sin(E.w));
          float period = 2.6;
          float phase = fract(A.w / period + aRand.x);
          float age = phase * period;
          p += line * (aRand.y - 0.5) * radius * 2.0;
          p.y -= fall(age, k, g);
          p.x += aDir2.x * age * 1.5;
          p.z += aDir2.z * age * 1.5;
          float envelope = smoothstep(0.0, 1.2, A.w) * (1.0 - smoothstep(life - 2.2, life, A.w));
          power = 1.5 * (1.0 - phase) * envelope * (0.6 + 0.4 * sin(uTime * 23.0 + aRand.z * 80.0));
          color = mix(B.rgb, C.rgb, phase);
          size = 1.5;
        } else {
          p += dir * radius * speed * reach(t, k);
          p.y -= fall(t, k, g);
          // 색이 바뀌며 사위어 간다
          color = mix(B.rgb, C.rgb, smoothstep(0.2, 0.75, lifeT));
          float dying = 1.0 - smoothstep(0.55, 1.0, lifeT);
          // 꺼지기 직전에 잘게 반짝인다
          float twinkle = 1.0 - 0.5 * smoothstep(0.45, 0.9, lifeT) * step(0.5, fract(uTime * 9.0 + aRand.z * 7.0));
          // 터지는 순간의 밝은 한 점
          float pop = 1.0 + 2.0 * exp(-A.w * 6.0);
          // 작은 불꽃은 알갱이가 촘촘해서, 하얗게 뭉치지 않게 그만큼 어둡게 한다
          power = 1.9 * dying * twinkle * fade * pop * clamp(radius / 55.0, 0.4, 1.0);
          size = (kind > 2.5 && kind < 3.5 ? 2.6 : 1.7) * (0.55 + 0.45 * fade);
          if (kind > 7.5) {
            // 반짝이: 뒤로 갈수록 하얗게 지글거린다
            float sizzle = smoothstep(0.3, 0.5, lifeT);
            float blink = step(0.62, hash1(floor(uTime * 16.0) + aRand.z * 300.0));
            color = mix(color, vec3(1.0, 0.98, 0.95), sizzle);
            power = mix(power, 3.2 * blink * (1.0 - smoothstep(0.8, 1.0, lifeT)), sizzle);
          }
          if (kind > 1.5 && kind < 2.5) power *= 0.85 + 0.3 * step(0.7, fract(uTime * 6.0 + aRand.z * 11.0));
        }
      }
    }

    vColor = color;
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * view;
    // 알갱이마다 밝은 심과 그 둘레의 색 번짐을 함께 그린다(그래서 실제 불티보다 넉넉한 크기의 판을 쓴다)
    float px = size * 2.6 * uScale / max(-view.z, 1.0);
    // 아주 멀어서 작아지면, 크기는 지키고 그만큼 어둡게 한다
    float small = min(px / 4.0, 1.0);
    vPower = power * uDim * small * small / max(uShare, 0.3);
    gl_PointSize = power > 0.0 ? clamp(px, 4.0, 72.0) : 0.0;
    if (power <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vPower;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    // 가운데의 밝은 심(조금 하얗다)과, 둘레로 번지는 제 색
    float core = smoothstep(0.2, 0.0, d);
    float halo = smoothstep(0.5, 0.0, d);
    vec3 color = vColor * (halo * halo * 0.55 + core * 0.95) + vec3(core * core * 0.2);
    gl_FragColor = vec4(color * vPower, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const smokeVertex = /* glsl */ `
  attribute float aSlot;
  attribute vec3 aOffset;
  uniform vec4 uSmoke[SMOKE]; // (x, y, z, 터진 뒤 지난 시간)
  uniform float uSmokeSize[SMOKE];
  uniform float uScale;
  varying float vAlpha;
  void main() {
    int slot = int(aSlot + 0.5);
    vec4 s = uSmoke[slot];
    float age = s.w / ${SMOKE_SECONDS.toFixed(1)};
    vAlpha = 0.0;
    gl_PointSize = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    if (s.w > 0.2 && age < 1.0) {
      float r = uSmokeSize[slot];
      // 바람에 천천히 밀려가며 퍼진다
      vec3 p = s.xyz + aOffset * r * (0.35 + 0.5 * age) + vec3(3.0, -1.2, 1.0) * s.w;
      vec4 view = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * view;
      gl_PointSize = clamp(r * (0.7 + 0.9 * age) * uScale / max(-view.z, 1.0), 2.0, 420.0);
      vAlpha = smoothstep(0.0, 0.08, age) * (1.0 - age) * (1.0 - age);
    }
  }
`

const smokeFragment = /* glsl */ `
  uniform vec3 uTint;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.05, d) * vAlpha * 0.085;
    if (a < 0.002) discard;
    gl_FragColor = vec4(uTint, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

interface FireworksProps {
  /** 쏘는 곳을 따로 정할 때(버스 안 장면). 정하지 않으면 지금 맵의 자리다. 매 프레임 부른다 */
  site?: () => FireworksSite
  /** 소리와 트리 연출을 하지 않는다(버스 안 장면에서는 맵 쪽이 이미 하고 있다) */
  silent?: boolean
}

export function Fireworks({ site, silent = false }: FireworksProps) {
  const geometry = useMemo(() => {
    const rand = seededRandom(20241231)
    const count = SHELL_SLOTS * PER_SLOT
    const dirs = new Float32Array(count * 3)
    const dirs2 = new Float32Array(count * 3)
    const rands = new Float32Array(count * 4)
    const slots = new Float32Array(count)
    const trails = new Float32Array(count)
    const dir = new Vector3()
    const pickDir = () => {
      // 공의 겉면에서 고르게 뽑은 방향
      const z = 1 - 2 * rand()
      const a = Math.PI * 2 * rand()
      const r = Math.sqrt(Math.max(1 - z * z, 0))
      return dir.set(r * Math.cos(a), z, r * Math.sin(a))
    }
    // 불티 256개의 방향과 수는 모든 자리가 함께 쓴다(불꽃마다의 다름은 셰이더가 종류와 무늬의 수로 만든다)
    const sparkDir = Array.from({ length: SPARKS }, () => pickDir().clone())
    const sparkRand = Array.from({ length: SPARKS }, () => [rand(), rand()])
    for (let i = 0; i < count; i++) {
      const inSlot = i % PER_SLOT
      const spark = Math.floor(inSlot / TRAIL)
      dirs.set([sparkDir[spark].x, sparkDir[spark].y, sparkDir[spark].z], i * 3)
      const own = pickDir()
      dirs2.set([own.x, own.y, own.z], i * 3)
      // 꼬리 마디끼리는 첫 두 수가 같다(같은 불티이므로). 셋째와 넷째는 알갱이마다 다르다.
      rands.set([sparkRand[spark][0], sparkRand[spark][1], rand(), spark / SPARKS], i * 4)
      slots[i] = Math.floor(i / PER_SLOT)
      trails[i] = inSlot % TRAIL
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3))
    g.setAttribute('aDir', new BufferAttribute(dirs, 3))
    g.setAttribute('aDir2', new BufferAttribute(dirs2, 3))
    g.setAttribute('aRand', new BufferAttribute(rands, 4))
    g.setAttribute('aSlot', new BufferAttribute(slots, 1))
    g.setAttribute('aTrail', new BufferAttribute(trails, 1))
    return g
  }, [])

  const material = useMemo(() => {
    const vec4s = () => Array.from({ length: SHELL_SLOTS }, () => new Vector4(0, 0, 0, -999))
    return new ShaderMaterial({
      vertexShader,
      fragmentShader,
      defines: { SLOTS: SHELL_SLOTS },
      uniforms: {
        uShellA: { value: vec4s() },
        uShellB: { value: vec4s() },
        uShellC: { value: vec4s() },
        uShellD: { value: vec4s() },
        uShellE: { value: vec4s() },
        uScale: { value: 500 },
        uShare: { value: 1 },
        uDim: { value: 1 },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
    })
  }, [])

  const PUFFS = 3
  const smokeGeometry = useMemo(() => {
    const rand = seededRandom(77)
    const count = SMOKE_SLOTS * PUFFS
    const offsets = new Float32Array(count * 3)
    const slots = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      offsets.set([rand() * 2 - 1, rand() * 1.4 - 0.7, rand() * 2 - 1], i * 3)
      slots[i] = Math.floor(i / PUFFS)
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3))
    g.setAttribute('aOffset', new BufferAttribute(offsets, 3))
    g.setAttribute('aSlot', new BufferAttribute(slots, 1))
    return g
  }, [])
  const smokeMaterial = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: smokeVertex,
        fragmentShader: smokeFragment,
        defines: { SMOKE: SMOKE_SLOTS },
        uniforms: {
          uSmoke: { value: Array.from({ length: SMOKE_SLOTS }, () => new Vector4(0, 0, 0, -1)) },
          uSmokeSize: { value: new Array<number>(SMOKE_SLOTS).fill(40) },
          uScale: { value: 500 },
          uTint: { value: new Vector3(0.2, 0.2, 0.22) },
        },
        transparent: true,
        depthWrite: false,
        blending: NormalBlending,
        fog: false,
      }),
    [],
  )
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
      smokeGeometry.dispose()
      smokeMaterial.dispose()
    },
    [geometry, material, smokeGeometry, smokeMaterial],
  )

  /** 연기를 남기는 불꽃들: 큰 것만. 차례로 연기 자리를 돌려 쓴다 */
  const smokers = useMemo(() => SHOW.filter((shell) => shell.radius >= 40 && shell.kind !== 'niagara'), [])
  /** 지난 프레임까지 처리한 진행 시간(초). 소리와 트리 연출을 한 번씩만 일으키는 데 쓴다 */
  const last = useRef(-1)
  const tint = useRef({ r: 0, g: 0, b: 0 })
  const place = useMemo(() => new Vector3(), [])
  const burstStrength = useRef(new Array<number>(BURST_COUNT).fill(0))

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.1)
    const elapsed = world.getMidnightElapsed()
    const flash = warmUniforms.uFlash.value
    const shown = tint.current
    if (elapsed === null) {
      if (last.current >= 0) {
        // 끝났다: 트리와 물든 빛을 평소로 돌린다.
        last.current = -1
        if (!silent) {
          setTreeShow(null)
          audioEngine.setMusicDuck(0)
        }
        shown.r = shown.g = shown.b = 0
        flash.setRGB(0, 0, 0)
        for (const color of warmUniforms.uBurstColor.value) color.set(0, 0, 0)
      }
      material.visible = false
      smokeMaterial.visible = false
      return
    }
    const before = last.current
    last.current = elapsed
    const crossed = (at: number) => before < at && elapsed >= at
    const intro = SCHEDULE.fireworks.introSeconds
    /** 불꽃놀이가 시작한 뒤 지난 시간(종소리가 끝난 뒤부터 센다) */
    const t = elapsed - intro
    const where = site ? site() : fireworksSite()
    const waterY = site ? where.waterY : ACTIVE_MAP.waterHeight ?? where.waterY
    const lineX = Math.cos(where.angle)
    const lineZ = Math.sin(where.angle)
    const camera = state.camera as PerspectiveCamera
    const distance = Math.hypot(where.x - camera.position.x, where.z - camera.position.z)

    if (!silent) {
      // 종소리와 트리: 낮고 긴 종이 울리며 트리가 꺼지고, 잠시 뒤 평소보다 밝게 다시 켜진다.
      if (crossed(0)) audioEngine.deepBell()
      if (crossed(2.6)) audioEngine.deepBell()
      if (elapsed < intro - 1) setTreeShow({ on: false, boost: 1 })
      else if (elapsed < FIREWORKS_EVENT_SECONDS - 6) setTreeShow({ on: true, boost: 1.7 })
      else setTreeShow({ on: true, boost: 1 })
      // 불꽃 동안 배경음악을 살짝 낮춘다
      audioEngine.setMusicDuck(t > 0 && t < SCHEDULE.fireworks.seconds - 8 ? 1 : 0)
    }

    // 지금 떠 있는 불꽃을 제 자리(슬롯)에 담는다.
    const A = material.uniforms.uShellA.value as Vector4[]
    const B = material.uniforms.uShellB.value as Vector4[]
    const C = material.uniforms.uShellC.value as Vector4[]
    const D = material.uniforms.uShellD.value as Vector4[]
    const E = material.uniforms.uShellE.value as Vector4[]
    for (const a of A) a.w = -999
    // 강물에 비칠 불꽃: 지금 가장 밝은 것 셋
    const bursts = warmUniforms.uBurstPos.value
    const burstColors = warmUniforms.uBurstColor.value
    const strength = burstStrength.current.fill(0)
    for (const color of burstColors) color.set(0, 0, 0)
    let r = 0
    let g = 0
    let b = 0
    for (const shell of SHOW) {
      const since = t - shell.at
      if (since < -shell.rise - 0.05 || since > shell.life) continue
      const motion = KIND_MOTION[shell.kind]
      const x = where.x + lineX * shell.along - lineZ * shell.depth
      const z = where.z + lineZ * shell.along + lineX * shell.depth
      const y = waterY + shell.height
      A[shell.slot].set(x, y, z, since)
      B[shell.slot].set(shell.color[0], shell.color[1], shell.color[2], shell.radius)
      C[shell.slot].set(shell.color2[0], shell.color2[1], shell.color2[2], KIND_ID[shell.kind])
      D[shell.slot].set(motion.drag, motion.gravity, motion.trail, shell.life)
      E[shell.slot].set(shell.seed, shell.rise, waterY, where.angle)
      if (!silent) {
        // 소리: 거리만큼 늦게 온다. 가까울수록, 클수록 크게 울린다.
        const delay = distance / SOUND_SPEED
        const loud = MathUtils.clamp(420 / Math.max(distance, 150), 0.25, 1.3)
        const size = shell.radius / 50
        if (shell.rise > 0 && shell.radius >= 40 && crossed(intro + shell.at - shell.rise)) audioEngine.fireworkLaunch(delay, loud * 0.6)
        if (crossed(intro + shell.at)) {
          if (shell.kind === 'niagara') audioEngine.fireworkCrackle(delay, loud, 7)
          else {
            audioEngine.fireworkBoom(size, delay, loud)
            if (shell.kind === 'glitter' || shell.kind === 'cross') audioEngine.fireworkCrackle(delay + 0.9, loud * 0.7, 1.8)
          }
        }
      }
      // 터진 빛이 주변에 물드는 정도: 터지는 순간 가장 밝고 천천히 가라앉는다.
      if (since >= 0) {
        const glow = Math.exp(-since * 1.1) * (shell.radius / 60) * 0.035
        // 가장 약한 칸보다 밝으면 그 칸을 차지한다
        let weakest = 0
        for (let i = 1; i < BURST_COUNT; i++) if (strength[i] < strength[weakest]) weakest = i
        if (glow > strength[weakest]) {
          strength[weakest] = glow
          const shine = glow * 26 * (1 - env.snow * 0.4)
          bursts[weakest].set(x, y, z)
          burstColors[weakest].set(shell.color[0] * shine, shell.color[1] * shine, shell.color[2] * shine)
        }
        r += shell.color[0] * glow
        g += shell.color[1] * glow
        b += shell.color[2] * glow
      }
    }
    // 번쩍이지 않게: 한계를 두고, 부드럽게 따라간다.
    const peak = Math.max(r, g, b, 1e-4)
    const scale = Math.min(1, TINT_MAX / peak) * (1 - env.snow * 0.4)
    shown.r = MathUtils.damp(shown.r, r * scale, 5, dt)
    shown.g = MathUtils.damp(shown.g, g * scale, 5, dt)
    shown.b = MathUtils.damp(shown.b, b * scale, 5, dt)
    flash.setRGB(shown.r, shown.g, shown.b)

    // 연기: 큰 불꽃이 터진 자리에 옅게 남아, 다음 불꽃의 빛에 물든다.
    const smoke = smokeMaterial.uniforms.uSmoke.value as Vector4[]
    const sizes = smokeMaterial.uniforms.uSmokeSize.value as number[]
    for (const s of smoke) s.w = -1
    smokers.forEach((shell, n) => {
      const since = t - shell.at
      if (since < 0 || since > SMOKE_SECONDS) return
      const slot = n % SMOKE_SLOTS
      place.set(where.x + lineX * shell.along - lineZ * shell.depth, waterY + shell.height, where.z + lineZ * shell.along + lineX * shell.depth)
      smoke[slot].set(place.x, place.y, place.z, since)
      sizes[slot] = shell.radius
    })
    ;(smokeMaterial.uniforms.uTint.value as Vector3).set(0.1 + shown.r * 9, 0.1 + shown.g * 9, 0.11 + shown.b * 9)

    const scalePx = state.gl.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360))
    material.uniforms.uScale.value = scalePx
    smokeMaterial.uniforms.uScale.value = scalePx
    material.uniforms.uTime.value = elapsed
    material.uniforms.uShare.value = SHARE_BY_QUALITY[quality.getLevel()] ?? 1
    // 눈이 펑펑 올 때는 눈발 뒤로 살짝 흐려 보인다
    material.uniforms.uDim.value = 1 - MathUtils.clamp(env.snow, 0, 1) * 0.6
    material.visible = true
    smokeMaterial.visible = true
  })

  return (
    <>
      <points geometry={smokeGeometry} material={smokeMaterial} frustumCulled={false} renderOrder={6} />
      <points geometry={geometry} material={material} frustumCulled={false} renderOrder={7} />
    </>
  )
}
