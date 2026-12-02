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
