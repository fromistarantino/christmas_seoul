import { Suspense, useEffect, useState, useSyncExternalStore } from 'react'
import { Canvas } from '@react-three/fiber'
import { useProgress } from '@react-three/drei'
import { AdminPanel, isAdminMode } from './admin/AdminPanel'
import { audioEngine } from './audio/audioEngine'
import { Breath } from './character/Breath'
import { BusRide } from './bus/BusRide'
import { OtherCharacters } from './character/OtherCharacters'
import { Player } from './player/Player'
import { Atmosphere } from './scene/Atmosphere'
import { CityModel } from './scene/CityModel'
import { OuterGround } from './scene/OuterGround'
import { Effects } from './scene/Effects'
import { Fireworks } from './scene/Fireworks'
import { Footprints } from './scene/Footprints'
import { EnvDriver } from './scene/env'
import { quality } from './scene/quality'
import { ContextGuard } from './scene/ContextGuard'
import { FrameCap, useFrameloop } from './scene/FrameCap'
import { ViewFit } from './scene/ViewFit'
import { QualityMonitor } from './scene/QualityMonitor'
import { loadSceneData, sceneData } from './scene/sceneData'
import { Snowfall } from './scene/Snowfall'
import { Snowmen } from './scene/Snowmen'
import { SnowAngels } from './scene/SnowAngels'
import { SparkleBursts } from './scene/SparkleBursts'
import { Buses } from './scene/props/Buses'
import { Cars } from './scene/props/Cars'
import { Cats } from './scene/props/Cats'
import { ChristmasTree } from './scene/props/ChristmasTree'
import { CityLights } from './scene/props/CityLights'
import { CityTrees } from './scene/props/CityTrees'
import { Decor } from './scene/props/Decor'
import { GiftBoxes } from './scene/props/GiftBoxes'
import { Hubs } from './scene/props/Hubs'
import { LampPosts } from './scene/props/LampPosts'
import { PhotoZones } from './scene/props/PhotoZones'
import { RainbowFountain } from './scene/props/RainbowFountain'
import { SkateRink } from './scene/props/SkateRink'
import { SledHill } from './scene/props/SledHill'
import { IceSculptures } from './scene/props/IceSculptures'
import { LightFestival } from './scene/props/LightFestival'
import { SnowGlobeProp } from './scene/props/SnowGlobe'
import { Snowplow } from './scene/props/Snowplow'
import { Stores } from './scene/props/Store'
import { Swings } from './scene/props/Swings'
import { StreetNpcs } from './scene/props/StreetNpcs'
import { Bikes } from './scene/props/Bikes'
import { BusStop } from './scene/props/BusStop'
import { Stairs } from './scene/props/Stairs'
import { Steam } from './scene/props/Steam'
import { Water } from './scene/props/Water'
import { StringLights } from './scene/props/StringLights'
import { ConnectionStatus, isDebugMode } from './ui/ConnectionStatus'
import { HelpPanel } from './ui/HelpPanel'
import { uiState } from './ui/uiState'
import { KeyHints } from './ui/KeyHints'
import { Letter } from './ui/Letter'
import { LoadingScreen } from './ui/LoadingScreen'
import { MapSelect } from './ui/MapSelect'
import { SnowGlobeView } from './ui/SnowGlobeView'
import { RenderStats, STATS_ON } from './dev/RenderStats'
import { PERF_MODE, perfStore } from './dev/perf'
import { PerfPanel, PerfProbe } from './dev/PerfTools'
import { MusicCredits } from './ui/MusicCredits'
import { SoundControl } from './ui/SoundControl'
import { TimeIcon } from './ui/TimeIcon'
import { TouchControls } from './ui/TouchControls'
import { IS_LOW_POWER, IS_TOUCH } from './input/device'
import { getTrip, isRiding, subscribeRide } from './world/busTrip'
import { BANPO_FOUNTAIN, FOUNTAIN_MAP } from './world/fountain'
import { ACTIVE_MAP } from './maps'
import { world } from './world/worldState'

/** 테스트용: 주소에 ?fx=0 을 붙이면 후처리 효과 없이 그린다 */
const EFFECTS_ON = new URLSearchParams(window.location.search).get('fx') !== '0'
/** 테스트용: 주소에 ?city=0 을 붙이면 큰 도시 모델 없이 소품만 그린다(빨리 뜬다) */
const CITY_ON = new URLSearchParams(window.location.search).get('city') !== '0'
// 확인용: ?festival=0 이면 빛 축제 조형물, 얼음 조각, 스노우볼을 그리지 않는다(얼마나 무거운지 견줄 때 쓴다).
const FESTIVAL_ON = new URLSearchParams(window.location.search).get('festival') !== '0'

