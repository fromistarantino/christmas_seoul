/**
 * 크레딧: 도움말의 "크레딧 보기"를 누르면 음악, 효과음, 3D 모델의 제목, 만든 이, 출처, 라이선스가 나온다.
 * 음악은 public/audio/credits.json(재생목록에 함께 들어 있다), 효과음 파일은 public/audio/sfx/sounds.json,
 * 모델은 public/models/credits.json에서 온다. 파일을 더하고 그 목록에 적으면 여기에도 저절로 나온다.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { audioEngine } from '../audio/audioEngine'
import { readSfxManifest, type SfxEntry } from '../audio/sfx'
import { uiState } from './uiState'

interface ModelCredit {
  title: string
  author: string
  source: string
  license: string
}

export function MusicCredits() {
  // 화면에 늘 떠 있던 버튼은 없앴다. 도움말에서 연다(uiState).
  const open = useSyncExternalStore(uiState.subscribe, uiState.isCreditsOpen)
  const [models, setModels] = useState<ModelCredit[]>([])
  const [sounds, setSounds] = useState<SfxEntry[]>([])

  // 모델 크레딧은 처음 열 때 한 번만 읽어 온다.
  useEffect(() => {
    if (!open || models.length > 0) return
    fetch(`${import.meta.env.BASE_URL}models/credits.json`)
      .then((r) => r.json())
      .then((list: ModelCredit[]) => setModels(list))
      .catch(() => {
        // 읽지 못해도 음악 크레딧은 그대로 보여 준다.
      })
    readSfxManifest().then(setSounds)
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
          <h2>효과음과 거리의 음악</h2>
          <ul>
            {sounds.map((sound) => (
              <li key={sound.name + sound.file}>
                <strong>{sound.title ?? sound.file}</strong>
                <span>{sound.author ?? ''}</span>
                <small>
                  {sound.source ?? ''}
                  {sound.license ? ` · ${sound.license}` : ''}
                </small>
              </li>
            ))}
            <li>
              <strong>{sounds.length > 0 ? '그 밖의 효과음' : '효과음'}</strong>
              <span>이 사이트에서 직접 만든 소리</span>
              <small>발소리, 종, 불꽃, 분수, 고양이, 자전거 벨 등은 음원 파일 없이 코드로 만든 소리입니다</small>
            </li>
            <li>
              <strong>거리 합주와 악사의 캐럴</strong>
              <span>Jingle Bells · Stille Nacht(고요한 밤) · Deck the Halls</span>
              <small>저작권이 끝난 옛 캐럴 · 음표를 직접 적어 코드로 연주</small>
            </li>
          </ul>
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
          <h2>배경 (서울의 거리 모델)</h2>
          <ul>
            <li>
              <strong>흥인지문과 청계천</strong>
              <span>에이콘3D의 무료 서울 에셋(DP2)</span>
              <small>웹에서 볼 수 있게 줄이고 눈과 불빛을 입혔습니다</small>
            </li>
            <li>
              <strong>반포 한강공원 · 여의도 한강공원</strong>
              <span>서울 에셋(BP_2013, YH2_2013)</span>
              <small>웹에서 볼 수 있게 줄여 만들었습니다 · 출처 표기 확인 중</small>
            </li>
          </ul>
          <button type="button" className="credits-button" onClick={() => uiState.setCreditsOpen(false)}>
            닫기
          </button>
        </div>
      )}
    </div>
  )
}
