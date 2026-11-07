// 재구매 시점 계산에 쓰는 함수 모음

export type Purchase = {
  purchased_at: string // 'YYYY-MM-DD'
  quantity: number
  price?: number | null // 그 구매에서 낸 돈 전체(원). 없으면 null (다음 구매일 계산에는 쓰지 않음)
}

export type ProductWithPurchases = {
  id: string
  name: string
  category: string
  icon: string | null // 사용자가 고른 아이콘 (null = 자동)
  image_path: string | null // Storage의 사진 경로 (null = 사진 없음, 아이콘 표시)
  purchase_url: string | null
  expected_days: number
  remind_before_days: number
  snoozed_until: string | null
  purchases: Purchase[]
}

const DAY_MS = 24 * 60 * 60 * 1000

// 'YYYY-MM-DD'를 날짜 계산용 숫자(일 단위)로 변환
function toDayNumber(dateStr: string) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / DAY_MS
}

// 날짜 계산용 숫자를 다시 'YYYY-MM-DD'로 변환
function fromDayNumber(dayNumber: number) {
  return new Date(dayNumber * DAY_MS).toISOString().slice(0, 10)
}

// 오늘 날짜 (사용자 컴퓨터 시간 기준)
export function getTodayString() {
  const now = new Date()
  const offset = now.getTimezoneOffset() * 60000
  return new Date(now.getTime() - offset).toISOString().slice(0, 10)
}

function sortPurchases(purchases: Purchase[]) {
  return [...purchases].sort((a, b) => a.purchased_at.localeCompare(b.purchased_at))
}

// 1개를 며칠 쓰는지 계산
// - 구매 기록이 1개면 사용자가 입력한 값 사용
// - 2개 이상이면 최근 3번의 실제 구매 간격 평균 사용 (수량으로 나눠서 1개 기준으로 맞춤)
export function getCycleDays(product: ProductWithPurchases) {
  const sorted = sortPurchases(product.purchases)
  if (sorted.length < 2) {
    return { days: product.expected_days, learned: false }
  }

  const perUnitGaps: number[] = []
  for (let i = 1; i < sorted.length; i++) {
    const gap = toDayNumber(sorted[i].purchased_at) - toDayNumber(sorted[i - 1].purchased_at)
    if (gap > 0) {
      perUnitGaps.push(gap / sorted[i - 1].quantity)
    }
  }

  if (perUnitGaps.length === 0) {
    return { days: product.expected_days, learned: false }
  }

  const recent = perUnitGaps.slice(-3)
  const average = recent.reduce((sum, v) => sum + v, 0) / recent.length
  return { days: Math.max(1, Math.round(average)), learned: true }
}

// 다음 구매 예정일, 알림 날짜, 남은 일수 계산
export function getSchedule(product: ProductWithPurchases, today = getTodayString()) {
  const sorted = sortPurchases(product.purchases)
  const last = sorted[sorted.length - 1]
  if (!last) return null

  const cycle = getCycleDays(product)
  const nextDay = toDayNumber(last.purchased_at) + cycle.days * last.quantity

  // 알림 날짜 = 다음 구매일 - 며칠 전 알림
  // [아직 남았어요]로 미룬 날짜가 더 늦으면 그 날짜까지 미룸
  let remindDay = nextDay - product.remind_before_days
  if (product.snoozed_until) {
    remindDay = Math.max(remindDay, toDayNumber(product.snoozed_until))
  }

  const todayDay = toDayNumber(today)

  return {
    lastPurchasedAt: last.purchased_at,
    cycleDays: cycle.days,
    cycleLearned: cycle.learned,
    totalDays: cycle.days * last.quantity,
    nextPurchaseDate: fromDayNumber(nextDay),
    remindDate: fromDayNumber(remindDay),
    daysLeft: nextDay - todayDay,
    isDue: todayDay >= remindDay,
  }
}
// 'YYYY-MM-DD'에 며칠을 더한 날짜
export function addDays(dateStr: string, days: number) {
  return fromDayNumber(toDayNumber(dateStr) + days)
}