import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'
import { applyDevParams } from './dev/devParams'

// 주소 뒤에 붙인 테스트용 옵션(?speed=60 등)을 적용한다.
applyDevParams()

// 프로그램의 시작점: index.html의 #root 안에 App을 그린다.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
