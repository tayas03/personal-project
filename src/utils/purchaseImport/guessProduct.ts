// 구매 내역에서 읽은 품목 이름으로 분류·사용 기간을 짐작하고, 이미 등록된 비슷한 물건을 찾는다.
// 짐작이 틀려도 사용자가 여러 개 등록 화면에서 고친 뒤 저장한다.

// 같은 물건을 가리키는 낱말 묶음. 위에서부터 차례로 검사하므로 더 구체적인 것을 위에 둔다.
// (예: '물티슈'가 '티슈'보다, '주방세제'가 '세제'보다, '마스크팩'이 '마스크'보다 먼저)
// 고치거나 늘릴 때는 이 표만 바꾸면 된다.
const RULES: { words: string[]; category: string; days: number }[] = [
  { words: ['물티슈'], category: '생활용품', days: 30 },
  { words: ['키친타월', '키친타올'], category: '생활용품', days: 30 },
  { words: ['각티슈', '미용티슈', '티슈'], category: '생활용품', days: 30 },
  { words: ['화장지', '휴지', '두루마리', '크리넥스', '깨끗한나라', '잘풀리는집'], category: '생활용품', days: 60 },
  { words: ['샴푸'], category: '생활용품', days: 45 },
  { words: ['린스', '컨디셔너'], category: '생활용품', days: 45 },
  { words: ['트리트먼트'], category: '생활용품', days: 60 },
  { words: ['바디워시', '샤워젤'], category: '생활용품', days: 45 },
  { words: ['핸드워시'], category: '생활용품', days: 45 },
  { words: ['비누', '솝'], category: '생활용품', days: 60 },
  { words: ['치약'], category: '생활용품', days: 30 },
  { words: ['칫솔'], category: '생활용품', days: 90 },
  { words: ['주방세제'], category: '생활용품', days: 45 },
  { words: ['섬유유연제', '유연제'], category: '생활용품', days: 60 },
  { words: ['세탁세제', '세제'], category: '생활용품', days: 60 },
  { words: ['표백제'], category: '생활용품', days: 90 },
  { words: ['쓰레기봉투', '종량제'], category: '생활용품', days: 30 },
  { words: ['지퍼백', '위생백', '위생장갑'], category: '생활용품', days: 60 },
  { words: ['마스크팩', '시트마스크'], category: '화장품', days: 30 },
  { words: ['마스크'], category: '생활용품', days: 30 },
  { words: ['렌즈세척액', '식염수', '렌즈액'], category: '기타', days: 30 },
  { words: ['렌즈'], category: '기타', days: 30 },
  { words: ['클렌징', '클렌저', '폼클렌징'], category: '화장품', days: 45 },
  { words: ['선크림', '선블록', '선스틱'], category: '화장품', days: 60 },
  { words: ['바디로션'], category: '화장품', days: 60 },
  { words: ['로션', '에멀전'], category: '화장품', days: 60 },
  { words: ['토너', '스킨'], category: '화장품', days: 60 },
  { words: ['세럼', '앰플', '에센스'], category: '화장품', days: 60 },
  { words: ['비타민'], category: '영양제', days: 30 },
  { words: ['유산균'], category: '영양제', days: 30 },
  { words: ['오메가'], category: '영양제', days: 30 },
  { words: ['루테인'], category: '영양제', days: 30 },
  { words: ['마그네슘'], category: '영양제', days: 30 },
  { words: ['영양제'], category: '영양제', days: 30 },
  { words: ['생수', '샘물', '삼다수', '백산수', '아이시스', '에비앙', '평창수', '탐사수'], category: '식품', days: 14 },
  { words: ['탄산수'], category: '식품', days: 14 },
  { words: ['콜라', '사이다', '펩시', '탄산음료', '제로슈거'], category: '식품', days: 14 },
  { words: ['우유'], category: '식품', days: 7 },
  { words: ['계란', '달걀'], category: '식품', days: 14 },
  { words: ['라면'], category: '식품', days: 14 },
  { words: ['햇반', '즉석밥'], category: '식품', days: 14 },
  { words: ['원두', '캡슐커피', '커피'], category: '식품', days: 30 },
  { words: ['쌀'], category: '식품', days: 30 },
  { words: ['사료'], category: '기타', days: 30 },
  { words: ['고양이모래', '배변패드'], category: '기타', days: 30 },
]

const DEFAULT_GUESS = { category: '기타', days: 30 }

// 비교용으로 띄어쓰기·기호를 없애고 소문자로
function normalize(text: string) {
  return text.toLowerCase().replace(/[^0-9a-z가-힣]/g, '')
}

