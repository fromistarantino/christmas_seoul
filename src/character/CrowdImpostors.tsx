/**
 * 멀리 있는 캐릭터들: 같은 모양의 가벼운 판을 한꺼번에 묶어 그린다.
 *
 * 자세히 그리는 캐릭터(Character)와 같은 생김새(둥근 몸, 큰 머리, 털모자, 목도리)지만
 * 팔다리가 따로 움직이지 않고, 걸을 때 몸 전체가 뒤뚱거린다. 도형 묶음 셋으로 수백 명을 그린다.
 *  - 몸: 외투, 얼굴, 신발, 모자의 털 (모두 같은 색)
 *  - 모자와 장갑: 캐릭터마다 다른 색
 *  - 목도리: 캐릭터마다 다른 색
 *  - 발밑의 둥근 그림자
 * 누구를 이렇게 그릴지는 crowd.ts가 정한다.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BoxGeometry,
  BufferAttribute,
  CircleGeometry,
  Color,
  Euler,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type InstancedMesh,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { env } from '../scene/env'
import { addSnow } from '../scene/snowMaterial'
import { getShown } from '../world/bikes'
import { viewPoint } from '../world/viewPoint'
import { groundHeight } from '../world/walkArea'
import { world } from '../world/worldState'
import { crowd } from './crowd'

/** 한꺼번에 그릴 수 있는 가장 많은 수 (방 하나의 정원보다 넉넉하게) */
const CAPACITY = 512
/** 누구를 자세히 그릴지 다시 정하는 간격(초) */
const RERANK_SECONDS = 0.3
/** 이 거리(m)보다 먼 캐릭터는 그리지 않는다 (작아서 보이지 않는다) */
const DRAW_WITHIN = 260

// Character.tsx의 색과 같다.
const COAT = '#c99f76'
const SKIN = '#ffe1c6'
const FLUFF = '#fbf8f2'
const BOOTS = '#5a3d2e'
const FACE = '#3a2a25'

interface PartOptions {
  at: [number, number, number]
  scale?: [number, number, number]
  turn?: [number, number, number]
  /** 꼭짓점마다 칠할 색. 없으면 칠하지 않는다(캐릭터마다 다른 색을 따로 입히는 묶음) */
  color?: string
}

/** 도형 하나를 제자리에 놓고, 색이 있으면 꼭짓점에 칠한다. */
function part(geometry: BufferGeometry, { at, scale = [1, 1, 1], turn = [0, 0, 0], color }: PartOptions): BufferGeometry {
  geometry.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...scale)))
  if (color) {
    const c = new Color(color)
    const count = geometry.getAttribute('position').count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) colors.set([c.r, c.g, c.b], i * 3)
    geometry.setAttribute('color', new BufferAttribute(colors, 3))
  }
  return geometry
}

/** 머리는 몸에서 이만큼 위에 있다 (Character.tsx와 같다) */
const HEAD_Y = 0.98

function buildGeometries() {
  const body = mergeGeometries([
    // 신발
    part(new SphereGeometry(0.11, 8, 6), { at: [-0.15, 0.08, 0], scale: [1, 0.7, 1.3], color: BOOTS }),
    part(new SphereGeometry(0.11, 8, 6), { at: [0.15, 0.08, 0], scale: [1, 0.7, 1.3], color: BOOTS }),
    // 외투
    part(new SphereGeometry(0.33, 12, 9), { at: [0, 0.4, 0], scale: [1.02, 0.96, 0.95], color: COAT }),
    // 얼굴과 눈
    part(new SphereGeometry(0.36, 14, 10), { at: [0, HEAD_Y, 0], scale: [1.05, 1, 1], color: SKIN }),
    part(new SphereGeometry(0.042, 6, 5), { at: [-0.155, HEAD_Y - 0.06, 0.318], scale: [1, 1.25, 0.6], color: FACE }),
    part(new SphereGeometry(0.042, 6, 5), { at: [0.155, HEAD_Y - 0.06, 0.318], scale: [1, 1.25, 0.6], color: FACE }),
    // 모자의 털 테두리와 방울
    part(new TorusGeometry(0.365, 0.075, 6, 14), { at: [0, HEAD_Y + 0.15, -0.02], scale: [1.04, 1, 1], turn: [Math.PI / 2, 0, 0], color: FLUFF }),
    part(new SphereGeometry(0.11, 8, 6), { at: [0, HEAD_Y + 0.55, -0.02], color: FLUFF }),
  ])
  const hat = mergeGeometries([
    // 털모자
    part(new SphereGeometry(0.385, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), { at: [0, HEAD_Y + 0.13, -0.02], scale: [1.04, 1, 1] }),
    // 벙어리장갑
    part(new SphereGeometry(0.09, 8, 6), { at: [-0.37, 0.42, 0] }),
    part(new SphereGeometry(0.09, 8, 6), { at: [0.37, 0.42, 0] }),
  ])
  const scarf = mergeGeometries([
    part(new TorusGeometry(0.2, 0.085, 6, 12), { at: [0, 0.66, 0], turn: [Math.PI / 2, 0, 0] }),
    // 앞으로 늘어진 끝자락
    part(new BoxGeometry(0.13, 0.3, 0.06), { at: [0.13, 0.5, 0.26], turn: [0.25, 0, -0.15] }),
  ])
  // 발밑의 둥근 그림자 (Character.tsx와 같은 크기)
  const shadow = new CircleGeometry(0.46, 14).rotateX(-Math.PI / 2).translate(0, 0.03, 0)
  return { body, hat, scarf, shadow }
}

