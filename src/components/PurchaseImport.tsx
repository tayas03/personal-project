'use client'

import { useState, type ChangeEvent } from 'react'
import { getTodayString } from '@/utils/restock'
import { readImageText, type ReadProgress } from '@/utils/purchaseImport/readImage'
import { parsePurchaseText, type ParsedPurchase } from '@/utils/purchaseImport/parseText'
import { cardClass, choiceClass, inputClass } from '@/utils/ui'
import FieldLabel from '@/components/FieldLabel'

// 구매 내역으로 채우기 (베타)
// 영수증 사진, 주문 내역 캡처, 주문 내역 글자 붙여넣기 중 하나로 여러 개 등록 화면의 목록을 미리 채운다.
// 사진과 글자는 이 브라우저 안에서만 읽고, 서버에 올리거나 저장하지 않는다.

type Mode = 'receipt' | 'capture' | 'paste'

const MODES: { key: Mode; label: string }[] = [
  { key: 'receipt', label: '🧾 영수증 사진' },
  { key: 'capture', label: '📱 주문 캡처' },
  { key: 'paste', label: '📋 글자 붙여넣기' },
]

export default function PurchaseImport({
  onParsed,
}: {
  // 읽은 결과를 목록에 넣고, 실제로 넣은 개수를 돌려준다
  onParsed: (result: ParsedPurchase) => number
}) {
  const [mode, setMode] = useState<Mode>('receipt')
  const [pasted, setPasted] = useState('')
  const [progress, setProgress] = useState<ReadProgress | null>(null)
  const [rawText, setRawText] = useState('') // 읽은 글자 (정확도 확인용, 저장하지 않음)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const busy = progress !== null

  const applyText = (text: string) => {
    setRawText(text)
    const result = parsePurchaseText(text, getTodayString())
    const added = onParsed(result)
    if (added === 0) {
      setMessage('')
      setError('품목을 찾지 못했어요. 다른 방법을 써 보거나 아래에서 직접 입력해 주세요.')
      return
    }
    setError('')
    setMessage(
      `${added}개를 목록에 넣었어요.` +
        (result.date ? ` 산 날짜는 ${result.date}로 채웠어요.` : ' 날짜는 찾지 못해서 오늘로 채웠어요.') +
        ' 아래 목록에서 확인하고 고친 뒤 저장해 주세요.'
    )
  }

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // 같은 사진을 다시 골라도 동작하도록
    if (!file) return

    setMessage('')
    setError('')
    setProgress({ stage: 'loading', percent: 0 })
    try {
      const text = await readImageText(file, setProgress)
      applyText(text)
    } catch {
      setError('사진을 읽지 못했어요. 다른 사진으로 하거나 [글자 붙여넣기]를 써 보세요.')
    }
    setProgress(null)
  }

  const handlePaste = () => {
    setMessage('')
    if (!pasted.trim()) {
      setError('주문 내역 글자를 붙여넣어 주세요.')
      return
    }
    applyText(pasted)
  }

  const fileButtonClass = `cursor-pointer rounded-full border border-ink/15 bg-white px-4 py-2 text-sm hover:border-ink/30 ${
    busy ? 'pointer-events-none opacity-50' : ''
  }`

  return (
    <section className={`${cardClass} flex flex-col gap-3`}>
      <div className="flex flex-wrap items-center gap-2">
        <FieldLabel label="구매 내역으로 채우기" hint="영수증이나 주문 내역을 읽어 목록을 미리 채워요" />
        <span className="rounded border border-tide/40 px-1.5 text-xs font-semibold text-tide">베타</span>
      </div>

      {/* 방법 고르기 */}
      <div role="group" aria-label="읽는 방법" className="flex flex-wrap gap-2">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            onClick={() => {
              setMode(m.key)
              setError('')
            }}
            aria-pressed={mode === m.key}
            disabled={busy}
            className={`rounded-full px-4 py-2 text-sm ${choiceClass(mode === m.key)}`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {mode === 'receipt' && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-ink/60">
            마트·편의점 영수증을 밝은 곳에서 평평하게 펴고, 품목 부분이 화면에 꽉 차게 찍어 주세요.
          </p>
          <div className="flex flex-wrap gap-2">
            <label className={fileButtonClass}>
              📷 카메라로 찍기
              <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={handleFile} disabled={busy} />
            </label>
            <label className={fileButtonClass}>
              🖼️ 사진 고르기
              <input type="file" accept="image/*" className="sr-only" onChange={handleFile} disabled={busy} />
            </label>
          </div>
        </div>
      )}

      {mode === 'capture' && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-ink/60">
            쿠팡·네이버 등 주문 내역 화면을 캡처해서 골라 주세요. 주문 날짜와 상품 이름이 함께 보이면 좋아요.
          </p>
          <label className={`${fileButtonClass} self-start`}>
            🖼️ 캡처 사진 고르기
            <input type="file" accept="image/*" className="sr-only" onChange={handleFile} disabled={busy} />
          </label>
        </div>
      )}

      {mode === 'paste' && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-ink/60">
            주문 내역 화면에서 주문 날짜부터 상품 이름까지 드래그해 복사한 뒤 붙여넣어 주세요. 사진보다 정확해요.
          </p>
          <textarea
            className={`${inputClass} min-h-36`}
            placeholder={'예)\n2026. 10. 28 주문\n코디 순수 3겹 데코 화장지 30m, 30롤, 1팩\n15,900 원 1 개'}
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
          />
          <button
            type="button"
            onClick={handlePaste}
            className="self-start rounded-full bg-ink px-5 py-2 text-sm font-medium text-white"
          >
            목록 채우기
          </button>
        </div>
      )}

      {progress && (
        <p className="text-sm text-ink/60" aria-live="polite">
          {progress.stage === 'loading'
            ? '글자 인식 준비 중... 처음 한 번은 한국어 데이터를 내려받아서 조금 걸려요.'
            : `글자 읽는 중... ${progress.percent}%`}
        </p>
      )}
      {message && (
        <p className="rounded-lg border border-plenty/30 bg-plenty/10 px-4 py-3 text-sm text-plenty">{message}</p>
      )}
      {error && (
        <p className="rounded-lg border border-out/30 bg-out/10 px-4 py-3 text-sm text-out">{error}</p>
      )}

      {rawText && (
        <details className="text-sm">
          <summary className="cursor-pointer text-ink/60">읽은 글자 보기 (정확도 확인용)</summary>
          <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded-lg bg-mist p-3 font-sans text-sm text-ink/80">
            {rawText}
          </pre>
        </details>
      )}

      <p className="text-sm text-ink/50">
        사진과 글자는 이 기기의 브라우저 안에서만 읽어요. 서버에 올리거나 저장하지 않아요. 잘 안 읽히면 아래에서 직접
        입력해 주세요.
      </p>
    </section>
  )
}
