// 화면에서 AI 기능 부르기 (우리 서버의 /api/ai/* 만 부른다. OpenRouter 키는 브라우저에 없다)
// NEXT_PUBLIC_AI_ENABLED가 'true'일 때만 AI 버튼을 보여 준다 (키가 없는 설치에서는 숨김)

import type { Category } from '@/utils/categories'
import type { ParsedPurchase } from '@/utils/purchaseImport/parseText'
import { maskSensitive } from '@/utils/ai/mask'

export const aiEnabled = process.env.NEXT_PUBLIC_AI_ENABLED === 'true'

type Result<T> = { ok: true; data: T & { remaining: number } } | { ok: false; error: string }

async function post<T>(path: string, body: unknown): Promise<Result<T>> {
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const json = (await res.json().catch(() => ({}))) as T & { remaining: number; error?: string }
    if (!res.ok) return { ok: false, error: json.error ?? 'AI가 답하지 못했어요. 잠시 뒤 다시 시도해 주세요.' }
    return { ok: true, data: json }
  } catch (e) {
    console.error('[RefillMe 오류] AI 요청', e)
    return { ok: false, error: '인터넷 연결을 확인하고 다시 시도해 주세요.' }
  }
}

// 구매 내역 글자 읽기: 보내기 전에 브라우저에서 민감한 숫자를 지운다
export const aiReadPurchases = (text: string) => post<ParsedPurchase>('/api/ai/read-purchases', { text: maskSensitive(text) })

// 물건 이름 → 분류·사용 기간 추천
export const aiGuessProduct = (name: string) => post<{ category: Category; days: number }>('/api/ai/guess-product', { name })

export type SpendingStats = {
  month: string // 'YYYY-MM'
  thisMonth: number
  lastMonth: number | null
  average: number // 최근 6개월 월평균
  missingPrice: number // 가격을 넣지 않아 빠진 기록 수
  period: 1 | 3 | 6 // categories·items가 몇 개월 합계인지
  categories: { name: Category; amount: number }[]
  items: { name: string; amount: number; count: number }[]
}

// 지출 통계 숫자 → 2~3문장 요약
export const aiSpendingSummary = (stats: SpendingStats) => post<{ summary: string }>('/api/ai/spending-summary', stats)

// 말로 빠르게 기록: 등록된 물건 이름 목록과 한 말 → 맞는 물건·개수·가격·날짜 (저장은 화면에서 확인 후)
export type QuickRecordResult = {
  items: { productId: string; name: string; quantity: number; price: number | null; date: string }[]
  unknown: string[]
}
export const aiQuickRecord = (text: string, products: { id: string; name: string }[]) =>
  post<QuickRecordResult>('/api/ai/quick-record', { text, products })
