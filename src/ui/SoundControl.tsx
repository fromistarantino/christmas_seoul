/**
 * 소리 버튼: 누르면 음악과 환경음이 켜지고 꺼진다. 마우스를 올리면 음량 막대가 나온다.
 */
import { useSyncExternalStore } from 'react'
import { audioEngine } from '../audio/audioEngine'

export function SoundControl() {
  const sound = useSyncExternalStore(audioEngine.subscribe, audioEngine.getState)
  const label = sound.on ? '소리 끄기' : '소리 켜기'

  return (
    <div className="sound-control">
      <button
        type="button"
        className="sound-button"
        aria-label={label}
        aria-pressed={sound.on}
        title={label}
        onClick={() => audioEngine.setOn(!sound.on)}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          {/* 음표 */}
          <path
            d="M9 17.5V6.2l9-2v10.3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <ellipse cx="6.8" cy="17.6" rx="2.6" ry="2.1" fill="currentColor" />
          <ellipse cx="15.8" cy="14.6" rx="2.6" ry="2.1" fill="currentColor" />
          {/* 꺼져 있을 때는 빗금을 긋는다 */}
          {!sound.on && (
            <path d="M4 3.5l16 17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          )}
        </svg>
      </button>
      {/* 브라우저는 무언가 누르기 전에는 소리를 못 내게 막는다. 처음 한 번만 알려 준다. */}
      {!sound.started && <span className="sound-hint">화면을 누르면 음악이 시작돼요</span>}
      <input
        className="sound-volume"
        type="range"
        min="0"
        max="1"
        step="0.01"
        value={sound.volume}
        aria-label="음량"
        onChange={(e) => audioEngine.setVolume(Number(e.target.value))}
        // 조절을 마치면 초점을 풀어서, 방향키가 다시 시점 조작에 쓰이게 한다.
        onPointerUp={(e) => e.currentTarget.blur()}
      />
    </div>
  )
}
