/**
 * 도로 위의 차들이 어떻게 움직이는지 계산한다(버스, 택시, 승용차).
 *
 * 차마다 '길을 따라 몇 미터를 왔는지'를 갖고 있고, 매 프레임 조금씩 나아간다.
 *  - 사람이 횡단보도를 건너고 있으면, 그 앞에서 서서히 멈춰 기다린다.
 *  - 앞차가 멈추면 뒤차도 거리를 두고 멈춘다.
 *  - 길 끝까지 가면 잠깐 쉬었다가 처음부터 다시 달린다. 차가 드문 시간대에는 쉬는 바퀴가 많다.
 * 모습은 Buses.tsx와 Cars.tsx가 그리고, 여기서는 자리와 방향만 정한다.
 * 차는 각자의 화면에서 따로 움직인다(동시 접속에서도 맞추지 않는다. 분위기를 위한 배경이다).
 */
import { CatmullRomCurve3, Vector3 } from 'three'
import { reportMovingSound } from '../../audio/soundField'
import { insideQuad, walkMeta } from '../../world/walkArea'
import { world } from '../../world/worldState'
import { env } from '../env'
import { BUS_ROUTES, CAR_ROUTES } from '../layout'

/** 길 위의 점을 이 간격(m)으로 미리 계산해 둔다 */
const STEP = 0.5
/** 길의 양 끝에서 이 거리(m) 동안 서서히 나타나고 사라진다 */
const FADE_DISTANCE = 30
/** 횡단보도 앞에서 이만큼(m) 떨어져 멈춘다 */
const STOP_GAP = 2.2
/** 멈출 때와 다시 출발할 때의 가속도(m/s²) */
const BRAKE = 3.2
const ACCELERATE = 2.2

/** 차로 하나: 길의 가운데 선에서 오른쪽으로 비켜난 선을 따라 미리 찍어 둔 점들 */
interface Lane {
  points: Float32Array // x, z, x, z, ...
  length: number
  /** 이 차로가 지나는 횡단보도: 들어서는 곳과 나가는 곳의 거리(m), 그리고 횡단보도 번호 */
  crossings: { from: number; to: number; index: number }[]
  vehicles: Vehicle[]
}

export interface Vehicle {
  id: string
  kind: 'bus' | 'car'
  /** 모양을 고르는 번호 (버스의 색, 차의 종류) */
  variant: number
  length: number
  /** 평소의 빠르기(m/s) */
  cruise: number
  /** 길을 따라 온 거리(m). 음수면 다음 바퀴를 기다리며 쉬는 중이다 */
  s: number
  speed: number
  /** 이번 바퀴를 달리는지 (차가 드문 시간대에는 건너뛴다) */
  running: boolean
  lap: number
  // 화면에 그릴 때 쓰는 값
  x: number
  z: number
  heading: number
  visible: boolean
  scale: number
}

