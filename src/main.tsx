import './styles.css'

// 프로그램의 시작점.
if (new URLSearchParams(window.location.search).get('frame') === 'phone') {
  // 촬영용: 사이트 대신 휴대폰 크기의 틀을 띄우고, 사이트는 그 틀 안에서 열린다(film/phoneFrame.ts).
  // 여기서는 사이트의 코드를 불러오지 않는다(불러오면 틀 밖에서도 서버에 한 번 더 접속하게 된다).
  void import('./film/phoneFrame').then((m) => m.mountPhoneFrame())
} else {
  void import('./start')
}
