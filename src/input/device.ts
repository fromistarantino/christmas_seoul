/**
 * 어떤 기기로 들어왔는지: 손가락으로 누르는 기기(스마트폰, 태블릿)인지 가린다.
 *
 * 터치 기기에서는
 *  - 화면에 조이스틱과 버튼이 나오고 키보드 안내는 숨는다 (ui/TouchControls.tsx)
 *  - 발열과 배터리를 아끼도록 화질과 1초에 그리는 장수의 기본값이 낮다 (scene/quality.ts, scene/frameRate.ts)
 *
 * 확인용: 주소에 ?touch=1 을 붙이면 컴퓨터에서도 터치 기기처럼, ?touch=0 이면 폰에서도 컴퓨터처럼 동작한다.
 *
 * 촬영용: 주소에 ?film=phone 을 붙이면 컴퓨터에서 '휴대폰으로 하는 것처럼 보이는 화면'이 된다.
 * 조이스틱과 버튼은 휴대폰과 같게 나오지만 화질은 컴퓨터 그대로이고, 키보드로 움직이면 조이스틱이 손가락으로 민 것처럼 따라 움직인다.
 * 관리자 패널의 "촬영"에서 켜고 끈다. ?frame=phone 은 그 화면을 휴대폰 크기(440x956)의 틀 안에 띄운다(film/phoneFrame.ts).
 */
const search = new URLSearchParams(window.location.search)

/** 컴퓨터에서 휴대폰처럼 보이게 찍는 중인지 (?film=phone) */
export const IS_PHONE_FILM = search.get('film') === 'phone'

function detectTouch(): boolean {
  if (IS_PHONE_FILM) return true
  const param = search.get('touch')
  if (param === '1') return true
  if (param === '0') return false
  // '주로 쓰는 입력이 손가락처럼 뭉툭한가'를 묻는다. 터치가 되는 노트북은 마우스가 주 입력이라 여기에 걸리지 않는다.
  return window.matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0
}

/** 손가락으로 누르는 기기인지 (접속해 있는 동안 바뀌지 않는다) */
export const IS_TOUCH = detectTouch()

/** 힘을 아껴야 하는 기기인지: 화질, 그림 크기, 1초에 그리는 장수를 낮춘다. 촬영용 휴대폰 화면은 컴퓨터가 그리므로 아끼지 않는다 */
export const IS_LOW_POWER = IS_TOUCH && !IS_PHONE_FILM

// 스타일(styles.css)이 기기에 맞는 배치를 고를 수 있게 표시를 남긴다.
if (IS_TOUCH) document.documentElement.classList.add('touch')
