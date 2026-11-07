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
import {
  addSampleProducts,
  removeSampleProducts,
  REMOVE_SAMPLES_CONFIRM,
} from '@/utils/sampleProducts'
import { choiceClass, wideWidth } from '@/utils/ui'
import ProductThumb from '@/components/ProductThumb'
import TopNav from '@/components/TopNav'
import Wave from '@/components/Wave'

type Schedule = NonNullable<ReturnType<typeof getSchedule>>

// 대시보드에서만 쓰는 칸(is_sample)을 더한 물건 타입
type DashboardProduct = ProductWithPurchases & { is_sample: boolean }

type ProductRow = {
  product: DashboardProduct
  schedule: Schedule
  photoUrl: string | null
}

type Filter = 'all' | 'due' | 'ok'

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
  const [rows, setRows] = useState<ProductRow[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [sampleBusy, setSampleBusy] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [errorMessage, setErrorMessage] = useState('')
  const [savedCount, setSavedCount] = useState(0) // 여러 개 등록 뒤 "N개를 저장했어요"

  const loadProducts = useCallback(async () => {
    const supabase = createClient()

    const { data: userData } = await supabase.auth.getUser()
    if (!userData.user) {
      router.replace('/login')
      return
    }
    setUserId(userData.user.id)

    const { data, error } = await supabase
      .from('products')
      .select(
        'id, name, category, icon, image_path, is_sample, purchase_url, expected_days, remind_before_days, snoozed_until, purchases(purchased_at, quantity)'
      )

    if (error) {
      setErrorMessage(`물건 목록을 불러오지 못했어요: ${error.message}`)
      setLoading(false)
      return
    }

    const products = (data ?? []) as DashboardProduct[]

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

  // 여러 개 등록 화면에서 /dashboard?saved=N 으로 오면 안내를 띄우고, 새로고침해도 다시 안 뜨게 주소를 정리
  useEffect(() => {
    const saved = Number(new URLSearchParams(window.location.search).get('saved'))
    if (saved > 0) {
      setSavedCount(saved)
      window.history.replaceState(null, '', '/dashboard')
    }
  }, [])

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

  // [예시 물건 넣어보기]
  const handleAddSamples = async () => {
    if (!userId) return
    setSampleBusy(true)
    setErrorMessage('')
    const message = await addSampleProducts(createClient(), userId)
    if (message) setErrorMessage(`예시 물건을 넣지 못했어요: ${message}`)
    setFilter('all')
    await loadProducts()
    setSampleBusy(false)
  }

  // [예시 물건 지우기]
  const handleRemoveSamples = async () => {
    if (!userId) return
    if (!confirm(REMOVE_SAMPLES_CONFIRM)) return
    setSampleBusy(true)
    setErrorMessage('')
    const message = await removeSampleProducts(createClient(), userId)
    if (message) setErrorMessage(`예시 물건을 지우지 못했어요: ${message}`)
    await loadProducts()
    setSampleBusy(false)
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
  const sampleCount = rows.filter((r) => r.product.is_sample).length

  const headline =
    dueRows.length > 0
      ? `챙겨야 할 물건이 ${dueRows.length}개 있어요`
      : rows.length > 0
        ? '지금은 모두 넉넉해요'
        : '첫 물건을 등록해 볼까요?'

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: 'all', label: '전체', count: rows.length },
    { key: 'due', label: '곧 사야 해요', count: dueRows.length },
    { key: 'ok', label: '여유 있어요', count: okRows.length },
  ]

  const renderCards = (list: ProductRow[]) => (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {list.map((row) => (
        <ProductCard
          key={row.product.id}
          row={row}
          busy={busyId === row.product.id}
          onBought={handleBought}
          onSnooze={handleSnooze}
        />
      ))}
    </div>
  )

  return (
    <div className="min-h-screen pb-28 md:pb-16">
      {/* 청록색 헤더 */}
      <header className="bg-tide text-white">
        <TopNav
          current="dashboard"
          wide
          onSamplesChange={() => {
            setFilter('all')
            loadProducts()
          }}
        />

        <div className={`mx-auto px-5 pb-3 pt-6 md:pt-12 md:text-center ${wideWidth}`}>
          <h1 className="text-2xl font-bold leading-snug md:text-3xl">{headline}</h1>
          <p className="mt-1 text-white/80 md:mt-2">
            {rows.length > 0
              ? `관리 중인 물건 ${rows.length}개`
              : '자주 사는 생필품을 등록하면 떨어지기 전에 알려드려요'}
          </p>
        </div>
      </header>

      {/* 헤더 아래 물결 */}
      <Wave />

      <main className={`mx-auto flex flex-col gap-6 px-5 ${wideWidth}`}>
        {savedCount > 0 && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-plenty/30 bg-plenty/10 px-4 py-3 text-sm text-plenty">
            <span>{savedCount}개를 저장했어요.</span>
            <button
              onClick={() => setSavedCount(0)}
              aria-label="안내 닫기"
              className="rounded-full px-2 text-lg leading-none hover:bg-plenty/15"
            >
              ×
            </button>
          </div>
        )}

        {errorMessage && (
          <p className="rounded-lg border border-out/30 bg-out/10 px-4 py-3 text-sm text-out">
            {errorMessage}
          </p>
        )}

        {rows.length === 0 ? (
          <EmptyState busy={sampleBusy} onAddSamples={handleAddSamples} />
        ) : (
          <>
            {/* 알약 모양 전환 버튼 */}
            <div
              role="group"
              aria-label="물건 보기"
              className="flex rounded-full border border-ink/10 bg-white p-1 md:self-center"
            >
              {filters.map((f) => (
                <button
                  key={f.key}
                  aria-pressed={filter === f.key}
                  onClick={() => setFilter(f.key)}
                  className={`flex-auto whitespace-nowrap rounded-full px-2 py-2 text-sm md:flex-none md:px-5 ${
                    filter === f.key
                      ? choiceClass(true)
                      : 'border border-transparent text-ink/60 hover:text-ink'
                  }`}
                >
                  {f.label}
                  <span className="ml-1 text-ink/50">{f.count}</span>
                </button>
              ))}
            </div>

            {sampleCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-tide/30 bg-tide/5 px-4 py-3 text-sm">
                <span>
                  예시 물건 {sampleCount}개가 들어 있어요.{' '}
                  <span className="text-ink/60">둘러본 뒤 지워 주세요.</span>
                </span>
                <button
                  onClick={handleRemoveSamples}
                  disabled={sampleBusy}
                  className="font-semibold text-tide underline-offset-4 hover:underline disabled:opacity-50"
                >
                  {sampleBusy ? '지우는 중...' : '예시 물건 지우기'}
                </button>
              </div>
            )}

            {filter === 'all' && (
              <>
                {dueRows.length > 0 && (
                  <section className="flex flex-col gap-3">
                    <SectionTitle title="곧 사야 해요" hint="알림 날짜가 된 물건" />
                    {renderCards(dueRows)}
                  </section>
                )}
                {okRows.length > 0 && (
                  <section className="flex flex-col gap-3">
                    <SectionTitle title="여유 있어요" hint="아직 넉넉한 물건" />
                    {renderCards(okRows)}
                  </section>
                )}
              </>
            )}

            {filter === 'due' &&
              (dueRows.length > 0 ? (
                renderCards(dueRows)
              ) : (
                <EmptyFilter text="지금 곧 사야 할 물건은 없어요." />
              ))}

            {filter === 'ok' &&
              (okRows.length > 0 ? (
                renderCards(okRows)
              ) : (
                <EmptyFilter text="여유 있는 물건이 없어요. 곧 사야 할 물건을 먼저 챙겨 주세요." />
              ))}

            <BulkEntry />
          </>
        )}
      </main>

      {/* 오른쪽 아래 등록 버튼 (휴대폰에서만, 넓은 화면은 위쪽 메뉴의 [물건 등록]) */}
      <Link
        href="/products/new"
        aria-label="물건 등록"
        className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] right-5 flex h-14 w-14 items-center justify-center rounded-full bg-ink text-3xl text-white shadow-lg hover:bg-tide md:hidden"
      >
        +
      </Link>
    </div>
  )
}

