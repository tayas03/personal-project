'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase'

// 청록 헤더 안의 위쪽 메뉴
// - 휴대폰: 로고 + [⋯] 계정 메뉴 (탭은 숨기고, 물건 등록은 오른쪽 아래 + 버튼으로)
// - 넓은 화면(md 이상): 로고 + 탭(대시보드, 물건 등록, 선택된 탭 밑줄) + [내 계정]

type NavKey = 'dashboard' | 'new'

const TABS: { key: NavKey; href: string; label: string }[] = [
  { key: 'dashboard', href: '/dashboard', label: '대시보드' },
  { key: 'new', href: '/products/new', label: '물건 등록' },
]

export default function TopNav({ current }: { current: NavKey | null }) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => setEmail(data.user?.email ?? ''))
  }, [])

  // Esc 키로 메뉴 닫기
  useEffect(() => {
    if (!menuOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [menuOpen])

  const handleLogout = async () => {
    await createClient().auth.signOut()
    router.replace('/login')
  }

  return (
    <nav className="text-white md:border-b md:border-white/15">
      <div className="mx-auto flex max-w-xl items-center justify-between px-5 pt-6 md:h-16 md:max-w-5xl md:pt-0">
        <div className="flex items-center gap-10 md:h-full">
          <Link href="/dashboard" className="text-xl font-bold tracking-tight">
            RefillMe
          </Link>
          <div className="hidden h-full gap-7 md:flex">
            {TABS.map((tab) => {
              const active = tab.key === current
              return (
                <Link
                  key={tab.key}
                  href={tab.href}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex items-center text-sm font-medium ${
                    active ? 'text-white' : 'text-white/70 hover:text-white'
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-white" />
                  )}
                </Link>
              )
            })}
          </div>
        </div>

        <div className="relative">
          <button
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="계정 메뉴 열기"
            aria-expanded={menuOpen}
            className="flex h-10 min-w-10 items-center justify-center rounded-full hover:bg-white/15 md:border md:border-white/30 md:px-4"
          >
            <span className="text-2xl leading-none md:hidden">⋯</span>
            <span className="hidden text-sm font-medium md:inline">내 계정</span>
          </button>
          {menuOpen && (
            <>
              {/* 메뉴 바깥을 누르면 닫힘 */}
              <button
                aria-hidden="true"
                tabIndex={-1}
                className="fixed inset-0 z-10 cursor-default"
                onClick={() => setMenuOpen(false)}
              />
              <div className="absolute right-0 top-12 z-20 w-60 rounded-lg border border-ink/10 bg-white p-1.5 text-ink shadow-lg">
                <p className="truncate px-3 py-2 text-sm text-ink/60">{email}</p>
                <button
                  onClick={handleLogout}
                  className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-mist"
                >
                  로그아웃
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </nav>
  )
}
