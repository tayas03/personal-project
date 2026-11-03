'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase'

const SHELF = ['🧻', '🧴', '💊', '🫧']

export default function LoginPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    // 로그인에 실패해서 돌아온 경우 안내
    if (new URLSearchParams(window.location.search).get('error')) {
      setErrorMessage('로그인하지 못했어요. 다시 시도해 주세요.')
    }

    // 이미 로그인했다면 대시보드로 이동
    const supabase = createClient()
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) router.replace('/dashboard')
    })
  }, [router])

  const handleGoogleLogin = async () => {
    setLoading(true)
    setErrorMessage('')

    const supabase = createClient()
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    })

    if (error) {
      setErrorMessage(`로그인을 시작하지 못했어요: ${error.message}`)
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      {/* 청록색 소개 영역 */}
      <section className="bg-tide px-6 pb-6 pt-16 text-white">
        <div className="mx-auto max-w-sm">
          <div className="flex gap-3" aria-hidden="true">
            {SHELF.map((emoji) => (
              <span
                key={emoji}
                className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 text-3xl"
              >
                {emoji}
              </span>
            ))}
          </div>
          <h1 className="mt-8 text-4xl font-bold tracking-tight">RefillMe</h1>
          <p className="mt-3 text-lg leading-relaxed text-white/90">
            떨어지기 전에,
            <br />
            다시 살 때를 알려드려요
          </p>
        </div>
      </section>

      {/* 물결 */}
      <svg
        viewBox="0 0 1440 60"
        preserveAspectRatio="none"
        className="block h-10 w-full"
        aria-hidden="true"
      >
        <path
          fill="var(--color-tide)"
          d="M0,0 L1440,0 L1440,24 C1200,60 960,0 720,24 C480,48 240,0 0,30 Z"
        />
      </svg>

      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-6 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <ul className="flex flex-col gap-4 text-ink/80">
          <li className="flex items-start gap-3">
            <span aria-hidden="true">📅</span>
            <span>산 날짜만 기록하면 다음에 살 날을 계산해요</span>
          </li>
          <li className="flex items-start gap-3">
            <span aria-hidden="true">🔁</span>
            <span>다시 살수록 내 사용 주기에 맞춰 정확해져요</span>
          </li>
          <li className="flex items-start gap-3">
            <span aria-hidden="true">📬</span>
            <span>살 때가 되면 아침에 메일로 알려드려요</span>
          </li>
        </ul>

        {errorMessage && (
          <p className="rounded-xl bg-out/10 px-4 py-3 text-center text-sm text-out">
            {errorMessage}
          </p>
        )}

        <div className="mt-auto flex flex-col gap-3">
          <button
            onClick={handleGoogleLogin}
            disabled={loading}
            className="w-full rounded-full bg-ink py-4 font-semibold text-white disabled:opacity-50"
          >
            {loading ? '구글로 이동하는 중...' : 'Google로 계속하기'}
          </button>
          <p className="text-center text-xs text-ink/40">
            자취생을 위한 생필품 소진 예측 및 재구매 알림 서비스
          </p>
        </div>
      </main>
    </div>
  )
}