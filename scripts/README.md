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

## scan_plan.py (평면도 그리기)

훑어보기 결과로 전체 평면도와 문 주변 확대 그림을 그린다. 걸을 수 있는 바닥을 색으로 칠한다.

```bash
python scripts/scan_plan.py <scan 폴더> <그림 저장 폴더> <한글 글꼴 파일>
```

필요한 것: numpy, pillow, scipy

## blender/tests/fake_sketchup.py

skp 읽기 부품은 Windows에서만 돌아가서, 같은 모양의 흉내 모듈로 스크립트를 시험한다.
