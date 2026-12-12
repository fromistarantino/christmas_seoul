/**
 * 관리자 패널: 날씨, 시간, 음악을 바꾸고, 맵을 날아다니며 확인한다.
 * 주소 뒤에 ?admin=1 을 붙이면 열린다.
 *  - 혼자 접속하는 테스트 버전: 바로 쓸 수 있다.
 *  - 동시 접속 버전: 비밀번호를 물어보고, 서버가 맞다고 한 사람에게만 열어 준다.
 *    비밀번호는 서버의 환경 변수에만 있다. 이 코드나 저장소에는 없다.
 *
 * 이 패널은 월드 상태만 바꾼다. 그래서 동시 접속이 되면 모든 접속자에게 똑같이 적용된다.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { audioEngine } from '../audio/audioEngine'
import {
  CYCLE_SECONDS,
  PHASES,
  clockHoursToCycle,
  cycleToClockHours,
  formatClock,
} from '../world/clock'
import { world, type SnowBoost, type SnowLevel } from '../world/worldState'
import { describeConnection } from '../ui/ConnectionStatus'
import { IS_PHONE_FILM } from '../input/device'
import { OUTFIT_COLORS } from '../world/characters'
import { readAdminLook, saveAdminLook } from './adminLook'
import { flyMode, isAdminMode } from './flyMode'

export { isAdminMode }

const SNOW_OPTIONS: { level: SnowLevel; boost: SnowBoost; label: string }[] = [
  { level: 'none', boost: 1, label: '그침' },
  { level: 'light', boost: 1, label: '조금' },
  { level: 'heavy', boost: 1, label: '펑펑' },
  { level: 'heavy', boost: 2, label: '펑펑 ×2' },
  { level: 'heavy', boost: 3, label: '펑펑 ×3' },
]

/** 자주 쓰는 시각: [이름, 시계 시각(시)] */
const TIME_PRESETS: [string, number][] = [
  ['낮 12시', 12],
  ['노을 6시', 18],
  ['밤 10시', 22],
  ['새벽 6시 반', 6.5],
]

/** 촬영용 화면을 바꾼다: 주소의 film, frame 표시를 고쳐서 다시 연다. 틀 안에 있을 때는 틀 바깥(맨 위 창)의 주소를 바꾼다 */
function switchFilm(mode: 'frame' | 'buttons' | 'off') {
  const top = window.top ?? window
  const url = new URL(window.location.href)
  url.searchParams.delete('film')
  url.searchParams.delete('frame')
  if (mode === 'frame') url.searchParams.set('frame', 'phone')
  if (mode === 'buttons') url.searchParams.set('film', 'phone')
  top.location.href = url.toString()
}

/** 휴대폰 크기의 틀 안에서 열려 있는지 */
const IN_FRAME = window.self !== window.top

/** 색의 이름 (OUTFIT_COLORS와 같은 순서) */
const COLOR_NAMES = ['빨강', '초록', '겨자색', '파랑', '흰색', '분홍', '보라', '주황']

