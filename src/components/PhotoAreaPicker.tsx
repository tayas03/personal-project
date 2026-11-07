'use client'

import { useRef, useState, type PointerEvent } from 'react'
import type { ReadArea } from '@/utils/purchaseImport/readImage'
import { useObjectUrl } from '@/utils/useObjectUrl'

// 사진에서 글자를 읽을 부분 고르기
// 사진 위를 손가락(마우스)으로 끌어서 네모를 그린다. 고르지 않으면 사진 전체를 읽는다.
// 사진은 이 브라우저 안에서만 보여주고, 서버에 올리지 않는다.

const MIN_SIZE = 0.03 // 너무 작은 네모(그냥 누른 것)는 고르지 않은 것으로 본다

const clamp = (v: number) => Math.min(1, Math.max(0, v))

export default function PhotoAreaPicker({
  file,
  onRead,
  onCancel,
}: {
  file: File
  onRead: (area?: ReadArea) => void
  onCancel: () => void
}) {
  const url = useObjectUrl(file)
  const boxRef = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const [area, setArea] = useState<ReadArea | null>(null)

  // 화면 위치를 사진 안의 비율(0~1)로 바꾼다
  const point = (e: PointerEvent) => {
    const rect = boxRef.current!.getBoundingClientRect()
    return { x: clamp((e.clientX - rect.left) / rect.width), y: clamp((e.clientY - rect.top) / rect.height) }
  }

  const handleDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = point(e)
    setArea(null)
  }

  const handleMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return
    const p = point(e)
    const s = start.current
    setArea({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) })
  }

  const handleUp = () => {
    start.current = null
    setArea((a) => (a && a.w >= MIN_SIZE && a.h >= MIN_SIZE ? a : null))
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink/60">
        품목 이름과 개수가 있는 부분을 손가락(컴퓨터는 마우스)으로 끌어서 네모로 골라 주세요. 고르지 않으면 사진 전체를
        읽어요.
      </p>

      <div className="flex justify-center rounded-lg bg-mist p-2">
        {url && (
          <div
            ref={boxRef}
            onPointerDown={handleDown}
            onPointerMove={handleMove}
            onPointerUp={handleUp}
            onPointerCancel={handleUp}
            className="relative inline-block cursor-crosshair touch-none select-none overflow-hidden rounded"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- 브라우저 안의 임시 사진 주소라 next/image를 쓰지 않음 */}
            <img src={url} alt="고른 사진" draggable={false} className="block max-h-[60vh] w-auto max-w-full" />
            {area && (
              <div
                className="pointer-events-none absolute border-2 border-tide"
                style={{
                  left: `${area.x * 100}%`,
                  top: `${area.y * 100}%`,
                  width: `${area.w * 100}%`,
                  height: `${area.h * 100}%`,
                  boxShadow: '0 0 0 9999px rgb(0 0 0 / 0.45)', // 고른 부분 밖은 어둡게
                }}
              />
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onRead(area ?? undefined)}
          className="rounded-full bg-ink px-5 py-2 text-sm font-medium text-white"
        >
          {area ? '고른 부분 읽기' : '사진 전체 읽기'}
        </button>
        {area && (
          <button
            type="button"
            onClick={() => setArea(null)}
            className="rounded-full border border-ink/15 bg-white px-4 py-2 text-sm hover:border-ink/30"
          >
            다시 고르기
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          className="rounded-full border border-ink/15 bg-white px-4 py-2 text-sm hover:border-ink/30"
        >
          다른 사진 고르기
        </button>
      </div>
    </div>
  )
}
