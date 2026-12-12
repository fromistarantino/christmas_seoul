/**
 * 촬영용 휴대폰 틀: 컴퓨터 화면 한가운데에 휴대폰 크기(440 x 956, 아이폰 16 Pro Max)의 화면을 띄운다.
 *
 * 주소에 ?frame=phone 이 붙어 있으면 사이트 대신 이 틀이 뜨고, 틀 안에 같은 사이트를 ?film=phone 으로 연다.
 * 틀 안은 브라우저가 정말로 폭 440짜리 화면으로 다루므로, 글자와 버튼의 배치가 휴대폰에서 볼 때와 같다.
 * 화질은 컴퓨터 그대로다(input/device.ts). 관리자 패널의 "촬영"에서 켜고 끈다.
 *
 * 녹화할 때는 이 틀 안쪽만 잘라서 찍으면 된다. 바깥은 검은색이다.
 */

/** 아이폰 16 Pro Max의 화면 크기(CSS 픽셀) */
const WIDTH = 440
const HEIGHT = 956

/** 지금 주소에서 틀 표시를 떼고 휴대폰 화면 표시를 붙인, 틀 안에 띄울 주소 */
function innerUrl(): string {
  const url = new URL(window.location.href)
  url.searchParams.delete('frame')
  url.searchParams.set('film', 'phone')
  return url.toString()
}

export function mountPhoneFrame() {
  document.documentElement.style.background = '#000'
  document.body.style.cssText = 'margin:0;height:100vh;overflow:hidden;background:#000;display:grid;place-items:center'
  const root = document.getElementById('root')
  if (root) root.remove()

  const frame = document.createElement('iframe')
  frame.src = innerUrl()
  frame.title = '휴대폰 화면'
  frame.allow = 'autoplay; fullscreen'
  frame.style.cssText = `width:${WIDTH}px;height:${HEIGHT}px;border:0;display:block;background:#000;transform-origin:center center`
  document.body.appendChild(frame)

  const note = document.createElement('p')
  note.style.cssText = 'position:fixed;left:16px;bottom:12px;margin:0;color:rgba(255,255,255,0.4);font:12px/1.5 system-ui,"Malgun Gothic",sans-serif;white-space:pre-line'
  document.body.appendChild(note)

  // 창이 틀보다 작으면 줄여서 다 보이게 한다(줄이면 그만큼 흐려지므로, 될 수 있으면 F11로 창을 키워 100%로 찍는다).
  const fit = () => {
    const scale = Math.min(1, window.innerWidth / WIDTH, window.innerHeight / HEIGHT)
    frame.style.transform = scale < 1 ? `scale(${scale})` : ''
    const pixels = `${Math.round(WIDTH * scale * window.devicePixelRatio)} x ${Math.round(HEIGHT * scale * window.devicePixelRatio)}`
    note.textContent =
      `휴대폰 화면 ${WIDTH} x ${HEIGHT} (찍히는 크기 ${pixels}점)` +
      (scale < 1 ? `\n창이 작아서 ${Math.round(scale * 100)}%로 줄여 보여 주고 있어요. F11을 누르면 커져요` : '') +
      '\n화면을 한 번 누른 뒤 키보드로 움직여요 · 돌아가기: 관리자 패널의 "촬영"'
  }
  fit()
  window.addEventListener('resize', fit)

  // 키보드 입력이 틀 안으로 가도록 초점을 넘긴다.
  const focus = () => frame.contentWindow?.focus()
  frame.addEventListener('load', focus)
  window.addEventListener('focus', focus)
  window.addEventListener('pointerdown', focus)
}
