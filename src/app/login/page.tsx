'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase'

export default function LoginPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    // 로그인에 실패해서 돌아온 경우 안내
    if (new URLSearchParams(window.location.search).get('error')) {
      setErrorMessage('로그인에 실패했어요. 다시 시도해 주세요.')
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
    <div className="flex min-h-screen items-center justify-center bg-gray-50 p-6">
      <div className="flex w-full max-w-sm flex-col gap-6 rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
        <div className="flex flex-col gap-2 text-center">
          <h1 className="text-3xl font-bold">RefillMe</h1>
          <p className="text-gray-600">
            자취생을 위한 생필품 소진 예측 및 재구매 알림 서비스
          </p>
        </div>

        <ul className="flex flex-col gap-2 rounded-xl bg-gray-50 p-4 text-sm text-gray-700">
          <li>✓ 산 날짜만 기록하면 다음 구매일을 계산해요</li>
          <li>✓ 다시 살수록 내 사용 주기에 맞춰 정확해져요</li>
          <li>✓ 저장한 구매처로 바로 이동할 수 있어요</li>
        </ul>

        {errorMessage && (
          <p className="text-center text-sm text-red-600">{errorMessage}</p>
        )}

        <button
          onClick={handleGoogleLogin}
          disabled={loading}
          className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 font-medium hover:bg-gray-50 disabled:opacity-50"
        >
          {loading ? '구글로 이동 중...' : 'Google로 계속하기'}
        </button>
      </div>
    </div>
  )
}