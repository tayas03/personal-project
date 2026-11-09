// 재구매 시점 계산에 쓰는 함수 모음

export type Purchase = {
  purchased_at: string // 'YYYY-MM-DD'
  quantity: number
  price?: number | null // 그 구매에서 낸 돈 전체(원). 없으면 null (다음 구매일 계산에는 쓰지 않음)
  created_at?: string // 기록을 넣은 시각. 같은 날 산 기록이 여럿일 때 순서를 정하는 데만 쓴다
  user_id?: string // 기록한 사람 (우리 집과 함께 쓰는 물건은 다른 사람일 수 있음)
}

export type ProductWithPurchases = {
  id: string
  user_id?: string // 만든 사람
  household_id?: string | null // 값이 있으면 '우리 집과 함께' 쓰는 물건
  name: string
  category: string
  icon: string | null // 사용자가 고른 아이콘 (null = 자동)
  image_path: string | null // Storage의 사진 경로 (null = 사진 없음, 아이콘 표시)
  purchase_url: string | null
  expected_days: number
  remind_before_days: number
  snoozed_until: string | null
  ran_out_at?: string | null // [다 썼어요]를 누른 날. 다시 사면 비운다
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

// 산 날짜 순으로 정렬하고, 같은 날 산 기록은 개수를 더해 한 번에 산 것으로 합친다
// (같은 날 1개씩 세 번 기록했으면 그날 3개를 산 것으로 계산)
function mergeByDate(purchases: Purchase[]) {
  const byDate = new Map<string, number>()
  for (const p of purchases) byDate.set(p.purchased_at, (byDate.get(p.purchased_at) ?? 0) + p.quantity)
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([purchased_at, quantity]) => ({ purchased_at, quantity }))
}

// 다음 구매 예정일, 알림 날짜, 남은 일수 계산 (재고를 쌓는 방식)
// - 1개는 입력한 사용 기간(expected_days)만큼 쓴다고 본다. 정확한 사용 기간을 배우지 않고, 대략 언제쯤 살지 알려주는 용도
// - 산 물건은 재고로 쌓인다: 아직 남아 있을 때 더 사면 남은 기간 뒤에 이어 붙이고, 다 쓴 뒤에 사면 그날부터 새로 센다
//   예) 30일 쓰는 물건을 11/1에 1개, 11/10에 2개 → 11/1 + 30일 × 3개 = 1/30쯤 다 씀
export function getSchedule(product: ProductWithPurchases, today = getTodayString()) {
  const merged = mergeByDate(product.purchases)
  const last = merged[merged.length - 1]
  if (!last) return null

  const cycleDays = Math.max(1, product.expected_days)
  const ranOutDay = product.ran_out_at ? toDayNumber(product.ran_out_at) : null
  let ranOutPassed = false // [다 썼어요] 뒤에 산 기록을 이미 지났는지
  let runOutDay = -Infinity // 지금 가진 재고를 다 쓰는 날
  let stockStartDay = 0 // 지금 재고를 쓰기 시작한 날 (게이지 계산용)
  for (const p of merged) {
    const day = toDayNumber(p.purchased_at)
    // [다 썼어요]를 누른 날 뒤에 산 기록이면, 그 전 재고는 그날 다 쓴 것으로 본다
    if (ranOutDay !== null && !ranOutPassed && day > ranOutDay) {
      runOutDay = ranOutDay
      ranOutPassed = true
    }
    if (day >= runOutDay) stockStartDay = day // 다 쓴 뒤에 샀으면 그날부터 새로
    runOutDay = Math.max(runOutDay, day) + cycleDays * p.quantity
  }

  const lastDay = toDayNumber(last.purchased_at)
  // 마지막으로 산 뒤에 [다 썼어요]를 눌렀으면 지금 재고는 그날 떨어진 것
  const ranOut = ranOutDay !== null && ranOutDay >= lastDay
  if (ranOut) runOutDay = ranOutDay
  const nextDay = runOutDay

  // 알림 날짜 = 다 쓰는 날 - 며칠 전 알림
  // 단, 마지막으로 산 날부터 남은 기간의 절반이 지나기 전에는 알리지 않음
  // (사용 기간이 알림 시점보다 짧으면 사자마자 '곧 사야 해요'가 되는 문제 방지)
  // [아직 남았어요]로 미룬 날짜가 더 늦으면 그 날짜까지 미룸
  let remindDay = ranOut
    ? nextDay // 다 썼으면 바로 '곧 사야 해요'
    : Math.max(nextDay - product.remind_before_days, lastDay + Math.ceil((nextDay - lastDay) / 2))
  if (product.snoozed_until) {
    remindDay = Math.max(remindDay, toDayNumber(product.snoozed_until))
  }

  const todayDay = toDayNumber(today)

  return {
    lastPurchasedAt: last.purchased_at,
    cycleDays,
    totalDays: nextDay - stockStartDay, // 지금 재고로 쓸 수 있는 전체 기간 (게이지 기준)
    nextPurchaseDate: fromDayNumber(nextDay),
    remindDate: fromDayNumber(remindDay),
    daysLeft: nextDay - todayDay,
    isDue: todayDay >= remindDay,
    ranOut, // [다 썼어요]로 다 떨어졌다고 기록한 상태
  }
}

// 'YYYY-MM-DD'에 며칠을 더한 날짜
export function addDays(dateStr: string, days: number) {
  return fromDayNumber(toDayNumber(dateStr) + days)
}