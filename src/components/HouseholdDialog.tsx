'use client'

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/utils/supabase'
import {
  createHousehold,
  getMyHousehold,
  inviteExpiryText,
  inviteLink,
  joinHousehold,
  leaveHousehold,
  regenerateInviteCode,
  renameHousehold,
  type Household,
} from '@/utils/household'
import { inputClass } from '@/utils/ui'

// [🏠 우리 집] 창
// - 집이 없으면: [우리 집 만들기] 또는 초대 코드로 들어가기
// - 집이 있으면: 이름, 함께 쓰는 사람, 초대 코드·링크 복사, 코드 새로 만들기, 집에서 나가기
export default function HouseholdDialog({
  userId,
  onClose,
  onChange,
}: {
  userId: string
  onClose: () => void
  onChange?: () => void // 집에 들어가거나 나간 뒤 할 일 (대시보드 새로고침 등)
}) {
  const [house, setHouse] = useState<Household | null | 'loading' | 'error'>('loading')
  const [nameInput, setNameInput] = useState('우리 집')
  const [codeInput, setCodeInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const result = await getMyHousehold(createClient())
    setHouse(result)
    if (result && result !== 'error') setNameInput(result.name)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  // 공통: 실행하고 결과 안내, 집 정보 다시 읽기
  const run = async (action: () => Promise<string | null>, success: string, changed = false) => {
    setBusy(true)
    setError('')
    setMessage('')
    const failure = await action()
    setBusy(false)
    if (failure) {
      setError(failure)
      return
    }
    setMessage(success)
    await load()
    if (changed) onChange?.()
  }

  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setMessage(done)
    } catch {
      setError('복사하지 못했어요. 길게 눌러 복사해 주세요.')
    }
  }

  const button = 'rounded-full border border-ink/15 bg-white px-4 py-2.5 text-sm font-medium hover:border-ink/30 disabled:opacity-50'
  const primary = 'rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50'

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-ink/40 md:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="household-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-2xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-ink md:rounded-2xl md:pb-5"
      >
        <div>
          <h2 id="household-title" className="text-lg font-bold">
            🏠 우리 집
          </h2>
          <p className="text-sm text-ink/60">
            룸메이트·가족과 물건을 함께 관리해요. 물건마다 &quot;우리 집과 함께&quot;를 고른 것만 같이 보여요.
          </p>
        </div>

        {house === 'loading' && <p className="text-sm text-ink/60">불러오는 중...</p>}
        {house === 'error' && (
          <p className="rounded-lg border border-out/30 bg-out/10 px-4 py-3 text-sm text-out">
            우리 집 정보를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.
          </p>
        )}

        {/* 집이 없을 때: 만들기 / 코드로 들어가기 */}
        {house === null && (
          <>
            <section className="flex flex-col gap-2 rounded-lg border border-ink/10 p-4">
              <p className="font-semibold">새로 만들기</p>
              <div className="flex gap-2">
                <input
                  className={`${inputClass} min-w-0`}
                  value={nameInput}
                  maxLength={20}
                  onChange={(e) => setNameInput(e.target.value)}
                  aria-label="집 이름"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => createHousehold(createClient(), nameInput), '우리 집을 만들었어요. 초대 코드를 보내 보세요.', true)}
                  className={`${primary} shrink-0`}
                >
                  만들기
                </button>
              </div>
            </section>
            <section className="flex flex-col gap-2 rounded-lg border border-ink/10 p-4">
              <p className="font-semibold">초대 코드로 들어가기</p>
              <div className="flex gap-2">
                <input
                  className={`${inputClass} min-w-0 uppercase tracking-widest`}
                  value={codeInput}
                  maxLength={6}
                  placeholder="예: K7P2QX"
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                  aria-label="초대 코드"
                />
                <button
                  type="button"
                  disabled={busy || codeInput.trim().length !== 6}
                  onClick={() => run(() => joinHousehold(createClient(), codeInput), '우리 집에 들어왔어요.', true)}
                  className={`${primary} shrink-0`}
                >
                  들어가기
                </button>
              </div>
            </section>
          </>
        )}

        {/* 집이 있을 때 */}
        {house && house !== 'loading' && house !== 'error' && (
          <>
            <section className="flex flex-col gap-2">
              <span className="text-sm text-ink/60">집 이름</span>
              <div className="flex gap-2">
                <input
                  className={`${inputClass} min-w-0`}
                  value={nameInput}
                  maxLength={20}
                  onChange={(e) => setNameInput(e.target.value)}
                  aria-label="집 이름"
                />
                <button
                  type="button"
                  disabled={busy || !nameInput.trim() || nameInput.trim() === house.name}
                  onClick={() => run(() => renameHousehold(createClient(), house.id, nameInput), '이름을 바꿨어요.')}
                  className={`${button} shrink-0`}
                >
                  저장
                </button>
              </div>
            </section>

            <section className="flex flex-col gap-1">
              <span className="text-sm text-ink/60">함께 쓰는 사람 {house.members.length}명</span>
              <ul className="flex flex-wrap gap-2">
                {house.members.map((m) => (
                  <li key={m.user_id} className="rounded-full bg-mist px-3 py-1 text-sm">
                    {m.display_name || '이름 없음'}
                    {m.user_id === userId && <span className="text-ink/50"> (나)</span>}
                  </li>
                ))}
              </ul>
            </section>

            <section className="flex flex-col gap-2 rounded-lg bg-mist p-4">
              <span className="text-sm text-ink/60">초대 코드</span>
              <p className="text-2xl font-bold tracking-[0.3em]">{house.invite_code}</p>
              <p className="text-sm text-ink/60">{inviteExpiryText(house.invite_expires_at)}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => copy(house.invite_code, '초대 코드를 복사했어요.')} className={button}>
                  코드 복사
                </button>
                <button
                  type="button"
                  onClick={() => copy(inviteLink(house.invite_code), '초대 링크를 복사했어요. 메시지로 보내 보세요.')}
                  className={button}
                >
                  초대 링크 복사
                </button>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!confirm('초대 코드를 새로 만들까요? 예전 코드와 링크로는 더 이상 들어올 수 없고, 새 코드는 7일 동안 쓸 수 있어요.')) return
                  run(async () => (await regenerateInviteCode(createClient())).error, '새 초대 코드를 만들었어요.')
                }}
                className="self-start text-sm text-ink/50 underline-offset-4 hover:text-ink hover:underline"
              >
                코드 새로 만들기
              </button>
            </section>
          </>
        )}

        {message && <p className="text-sm font-semibold text-plenty">{message}</p>}
        {error && <p className="rounded-lg border border-out/30 bg-out/10 px-4 py-3 text-sm text-out">{error}</p>}

        <div className="flex flex-wrap items-center justify-between gap-2">
          {house && house !== 'loading' && house !== 'error' ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (!confirm('우리 집에서 나갈까요? 내가 만든 함께 쓰는 물건은 다시 나만 보기가 되고, 다른 사람이 만든 물건은 더 이상 안 보여요.')) return
                run(() => leaveHousehold(createClient()), '우리 집에서 나왔어요.', true)
              }}
              className="text-sm text-out underline-offset-4 hover:underline disabled:opacity-50"
            >
              집에서 나가기
            </button>
          ) : (
            <span />
          )}
          <button type="button" onClick={onClose} className={button}>
            닫기
          </button>
        </div>
      </div>
    </div>
  )
}
