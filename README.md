# 광화문의 연말 (가칭)

눈 내리는 광화문 일대에 작고 귀여운 캐릭터로 들어와, 말 없이 머무는 3D 웹사이트.
전체 기획은 [PROJECT_BRIEF.md](./PROJECT_BRIEF.md)에 있다.

## 사이트 주소

main 브랜치에 커밋이 올라오면 1~2분 뒤 아래 주소에 자동으로 게시된다.

https://fromistarantino.github.io/christmas_seoul/

## 내 컴퓨터에서 실행하기

Node.js(자바스크립트 실행 프로그램)와 git이 설치되어 있어야 한다.

```bash
npm install
```

```bash
npm run dev
```

그다음 Chrome에서 `http://localhost:5173`을 연다.

## 폴더 구조

```
├─ PROJECT_BRIEF.md     프로젝트 지시서
├─ assets-original/     원본 스케치업 파일 (저장소에 올라가지 않음)
├─ assets-work/         Blender에서 내보낸 큰 glb (저장소에 올라가지 않음)
├─ public/
│  ├─ models/           최적화가 끝난 작은 glb
│  └─ audio/            크리스마스 음악과 환경음
├─ scripts/             모델 분석/최적화 스크립트 (6단계에서 추가)
└─ src/                 코드
```

## 진행 상황

- [x] 0단계: 프로젝트 생성, 빈 3D 화면
- [ ] 1단계: 임시 지형 + 하늘, 해, 달, 30분 시간 흐름
- [ ] 2단계: 조명, 안개, 눈, 음악
- [ ] 3단계: 캐릭터 이동과 카메라
- [ ] 4단계: 몸짓, 눈사람, NPC
- [ ] 5단계: 관리자 패널
- [ ] 6단계: 광화문 모델 변환, 구역 확정, 최적화, 교체
- [ ] 7단계: 입장 화면, 로딩 화면, 음악 크레딧
- [ ] 8단계: 배포와 동시 접속 전환
