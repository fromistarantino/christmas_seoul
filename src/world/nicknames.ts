/**
 * 닉네임: 꾸미는 말 + 겨울 물건의 이름을 무작위로 붙여 만든다. (예: 따듯한 양초, 볼빨간 루돌프)
 *
 * 방문자가 직접 짓지 않는다. 들어올 때마다 새로 정해지고, 어디에도 저장하지 않는다.
 * 서버로는 글자가 아니라 '몇 번째 낱말인지' 번호 두 개만 오간다.
 * 그래서 닉네임이 채팅처럼 쓰이거나, 이름·연락처 같은 개인정보가 실릴 수 없다.
 *
 * 낱말을 고칠 때: 목록의 끝에 더하는 것은 괜찮다. 중간에 끼우거나 지우면,
 * 새 화면과 예전 화면을 함께 쓰는 동안 서로의 닉네임이 다르게 보인다.
 */

/** 닉네임의 번호: [꾸미는 말의 순서, 이름의 순서] */
export type NameCode = [number, number]

/** 꾸미는 말 */
const ADJECTIVES = [
  '따듯한',
  '볼빨간',
  '포근한',
  '폭신한',
  '반짝이는',
  '졸린',
  '수줍은',
  '달콤한',
  '조용한',
  '동그란',
  '말랑한',
  '설레는',
  '느긋한',
  '새하얀',
  '보송한',
  '꽁꽁 언',
  '눈 맞은',
  '따끈한',
  '소복한',
  '다정한',
  '씩씩한',
  '향긋한',
  '아늑한',
  '은은한',
  '발그레한',
  '몽글한',
  '사뿐한',
  '고요한',
  '뽀얀',
  '신난',
  '들뜬',
  '꿈꾸는',
]

/** 겨울과 크리스마스의 물건, 먹을거리, 동물 */
const NOUNS = [
  '양초',
  '루돌프',
  '눈사람',
  '붕어빵',
  '호빵',
  '군고구마',
  '귤',
  '코코아',
  '목도리',
  '털장갑',
  '털모자',
  '눈송이',
  '고드름',
  '썰매',
  '트리',
  '별',
  '종',
  '리스',
  '선물상자',
  '산타',
  '순록',
  '펭귄',
  '북극곰',
  '눈토끼',
  '쿠키',
  '군밤',
  '난로',
  '담요',
  '솔방울',
  '캐럴',
  '어묵',
  '호떡',
  '겨울밤',
  '첫눈',
  '진저쿠키',
  '방울',
]

/** 서버가 받아 주는 번호의 범위 (server/server.js의 NAME_LIMIT과 같아야 한다) */
const NAME_LIMIT = 100

/** 닉네임을 무작위로 고른다. */
export function randomNameCode(random: () => number = Math.random): NameCode {
  return [Math.floor(random() * ADJECTIVES.length), Math.floor(random() * NOUNS.length)]
}

/** 밖에서 받은 값이 닉네임의 번호가 맞는지 확인한다. 아니면 null */
export function toNameCode(value: unknown): NameCode | null {
  if (!Array.isArray(value) || value.length !== 2) return null
  const [a, n] = value as unknown[]
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < NAME_LIMIT
  return ok(a) && ok(n) ? [a, n] : null
}

/** 번호를 글자로 바꾼다. (예: [0, 0] → '따듯한 양초') */
export function nicknameText(code: NameCode): string {
  return `${ADJECTIVES[code[0] % ADJECTIVES.length]} ${NOUNS[code[1] % NOUNS.length]}`
}