/** 옷 고르기: 모자와 목도리의 색을 골라 두고, 화면을 다시 열어 그 옷으로 들어간다. */
function OutfitPicker() {
  const me = world.getLocalCharacter()
  const [hat, setHat] = useState(() => readAdminLook()?.hatColor ?? me?.look.hatColor ?? OUTFIT_COLORS[0])
  const [scarf, setScarf] = useState(() => readAdminLook()?.scarfColor ?? me?.look.scarfColor ?? OUTFIT_COLORS[4])
  const wearing = me?.look.hatColor === hat && me?.look.scarfColor === scarf
  const row = (label: string, value: string, pick: (color: string) => void) => (
    <div className="admin-row admin-swatches">
      <span>{label}</span>
      {OUTFIT_COLORS.map((color, i) => (
        <button
          type="button"
          key={color}
          className={color === value ? 'admin-swatch is-active' : 'admin-swatch'}
          style={{ background: color }}
          aria-label={`${label} ${COLOR_NAMES[i]}`}
          title={COLOR_NAMES[i]}
          onClick={() => pick(color)}
        />
      ))}
    </div>
  )
  return (
    <section>
      <h3>옷</h3>
      {row('모자', hat, setHat)}
      {row('목도리', scarf, setScarf)}
      <div className="admin-row">
        <button
          type="button"
          className="admin-button"
          disabled={wearing}
          onClick={() => {
            saveAdminLook({ hatColor: hat, scarfColor: scarf })
            window.location.reload()
          }}
        >
          {wearing ? '지금 입고 있어요' : '이 옷으로 다시 들어가기'}
        </button>
        <button
          type="button"
          className="admin-button"
          onClick={() => {
            saveAdminLook(null)
            window.location.reload()
          }}
        >
          무작위로
        </button>
      </div>
      <p className="admin-note">옷은 들어올 때 정해지므로 화면을 다시 엽니다{world.isOnlineBuild() ? ' (비밀번호를 다시 물어봅니다)' : ''}. 고른 옷은 이 브라우저의 관리자 주소에서만 입습니다.</p>
    </section>
  )
}

