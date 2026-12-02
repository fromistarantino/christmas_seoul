import { useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import type { Mesh } from 'three'

/**
 * 0단계 확인용 상자.
 * 3D 화면이 제대로 그려지는지 보기 위한 임시 물체이며, 1단계에서 지형과 하늘로 바뀐다.
 */
function TestBox() {
  const meshRef = useRef<Mesh>(null)

  // useFrame: 화면이 한 장 그려질 때마다(보통 1초에 60번) 실행된다.
  useFrame((_, delta) => {
    if (!meshRef.current) return
    meshRef.current.rotation.y += delta * 0.6
    meshRef.current.rotation.x += delta * 0.25
  })

  return (
    <mesh ref={meshRef}>
      <boxGeometry args={[1.4, 1.4, 1.4]} />
      {/* 따뜻한 전구색 재질 */}
      <meshStandardMaterial color="#ffb46b" emissive="#ff8a3d" emissiveIntensity={0.25} />
    </mesh>
  )
}

export default function App() {
  return (
    // Canvas: 3D 장면이 그려지는 도화지. 이 안에 넣은 것이 3D 공간에 놓인다.
    <Canvas camera={{ position: [0, 1.2, 5], fov: 50 }}>
      {/* 배경색: 짙은 겨울밤 남색 */}
      <color attach="background" args={['#0b1026']} />
      {/* 전체를 은은하게 밝히는 빛 */}
      <ambientLight intensity={0.5} color="#8fa3d9" />
      {/* 한 방향에서 비추는 따뜻한 빛 */}
      <directionalLight position={[3, 4, 5]} intensity={2} color="#ffd9a8" />
      <TestBox />
    </Canvas>
  )
}
