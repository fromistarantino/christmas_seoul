/**
 * 도시의 실제 모델(흥인지문, 상가 골목, 청계천 일대).
 *
 * 걷는 구역이 넓어서 모델을 여러 파일로 나눠 두었다(scripts/build_model.py).
 *   city-base.glb              늘 받는 바탕: 흥인지문, 먼 곳, 그리고 각 구역의 '가벼운 판'
 *   city-district-r<줄>c<칸>.glb  에셋 전체를 150m 네모로 나눈 구역마다의 정밀한 판
 * 입장하는 자리가 있는 구역은 처음부터 받고, 나머지는 다가가면 받는다.
 * 구역에 다가가면 정밀한 판을 받아 가벼운 판과 바꿔 끼우고, 멀어지면 내려놓아 그래픽 메모리를 비운다.
 * 그래서 맵이 넓어져도 처음 받는 용량과 한 번에 그리는 양은 구역 몇 개만큼으로 유지된다.
 * 받은 구역의 그림(텍스처)은 한꺼번에 올리면 화면이 잠깐 멈추므로, 몇 장씩 나눠 그래픽 메모리에 올린 뒤에 바꿔 끼운다.
 * 스마트폰에서는 그림을 작게 줄여서 쓴다(textureDiet.ts).
 *
 * 모델 안의 덩어리마다 덧붙임 정보(userData)가 적혀 있다.
 *   구간(group): gate(흥인지문) / near(정밀한 판) / lo(가벼운 판) / mid(120m 안) / far(그 밖)
 *   종류(kind): tex(텍스처) / flat(단색) / glass(유리)
 *   구역(district): r0c0 같은 칸의 이름, G(흥인지문)
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { Color, Group, Sphere, type DataArrayTexture, type Material, type Mesh, type MeshStandardMaterial, type Object3D, type Texture } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { walkMeta } from '../world/walkArea'
import { env } from './env'
import { mapFile } from '../maps'
import { LANDMARK_POSITION } from './layout'
import { addSnow } from './snowMaterial'
import { viewPoint } from '../world/viewPoint'
import { IS_LOW_POWER } from '../input/device'
import { releaseAfterUpload, texturesOf, withTextureDiet } from './textureDiet'
import { mergeLightPieces } from './mergeLight'

const BASE_URL = mapFile('city-base.glb')
const districtUrl = (name: string) => mapFile(`city-district-${name}.glb`)

/** 구역의 정밀한 판을 받기 시작하는 거리, 가벼운 판과 바꿔 끼우는 거리, 내려놓는 거리 (m) */
// 스마트폰에서는 정밀한 판을 더 가까이 가서야 쓴다: 한 번에 그리는 덩어리 수와 그래픽 메모리가 줄어든다.
const LOAD_WITHIN = IS_LOW_POWER ? 78 : 95
const SHOW_WITHIN = IS_LOW_POWER ? 58 : 75
const UNLOAD_BEYOND = IS_LOW_POWER ? 110 : 170
/** 흥인지문을 정밀한 판으로 그리는 거리 (m). 더 멀면 가벼운 판으로 바꾼다 */
const GATE_DETAIL_WITHIN = IS_LOW_POWER ? 140 : 200

/** 가벼운 판의 덩어리를 합칠지 */
const MERGE_LIGHT = new URLSearchParams(window.location.search).get('merge') !== '0'

/** 받은 구역의 그림을 그래픽 메모리에 올리는 데 한 장면마다 쓰는 시간 (ms): 아직 멀 때 / 이미 바꿔 끼울 거리에 들어왔을 때 */
const UPLOAD_BUDGET_MS = 3
const UPLOAD_BUDGET_HURRY_MS = 10
/** 시간이 모자라도 한 장면에 적어도 이만큼은 올린다 (끝없이 미뤄지지 않게) */
const UPLOAD_AT_LEAST = 2

/** 안개가 끝나는 거리보다 이만큼(m) 더 먼 덩어리는 그리지 않는다. 카메라가 캐릭터에서 떨어져 있는 만큼의 여유 */
const FOG_MARGIN = 25

/** 궁궐을 비추는 따뜻한 조명의 색 */
const FLOODLIGHT = new Color('#ffb070')

