/**
 * 어떤 기기로 들어왔는지: 손가락으로 누르는 기기(스마트폰, 태블릿)인지 가린다.
 *
 * 터치 기기에서는
 *  - 화면에 조이스틱과 버튼이 나오고 키보드 안내는 숨는다 (ui/TouchControls.tsx)
 *  - 발열과 배터리를 아끼도록 화질과 1초에 그리는 장수의 기본값이 낮다 (scene/quality.ts, scene/frameRate.ts)
 *
 * 확인용: 주소에 ?touch=1 을 붙이면 컴퓨터에서도 터치 기기처럼, ?touch=0 이면 폰에서도 컴퓨터처럼 동작한다.
 */
function detectTouch(): boolean {
  const param = new URLSearchParams(window.location.search).get('touch')
  if (param === '1') return true
  if (param === '0') return false
  // '주로 쓰는 입력이 손가락처럼 뭉툭한가'를 묻는다. 터치가 되는 노트북은 마우스가 주 입력이라 여기에 걸리지 않는다.
  return window.matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0
}

/** 손가락으로 누르는 기기인지 (접속해 있는 동안 바뀌지 않는다) */
export const IS_TOUCH = detectTouch()

// 스타일(styles.css)이 기기에 맞는 배치를 고를 수 있게 표시를 남긴다.
if (IS_TOUCH) document.documentElement.classList.add('touch')
