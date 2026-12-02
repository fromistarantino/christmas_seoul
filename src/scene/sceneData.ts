/**
 * 3D 화면을 띄우기 전에 읽어 두는 자료: 걷는 구역 지도, 나무 자리, 가로등 불빛 자리.
 * 모두 모델을 만들 때 함께 만들어 public/models 에 넣어 둔 파일이다.
 */
import { loadWalkArea, setFixedObstacles, type RoundObstacle } from '../world/walkArea'
import { TREE_POSITION } from './layout'

export interface TreeSpot {
  x: number
  y: number
  z: number
  height: number
  radius: number
}

export interface LightSpot {
  x: number
  y: number
  z: number
}

export const sceneData = {
  trees: [] as TreeSpot[],
  lights: [] as LightSpot[],
}

export async function loadSceneData(): Promise<void> {
  const base = import.meta.env.BASE_URL
  const [trees, lights] = await Promise.all([
    fetch(`${base}models/trees.json`).then((r) => r.json()) as Promise<number[][]>,
    fetch(`${base}models/lights.json`).then((r) => r.json()) as Promise<number[][]>,
    loadWalkArea(base),
  ])
  sceneData.trees = trees.map(([x, y, z, height, radius]) => ({ x, y, z, height, radius }))
  sceneData.lights = lights.map(([x, y, z]) => ({ x, y, z }))

  // 나무 줄기와 큰 크리스마스 트리는 통과할 수 없다.
  const obstacles: RoundObstacle[] = sceneData.trees.map((t) => ({ x: t.x, z: t.z, radius: 0.35 }))
  obstacles.push({ x: TREE_POSITION[0], z: TREE_POSITION[1], radius: 3.2 })
  setFixedObstacles(obstacles)
}
