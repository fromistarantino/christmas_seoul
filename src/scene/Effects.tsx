/**
 * 화면 전체에 입히는 후처리 효과.
 * 블룸: 아주 밝은 부분(전구, 가로등, 불꽃, 달)의 빛만 주변으로 번지게 한다.
 * 세기는 시간대에 따라 달라진다. 낮에는 거의 없고, 불이 켜지는 초저녁부터 살아난다.
 */
import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Bloom, EffectComposer, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode, type BloomEffect } from 'postprocessing'
import { env } from './env'
import { quality } from './quality'

/** samples: 가장자리 다듬기 횟수를 따로 정할 때 (재는 도구가 쓴다. 적지 않으면 화질 단계가 정한 대로) */
export function Effects({ samples }: { samples?: number | null }) {
  const bloom = useRef<BloomEffect>(null)

  useFrame(() => {
    if (bloom.current) bloom.current.intensity = env.mood.bloom
  })

  return (
    <EffectComposer multisampling={samples ?? quality.effectSamples()}>
      {/* 밝기 1에 가까운 부분부터 번진다. 눈 바닥이나 벽은 번지지 않는다 */}
      <Bloom ref={bloom} intensity={0.8} luminanceThreshold={0.95} luminanceSmoothing={0.25} mipmapBlur />
      {/* 밝기 범위를 화면에 맞게 눌러 주는 마무리 단계 */}
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  )
}
