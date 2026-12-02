/**
 * 화면 전체에 입히는 후처리 효과.
 * 블룸: 아주 밝은 부분(전구, 가로등, 달)의 빛이 주변으로 살짝 번지게 한다.
 */
import { Bloom, EffectComposer, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'

export function Effects() {
  return (
    <EffectComposer>
      {/* 밝기 1을 넘는 부분만 약하게 번진다 */}
      <Bloom intensity={0.8} luminanceThreshold={0.92} luminanceSmoothing={0.3} mipmapBlur />
      {/* 밝기 범위를 화면에 맞게 눌러 주는 마무리 단계 */}
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  )
}
