/**
 * 그래픽 장치가 초기화됐다가 돌아오면(폰에서 메모리가 모자랄 때, 다른 앱에 다녀왔을 때 가끔 일어난다) 페이지를 새로 연다.
 *
 * 폰에서는 그래픽 메모리에 올린 그림의 사본을 버려 두기 때문에(textureDiet.ts), 초기화된 뒤에는 그림을 다시 올릴 수 없다.
 * 새로 열면 모든 것을 처음부터 다시 받아 올린다. 새로 열기가 되풀이되지 않도록 1분에 한 번만 한다.
 */
import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { TEXTURE_DIET } from './textureDiet'

const STAMP_KEY = 'christmas-seoul-context-reload'
const AT_MOST_EVERY_MS = 60_000

export function ContextGuard() {
  const canvas = useThree((state) => state.gl.domElement)
  useEffect(() => {
    if (!TEXTURE_DIET) return
    const onRestored = () => {
      try {
        const last = Number(window.sessionStorage.getItem(STAMP_KEY) ?? 0)
        if (Date.now() - last < AT_MOST_EVERY_MS) return
        window.sessionStorage.setItem(STAMP_KEY, String(Date.now()))
      } catch {
        // 기억해 둘 수 없으면 되풀이될 수 있으므로 새로 열지 않는다.
        return
      }
      window.location.reload()
    }
    canvas.addEventListener('webglcontextrestored', onRestored)
    return () => canvas.removeEventListener('webglcontextrestored', onRestored)
  }, [canvas])
  return null
}