export function AdminPanel() {
  // 날씨나 시간 고정 여부가 바뀌면 다시 그린다.
  useSyncExternalStore(world.subscribe, world.getVersion)
  const sound = useSyncExternalStore(audioEngine.subscribe, audioEngine.getState)
  const flying = useSyncExternalStore(flyMode.subscribe, flyMode.isOn)
  const [open, setOpen] = useState(true)

  // 흐르는 시각과 지금 자리를 1초에 네 번 읽어 화면에 보여 준다.
  const [cycle, setCycle] = useState(() => world.getCycleSeconds())
  const [place, setPlace] = useState('')
  useEffect(() => {
    const id = window.setInterval(() => {
      setCycle(world.getCycleSeconds())
      setPlace(placeText())
    }, 250)
    return () => window.clearInterval(id)
  }, [])

  const frozen = world.isTimeFrozen()
  const snowLevel = world.getSnowLevel()
  const snowBoost = world.getSnowBoost()
  const phase = world.getPhase()

  const freezeAt = (cycleSeconds: number) => {
    world.freezeTimeAt(cycleSeconds)
    setCycle(world.getCycleSeconds())
  }

  if (!open) {
    return (
      <button type="button" className="admin-toggle" onClick={() => setOpen(true)}>
        관리자
      </button>
    )
  }

  // 동시 접속 버전에서는 서버가 비밀번호를 확인해 주기 전까지 기능을 열지 않는다.
  if (!world.isAdmin()) {
    return (
      <aside className="admin-panel" aria-label="관리자 패널">
        <header className="admin-header">
          <strong>관리자</strong>
          <button type="button" className="admin-close" onClick={() => setOpen(false)} aria-label="패널 접기">
            접기
          </button>
        </header>
        <AdminLogin />
      </aside>
    )
  }

  return (
    <aside className="admin-panel" aria-label="관리자 패널">
      <header className="admin-header">
        <strong>관리자</strong>
        <button type="button" className="admin-close" onClick={() => setOpen(false)} aria-label="패널 접기">
          접기
        </button>
      </header>

      <section>
        <h3>촬영</h3>
        <div className="admin-row admin-wrap">
          <button type="button" className={IS_PHONE_FILM && IN_FRAME ? 'admin-button is-active' : 'admin-button'} onClick={() => switchFilm('frame')}>
            휴대폰 화면 (440×956)
          </button>
          <button type="button" className={IS_PHONE_FILM && !IN_FRAME ? 'admin-button is-active' : 'admin-button'} onClick={() => switchFilm('buttons')}>
            버튼만 휴대폰처럼
          </button>
          <button type="button" className={IS_PHONE_FILM ? 'admin-button' : 'admin-button is-active'} onClick={() => switchFilm('off')}>
            컴퓨터 화면
          </button>
        </div>
        <p className="admin-note">
          컴퓨터에서 휴대폰으로 하는 것처럼 찍을 때 씁니다. 화질은 컴퓨터 그대로이고, W A S D와 Shift로 움직이면 조이스틱이 손가락으로 민 것처럼 따라
          움직입니다. 누르면 화면을 다시 엽니다{world.isOnlineBuild() ? ' (비밀번호를 다시 물어봅니다)' : ''}.
        </p>
      </section>

      <OutfitPicker />

      <section>
        <h3>맵 둘러보기</h3>
        <div className="admin-row">
          <button
            type="button"
            className={flying ? 'admin-button is-active' : 'admin-button'}
            onClick={(e) => {
              flyMode.toggle()
              // 버튼에 초점이 남아 있으면 스페이스가 이 버튼을 다시 누르므로 초점을 뗀다.
              e.currentTarget.blur()
            }}
          >
            {flying ? '날아다니기 끄기 (V)' : '날아다니기 (V)'}
          </button>
          {flying && (
            <button
              type="button"
              className="admin-button"
              onClick={(e) => {
                flyMode.requestLanding()
                e.currentTarget.blur()
              }}
            >
              여기에 내려서기
            </button>
          )}
        </div>
        <p className="admin-clock admin-place">
          {place}
          <span>{flying ? '카메라의 자리' : '캐릭터의 자리'}</span>
        </p>
        <p className="admin-note">
          {flying
            ? 'W A S D로 날고, E와 Q로 오르내립니다. Shift를 누르면 빨라집니다. 캐릭터는 제자리에 서 있고, 스페이스를 누르면 카메라 아래로 옮겨 옵니다.'
            : '카메라만 캐릭터에서 떨어져 날아다닙니다. 어색한 곳을 찾으면 위의 숫자(동서, 남북)를 알려 주세요.'}
        </p>
      </section>

      <section>
        <h3>날씨</h3>
        <div className="admin-row">
          {SNOW_OPTIONS.map((option) => (
            <button
              type="button"
              key={option.label}
              className={option.level === snowLevel && option.boost === snowBoost ? 'admin-button is-active' : 'admin-button'}
              onClick={() => world.setSnowLevel(option.level, false, option.boost)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className="admin-note">
          바꾸면 10초에 걸쳐 서서히 넘어갑니다. ×2, ×3은 눈송이가 펑펑의 2배, 3배로 쏟아집니다.
        </p>
      </section>

      <section>
        <h3>시간</h3>
        <p className="admin-clock">
          {formatClock(cycleToClockHours(cycle))}
          <span>
            {phase.label} · {frozen ? '고정됨' : '흐르는 중'}
          </span>
        </p>
        <input
          className="admin-slider"
          type="range"
          min={0}
          max={CYCLE_SECONDS - 1}
          step={1}
          value={Math.floor(cycle)}
          aria-label="하루 중 시각"
          onChange={(e) => freezeAt(Number(e.target.value))}
          onPointerUp={(e) => e.currentTarget.blur()}
        />
        {/* 막대 아래의 시간대 눈금: 길이에 비례해 나눈다 */}
        <div className="admin-phases" aria-hidden="true">
          {PHASES.map((p) => (
            <span key={p.id} style={{ flexGrow: p.seconds }}>
              {p.label}
            </span>
          ))}
        </div>
        <div className="admin-row admin-wrap">
          {TIME_PRESETS.map(([label, hours]) => (
            <button
              type="button"
              key={label}
              className="admin-button"
              onClick={() => freezeAt(clockHoursToCycle(hours))}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="admin-row">
          <button
            type="button"
            className={frozen ? 'admin-button is-active' : 'admin-button'}
            onClick={() => freezeAt(world.getCycleSeconds())}
          >
            지금 시각에 고정
          </button>
          <button
            type="button"
            className={frozen ? 'admin-button' : 'admin-button is-active'}
            onClick={() => world.resumeTime()}
          >
            흐름 재개
          </button>
        </div>
        <div className="admin-row">
          <button type="button" className="admin-button" onClick={() => world.startMidnightEvent()}>
            지금 불꽃놀이 시작
          </button>
          <button type="button" className="admin-button" onClick={() => world.startFountain()}>
            지금 무지개분수 시작
          </button>
        </div>
        <p className="admin-note">
          불꽃놀이(종소리 뒤 90초)는 시간이 흐르다가 0시(하루의 20분째)를 넘을 때 한 번 시작됩니다. 시간을 멈춘 동안에는 시작되지 않습니다.
          무지개분수(세빛섬)는 하루의 14분째와 24분째에 2분씩 켜집니다. 시각은 <code>src/world/schedule.ts</code>에서 바꿉니다.
        </p>
      </section>

      <section>
        <h3>음악</h3>
        {audioEngine.playlist.length === 0 ? (
          <p className="admin-note">public/audio 폴더에 음악 파일이 없습니다.</p>
        ) : (
          <ol className="admin-tracks">
            {audioEngine.playlist.map((track, i) => (
              <li key={track.file}>
                <button
                  type="button"
                  className={i === sound.trackIndex ? 'admin-track is-active' : 'admin-track'}
                  onClick={() => world.selectMusicTrack(i)}
                >
                  <span>{track.title}</span>
                  <small>{track.composer}</small>
                </button>
              </li>
            ))}
          </ol>
        )}
        {!sound.on && <p className="admin-note">소리가 꺼져 있습니다. 왼쪽 위 음표 버튼을 켜면 들립니다.</p>}
      </section>
    </aside>
  )
}

/** 지금 보고 있는 자리를 글자로: 날 때는 카메라, 아니면 캐릭터. 주소의 ?spawn= 에 넣는 값과 같은 좌표다. */
function placeText(): string {
  if (flyMode.isOn()) {
    const at = flyMode.getPosition()
    return `${at.x.toFixed(0)}, ${at.z.toFixed(0)} · 높이 ${at.y.toFixed(0)}m`
  }
  const me = world.getLocalCharacter()
  return me ? `${me.x.toFixed(0)}, ${me.z.toFixed(0)}` : ''
}

/** 비밀번호를 묻는 칸. 입력한 값은 서버에 한 번 보내 확인할 뿐, 어디에도 저장하지 않는다. */
function AdminLogin() {
  const [password, setPassword] = useState('')
  const online = world.isOnline()
  const answer = world.getAdminAnswer()
  // 연결되지 않았을 때는 어디에서 막혔는지 그대로 보여 준다(사이트 주소를 서버가 모르는 경우 등).
  const [status, setStatus] = useState(describeConnection)
  useEffect(() => {
    if (online) return
    const timer = window.setInterval(() => setStatus(describeConnection()), 500)
    return () => window.clearInterval(timer)
  }, [online])

  return (
    <form
      className="admin-login"
      onSubmit={(e) => {
        e.preventDefault()
        if (!online || password === '') return
        world.adminLogin(password)
        setPassword('')
      }}
    >
      <label htmlFor="admin-password">비밀번호</label>
      <input
        id="admin-password"
        type="password"
        autoComplete="off"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        disabled={!online}
      />
      <button type="submit" className="admin-button" disabled={!online}>
        확인
      </button>
      <p className="admin-note">
        {!online
          ? status
          : answer === 'wrong'
            ? '비밀번호가 맞지 않습니다.'
            : answer === 'wait'
              ? '여러 번 틀렸습니다. 1분 뒤에 다시 해 주세요.'
              : '서버가 비밀번호를 확인합니다.'}
      </p>
    </form>
  )
}
