'use client'

import { useEffect, useState } from 'react'
import { parsePrice, priceProblem } from '@/utils/money'
import FieldLabel from '@/components/FieldLabel'
import PriceInput from '@/components/PriceInput'
import PriceHint from '@/components/PriceHint'
import type { Purchase } from '@/utils/restock'

// [샀어요]를 누르면 나오는 작은 입력 창: 몇 개 샀는지, 낸 돈(선택)
// 휴대폰은 화면 아래에서 올라오는 모양, 넓은 화면은 가운데. 바깥을 누르거나 Esc를 누르면 닫힌다.
export default function BoughtDialog({
  productName,
  purchases,
  busy,
  onSubmit,
  onClose,
}: {
  productName: string
  purchases: Purchase[] // 지난 구매 기록 (가격 비교용)
  busy: boolean
  onSubmit: (quantity: number, price: number | null) => void
  onClose: () => void
}) {
  const [quantity, setQuantity] = useState(1)
  const [priceText, setPriceText] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const handleSubmit = () => {
    const price = parsePrice(priceText)
    const problem = priceProblem(price)
    if (problem) {
      setError(problem)
      return
    }
    onSubmit(quantity, price)
  }

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-ink/40 md:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bought-title"
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-md flex-col gap-5 rounded-t-2xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:rounded-2xl md:pb-5"
      >
        <div>
          <h2 id="bought-title" className="text-lg font-bold">
            ‘{productName}’ 샀어요
          </h2>
          <p className="text-sm text-ink/50">오늘 날짜로 구매 기록을 남겨요</p>
        </div>

        <div className="flex flex-col gap-2">
          <FieldLabel label="산 개수" hint="묶음 수" />
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="개수 줄이기"
              className="h-11 w-11 rounded-full border border-ink/15 bg-white text-xl hover:border-ink/30"
            >
              −
            </button>
            <span className="w-10 text-center text-lg font-bold">{quantity}</span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(99, q + 1))}
              aria-label="개수 늘리기"
              className="h-11 w-11 rounded-full border border-ink/15 bg-white text-xl hover:border-ink/30"
            >
              +
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <FieldLabel label="낸 돈" hint="선택 · 한 달 지출에 더해져요" />
          <PriceInput
            value={priceText}
            onChange={(v) => {
              setPriceText(v)
              setError('')
            }}
          />
          <PriceHint purchases={purchases} priceText={priceText} quantity={quantity} />
        </div>

        {error && (
          <p className="rounded-lg border border-out/30 bg-out/10 px-4 py-3 text-sm text-out">{error}</p>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={busy}
            className="flex-1 rounded-full bg-ink py-3 font-semibold text-white disabled:opacity-50"
          >
            {busy ? '기록하는 중...' : '기록하기'}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-full border border-ink/15 bg-white px-6 py-3 hover:border-ink/30 disabled:opacity-50"
          >
            취소
          </button>
        </div>
      </div>
    </div>
  )
}
