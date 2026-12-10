# 크레딧

이 사이트에 쓰인 외부 에셋의 출처와 라이선스다. 에셋을 더하거나 빼면 이 문서도 함께 고친다.

## 3D 모델

| 이름 | 제작자 | 라이선스 | 출처 | 위치 |
|---|---|---|---|---|
| Holiday Kit (2.0) | Kenney | CC0 1.0 | https://www.kenney.nl | `public/models/holiday/` |
| Christmas Tree 2 | rhcreations | CC BY 4.0 | https://sketchfab.com/3d-models/christmas-tree-2-7529dc05f04847b798f2ee89bc4dd5ca | `public/models/props/christmas-tree.glb` |
| Bench | Ev Amitay | CC0 또는 CC-BY | Poly Pizza (https://poly.pizza/m/dOSjmdmKaxi) | `public/models/props/bench.glb` |
| Bonfire | Quaternius | CC0 또는 CC-BY | Poly Pizza (https://poly.pizza/m/Azj9hJwwwG) | `public/models/props/bonfire.glb` |
| Christmas Scene Tutorial | Alex Safayan | CC0 또는 CC-BY | Poly Pizza (https://poly.pizza/m/aEdOj4cwMvU) | `public/models/props/christmas-scene.glb` |
| Park Bench | Sammy | CC0 또는 CC-BY | Poly Pizza (https://poly.pizza/m/3ytbP2GLb0b) | `public/models/props/park-bench.glb` |
| Snow Man | FloopBadModels123 | CC0 또는 CC-BY | Poly Pizza (https://poly.pizza/m/YNldbeNRzs) | `public/models/props/snowman.glb` |
| Public Transport Pack (Bus, SchoolBus, Taxi, Ambulance, Train, Bicycle 등 12개) | Quaternius | CC0 또는 CC-BY | https://quaternius.com/packs/publictransport.html | `public/models/vehicles/` |

- 흥인지문 일대의 배경 모델(`public/models/heunginjimun.glb`)은 에이콘3D에서 무료로 제공하는 서울 에셋(DP2)을 줄여 만든 것이다. 원본은 저장소에 넣지 않는다.
- 반포 한강공원 일대의 배경 모델(`public/maps/banpo/`)은 사이트의 주인이 가지고 있는 서울 에셋(BP_2013)을 줄여 만든 것이다. 원본은 저장소에 넣지 않는다.
  파일의 이름과 층의 짜임이 흥인지문 에셋(DP2)과 같은 묶음으로 보이지만, **출처와 라이선스는 아직 주인의 확인을 받지 못했다(확인 필요).**
- 여의도 한강공원 일대의 배경 모델(`public/maps/yeouido/`)은 사이트의 주인이 가지고 있는 서울 에셋(YH2_2013)을 줄여 만든 것이다. 원본은 저장소에 넣지 않는다.
  이것도 같은 묶음으로 보이지만, **출처와 라이선스는 아직 주인의 확인을 받지 못했다(확인 필요).**
- Poly Pizza에서 받은 모델과 Quaternius 꾸러미는 내려받을 때 저장해 둔 자료로 CC0 또는 CC-BY임을 확인했다. 어느 쪽이든 문제없도록 모두 제작자를 표시한다.
- Christmas Tree 2는 CC BY 4.0이라 사이트에 쓰는 동안 제작자 표시가 필수다.

## 음악

| 곡명 | 작곡가 | 라이선스 | 출처 |
|---|---|---|---|
| Jazzy Christmas | 99Instrumentals | Pixabay Content License | Pixabay Music (곡 ID 642096) |
| Christmas Jazz | AtlasAudio | Pixabay Content License | Pixabay Music (곡 ID 621548) |
| O Christmas Tree | EvolvingVibes | Pixabay Content License | Pixabay Music (곡 ID 632354) |
| Jazz Christmas Theme | MickeysCat | Pixabay Content License | Pixabay Music (곡 ID 644339) |
| Winter Jazz | No-Copyright-Music-2026 | Pixabay Content License | Pixabay Music (곡 ID 632290) |
| Jazz Christmas | Pulsebox | Pixabay Content License | Pixabay Music (곡 ID 432315) |
| Christmas | Tunetank | Pixabay Content License | Pixabay Music (곡 ID 347469) |

- 곡명과 작곡가는 파일 이름에서 옮겨 적은 것이다.
- 환경음(도시 소음, 종소리, 눈 밟는 소리, 장작 소리, 지글거림, 차 소리, 불꽃 소리)은 음원 파일 없이 코드로 만든다.
- 거리 합주의 곡은 저작권이 끝난 캐럴이다: Jingle Bells(James Lord Pierpont, 1857), Stille Nacht/고요한 밤(Franz Xaver Gruber, 1818),
  Deck the Halls(웨일스 전래 곡). 음표를 직접 적어 코드로 소리 낸다(`src/world/ensemble.ts`).

## 코드 라이브러리

- 화면: three.js, React, @react-three/fiber, @react-three/drei, postprocessing (모두 MIT)
- 방 서버: ws (MIT)
