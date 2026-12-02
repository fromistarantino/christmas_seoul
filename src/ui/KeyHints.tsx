/**
 * 화면 아래의 작은 조작 안내.
 * 4단계에서 몸짓(손 흔들기, 인사, 눈사람) 키가 여기에 추가된다.
 */
const HINTS: { keys: string[]; label: string }[] = [
  { keys: ['W', 'A', 'S', 'D'], label: '걷기' },
  { keys: ['드래그'], label: '둘러보기' },
]

export function KeyHints() {
  return (
    <div className="key-hints" aria-label="조작 안내">
      {HINTS.map((hint) => (
        <span className="key-hint" key={hint.label}>
          {hint.keys.map((key) => (
            <kbd key={key}>{key}</kbd>
          ))}
          {hint.label}
        </span>
      ))}
    </div>
  )
}
