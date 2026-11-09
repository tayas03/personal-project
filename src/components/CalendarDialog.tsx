'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/utils/supabase'
import { getCalendarToken, resetCalendarToken } from '@/utils/userSettings'
import { inputClass } from '@/utils/ui'

// [📅 캘린더에 연결] 창: 구독 주소 복사, 아이폰·구글 캘린더에 추가, 주소 새로 만들기
// 주소를 아는 사람은 물건 이름과 날짜를 볼 수 있어서, 퍼졌을 때 새로 만들 수 있게 한다.
export default function CalendarDialog({ userId, onClose }: { userId: string; onClose: () => void }) {
  const [token, setToken] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    getCalendarToken(createClient(), userId).then((t) => {
      if (t) setToken(t)
      else setError('캘린더 주소를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.')
    })
  }, [userId])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const httpsUrl = token ? `${window.location.origin}/api/calendar/${token}.ics` : ''
  const webcalUrl = httpsUrl.replace(/^https?:\/\//, 'webcal://')
  const googleUrl = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl)}`
  const isLocal = /^http:\/\/localhost|^http:\/\/127\./.test(httpsUrl)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(httpsUrl)
      setMessage('주소를 복사했어요.')
    } catch {
      setMessage('복사하지 못했어요. 주소 칸을 길게 눌러 복사해 주세요.')
    }
  }

  const handleReset = async () => {
    if (!confirm('주소를 새로 만들까요? 예전 주소로 구독한 캘린더에는 더 이상 일정이 나오지 않아요.')) return
    setBusy(true)
    const t = await resetCalendarToken(createClient(), userId)
    setBusy(false)
    if (t) {
      setToken(t)
      setMessage('새 주소를 만들었어요. 캘린더에 다시 추가해 주세요.')
    } else {
      setError('주소를 새로 만들지 못했어요.')
    }
  }

  const linkButton = 'rounded-full border border-ink/15 bg-white px-4 py-2.5 text-center text-sm font-medium hover:border-ink/30'

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-ink/40 md:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-title"
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-md flex-col gap-4 rounded-t-2xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-ink md:rounded-2xl md:pb-5"
      >
        <div>
          <h2 id="calendar-title" className="text-lg font-bold">
            📅 캘린더에 연결
          </h2>
          <p className="text-sm text-ink/60">
            물건마다 다 쓸 때쯤 날짜가 캘린더에 일정으로 보여요. 기록이 바뀌면 캘린더도 따라 바뀌어요(앱마다 몇 시간
            걸려요).
          </p>
        </div>

        {error && <p className="rounded-lg border border-out/30 bg-out/10 px-4 py-3 text-sm text-out">{error}</p>}

        {!token && !error && <p className="text-sm text-ink/60">주소를 만드는 중...</p>}

        {token && (
          <>
            <div className="flex flex-col gap-2">
              <a href={webcalUrl} className={linkButton}>
                🍎 아이폰·맥 캘린더에 추가
              </a>
              <a href={googleUrl} target="_blank" rel="noopener noreferrer" className={linkButton}>
                🗓️ 구글 캘린더에 추가
              </a>
            </div>
            {isLocal && (
              <p className="text-sm text-ink/50">
                지금은 개발용 주소(localhost)라서 캘린더 앱이 가져가지 못해요. 배포된 사이트에서 추가해 주세요.
              </p>
            )}

            <div className="flex flex-col gap-1.5">
              <span className="text-sm text-ink/60">구독 주소 (다른 캘린더 앱용)</span>
              <div className="flex gap-2">
                <input readOnly value={httpsUrl} className={`${inputClass} min-w-0 text-sm`} onFocus={(e) => e.target.select()} />
                <button type="button" onClick={handleCopy} className="shrink-0 rounded-full bg-ink px-4 text-sm font-medium text-white">
                  복사
                </button>
              </div>
              <span className="text-sm text-ink/50">이 주소를 아는 사람은 물건 이름과 날짜를 볼 수 있어요.</span>
            </div>

            {message && <p className="text-sm font-semibold text-plenty">{message}</p>}
          </>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          {token ? (
            <button
              type="button"
              onClick={handleReset}
              disabled={busy}
              className="text-sm text-ink/50 underline-offset-4 hover:text-ink hover:underline disabled:opacity-50"
            >
              {busy ? '만드는 중...' : '주소 새로 만들기'}
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-ink/15 bg-white px-6 py-2.5 hover:border-ink/30"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  )
}
