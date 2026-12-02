import { Suspense, useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { AdminPanel, isAdminMode } from './admin/AdminPanel'
import { OtherCharacters } from './character/OtherCharacters'
import { Player } from './player/Player'
import { Atmosphere } from './scene/Atmosphere'
import { CityModel } from './scene/CityModel'
import { Effects } from './scene/Effects'
import { EnvDriver } from './scene/env'
import { loadSceneData } from './scene/sceneData'
import { Snowfall } from './scene/Snowfall'
import { Snowmen } from './scene/Snowmen'
import { SparkleBursts } from './scene/SparkleBursts'
import { ChristmasTree } from './scene/props/ChristmasTree'
import { CityLights } from './scene/props/CityLights'
import { CityTrees } from './scene/props/CityTrees'
import { KeyHints } from './ui/KeyHints'
import { SoundControl } from './ui/SoundControl'
import { TimeIcon } from './ui/TimeIcon'
import { world } from './world/worldState'

export default function App() {
  // 걷는 구역 지도와 나무·불빛 자리를 먼저 읽은 뒤에 3D 화면을 띄운다.
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let cancelled = false
    loadSceneData().then(() => {
      if (cancelled) return
      // 테스트 버전: 다른 사람이 있는 느낌을 보기 위해 NPC 5명을 돌아다니게 한다.
      world.startNpcs(5)
      setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  if (!ready) return null

  return (
    <>
      {/* Canvas: 3D 장면이 그려지는 도화지. 이 안에 넣은 것이 3D 공간에 놓인다. */}
      <Canvas
        // 그림자를 켠다 (가장자리를 부드럽게 걸러 주는 방식)
        shadows="percentage"
        dpr={[1, 2]}
        camera={{ fov: 55, near: 0.1, far: 2000 }}
      >
        {/* 시간과 날씨를 읽어 이번 프레임의 환경 값을 계산한다 */}
        <EnvDriver />
        <Atmosphere />

        {/* 흥인지문 일대의 모델. 다 읽을 때까지는 하늘과 캐릭터만 보인다 */}
        <Suspense fallback={null}>
          <CityModel />
        </Suspense>
        {/* 모델 바깥으로 이어지는 눈 덮인 땅 */}
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.2, 0]}>
          <planeGeometry args={[4000, 4000]} />
          <meshStandardMaterial color="#eef2f7" roughness={1} />
        </mesh>

        {/* 연말 소품 */}
        <CityLights />
        <CityTrees />
        <ChristmasTree />

        <Snowfall />
        {/* 캐릭터들과 그들이 만든 것 */}
        <Player />
        <OtherCharacters />
        <Snowmen />
        <SparkleBursts />

        {/* 테스트용: 주소에 ?fx=0 을 붙이면 후처리 효과 없이 그린다 */}
        {new URLSearchParams(window.location.search).get('fx') !== '0' && <Effects />}
      </Canvas>

      {/* 3D 화면 위에 얹는 작은 안내 요소들 */}
      <SoundControl />
      <TimeIcon />
      <KeyHints />

      {/* 숨겨진 관리자 패널: 주소 뒤에 ?admin=1 을 붙였을 때만 나온다 */}
      {isAdminMode() && <AdminPanel />}
    </>
  )
}