// 섹션 제목 + 옆에 회색 짧은 설명
function SectionTitle({ title, hint }: { title: string; hint: string }) {
  return (
    <h2 className="flex items-baseline gap-2">
      <span className="text-lg font-bold">{title}</span>
      <span className="text-sm text-ink/50">{hint}</span>
    </h2>
  )
}

function EmptyFilter({ text }: { text: string }) {
  return (
    <p className="rounded-xl border border-ink/10 bg-white px-5 py-10 text-center text-ink/60">
      {text}
    </p>
  )
}

// 물건이 하나도 없을 때
function EmptyState({ busy, onAddSamples }: { busy: boolean; onAddSamples: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-ink/10 bg-white px-6 py-12 text-center md:mx-auto md:w-full md:max-w-xl">
      <span className="text-5xl" aria-hidden="true">🧺</span>
      <p className="text-lg font-bold">아직 등록한 물건이 없어요</p>
      <p className="text-sm text-ink/60">휴지, 샴푸처럼 자주 사는 물건부터 등록해 보세요.</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Link
          href="/products/new"
          className="rounded-full bg-ink px-5 py-2.5 font-medium text-white"
        >
          첫 물건 등록하기
        </Link>
        <button
          onClick={onAddSamples}
          disabled={busy}
          className="rounded-full border border-tide px-5 py-2.5 font-medium text-tide hover:bg-tide/10 disabled:opacity-50"
        >
          {busy ? '넣는 중...' : '예시 물건 넣어보기'}
        </button>
      </div>
      <p className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm text-ink/60">
        <span>✓ 다음 구매일 예측</span>
        <span>✓ 떨어지기 전 메일 알림</span>
        <span>✓ 구매처 바로 열기</span>
      </p>
      <Link
        href="/products/bulk"
        className="mt-1 text-sm font-semibold text-tide underline-offset-4 hover:underline"
      >
        여러 개 한 번에 등록하기 →
      </Link>
    </div>
  )
}

