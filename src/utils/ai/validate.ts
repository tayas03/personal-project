// AI 답 검사: 모양과 범위를 확인하고, 이상한 값은 버리거나 범위 안으로 맞춘다
// (AI 답은 믿지 않는다. 데이터베이스 제약 조건·inputRules.ts와 같은 범위)

import { CATEGORIES, type Category } from '@/utils/categories'
import type { ParsedPurchase } from '@/utils/purchaseImport/parseText'

const CATEGORY_NAMES = CATEGORIES.map((c) => c.name) as readonly string[]
const isCategory = (v: unknown): v is Category => typeof v === 'string' && CATEGORY_NAMES.includes(v)
const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : typeof v === 'string' && /^\d+$/.test(v.replace(/,/g, '')) ? Number(v.replace(/,/g, '')) : null)
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

// 구매 내역 읽기 답 → 화면이 쓰는 모양 (품목은 최대 50개, 이름 50자, 개수 1~999, 가격 0~1억, 날짜는 오늘까지)
export function validateRead(value: unknown, lineCount: number, today: string): ParsedPurchase {
  const obj = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const date =
    typeof obj.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.date) && obj.date >= '2000-01-01' && obj.date <= today
      ? obj.date
      : null
  const rawItems = Array.isArray(obj.items) ? obj.items.slice(0, 50) : []
  const items: ParsedPurchase['items'] = []
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    const name = clean(r.name, 50)
    if (name.replace(/[^가-힣a-zA-Z]/g, '').length < 2) continue
    const quantity = int(r.quantity)
    const price = int(r.price)
    const line = int(r.line)
    const days = int(r.days)
    items.push({
      name,
      quantity: quantity !== null && quantity >= 1 && quantity <= 999 ? quantity : 1,
      price: price !== null && price >= 0 && price <= 100_000_000 ? price : null,
      lineIndex: line !== null && line >= 0 && line < lineCount ? line : -1,
      category: isCategory(r.category) ? r.category : undefined,
      days: days !== null && days >= 1 && days <= 3650 ? days : undefined,
    })
  }
  return { date, items }
}

// 사용 기간 추천 답
export function validateGuess(value: unknown): { category: Category; days: number } | null {
  const obj = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const days = int(obj.days)
  if (!isCategory(obj.category) || days === null || days < 1 || days > 3650) return null
  return { category: obj.category, days }
}

// 지출 요약 답 (2~3문장, 300자까지)
export function validateSummary(value: unknown): string | null {
  const obj = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const text = clean(obj.summary, 300)
  return text.length >= 5 ? text : null
}
