'use client'

import { useState, type ChangeEvent } from 'react'
import { resizeImage } from '@/utils/productPhoto'
import FieldLabel from '@/components/FieldLabel'

// 사진 고르기: 카메라로 찍기 / 앨범에서 고르기 / 사진 빼기
// 고른 사진은 여기서 작게 줄인 뒤 onPick으로 넘긴다. 실제 업로드는 저장 버튼을 누를 때 한다.
export default function PhotoPicker({
  photoUrl,
  onPick,
  onRemove,
}: {
  photoUrl: string | null
  onPick: (photo: Blob) => void
  onRemove: () => void
}) {
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState('')

  const handleChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // 같은 사진을 다시 골라도 동작하도록 비움
    if (!file) return

    setError('')
    setProcessing(true)
    try {
      onPick(await resizeImage(file))
    } catch {
      setError('이 사진은 열 수 없어요. 다른 사진으로 골라 주세요.')
    }
    setProcessing(false)
  }

  const buttonClass = `cursor-pointer rounded-full border border-ink/15 bg-white px-4 py-2 text-sm hover:border-ink/30 ${
    processing ? 'pointer-events-none opacity-50' : ''
  }`

  return (
    <div className="flex flex-col gap-2">
      <FieldLabel label="사진" hint="선택 · 작게 줄여서 저장해요" />
      <div className="flex items-center gap-3">
        {photoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl}
            alt="고른 사진"
            className="h-20 w-20 shrink-0 rounded-lg border border-ink/10 object-cover"
          />
        )}
        <div className="flex flex-wrap gap-2">
          {/* capture가 있으면 휴대폰에서 카메라가 바로 열린다. 컴퓨터에서는 파일 선택 창이 열린다 */}
          <label className={buttonClass}>
            📷 카메라로 찍기
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={handleChange}
              disabled={processing}
            />
          </label>
          <label className={buttonClass}>
            🖼️ 앨범에서 고르기
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={handleChange}
              disabled={processing}
            />
          </label>
          {photoUrl && (
            <button
              type="button"
              onClick={onRemove}
              disabled={processing}
              className="rounded-full px-4 py-2 text-sm text-ink/50 hover:text-out disabled:opacity-50"
            >
              사진 빼기
            </button>
          )}
        </div>
      </div>
      {processing && <span className="text-sm text-ink/50">사진을 줄이는 중...</span>}
      {error && <span className="text-sm text-out">{error}</span>}
    </div>
  )
}
