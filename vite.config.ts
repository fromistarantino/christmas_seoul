import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const AUDIO_DIR = path.resolve(__dirname, 'public/audio')
const AUDIO_FILE = /\.(mp3|ogg|m4a|wav)$/i

interface Credit {
  file: string
  title?: string
  composer?: string
  source?: string
  license?: string
}

/**
 * 재생목록 자동 생성.
 * public/audio 폴더의 음악 파일 목록을 읽어 'virtual:playlist'라는 가상 파일로 만들어 준다.
 * 파일을 넣거나 빼면 코드를 고치지 않아도 재생목록이 바뀐다.
 * 곡명과 작곡가는 public/audio/credits.json에 적힌 것을 쓰고, 없으면 파일 이름에서 만든다.
 */
function audioPlaylist(): Plugin {
  const virtualId = 'virtual:playlist'
  const resolvedId = '\0' + virtualId

  function readTracks() {
    if (!fs.existsSync(AUDIO_DIR)) return []
    let credits: Credit[] = []
    try {
      credits = JSON.parse(fs.readFileSync(path.join(AUDIO_DIR, 'credits.json'), 'utf-8'))
    } catch {
      // credits.json이 없거나 형식이 틀리면 파일 이름만으로 만든다.
    }
    return fs
      .readdirSync(AUDIO_DIR)
      .filter((name) => AUDIO_FILE.test(name))
      .sort((a, b) => a.localeCompare(b))
      .map((file) => {
        const credit = credits.find((c) => c.file === file)
        const nameOnly = file.replace(AUDIO_FILE, '').replace(/[-_]+/g, ' ').trim()
        return {
          file,
          title: credit?.title ?? nameOnly,
          composer: credit?.composer ?? '',
          source: credit?.source ?? '',
          license: credit?.license ?? '',
        }
      })
  }

  return {
    name: 'audio-playlist',
    resolveId(source) {
      return source === virtualId ? resolvedId : undefined
    },
    load(id) {
      return id === resolvedId ? `export default ${JSON.stringify(readTracks())}` : undefined
    },
    // 개발 중에 음악 파일이 바뀌면 화면을 새로 불러온다.
    configureServer(server) {
      const reload = (file: string) => {
        if (!file.startsWith(AUDIO_DIR)) return
        const mod = server.moduleGraph.getModuleById(resolvedId)
        if (mod) server.moduleGraph.invalidateModule(mod)
        server.ws.send({ type: 'full-reload' })
      }
      server.watcher.on('add', reload).on('unlink', reload).on('change', reload)
    },
  }
}

// Vite 설정 파일: 개발 서버와 빌드 방식을 정한다.
export default defineConfig({
  plugins: [react(), audioPlaylist()],
  // 상대 경로로 빌드해서, 어떤 주소(하위 폴더 포함)에 올려도 파일을 찾을 수 있게 한다.
  base: './',
  server: {
    // 개발 서버 주소: http://localhost:5173
    port: 5173,
  },
})
