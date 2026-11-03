'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase'

export default function Home() {
  const router = useRouter()

  useEffect(() => {
    const supabase = createClient()

    // 로그인 상태에 따라 이동할 페이지 결정
    supabase.auth.getUser().then(({ data }) => {
      router.replace(data.user ? '/dashboard' : '/login')
    })
  }, [router])

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <p className="text-gray-500">로그인 상태를 확인하는 중...</p>
    </div>
  )
}