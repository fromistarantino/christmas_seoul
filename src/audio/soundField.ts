/**
 * 위치가 있는 소리의 자리 모음.
 * 모닥불과 포장마차는 늘 같은 자리에 있고, 버스와 차는 움직인다.
 * 화면 쪽(버스, 차)이 매 프레임 제 자리를 여기에 적어 두면, 소리 쪽(spatial.ts)이 읽어 간다.
 * 화면 코드와 소리 코드가 서로를 직접 알지 않게 하려고 사이에 둔 작은 게시판이다.
 */

export interface MovingSound {
  x: number
  z: number
  /** 소리의 크기 (0이면 지금은 달리지 않는 것) */
  level: number
}

const moving = new Map<string, MovingSound>()

/** 움직이는 소리(버스, 차)의 자리를 알린다. */
export function reportMovingSound(id: string, x: number, z: number, level: number) {
  const entry = moving.get(id)
  if (entry) {
    entry.x = x
    entry.z = z
    entry.level = level
  } else {
    moving.set(id, { x, z, level })
  }
}

export function movingSounds(): Iterable<MovingSound> {
  return moving.values()
}
