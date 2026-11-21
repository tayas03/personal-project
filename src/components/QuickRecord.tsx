'use client'

import { useState } from 'react'
import { createClient } from '@/utils/supabase'
import { aiEnabled, aiQuickRecord } from '@/utils/ai/client'
import { registerProducts } from '@/utils/registerProducts'
import { parsePrice, priceProblem } from '@/utils/money'
import { DATE_MIN, purchaseDateQuantityProblem } from '@/utils/inputRules'
import { getTodayString } from '@/utils/restock'
import { friendlyError } from '@/utils/errors'
import { cardClass, inputClass } from '@/utils/ui'

// 대시보드의 [✨ 말로 빠르게 기록]
// "휴지 2개랑 샴푸 샀어"처럼 쓰면 AI가 등록된 물건에서 맞는 것을 찾아 미리 보여 주고,
// 사용자가 확인·고친 뒤 [기록하기]를 눌러야 저장한다 (AI는 저장하지 않음)
// 보내는 것: 쓴 글과 내 물건 이름 목록 (저장하지 않음)

type Draft = { productId: string; name: string; checked: boolean; quantity: number; priceText: string; date: string }

export default function QuickRecord({
  products,
  onSaved,
}: {
  products: { id: string; name: string }[]
  onSaved: () => void | Promise<void>
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [unknown, setUnknown] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  if (!aiEnabled || products.length === 0) return null

  const update = (i: number, patch: Partial<Draft>) =>
    setDrafts((list) => list.map((d, j) => (j === i ? { ...d, ...patch } : d)))

  const handlePreview = async () => {
    setError('')
    setMessage('')
    if (!text.trim()) {
      setError('무엇을 샀는지 적어 주세요. 예: 휴지 2개랑 샴푸 샀어')
      return
    }
    setBusy(true)
    const result = await aiQuickRecord(text, products)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setDrafts(
      result.data.items.map((item) => ({
        productId: item.productId,
        name: item.name,
        checked: true,
        quantity: item.quantity,
        priceText: item.price === null ? '' : item.price.toLocaleString('ko-KR'),
        date: item.date,
      }))
    )
    setUnknown(result.data.unknown)
    if (result.data.items.length === 0) {
      setError('등록된 물건 중에서 찾지 못했어요. 물건 이름을 넣어 다시 적어 주세요.')
    } else {
      setMessage(`이렇게 기록할까요? 확인하고 고친 뒤 [기록하기]를 눌러 주세요. (오늘 ${result.data.remaining}번 더)`)
    }
  }

  const chosen = drafts.filter((d) => d.checked)

  const handleSave = async () => {
    setError('')
    for (const d of chosen) {
      const problem = purchaseDateQuantityProblem(d.date, d.quantity, 99) ?? priceProblem(parsePrice(d.priceText))
      if (problem) {
        setError(`${d.name}: ${problem}`)
        return
      }
    }
    setBusy(true)
    const { error: saveError } = await registerProducts(
      createClient(),
      chosen.map((d) => ({ product_id: d.productId, quantity: d.quantity, purchased_at: d.date, price: parsePrice(d.priceText) }))
    )
    setBusy(false)
    if (saveError) {
      setError(friendlyError('기록하지 못했어요. 아무것도 저장되지 않았어요.', saveError))
      return
    }
    setMessage(`${chosen.length}개를 기록했어요.`)
    setDrafts([])
    setUnknown([])
    setText('')
    await onSaved()
  }

  return (
    <section className={`${cardClass} flex flex-col gap-3`}>
      <div>
        <h2 className="font-bold">✨ 말로 빠르게 기록</h2>
        <p className="text-sm text-ink/60">산 것을 적으면 내 물건에서 찾아 [샀어요]를 한 번에 채워 줘요.</p>
      </div>
      <div className="flex flex-col gap-2 md:flex-row">
        <input
          className={`${inputClass} min-w-0 flex-1`}
          value={text}
          maxLength={300}
          placeholder="예: 휴지 2개랑 샴푸 샀어, 어제 렌즈 15,000원"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) handlePreview()
          }}
          aria-label="산 것 적기"
        />
        <button
          type="button"
          onClick={handlePreview}
          disabled={busy}
          className="shrink-0 rounded-full border border-tide/40 bg-white px-5 py-2.5 text-sm font-medium text-tide hover:border-tide disabled:opacity-50"
        >
          {busy && drafts.length === 0 ? '찾는 중...' : '✨ 찾아보기'}
        </button>
      </div>

      {drafts.length > 0 && (
        <ul className="flex flex-col gap-2">
          {drafts.map((d, i) => (
            <li key={d.productId} className="flex flex-wrap items-center gap-2 rounded-lg bg-mist px-3 py-2">
              <label className="flex min-w-0 flex-1 items-center gap-2">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-tide"
                  checked={d.checked}
                  onChange={(e) => update(i, { checked: e.target.checked })}
                />
                <span className="truncate font-medium">{d.name}</span>
              </label>
              <input
                type="number"
                min={1}
                max={99}
                className={`${inputClass} w-20`}
                value={String(d.quantity)}
                onChange={(e) => update(i, { quantity: Number(e.target.value) })}
                aria-label={`${d.name} 개수`}
              />
              <span className="text-sm">개</span>
              <input
                className={`${inputClass} w-28`}
                inputMode="numeric"
                placeholder="가격(선택)"
                value={d.priceText}
                onChange={(e) => update(i, { priceText: e.target.value })}
                aria-label={`${d.name} 낸 돈`}
              />
              <input
                type="date"
                min={DATE_MIN}
                max={getTodayString()}
                className={`${inputClass} w-40`}
                value={d.date}
                onChange={(e) => update(i, { date: e.target.value })}
                aria-label={`${d.name} 산 날짜`}
              />
            </li>
          ))}
        </ul>
      )}

      {unknown.length > 0 && (
        <p className="text-sm text-ink/60">
          등록되지 않은 물건: {unknown.join(', ')}. 위쪽 [물건 등록]에서 먼저 등록해 주세요.
        </p>
      )}
      {message && <p className="text-sm font-semibold text-plenty">{message}</p>}
      {error && <p className="rounded-lg border border-out/30 bg-out/10 px-4 py-3 text-sm text-out">{error}</p>}

      {drafts.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={busy || chosen.length === 0}
            className="rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? '기록하는 중...' : `${chosen.length}개 기록하기`}
          </button>
          <button
            type="button"
            onClick={() => {
              setDrafts([])
              setUnknown([])
              setMessage('')
            }}
            className="rounded-full border border-ink/15 bg-white px-5 py-2.5 text-sm"
          >
            취소
          </button>
        </div>
      )}
      <p className="text-xs text-ink/50">쓴 글과 내 물건 이름만 AI로 보내고, 저장하지 않아요. 저장은 [기록하기]를 눌러야 돼요.</p>
    </section>
  )
}
