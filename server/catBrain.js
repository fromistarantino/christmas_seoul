/**
 * 길고양이의 행동 규칙. 서버와 화면이 이 파일 하나를 같이 쓴다.
 *
 *  - 동시 접속: 서버가 이 규칙으로 고양이를 움직여 방의 모두에게 전한다(모두가 같은 고양이를 본다).
 *  - 혼자 접속: 화면이 같은 규칙으로 직접 움직인다(src/world/cats.ts).
 *
 * 하는 일
 *  - 평소: 제 구역을 어슬렁거리거나 따뜻한 곳(정류장 지붕 아래, 모닥불 가, 가게 앞)에 앉아 쉰다.
 *  - 뛰어서 다가오면 달아난다. 걸어서 바짝 다가와도 슬쩍 비킨다.
 *  - 가까이에서 쪼그려 앉아 가만히 있으면 잠시 뒤 다가와 몸을 비빈다. 계속 있으면 옆에 앉는다.
 *    일어나서 가면 조금 따라오다 제 갈 길을 간다.
 *  - 가끔 운다. 눈이 펑펑 오면 지붕 아래로 간다.
 *
 * 이 파일은 다른 파일을 불러오지 않는다. 걸을 수 있는지, 사람이 어디 있는지는 부르는 쪽이 알려 준다.
 */

/** 기분의 이름. 전할 때는 이 순서의 번호로 보낸다 */
export const CAT_MOODS = ['walk', 'sit', 'groom', 'curl', 'flee', 'approach', 'rub', 'beside', 'follow']

/**
 * 맵마다 고양이가 사는 곳.
 *  homes:    [구역 가운데 x, z, 반지름] 하나에 한 마리
 *  warm:     즐겨 앉는 따뜻한 자리 [x, z, 모닥불이면 1]
 *  shelters: 눈이 펑펑 올 때 피하는 지붕 아래 [x, z]
 */
export const CAT_PLACES = {
  dongdaemun: {
    homes: [[-17, -6, 11], [-21, -29, 10], [-4, 14, 12]],
    warm: [[-15, -8, 1], [-22.7, -35.2, 0], [-6, -20, 0]],
    shelters: [[-22.7, -35.2]],
  },
  banpo: {
    homes: [[-12, 24, 11], [31, 82, 10], [-40, 24, 11]],
    warm: [[-12, 22, 1], [35, 89.4, 0], [-46, 23, 0]],
    shelters: [[35, 89.4]],
  },
  yeouido: {
    homes: [[-44, 10, 11], [26, -52, 10], [152, 2, 10]],
    warm: [[-48, 8, 1], [32, -55, 0], [158.2, -1.5, 0]],
    shelters: [[158.2, -1.5], [32, -55.6]],
  },
}

const COATS = ['cheese', 'mackerel', 'tuxedo']
const WALK_SPEED = 0.95
const FLEE_SPEED = 3.6
const APPROACH_SPEED = 0.75
const FOLLOW_SPEED = 1.5
const SHELTER_SPEED = 2
/** 이보다 빠르게(m/s) 다가오는 사람은 '뛰어온다'고 본다. 그 사람이 이 거리(m) 안이면 달아난다 */
const RUN_ABOVE = 2.4
const RUN_SCARE = 4.5
/** 걸어서 이 거리(m) 안으로 오면 비킨다 */
const TOO_CLOSE = 0.8
/** 쪼그려 앉은 사람을 알아보는 거리(m)와, 다가가기까지 지켜보는 시간(초) */
const CROUCH_NOTICE = 5.5
const CROUCH_WAIT = 1.6
/** 몸을 비비는 시간(초), 옆에 앉아 있는 가장 긴 시간(초), 따라가는 시간(초) */
const RUB_SECONDS = 4.5
const BESIDE_SECONDS = 60
const FOLLOW_SECONDS = 6
/** 달아난 뒤 이 시간(초) 동안은 다가오지 않는다 */
const SHY_SECONDS = 6
/** 지붕까지 이 거리(m) 안이어야 눈을 피하러 간다 */
const SHELTER_RANGE = 90

