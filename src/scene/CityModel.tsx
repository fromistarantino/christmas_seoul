/**
 * 흥인지문 일대의 실제 모델.
 * public/models/heunginjimun.glb 를 읽어 장면에 놓고, 눈이 쌓이는 효과와 밤 조명을 입힌다.
 *
 * 모델 안의 덩어리마다 '구간'과 '종류'가 덧붙임 정보(userData)로 적혀 있다.
 *   구간(group): gate(흥인지문) / near(40m 안) / mid(120m 안) / far(그 밖)
 *   종류(kind): tex(텍스처) / flat(단색) / glass(유리)
 */
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { Color, type Mesh, type MeshStandardMaterial } from 'three'
import { env } from './env'
import { addSnow, snowUniforms } from './snowMaterial'

const MODEL_URL = `${import.meta.env.BASE_URL}models/heunginjimun.glb`

/** 궁궐을 비추는 따뜻한 조명의 색 */
const FLOODLIGHT = new Color('#ffb070')

export function CityModel() {
  const { scene } = useGLTF(MODEL_URL)

  // 처음 한 번: 그림자 설정, 눈 재질, 문의 밤 조명 준비
  const gateMaterials = useMemo(() => {
    const gate: MeshStandardMaterial[] = []
    const seen = new Set<MeshStandardMaterial>()
    scene.traverse((object) => {
      const mesh = object as Mesh
      if (!mesh.isMesh) return
      const group = (mesh.userData.group as string | undefined) ?? 'near'
      // 그림자를 만드는 것은 걷는 구역 가까이의 것만(멀리 있는 것까지 계산하면 너무 무겁다).
      mesh.castShadow = group === 'gate' || group === 'near'
      mesh.receiveShadow = group !== 'far'
      // 모델은 움직이지 않으므로 매 프레임 위치를 다시 계산하지 않게 한다.
      mesh.matrixAutoUpdate = false
      mesh.updateMatrix()

      const material = mesh.material as MeshStandardMaterial
      if (seen.has(material)) return
      seen.add(material)
      // 밤의 분위기: 가까운 건물은 텍스처의 유리창에, 먼 건물은 칸칸이 창문 불빛을 켠다.
      // 그리고 가로등 빛이 번진 것처럼 전체가 따뜻하게 살짝 떠오르게 한다.
      const isGlass = material.transparent
      addSnow(material, {
        windows: group === 'gate' || isGlass ? undefined : material.map ? 'glass' : group === 'near' ? undefined : 'grid',
        streetGlow: group === 'gate' ? 0 : group === 'near' ? 0.22 : group === 'mid' ? 0.2 : 0.14,
      })

      if (group === 'gate' && !material.transparent) {
        // 밤에 조명을 받은 것처럼: 제 그림(텍스처)을 따뜻한 색으로 스스로 빛나게 한다.
        material.emissive = FLOODLIGHT.clone()
        if (material.map) material.emissiveMap = material.map
        else material.emissive.multiplyScalar(0.6)
        material.emissiveIntensity = 0
        gate.push(material)
      }
    })
    return gate
  }, [scene])

  useFrame(() => {
    snowUniforms.uSnowCover.value = env.snowCover
    snowUniforms.uLampLevel.value = env.lampLevel
    const glow = env.lampLevel * 1.1
    for (const material of gateMaterials) material.emissiveIntensity = glow
  })

  return <primitive object={scene} />
}

useGLTF.preload(MODEL_URL)
