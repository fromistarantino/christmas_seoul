import { Canvas } from '@react-three/fiber'
import { AdminPanel, isAdminMode } from './admin/AdminPanel'
import { Atmosphere } from './scene/Atmosphere'
import { Effects } from './scene/Effects'
import { OtherCharacters } from './character/OtherCharacters'
import { Player } from './player/Player'
import { EnvDriver } from './scene/env'
import { Snowfall } from './scene/Snowfall'
import { Snowmen } from './scene/Snowmen'
import { SparkleBursts } from './scene/SparkleBursts'
import { TempTerrain } from './scene/TempTerrain'
import { ChristmasTree } from './scene/props/ChristmasTree'
import { SnowPiles } from './scene/props/SnowPiles'
import { StreetLamps } from './scene/props/StreetLamps'
import { StringLights } from './scene/props/StringLights'
import { KeyHints } from './ui/KeyHints'
import { SoundControl } from './ui/SoundControl'
import { TimeIcon } from './ui/TimeIcon'
import { world } from './world/worldState'

// 테스트 버전: 다른 사람이 있는 느낌을 보기 위해 NPC 5명을 돌아다니게 한다.
world.startNpcs(5)

export default function App() {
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
        <TempTerrain />

        {/* 연말 소품 */}
        <StreetLamps />
        <StringLights />
        <ChristmasTree />
        <SnowPiles />

        <Snowfall />
        {/* 캐릭터들과 그들이 만든 것 */}
        <Player />
        <OtherCharacters />
        <Snowmen />
        <SparkleBursts />

        <Effects />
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
