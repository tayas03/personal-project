'use client'

import { useEffect, useState } from 'react'
import { pageWidth, wideWidth } from '@/utils/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase'
import {
  addSampleProducts,
  countSampleProducts,
  removeSampleProducts,
  REMOVE_SAMPLES_CONFIRM,
} from '@/utils/sampleProducts'
import {
  getUserSettings,
  hourLabel,
  REMINDER_HOURS,
  setEmailReminders,
  setReminderHour,
  type UserSettings,
} from '@/utils/userSettings'
import PushToggle from '@/components/PushToggle'
import CalendarDialog from '@/components/CalendarDialog'
import HouseholdDialog from '@/components/HouseholdDialog'

// 청록 헤더 안의 위쪽 메뉴
// - 휴대폰: 로고 + [⋯] 계정 메뉴 (탭은 숨기고, 물건 등록은 오른쪽 아래 + 버튼으로)
// - 넓은 화면(md 이상): 로고 + 탭(대시보드, 장보기, 통계, 물건 등록, 선택된 탭 밑줄) + [내 계정]
// 계정 메뉴: 이메일, [🏠 우리 집], 메일 알림 켜기/끄기와 알림 시간, 휴대폰 알림(이 기기), [📅 캘린더에 연결], [예시 물건 넣어보기] 또는 [예시 물건 지우기], [로그아웃]

type NavKey = 'dashboard' | 'shopping' | 'stats' | 'new'

const TABS: { key: NavKey; href: string; label: string }[] = [
  { key: 'dashboard', href: '/dashboard', label: '대시보드' },
  { key: 'shopping', href: '/shopping', label: '장보기' },
  { key: 'stats', href: '/stats', label: '통계' },
  { key: 'new', href: '/products/new', label: '물건 등록' },
]