// 여러 개 한 번에 등록 화면으로 가는 입구
function BulkEntry() {
  return (
    <Link
      href="/products/bulk"
      className="rounded-xl border border-dashed border-ink/20 px-4 py-4 text-center text-sm text-ink/60 hover:border-tide hover:bg-tide/5"
    >
      물건이 여러 개라면?{' '}
      <span className="font-semibold text-tide">여러 개 한 번에 등록 →</span>
    </Link>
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
      className={`flex flex-col rounded-xl border bg-white p-4 ${
        schedule.isDue ? 'border-soon' : 'border-ink/10'
      }`}
    >
      <div className="flex items-center gap-3">
        <ProductThumb
          photoUrl={photoUrl}
          emoji={product.icon ?? getProductEmoji(product.name, product.category)}
          className="h-12 w-12 rounded-lg bg-mist text-2xl"
        />
        <div className="min-w-0 flex-1">
          <Link
            href={`/products/${product.id}`}
            className="block truncate font-semibold hover:underline"
          >
            {product.name}
          </Link>
          <p className="flex items-center gap-1.5 text-sm text-ink/60">
            {product.category}
            {product.is_sample && (
              <span className="rounded border border-ink/15 px-1.5 text-xs text-ink/60">예시</span>
            )}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold ${badgeStyle(schedule)}`}
        >
          {dDayText(schedule.daysLeft)}
        </span>
      </div>

      {/* 남은 양 게이지 */}
      <div className="mt-4">
        <div className="h-2 w-full overflow-hidden rounded-full bg-mist">
          <div
            className={`h-full rounded-full ${levelColor(schedule)}`}
            style={{ width: `${Math.max(percent, 4)}%` }}
          />
        </div>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-sm">
          <span className="font-medium">{remainingText(schedule.daysLeft)}</span>
          <span className="shrink-0 text-ink/60">
            {formatMonthDay(schedule.nextPurchaseDate)}쯤 다시 사기
          </span>
        </div>
        <p className="mt-1 text-sm text-ink/50">
          1개를 약 {schedule.cycleDays}일 동안 써요{' '}
          {schedule.cycleLearned ? '(구매 기록 기준)' : '(처음 입력한 값 기준)'}
        </p>
      </div>

      {/* 넓은 화면 2열에서 카드 높이가 달라도 버튼 줄이 아래에 맞춰지도록 mt-auto */}
      <div className="mt-auto flex flex-wrap gap-2 pt-4">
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
            className="rounded-full border border-ink/15 bg-white px-4 py-2 text-sm hover:border-ink/30 disabled:opacity-50"
          >
            아직 남았어요
          </button>
        )}
        {product.purchase_url && (
          <a
            href={product.purchase_url}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-ink/15 bg-white px-4 py-2 text-sm hover:border-ink/30"
          >
            🛒 구매처 열기
          </a>
        )}
      </div>
    </article>
  )
}