/** 캐릭터의 재질과 같은 효과를 입힌다. 어둠 속에서 제 색이 아주 조금 남는 것도 같게 한다. */
function makeMaterial(vertexColors: boolean): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, vertexColors, emissive: new Color('#ffffff'), emissiveIntensity: 0 })
  addSnow(material, { snow: false, warmth: 1.25, rim: 0.9 })
  // 제 색으로 빛나게: 빛나는 색에 그 캐릭터의 색(꼭짓점 색, 또는 캐릭터마다 입힌 색)을 곱한다.
  const base = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n  totalEmissiveRadiance *= vColor.rgb;\n#endif',
    )
  }
  return material
}

const matrix = new Matrix4()
const position = new Vector3()
const rotation = new Quaternion()
const euler = new Euler(0, 0, 0, 'YXZ')
const ONE = new Vector3(1, 1, 1)
const color = new Color()

export function CrowdImpostors() {
  const body = useRef<InstancedMesh>(null)
  const hat = useRef<InstancedMesh>(null)
  const scarf = useRef<InstancedMesh>(null)
  const shadow = useRef<InstancedMesh>(null)
  const geometries = useMemo(buildGeometries, [])
  const materials = useMemo(
    () => ({
      body: makeMaterial(true),
      hat: makeMaterial(false),
      scarf: makeMaterial(false),
      shadow: new MeshBasicMaterial({ color: '#0a1026', transparent: true, opacity: 0.28, depthWrite: false }),
    }),
    [],
  )
  const rerank = useRef(RERANK_SECONDS)
  useEffect(
    () => () => {
      for (const g of Object.values(geometries)) g.dispose()
      for (const m of Object.values(materials)) m.dispose()
    },
    [geometries, materials],
  )

  useFrame((_, delta) => {
    const characters = world.getCharacters()
    rerank.current += delta
    if (rerank.current >= RERANK_SECONDS) {
      rerank.current = 0
      crowd.update(characters, viewPoint.x, viewPoint.z)
    }
    if (!body.current || !hat.current || !scarf.current || !shadow.current) return

    let count = 0
    for (const c of characters) {
      if (c.isLocal || crowd.isDetailed(c.id) || count >= CAPACITY) continue
      const pose = getShown(c.id)
      if (!pose) continue
      if (Math.abs(pose.x - viewPoint.x) > DRAW_WITHIN || Math.abs(pose.z - viewPoint.z) > DRAW_WITHIN) continue
      // 걸을 때는 한 걸음마다 살짝 솟았다 내려오고, 좌우로 뒤뚱거린다. (서 있으면 pose.lean이 0이다)
      const sway = pose.lean
      const ground = groundHeight(pose.x, pose.z)
      position.set(pose.x, ground, pose.z)
      shadow.current.setMatrixAt(count, matrix.compose(position, rotation.identity(), ONE))
      position.y = ground + Math.abs(Math.sin(pose.stride)) * 0.05 * sway
      euler.set(0.06 * sway, pose.heading, Math.sin(pose.stride) * 0.09 * sway)
      matrix.compose(position, rotation.setFromEuler(euler), ONE)
      body.current.setMatrixAt(count, matrix)
      hat.current.setMatrixAt(count, matrix)
      scarf.current.setMatrixAt(count, matrix)
      hat.current.setColorAt(count, color.set(c.look.hatColor))
      scarf.current.setColorAt(count, color.set(c.look.scarfColor))
      count++
    }
    for (const mesh of [body.current, hat.current, scarf.current, shadow.current]) {
      mesh.count = count
      mesh.visible = count > 0
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
    // 빛이 닿지 않는 어둠 속에서도 형태가 읽히도록 제 색을 아주 조금 남긴다(Character.tsx와 같은 값).
    const glow = env.lampLevel * 0.07
    for (const m of [materials.body, materials.hat, materials.scarf]) m.emissiveIntensity = glow
  })

  // 묶음의 크기를 알 수 없으므로(사람들이 맵 전체에 흩어져 있다) 화면 밖이라고 건너뛰지 않게 한다.
  return (
    <>
      <instancedMesh ref={body} args={[geometries.body, materials.body, CAPACITY]} frustumCulled={false} visible={false} />
      <instancedMesh ref={hat} args={[geometries.hat, materials.hat, CAPACITY]} frustumCulled={false} visible={false} />
      <instancedMesh ref={scarf} args={[geometries.scarf, materials.scarf, CAPACITY]} frustumCulled={false} visible={false} />
      <instancedMesh ref={shadow} args={[geometries.shadow, materials.shadow, CAPACITY]} frustumCulled={false} visible={false} renderOrder={1} />
    </>
  )
}
