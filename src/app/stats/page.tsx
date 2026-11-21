'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase'
import { getTodayString, type Purchase } from '@/utils/restock'
import { getProductEmoji } from '@/utils/productEmoji'
import { CATEGORIES } from '@/utils/categories'
import { formatWon } from '@/utils/money'
import { cardClass, choiceClass, pageWidth } from '@/utils/ui'
import TopNav from '@/components/TopNav'
import Wave from '@/components/Wave'
import AiSummary from '@/components/AiSummary'
import type { Category } from '@/utils/categories'
import { friendlyError } from '@/utils/errors'

// 지출 통계
// - 가격을 넣은 구매 기록만 더한다 (예시 물건 제외, 내가 기록한 것만). 가격 없는 기록 수는 따로 알려준다.
// - 한 숫자가 핵심인 것(이번 달·월평균·지난달 비교)은 그래프 대신 큰 숫자로.
// - 월별 지출은 한 가지 색 막대그래프(막대를 누르거나 올리면 금액, [표로 보기]로 숫자 표).
// - 분류별·물건별은 비슷한 값끼리 비교하기 쉽게 원그래프 대신 순위 막대로.

type StatProduct = {
  id: string
  name: string
  category: string
  icon: string | null
  is_sample: boolean
  purchases: Purchase[]
}

type Period = 1 | 3 | 6
const PERIODS: { key: Period; label: string }[] = [
  { key: 1, label: '이번 달' },
  { key: 3, label: '최근 3개월' },
  { key: 6, label: '최근 6개월' },
]

