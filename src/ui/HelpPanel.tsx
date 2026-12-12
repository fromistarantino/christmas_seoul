/**
 * 도움말과 화면 숨기기.
 *  - ? 키(또는 아래쪽 안내 줄의 ? 버튼): 조작법을 모두 적은 작은 판을 연다.
 *  - H 키: 화면의 글자와 버튼, 머리 위 닉네임을 모두 숨긴다(사진 찍을 때). 다시 누르면 돌아온다.
 *  - 터치 화면에서는 위쪽의 ? 버튼으로 열고, 숨기기는 이 판 안의 버튼으로 한다(숨긴 뒤에는 오른쪽 위 구석을 누르면 돌아온다).
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { IS_TOUCH } from '../input/device'
import { input, type WheelMode } from '../input/input'
import { frameRate, type FrameMode } from '../scene/frameRate'
import { quality, type QualityChoice } from '../scene/quality'
import { uiState } from './uiState'

const CONTROLS: { keys: string[]; label: string }[] = [
  { keys: ['W', 'A', 'S', 'D'], label: '걷기' },
  { keys: ['Shift'], label: '누른 채 움직이면 달리기' },
  { keys: ['클릭'], label: '그곳으로 걸어가기 (두 번 클릭하면 달려가기)' },
  { keys: ['←', '→', '↑', '↓'], label: '둘러보기 (마우스로 끌어도 돼요)' },
  { keys: ['휠'], label: '가까이, 멀리 보기 (키보드는 + 와 -)' },
  { keys: ['트랙패드'], label: '두 손가락으로 쓸면 둘러보기, 벌리고 오므리면 가까이·멀리' },
  { keys: ['Q'], label: '손 흔들기' },
  { keys: ['E'], label: '인사' },
  { keys: ['R'], label: '웃기' },
  { keys: ['F'], label: '눈사람 만들기 (눈이 쌓였을 때)' },
  { keys: ['C'], label: '쪼그려 앉기 (고양이 곁에서 가만히 기다리면 다가와요)' },
  { keys: ['T'], label: '박수 (거리의 악사 앞에서 치면 인사해요)' },
  { keys: ['X'], label: '눈 위에 눕기 (누르고 있으면 눈 천사를 만들어요). 그네에서는 발 구르기' },
  { keys: ['스페이스'], label: '가까운 것 쓰기: 앉기, 손 쬐기, 음식 받기, 연주, 선물 상자, 따릉이, 버스, 모금 냄비, 라면, 그네, 스노우볼' },
  { keys: ['B'], label: '따릉이 벨 (타고 있을 때)' },
  { keys: ['H'], label: '화면의 글자 숨기기 (사진 찍을 때)' },
  { keys: ['?'], label: '이 도움말 열고 닫기' },
]

/** 터치 화면의 조작법 */
const TOUCH_CONTROLS: { keys: string[]; label: string }[] = [
  { keys: ['조이스틱'], label: '걷기 (고리 바깥까지 더 밀면 달리기)' },
  { keys: ['땅을 톡'], label: '그곳으로 걸어가기 (두 번 톡 하면 달려가기)' },
  { keys: ['화면 끌기'], label: '둘러보기' },
  { keys: ['두 손가락'], label: '벌리고 오므려서 가까이, 멀리 보기' },
  { keys: ['오른쪽 버튼'], label: '손 흔들기, 인사, 웃기, 눈사람 만들기(눈이 쌓였을 때)' },
  { keys: ['가운데 버튼'], label: '가까이 가면 떠요: 앉기, 손 쬐기, 음식 받기, 연주, 선물 상자, 따릉이, 버스, 모금 냄비, 라면, 그네, 스노우볼' },
  { keys: ['고양이 곁'], label: '쪼그려 앉기 버튼이 떠요. 가만히 기다리면 다가와요' },
  { keys: ['악사 앞'], label: '박수 버튼이 떠요. 치면 인사해요' },
]

/** 1초에 그리는 장수 고르기 */
const FRAME_MODES: { mode: FrameMode; label: string }[] = [
  { mode: 'save', label: '절전 (1초에 30장)' },
  { mode: 'smooth', label: '부드럽게 (60장)' },
]

/** 화질 고르기. 이름 옆에 그 단계의 화면의 점 배율을 적어 준다 */
const QUALITY_CHOICES: { choice: QualityChoice; label: string }[] = [
  { choice: 'auto', label: '자동' },
  { choice: 0, label: '선명하게' },
  { choice: 1, label: '보통' },
  { choice: 2, label: '가볍게' },
]
const QUALITY_NAMES = ['선명하게', '보통', '가볍게']

const WHEEL_MODES: { mode: WheelMode; label: string }[] = [
  { mode: 'auto', label: '알아서' },
  { mode: 'zoom', label: '항상 가까이·멀리' },
  { mode: 'look', label: '항상 둘러보기' },
]

/** 글자를 치는 칸에 초점이 있을 때는 단축키를 듣지 않는다. */
function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

