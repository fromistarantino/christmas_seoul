/**
 * 버스 정류장: 유리 대기소(온열 의자, 도착 안내 전광판, 노선도 판), 표지 기둥, 그리고 30초마다 왔다 가는 버스.
 *
 * - 버스는 목적지마다 한 대씩, 세계의 시계에 맞춰 다가와 5초 서 있다가 떠난다(world/busTrip.ts).
 *   그래서 같은 정류장에 있는 사람 모두에게 같은 순간에 같은 버스가 보인다.
 * - 전광판의 글자는 1초에 한 번 다시 그린다(작은 그림 한 장).
 * - 노선도 판 앞에서 스페이스를 누르면 노선도가 열린다(world/mapTravel.ts, ui/MapSelect.tsx).
 * 자리는 맵 묶음의 busStop, 생김새의 치수는 world/places.ts의 BUS_STOP_SHAPE에 있다.
 * 모양은 모두 단순한 도형이다. 실제 버스 회사의 이름이나 상표는 넣지 않는다.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import { CanvasTexture, Color, MathUtils, MeshBasicMaterial, MeshStandardMaterial, SRGBColorSpace, type Group, type Mesh } from 'three'
import { audioEngine } from '../../audio/audioEngine'
import { ACTIVE_MAP } from '../../maps'
import { BUS, busPhase, destinationsFrom, stopName } from '../../world/busTrip'
import { eventNotices } from '../../world/events'
import { getBusDestination } from '../../world/mapTravel'
import { BUS_STOP, BUS_STOP_SHAPE, busStopPoint } from '../../world/places'
import { worldNow } from '../../world/time'
import { viewPoint } from '../../world/viewPoint'
import { groundHeight } from '../../world/walkArea'
import { env } from '../env'
import { ROAD_HEIGHT } from '../layout'
import { addSnow } from '../snowMaterial'
import { requestSpot } from '../warmLight'

/** 이 거리(m) 안에서만 그린다 */
const SHOW_WITHIN = 180
/** 멀리서도 정류장을 찾을 수 있게 지붕 위에 띄우는 은은한 표지. 끄려면 false */
const BEACON_ON = true
/** 버스가 다가오기 시작하는 거리와 떠나며 사라지는 거리(m) */
const APPROACH_FROM = 46
/** 떠나는 모습이 보이는 시간(초) */
const LEAVE_SECONDS = 4
const GLOW_COLOR = new Color('#ffc27a')
const HEAT_COLOR = new Color('#ff8a3c')
const LED_FONT = '"Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'
/** 목적지별 버스의 색: 파랑(간선)과 초록(지선) */
const BODY_COLORS = ['#2f6fbf', '#3a9a5c', '#c8343a']
/** 지붕 가장자리 전구의 색 */
const BULB_COLORS = ['#ffcf7a', '#ff6b5e', '#7ad6ff', '#8fe08a']

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D, CanvasTexture] {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return [canvas, canvas.getContext('2d')!, texture]
}

/** 전광판처럼 보이게 점 사이에 어두운 줄을 긋는다 */
function ledGrid(ctx: CanvasRenderingContext2D, width: number, height: number, step: number) {
  ctx.fillStyle = 'rgba(8, 6, 4, 0.55)'
  for (let x = 0; x < width; x += step) ctx.fillRect(x, 0, 1, height)
  for (let y = 0; y < height; y += step) ctx.fillRect(0, y, width, 1)
}

