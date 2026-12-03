# 스크립트

광화문 모델을 웹용으로 바꾸는 도구 모음. 다시 실행할 수 있게 저장소에 남겨 둔다.

## blender/skp_scan.py (1차: 훑어보기)

Blender 안에서 실행한다. SketchUp Importer 애드온의 skp 읽기 부품만 빌려 써서
스케치업 파일을 직접 읽고, 통계와 위에서 내려다본 지도를 뽑는다.
Blender 안에 물체를 만들지 않으므로 큰 파일도 빨리 끝난다.

준비물: Blender 5.1, SketchUp Importer 애드온 0.27 (설치하고 켜 둔 상태)

1. Blender의 Scripting 탭에서 새 글을 만들고 이 파일 내용을 붙여 넣는다.
2. ▶(Run Script)를 누르고, 뜨는 창에서 skp 파일을 고른다.
3. skp 파일 옆에 `christmas_scan_<파일이름>` 폴더가 생긴다.
   - `scan.json`: 재질, 레이어, 부품별 통계, 전체 크기
   - `scan.npz`: 높이 지도와 재질 지도
   - `plan_preview.png`: 평면도 미리보기

애드온으로 그냥 가져오기(File > Import)를 하면 본편처럼 부품이 수십만 개인 파일은
몇 시간이 걸린다. 물체 수가 2배가 되면 시간이 4배로 느는 방식이기 때문이다.

## blender/skp_export.py (2차: 내보내기)

Blender 안에서 실행한다. skp의 모양, 배치, 재질, 텍스처를 작게 압축한 묶음으로 뽑는다.
같은 부품은 한 번만 담고 놓인 자리만 따로 적어서, 본편 전체가 수십 MB에 들어간다.
텍스처는 걷는 구역에서 먼 것일수록 작게 줄인다(40m 안 1024, 120m 안 512, 300m 안 256, 그 밖 64 화소).

실행 방법은 skp_scan.py와 같다. skp 파일 옆에 `christmas_export_<파일이름>` 폴더가 생기고,
그 안의 `upload` 폴더에 18MB씩 나눈 전달용 파일이 들어 있다.
나눈 파일을 순서대로 이어 붙이면 zip 파일 하나가 된다.

## build_model.py (4차: 웹용 모델을 구역별로 나눠 만들기)

내보낸 묶음을 읽어 걷는 곳 주변만 남기고, 멀수록 가볍게 줄여 glTF로 만든다.
걸을 수 있는 구역의 격자 지도, 나무 자리, 가로등 불빛 자리도 함께 만든다.

```bash
python scripts/build_model.py <묶음의 data 폴더> <훑어보기 폴더> <작업 폴더>
```

작업 폴더에 `base`, `district-A`, `district-B`, `district-S1`, `district-S2` 다섯 폴더가 생긴다. 폴더마다 압축한다.

```bash
npx @gltf-transform/cli webp <작업 폴더>/base/scene.gltf step1.glb --quality 78
```

```bash
npx @gltf-transform/cli meshopt step1.glb public/models/city-base.glb --level medium
```

(나머지 네 폴더도 같은 방법으로 `city-district-A.glb` 같은 이름으로 만든다.)

그다음 작업 폴더의 walk.png, walk.json, trees.json, lights.json을 `public/models/`로,
walk-mask.bin을 `server/`로 옮긴다.

### 걷는 곳을 정하는 방법

스크립트 위쪽의 설정에 도형으로 적혀 있다(모두 skp 좌표, m).