// 'YYYY-MM' 목록: 이번 달부터 거꾸로 n개 → 오래된 순서로
function recentMonths(n: number) {
  const [y, m] = getTodayString().split('-').map(Number)
  const list: string[] = []
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1))
    list.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`)
  }
  return list
}

const monthLabel = (ym: string) => `${Number(ym.slice(5))}월`

// 그래프 눈금용: 최댓값보다 크거나 같은 깔끔한 수 (1·2·2.5·5 × 10의 거듭제곱)
function niceCeil(value: number) {
  if (value <= 0) return 1000
  const mag = 10 ** Math.floor(Math.log10(value))
  for (const step of [1, 2, 2.5, 5, 10]) if (step * mag >= value) return step * mag
  return 10 * mag
}

// 눈금 글자: 1만 원 미만은 그대로, 넘으면 '만' 단위 (한 축에서는 한 가지 방식)
const tickLabel = (value: number, compact: boolean) =>
  compact ? `${(value / 10000).toLocaleString('ko-KR')}만` : value.toLocaleString('ko-KR')

export default function StatsPage() {
  const router = useRouter()
  const [products, setProducts] = useState<StatProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [period, setPeriod] = useState<Period>(1)
  const [activeMonth, setActiveMonth] = useState<string | null>(null) // 막대그래프에서 고른 달

  const load = useCallback(async () => {
    const supabase = createClient()
    const { data: userData } = await supabase.auth.getUser()
    if (!userData.user) {
      router.replace('/login')
      return
    }
    const { data, error } = await supabase
      .from('products')
      .select('id, name, category, icon, is_sample, purchases(purchased_at, quantity, price, user_id)')
    if (error) setErrorMessage(friendlyError('구매 기록을 불러오지 못했어요.', error))
    // 내가 기록한 구매만 (우리 집과 함께 쓰는 물건의 다른 사람 기록은 그 사람 지출)
    const myId = userData.user.id
    setProducts(
      ((data ?? []) as StatProduct[])
        .filter((p) => !p.is_sample)
        .map((p) => ({ ...p, purchases: p.purchases.filter((u) => !u.user_id || u.user_id === myId) }))
    )
    setLoading(false)
  }, [router])

  useEffect(() => {
    load()
  }, [load])

  // ── 계산 ──
  const months6 = recentMonths(6)
  const thisMonth = months6[5]
  const lastMonth = months6[4]
  const periodMonths = months6.slice(6 - period)

  const monthTotals = new Map(months6.map((m) => [m, 0]))
  const byCategory = new Map<string, number>()
  const byProduct = new Map<string, { product: StatProduct; total: number; count: number }>()
  let unpriced = 0
  let anyPrice = false

  for (const product of products) {
    for (const p of product.purchases) {
      const month = p.purchased_at.slice(0, 7)
      const price = p.price ?? null
      if (price !== null) anyPrice = true
      if (monthTotals.has(month) && price !== null) monthTotals.set(month, monthTotals.get(month)! + price)
      if (!periodMonths.includes(month)) continue
      if (price === null) {
        unpriced++
        continue
      }
      byCategory.set(product.category, (byCategory.get(product.category) ?? 0) + price)
      const entry = byProduct.get(product.id) ?? { product, total: 0, count: 0 }
      entry.total += price
      entry.count += 1
      byProduct.set(product.id, entry)
    }
  }

  const thisTotal = monthTotals.get(thisMonth) ?? 0
  const lastTotal = monthTotals.get(lastMonth) ?? 0
  const sixMonthAverage = Math.round([...monthTotals.values()].reduce((s, v) => s + v, 0) / 6)
  const diff = thisTotal - lastTotal
  const periodTotal = [...byCategory.values()].reduce((s, v) => s + v, 0)

  const categoryRows = [...byCategory.entries()].sort((a, b) => b[1] - a[1])
  const productRows = [...byProduct.values()].sort((a, b) => b.total - a.total).slice(0, 5)

  const maxMonth = Math.max(...monthTotals.values())
  const scaleMax = niceCeil(maxMonth * 1.2) // 가장 큰 막대 위에 금액 말풍선이 들어갈 여유
  const compactTicks = scaleMax >= 10000
  const shownMonth = activeMonth ?? thisMonth // 금액을 보여줄 달 (기본은 이번 달)

  const periodLabel = PERIODS.find((p) => p.key === period)!.label

  return (
    <div className="min-h-screen pb-16">
      <header className="bg-tide text-white">
        <TopNav current="stats" />
        <div className={`mx-auto px-5 pb-3 pt-6 md:pt-12 md:text-center ${pageWidth}`}>
          <h1 className="text-2xl font-bold leading-snug md:text-3xl">지출 통계</h1>
          <p className="mt-1 text-white/80 md:mt-2">가격을 넣은 구매 기록으로 계산해요</p>
        </div>
      </header>
      <Wave />

      <main className={`mx-auto flex flex-col gap-4 px-5 ${pageWidth}`}>
        {errorMessage && (
          <p className="rounded-lg border border-out/30 bg-out/10 px-4 py-3 text-sm text-out">{errorMessage}</p>
        )}

        {loading ? (
          <p className="py-10 text-center text-ink/60" role="status">
            불러오는 중...
          </p>
        ) : !anyPrice ? (
          <div className={`${cardClass} flex flex-col items-center gap-3 py-12 text-center`}>
            <span className="text-5xl" aria-hidden="true">
              🧾
            </span>
            <p className="text-lg font-bold">아직 가격을 넣은 기록이 없어요</p>
            <p className="text-sm text-ink/60">
              [샀어요]를 누를 때 낸 돈을 넣거나, 물건 정보 화면에서 구매 기록에 가격을 넣어 주세요.
            </p>
            <Link href="/dashboard" className="mt-2 rounded-full bg-ink px-5 py-2.5 font-medium text-white">
              대시보드로 가기
            </Link>
          </div>
        ) : (
          <>
            {/* 큰 숫자: 이번 달, 월평균, 지난달 비교 */}
            <section className="grid gap-3 md:grid-cols-3">
              <div className={cardClass}>
                <p className="text-sm text-ink/60">{monthLabel(thisMonth)} 지출</p>
                <p className="mt-1 text-2xl font-bold">{formatWon(thisTotal)}</p>
              </div>
              <div className={cardClass}>
                <p className="text-sm text-ink/60">최근 6개월 월평균</p>
                <p className="mt-1 text-2xl font-bold">{formatWon(sixMonthAverage)}</p>
              </div>
              <div className={cardClass}>
                <p className="text-sm text-ink/60">지난달({monthLabel(lastMonth)})과 비교</p>
                <p className="mt-1 text-2xl font-bold">
                  {lastTotal === 0
                    ? '-'
                    : diff > 0
                      ? `${formatWon(diff)} 더`
                      : diff < 0
                        ? `${formatWon(-diff)} 덜`
                        : '같아요'}
                </p>
                {lastTotal === 0 && <p className="text-sm text-ink/50">지난달 기록이 없어요</p>}
              </div>
            </section>

            <AiSummary
              periodLabel={periodLabel}
              stats={{
                month: thisMonth,
                thisMonth: thisTotal,
                lastMonth: lastTotal === 0 ? null : lastTotal,
                average: sixMonthAverage,
                missingPrice: unpriced,
                period,
                categories: categoryRows.slice(0, 5).map(([name, amount]) => ({ name: name as Category, amount })),
                items: productRows.map((r) => ({ name: r.product.name, amount: r.total, count: r.count })),
              }}
            />

            {/* 월별 지출: 한 가지 색 막대그래프 */}
            <section className={`${cardClass} flex flex-col gap-4`}>
              <h2 className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-lg font-bold">월별 지출</span>
                <span className="text-sm text-ink/50">최근 6개월 · 막대를 누르면 금액이 보여요</span>
              </h2>

              <div className="flex gap-2">
                {/* 세로 눈금 (0, 최댓값) */}
                <div className="flex h-44 flex-col justify-between pb-6 text-right text-xs text-ink/50" aria-hidden="true">
                  <span>{tickLabel(scaleMax, compactTicks)}</span>
                  <span>0</span>
                </div>
                <div className="relative flex-1">
                  {/* 가는 선: 위쪽 눈금선, 바닥선 */}
                  <div className="absolute inset-x-0 top-0 border-t border-ink/10" aria-hidden="true" />
                  <div className="absolute inset-x-0 bottom-6 border-t border-ink/15" aria-hidden="true" />
                  <div className="relative flex h-44 items-end">
                    {months6.map((m) => {
                      const total = monthTotals.get(m) ?? 0
                      const heightPct = (total / scaleMax) * 100
                      const active = m === shownMonth
                      return (
                        <button
                          key={m}
                          type="button"
                          onMouseEnter={() => setActiveMonth(m)}
                          onFocus={() => setActiveMonth(m)}
                          onClick={() => setActiveMonth(m)}
                          aria-label={`${monthLabel(m)} ${formatWon(total)}`}
                          aria-pressed={active}
                          className="group flex h-full flex-1 flex-col items-center justify-end outline-none"
                        >
                          {/* 막대 영역 (바닥선 위) */}
                          <span className="relative flex w-full flex-1 items-end justify-center">
                            {active && (
                              <span className="absolute z-10 -translate-y-1 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs font-semibold text-white"
                                style={{ bottom: `${heightPct}%` }}
                              >
                                {formatWon(total)}
                              </span>
                            )}
                            <span
                              className={`block w-full max-w-6 rounded-t ${
                                active ? 'bg-tide' : 'bg-tide/60 group-hover:bg-tide/80'
                              }`}
                              style={{ height: `${Math.max(heightPct, total > 0 ? 2 : 0)}%` }}
                            />
                          </span>
                          <span className={`h-6 pt-1.5 text-xs ${active ? 'font-semibold text-ink' : 'text-ink/50'}`}>
                            {monthLabel(m)}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              <details className="text-sm">
                <summary className="cursor-pointer text-ink/60">표로 보기</summary>
                <table className="mt-2 w-full text-left">
                  <thead>
                    <tr className="border-b border-ink/10 text-ink/50">
                      <th className="py-1.5 font-normal">달</th>
                      <th className="py-1.5 text-right font-normal">지출</th>
                    </tr>
                  </thead>
                  <tbody>
                    {months6.map((m) => (
                      <tr key={m} className="border-b border-ink/5">
                        <td className="py-1.5">{m.replace('-', '년 ')}월</td>
                        <td className="py-1.5 text-right">{formatWon(monthTotals.get(m) ?? 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </section>

            {/* 기간 고르기 (아래 두 카드에 적용) */}
            <div role="group" aria-label="기간" className="flex flex-wrap gap-2">
              {PERIODS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPeriod(p.key)}
                  aria-pressed={period === p.key}
                  className={`rounded-full px-4 py-2 text-sm ${choiceClass(period === p.key)}`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {/* 분류별 지출: 순위 막대 */}
              <section className={`${cardClass} flex flex-col gap-3`}>
                <h2 className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-lg font-bold">분류별 지출</span>
                  <span className="text-sm text-ink/50">
                    {periodLabel} · {formatWon(periodTotal)}
                  </span>
                </h2>
                {categoryRows.length === 0 ? (
                  <p className="py-6 text-center text-sm text-ink/60">이 기간에 가격을 넣은 기록이 없어요.</p>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {categoryRows.map(([category, total]) => {
                      const emoji = CATEGORIES.find((c) => c.name === category)?.emoji ?? '📦'
                      const pct = periodTotal > 0 ? Math.round((total / periodTotal) * 100) : 0
                      return (
                        <RankBar
                          key={category}
                          label={`${emoji} ${category}`}
                          value={`${formatWon(total)} · ${pct}%`}
                          ratio={total / categoryRows[0][1]}
                        />
                      )
                    })}
                  </ul>
                )}
              </section>

              {/* 많이 쓴 물건: 순위 막대 (상위 5개) */}
              <section className={`${cardClass} flex flex-col gap-3`}>
                <h2 className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-lg font-bold">많이 쓴 물건</span>
                  <span className="text-sm text-ink/50">{periodLabel} · 상위 5개</span>
                </h2>
                {productRows.length === 0 ? (
                  <p className="py-6 text-center text-sm text-ink/60">이 기간에 가격을 넣은 기록이 없어요.</p>
                ) : (
                  <ol className="flex flex-col gap-3">
                    {productRows.map(({ product, total, count }, i) => (
                      <RankBar
                        key={product.id}
                        href={`/products/${product.id}`}
                        label={`${i + 1}. ${product.icon ?? getProductEmoji(product.name, product.category)} ${product.name}`}
                        value={`${formatWon(total)} · ${count}번`}
                        ratio={total / productRows[0].total}
                      />
                    ))}
                  </ol>
                )}
              </section>
            </div>

            {unpriced > 0 && (
              <p className="text-center text-sm text-ink/50">
                {periodLabel} 기록 중 가격을 넣지 않은 {unpriced}건은 빠졌어요. 물건 정보 화면의 [고치기]로 넣을 수
                있어요.
              </p>
            )}
          </>
        )}
      </main>
    </div>
  )
}

// 순위 막대 한 줄: 이름과 값(글자는 기본 글자색), 아래 가는 청록 막대(가장 큰 값 기준 길이)
function RankBar({ label, value, ratio, href }: { label: string; value: string; ratio: number; href?: string }) {
  const content = (
    <>
      <span className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate font-medium">{label}</span>
        <span className="shrink-0 text-ink/60">{value}</span>
      </span>
      <span className="mt-1.5 block h-2 rounded-full bg-mist" aria-hidden="true">
        <span
          className="block h-2 rounded-full bg-tide"
          style={{ width: `${Math.max(2, Math.round(ratio * 100))}%` }}
        />
      </span>
    </>
  )
  return (
    <li>
      {href ? (
        <Link href={href} className="block rounded-md hover:bg-mist/60">
          {content}
        </Link>
      ) : (
        content
      )}
    </li>
  )
}
