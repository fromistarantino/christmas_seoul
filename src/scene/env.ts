/**
 * 이번 프레임의 환경 값 모음.
 * 월드 상태(시간, 날씨)를 프레임마다 한 번만 읽어서 계산해 두고,
 * 하늘, 조명, 눈, 소품이 모두 같은 값을 가져다 쓴다.
 */
import { useFrame } from '@react-three/fiber'
import { MathUtils, Vector3 } from 'three'
import { phaseAt } from '../world/clock'
import { world } from '../world/worldState'
import { moonDirection, sunDirection } from './celestial'
import { introLampFactor, introSparkle } from './intro'
import { createMood, sampleMood } from './mood'
import { stepTraffic } from './props/traffic'
import { createSkyLook, sampleSky } from './skyPalette'
import { snowUniforms } from './snowMaterial'
import { assignSpots, flushWarmMap, setWarmGroupLevel } from './warmLight'
import { treeLight, updateTreeLight } from './treeLight'
import { worldNow } from '../world/time'
import { viewPoint } from '../world/viewPoint'

export const env = {
  /** 하루 중 지금 시각(초) */
  t: 0,
  /** 가로등과 전구가 켜진 정도 (0 = 전부 꺼짐, 1 = 전부 켜짐) */
  lampLevel: 0,
  /** 눈이 내리는 양 (0~1) */
  snow: 0,
  /** 내리는 눈송이의 양 (0~3). '펑펑'의 2배, 3배일 때만 1을 넘는다 */
  snowFlakes: 0,
  /** 바닥과 지붕에 쌓인 눈의 양 (0~1) */
  snowCover: 0.7,
  /** 하늘과 빛의 색 */
  look: createSkyLook(),
  /** 시간대별 분위기 값: 창문이 켜진 비율, 도시 불빛, 버스 간격 등 (mood.ts) */
  mood: createMood(),
  /** 해의 방향 */
  sunDir: new Vector3(0, 1, 0),
  /** 달의 방향 */
  moonDir: new Vector3(0, -1, 0),
  /** 안개가 시작되는 거리와 완전히 가려지는 거리 */
  fogNear: 80,
  fogFar: 750,
}

/**
 * 조명이 켜진 정도: 초저녁에 서서히 올라가고, 밤 내내 켜져 있다가, 새벽에 꺼진다.
 */
export function lampLevelAt(cycleSeconds: number): number {
  const phase = phaseAt(cycleSeconds)
  switch (phase.id) {
    case 'day':
      return 0
    case 'dusk':
      return MathUtils.smoothstep(phase.progress, 0.12, 0.8)
    case 'night':
      return 1
    case 'dawn':
      // 하늘이 분홍빛으로 밝아 오는 동안에도 가로등은 한동안 켜져 있다가 꺼진다.
      return 1 - MathUtils.smoothstep(phase.progress, 0.6, 0.97)
  }
}

/**
 * 조명 하나가 켜진 정도. 조명마다 순서 값(0~1)이 달라서 하나씩 차례로 켜진다.
 * (셰이더 안에도 같은 식이 있다)
 */
export function lampOn(lampLevel: number, order: number): number {
  return MathUtils.smoothstep(lampLevel, order * 0.9, order * 0.9 + 0.1)
}

/** 눈이 가장 많이 쏟아질 때(펑펑의 3배) 완전히 가려지는 거리(m) */
const FOG_FAR_BLIZZARD = 95

/**
 * 촬영용: 주소에 ?view=700 을 붙이면 눈이 펑펑 와도 그 거리(m)까지는 보인다(안개가 그보다 가까이 오지 않는다).
 * 내 화면에서만 달라진다. 서버나 다른 접속자에게는 아무것도 보내지 않는다.
 */
const VIEW_PARAM = Number(new URLSearchParams(window.location.search).get('view'))
const MIN_VIEW = Number.isFinite(VIEW_PARAM) && VIEW_PARAM > 0 ? MathUtils.clamp(VIEW_PARAM, 100, 1500) : 0

