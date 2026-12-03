/**
 * 부하 시험: 가짜 접속자 여러 명을 서버에 붙여 걸어 다니게 하고, 서버가 내보내는 양을 잰다.
 * 사람이 많이 모이는 날을 앞두고 '이 서버가 몇 명까지 괜찮은지' 미리 볼 때 쓴다.
 * 가짜 접속자를 붙여 둔 채로 사이트를 열면, 사람이 가득 모인 모습도 직접 볼 수 있다.
 *
 * 쓰는 법 (내 컴퓨터에서 서버를 켠 뒤, 다른 창에서):
 *   node server/loadtest.mjs                    300명이 광장에 모여 모두 걷는다 (가장 무거운 경우)
 *   node server/loadtest.mjs 300 spread         300명이 맵 전체에 흩어져 걷는다
 *   node server/loadtest.mjs 300 crowd 0.5      절반만 걷고 나머지는 서 있다
 *
 * 환경 변수
 *   SERVER   서버 주소 (기본 ws://localhost:8787)
 *   SECONDS  재는 시간(초, 기본 30)
 *   PID      서버 프로세스의 번호. 주면 서버가 쓴 CPU와 메모리도 잰다 (리눅스에서만)
 *   OLD=1    예전 화면처럼 위치를 글자로 받는다 (견주어 볼 때)
 *
 * 실제로 운영 중인 서버에는 쓰지 않는다: 같은 곳에서 여러 명이 접속하는 것을 서버가 막고 있고,
 * 그 시간 동안 진짜 접속자의 자리를 차지하게 된다.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocket } from 'ws'

const COUNT = Number(process.argv[2] ?? 300)
const LAYOUT = process.argv[3] === 'spread' ? 'spread' : 'crowd'
const MOVING = Number(process.argv[4] ?? 1)
const SERVER = process.env.SERVER ?? 'ws://localhost:8787'
const SECONDS = Number(process.env.SECONDS ?? 30)
const PID = process.env.PID
const OLD = process.env.OLD === '1'

// 걷는 구역 지도에서 설 자리를 고른다(서버가 걸을 수 없는 자리의 접속은 받지 않는다).
const here = dirname(fileURLToPath(import.meta.url))
const walk = JSON.parse(readFileSync(join(here, '../public/models/walk.json'), 'utf8'))
const bits = readFileSync(join(here, 'walk-mask.bin'))
function walkable(x, z) {
  const cx = Math.floor((x - walk.minX) / walk.cell)
  const cz = Math.floor((z - walk.minZ) / walk.cell)
  if (cx < 0 || cz < 0 || cx >= walk.width || cz >= walk.height) return false
  const cell = cz * walk.width + cx
  return ((bits[cell >> 3] >> (7 - (cell & 7))) & 1) === 1
}
/** 늘 같은 자리가 나오도록 씨앗이 있는 난수를 쓴다 */
let seed = 12345
const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
/** 좌우로 1m씩 오갈 수 있는 자리를 하나 고른다 */
function pickPlace() {
  for (;;) {
    const x = LAYOUT === 'spread' ? walk.minX + random() * walk.width * walk.cell : -8.9 + (random() - 0.5) * 30
    const z = LAYOUT === 'spread' ? walk.minZ + random() * walk.height * walk.cell : -2.4 + (random() - 0.5) * 30
    if ([-1.2, -0.6, 0, 0.6, 1.2].every((dx) => walkable(x + dx, z))) return { x, z }
  }
}

let received = 0
let messages = 0
let welcomed = 0
let corrected = 0
let closed = 0
const bots = []
for (let i = 0; i < COUNT; i++) {
  const place = pickPlace()
  // 시험용: 서버가 '같은 곳에서 온 접속'으로 묶지 않도록 접속마다 다른 주소를 적어 보낸다.
  const ws = new WebSocket(SERVER, { headers: { 'x-forwarded-for': `10.${i >> 8}.${i & 255}.1` } })
  const bot = { ws, x: place.x, z: place.z, base: place.x, dir: 1, moves: i < COUNT * MOVING }
  ws.on('open', () =>
    ws.send(
      JSON.stringify({
        type: 'hello',
        ...(!OLD && { bin: 2 }),
        look: { scarfColor: '#d9534f', hatColor: '#2f8f6b', name: [i % 100, (i * 7) % 100] },
        x: bot.x,
        z: bot.z,
        h: 0,
      }),
    ),
  )
  ws.on('message', (data, isBinary) => {
    // 신호마다 붙는 머리말(2~4바이트)까지 센다.
    received += data.length + (data.length < 126 ? 2 : 4)
    messages++
    if (isBinary) return
    const head = data.toString('utf8', 0, 24)
    if (head.includes('"welcome"')) welcomed++
    else if (head.includes('"correct"')) corrected++
  })
  ws.on('close', () => closed++)
  ws.on('error', () => {})
  bots.push(bot)
}

const serverCpu = () => {
  const fields = readFileSync(`/proc/${PID}/stat`, 'utf8').split(' ')
  return (Number(fields[13]) + Number(fields[14])) / 100
}
const serverMemory = () => Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${PID}/status`, 'utf8'))[1]) / 1024

// 모두 들어올 때까지 조금 기다린 뒤, 걷는 빠르기(1초에 1.9m)로 좌우 1m를 오가며 1초에 10번 위치를 보낸다.
setTimeout(() => {
  setInterval(() => {
    for (const bot of bots) {
      if (!bot.moves || bot.ws.readyState !== 1) continue
      bot.x += bot.dir * 0.19
      if (Math.abs(bot.x - bot.base) > 1) bot.dir *= -1
      bot.ws.send(JSON.stringify({ type: 'move', x: bot.x, z: bot.z, h: bot.dir > 0 ? 1.57 : -1.57 }))
    }
  }, 100)
  const cpuStart = PID ? serverCpu() : 0
  const receivedStart = received
  const messagesStart = messages
  setTimeout(() => {
    const perSecond = (received - receivedStart) / SECONDS
    console.log(`접속자 ${COUNT}명 (${LAYOUT === 'spread' ? '맵 전체에 흩어짐' : '광장에 모임'}, 걷는 사람 ${Math.round(MOVING * 100)}%${OLD ? ', 예전 화면처럼 글자로 받음' : ''})`)
    console.log(`  들어온 사람 ${welcomed}명, 끊긴 접속 ${closed}, 위치를 되돌린 횟수 ${corrected}`)
    const messagesPerSecond = (messages - messagesStart) / SECONDS
    // 실제 인터넷에서는 신호마다 전송 포장(TCP와 암호화, 어림잡아 70바이트)이 더 붙는다.
    const wrapped = perSecond + messagesPerSecond * 70
    const perHour = (bytes) => ((bytes * 3600) / 1024 ** 3).toFixed(2)
    console.log(`  서버가 내보낸 양: 1초에 ${(perSecond / 1024).toFixed(0)}KB → 한 시간에 약 ${perHour(perSecond)}GB (신호 ${Math.round(messagesPerSecond)}개/초)`)
    console.log(`  전송 포장까지 어림하면: 한 시간에 약 ${perHour(wrapped)}GB`)
    if (PID) console.log(`  서버 CPU: 코어 하나의 ${(((serverCpu() - cpuStart) / SECONDS) * 100).toFixed(1)}%, 메모리 ${serverMemory().toFixed(0)}MB`)
    process.exit(0)
  }, SECONDS * 1000)
}, 5000)
