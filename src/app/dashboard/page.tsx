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

type ProductRow = {
  product: ProductWithPurchases
  schedule: NonNullable<ReturnType<typeof getSchedule>>
}

const SNOOZE_DAYS = 3

function daysLeftText(daysLeft: number) {
  if (daysLeft > 0) return `${daysLeft}일 남음`
  if (daysLeft === 0) return '오늘 소진 예상'
  return `${Math.abs(daysLeft)}일 지남`
}

export default function DashboardPage() {
  const router = useRouter()
  const [userId, setUserId] = useState<string | null>(null)
  const [email, setEmail] = useState<string | null>(null)
  const [rows, setRows] = useState<ProductRow[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState('')

  // 제품 목록 불러오기 (버튼을 누른 뒤에도 다시 호출)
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
        'id, name, category, purchase_url, expected_days, remind_before_days, snoozed_until, purchases(purchased_at, quantity)'
      )

    if (error) {
      setErrorMessage(`제품을 불러오지 못했어요: ${error.message}`)
      setLoading(false)
      return
    }

    const result: ProductRow[] = []
    for (const product of (data ?? []) as ProductWithPurchases[]) {
      const schedule = getSchedule(product)
      if (schedule) result.push({ product, schedule })
    }
    result.sort((a, b) => a.schedule.daysLeft - b.schedule.daysLeft)

    setRows(result)
    setLoading(false)
  }, [router])

  useEffect(() => {
    loadProducts()
  }, [loadProducts])

  // [샀어요]: 오늘 날짜로 구매 기록 추가, 미뤄둔 알림은 초기화
  const handleBought = async (product: ProductWithPurchases) => {
    if (!userId) return

    const answer = window.prompt(`${product.name}을(를) 몇 개 샀나요?`, '1')
    if (answer === null) return // 취소
    const quantity = Number(answer)
    if (!Number.isInteger(quantity) || quantity < 1) {
      alert('1 이상의 숫자로 입력해 주세요.')
      return
    }

    setBusyId(product.id)
    setErrorMessage('')
    const supabase = createClient()

    const { error: purchaseError } = await supabase.from('purchases').insert({
      user_id: userId,
      product_id: product.id,
      purchased_at: getTodayString(),
      quantity,
    })

    if (purchaseError) {
      setErrorMessage(`구매 기록 저장에 실패했어요: ${purchaseError.message}`)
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
      setErrorMessage(`알림 미루기에 실패했어요: ${error.message}`)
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
        <p className="text-gray-500">불러오는 중...</p>
      </div>
    )
  }

  const dueRows = rows.filter((r) => r.schedule.isDue)
  const okRows = rows.filter((r) => !r.schedule.isDue)

  return (
    <div className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">RefillMe</h1>
          <p className="text-sm text-gray-500">{email}</p>
        </div>
        <div className="flex gap-2">
          <Link href="/products/new" className="rounded bg-black px-4 py-2 text-white">
            + 제품 등록
          </Link>
          <button onClick={handleLogout} className="rounded border px-4 py-2">
            로그아웃
          </button>
        </div>
      </header>

      {errorMessage && <p className="text-red-600">{errorMessage}</p>}

      {rows.length === 0 ? (
        <p className="text-gray-500">
          아직 등록한 제품이 없어요. 자주 사는 제품을 등록해 보세요.
        </p>
      ) : (
        <>
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">곧 사야 해요 ({dueRows.length})</h2>
            {dueRows.length === 0 && (
              <p className="text-sm text-gray-500">지금 당장 살 건 없어요.</p>
            )}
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

          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">여유 있어요 ({okRows.length})</h2>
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
        </>
      )}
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
  const { product, schedule } = row
  const due = schedule.isDue

  // 남은 일수를 D-day 형식으로
  const dDay =
    schedule.daysLeft > 0
      ? `D-${schedule.daysLeft}`
      : schedule.daysLeft === 0
        ? 'D-DAY'
        : `D+${Math.abs(schedule.daysLeft)}`

  return (
    <div
      className={`flex flex-col gap-3 rounded-xl border p-4 ${
        due ? 'border-amber-400 bg-amber-50' : 'border-gray-200 bg-white'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <Link
            href={`/products/${product.id}`}
            className="text-lg font-semibold hover:underline"
          >
            {product.name}
          </Link>
          <p className="text-sm text-gray-500">{product.category}</p>
        </div>
        <span
          className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${
            due ? 'bg-amber-500 text-white' : 'bg-gray-100 text-gray-700'
          }`}
        >
          {dDay}
        </span>
      </div>

      <div className="text-sm">
        <p>
          다음 구매 예상{' '}
          <span className="font-medium">{schedule.nextPurchaseDate}</span> (
          {daysLeftText(schedule.daysLeft)})
        </p>
        <p className="text-gray-500">
          마지막 구매 {schedule.lastPurchasedAt} · 1개당 약 {schedule.cycleDays}일
          {schedule.cycleLearned ? ' (구매 기록 기준)' : ' (입력한 값 기준)'}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {product.purchase_url && (
          <a
            href={product.purchase_url}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50"
          >
            구매처 열기
          </a>
        )}
        <button
          onClick={() => onBought(product)}
          disabled={busy}
          className="rounded-lg bg-black px-3 py-1.5 text-sm text-white hover:bg-gray-800 disabled:opacity-50"
        >
          샀어요
        </button>
        {due && (
          <button
            onClick={() => onSnooze(product)}
            disabled={busy}
            className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-sm hover:bg-amber-100 disabled:opacity-50"
          >
            아직 남았어요 ({SNOOZE_DAYS}일 뒤 다시 알림)
          </button>
        )}
      </div>
    </div>
  )
}