function buildLane(route: [number, number][], direction: 1 | -1, offset: number): Lane {
  const ordered = direction === 1 ? route : [...route].reverse()
  const curve = new CatmullRomCurve3(ordered.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal')
  const length = curve.getLength()
  const count = Math.floor(length / STEP) + 1
  const points = new Float32Array(count * 2)
  const point = new Vector3()
  const tangent = new Vector3()
  for (let i = 0; i < count; i++) {
    const u = Math.min((i * STEP) / length, 1)
    curve.getPointAt(u, point)
    curve.getTangentAt(u, tangent)
    // 진행 방향의 오른쪽으로 비켜서 달린다.
    points[i * 2] = point.x - tangent.z * offset
    points[i * 2 + 1] = point.z + tangent.x * offset
  }
  // 이 차로가 지나는 횡단보도를 찾는다.
  const crossings: Lane['crossings'] = []
  walkMeta.crosswalks.forEach((crosswalk, index) => {
    let from = -1
    for (let i = 0; i < count; i++) {
      const inside = insideQuad(points[i * 2], points[i * 2 + 1], crosswalk.corners)
      if (inside && from < 0) from = i
      if ((!inside || i === count - 1) && from >= 0) {
        crossings.push({ from: from * STEP, to: i * STEP, index })
        from = -1
      }
    }
  })
  crossings.sort((a, b) => a.from - b.from)
  return { points, length, crossings, vehicles: [] }
}

const lanes: Lane[] = []
const vehicles: Vehicle[] = []
/** 횡단보도마다: 지금 건너는 사람이 있는지 */
let occupied: boolean[] = []
let ready = false

function addVehicle(lane: Lane, kind: Vehicle['kind'], variant: number, length: number, cruise: number, startAt: number) {
  const vehicle: Vehicle = {
    id: `${kind}-${vehicles.length}`,
    kind,
    variant,
    length,
    cruise,
    s: startAt,
    speed: cruise,
    running: true,
    lap: 0,
    x: 0,
    z: 0,
    heading: 0,
    visible: false,
    scale: 1,
  }
  lane.vehicles.push(vehicle)
  vehicles.push(vehicle)
}

/** 차로와 차들을 만든다. 걷는 구역 지도(횡단보도 자리)를 읽은 뒤에 한 번 부른다. */
function setup() {
  ready = true
  // 버스: 큰길 두 곳을 양방향으로, 바깥 차로(3.3m)로 달린다.
  BUS_ROUTES.forEach((route, r) => {
    for (const direction of [1, -1] as const) {
      const lane = buildLane(route, direction, 3.3)
      lanes.push(lane)
      for (let i = 0; i < 2; i++) {
        addVehicle(lane, 'bus', r * 2 + i + (direction === 1 ? 0 : 1), 11, 8.5, (i * (lane.length + 60)) / 2 + r * 130 + (direction === 1 ? 0 : 210))
      }
    }
  })
  // 택시와 승용차: 큰길의 안쪽 차로(1.25m)
  BUS_ROUTES.forEach((route, r) => {
    for (const direction of [1, -1] as const) {
      const lane = buildLane(route, direction, 1.25)
      lanes.push(lane)
      const count = direction === 1 ? 3 : 2
      for (let i = 0; i < count; i++) {
        addVehicle(lane, 'car', i * 2 + r + (direction === 1 ? 0 : 1), 4.4, 10.5 + ((i * 7 + r * 3) % 5) * 0.5, (i * (lane.length + 90)) / count + r * 170 + 60)
      }
    }
  })
  // 강가 도로와 섬 동쪽 도로: 한 방향, 조금 느리게
  CAR_ROUTES.forEach((route, r) => {
    const lane = buildLane(route, 1, 1.25)
    lanes.push(lane)
    const count = r === 2 ? 2 : 3
    for (let i = 0; i < count; i++) {
      addVehicle(lane, 'car', i + r * 2, 4.4, 7.5 + ((i * 3 + r) % 3) * 0.6, (i * (lane.length + 90)) / count + r * 95)
    }
  })
  for (const lane of lanes) {
    for (const vehicle of lane.vehicles) vehicle.s = (vehicle.s % (lane.length + 90)) - 90
  }
}

export function getVehicles(kind: Vehicle['kind']): Vehicle[] {
  if (!ready) setup()
  return vehicles.filter((v) => v.kind === kind)
}

/** 횡단보도(조금 넓힌 범위) 안에 사람이 있는지 */
function crosswalkBusy(index: number): boolean {
  const corners = walkMeta.crosswalks[index].corners
  let cx = 0
  let cz = 0
  for (const [x, z] of corners) {
    cx += x / corners.length
    cz += z / corners.length
  }
  // 가운데에서 바깥으로 1.5m 넓힌 네모: 건너려고 막 들어서는 사람도 기다려 준다.
  const wide = corners.map(([x, z]) => {
    const d = Math.hypot(x - cx, z - cz) || 1
    return [x + ((x - cx) / d) * 1.5, z + ((z - cz) / d) * 1.5] as [number, number]
  })
  for (const person of world.getCharacters()) {
    if (insideQuad(person.x, person.z, wide)) return true
  }
  return false
}

/** 매 프레임 한 번: 모든 차를 조금 움직인다. */
export function stepTraffic(dt: number) {
  if (!ready) setup()
  occupied = walkMeta.crosswalks.map((_, index) => crosswalkBusy(index))

  for (const lane of lanes) {
    // 앞에 있는 차부터 움직인다(뒤차가 앞차와의 거리를 볼 수 있게).
    lane.vehicles.sort((a, b) => b.s - a.s)
    let ahead: Vehicle | null = null
    for (const vehicle of lane.vehicles) {
      // 얼마나 더 갈 수 있는지: 사람이 건너는 횡단보도 앞, 그리고 앞차의 뒤
      let room = Infinity
      const front = vehicle.s + vehicle.length / 2
      for (const crossing of lane.crossings) {
        if (!occupied[crossing.index]) continue
        // 이미 횡단보도에 들어섰으면 그대로 빠져나간다.
        if (front > crossing.from + 0.5) continue
        room = Math.min(room, crossing.from - STOP_GAP - front)
      }
      if (ahead && ahead.s > vehicle.s) room = Math.min(room, ahead.s - ahead.length / 2 - 3.5 - front)
      const target = room <= 0.05 ? 0 : Math.min(vehicle.cruise, Math.sqrt(2 * BRAKE * room))
      vehicle.speed += Math.min(Math.max(target - vehicle.speed, -BRAKE * 1.6 * dt), ACCELERATE * dt)
      vehicle.speed = Math.max(vehicle.speed, 0)
      vehicle.s += vehicle.speed * dt

      // 길 끝까지 갔으면 잠깐 쉬고 다시 출발한다. 이번 바퀴를 달릴지는 그때 정한다.
      if (vehicle.s > lane.length) {
        vehicle.s = -60 - Math.random() * 60
        vehicle.lap++
        vehicle.speed = vehicle.cruise
        vehicle.running = Math.random() < env.mood.traffic
      }
      ahead = vehicle.running && vehicle.s >= 0 ? vehicle : ahead

      vehicle.visible = vehicle.running && vehicle.s >= 0
      if (!vehicle.visible) {
        reportMovingSound(vehicle.id, 0, 0, 0)
        continue
      }
      // 미리 찍어 둔 점 사이를 이어 자리와 방향을 구한다.
      const at = vehicle.s / STEP
      const i = Math.min(Math.floor(at), lane.points.length / 2 - 2)
      const f = at - i
      const x0 = lane.points[i * 2]
      const z0 = lane.points[i * 2 + 1]
      const x1 = lane.points[i * 2 + 2]
      const z1 = lane.points[i * 2 + 3]
      vehicle.x = x0 + (x1 - x0) * f
      vehicle.z = z0 + (z1 - z0) * f
      vehicle.heading = Math.atan2(x1 - x0, z1 - z0)
      // 양 끝에서는 작아졌다가 커지며 자연스럽게 나타나고 사라진다(멀어서 눈에 잘 띄지 않는다).
      const edge = Math.min(vehicle.s, lane.length - vehicle.s)
      vehicle.scale = Math.min(edge / FADE_DISTANCE, 1) * 0.999 + 0.001
      // 지나가는 소리: 버스가 승용차보다 크게 들리고, 멈춰 있으면 조용하다.
      reportMovingSound(vehicle.id, vehicle.x, vehicle.z, (vehicle.kind === 'bus' ? 1 : 0.55) * Math.min(vehicle.speed / 4, 1))
    }
  }
}
