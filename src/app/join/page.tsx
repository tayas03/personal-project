'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/utils/supabase'
import { getMyHousehold, joinHousehold } from '@/utils/household'
import { cardClass } from '@/utils/ui'
import Wave from '@/components/Wave'

// 초대 링크 /join?code=K7P2QX: 로그인했으면 [들어가기]만 누르면 된다
function JoinContent() {
  const router = useRouter()
  const code = (useSearchParams().get('code') ?? '').trim().toUpperCase()
  const [state, setState] = useState<'loading' | 'login' | 'ready' | 'already' | 'other'>('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const check = async () => {
      const supabase = createClient()
      const { data } = await supabase.auth.getUser()
      if (!data.user) {
        setState('login')
        return
      }
      const house = await getMyHousehold(supabase)
      if (house && house !== 'error') setState(house.invite_code === code ? 'already' : 'other')
      else setState('ready')
    }
    check()
  }, [code])

  const handleJoin = async () => {
    setBusy(true)
    setError('')
    const message = await joinHousehold(createClient(), code)
    setBusy(false)
    if (message) {
      setError(message)
      return
    }
    router.replace('/dashboard')
  }

  const validCode = /^[A-Z0-9]{6}$/.test(code)

  return (
    <div className={`${cardClass} flex flex-col items-center gap-3 py-10 text-center`}>
      <span className="text-5xl" aria-hidden="true">
        🏠
      </span>
      {!validCode ? (
        <p className="text-lg font-bold">초대 링크가 올바르지 않아요</p>
      ) : state === 'loading' ? (
        <p className="text-ink/60">확인 중...</p>
      ) : state === 'login' ? (
        <>
          <p className="text-lg font-bold">먼저 로그인해 주세요</p>
          <p className="text-sm text-ink/60">로그인한 뒤 이 초대 링크를 다시 열면 들어갈 수 있어요.</p>
          <Link href="/login" className="mt-2 rounded-full bg-ink px-5 py-2.5 font-medium text-white">
            로그인하기
          </Link>
        </>
      ) : state === 'already' ? (
        <>
          <p className="text-lg font-bold">이미 이 집에 들어와 있어요</p>
          <Link href="/dashboard" className="mt-2 rounded-full bg-ink px-5 py-2.5 font-medium text-white">
            대시보드로 가기
          </Link>
        </>
      ) : state === 'other' ? (
        <>
          <p className="text-lg font-bold">이미 다른 집에 들어가 있어요</p>
          <p className="text-sm text-ink/60">계정 메뉴의 [🏠 우리 집]에서 먼저 나온 뒤 이 링크를 다시 열어 주세요.</p>
          <Link href="/dashboard" className="mt-2 rounded-full bg-ink px-5 py-2.5 font-medium text-white">
            대시보드로 가기
          </Link>
        </>
      ) : (
        <>
          <p className="text-lg font-bold">우리 집에 함께할까요?</p>
          <p className="text-sm text-ink/60">
            초대 코드 <b className="tracking-widest">{code}</b>. 들어가면 &quot;우리 집과 함께&quot;로 고른 물건을 같이
            보고 기록할 수 있어요.
          </p>
          {error && <p className="rounded-lg border border-out/30 bg-out/10 px-4 py-3 text-sm text-out">{error}</p>}
          <button
            type="button"
            onClick={handleJoin}
            disabled={busy}
            className="mt-2 rounded-full bg-ink px-6 py-3 font-semibold text-white disabled:opacity-50"
          >
            {busy ? '들어가는 중...' : '들어가기'}
          </button>
        </>
      )}
    </div>
  )
}

export default function JoinPage() {
  return (
    <div className="min-h-screen pb-16">
      <header className="bg-tide text-white">
        <div className="mx-auto max-w-xl px-5 pb-3 pt-10 text-center">
          <p className="text-xl font-bold tracking-tight">RefillMe</p>
          <h1 className="mt-4 text-2xl font-bold">우리 집 초대</h1>
        </div>
      </header>
      <Wave />
      <main className="mx-auto max-w-xl px-5">
        {/* useSearchParams는 Suspense 안에서 써야 빌드가 된다 */}
        <Suspense fallback={<p className="py-10 text-center text-ink/60">확인 중...</p>}>
          <JoinContent />
        </Suspense>
      </main>
    </div>
  )
}