function updateEnv() {
  const now = worldNow()
  env.t = world.getCycleSeconds(now)
  env.snow = world.getSnowAmount(now)
  env.snowFlakes = world.getSnowFlakes(now)
  env.snowCover = world.getSnowCover(now)
  // 첫 접속 연출 중에는 불이 어둑하게 시작해 하나씩 켜진다(intro.ts).
  const lampFactor = introLampFactor()
  env.lampLevel = lampLevelAt(env.t) * lampFactor
  sampleSky(env.t, env.look)
  sampleMood(env.t, env.mood)
  env.mood.windows *= lampFactor
  sunDirection(env.t, env.sunDir)
  moonDirection(env.t, env.moonDir)
  // 눈이 많이 올수록 안개가 가까이 다가온다.
  env.fogNear = MathUtils.lerp(80, 4, env.snow)
  env.fogFar = MathUtils.lerp(750, 150, Math.pow(env.snow, 0.8))
  // 펑펑의 2배, 3배로 쏟아질 때는 먼 곳이 눈발에 더 묻힌다.
  env.fogFar = MathUtils.lerp(env.fogFar, FOG_FAR_BLIZZARD, MathUtils.clamp((env.snowFlakes - 1) / 2, 0, 1))
  if (MIN_VIEW > 0 && env.fogFar < MIN_VIEW) {
    // 촬영용으로 가시거리를 정했을 때: 안개가 시작되는 자리도 함께 물린다(가까운 곳이 뿌옇게 남지 않도록).
    env.fogNear = Math.max(env.fogNear, MIN_VIEW * 0.08)
    env.fogFar = MIN_VIEW
  }

  // 모든 재질의 셰이더가 함께 읽는 값
  snowUniforms.uSnowCover.value = env.snowCover
  snowUniforms.uWindowsLit.value = env.mood.windows
  snowUniforms.uWarmLevel.value = env.lampLevel
  // 눈 반짝임은 해(또는 달)의 빛을 받아 생긴다. 눈이 펑펑 오는 흐린 날에는 줄어든다.
  snowUniforms.uSparkle.value = env.mood.sparkle * (1 - env.snow * 0.6) * introSparkle()
  snowUniforms.uSparkleColor.value.copy(env.look.light)
  snowUniforms.uSceneTime.value = (performance.now() / 1000) % 3600

  // 가게 문 앞의 빛은 창문과 함께 움직인다: 저녁에 가장 밝고, 심야에는 문 닫은 가게처럼 어둑하다.
  setWarmGroupLevel('shop', MathUtils.clamp(0.18 + env.mood.windows * 1.0, 0, 1))
  // 포장마차의 불빛: 어두울 때 켜고, 영업을 쉬는 심야에는 줄인다.
  setWarmGroupLevel('stall', 0.12 + 0.88 * env.mood.stall)
  // 큰 트리 둘레의 옅은 빛(멀리서 볼 때용)은 트리의 불과 함께 켜지고 꺼진다.
  setWarmGroupLevel('tree', treeLight.level)
  flushWarmMap()
}

// 화면이 처음 그려지기 전에도 값이 들어 있도록 한 번 계산해 둔다.
updateEnv()

/** 버스 안 장면처럼 세계를 진행시키지 않는 화면에서: 환경 값(시간, 날씨, 하늘색)만 다시 계산한다. */
export function refreshEnv() {
  updateEnv()
}

/** 장면에 하나만 넣는다. 다른 것들보다 먼저 실행되어 env를 채운다. */
export function EnvDriver() {
  useFrame((_, delta) => {
    // 세계(NPC, 눈사람)를 먼저 한 걸음 진행시킨 뒤 환경 값을 계산한다.
    world.tick(Math.min(delta, 0.1))
    updateEnv()
    // 밝기가 바뀌는 빛(트리, 모닥불 등) 가운데 내 캐릭터에게 가까운 것을 골라 켠다.
    const me = viewPoint
    assignSpots(me.x, me.z)
    updateTreeLight(env.t, Math.min(delta, 0.1), env.lampLevel)
    // 길고양이: 심야에 더 활발하고, 모닥불이 환한 밤에는 불가로 모인다.
    world.tickCats(Math.min(delta, 0.1), env.mood.cats, env.lampLevel)
    // 도로의 차들: 횡단보도에 사람이 있으면 멈춰 기다린다.
    stepTraffic(Math.min(delta, 0.1))
  }, -10)
  return null
}
