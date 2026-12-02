import { Suspense, useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { AdminPanel, isAdminMode } from './admin/AdminPanel'
import { audioEngine } from './audio/audioEngine'
import { Breath } from './character/Breath'
import { OtherCharacters } from './character/OtherCharacters'
import { Player } from './player/Player'
import { Atmosphere } from './scene/Atmosphere'
import { CityModel } from './scene/CityModel'
import { Effects } from './scene/Effects'
import { Fireworks } from './scene/Fireworks'
import { Footprints } from './scene/Footprints'
import { EnvDriver } from './scene/env'
import { loadSceneData, sceneData } from './scene/sceneData'
import { Snowfall } from './scene/Snowfall'
import { Snowmen } from './scene/Snowmen'
import { SparkleBursts } from './scene/SparkleBursts'
import { Buses } from './scene/props/Buses'
import { Cars } from './scene/props/Cars'
import { Cats } from './scene/props/Cats'
import { ChristmasTree } from './scene/props/ChristmasTree'
import { CityLights } from './scene/props/CityLights'
import { CityTrees } from './scene/props/CityTrees'
import { Decor } from './scene/props/Decor'
import { Hubs } from './scene/props/Hubs'
import { LampPosts } from './scene/props/LampPosts'
import { Steam } from './scene/props/Steam'
import { StringLights } from './scene/props/StringLights'
import { KeyHints } from './ui/KeyHints'
import { LoadingScreen } from './ui/LoadingScreen'
import { MusicCredits } from './ui/MusicCredits'
import { SoundControl } from './ui/SoundControl'
import { TimeIcon } from './ui/TimeIcon'
import { world } from './world/worldState'

/** 테스트용: 주소에 ?fx=0 을 붙이면 후처리 효과 없이 그린다 */
const EFFECTS_ON = new URLSearchParams(window.location.search).get('fx') !== '0'
/** 테스트용: 주소에 ?city=0 을 붙이면 큰 도시 모델 없이 소품만 그린다(빨리 뜬다) */
const CITY_ON = new URLSearchParams(window.location.search).get('city') !== '0'

export default function App() {
  // 걷는 구역 지도와 나무·불빛 자리를 먼저 읽은 뒤에 3D 화면을 띄운다.
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let cancelled = false
    loadSceneData().then(() => {
      if (cancelled) return
      // 테스트 버전: 다른 사람이 있는 느낌을 보기 위해 NPC 5명을 돌아다니게 한다.
      world.startNpcs(5)
      world.startCats()
      setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // 입장 버튼이 없으므로, 화면을 처음 누르거나 키를 누르는 순간 소리를 시작한다.
  // (브라우저는 사용자가 무언가 하기 전에는 소리를 못 내게 막는다)
  useEffect(() => {
    const start = () => {
      audioEngine.start()
      window.removeEventListener('pointerdown', start)
      window.removeEventListener('keydown', start)
    }
    window.addEventListener('pointerdown', start)
    window.addEventListener('keydown', start)
    return () => {
      window.removeEventListener('pointerdown', start)
      window.removeEventListener('keydown', start)
    }
  }, [])

  return (
    <>
      {ready && (
        // Canvas: 3D 장면이 그려지는 도화지. 이 안에 넣은 것이 3D 공간에 놓인다.
        <Canvas
          // 그림자를 켠다 (가장자리를 부드럽게 걸러 주는 방식)
          shadows="percentage"
          dpr={[1, 2]}
          camera={{ fov: 55, near: 0.1, far: 2000 }}
        >
          {/* 시간과 날씨를 읽어 이번 프레임의 환경 값을 계산한다 */}
          <EnvDriver />
          <Atmosphere />

          {/* 흥인지문 일대의 모델. 다 읽을 때까지는 로딩 화면이 가리고 있다 */}
          <Suspense fallback={null}>{CITY_ON && <CityModel />}</Suspense>
          {/* 모델 바깥으로 이어지는 눈 덮인 땅 */}
          <mesh rotation-x={-Math.PI / 2} position={[0, -0.2, 0]}>
            <planeGeometry args={[4000, 4000]} />
            <meshStandardMaterial color="#eef2f7" roughness={1} />
          </mesh>

          {/* 연말 소품 */}
          <CityLights />
          <LampPosts />
          <CityTrees />
          <ChristmasTree />
          <StringLights />
          <Steam sources={sceneData.steam} strength={0.5} />
          {/* 받은 에셋으로 놓는 장식. 모델을 읽는 동안에는 비어 있다 */}
          <Suspense fallback={null}>
            <Decor />
          </Suspense>
          {/* 머무는 자리: 모닥불, 포장마차, 드럼통 난로, 합주 자리 */}
          <Hubs />
          <Buses />
          <Suspense fallback={null}>
            <Cars />
          </Suspense>

          <Snowfall />
          {/* 캐릭터들과 그들이 만든 것 */}
          <Player />
          <OtherCharacters />
          {/* 추운 야외에서 캐릭터들의 입가에 서리는 김 */}
          <Breath />
          <Cats />
          <Snowmen />
          <Footprints />
          <SparkleBursts />
          {/* 자정의 불꽃놀이 */}
          <Fireworks />

          {EFFECTS_ON && <Effects />}
        </Canvas>
      )}

      {/* 3D 화면 위에 얹는 작은 안내 요소들 */}
      <SoundControl />
      <TimeIcon />
      <KeyHints />
      <MusicCredits />

      {/* 숨겨진 관리자 패널: 주소 뒤에 ?admin=1 을 붙였을 때만 나온다 */}
      {isAdminMode() && <AdminPanel />}

      {/* 모델을 받는 동안 화면을 덮는 로딩 화면. 다 받으면 저절로 걷힌다 */}
      <LoadingScreen dataReady={ready} />
    </>
  )
}
