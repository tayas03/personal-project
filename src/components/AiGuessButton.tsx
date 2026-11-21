'use client'

import { useState } from 'react'
import { aiEnabled, aiGuessProduct } from '@/utils/ai/client'
import type { Category } from '@/utils/categories'

// [✨ AI 추천]: 물건 이름으로 분류와 1개 사용 기간을 추천받아 칸을 채운다 (AI 기능이 켜진 설치에서만 보임)
export default function AiGuessButton({
  name,
  onGuess,
}: {
  name: string
  onGuess: (category: Category, days: number) => void
}) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)

  if (!aiEnabled) return null

  const handleClick = async () => {
    const trimmed = name.trim()
    if (!trimmed) {
      setNote({ ok: false, text: '먼저 물건 이름을 넣어 주세요.' })
      return
    }
    setBusy(true)
    setNote(null)
    const result = await aiGuessProduct(trimmed)
    setBusy(false)
    if (!result.ok) {
      setNote({ ok: false, text: result.error })
      return
    }
    onGuess(result.data.category, result.data.days)
    setNote({
      ok: true,
      text: `${result.data.category} · 1개 약 ${result.data.days}일로 채웠어요. 다르면 고쳐 주세요. (오늘 ${result.data.remaining}번 더)`,
    })
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        className="self-start rounded-full border border-tide/40 bg-white px-4 py-2 text-sm font-medium text-tide hover:border-tide disabled:opacity-50"
      >
        {busy ? '✨ 추천 받는 중...' : '✨ AI로 분류·사용 기간 추천'}
      </button>
      {note && <p className={`text-sm ${note.ok ? 'text-plenty' : 'text-out'}`}>{note.text}</p>}
    </div>
  )
}