/** 도착 안내 전광판을 다시 그린다 */
function drawBoard(ctx: CanvasRenderingContext2D, nowMs: number) {
  const W = 768
  const H = 224
  ctx.fillStyle = '#0c0a08'
  ctx.fillRect(0, 0, W, H)
  const chosen = getBusDestination()
  const blink = Math.floor(nowMs / 500) % 2 === 0
  destinationsFrom().forEach((map, row) => {
    const phase = busPhase(map.id, nowMs)
    const y = 44 + row * 58
    const mine = chosen === map.id
    let status = `${Math.ceil(phase.secondsToArrive)}초 후 도착`
    let visible = true
    if (phase.state === 'boarding') status = '탑승 중'
    else if (phase.secondsToArrive <= BUS.approachSeconds) {
      status = '곧 도착'
      visible = blink
    }
    ctx.fillStyle = mine ? '#ffd27a' : '#f08a2c'
    ctx.font = `700 40px ${LED_FONT}`
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    if (mine) ctx.fillText('▶', 12, y)
    ctx.fillText(stopName(map.id), 56, y)
    ctx.textAlign = 'right'
    if (visible) ctx.fillText(status, W - 16, y)
  })
  // 행사 안내: 여러 개면 4초마다 번갈아 보여 준다
  const notices = eventNotices(nowMs)
  if (notices.length > 0) {
    ctx.fillStyle = '#7fd4ff'
    ctx.font = `600 30px ${LED_FONT}`
    ctx.textAlign = 'left'
    ctx.fillText(notices[Math.floor(nowMs / 4000) % notices.length], 16, 160)
  }
  ctx.fillStyle = '#b4691f'
  ctx.font = `500 24px ${LED_FONT}`
  ctx.textAlign = 'right'
  ctx.fillText(`배차간격 ${BUS.intervalSeconds}초`, W - 16, 200)
  ledGrid(ctx, W, H, 4)
}