/**
 * 한 맵의 고양이들을 만든다.
 * @param {string} mapId 맵의 이름표
 * @param {number} nowMs 지금 시각
 * @param {() => number} rand 0~1의 난수
 * @param {(p: {x: number, z: number}) => void} [snap] 자리를 걸을 수 있는 가장 가까운 곳으로 옮겨 주는 함수(없어도 된다)
 */
export function createCats(mapId, nowMs, rand, snap) {
  const places = CAT_PLACES[mapId]
  if (!places) return []
  return places.homes.map(([x, z, radius], i) => {
    const start = { x: x + 2, z: z + 2 }
    if (snap) snap(start)
    return {
      state: { id: `cat-${i + 1}`, coat: COATS[i % COATS.length], x: start.x, z: start.z, heading: rand() * 6.28, mood: 'sit', friend: null, moodStartedMs: nowMs },
      places,
      home: { x, z, radius },
      targetX: start.x,
      targetZ: start.z,
      untilMs: nowMs + 2000 + rand() * 5000,
      stuck: 0,
      interest: 0,
      interestIn: null,
      shyUntilMs: 0,
      sheltering: false,
      nextMeowMs: nowMs + 15000 + rand() * 40000,
    }
  })
}

function setMood(cat, mood, nowMs, seconds) {
  cat.state.mood = mood
  cat.state.moodStartedMs = nowMs
  cat.untilMs = nowMs + seconds * 1000
}

const turnTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

/** (tx, tz) 쪽으로 한 걸음 간다. 막히면 비스듬히 돌아가 본다. 간 거리를 돌려준다 */
function stepToward(cat, tx, tz, speed, dt, walkable) {
  const s = cat.state
  const dx = tx - s.x
  const dz = tz - s.z
  const dist = Math.hypot(dx, dz)
  if (dist < 0.001) return 0
  const step = Math.min(speed * dt, dist)
  const want = Math.atan2(dx, dz)
  for (const bend of [0, 0.6, -0.6, 1.2, -1.2]) {
    const x = s.x + Math.sin(want + bend) * step
    const z = s.z + Math.cos(want + bend) * step
    if (!walkable(x, z)) continue
    s.x = x
    s.z = z
    s.heading += turnTo(s.heading, want + bend) * Math.min(dt * 9, 1)
    cat.stuck = bend === 0 ? 0 : cat.stuck + dt * 0.5
    return step
  }
  cat.stuck += dt
  return 0
}

function pickTarget(cat, rand, walkable) {
  for (let tries = 0; tries < 8; tries++) {
    const angle = rand() * Math.PI * 2
    const distance = 2 + rand() * cat.home.radius
    const x = cat.home.x + Math.cos(angle) * distance
    const z = cat.home.z + Math.sin(angle) * distance
    if (walkable(x, z)) {
      cat.targetX = x
      cat.targetZ = z
      return
    }
  }
  cat.targetX = cat.state.x
  cat.targetZ = cat.state.z
}

function nearestOf(list, x, z) {
  let best = null
  let bestDistance = Infinity
  for (const p of list) {
    const d = Math.hypot(p[0] - x, p[1] - z)
    if (d < bestDistance) {
      best = p
      bestDistance = d
    }
  }
  return best ? { x: best[0], z: best[1], fire: best[2] === 1, distance: bestDistance } : null
}

/**
 * 고양이들을 조금 움직인다.
 * @param {ReturnType<typeof createCats>} cats
 * @param {{
 *   now: number, dt: number,
 *   people: { id: string, x: number, z: number, speed: number, crouch: boolean }[],
 *   activity: number, fireOn: number, heavySnow: boolean,
 *   walkable: (x: number, z: number) => boolean,
 *   rand: () => number,
 *   emit?: (type: 'meow', index: number) => void,
 * }} ctx
 */
