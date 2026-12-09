/**
 * 목도리의 모양. 가까이서 자세히 그리는 캐릭터(Character)와 멀리서 한꺼번에 그리는 캐릭터(CrowdImpostors)가 함께 쓴다.
 *
 * 두 부분으로 나뉜다.
 *  - 감긴 부분: 목에 두 번 감은 띠와 앞쪽 옆의 매듭. 몸과 함께 움직인다.
 *  - 자락: 매듭에서 배를 따라 흘러내리는 긴 자락과 그 옆의 짧은 자락, 끝의 술.
 *    매듭을 축으로 흔들 수 있게 매듭 자리(SCARF_KNOT)를 원점으로 만든다.
 *
 * 전부 도넛, 공, 알약 같은 기본 도형을 이어 붙인 것이다.
 */
import { CapsuleGeometry, Euler, Matrix4, Quaternion, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type Point = [number, number, number]

/** 매듭의 자리 (발밑이 기준). 자락이 이 점을 축으로 흔들린다 */
export const SCARF_KNOT: Point = [0.125, 0.625, 0.245]

/** 도형을 제자리에 놓는다 (자리 → 돌리기 → 크기 순으로, three의 mesh와 같다) */
function place(geometry: BufferGeometry, at: Point, turn: Point, scale: Point): BufferGeometry {
  return geometry.applyMatrix4(
    new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...scale)),
  )
}

/** 두 점을 잇는 납작하고 끝이 둥근 띠. 납작한 면이 몸 바깥(+z)을 본다 */
function strip(from: Point, to: Point, width: number, thick: number, capSegments: number, around: number): BufferGeometry {
  const a = new Vector3(...from)
  const b = new Vector3(...to)
  const y = b.clone().sub(a).normalize()
  const x = new Vector3().crossVectors(y, new Vector3(0, 0, 1)).normalize()
  const z = new Vector3().crossVectors(x, y)
  const length = Math.max(a.distanceTo(b) - width * 0.5, 0.01)
  const matrix = new Matrix4()
    .makeBasis(x, y, z)
    .setPosition(a.add(b).multiplyScalar(0.5))
    .multiply(new Matrix4().makeScale(1, 1, thick / width))
  return new CapsuleGeometry(width / 2, length, capSegments, around).applyMatrix4(matrix)
}

/**
 * 감긴 부분: 높이가 조금 다른 두 겹이 엇갈려 감기고, 앞쪽 옆에서 한 번 묶인다.
 * fine이 false면 멀리서 볼 때 쓰는 성긴 도형을 만든다.
 */
export function scarfWrapGeometry(fine: boolean): BufferGeometry {
  const [tube, ring, ball] = fine ? [12, 28, 14] : [6, 12, 8]
  return mergeGeometries([
    place(new TorusGeometry(0.205, 0.078, tube, ring), [0, 0.645, 0.005], [Math.PI / 2 + 0.1, 0.06, 0], [1.03, 1, 1.2]),
    place(new TorusGeometry(0.19, 0.068, tube, ring), [0, 0.705, -0.005], [Math.PI / 2 - 0.1, -0.08, 0], [1.02, 1, 1.15]),
    place(new SphereGeometry(0.082, ball, Math.round(ball * 0.75)), SCARF_KNOT, [0, 0, 0], [1.15, 0.85, 0.8]),
  ])
}

/**
 * 자락: 긴 쪽은 배를 따라 흘러내리고, 짧은 쪽은 그 옆으로 비스듬히 나온다. 끝에는 술이 달렸다.
 * 매듭 자리(SCARF_KNOT)가 원점이다. fine이 false면 술을 빼고 성기게 만든다.
 */
export function scarfTailGeometry(fine: boolean): BufferGeometry {
  const [cap, around] = fine ? [5, 12] : [2, 6]
  const parts = [
    // 짧은 자락
    strip([0.07, 0.6, 0.262], [0.015, 0.455, 0.312], 0.115, 0.04, cap, around),
    // 긴 자락: 배의 둥근 면을 따라 두 마디로 꺾인다
    strip([0.13, 0.6, 0.27], [0.15, 0.47, 0.318], 0.125, 0.045, cap, around),
    strip([0.15, 0.49, 0.318], [0.16, 0.315, 0.322], 0.125, 0.045, cap, around),
  ]
  if (fine) {
    // 끝의 술
    for (const dx of [-0.048, -0.024, 0, 0.024, 0.048]) {
      parts.push(strip([0.16 + dx, 0.275, 0.322], [0.161 + dx * 1.1, 0.228, 0.318], 0.017, 0.017, 2, 5))
    }
    for (const dx of [-0.042, -0.021, 0, 0.021, 0.042]) {
      parts.push(strip([0.012 + dx, 0.42, 0.314], [0.008 + dx * 1.1, 0.378, 0.317], 0.016, 0.016, 2, 5))
    }
  }
  return mergeGeometries(parts).translate(-SCARF_KNOT[0], -SCARF_KNOT[1], -SCARF_KNOT[2])
}
