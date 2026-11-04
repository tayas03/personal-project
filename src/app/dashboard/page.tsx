'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase'
import {
  addDays,
  getSchedule,
  getTodayString,
  type ProductWithPurchases,
} from '@/utils/restock'
import { getProductEmoji } from '@/utils/productEmoji'
import { getPhotoUrls } from '@/utils/productPhoto'
import ProductThumb from '@/components/ProductThumb'

type Schedule = NonNullable<ReturnType<typeof getSchedule>>

type ProductRow = {
  product: ProductWithPurchases
  schedule: Schedule
  photoUrl: string | null
}

const SNOOZE_DAYS = 3

// '2026-12-03' → '12월 3일'
function formatMonthDay(dateStr: string) {
  const [, m, d] = dateStr.split('-').map(Number)
  return `${m}월 ${d}일`
}

function dDayText(daysLeft: number) {
  if (daysLeft > 0) return `D-${daysLeft}`
  if (daysLeft === 0) return 'D-DAY'
  return `D+${Math.abs(daysLeft)}`
}

function remainingText(daysLeft: number) {
  if (daysLeft > 0) return `약 ${daysLeft}일분 남았어요`
  if (daysLeft === 0) return '오늘쯤 다 쓸 것 같아요'
  return `예상보다 ${Math.abs(daysLeft)}일 지났어요`
}

// 게이지 색: 넉넉함(초록) → 곧 떨어짐(주황) → 다 씀(빨강)
function levelColor(schedule: Schedule) {
  if (schedule.daysLeft <= 0) return 'bg-out'
  if (schedule.isDue) return 'bg-soon'
  return 'bg-plenty'
}

function badgeStyle(schedule: Schedule) {
  if (schedule.daysLeft <= 0) return 'bg-out text-white'
  if (schedule.isDue) return 'bg-soon text-ink'
  return 'bg-plenty/15 text-plenty'
}

export default function DashboardPage() {
  const router = useRouter()
  const [userId, setUserId] = useState<string | null>(null)
  const [email, setEmail] = useState<string | null>(null)
  const [rows, setRows] = useState<ProductRow[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const loadProducts = useCallback(async () => {
    const supabase = createClient()

    const { data: userData } = await supabase.auth.getUser()
    if (!userData.user) {
      router.replace('/login')
      return
    }
    setUserId(userData.user.id)
    setEmail(userData.user.email ?? '')

    const { data, error } = await supabase
      .from('products')
      .select(
        'id, name, category, icon, image_path, purchase_url, expected_days, remind_before_days, snoozed_until, purchases(purchased_at, quantity)'
      )

    if (error) {
      setErrorMessage(`물건 목록을 불러오지 못했어요: ${error.message}`)
      setLoading(false)
      return
    }

    const products = (data ?? []) as ProductWithPurchases[]

    // 사진이 있는 물건만 보기용 임시 주소를 한 번에 받아옴. 실패하면 아이콘이 보인다
    const photoUrls = await getPhotoUrls(
      supabase,
      products.flatMap((p) => (p.image_path ? [p.image_path] : []))
    )

    const result: ProductRow[] = []
    for (const product of products) {
      const schedule = getSchedule(product)
      const photoUrl = product.image_path ? (photoUrls[product.image_path] ?? null) : null
      if (schedule) result.push({ product, schedule, photoUrl })
    }
    result.sort((a, b) => a.schedule.daysLeft - b.schedule.daysLeft)

    setRows(result)
    setLoading(false)
  }, [router])

  useEffect(() => {
    loadProducts()
  }, [loadProducts])

  // [샀어요]: 오늘 날짜로 구매 기록 추가
  const handleBought = async (product: ProductWithPurchases) => {
    if (!userId) return

    const answer = window.prompt(`${product.name}을(를) 몇 개 샀나요?`, '1')
    if (answer === null) return
    const quantity = Number(answer)
    if (!Number.isInteger(quantity) || quantity < 1) {
      alert('1 이상의 숫자로 입력해 주세요.')
      return
    }

    setBusyId(product.id)
    setErrorMessage('')
    const supabase = createClient()

    const { error } = await supabase.from('purchases').insert({
      user_id: userId,
      product_id: product.id,
      purchased_at: getTodayString(),
      quantity,
    })

    if (error) {
      setErrorMessage(`구매 기록을 저장하지 못했어요: ${error.message}`)
      setBusyId(null)
      return
    }

    await supabase.from('products').update({ snoozed_until: null }).eq('id', product.id)
    await loadProducts()
    setBusyId(null)
  }

  // [아직 남았어요]: 알림을 며칠 뒤로 미룸
  const handleSnooze = async (product: ProductWithPurchases) => {
    setBusyId(product.id)
    setErrorMessage('')
    const supabase = createClient()

    const { error } = await supabase
      .from('products')
      .update({ snoozed_until: addDays(getTodayString(), SNOOZE_DAYS) })
      .eq('id', product.id)

    if (error) {
      setErrorMessage(`알림을 미루지 못했어요: ${error.message}`)
    }
    await loadProducts()
    setBusyId(null)
  }

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.replace('/login')
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-ink/60">불러오는 중...</p>
      </div>
    )
  }

  const dueRows = rows.filter((r) => r.schedule.isDue)
  const okRows = rows.filter((r) => !r.schedule.isDue)

  const headline =
    dueRows.length > 0
      ? `챙겨야 할 물건이 ${dueRows.length}개 있어요`
      : rows.length > 0
        ? '지금은 모두 넉넉해요'
        : '첫 물건을 등록해 볼까요?'

  return (
    <div className="min-h-screen pb-28">
      {/* 청록색 헤더 */}
      <header className="bg-tide text-white">
        <div className="mx-auto flex max-w-xl items-center justify-between px-5 pt-6">
          <span className="text-xl font-bold tracking-tight">RefillMe</span>
          <div className="relative">
            <button
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="메뉴 열기"
              className="flex h-10 w-10 items-center justify-center rounded-full text-2xl leading-none hover:bg-white/15"
            >
              ⋯
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-12 z-20 w-56 rounded-xl bg-white p-2 text-ink shadow-lg">
                <p className="truncate px-3 py-2 text-sm text-ink/60">{email}</p>
                <button
                  onClick={handleLogout}
                  className="w-full rounded-lg px-3 py-2 text-left hover:bg-mist"
                >
                  로그아웃
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="mx-auto max-w-xl px-5 pb-3 pt-6">
          <p className="text-2xl font-bold leading-snug">{headline}</p>
          <p className="mt-1 text-white/80">
            {rows.length > 0
              ? `관리 중인 물건 ${rows.length}개`
              : '자주 사는 생필품을 등록하면 떨어지기 전에 알려드려요'}
          </p>
        </div>
      </header>

      {/* 헤더 아래 물결 */}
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

      <main className="mx-auto flex max-w-xl flex-col gap-8 px-5">
        {errorMessage && (
          <p className="rounded-xl bg-out/10 px-4 py-3 text-out">{errorMessage}</p>
        )}

        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl bg-white px-6 py-12 text-center">
            <span className="text-5xl" aria-hidden="true">🧺</span>
            <p className="font-semibold">아직 등록한 물건이 없어요</p>
            <p className="text-sm text-ink/60">
              휴지, 샴푸처럼 자주 사는 물건부터 등록해 보세요.
            </p>
            <Link
              href="/products/new"
              className="mt-2 rounded-full bg-ink px-5 py-2.5 font-medium text-white"
            >
              첫 물건 등록하기
            </Link>
          </div>
        ) : (
          <>
            {dueRows.length > 0 && (
              <section className="flex flex-col gap-3">
                <h2 className="text-lg font-bold">곧 사야 해요</h2>
                {dueRows.map((row) => (
                  <ProductCard
                    key={row.product.id}
                    row={row}
                    busy={busyId === row.product.id}
                    onBought={handleBought}
                    onSnooze={handleSnooze}
                  />
                ))}
              </section>
            )}

            {okRows.length > 0 && (
              <section className="flex flex-col gap-3">
                <h2 className="text-lg font-bold">여유 있어요</h2>
                {okRows.map((row) => (
                  <ProductCard
                    key={row.product.id}
                    row={row}
                    busy={busyId === row.product.id}
                    onBought={handleBought}
                    onSnooze={handleSnooze}
                  />
                ))}
              </section>
            )}
          </>
        )}
      </main>

      {/* 오른쪽 아래 등록 버튼 */}
      <Link
        href="/products/new"
        aria-label="물건 등록"
        className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] right-5 flex h-14 w-14 items-center justify-center rounded-full bg-ink text-3xl text-white shadow-lg hover:bg-tide"
      >
        +
      </Link>
    </div>
  )
}

