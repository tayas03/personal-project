'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/utils/supabase'
import { disablePush, enablePush, getPushState, showTestNotification, type PushState } from '@/utils/push'

// 계정 메뉴 안의 "휴대폰 알림 받기" 스위치 (이 기기에만 적용)
// 메뉴를 열 때마다 상태를 다시 읽는다 (menuOpen이 바뀔 때)
export default function PushToggle({ userId, menuOpen }: { userId: string | null; menuOpen: boolean }) {
  const [state, setState] = useState<PushState>('loading')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!menuOpen) return
    setState('loading')
    getPushState()
      .then(setState)
      .catch(() => setState('unsupported'))
  }, [menuOpen])

  const handleToggle = async () => {
    if (!userId || (state !== 'on' && state !== 'off')) return
    setBusy(true)
    const supabase = createClient()
    const message = state === 'on' ? await disablePush(supabase) : await enablePush(supabase, userId)
    setBusy(false)
    if (message) alert(message)
    setState(await getPushState().catch((): PushState => 'unsupported'))
  }

  const handleTest = async () => {
    try {
      await showTestNotification()
    } catch {
      alert('테스트 알림을 띄우지 못했어요.')
    }
  }

  const on = state === 'on'
  const description: Record<PushState, string> = {
    loading: '확인 중...',
    unconfigured: '아직 준비 중이에요',
    unsupported: '이 브라우저는 알림을 받을 수 없어요',
    'ios-needs-install': '아이폰은 홈 화면에 추가한 앱에서 켤 수 있어요',
    denied: '알림이 막혀 있어요. 기기 설정에서 허용해 주세요',
    off: '이 기기로 알림을 받아요',
    on: '이 기기로 알림을 보내요',
  }
  const canToggle = state === 'on' || state === 'off'

  return (
    <div>
      <button
        role="switch"
        aria-checked={on}
        onClick={handleToggle}
        disabled={!canToggle || busy}
        className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-mist disabled:text-ink/50 disabled:hover:bg-transparent"
      >
        <span className="flex flex-col">
          <span>휴대폰 알림 받기</span>
          <span className="text-xs text-ink/50">{busy ? '바꾸는 중...' : description[state]}</span>
        </span>
        <span
          aria-hidden="true"
          className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${on ? 'bg-tide' : 'bg-ink/20'}`}
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
              on ? 'left-[1.125rem]' : 'left-0.5'
            }`}
          />
        </span>
      </button>
      {on && (
        <button
          type="button"
          onClick={handleTest}
          className="px-3 pb-2 text-sm font-semibold text-tide underline-offset-4 hover:underline"
        >
          테스트 알림 보내기
        </button>
      )}
    </div>
  )
}
