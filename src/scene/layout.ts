/**
 * 임시 지형 위 소품의 자리.
 * 방향 약속: 북쪽 = -z (광화문 쪽), 동쪽 = +x.
 */

/** 가로등 높이(m) */
export const LAMP_HEIGHT = 5.2

/** 가로등 자리 [x, z]: 광장 양쪽 가장자리를 따라 13m 간격 */
export const LAMP_POSITIONS: [number, number][] = (() => {
  const list: [number, number][] = []
  for (const x of [-20.5, 20.5]) {
    for (let i = 0; i < 9; i++) list.push([x, -44 + i * 13])
  }
  return list
})()

/** 큰 크리스마스 트리 자리 [x, z]와 높이 */
export const TREE_POSITION: [number, number] = [-14, 12]
export const TREE_HEIGHT = 13

/** 정해진 씨앗으로 매번 같은 순서의 난수를 만든다(새로고침해도 배치가 같다). */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}