/** 모델을 장면에 맞게 손본다: 그림자 설정, 눈과 따뜻한 빛, 창문 불빛. 문의 재질은 따로 모아 돌려준다. */
function prepare(scene: Object3D): MeshStandardMaterial[] {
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
    // 가로등 빛이 표면에 묻는 효과는 모든 재질에 함께 들어간다(snowMaterial.ts).
    const isGlass = material.transparent
    // 합친 가벼운 판은 그림을 '그림 묶음'에서 읽는다(mergeLight.ts).
    const mapLayers = material.userData.mapLayers as DataArrayTexture | undefined
    addSnow(material, {
      windows: group === 'gate' || isGlass ? undefined : material.map || mapLayers ? 'glass' : group === 'near' ? undefined : 'grid',
      mapLayers,
      // 새로 놓은 계단이 강가의 난간을 지나는 자리는 난간을 그리지 않는다.
      cut: true,
      // 차도와 횡단보도는 눈을 치운 것처럼 바닥이 드러난다.
      road: true,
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
  // 폰에서는 그래픽 메모리에 올라간 그림의 사본을 버린다.
  releaseAfterUpload(scene)
  return gate
}

/** 모델이 쓰던 그래픽 메모리를 비운다. */
function dispose(scene: Object3D) {
  scene.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    mesh.geometry.dispose()
    const material = mesh.material as Material & { map?: Texture | null }
    material.map?.dispose()
    material.dispose()
  })
}

/** 점에서 구역(네모 여럿)까지의 거리 */
function distanceToDistrict(x: number, z: number, rects: [number, number, number, number][]): number {
  let best = Infinity
  for (const [minX, maxX, minZ, maxZ] of rects) {
    best = Math.min(best, Math.hypot(Math.max(minX - x, x - maxX, 0), Math.max(minZ - z, z - maxZ, 0)))
  }
  return best
}

/** 가벼운 판의 덩어리 하나와, 그것을 감싸는 공(가운데와 반지름) */
interface LightPiece {
  mesh: Object3D
  x: number
  z: number
  radius: number
}

/** 덩어리를 감싸는 공을 구해 둔다(움직이지 않으므로 한 번만). */
function toPiece(mesh: Mesh): LightPiece {
  if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
  mesh.updateWorldMatrix(true, false)
  const sphere = new Sphere().copy(mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld)
  return { mesh, x: sphere.center.x, z: sphere.center.z, radius: sphere.radius }
}

/** 안개에 완전히 가려지는 거리 밖에 있는지 (그리면 안개 색으로만 칠해지므로 그리지 않아도 된다) */
function lostInFog(piece: LightPiece, x: number, z: number): boolean {
  return Math.hypot(piece.x - x, piece.z - z) - piece.radius > env.fogFar + FOG_MARGIN
}

interface District {
  name: string
  /** idle 받지 않음 / loading 받는 중 / warming 그림을 올리는 중 / ready 바꿔 끼울 수 있음 */
  state: 'idle' | 'loading' | 'warming' | 'ready'
  scene: Object3D | null
  /** 아직 그래픽 메모리에 올리지 않은 그림들 */
  pending: Texture[]
  /** 바탕 파일에 들어 있는, 이 구역의 가벼운 판 */
  light: LightPiece[]
}

