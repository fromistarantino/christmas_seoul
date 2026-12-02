/**
 * 임시 시점 조작: 제자리에 서서 마우스 드래그로 둘러본다.
 * 3단계에서 캐릭터와 3인칭 카메라가 생기면 이 파일은 없앤다.
 */
import { useMemo } from 'react'
import { OrbitControls } from '@react-three/drei'
import { Vector3 } from 'three'

/** 서 있는 자리: 광장 남쪽, 눈높이 */
export const START_POSITION = new Vector3(0, 2.4, 52)
/** 처음 바라보는 곳: 광화문 문루 */
const LOOK_AT = new Vector3(0, 12, -60)

export function TempLookControls() {
  // 회전 중심을 카메라 바로 앞에 두면, 주위를 도는 대신 고개를 돌리는 것처럼 움직인다.
  const target = useMemo(() => {
    const forward = LOOK_AT.clone().sub(START_POSITION).normalize()
    return START_POSITION.clone().addScaledVector(forward, 0.1)
  }, [])

  return (
    <OrbitControls
      makeDefault
      target={target}
      enableZoom={false}
      enablePan={false}
      // 음수로 두면 드래그한 방향으로 화면이 끌려온다.
      rotateSpeed={-0.35}
      // 땅속과 정수리 방향으로는 넘어가지 않게 한다.
      minPolarAngle={0.25}
      maxPolarAngle={Math.PI - 1.2}
    />
  )
}
