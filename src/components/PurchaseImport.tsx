'use client'

import { useState, type ChangeEvent } from 'react'
import { getTodayString } from '@/utils/restock'
import { readImageText, type ReadArea, type ReadProgress, type ReadResult } from '@/utils/purchaseImport/readImage'
import { parsePurchaseText, type ParsedPurchase } from '@/utils/purchaseImport/parseText'
import { cardClass, choiceClass, inputClass } from '@/utils/ui'
import FieldLabel from '@/components/FieldLabel'
import PhotoAreaPicker from '@/components/PhotoAreaPicker'

// 구매 내역으로 채우기 (베타)
// 사진(영수증·주문 내역 캡처) 또는 주문 내역 글자 붙여넣기로 여러 개 등록 화면의 목록을 미리 채운다.
// 사진과 글자는 이 브라우저 안에서만 읽고, 서버에 올리거나 저장하지 않는다.

type Mode = 'photo' | 'paste'

const MODES: { key: Mode; label: string }[] = [
  { key: 'photo', label: '📷 사진으로 읽기' },
  { key: 'paste', label: '📋 글자 붙여넣기' },
]

export default function PurchaseImport({
  onParsed,
  target = 'list',
  collapsible = false,
}: {
  // 읽은 결과를 화면에 넣고, 찾은(넣은) 품목 개수를 돌려준다. 사진이면 줄마다 원본 조각을 만드는 함수도 넘긴다.
  onParsed: (result: ParsedPurchase, cropLine?: ReadResult['cropLine']) => number
  // list: 여러 개 등록 화면의 목록을 채움 / form: 물건 등록 화면의 입력 칸을 채움 (안내 문구만 다름)
  target?: 'list' | 'form'
  // true면 처음에는 접어 두고 [열기]로 펼친다
  collapsible?: boolean
}) {
  const [open, setOpen] = useState(!collapsible)
  const [mode, setMode] = useState<Mode>('photo')
  const [pasted, setPasted] = useState('')
  const [pickedFile, setPickedFile] = useState<File | null>(null) // 고른 사진 (읽을 부분을 고르는 중)
  const [progress, setProgress] = useState<ReadProgress | null>(null)
  const [rawText, setRawText] = useState('') // 읽은 글자 (정확도 확인용, 저장하지 않음)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const busy = progress !== null

  const applyText = (text: string, cropLine?: ReadResult['cropLine']) => {
    setRawText(text)
    const result = parsePurchaseText(text, getTodayString())
    const added = onParsed(result, cropLine)
    if (added === 0) {
      setMessage('')
      setError('품목을 찾지 못했어요. 다른 방법을 써 보거나 아래에서 직접 입력해 주세요.')
      return
    }
    setError('')
    const dateText = result.date ? ` 산 날짜는 ${result.date}로 채웠어요.` : ' 날짜는 찾지 못해서 오늘로 채웠어요.'
    if (target === 'list') {
      setMessage(`${added}개를 목록에 넣었어요.${dateText} 아래 목록에서 확인하고 고친 뒤 저장해 주세요.`)
    } else if (added === 1) {
      setMessage(`아래 칸을 채웠어요.${dateText} 확인하고 고친 뒤 등록해 주세요.`)
    } else {
      setMessage(`물건을 ${added}개 찾았어요. 아래에서 등록할 물건을 골라 주세요.`)
    }
  }

  // 사진을 고르면 바로 읽지 않고, 읽을 부분을 먼저 고르게 한다
  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // 같은 사진을 다시 골라도 동작하도록
    if (!file) return
    setMessage('')
    setError('')
    setPickedFile(file)
  }

  const readPicked = async (area?: ReadArea) => {
    if (!pickedFile) return
    const file = pickedFile
    setPickedFile(null)
    setProgress({ stage: 'loading', percent: 0 })
    try {
      const { text, cropLine } = await readImageText(file, setProgress, area)
      applyText(text, cropLine)
    } catch {
      setError('사진을 읽지 못했어요. 휴대폰에서 사진 속 글자를 복사해 [글자 붙여넣기]로 넣어 보세요.')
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
        <FieldLabel
          label="구매 내역으로 채우기"
          hint={target === 'list' ? '영수증이나 주문 내역을 읽어 목록을 미리 채워요' : '영수증이나 주문 내역을 읽어 아래 칸을 채워요'}
        />
        <span className="rounded border border-tide/40 px-1.5 text-xs font-semibold text-tide">베타</span>
        {collapsible && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="ml-auto rounded-full border border-ink/15 bg-white px-4 py-1.5 text-sm hover:border-ink/30"
          >
            {open ? '닫기' : '열기'}
          </button>
        )}
      </div>

      {open && (
        <>
          {/* 방법 고르기 */}
          <div role="group" aria-label="읽는 방법" className="flex flex-wrap gap-2">
            {MODES.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => {
                  setMode(m.key)
                  setPickedFile(null)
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

          {mode === 'photo' && pickedFile && (
            <PhotoAreaPicker file={pickedFile} onRead={readPicked} onCancel={() => setPickedFile(null)} />
          )}

          {mode === 'photo' && !pickedFile && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-ink/60">
                마트·편의점 영수증이나 쿠팡·네이버 주문 내역 캡처를 찍거나 골라 주세요. 영수증은 밝은 곳에서 평평하게 펴고,
                품목 부분이 화면에 꽉 차게 찍어 주세요.
              </p>
              <div className="flex flex-wrap gap-2">
                <label className={fileButtonClass}>
                  📷 카메라로 찍기
                  <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={handleFile} disabled={busy} />
                </label>
                <label className={fileButtonClass}>
                  🖼️ 사진으로 등록하기
                  <input type="file" accept="image/*" className="sr-only" onChange={handleFile} disabled={busy} />
                </label>
              </div>
              <p className="rounded-lg bg-mist px-4 py-3 text-sm text-ink/70">
                💡 사진으로 읽으면 이름이 틀릴 때가 많아요. 휴대폰에서 사진 속 글자를 복사해 붙여넣으면 훨씬 정확해요.{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('paste')
                    setError('')
                  }}
                  disabled={busy}
                  className="font-semibold text-tide underline underline-offset-2"
                >
                  글자 붙여넣기로 하기
                </button>
              </p>
            </div>
          )}

          {mode === 'paste' && (
            <div className="flex flex-col gap-2">
              <div className="rounded-lg bg-mist px-4 py-3 text-sm text-ink/70">
                <p className="font-semibold text-ink">사진 속 글자 복사하는 방법</p>
                <ul className="mt-1 flex flex-col gap-1">
                  <li>
                    <b>아이폰</b>: 사진 앱에서 영수증·주문 캡처 사진 열기 → 글자를 길게 누르기 → [모두 선택] → [복사]
                  </li>
                  <li>
                    <b>갤럭시</b>: 갤러리에서 사진 열기 → 오른쪽 아래 [T] 버튼 → [모두 선택] → [복사]
                  </li>
                  <li>
                    <b>다른 안드로이드</b>: Google 렌즈로 사진 열기 → [텍스트] → [모두 선택] → [복사]
                  </li>
                  <li>
                    <b>컴퓨터</b>: 쇼핑몰 주문 내역 화면에서 주문 날짜부터 상품 이름까지 드래그해 복사
                  </li>
                </ul>
                <p className="mt-1">복사한 다음 아래 칸을 길게 눌러 [붙여넣기] 하세요.</p>
              </div>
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
        </>
      )}
    </section>
  )
}