export function CityModel() {
  const { gl } = useThree()
  const base = useGLTF(BASE_URL, true, true, withTextureDiet).scene
  // 처음부터 받는 구역: 입장하는 자리가 있는 곳 (걷는 구역 지도에 적혀 있다)
  const HOME_DISTRICT = walkMeta.home
  const home = useGLTF(districtUrl(HOME_DISTRICT), true, true, withTextureDiet).scene
  const holder = useRef<Group>(null)

  // 처음 한 번: 바탕과 첫 구역을 손보고, 구역별 가벼운 판을 찾아 둔다.
  const { gateMaterials, gateDetail, gateLight, backdrop, districts } = useMemo(() => {
    // 가벼운 판의 덩어리를 칸별로 합친다(그리기 횟수 줄이기). 주소에 ?merge=0 을 붙이면 합치지 않는다(견줄 때).
    if (MERGE_LIGHT) mergeLightPieces(base)
    const gateMaterials = prepare(base)
    prepare(home)
    const gateDetail: Object3D[] = []
    const gateLight: LightPiece[] = []
    /** 어느 구역에도 딸리지 않은 먼 배경 덩어리 */
    const backdrop: LightPiece[] = []
    const districts = new Map<string, District>()
    for (const name of Object.keys(walkMeta.districts)) {
      districts.set(name, { name, state: name === HOME_DISTRICT ? 'ready' : 'idle', scene: name === HOME_DISTRICT ? home : null, light: [], pending: [] })
    }
    base.traverse((object) => {
      const mesh = object as Mesh
      if (!mesh.isMesh) return
      const group = mesh.userData.group as string
      const district = mesh.userData.district as string
      const light = group === 'lo' ? districts.get(district)?.light : undefined
      if (group === 'gate') gateDetail.push(mesh)
      else if (group === 'lo' && district === 'G') gateLight.push(toPiece(mesh))
      else if (light) light.push(toPiece(mesh))
      else backdrop.push(toPiece(mesh))
    })
    return { gateMaterials, gateDetail, gateLight, backdrop, districts }
  }, [base, home, HOME_DISTRICT])

  const loader = useMemo(() => {
    const made = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    withTextureDiet(made)
    return made
  }, [])
  const timer = useRef(1)

  // 화면에서 사라질 때, 나중에 받은 구역들의 메모리를 비운다.
  useEffect(
    () => () => {
      for (const district of districts.values()) {
        if (district.scene && district.name !== HOME_DISTRICT) dispose(district.scene)
      }
    },
    [districts, HOME_DISTRICT],
  )

  useFrame((_, delta) => {
    const glow = env.lampLevel * 1.1
    for (const material of gateMaterials) material.emissiveIntensity = glow

    // 막 받은 구역의 그림을 몇 장씩 그래픽 메모리에 올린다. 다 올리면 바꿔 끼울 수 있다.
    const started = performance.now()
    for (const district of districts.values()) {
      if (district.state !== 'warming') continue
      const hurry = distanceToDistrict(viewPoint.x, viewPoint.z, walkMeta.districts[district.name]) < SHOW_WITHIN
      const budget = hurry ? UPLOAD_BUDGET_HURRY_MS : UPLOAD_BUDGET_MS
      for (let done = 0; done < UPLOAD_AT_LEAST || performance.now() - started < budget; done++) {
        const texture = district.pending.pop()
        if (!texture) {
          district.state = 'ready'
          break
        }
        gl.initTexture(texture)
      }
      break
    }

    // 1초에 세 번쯤: 내 캐릭터가 어느 구역에 가까운지 보고 모델을 바꿔 끼운다.
    timer.current += delta
    if (timer.current < 0.3) return
    timer.current = 0
    const me = viewPoint

    for (const district of districts.values()) {
      const distance = distanceToDistrict(me.x, me.z, walkMeta.districts[district.name])
      if (district.state === 'idle' && distance < LOAD_WITHIN) {
        // 가까이 왔다: 정밀한 판을 뒤에서 받아 온다(받는 동안에는 가벼운 판이 보인다).
        district.state = 'loading'
        loader.load(
          districtUrl(district.name),
          (gltf) => {
            prepare(gltf.scene)
            gltf.scene.visible = false
            district.scene = gltf.scene
            district.pending = texturesOf(gltf.scene)
            district.state = 'warming'
            holder.current?.add(gltf.scene)
          },
          undefined,
          () => {
            // 받지 못했으면 가벼운 판으로 계속 보여 주고, 조금 뒤 다시 다가올 때 다시 해 본다.
            district.state = 'idle'
          },
        )
      } else if ((district.state === 'ready' || district.state === 'warming') && district.name !== HOME_DISTRICT && distance > UNLOAD_BEYOND && district.scene) {
        // 멀어졌다: 정밀한 판을 내려놓아 그래픽 메모리를 비운다.
        holder.current?.remove(district.scene)
        dispose(district.scene)
        district.scene = null
        district.pending = []
        district.state = 'idle'
      }
      const detailed = district.state === 'ready' && distance < SHOW_WITHIN
      if (district.scene && district.scene.visible !== detailed) {
        district.scene.visible = detailed
        gl.shadowMap.needsUpdate = true
      }
      // 가벼운 판은 정밀한 판이 보이지 않을 때만, 그리고 안개에 완전히 가려지지 않았을 때만 그린다.
      for (const piece of district.light) piece.mesh.visible = !detailed && !lostInFog(piece, me.x, me.z)
    }
    for (const piece of backdrop) piece.mesh.visible = !lostInFog(piece, me.x, me.z)

    // 흥인지문: 멀리(청계천 동쪽 끝)에서는 가벼운 판으로 바꿔 그린다.
    const gateNear = LANDMARK_POSITION !== null && Math.hypot(me.x - LANDMARK_POSITION[0], me.z - LANDMARK_POSITION[1]) < GATE_DETAIL_WITHIN
    for (const mesh of gateDetail) mesh.visible = gateNear
    for (const piece of gateLight) piece.mesh.visible = !gateNear && !lostInFog(piece, me.x, me.z)
  })

  return (
    // 이름은 재는 도구(dev/perf.ts)가 도시 모델을 잠깐 숨겨 볼 때 찾는 데 쓴다.
    <group ref={holder} name="city-model">
      <primitive object={base} />
      <primitive object={home} />
    </group>
  )
}

useGLTF.preload(BASE_URL, true, true, withTextureDiet)
