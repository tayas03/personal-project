'use client'

import { useState } from 'react'
import { aiEnabled, aiSpendingSummary, type SpendingStats } from '@/utils/ai/client'
import { cardClass } from '@/utils/ui'

// 지출 통계 화면의 [✨ AI 한 줄 요약]: 화면이 계산한 숫자만 보내고, 2~3문장 요약을 보여 준다 (저장하지 않음)
export default function AiSummary({ stats, periodLabel }: { stats: SpendingStats; periodLabel: string }) {
  const [busy, setBusy] = useState(false)
  const [summary, setSummary] = useState<{ text: string; label: string; remaining: number } | null>(null)
  const [error, setError] = useState('')

  if (!aiEnabled) return null

  const handleClick = async () => {
    setBusy(true)
    setError('')
    const result = await aiSpendingSummary(stats)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setSummary({ text: result.data.summary, label: periodLabel, remaining: result.data.remaining })
  }

  return (
    <section className={`${cardClass} flex flex-col gap-3`} aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">✨ AI 지출 요약</h2>
        <button
          type="button"
          onClick={handleClick}
          disabled={busy}
          className="rounded-full border border-tide/40 bg-white px-4 py-2 text-sm font-medium text-tide hover:border-tide disabled:opacity-50"
        >
          {busy ? '요약하는 중...' : summary ? '다시 요약하기' : '요약 보기'}
        </button>
      </div>
      {summary ? (
        <>
          <p className="leading-relaxed">{summary.text}</p>
          <p className="text-xs text-ink/50">
            이번 달·월평균과 분류·물건({summary.label}) 숫자로 만든 요약이에요. 오늘 {summary.remaining}번 더 요약할 수 있어요.
          </p>
        </>
      ) : (
        <p className="text-sm text-ink/60">
          이번 달 지출과 많이 쓴 분류·물건을 AI가 2~3문장으로 풀어 줘요. 금액과 물건 이름만 보내고 저장하지 않아요.
        </p>
      )}
      {error && <p className="rounded-lg border border-out/30 bg-out/10 px-4 py-3 text-sm text-out">{error}</p>}
    </section>
  )
}