/** 대기소 뒷벽의 작은 노선도 판 */
function drawRouteBoard(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#16213f'
  ctx.fillRect(0, 0, 352, 256)
  ctx.strokeStyle = '#3d5a9a'
  ctx.lineWidth = 10
  ctx.beginPath()
  ctx.moveTo(0, 150)
  ctx.bezierCurveTo(120, 120, 230, 190, 352, 150)
  ctx.stroke()
  ctx.strokeStyle = '#ffd27a'
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.moveTo(250, 62)
  ctx.lineTo(250, 196)
  ctx.lineTo(86, 172)
  ctx.stroke()
  const stops: [string, number, number][] = [['dongdaemun', 250, 62], ['banpo', 250, 196], ['yeouido', 86, 172]]
  ctx.font = `700 19px ${LED_FONT}`
  ctx.textBaseline = 'middle'
  for (const [id, x, y] of stops) {
    const here = id === ACTIVE_MAP.id
    ctx.fillStyle = here ? '#ff8a5e' : '#fff3c9'
    ctx.beginPath()
    ctx.arc(x, y, here ? 12 : 9, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#f4ecd8'
    ctx.textAlign = id === 'yeouido' ? 'center' : 'right'
    ctx.fillText(stopName(id), id === 'yeouido' ? x + 10 : x - 20, id === 'yeouido' ? y + 28 : y)
  }
  ctx.fillStyle = '#ffd27a'
  ctx.textAlign = 'left'
  ctx.font = `700 22px ${LED_FONT}`
  ctx.fillText('노선도', 14, 24)
}

/** 표지 기둥의 둥근 판: 버스 그림과 정류장 이름 */
function drawSign(ctx: CanvasRenderingContext2D) {
  ctx.clearRect(0, 0, 256, 256)
  ctx.fillStyle = '#2f6fbf'
  ctx.beginPath()
  ctx.arc(128, 128, 124, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#f4ede0'
  ctx.lineWidth = 8
  ctx.stroke()
  // 버스 그림: 둥근 몸통, 창문, 바퀴
  ctx.fillStyle = '#f4ede0'
  ctx.beginPath()
  ctx.roundRect(68, 52, 120, 84, 18)
  ctx.fill()
  ctx.fillStyle = '#2f6fbf'
  ctx.beginPath()
  ctx.roundRect(80, 64, 96, 34, 8)
  ctx.fill()
  ctx.fillStyle = '#1c1c20'
  for (const x of [92, 164]) {
    ctx.beginPath()
    ctx.arc(x, 138, 11, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const name = stopName(ACTIVE_MAP.id)
  const parts = name.includes('·') ? name.split('·') : [name]
  ctx.font = `700 ${parts.length > 1 ? 27 : 24}px ${LED_FONT}`
  parts.forEach((part, i) => ctx.fillText(part, 128, parts.length > 1 ? 176 + i * 30 : 190))
}

/** 버스 앞 유리 위의 목적지 전광판 */
function drawDestination(ctx: CanvasRenderingContext2D, name: string) {
  ctx.fillStyle = '#0c0a08'
  ctx.fillRect(0, 0, 384, 72)
  ctx.fillStyle = '#ffa23c'
  ctx.font = `700 40px ${LED_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(name, 192, 38)
  ledGrid(ctx, 384, 72, 4)
}

interface BusMaterials {
  trim: MeshStandardMaterial
  dark: MeshStandardMaterial
  metal: MeshStandardMaterial
  wreath: MeshStandardMaterial
  windows: MeshBasicMaterial
  door: MeshBasicMaterial
  head: MeshBasicMaterial
  tail: MeshBasicMaterial
  bow: MeshBasicMaterial
}

/** 목적지 하나로 가는 버스: 다가와 섰다가 떠난다 */
function StopBus({ to, index, materials, walkY }: { to: string; index: number; materials: BusMaterials; walkY: number }) {
  const group = useRef<Group>(null)
  const doorGlow = useRef<Mesh>(null)
  const lastChimeSlot = useRef(-1)
  const body = useMemo(() => {
    const material = new MeshStandardMaterial({ color: BODY_COLORS[index % BODY_COLORS.length], roughness: 0.6 })
    addSnow(material)
    return material
  }, [index])
  const destination = useMemo(() => {
    const [, ctx, texture] = makeCanvas(384, 72)
    drawDestination(ctx, stopName(to))
    return new MeshBasicMaterial({ map: texture, toneMapped: false })
  }, [to])
  useEffect(() => () => {
    destination.map?.dispose()
    destination.dispose()
    body.dispose()
  }, [destination, body])

  useFrame(() => {
    const bus = group.current
    if (!bus) return
    const phase = busPhase(to, worldNow())
    let along = 0
    let scale = 1
    let shown = true
    if (phase.state === 'boarding') {
      along = 0
    } else if (phase.sinceArrive < BUS.stopSeconds + LEAVE_SECONDS) {
      // 떠난다: 천천히 움직이기 시작해 빨라지며 멀어진다
      const u = (phase.sinceArrive - BUS.stopSeconds) / LEAVE_SECONDS
      along = APPROACH_FROM * u * u
      scale = 1 - MathUtils.smoothstep(u, 0.82, 1)
    } else if (phase.secondsToArrive <= BUS.approachSeconds) {
      // 다가온다: 멀리서 전조등이 먼저 보이고, 정류장 앞에서 부드럽게 멈춘다
      const u = 1 - phase.secondsToArrive / BUS.approachSeconds
      along = -APPROACH_FROM * (1 - u) * (1 - u)
      scale = MathUtils.smoothstep(u, 0, 0.12)
    } else {
      shown = false
    }
    bus.visible = shown && scale > 0.01
    if (!bus.visible) return
    bus.position.set(0, ROAD_HEIGHT, along)
    bus.scale.setScalar(Math.max(scale, 0.01))
    // 문: 서 있는 동안 열려 있고, 안의 따뜻한 빛이 정류장으로 쏟아진다
    const open = phase.state === 'boarding' ? MathUtils.smoothstep(phase.sinceArrive, 0.2, 0.9) * (1 - MathUtils.smoothstep(phase.sinceArrive, BUS.stopSeconds - 0.6, BUS.stopSeconds)) : 0
    if (doorGlow.current) doorGlow.current.scale.z = Math.max(open, 0.02)
    if (open > 0.05) {
      const door = busStopPoint(BUS_STOP_SHAPE.doorForward, 2.4)
      requestSpot(door.x, walkY + 1.6, door.z, 6.5, GLOW_COLOR, open * (0.45 + env.lampLevel * 0.6))
    }
    // 도착 안내음: 버스마다 한 번, 가까이 있는 사람에게만
    if (phase.state === 'boarding' && lastChimeSlot.current !== phase.slot) {
      lastChimeSlot.current = phase.slot
      if (phase.sinceArrive < 1.5) audioEngine.busChime(BUS_STOP.x, BUS_STOP.z)
    }
  })

  const doorZ = BUS_STOP_SHAPE.doorForward
  return (
    // 버스는 +z가 앞, -x가 문이 있는 오른쪽(보도 쪽)이다. 길이 11m, 폭 2.5m, 높이 3.1m
    <group ref={group} visible={false}>
      <RoundedBox args={[2.5, 2.6, 11]} radius={0.42} smoothness={3} position={[0, 1.75, 0]} material={body} castShadow />
      {/* 허리의 흰 띠 */}
      <mesh position={[0, 1.18, 0]} material={materials.trim}>
        <boxGeometry args={[2.52, 0.2, 10.4]} />
      </mesh>
      {/* 옆 창문 띠와 앞뒤 유리 */}
      <mesh position={[0, 2.25, 0]} material={materials.windows}>
        <boxGeometry args={[2.53, 0.92, 9.3]} />
      </mesh>
      <mesh position={[0, 2.08, 0]} material={materials.windows}>
        <boxGeometry args={[2.0, 1.1, 11.03]} />
      </mesh>
      {/* 앞 유리 위의 목적지 전광판 */}
      <mesh position={[0, 2.84, 5.52]} material={destination}>
        <planeGeometry args={[1.7, 0.32]} />
      </mesh>
      {/* 열린 앞문: 안에서 불빛이 새어 나온다(닫혀 있을 때는 가는 틈만 보인다) */}
      <mesh ref={doorGlow} position={[-1.262, 1.45, doorZ]} material={materials.door}>
        <boxGeometry args={[0.03, 2.05, 1.05]} />
      </mesh>
      {/* 문 아래의 발판 */}
      <mesh position={[-1.4, 0.32, doorZ]} material={materials.dark}>
        <boxGeometry args={[0.3, 0.08, 1.05]} />
      </mesh>
      {/* 바퀴 */}
      {[-3.4, 3.2].map((wz) =>
        [-1.15, 1.15].map((wx) => (
          <mesh key={`${wz}${wx}`} position={[wx, 0.5, wz]} rotation-z={Math.PI / 2} material={materials.dark}>
            <cylinderGeometry args={[0.5, 0.5, 0.3, 12]} />
          </mesh>
        )),
      )}
      {/* 전조등과 후미등 */}
      {[-0.85, 0.85].map((lx) => (
        <group key={lx}>
          <mesh position={[lx, 0.95, 5.5]} material={materials.head}>
            <sphereGeometry args={[0.19, 10, 8]} />
          </mesh>
          <mesh position={[lx, 1.0, -5.5]} material={materials.tail}>
            <sphereGeometry args={[0.13, 8, 8]} />
          </mesh>
        </group>
      ))}
      {/* 앞에 단 작은 리스와 붉은 리본 */}
      <mesh position={[0, 1.05, 5.56]} material={materials.wreath}>
        <torusGeometry args={[0.36, 0.11, 8, 18]} />
      </mesh>
      <mesh position={[0, 0.72, 5.63]} material={materials.bow}>
        <boxGeometry args={[0.26, 0.14, 0.06]} />
      </mesh>
    </group>
  )
}

export function BusStop() {
  const root = useRef<Group>(null)
  const beacon = useRef<Group>(null)
  const icicles = useRef<Group>(null)
  const shape = BUS_STOP_SHAPE
  // 보도의 높이: 대기소가 선 자리의 바닥
  const shelterAt = busStopPoint(shape.shelter.forward, shape.shelter.right)
  const walkY = groundHeight(shelterAt.x, shelterAt.z)
  const destinations = useMemo(() => destinationsFrom(), [])

  const materials = useMemo(() => {
    const trim = new MeshStandardMaterial({ color: '#f4ede0', roughness: 0.7 })
    addSnow(trim, { snow: false })
    const dark = new MeshStandardMaterial({ color: '#1c1c20', roughness: 0.9 })
    addSnow(dark, { snow: false })
    const metal = new MeshStandardMaterial({ color: '#39404d', roughness: 0.55, metalness: 0.3 })
    addSnow(metal, { snow: false })
    const roof = new MeshStandardMaterial({ color: '#3a4250', roughness: 0.7 })
    addSnow(roof)
    // 온열 의자: 따뜻해서 눈이 쌓이지 않는다
    const wood = new MeshStandardMaterial({ color: '#9a6a40', roughness: 0.85 })
    addSnow(wood, { snow: false })
    const glass = new MeshStandardMaterial({ color: '#bcd6e6', roughness: 0.2, transparent: true, opacity: 0.3, depthWrite: false })
    addSnow(glass, { snow: false })
    // 유리 아래쪽에 서린 김
    const frost = new MeshStandardMaterial({ color: '#f2f6fa', roughness: 1, transparent: true, opacity: 0.42, depthWrite: false })
    addSnow(frost, { snow: false })
    const ice = new MeshStandardMaterial({ color: '#d8ecf8', roughness: 0.15, transparent: true, opacity: 0.8 })
    addSnow(ice, { snow: false })
    const wreath = new MeshStandardMaterial({ color: '#2f7d4f', roughness: 0.9 })
    addSnow(wreath, { snowAmount: 0.4 })
    const snow = new MeshStandardMaterial({ color: '#f4f6f8', roughness: 1 })
    addSnow(snow, { snow: false })
    const carrot = new MeshStandardMaterial({ color: '#ef8a3c', roughness: 0.8 })
    addSnow(carrot, { snow: false })
    // 스스로 빛나는 것들 (색은 매 프레임 정한다)
    const windows = new MeshBasicMaterial()
    const door = new MeshBasicMaterial()
    const head = new MeshBasicMaterial()
    const tail = new MeshBasicMaterial()
    const lamp = new MeshBasicMaterial()
    const heat = new MeshBasicMaterial()
    const beaconLight = new MeshBasicMaterial({ transparent: true, depthWrite: false })
    const bow = new MeshBasicMaterial({ color: '#d8343a' })
    const bulbs = BULB_COLORS.map(() => new MeshBasicMaterial())
    return { trim, dark, metal, roof, wood, glass, frost, ice, wreath, snow, carrot, windows, door, head, tail, lamp, heat, beaconLight, bow, bulbs }
  }, [])

  // 글자가 들어가는 판들: 전광판(1초마다 다시 그린다), 노선도 판, 둥근 표지판
  const boards = useMemo(() => {
    const [, ledCtx, ledTexture] = makeCanvas(768, 224)
    const [, routeCtx, routeTexture] = makeCanvas(352, 256)
    const [, signCtx, signTexture] = makeCanvas(256, 256)
    drawBoard(ledCtx, worldNow())
    drawRouteBoard(routeCtx)
    drawSign(signCtx)
    return {
      ledCtx,
      ledTexture,
      led: new MeshBasicMaterial({ map: ledTexture, toneMapped: false }),
      route: new MeshBasicMaterial({ map: routeTexture, toneMapped: false }),
      sign: new MeshBasicMaterial({ map: signTexture, transparent: true, toneMapped: false }),
    }
  }, [])
  const lastDrawn = useRef('')
  useEffect(() => () => {
    for (const material of [boards.led, boards.route, boards.sign]) {
      material.map?.dispose()
      material.dispose()
    }
  }, [boards])

  useFrame((state) => {
    const me = viewPoint
    if (!root.current) return
    const distance = Math.hypot(me.x - BUS_STOP.x, me.z - BUS_STOP.z)
    root.current.visible = distance < SHOW_WITHIN
    if (!root.current.visible) return
    const now = worldNow()
    const on = env.lampLevel
    const t = state.clock.elapsedTime
    // 낮: 어두운 유리색, 밤: 호박색 실내등 (1보다 큰 값은 블룸으로 번진다)
    materials.windows.color.setRGB(0.16 + on * 1.75, 0.2 + on * 1.0, 0.26 + on * 0.22)
    materials.door.color.setRGB(0.75 + on * 1.3, 0.58 + on * 0.8, 0.36 + on * 0.2)
    materials.head.color.setRGB(0.9 + on * 2.6, 0.9 + on * 2.1, 0.82 + on * 1.0)
    materials.tail.color.setRGB(0.5 + on * 1.9, 0.08 + on * 0.16, 0.06 + on * 0.1)
    materials.lamp.color.setRGB(0.5 + on * 2.0, 0.45 + on * 1.3, 0.38 + on * 0.5)
    // 온열 의자 밑의 주황빛: 낮에도 은은하고, 밤에는 더 또렷하다
    const heat = 0.55 + on * 1.0 + Math.sin(t * 1.3) * 0.05
    materials.heat.color.setRGB(heat * 1.25, heat * 0.5, heat * 0.14)
    // 지붕 가장자리의 전구: 색마다 느리게 엇갈려 반짝인다(낮에는 꺼진 전구 색)
    materials.bulbs.forEach((material, i) => {
      const twinkle = 0.55 + 0.45 * Math.sin(t * 0.9 + i * 1.7)
      material.color.set(BULB_COLORS[i]).multiplyScalar(0.3 + on * (0.5 + twinkle * 1.6))
    })
    // 밤에는 대기소의 천장 등이 주변 눈밭으로 둥글게 번진다
    requestSpot(shelterAt.x, walkY + 2.2, shelterAt.z, 8.5, GLOW_COLOR, on * 0.95)
    const bench = busStopPoint(shape.shelter.forward + shape.bench.along, shape.shelter.right + 0.2)
    requestSpot(bench.x, walkY + 0.3, bench.z, 2.6, HEAT_COLOR, 0.25 + on * 0.3)
    // 고드름: 눈이 쌓인 만큼 길어진다
    if (icicles.current) icicles.current.scale.y = 0.25 + env.snowCover * 0.95
    // 멀리서 보이는 표지: 가까이 가면 흐려진다
    if (beacon.current) {
      beacon.current.visible = BEACON_ON
      beacon.current.position.y = 4.6 + Math.sin(t * 1.1) * 0.12
      beacon.current.rotation.y = t * 0.6
      const far = MathUtils.smoothstep(distance, 9, 26)
      const glow = (0.35 + on * 1.0) * far
      materials.beaconLight.opacity = 0.25 + 0.75 * far
      materials.beaconLight.color.setRGB(0.5 + glow * 1.2, 0.55 + glow * 0.95, 0.75 + glow * 0.55)
    }
    // 전광판: 글자가 바뀔 때만(1초에 한 번, 깜빡일 때는 0.5초에 한 번) 다시 그린다
    if (distance < 60) {
      const key = `${Math.floor(now / 500)}|${getBusDestination()}`
      if (key !== lastDrawn.current) {
        lastDrawn.current = key
        drawBoard(boards.ledCtx, now)
        boards.ledTexture.needsUpdate = true
      }
    }
  })

  const { shelter, sign, bench, routeBoard, snowman } = shape
  const half = shelter.length / 2
  const depth = shelter.depth
  // 지붕 앞 가장자리와 양옆을 따라 다는 전구의 자리
  const bulbSpots: [number, number][] = []
  for (let i = 0; i <= 9; i++) bulbSpots.push([depth / 2 + 0.22, -half + (i / 9) * shelter.length])
  for (const end of [-1, 1]) for (const across of [-0.45, 0.1]) bulbSpots.push([across, end * (half + 0.12)])
  const icicleSpots = Array.from({ length: 11 }, (_, i) => -half + 0.2 + (i / 10) * (shelter.length - 0.4))

  return (
    // 이 묶음 안에서는 +z가 버스의 앞, -x가 버스의 오른쪽(보도 쪽)이다.
    <group ref={root} position={[BUS_STOP.x, 0, BUS_STOP.z]} rotation-y={BUS_STOP.heading}>
      {/* ---------- 목적지마다 한 대씩 오가는 버스 ---------- */}
      {destinations.map((map, i) => (
        <StopBus key={map.id} to={map.id} index={i} materials={materials} walkY={walkY} />
      ))}

      {/* ---------- 대기소: 유리벽 세 면, 납작한 지붕, 온열 의자 ---------- */}
      {/* 이 안에서는 +x가 차도 쪽(트인 앞), -x가 뒷벽이다 */}
      <group position={[-shelter.right, walkY, shelter.forward]}>
        {[-half + 0.1, half - 0.1].map((pz) =>
          [-0.7, 0.7].map((px) => (
            <mesh key={`${pz}${px}`} position={[px, 1.2, pz]} material={materials.metal} castShadow>
              <boxGeometry args={[0.09, 2.4, 0.09]} />
            </mesh>
          )),
        )}
        {/* 납작한 지붕과 가장자리의 띠 */}
        <mesh position={[0, 2.46, 0]} material={materials.roof} castShadow>
          <boxGeometry args={[depth + 0.5, 0.1, shelter.length + 0.3]} />
        </mesh>
        <mesh position={[0, 2.39, 0]} material={materials.metal}>
          <boxGeometry args={[depth + 0.42, 0.06, shelter.length + 0.22]} />
        </mesh>
        {/* 천장의 등 */}
        <mesh position={[0, 2.34, 0]} material={materials.lamp}>
          <boxGeometry args={[0.18, 0.04, shelter.length - 0.9]} />
        </mesh>
        {/* 유리벽: 뒷벽과 양옆 */}
        <mesh position={[-0.7, 1.3, 0]} material={materials.glass}>
          <boxGeometry args={[0.04, 1.9, shelter.length - 0.25]} />
        </mesh>
        {[-1, 1].map((end) => (
          <mesh key={end} position={[0, 1.3, end * (half - 0.1)]} material={materials.glass}>
            <boxGeometry args={[1.36, 1.9, 0.04]} />
          </mesh>
        ))}
        {/* 유리 아래쪽의 김 서림 */}
        <mesh position={[-0.672, 0.72, 0]} rotation-y={Math.PI / 2} material={materials.frost}>
          <planeGeometry args={[shelter.length - 0.3, 0.7]} />
        </mesh>
        {[-1, 1].map((end) => (
          <mesh key={end} position={[0, 0.72, end * (half - 0.13)]} rotation-y={end > 0 ? Math.PI : 0} material={materials.frost}>
            <planeGeometry args={[1.3, 0.7]} />
          </mesh>
        ))}
        {/* 온열 의자: 나무 판과 다리, 밑에서 나오는 주황빛 */}
        <group position={[-0.36, 0, bench.along]}>
          <mesh position={[0, 0.46, 0]} material={materials.wood} castShadow>
            <boxGeometry args={[0.46, 0.07, bench.length]} />
          </mesh>
          <mesh position={[-0.2, 0.72, 0]} material={materials.wood}>
            <boxGeometry args={[0.05, 0.3, bench.length]} />
          </mesh>
          {[-bench.length / 2 + 0.25, bench.length / 2 - 0.25].map((pz) => (
            <mesh key={pz} position={[0, 0.22, pz]} material={materials.metal}>
              <boxGeometry args={[0.36, 0.44, 0.07]} />
            </mesh>
          ))}
          <mesh position={[0, 0.39, 0]} material={materials.heat}>
            <boxGeometry args={[0.3, 0.035, bench.length - 0.5]} />
          </mesh>
        </group>
        {/* 뒷벽의 노선도 판 */}
        <group position={[-0.64, 1.38, routeBoard.along]}>
          <mesh material={materials.dark}>
            <boxGeometry args={[0.05, 0.9, routeBoard.width + 0.1]} />
          </mesh>
          <mesh position={[0.03, 0, 0]} rotation-y={Math.PI / 2} material={boards.route}>
            <planeGeometry args={[routeBoard.width, 0.8]} />
          </mesh>
        </group>
        {/* 도착 안내 전광판: 지붕 밑 앞쪽에 가로로 길게. 안쪽과 바깥쪽 양면에 같은 글자가 보인다 */}
        <group position={[depth / 2 - 0.02, 2.02, 0]}>
          <mesh material={materials.dark}>
            <boxGeometry args={[0.08, 0.66, 2.26]} />
          </mesh>
          <mesh position={[0.045, 0, 0]} rotation-y={Math.PI / 2} material={boards.led}>
            <planeGeometry args={[2.16, 0.58]} />
          </mesh>
          <mesh position={[-0.045, 0, 0]} rotation-y={-Math.PI / 2} material={boards.led}>
            <planeGeometry args={[2.16, 0.58]} />
          </mesh>
        </group>
        {/* 지붕 가장자리의 크리스마스 전구 */}
        {bulbSpots.map(([px, pz], i) => (
          <mesh key={i} position={[px, 2.36 - (i % 2) * 0.04, pz]} material={materials.bulbs[i % materials.bulbs.length]}>
            <sphereGeometry args={[0.045, 8, 6]} />
          </mesh>
        ))}
        {/* 지붕 끝의 고드름 */}
        <group ref={icicles} position={[depth / 2 + 0.2, 2.41, 0]}>
          {icicleSpots.map((pz, i) => (
            <mesh key={i} position={[0, -(0.09 + (i % 3) * 0.035), pz]} rotation-x={Math.PI} material={materials.ice}>
              <coneGeometry args={[0.028, 0.18 + (i % 3) * 0.07, 5]} />
            </mesh>
          ))}
        </group>
        {/* 앞 기둥의 작은 리스와 빨간 리본 */}
        <group position={[0.76, 1.75, half - 0.1]} rotation-y={Math.PI / 2}>
          <mesh material={materials.wreath}>
            <torusGeometry args={[0.2, 0.065, 8, 16]} />
          </mesh>
          <mesh position={[0, -0.2, 0.03]} material={materials.bow}>
            <boxGeometry args={[0.16, 0.09, 0.04]} />
          </mesh>
        </group>
        {/* 멀리서도 찾을 수 있는 표지 */}
        <group ref={beacon} position={[0, 4.6, 0]}>
          <mesh material={materials.beaconLight}>
            <octahedronGeometry args={[0.3, 0]} />
          </mesh>
        </group>
      </group>

      {/* ---------- 대기소 옆의 작은 눈사람 ---------- */}
      <group position={[-snowman.right, walkY, snowman.forward]} rotation-y={0.5}>
        <mesh position={[0, 0.26, 0]} material={materials.snow} castShadow>
          <sphereGeometry args={[0.3, 12, 10]} />
        </mesh>
        <mesh position={[0, 0.66, 0]} material={materials.snow} castShadow>
          <sphereGeometry args={[0.21, 12, 10]} />
        </mesh>
        <mesh position={[0.2, 0.68, 0]} rotation-z={-Math.PI / 2} material={materials.carrot}>
          <coneGeometry args={[0.035, 0.14, 6]} />
        </mesh>
        {[-0.07, 0.07].map((ez) => (
          <mesh key={ez} position={[0.18, 0.74, ez]} material={materials.dark}>
            <sphereGeometry args={[0.022, 6, 6]} />
          </mesh>
        ))}
        <mesh position={[0, 0.52, 0]} rotation-x={Math.PI / 2} material={materials.bow}>
          <torusGeometry args={[0.17, 0.04, 6, 14]} />
        </mesh>
      </group>

      {/* ---------- 표지 기둥: 둥근 판에 버스 그림과 정류장 이름 ---------- */}
      <group position={[-sign.right, walkY, sign.forward]}>
        <mesh position={[0, 1.3, 0]} material={materials.metal} castShadow>
          <cylinderGeometry args={[0.045, 0.055, 2.6, 8]} />
        </mesh>
        {/* 판은 보도를 따라 걷는 사람에게 보이도록 길과 직각으로 선다 */}
        <group position={[0, 2.75, 0]}>
          <mesh rotation-x={Math.PI / 2} material={materials.metal}>
            <cylinderGeometry args={[0.47, 0.47, 0.05, 24]} />
          </mesh>
          <mesh position={[0, 0, 0.03]} material={boards.sign}>
            <circleGeometry args={[0.45, 28]} />
          </mesh>
          <mesh position={[0, 0, -0.03]} rotation-y={Math.PI} material={boards.sign}>
            <circleGeometry args={[0.45, 28]} />
          </mesh>
        </group>
        <mesh position={[0, 3.3, 0]} material={materials.lamp}>
          <sphereGeometry args={[0.08, 10, 8]} />
        </mesh>
      </group>
    </group>
  )
}
