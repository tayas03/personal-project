// 입력 규칙: 화면 검사와 데이터베이스 제약 조건(supabase/sql/security_fix_2.sql)이 같은 범위를 쓴다
// 데이터베이스가 마지막으로 막고, 화면은 저장 전에 쉬운 문구로 먼저 알려준다.

import { getTodayString } from '@/utils/restock'

export const NAME_MAX = 50 // 물건 이름 글자 수
export const DAYS_MAX = 3650 // 1개 사용 기간(일), 10년
export const REMIND_MAX = 365 // 며칠 전에 알릴지
export const QUANTITY_MAX = 999 // 한 번에 산 개수
export const URL_MAX = 2000 // 구매처 링크 글자 수
export const DATE_MIN = '2000-01-01' // 산 날짜 가장 이른 날

// 구매처 링크 정리: 빈칸이면 null, "coupang.com/..."처럼 앞부분이 없으면 https://를 붙인다
export function normalizeUrl(text: string): string | null {
  const url = text.trim()
  if (!url) return null
  return /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`
}

// 물건 정보 확인. 문제가 있으면 안내 문구, 없으면 null
export function productProblem(p: {
  name: string
  expectedDays: number
  remindBeforeDays?: number
  purchaseUrl?: string
}): string | null {
  const name = p.name.trim()
  if (!name) return '물건 이름을 입력해 주세요.'
  if (name.length > NAME_MAX) return `물건 이름은 ${NAME_MAX}자까지 넣을 수 있어요.`
  if (!Number.isInteger(p.expectedDays) || p.expectedDays < 1 || p.expectedDays > DAYS_MAX)
    return `사용 기간은 1~${DAYS_MAX}일로 넣어 주세요.`
  if (
    p.remindBeforeDays !== undefined &&
    (!Number.isInteger(p.remindBeforeDays) || p.remindBeforeDays < 0 || p.remindBeforeDays > REMIND_MAX)
  )
    return `알림 시점은 0~${REMIND_MAX}일 전으로 넣어 주세요.`
  const url = p.purchaseUrl ? normalizeUrl(p.purchaseUrl) : null
  if (url && (url.length > URL_MAX || !/^https?:\/\/\S+$/i.test(url)))
    return '구매처 링크는 http:// 또는 https://로 시작하는 주소만 넣을 수 있어요.'
  return null
}

// 구매 기록 확인 (산 날짜·개수). 가격은 money.ts의 priceProblem
export function purchaseDateQuantityProblem(date: string, quantity: number, maxQuantity = QUANTITY_MAX) {
  if (!date) return '산 날짜를 골라 주세요.'
  if (date > getTodayString()) return '산 날짜는 오늘보다 늦을 수 없어요.'
  if (date < DATE_MIN) return '산 날짜를 다시 확인해 주세요.'
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > maxQuantity)
    return `개수는 1~${maxQuantity}로 넣어 주세요.`
  return null
}
