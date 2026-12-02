/** vite.config.ts가 public/audio 폴더를 읽어 만들어 주는 재생목록 */
declare module 'virtual:playlist' {
  export interface Track {
    /** 파일 이름 */
    file: string
    title: string
    composer: string
    source: string
    license: string
  }
  const playlist: Track[]
  export default playlist
}

interface ImportMetaEnv {
  /** 동시 접속용 방 서버의 주소 (예: wss://example.onrender.com). 없으면 혼자 접속하는 버전으로 빌드된다 */
  readonly VITE_SERVER_URL?: string
}