| 설정 | 뜻 |
|---|---|
| `WALK_ZONE` | 걷는 구역을 감싸는 네모. 격자 지도가 덮는 범위 |
| (자동) | 흥인지문이 선 섬: 광장과 이어진 '차도가 아닌 바닥' |
| `STREAM_BELT` | 이 안의 '차도가 아닌 바닥'(청계천 양쪽 보도, 다리)을 걷는 곳으로 받아들인다 |
| `ALLEY_BLOCK`, `ALLEY_MOUTH` | 아스팔트지만 걸어도 되는 곳(상가 골목) |
| `CROSSWALKS` | 차도를 건너는 자리. 차는 사람이 건너는 동안 이 앞에서 멈춘다 |
| `CHANNEL` | 청계천 물길. 이 안에서는 '가장 위의 평평한 면'이 바닥이라, 에셋의 계단과 비탈길을 그대로 따라 걷는다 |
| `EXTRA_STAIRS` | 새로 놓는 계단(동쪽 끝). 모양은 사이트의 코드가 만든다 |
| `TALL_M`, `TALL_WEST_LIMIT` | 카메라가 못 들어가는 '높은 건물'의 기준: 지붕이 바닥보다 이만큼(m) 넘게 높은 곳 |
| `FORCE_OPEN` | 문턱 때문에 막힌 것으로 잘못 읽힌 자리를 열어 준다(걷는 다리의 어귀) |
| `DISTRICTS` | 모델을 나눠 담는 구역 |

- 옆 칸과의 높이 차가 0.5m를 넘으면 이어지지 않은 것으로 본다. 그래서 축대 위아래는 계단으로만 오간다.
- 자리를 고칠 때는 `WALK_DEBUG="x,y;x,y"`(그 칸이 왜 걸을 수 있거나 없는지), `WALK_PROBE="서,동,남,북"`(막힌 것이 없는 띠 찾기)을
  환경 변수로 주고 돌려 보면 된다. 결과 그림은 작업 폴더의 walk_preview.png.

### 가볍게 만드는 방법

- 구간: 문(gate), 걷는 곳에서 40m 안(near), 120m 안(mid), 그 밖(far). 멀수록 큰 덩어리만 남기고 더 많이 줄인다.
- near는 구역별 파일로 나뉘고, 같은 것의 '가벼운 판'(lo)이 base에 들어 있다. 사이트는 가까운 구역만 정밀한 판으로 바꿔 끼운다.
- 난간의 살이나 시장의 물건처럼 잘게 나뉜 조각은 모서리를 무시하고 과감히 줄인다(`simplify_by_position`). 수만 개가 놓여 있어서 효과가 크다.
- 텍스처는 걷는 곳에 가깝고 넓게 쓰인 것만 크게(512), 조금 쓰인 것은 작게(256, 128) 담는다.
- 먼 건물은 텍스처 없이 단색으로 칠해 하나로 합친다. 밤의 창문 불빛은 화면에서 그린다.
- 결과(2026-12): 걷는 땅 17,900㎡. base 19.7MB + A 5.2MB(처음 받는 것) + B 0.5MB + S1 6.0MB + S2 6.2MB.
  삼각형은 base 97만 + A 27만 + B 0.7만 + S1 20만 + S2 24만 (원본을 전부 펼치면 3,150만)

필요한 것: numpy, pillow, scipy, meshoptimizer

## scan_plan.py (평면도 그리기)

훑어보기 결과로 전체 평면도와 문 주변 확대 그림을 그린다. 걸을 수 있는 바닥을 색으로 칠한다.

```bash
python scripts/scan_plan.py <scan 폴더> <그림 저장 폴더> <한글 글꼴 파일>
```

필요한 것: numpy, pillow, scipy

## blender/tests/fake_sketchup.py

skp 읽기 부품은 Windows에서만 돌아가서, 같은 모양의 흉내 모듈로 스크립트를 시험한다.

## 받은 에셋 꾸러미 다루기

- 3D 에셋의 출처와 라이선스는 `public/models/credits.json`에 적는다. 확인되지 않은 것은 저장소에 넣지 않는다.
- glb가 아닌 꾸러미(Blend, FBX, OBJ)는 Blender로 glb로 바꾼다. OBJ와 FBX에는 색이 빠져 있는 경우가 있어서,
  그럴 때는 Blend 파일을 열어 재질의 색을 읽은 뒤 내보낸다(파일 안의 스크립트는 실행하지 않는다).
- 큰 모델은 `gltf-transform`의 resize, webp, meshopt 순서로 줄인다.