export default function TopNav({
  current,
  onSamplesChange,
  wide = false,
}: {
  current: NavKey | null
  // true면 대시보드처럼 큰 화면에서 더 넓은 폭(wideWidth)을 쓴다. 본문 폭과 맞춘다
  wide?: boolean
  // 예시 물건을 넣거나 지운 뒤 할 일 (대시보드는 목록 새로고침). 없으면 대시보드로 이동
  onSamplesChange?: () => void
}) {
  const router = useRouter()
  const [userId, setUserId] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  // 예시 물건 개수: 'loading' = 확인 중, 'error' = 확인 실패
  const [sampleCount, setSampleCount] = useState<number | 'loading' | 'error'>('loading')
  const [sampleBusy, setSampleBusy] = useState(false)
  // 메일 알림 설정: 'loading' = 확인 중, 'error' = 확인 실패
  const [settings, setSettings] = useState<UserSettings | 'loading' | 'error'>('loading')
  const [mailBusy, setMailBusy] = useState(false)
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [householdOpen, setHouseholdOpen] = useState(false)
  const mailOn = typeof settings === 'object' ? settings.emailReminders : null

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => {
        setUserId(data.user?.id ?? null)
        setEmail(data.user?.email ?? '')
      })
  }, [])

  // 메뉴를 열 때마다 예시 물건이 있는지 확인
  useEffect(() => {
    if (!menuOpen || !userId) return
    setSampleCount('loading')
    countSampleProducts(createClient(), userId).then((count) =>
      setSampleCount(count === null ? 'error' : count)
    )
    setSettings('loading')
    getUserSettings(createClient(), userId).then((s) => setSettings(s ?? 'error'))
  }, [menuOpen, userId])

  // Esc 키로 메뉴 닫기
  useEffect(() => {
    if (!menuOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [menuOpen])

  const handleSamples = async () => {
    if (!userId || typeof sampleCount !== 'number') return
    const removing = sampleCount > 0
    if (removing && !confirm(REMOVE_SAMPLES_CONFIRM)) return

    setSampleBusy(true)
    const supabase = createClient()
    const message = removing
      ? await removeSampleProducts(supabase, userId)
      : await addSampleProducts(supabase, userId)
    setSampleBusy(false)
    setMenuOpen(false)

    if (message) {
      alert(`예시 물건을 ${removing ? '지우지' : '넣지'} 못했어요. ${message}`)
    }
    if (onSamplesChange) onSamplesChange()
    else router.push('/dashboard')
  }

  // 메일 알림 켜기/끄기 (메뉴는 닫지 않음)
  const handleMailToggle = async () => {
    if (!userId || typeof settings !== 'object') return
    const next = !settings.emailReminders
    setMailBusy(true)
    const message = await setEmailReminders(createClient(), userId, next)
    setMailBusy(false)
    if (message) {
      alert(`메일 알림 설정을 바꾸지 못했어요. ${message}`)
      return
    }
    setSettings({ ...settings, emailReminders: next })
  }

  // 알림 시간 바꾸기 (메뉴는 닫지 않음)
  const handleHourChange = async (hour: number) => {
    if (!userId || typeof settings !== 'object') return
    setMailBusy(true)
    const message = await setReminderHour(createClient(), userId, hour)
    setMailBusy(false)
    if (message) {
      alert(`알림 시간을 바꾸지 못했어요. ${message}`)
      return
    }
    setSettings({ ...settings, reminderHour: hour })
  }

  const handleLogout = async () => {
    await createClient().auth.signOut()
    router.replace('/login')
  }

  // 예시 물건 메뉴 글자: 있으면 [지우기], 없으면 [넣어보기]
  const getSampleLabel = () => {
    if (sampleCount === 'loading') return '예시 물건 확인 중...'
    if (sampleCount === 'error') return '예시 물건을 확인하지 못했어요'
    if (sampleCount > 0) return sampleBusy ? '지우는 중...' : `예시 물건 지우기 (${sampleCount}개)`
    return sampleBusy ? '넣는 중...' : '예시 물건 넣어보기'
  }

  return (
    <nav className="text-white md:border-b md:border-white/15">
      <div className={`mx-auto flex items-center justify-between px-5 pt-6 md:h-16 md:pt-0 ${wide ? wideWidth : pageWidth}`}>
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
              <div className="absolute right-0 top-12 z-20 w-64 rounded-lg border border-ink/10 bg-white p-1.5 text-ink shadow-lg">
                <p className="truncate px-3 py-2 text-sm text-ink/60">{email}</p>
                <div className="my-1 border-t border-ink/10" />
                <button
                  onClick={() => {
                    setMenuOpen(false)
                    setHouseholdOpen(true)
                  }}
                  disabled={!userId}
                  className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-mist disabled:text-ink/50"
                >
                  🏠 우리 집 (함께 쓰기)
                </button>
                <button
                  role="switch"
                  aria-checked={mailOn === true}
                  onClick={handleMailToggle}
                  disabled={mailOn === null || mailBusy}
                  className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-mist disabled:text-ink/50 disabled:hover:bg-transparent"
                >
                  <span className="flex flex-col">
                    <span>메일 알림 받기</span>
                    <span className="text-xs text-ink/50">
                      {settings === 'loading'
                        ? '확인 중...'
                        : settings === 'error'
                          ? '확인하지 못했어요'
                          : settings.emailReminders
                            ? `매일 ${hourLabel(settings.reminderHour)}에 알려드려요`
                            : '메일을 보내지 않아요'}
                    </span>
                  </span>
                  {/* 켜기/끄기 스위치 */}
                  <span
                    aria-hidden="true"
                    className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${
                      mailOn === true ? 'bg-tide' : 'bg-ink/20'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                        mailOn === true ? 'left-[1.125rem]' : 'left-0.5'
                      }`}
                    />
                  </span>
                </button>
                {typeof settings === 'object' && (
                  <label className="flex items-center justify-between gap-3 px-3 pb-2 text-sm">
                    <span className="text-ink/70">알림 시간 (메일·휴대폰)</span>
                    <select
                      value={settings.reminderHour}
                      onChange={(e) => handleHourChange(Number(e.target.value))}
                      disabled={mailBusy}
                      className="rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-tide focus:ring-2 focus:ring-tide/20 disabled:text-ink/50"
                    >
                      {/* 예전에 고른 시간이 목록에 없어도 보이게 */}
                      {[...new Set([...REMINDER_HOURS, settings.reminderHour])]
                        .sort((a, b) => a - b)
                        .map((h) => (
                          <option key={h} value={h}>
                            {hourLabel(h)}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                <PushToggle userId={userId} menuOpen={menuOpen} />
                <button
                  onClick={() => {
                    setMenuOpen(false)
                    setCalendarOpen(true)
                  }}
                  disabled={!userId}
                  className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-mist disabled:text-ink/50"
                >
                  📅 캘린더에 연결
                </button>
                <div className="my-1 border-t border-ink/10" />
                <button
                  onClick={handleSamples}
                  disabled={typeof sampleCount !== 'number' || sampleBusy}
                  className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-mist disabled:text-ink/50 disabled:hover:bg-transparent"
                >
                  {getSampleLabel()}
                </button>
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
      {calendarOpen && userId && <CalendarDialog userId={userId} onClose={() => setCalendarOpen(false)} />}
      {householdOpen && userId && (
        <HouseholdDialog
          userId={userId}
          onClose={() => setHouseholdOpen(false)}
          onChange={() => {
            if (onSamplesChange) onSamplesChange() // 대시보드는 목록을 다시 불러옴
            else router.refresh()
          }}
        />
      )}
    </nav>
  )
}
