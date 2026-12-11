/**
 * 화면의 모양에 맞춰 보는 넓이(화각)를 고친다.
 *
 * 카메라의 화각은 '위아래로 몇 도를 보는지'로 정한다. 그래서 폰을 세로로 들면 좌우로 보이는 폭이 아주 좁아져서,
 * 캐릭터만 크게 보이고 둘레가 잘 안 보인다. 화면이 세로로 길수록 화각을 넓혀서 좌우가 덜 답답하게 한다.
 */
import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { MathUtils, type PerspectiveCamera } from 'three'

/**
 * wide: 가로로 넓은 화면의 화각(도), tall: 세로로 긴 화면에서 넓힐 수 있는 한계.
 * 기본값은 걷는 화면의 것이다(버스 안은 조금 더 넓게 쓴다).
 */
export function ViewFit({ wide = 55, tall = 74 }: { wide?: number; tall?: number }) {
  const camera = useThree((state) => state.camera) as PerspectiveCamera
  const width = useThree((state) => state.size.width)
  const height = useThree((state) => state.size.height)

  useEffect(() => {
    if (!camera.isPerspectiveCamera || height === 0) return
    // 가로:세로가 1.2 이상이면 그대로, 0.5(폰을 세로로 든 모양)까지 서서히 넓힌다.
    const aspect = width / height
    camera.fov = MathUtils.lerp(tall, wide, MathUtils.smoothstep(aspect, 0.5, 1.2))
    camera.updateProjectionMatrix()
  }, [camera, width, height, wide, tall])

  return null
}
