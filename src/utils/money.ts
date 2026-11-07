// 돈 표시와 입력

// 8490 → '8,490원'
export function formatWon(amount: number) {
  return `${amount.toLocaleString('ko-KR')}원`
}

// 가격 입력 칸 글자 → 숫자. 비어 있으면 null, 잘못된 값이면 NaN
// 쉼표·'원'·띄어쓰기는 무시한다 (예: '8,490원' → 8490)
export function parsePrice(text: string): number | null {
  const cleaned = text.replace(/[,\s원]/g, '')
  if (cleaned === '') return null
  if (!/^\d+$/.test(cleaned)) return NaN
  return Number(cleaned)
}

export const MAX_PRICE = 100_000_000 // 데이터베이스 check와 같음

// 가격 입력 확인. 문제가 있으면 안내 문구, 없으면 null
export function priceProblem(price: number | null) {
  if (price === null) return null
  if (!Number.isInteger(price) || price < 0) return '가격은 숫자로 넣어 주세요. 모르면 비워 두세요.'
  if (price > MAX_PRICE) return '가격이 너무 커요. 다시 확인해 주세요.'
  return null
}
