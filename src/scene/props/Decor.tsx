/**
 * 연말 장식: 받은 에셋(Kenney Holiday Kit, 트리 모델)을 sceneData가 정한 자리에 놓는다.
 * 어디에 무엇을 놓을지는 sceneData.ts의 planDecor가 정하고, 여기서는 이름과 모델 파일을 짝지을 뿐이다.
 */
import { useMemo } from 'react'
import { sceneData } from '../sceneData'
import { GlowPoints, type GlowPoint } from './GlowPoints'
import { PropModel, type PropModelOptions } from './PropModel'

/** 장식 이름 → 모델 파일과 놓는 방법 */
const MODELS: Record<string, { file: string } & PropModelOptions> = {
  snowPile: { file: 'holiday/snow-pile.glb', saturation: 1 },
  wreath: { file: 'holiday/wreath-decorated.glb', snowAmount: 0.3 },
  treeDecorated: { file: 'holiday/tree-decorated.glb', snowAmount: 0.6, castShadow: true },
  treeDecoratedSnow: { file: 'holiday/tree-decorated-snow.glb', snowAmount: 0.6, castShadow: true },
  presentA: { file: 'holiday/present-a-cube.glb', snowAmount: 0.5 },
  presentB: { file: 'holiday/present-b-round.glb', snowAmount: 0.5 },
  presentC: { file: 'holiday/present-a-rectangle.glb', snowAmount: 0.5 },
  lantern: { file: 'holiday/lantern.glb', snowAmount: 0.6, castShadow: true },
  reindeer: { file: 'holiday/reindeer.glb', snowAmount: 0.2, castShadow: true },
  sled: { file: 'holiday/sled.glb', snowAmount: 0.4, castShadow: true },
  nutcracker: { file: 'holiday/nutcracker.glb', snowAmount: 0.2, castShadow: true },
  candyCane: { file: 'holiday/candy-cane-red.glb', snowAmount: 0.2 },
  snowmanHat: { file: 'holiday/snowman-hat.glb', snowAmount: 0, saturation: 1, castShadow: true },
  // Christmas Tree 2 (rhcreations, CC BY 4.0): 원래 16m쯤으로 만들어져 있어 4.4m로 줄여 쓴다.
  modelTree: { file: 'props/christmas-tree.glb', height: 4.4, snowAmount: 0.15, saturation: 1, warmth: 0.7, castShadow: true },
  // 트리+선물 세트: 흰 받침대가 달려 있어서 받침대만큼 땅에 묻는다.
  modelScene: { file: 'props/christmas-scene.glb', width: 4.2, sink: 0.26, snowAmount: 0.15, saturation: 1, warmth: 0.7, castShadow: true },
}

export function Decor() {
  const glows = useMemo<GlowPoint[]>(
    () =>
      sceneData.decorGlows.map((g, i) => ({
        position: [g.x, g.y, g.z],
        color: g.color,
        size: g.size,
        order: 0.3 + ((i * 0.618) % 1) * 0.6,
        // 같은 자리의 전구끼리는 함께 숨 쉰다
        phase: (Math.abs(Math.sin(Math.round(g.x) * 12.9 + Math.round(g.z) * 78.2)) * 43758.5) % 1,
      })),
    [],
  )
  return (
    <group>
      {Object.entries(sceneData.decor).map(([name, spots]) => {
        const model = MODELS[name]
        if (!model || spots.length === 0) return null
        const { file, ...options } = model
        return <PropModel key={name} file={file} placements={spots} {...options} />
      })}
      {glows.length > 0 && <GlowPoints points={glows} intensity={1.3} twinkle={0.1} breathe={0.4} core={0.4} snowSpread={0.8} />}
    </group>
  )
}