/** 달빛무지개분수의 자리와 지금 모습(프레임마다 묻는다) */
const banpoFountain = () => BANPO_FOUNTAIN
const fountainNow = () => world.getFountainNow()

/** 이 화면이 버스를 타고 온 것인지: 그러면 로딩 화면 대신 버스 안 장면(bus/BusRide.tsx)을 보여 준다 */
const CAME_BY_BUS = getTrip() !== null

/**
 * 맵을 다 불러왔는지: 준비 자료를 읽었고, 모델과 텍스처 읽기가 끝난 채로 1.2초가 지났을 때.
 * (버스 안 장면이 읽는 작은 파일 때문에 '다 읽었다'가 잠깐 먼저 켜질 수 있어서, 조금 기다려 확인한다)
 */
function useMapReady(dataReady: boolean): boolean {
  const { active, loaded, total } = useProgress()
  const finished = dataReady && total > 0 && loaded >= total && !active
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!finished || ready) return
    const timer = window.setTimeout(() => setReady(true), 1200)
    return () => window.clearTimeout(timer)
  }, [finished, ready])
  return ready
}

export default function App() {
  const uiHidden = useSyncExternalStore(uiState.subscribe, uiState.isHidden)
  // 걷는 구역 지도와 나무·불빛 자리를 먼저 읽은 뒤에 3D 화면을 띄운다.
  const [ready, setReady] = useState(false)
  // 화질 단계: 컴퓨터가 버거워하면 스스로 낮아진다(scene/quality.ts).
  const qualityLevel = useSyncExternalStore(quality.subscribe, quality.getLevel)
  // 버스를 타고 오는 중인지, 그동안 맵을 다 불러왔는지
  const riding = useSyncExternalStore(subscribeRide, isRiding)
  const mapReady = useMapReady(ready)
  // 1초에 그리는 장수: 절전이면 30장까지만(scene/frameRate.ts). 폰에서는 절전이 기본이다.
  const frameloop = useFrameloop()
  // 재 보는 화면(?bench=1)이 빛 번짐을 켜고 끄며 잰다. 평소에는 늘 켜져 있다.
  const perfEffects = useSyncExternalStore(perfStore.subscribe, perfStore.getEffects)
  // 빛 번짐을 켤지는 화질 단계에 따라 quality가 정한다(폰은 가장 낮은 단계에서도 켠다).
  const effectsOn = EFFECTS_ON && quality.effectsAt(qualityLevel)
  const perfSamples = useSyncExternalStore(perfStore.subscribe, perfStore.getSamples)
  useEffect(() => {
    let cancelled = false
    loadSceneData().then(() => {
      if (cancelled) return
      // 다른 사람이 있는 느낌을 내는 NPC. 컴퓨터는 80명, 폰은 24명(가까운 사람은 자세히 그려서 그리기 횟수가 늘기 때문에 덜 둔다).
      world.startNpcs(IS_LOW_POWER ? 24 : 80)
      world.startCats()
      setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // 입장 버튼이 없으므로, 화면을 처음 누르거나 키를 누르는 순간 소리를 시작한다.
  // (브라우저는 사용자가 무언가 하기 전에는 소리를 못 내게 막는다)
  // 아이폰은 손가락을 '뗄 때'만 사용자가 누른 것으로 쳐 주고, 다른 앱에 다녀오면 소리를 다시 막아 둔다.
  // 그래서 한 번만 듣고 끝내지 않고 계속 들으면서, 막혀 있을 때마다 다시 튼다(이미 나고 있으면 아무 일도 하지 않는다).
  useEffect(() => {
    const start = () => audioEngine.start()
    const events = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const
    for (const name of events) window.addEventListener(name, start)
    return () => {
      for (const name of events) window.removeEventListener(name, start)
    }
  }, [])

  return (
    <>
      {ready && (
        // Canvas: 3D 장면이 그려지는 도화지. 이 안에 넣은 것이 3D 공간에 놓인다.
        <Canvas
          // 그림자를 켠다 (가장자리를 부드럽게 걸러 주는 방식)
          shadows="percentage"
          dpr={quality.pixelRatio()}
          gl={{ antialias: quality.canvasAntialias() }}
          camera={{ fov: 55, near: 0.1, far: 2000 }}
          // 버스 안 장면이 보이는 동안에는 맵을 불러오기만 하고 그리지 않는다. 다 불러오면 미리 그리기 시작해서,
          // 버스에서 내리는 순간에 화면이 끊기지 않게 한다.
          frameloop={riding && !mapReady ? 'never' : frameloop}
        >
          <FrameCap />
          <ContextGuard />
          <ViewFit />
          {/* 시간과 날씨를 읽어 이번 프레임의 환경 값을 계산한다 */}
          <EnvDriver />
          <QualityMonitor />
          <Atmosphere />

          {/* 흥인지문 일대의 모델. 다 읽을 때까지는 로딩 화면이 가리고 있다 */}
          <Suspense fallback={null}>{CITY_ON && <CityModel />}</Suspense>
          {/* 모델 바깥과 밑으로 이어지는 눈 덮인 땅. 청계천 물길(길보다 낮다)은 덮지 않는다 */}
          <OuterGround />

          {/* 연말 소품 */}
          <CityLights />
          <LampPosts />
          <CityTrees />
          <ChristmasTree />
          <StringLights />
          {/* 청계천 물가로 내려가는 새 계단과, 불빛이 비치는 물 */}
          <Stairs />
          <Water />
          <Steam sources={sceneData.steam} strength={0.5} />
          {/* 받은 에셋으로 놓는 장식. 모델을 읽는 동안에는 비어 있다 */}
          <Suspense fallback={null}>
            <Decor />
          </Suspense>
          {/* 머무는 자리: 모닥불, 포장마차, 드럼통 난로, 합주 자리 */}
          <Hubs />
          <GiftBoxes />
          <PhotoZones />
          <Bikes />
          {/* 스케이트장과 눈썰매 언덕(여의도 맵에만 있다) */}
          {/* 강을 보는 그네, 편의점과 라면 조리기 */}
          <Swings />
          <Stores />
          <SkateRink />
          <SledHill />
          {/* 서 있는 버스와 정류장: 다른 맵으로 가는 곳 */}
          <BusStop />
          <Buses />
          <Suspense fallback={null}>
            <Cars />
          </Suspense>
          {/* 제설차(도로에 차가 다니는 맵), 거리의 악사와 산타 */}
          <Snowplow />
          <StreetNpcs />
          {/* 청계천의 빛 축제 조형물, 세빛섬의 얼음 조각, 맵마다 하나씩 있는 스노우볼 */}
          {FESTIVAL_ON && (
            <>
              <LightFestival />
              <IceSculptures />
              <SnowGlobeProp />
            </>
          )}

          <Snowfall />
          {/* 캐릭터들과 그들이 만든 것 */}
          <Player />
          <OtherCharacters />
          {/* 추운 야외에서 캐릭터들의 입가에 서리는 김 */}
          <Breath />
          <Cats />
          <Snowmen />
          <Footprints />
          <SnowAngels />
          <SparkleBursts />
          {/* 자정의 불꽃놀이 */}
          <Fireworks />
          {/* 반포대교의 달빛무지개분수(세빛섬 맵에만 있다) */}
          {ACTIVE_MAP.id === FOUNTAIN_MAP && <RainbowFountain shape={banpoFountain} now={fountainNow} lightWater />}

          {effectsOn && perfEffects && <Effects samples={perfSamples} />}
          {STATS_ON && <RenderStats />}
          {PERF_MODE && <PerfProbe />}
        </Canvas>
      )}

      {/* 3D 화면 위에 얹는 작은 안내 요소들 */}
      {/* H 키를 누르면 이 안의 것들이 모두 사라진다(사진 찍을 때). */}
      <div className={uiHidden ? 'ui-layer ui-layer-hidden' : 'ui-layer'}>
        <SoundControl />
        <TimeIcon />
        <KeyHints />
        {IS_TOUCH && <TouchControls />}
        <MusicCredits />
      </div>
      <HelpPanel />
      <Letter />
      <MapSelect />
      <SnowGlobeView />

      {/* 확인용: 주소 뒤에 ?debug=1 을 붙이면 서버 연결 상태를 알려 준다 */}
      {isDebugMode() && <ConnectionStatus />}
      {/* 확인용: ?bench=1 은 배율별로 한 장의 시간을 재서 표로, ?perf=1 은 걸어 다니는 동안 계기판으로 보여 준다 */}
      {PERF_MODE && <PerfPanel />}

      {/* 숨겨진 관리자 패널: 주소 뒤에 ?admin=1 을 붙였을 때만 나온다 */}
      {isAdminMode() && <AdminPanel />}

      {/* 모델을 받는 동안 화면을 덮는 로딩 화면. 다 받으면 저절로 걷힌다 */}
      {/* 버스를 타고 왔으면 로딩 화면 대신 버스 안 장면이 그 시간을 채운다 */}
      {CAME_BY_BUS ? <BusRide mapReady={mapReady} effects={effectsOn} /> : <LoadingScreen dataReady={ready} />}
    </>
  )
}