// 이름에 들어 있는 첫 번째 낱말 묶음 번호 (없으면 -1)
function ruleIndex(name: string) {
  const text = normalize(name)
  return RULES.findIndex((r) => r.words.some((w) => text.includes(w)))
}

export function guessProduct(name: string) {
  const i = ruleIndex(name)
  return i >= 0 ? { category: RULES[i].category, days: RULES[i].days } : DEFAULT_GUESS
}

// 두 글자씩 묶어 얼마나 겹치는지 (0~1)
function bigramSimilarity(a: string, b: string) {
  if (a.length < 2 || b.length < 2) return 0
  const grams = (s: string) => {
    const list: string[] = []
    for (let i = 0; i < s.length - 1; i++) list.push(s.slice(i, i + 2))
    return list
  }
  const ga = grams(a)
  const gb = grams(b)
  let same = 0
  const rest = [...gb]
  for (const g of ga) {
    const j = rest.indexOf(g)
    if (j >= 0) {
      same++
      rest.splice(j, 1)
    }
  }
  return (2 * same) / (ga.length + gb.length)
}

export type ExistingProduct = { id: string; name: string }

// 이미 등록된 물건 중 이름이 비슷한 것 하나 (없으면 null)
// - 한쪽 이름이 다른 쪽에 통째로 들어 있거나
// - 같은 낱말 묶음(예: 휴지·화장지)에 속하거나
// - 글자가 절반 이상 겹치면 비슷하다고 본다
export function findSimilarProduct(name: string, products: ExistingProduct[]) {
  const target = normalize(name)
  const targetRule = ruleIndex(name)
  let best: { product: ExistingProduct; score: number } | null = null

  for (const product of products) {
    const other = normalize(product.name)
    if (!other || !target) continue

    let score = bigramSimilarity(target, other)
    if (other.length >= 2 && (target.includes(other) || other.includes(target))) score = Math.max(score, 0.9)
    if (targetRule >= 0 && targetRule === ruleIndex(product.name)) score = Math.max(score, 0.8)

    if (score >= 0.5 && (!best || score > best.score)) best = { product, score }
  }
  return best?.product ?? null
}

// ── 글자 인식 오타 고치기 ──────────────────────────────────────
// 한글 한 글자를 자음·모음(초성, 중성, 종성) 번호 3개로 나눈다. 한글이 아니면 글자 그대로.
function toJamo(word: string) {
  const parts: (number | string)[] = []
  for (const ch of word) {
    const code = ch.charCodeAt(0) - 0xac00
    if (code >= 0 && code < 11172) {
      parts.push(Math.floor(code / 588), 100 + Math.floor((code % 588) / 28), 200 + (code % 28))
    } else {
      parts.push(ch)
    }
  }
  return parts
}

// 자음·모음 기준으로 몇 개가 다른지 (편집 거리)
function jamoDistance(a: string, b: string) {
  const x = toJamo(a)
  const y = toJamo(b)
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j)
  for (let i = 1; i <= x.length; i++) {
    const cur = [i]
    for (let j = 1; j <= y.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[y.length]
}

const isHangulWord = (t: string) => /^[가-힣]{2,}$/.test(t)

// 글자 인식이 한 글자씩 띄어 읽은 것을 붙인다 (예: '제 로 슈거 라 임 향' → '제로 슈거 라임향')
function joinSingleSyllables(tokens: string[]) {
  const out: string[] = []
  let run = ''
  for (const t of tokens) {
    if (/^[가-힣]$/.test(t)) {
      run += t
      continue
    }
    if (run) out.push(run)
    run = ''
    out.push(t)
  }
  if (run) out.push(run)
  return out
}

// 읽은 이름의 오타를 고친다.
// - 한 글자씩 떨어진 한글을 붙이고
// - 사전(분류 표 낱말 + 이미 등록한 물건 이름의 낱말)과 자음·모음이 하나만 다른 낱말은 사전 낱말로 바꾼다 (예: 펜시 → 펩시)
// 사전에 없는 낱말은 그대로 둔다.
export function correctName(name: string, existingNames: string[] = []) {
  const dictionary = new Set<string>()
  for (const r of RULES) r.words.forEach((w) => isHangulWord(w) && dictionary.add(w))
  for (const n of existingNames) n.split(/[^가-힣]+/).forEach((w) => isHangulWord(w) && dictionary.add(w))

  const tokens = joinSingleSyllables(name.split(/\s+/).filter(Boolean))
  return tokens
    .map((token) => {
      if (!isHangulWord(token) || dictionary.has(token)) return token
      for (const word of dictionary) {
        if (word.length === token.length && jamoDistance(word, token) === 1) return word
      }
      return token
    })
    .join(' ')
}