export function tickCats(cats, ctx) {
  const { now, dt, people, walkable, rand } = ctx
  cats.forEach((cat, index) => {
    const s = cat.state

    // 가장 가까운 사람, 뛰어오는 사람, 지금 따르는 사람
    let nearest = null
    let nearestDistance = Infinity
    let runner = null
    for (const p of people) {
      const d = Math.hypot(p.x - s.x, p.z - s.z)
      if (d < nearestDistance) {
        nearest = p
        nearestDistance = d
      }
      if (d < RUN_SCARE && p.speed > RUN_ABOVE && !runner) runner = p
    }
    const friend = s.friend ? people.find((p) => p.id === s.friend) : null

    // 가끔 운다(가까이에 사람이 있을 때만).
    if (now > cat.nextMeowMs) {
      cat.nextMeowMs = now + 25000 + rand() * 45000
      if (nearestDistance < 14 && s.mood !== 'curl' && s.mood !== 'flee' && ctx.emit) ctx.emit('meow', index)
    }

    // 1) 달아나기: 뛰어오는 사람이 있거나, 낯선 사람이 걸어서 바짝 다가왔다.
    const pushy = nearest && nearestDistance < (s.mood === 'curl' ? TOO_CLOSE * 0.6 : TOO_CLOSE) && nearest.id !== s.friend && !nearest.crouch ? nearest : null
    const scare = runner ?? pushy
    if (scare && s.mood !== 'flee') {
      const away = Math.atan2(s.x - scare.x, s.z - scare.z)
      for (const bend of [0, 0.7, -0.7, 1.4, -1.4]) {
        const reach = runner ? 6.5 : 3
        const x = s.x + Math.sin(away + bend) * reach
        const z = s.z + Math.cos(away + bend) * reach
        if (!walkable(x, z)) continue
        cat.targetX = x
        cat.targetZ = z
        break
      }
      s.friend = null
      cat.interest = 0
      cat.sheltering = false
      cat.shyUntilMs = now + SHY_SECONDS * 1000
      setMood(cat, 'flee', now, runner ? 2.4 : 1.2)
    }

    // 2) 사람을 따르는 기분들
    if (s.mood === 'approach') {
      if (!friend || !friend.crouch) {
        s.friend = null
        setMood(cat, 'sit', now, 2 + rand() * 3)
      } else if (Math.hypot(friend.x - s.x, friend.z - s.z) < 0.52) {
        setMood(cat, 'rub', now, RUB_SECONDS)
        if (ctx.emit) ctx.emit('meow', index)
      } else {
        stepToward(cat, friend.x, friend.z, APPROACH_SPEED, dt, walkable)
        if (cat.stuck > 1.5) {
          s.friend = null
          cat.stuck = 0
          setMood(cat, 'sit', now, 3)
        }
      }
      return
    }
    if (s.mood === 'rub' || s.mood === 'beside') {
      const away = friend ? Math.hypot(friend.x - s.x, friend.z - s.z) : Infinity
      if (!friend) {
        s.friend = null
        setMood(cat, 'sit', now, 3)
      } else if (!friend.crouch || away > 1.5) {
        // 일어나서 간다: 조금 따라간다.
        setMood(cat, 'follow', now, FOLLOW_SECONDS)
      } else if (now >= cat.untilMs) {
        if (s.mood === 'rub') setMood(cat, 'beside', now, BESIDE_SECONDS)
        else {
          s.friend = null
          pickTarget(cat, rand, walkable)
          setMood(cat, 'walk', now, 0)
        }
      } else if (s.mood === 'rub') {
        // 사람의 둘레를 천천히 돌며 옆구리를 댄다.
        const around = Math.atan2(s.x - friend.x, s.z - friend.z) + dt * 0.7
        const x = friend.x + Math.sin(around) * 0.42
        const z = friend.z + Math.cos(around) * 0.42
        if (walkable(x, z)) {
          s.x = x
          s.z = z
        }
        s.heading += turnTo(s.heading, around + Math.PI / 2) * Math.min(dt * 6, 1)
      } else {
        // 옆에 앉아 사람과 같은 쪽을 본다.
        s.heading += turnTo(s.heading, Math.atan2(s.x - friend.x, s.z - friend.z) + 1.2) * Math.min(dt * 3, 1)
      }
      return
    }
    if (s.mood === 'follow') {
      if (!friend || now >= cat.untilMs || Math.hypot(friend.x - s.x, friend.z - s.z) > 9) {
        s.friend = null
        pickTarget(cat, rand, walkable)
        setMood(cat, rand() < 0.5 ? 'sit' : 'walk', now, 2 + rand() * 3)
      } else if (Math.hypot(friend.x - s.x, friend.z - s.z) > 1.1) {
        stepToward(cat, friend.x, friend.z, FOLLOW_SPEED, dt, walkable)
      }
      return
    }

    // 3) 가까이에서 쪼그려 앉아 가만히 있는 사람이 있으면, 잠시 지켜보다가 다가간다.
    if (s.mood !== 'flee' && now > cat.shyUntilMs) {
      let waiting = null
      let waitingDistance = CROUCH_NOTICE
      for (const p of people) {
        const d = Math.hypot(p.x - s.x, p.z - s.z)
        if (p.crouch && p.speed < 0.3 && d < waitingDistance) {
          waiting = p
          waitingDistance = d
        }
      }
      if (waiting && cat.interestIn === waiting.id) cat.interest += dt
      else cat.interest = 0
      cat.interestIn = waiting ? waiting.id : null
      if (waiting && cat.interest >= CROUCH_WAIT) {
        cat.interest = 0
        cat.sheltering = false
        s.friend = waiting.id
        setMood(cat, 'approach', now, 0)
        return
      }
    }

    // 4) 눈이 펑펑 오면 가까운 지붕 아래로 간다.
    if (ctx.heavySnow && !cat.sheltering && s.mood !== 'flee') {
      const roof = nearestOf(cat.places.shelters, s.x, s.z)
      if (roof && roof.distance < SHELTER_RANGE) {
        cat.sheltering = true
        cat.targetX = roof.x + (rand() - 0.5) * 1.6
        cat.targetZ = roof.z + (rand() - 0.5) * 0.8
        setMood(cat, 'walk', now, 0)
      }
    }
    if (!ctx.heavySnow) cat.sheltering = false

    // 5) 평소: 걷다가 쉬고, 쉬다가 걷는다.
    if (s.mood === 'walk' || s.mood === 'flee') {
      const dist = Math.hypot(cat.targetX - s.x, cat.targetZ - s.z)
      // 사람이 다가오는 것을 알아채면 걸음을 멈추고 쳐다본다.
      const watching = s.mood === 'walk' && !cat.sheltering && nearestDistance < 3.5
      if (dist < 0.3 || cat.stuck > 0.8 || now > cat.untilMs + 40000 || (s.mood === 'flee' && now > cat.untilMs)) {
        // 도착했다: 앉아서 쉬거나 털을 고른다. 타고 있는 모닥불 가에서는 웅크려 잔다.
        cat.stuck = 0
        const warm = nearestOf(cat.places.warm, s.x, s.z)
        const byFire = warm && warm.fire && warm.distance < 3.4 && ctx.fireOn > 0.4
        const rest = (4 + rand() * 14) * (1.7 - ctx.activity)
        if (cat.sheltering) setMood(cat, 'sit', now, 20)
        else if (byFire) setMood(cat, 'curl', now, rest * 2.5)
        else if (warm && warm.distance < 2.5) setMood(cat, 'sit', now, rest * 2)
        else setMood(cat, rand() < 0.4 ? 'groom' : 'sit', now, rest)
        return
      }
      if (watching) return
      const speed = s.mood === 'flee' ? FLEE_SPEED : cat.sheltering ? SHELTER_SPEED : WALK_SPEED * (0.8 + ctx.activity * 0.4)
      stepToward(cat, cat.targetX, cat.targetZ, speed, dt, walkable)
      return
    }
    if (now >= cat.untilMs) {
      if (cat.sheltering) {
        // 눈이 그칠 때까지 지붕 아래에 있는다.
        cat.untilMs = now + 10000
        return
      }
      // 따뜻한 자리가 가까우면 절반쯤은 그리로 간다.
      const warm = nearestOf(cat.places.warm, cat.home.x, cat.home.z)
      if (warm && warm.distance < 16 && rand() < 0.5 && s.mood !== 'curl') {
        const angle = rand() * Math.PI * 2
        const gap = warm.fire ? 2.1 : 0.7
        cat.targetX = warm.x + Math.cos(angle) * gap
        cat.targetZ = warm.z + Math.sin(angle) * gap
        if (!walkable(cat.targetX, cat.targetZ)) pickTarget(cat, rand, walkable)
      } else {
        pickTarget(cat, rand, walkable)
      }
      setMood(cat, 'walk', now, 0)
    }
  })
}
