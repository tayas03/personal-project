'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase'
import Wave from '@/components/Wave'
import { friendlyError } from '@/utils/errors'

const SHELF = ['🧻', '🧴', '💊', '🫧']

const FEATURES = [
  { emoji: '📅', text: '산 날짜와 개수만 기록하면 다 쓰는 날을 계산해요' },
  { emoji: '📦', text: '더 사면 재고처럼 쌓여서 다음에 살 날이 늦춰져요' },
  { emoji: '📬', text: '정한 시간에 메일과 휴대폰으로 알려드려요' },
]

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
      setErrorMessage(friendlyError('로그인을 시작하지 못했어요.', error))
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      {/* 청록색 소개 영역: 휴대폰은 왼쪽 정렬, 넓은 화면은 가운데 정렬 */}
      <section className="bg-tide px-6 pb-6 pt-16 text-white md:pt-24">
        <div className="mx-auto max-w-sm md:max-w-xl md:text-center">
          <div className="flex gap-3 md:justify-center" aria-hidden="true">
            {SHELF.map((emoji) => (
              <span
                key={emoji}
                className="flex h-14 w-14 items-center justify-center rounded-xl bg-white/15 text-3xl"
              >
                {emoji}
              </span>
            ))}
          </div>
          <h1 className="mt-8 text-3xl font-bold tracking-tight">RefillMe</h1>
          <p className="mt-3 text-lg leading-relaxed text-white/90">
            떨어지기 전에,
            <br className="md:hidden" /> 다시 살 때를 알려드려요
          </p>
        </div>
      </section>

      <Wave />

      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-6 pb-[calc(2rem+env(safe-area-inset-bottom))] md:max-w-3xl md:flex-none md:pb-16">
        {/* 특징 세 가지: 휴대폰은 한 줄에 하나, 넓은 화면은 3열 */}
        <ul className="flex flex-col divide-y divide-ink/10 rounded-xl border border-ink/10 bg-white md:grid md:grid-cols-3 md:divide-x md:divide-y-0">
          {FEATURES.map((f) => (
            <li
              key={f.text}
              className="flex items-center gap-3 px-5 py-4 md:flex-col md:gap-3 md:px-6 md:py-6 md:text-center"
            >
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-mist text-xl"
                aria-hidden="true"
              >
                {f.emoji}
              </span>
              <span className="text-ink/80">{f.text}</span>
            </li>
          ))}
        </ul>

        {errorMessage && (
          <p className="rounded-lg border border-out/30 bg-out/10 px-4 py-3 text-center text-sm text-out">
            {errorMessage}
          </p>
        )}

        <div className="mt-auto flex flex-col gap-3 md:mx-auto md:mt-2 md:w-full md:max-w-sm">
          <button
            onClick={handleGoogleLogin}
            disabled={loading}
            className="w-full rounded-full bg-ink py-4 font-semibold text-white disabled:opacity-50"
          >
            {loading ? '구글로 이동하는 중...' : 'Google로 계속하기'}
          </button>
          <p className="text-center text-sm text-ink/50">
            자취생을 위한 생필품 소진 예측 및 재구매 알림 서비스
          </p>
        </div>
      </main>
    </div>
  )
}