export function HelpPanel() {
  const hidden = useSyncExternalStore(uiState.subscribe, uiState.isHidden)
  const open = useSyncExternalStore(uiState.subscribe, uiState.isHelpOpen)
  const [wheelMode, setWheelMode] = useState<WheelMode>(input.getWheelMode)
  const frameMode = useSyncExternalStore(frameRate.subscribe, frameRate.getMode)
  const qualityChoice = useSyncExternalStore(quality.subscribe, quality.getChoice)
  const autoLevel = useSyncExternalStore(quality.subscribe, quality.getAutoLevel)
  /** 화면을 숨긴 직후 잠깐 보여 주는 안내 */
  const [notice, setNotice] = useState(false)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || isTyping(e.target)) return
      if (e.code === 'KeyH') uiState.toggleHidden()
      else if (e.code === 'Slash') uiState.setHelpOpen(!uiState.isHelpOpen())
      else if (e.code === 'Escape') uiState.setHelpOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // 숨긴 직후 2초 동안만 "다시 보려면" 안내를 띄운다.
  useEffect(() => {
    if (!hidden) {
      setNotice(false)
      return
    }
    setNotice(true)
    const timer = window.setTimeout(() => setNotice(false), 2000)
    return () => window.clearTimeout(timer)
  }, [hidden])

  return (
    <>
      {notice && (
        <div className="hide-notice" role="status">
          {IS_TOUCH ? (
            '오른쪽 위 구석을 누르면 다시 보여요'
          ) : (
            <>
              <kbd>H</kbd>를 누르면 다시 보여요
            </>
          )}
        </div>
      )}
      {/* 터치 화면: 숨긴 동안에는 오른쪽 위 구석에 보이지 않는 버튼이 있어서, 누르면 돌아온다. */}
      {hidden && IS_TOUCH && <button type="button" className="unhide-button" aria-label="화면의 글자 다시 보기" onClick={() => uiState.toggleHidden()} />}
      {open && !hidden && (
        <div className="help-panel" role="dialog" aria-label="도움말">
          <h2>조작법</h2>
          <ul>
            {(IS_TOUCH ? TOUCH_CONTROLS : CONTROLS).map((item) => (
              <li key={item.label}>
                <span className="help-keys">
                  {item.keys.map((key) => (
                    <kbd key={key}>{key}</kbd>
                  ))}
                </span>
                {item.label}
              </li>
            ))}
          </ul>
          {!IS_TOUCH && (
            <>
              <h2>마우스 휠과 트랙패드의 쓸기</h2>
              <p>둘은 같은 신호로 들어와서 알아서 가려 쓰고 있어요. 다르게 동작하면 직접 골라 주세요.</p>
              <div className="help-choices">
                {WHEEL_MODES.map((item) => (
                  <button
                    key={item.mode}
                    className={item.mode === wheelMode ? 'help-choice help-choice-on' : 'help-choice'}
                    onClick={() => {
                      input.setWheelMode(item.mode)
                      setWheelMode(item.mode)
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </>
          )}
          <h2>화질</h2>
          <p>
            선명할수록 화면의 점을 많이 칠해서 기기가 더 일하고 더 뜨거워져요. 자동은 꾸준히 버거울 때 스스로 한 단계씩 낮춰요 (지금 자동은 {QUALITY_NAMES[autoLevel]}).
          </p>
          <div className="help-choices">
            {QUALITY_CHOICES.map((item) => (
              <button key={item.choice} className={item.choice === qualityChoice ? 'help-choice help-choice-on' : 'help-choice'} onClick={() => quality.setChoice(item.choice)}>
                {item.label}
                {item.choice !== 'auto' && ` (${quality.pixelRatioAt(item.choice)}배)`}
              </button>
            ))}
          </div>
          <h2>화면 부드러움</h2>
          <p>절전은 덜 부드럽지만 기기가 덜 뜨거워지고 배터리가 오래 가요.</p>
          <div className="help-choices">
            {FRAME_MODES.map((item) => (
              <button key={item.mode} className={item.mode === frameMode ? 'help-choice help-choice-on' : 'help-choice'} onClick={() => frameRate.setMode(item.mode)}>
                {item.label}
              </button>
            ))}
          </div>
          {IS_TOUCH && (
            <>
              <h2>사진 찍을 때</h2>
              <div className="help-choices">
                <button className="help-choice" onClick={() => uiState.toggleHidden()}>
                  화면의 글자와 버튼 숨기기
                </button>
              </div>
            </>
          )}
          <h2>만든 것들의 출처</h2>
          <div className="help-choices">
            <button className="help-choice" onClick={() => uiState.setCreditsOpen(true)}>
              크레딧 보기 (음악, 효과음, 3D 모델)
            </button>
          </div>
          <button className="help-close" onClick={() => uiState.setHelpOpen(false)}>
            닫기
          </button>
        </div>
      )}
    </>
  )
}
