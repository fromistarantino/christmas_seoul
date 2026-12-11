/**
 * 프로필 사진 찍기 (사이트에는 들어가지 않는 도구).
 *
 * 사이트의 캐릭터를 산타 옷차림으로 한 명만 세워 놓고 정면에서 보여 준다.
 * `npx vite`로 띄운 뒤 /portrait.html 을 열어 #shot 네모를 찍으면 프로필 사진이 된다.
 * 옷 색과 표정은 아래 LOOK과 motion 값을 바꾸면 된다.
 */
import { useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Mesh, MeshStandardMaterial, TorusGeometry, type CircleGeometry, type SphereGeometry } from 'three'
import { Character, createMotion } from '../character/Character'

/** 산타 옷: 빨간 외투와 빨간 털모자(흰 털 테두리와 방울은 모자에 원래 있다), 흰 목도리 */
const LOOK = { coatColor: '#c8322c', hatColor: '#c8322c', scarfColor: '#f6f2ea' }

const motion = createMotion()
// 발그레한 볼. 입은 아래의 SmallSmile이 작은 미소로 바꿔 그린다.
motion.flush = 0.5

/**
 * 작은 미소: 사이트의 캐릭터에는 '점 입'과 '활짝 웃는 입'만 있어서, 사진용으로 입꼬리가 살짝 올라간 가는 곡선을 얼굴에 붙인다.
 * 캐릭터가 그려진 뒤에 돌면서(이 컴포넌트가 캐릭터보다 뒤에 놓여 있다) 원래의 입 둘은 숨긴다.
 */
function SmallSmile() {
  const scene = useThree((state) => state.scene)
  const smile = useMemo(() => {
    const arc = Math.PI * 0.78
    const mesh = new Mesh(new TorusGeometry(0.045, 0.0075, 8, 20, arc), new MeshStandardMaterial({ color: '#5c2a26', roughness: 0.6 }))
    // 고리의 아래쪽 조각이 보이게 돌린다(입꼬리가 올라간 모양)
    mesh.rotation.set(0.42, 0, Math.PI + (Math.PI - arc) / 2)
    mesh.position.set(0, -0.118, 0.338)
    return mesh
  }, [])
  useFrame(() => {
    scene.traverse((object) => {
      const mesh = object as Mesh
      if (!mesh.isMesh || mesh === smile) return
      const shape = (mesh.geometry as SphereGeometry | CircleGeometry).parameters as { radius?: number } | undefined
      const isDot = mesh.geometry.type === 'SphereGeometry' && shape?.radius === 0.018
      const isGrin = mesh.geometry.type === 'CircleGeometry' && shape?.radius === 0.075
      if (!isDot && !isGrin) return
      mesh.visible = false
      if (isDot && smile.parent !== mesh.parent) mesh.parent?.add(smile)
    })
  })
  return null
}

// 배경에 흩어진 눈송이와 먼 불빛 (자리는 늘 같다)
const shot = document.getElementById('shot')!
for (let i = 0; i < 46; i++) {
  const r = (n: number) => {
    const s = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453
    return s - Math.floor(s)
  }
  const dot = document.createElement('div')
  dot.className = 'dot'
  const far = r(3) < 0.35
  const size = far ? 14 + r(4) * 22 : 4 + r(4) * 7
  dot.style.cssText = `left:${r(1) * 100}%;top:${r(2) * 100}%;width:${size}px;height:${size}px;opacity:${far ? 0.16 : 0.75};filter:blur(${far ? 5 : 0.6}px);${far && r(5) < 0.5 ? 'background:#ffd9a0;' : ''}`
  shot.insertBefore(dot, shot.firstChild)
}

createRoot(document.getElementById('root')!).render(
  <Canvas dpr={2} gl={{ alpha: true, antialias: true, preserveDrawingBuffer: true }} flat camera={{ fov: 24, near: 0.1, far: 50, position: [0, 1.07, 3.55] }} onCreated={({ camera }) => camera.lookAt(0, 1.07, 0)}>
    <ambientLight intensity={1.08} color="#fff1e2" />
    <directionalLight position={[-2, 3, 4]} intensity={1.3} color="#fff3e0" />
    <directionalLight position={[3, 2, -3]} intensity={0.6} color="#9fb6ff" />
    {/* 몸을 돌리지 않고 카메라를 똑바로 본다 */}
    <group>
      <Character look={LOOK} motion={motion} hideName />
    </group>
    <SmallSmile />
  </Canvas>,
)
