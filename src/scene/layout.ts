/**
 * 장면의 주요 자리.
 * 방향 약속: 북쪽 = -z, 동쪽 = +x. 원점은 흥인지문 동쪽 광장이다.
 * 흥인지문은 원점에서 서쪽(-x)으로 약 68m 떨어져 있고, 정면이 동쪽을 향한다.
 */

/** 흥인지문의 자리 [x, z] */
export const GATE_POSITION: [number, number] = [-68, 2]

/** 큰 크리스마스 트리 자리 [x, z]: 문 앞 북쪽 잔디밭. 입장했을 때 문 오른편에 보인다 */
export const TREE_POSITION: [number, number] = [-32, -24]
export const TREE_HEIGHT = 11

/** 정해진 씨앗으로 매번 같은 순서의 난수를 만든다(새로고침해도 배치가 같다). */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}