function ProductCard({
  row,
  busy,
  onBought,
  onSnooze,
}: {
  row: ProductRow
  busy: boolean
  onBought: (product: ProductWithPurchases) => void
  onSnooze: (product: ProductWithPurchases) => void
}) {
  const { product, schedule, photoUrl } = row

  // 남은 양 비율 (0~100%)
  const percent = Math.max(
    0,
    Math.min(100, Math.round((schedule.daysLeft / schedule.totalDays) * 100))
  )

  return (
    <article
      className={`rounded-2xl bg-white p-4 ${schedule.isDue ? 'ring-2 ring-soon/60' : ''}`}
    >
      <div className="flex items-center gap-3">
        <ProductThumb
          photoUrl={photoUrl}
          emoji={product.icon ?? getProductEmoji(product.name, product.category)}
          className="h-12 w-12 rounded-xl bg-mist text-2xl"
        />
        <div className="min-w-0 flex-1">
          <Link
            href={`/products/${product.id}`}
            className="block truncate font-semibold hover:underline"
          >
            {product.name}
          </Link>
          <p className="text-sm text-ink/50">{product.category}</p>
        </div>
        <span
          className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold ${badgeStyle(schedule)}`}
        >
          {dDayText(schedule.daysLeft)}
        </span>
      </div>

      {/* 남은 양 게이지 */}
      <div className="mt-4">
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-mist">
          <div
            className={`h-full rounded-full ${levelColor(schedule)}`}
            style={{ width: `${Math.max(percent, 4)}%` }}
          />
        </div>
        <div className="mt-2 flex items-baseline justify-between gap-2 text-sm">
          <span className="font-medium">{remainingText(schedule.daysLeft)}</span>
          <span className="shrink-0 text-ink/50">
            {formatMonthDay(schedule.nextPurchaseDate)}쯤 다시 사기
          </span>
        </div>
        <p className="mt-1 text-xs text-ink/40">
          1개를 약 {schedule.cycleDays}일 동안 써요{' '}
          {schedule.cycleLearned ? '(구매 기록 기준)' : '(처음 입력한 값 기준)'}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          onClick={() => onBought(product)}
          disabled={busy}
          className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          샀어요
        </button>
        {schedule.isDue && (
          <button
            onClick={() => onSnooze(product)}
            disabled={busy}
            className="rounded-full border border-ink/15 bg-white px-4 py-2 text-sm disabled:opacity-50"
          >
            아직 남았어요
          </button>
        )}
        {product.purchase_url && (
          <a
            href={product.purchase_url}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full bg-mist px-4 py-2 text-sm"
          >
            🛒 구매처 열기
          </a>
        )}
      </div>
    </article>
  )
}