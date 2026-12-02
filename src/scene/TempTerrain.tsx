/**
 * 임시 지형: 상자로 만든 광화문 일대.
 * 6단계에서 실제 광화문 모델로 바뀐다. 그 전까지 하늘, 빛, 이동을 시험하는 무대다.
 *
 * 방향 약속: 북쪽 = -z. 광화문은 북쪽(z = -60)에 있고 광장은 남쪽으로 뻗는다.
 */

interface BlockProps {
  /** 가운데 바닥의 위치 [x, 바닥 높이, z] */
  at: [number, number, number]
  /** 크기 [가로, 높이, 세로] */
  size: [number, number, number]
  color: string
}

/** 바닥 위에 놓이는 상자 하나 */
function Block({ at, size, color }: BlockProps) {
  return (
    <mesh position={[at[0], at[1] + size[1] / 2, at[2]]} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.95} />
    </mesh>
  )
}

const STONE = '#c9c1b2' // 석재
const WOOD_RED = '#7c3024' // 단청 붉은 기둥
const ROOF = '#3d4048' // 기와
const SNOW = '#f1f4f8' // 눈

/** 광화문 대신 세워 둔 상자 문 */
function TempGate() {
  const z = -60
  return (
    <group>
      {/* 석축(돌로 쌓은 아랫부분) */}
      <Block at={[0, 0, z]} size={[46, 9, 14]} color={STONE} />
      {/* 문 세 개 (어두운 상자로 뚫린 느낌만 낸다) */}
      <Block at={[0, 0, z + 7]} size={[5.5, 6.2, 0.2]} color="#2a2622" />
      <Block at={[-11.5, 0, z + 7]} size={[4.2, 5.2, 0.2]} color="#2a2622" />
      <Block at={[11.5, 0, z + 7]} size={[4.2, 5.2, 0.2]} color="#2a2622" />
      {/* 문루 1층과 지붕 */}
      <Block at={[0, 9, z]} size={[34, 4, 9]} color={WOOD_RED} />
      <Block at={[0, 13, z]} size={[43, 1.2, 15]} color={ROOF} />
      <Block at={[0, 14.2, z]} size={[42, 0.35, 14]} color={SNOW} />
      {/* 문루 2층과 지붕 */}
      <Block at={[0, 14.2, z]} size={[26, 3.2, 7]} color={WOOD_RED} />
      <Block at={[0, 17.4, z]} size={[35, 1.3, 12]} color={ROOF} />
      <Block at={[0, 18.7, z]} size={[34, 0.35, 11]} color={SNOW} />
      <Block at={[0, 18.7, z]} size={[22, 1, 1.6]} color={ROOF} />
      {/* 양옆으로 뻗는 궁궐 담장 */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <Block at={[side * 83, 0, z]} size={[120, 5, 2.4]} color={STONE} />
          <Block at={[side * 83, 5, z]} size={[120, 0.7, 3.4]} color={ROOF} />
          <Block at={[side * 83, 5.7, z]} size={[120, 0.25, 3]} color={SNOW} />
        </group>
      ))}
    </group>
  )
}

/** 광장 양옆과 뒤쪽의 건물들: [x, z, 가로, 높이, 세로, 색] */
const BUILDINGS: [number, number, number, number, number, string][] = [
  // 서쪽(왼쪽) 줄
  [-62, -18, 26, 18, 30, '#b8b2a8'],
  [-68, 20, 30, 30, 28, '#9aa0aa'],
  [-62, 56, 24, 14, 26, '#c2b8a6'],
  [-72, 94, 34, 40, 30, '#8f96a3'],
  // 동쪽(오른쪽) 줄
  [62, -20, 24, 16, 26, '#bdb5a8'],
  [70, 16, 32, 36, 30, '#959caa'],
  [62, 54, 24, 20, 28, '#b0a99c'],
  [70, 92, 30, 28, 28, '#a3a8b2'],
  // 남쪽(뒤쪽) 먼 빌딩
  [-20, 190, 30, 60, 30, '#8a91a0'],
  [24, 210, 36, 80, 30, '#7f8796'],
  [85, 180, 28, 52, 28, '#939aa8'],
  [-90, 170, 30, 48, 30, '#8c93a2'],
]

export function TempTerrain() {
  return (
    <group>
      {/* 눈 덮인 땅 */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[3000, 3000]} />
        <meshStandardMaterial color={SNOW} roughness={1} />
      </mesh>

      {/* 광장 바닥(돌 포장): 광화문 앞에서 남쪽으로 뻗는다 */}
      <mesh position={[0, 0.03, 10]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[44, 126]} />
        <meshStandardMaterial color="#c3c9d2" roughness={0.9} />
      </mesh>

      <TempGate />

      {BUILDINGS.map(([x, z, w, h, d, color], i) => (
        <group key={i}>
          <Block at={[x, 0, z]} size={[w, h, d]} color={color} />
          {/* 지붕에 쌓인 눈 */}
          <Block at={[x, h, z]} size={[w - 0.6, 0.4, d - 0.6]} color={SNOW} />
        </group>
      ))}

      {/* 광화문 뒤로 보이는 산 */}
      <mesh position={[-60, 70, -640]}>
        <coneGeometry args={[330, 140, 7]} />
        <meshStandardMaterial color="#8a93a3" roughness={1} flatShading />
      </mesh>
      <mesh position={[260, 45, -700]} rotation-y={0.5}>
        <coneGeometry args={[260, 90, 7]} />
        <meshStandardMaterial color="#959dac" roughness={1} flatShading />
      </mesh>
    </group>
  )
}
