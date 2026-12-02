/**
 * 음악 크레딧: 화면 구석의 작은 버튼을 누르면 곡명, 작곡가, 출처, 라이선스가 나온다.
 * 내용은 public/audio/credits.json 에서 온다(재생목록에 함께 들어 있다).
 */
import { useState } from 'react'
import { audioEngine } from '../audio/audioEngine'

export function MusicCredits() {
  const [open, setOpen] = useState(false)
  if (audioEngine.playlist.length === 0) return null

  return (
    <div className="credits">
      {open && (
        <div className="credits-panel" role="dialog" aria-label="음악 크레딧">
          <h2>음악 크레딧</h2>
          <ul>
            {audioEngine.playlist.map((track) => (
              <li key={track.file}>
                <strong>{track.title}</strong>
                <span>{track.composer}</span>
                <small>
                  {track.source}
                  {track.license ? ` · ${track.license}` : ''}
                </small>
              </li>
            ))}
          </ul>
        </div>
      )}
      <button type="button" className="credits-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        음악 크레딧
      </button>
    </div>
  )
}
