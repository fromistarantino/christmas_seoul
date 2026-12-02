import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Vite 설정 파일: 개발 서버와 빌드 방식을 정한다.
export default defineConfig({
  plugins: [react()],
  // 상대 경로로 빌드해서, 어떤 주소(하위 폴더 포함)에 올려도 파일을 찾을 수 있게 한다.
  base: './',
  server: {
    // 개발 서버 주소: http://localhost:5173
    port: 5173,
  },
})
