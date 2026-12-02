/**
 * 크레딧: 화면 구석의 작은 버튼을 누르면 음악과 3D 모델의 제목, 만든 이, 출처, 라이선스가 나온다.
 * 음악은 public/audio/credits.json(재생목록에 함께 들어 있다), 모델은 public/models/credits.json에서 온다.
 */
import { useEffect, useState } from 'react'
import { audioEngine } from '../audio/audioEngine'

interface ModelCredit {
  title: string
  author: string
  source: string
  license: string
}

export function MusicCredits() {
  const [open, setOpen] = useState(false)
  const [models, setModels] = useState<ModelCredit[]>([])

  // 모델 크레딧은 처음 열 때 한 번만 읽어 온다.
  useEffect(() => {
    if (!open || models.length > 0) return
    fetch(`${import.meta.env.BASE_URL}models/credits.json`)
      .then((r) => r.json())
      .then((list: ModelCredit[]) => setModels(list))
      .catch(() => {
        // 읽지 못해도 음악 크레딧은 그대로 보여 준다.
      })
  }, [open, models.length])

  return (
    <div className="credits">
      {open && (
        <div className="credits-panel" role="dialog" aria-label="크레딧">
          {audioEngine.playlist.length > 0 && (
            <>
              <h2>음악</h2>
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
            </>
          )}
          {models.length > 0 && (
            <>
              <h2>3D 모델</h2>
              <ul>
                {models.map((model) => (
                  <li key={model.title}>
                    <strong>{model.title}</strong>
                    <span>{model.author}</span>
                    <small>
                      {model.source} · {model.license}
                    </small>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <button type="button" className="credits-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        크레딧
      </button>
    </div>
  )
}
