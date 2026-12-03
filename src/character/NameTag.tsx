/**
 * 머리 위의 닉네임 표.
 *
 * 글자를 작은 그림(캔버스)에 한 번 그려 두고, 늘 화면을 바라보는 판(스프라이트)에 붙인다.
 * 바깥 글꼴 파일을 받지 않고, 컴퓨터에 이미 있는 글꼴로 그린다.
 * 멀어지면 서서히 사라져서, 사람이 많아도 화면이 글자로 덮이지 않는다.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { uiState } from '../ui/uiState'
import { CanvasTexture, LinearFilter, MathUtils, SRGBColorSpace, Vector3, type Sprite } from 'three'

/** 표의 높이(m)와, 발밑에서 표 가운데까지의 높이(m) */
const TAG_HEIGHT = 0.33
const TAG_Y = 1.98
/** 이 거리(m)부터 흐려지기 시작해서, 끝 거리에서 완전히 사라진다 */
const FADE_START = 16
const FADE_END = 26
/** 카메라가 이 거리(m)보다 가까우면 보이지 않고, 둘째 거리부터 다 보인다 */
const NEAR_HIDE = 2.3
const NEAR_SHOW = 3.8
/** 가장 진할 때의 불투명도 */
const OPACITY = 0.92

/** 닉네임을 그린 그림을 만든다. 글자 길이에 맞춰 가로가 정해진다. */
function drawTag(text: string): { texture: CanvasTexture; aspect: number } {
  const height = 64
  const padding = 26
  const font = "600 34px system-ui, 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif"
  const canvas = document.createElement('canvas')
  const measure = canvas.getContext('2d')!
  measure.font = font
  canvas.width = Math.ceil(measure.measureText(text).width) + padding * 2
  canvas.height = height

  const context = canvas.getContext('2d')!
  // 어두운 알약 모양의 바탕: 눈밭에서도, 밤에도 글자가 읽힌다.
  context.fillStyle = 'rgba(28, 22, 20, 0.72)'
  context.beginPath()
  context.roundRect(1, 6, canvas.width - 2, height - 12, (height - 12) / 2)
  context.fill()
  context.font = font
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = '#f3e7d3'
  context.fillText(text, canvas.width / 2, height / 2 + 2)

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.minFilter = LinearFilter
  texture.generateMipmaps = false
  return { texture, aspect: canvas.width / height }
}

const position = new Vector3()

export function NameTag({ text }: { text: string }) {
  const sprite = useRef<Sprite>(null)
  const tag = useMemo(() => drawTag(text), [text])
  useEffect(() => () => tag.texture.dispose(), [tag])

  useFrame(({ camera }) => {
    const s = sprite.current
    if (!s) return
    const distance = s.getWorldPosition(position).distanceTo(camera.position)
    // 카메라가 바짝 다가오면(줌) 화면을 가리지 않게 흐려진다.
    const opacity = OPACITY * (1 - MathUtils.smoothstep(distance, FADE_START, FADE_END)) * MathUtils.smoothstep(distance, NEAR_HIDE, NEAR_SHOW)
    // H 키로 화면 글자를 숨기면 닉네임도 함께 숨는다.
    s.visible = opacity > 0.01 && !uiState.isHidden()
    s.material.opacity = opacity
    // 조금 떨어져도 읽히도록, 멀어질수록 표를 살짝 키운다.
    const grow = MathUtils.clamp(distance / 9, 1, 1.6)
    s.scale.set(TAG_HEIGHT * tag.aspect * grow, TAG_HEIGHT * grow, 1)
  })

  return (
    <sprite ref={sprite} position={[0, TAG_Y, 0]} scale={[TAG_HEIGHT * tag.aspect, TAG_HEIGHT, 1]} renderOrder={5}>
      <spriteMaterial map={tag.texture} transparent depthWrite={false} toneMapped={false} fog={false} />
    </sprite>
  )
}
