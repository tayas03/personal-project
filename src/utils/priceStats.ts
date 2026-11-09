// 가격 기억과 비교
// 개수가 매번 다를 수 있어서 1개 가격(낸 돈 ÷ 개수, 원 단위 반올림)으로 비교한다.
// 가격을 넣지 않은 구매 기록은 빼고 계산한다.

import type { Purchase } from '@/utils/restock'

export type PriceInfo = {
  lastUnit: number // 지난번 1개 가격
  lowestUnit: number // 가장 쌌을 때 1개 가격
  averageUnit: number // 평균 1개 가격
  count: number // 가격을 넣은 구매 기록 수
}

const unitPrice = (price: number, quantity: number) => Math.round(price / Math.max(1, quantity))

// 가격을 넣은 기록이 하나도 없으면 null
export function getPriceInfo(purchases: Purchase[]): PriceInfo | null {
  const priced = purchases
    .filter((p): p is Purchase & { price: number } => p.price !== null && p.price !== undefined)
    // 산 날짜 순, 같은 날이면 나중에 넣은 기록이 뒤 (그래야 마지막이 '지난번')
    .sort(
      (a, b) =>
        a.purchased_at.localeCompare(b.purchased_at) || (a.created_at ?? '').localeCompare(b.created_at ?? '')
    )
  if (priced.length === 0) return null

  const units = priced.map((p) => unitPrice(p.price, p.quantity))
  return {
    lastUnit: units[units.length - 1],
    lowestUnit: Math.min(...units),
    averageUnit: Math.round(units.reduce((s, u) => s + u, 0) / units.length),
    count: units.length,
  }
}

export type PriceCompare = { text: string; tone: 'cheaper' | 'pricier' | 'same' }

// 지금 낸 돈을 지난 기록과 비교한 안내. 비교할 수 없으면 null
export function comparePrice(info: PriceInfo | null, price: number | null, quantity: number): PriceCompare | null {
  if (!info || price === null || !Number.isInteger(price) || price <= 0) return null
  const now = unitPrice(price, quantity)
  const won = (n: number) => `${n.toLocaleString('ko-KR')}원`

  if (now < info.lowestUnit) return { text: `지금까지 가장 싸게 샀어요 🎉 (1개 ${won(now)})`, tone: 'cheaper' }
  const diff = now - info.lastUnit
  if (diff > 0) return { text: `지난번보다 1개에 ${won(diff)} 비싸요`, tone: 'pricier' }
  if (diff < 0) return { text: `지난번보다 1개에 ${won(-diff)} 싸요`, tone: 'cheaper' }
  return { text: '지난번과 같은 가격이에요', tone: 'same' }
}
