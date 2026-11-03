'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase'
import { getSchedule } from '@/utils/restock'
import { getProductEmoji } from '@/utils/productEmoji'
import IconPicker from '@/components/IconPicker'

const CATEGORIES = [
  { name: '생활용품', emoji: '🏠' },
  { name: '화장품', emoji: '💄' },
  { name: '영양제', emoji: '💊' },
  { name: '식품', emoji: '🍽️' },
  { name: '기타', emoji: '📦' },
]

const DAY_PRESETS = [7, 14, 30, 60, 90]

const inputClass =
  'w-full rounded-xl border border-ink/10 bg-mist px-4 py-3 outline-none focus:border-tide focus:bg-white'

type PurchaseRow = {
  id: string
  purchased_at: string
  quantity: number
}

function formatMonthDay(dateStr: string) {
  const [, m, d] = dateStr.split('-').map(Number)
  return `${m}월 ${d}일`
}

function formatFullDate(dateStr: string) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return `${y}년 ${m}월 ${d}일`
}

export default function ProductDetailPage() {
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const productId = params.id

  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  const [name, setName] = useState('')
  const [category, setCategory] = useState(CATEGORIES[0].name)
  const [icon, setIcon] = useState<string | null>(null)
  const [purchaseUrl, setPurchaseUrl] = useState('')
  const [expectedDays, setExpectedDays] = useState(30)
  const [remindBeforeDays, setRemindBeforeDays] = useState(7)
  const [snoozedUntil, setSnoozedUntil] = useState<string | null>(null)
  const [purchases, setPurchases] = useState<PurchaseRow[]>([])

  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  const load = useCallback(async () => {
    const supabase = createClient()

    const { data: userData } = await supabase.auth.getUser()
    if (!userData.user) {
      router.replace('/login')
      return
    }

    const { data, error } = await supabase
      .from('products')
      .select(
        'id, name, category, icon, purchase_url, expected_days, remind_before_days, snoozed_until, purchases(id, purchased_at, quantity)'
      )
      .eq('id', productId)
      .maybeSingle()

    if (error) {
      setErrorMessage(`물건 정보를 불러오지 못했어요: ${error.message}`)
      setLoading(false)
      return
    }
    if (!data) {
      setNotFound(true)
      setLoading(false)
      return
    }

    setName(data.name)
    setCategory(data.category)
    setIcon(data.icon)
    setPurchaseUrl(data.purchase_url ?? '')
    setExpectedDays(data.expected_days)
    setRemindBeforeDays(data.remind_before_days)
    setSnoozedUntil(data.snoozed_until)

    const sorted = [...(data.purchases as PurchaseRow[])].sort((a, b) =>
      b.purchased_at.localeCompare(a.purchased_at)
    )
    setPurchases(sorted)
    setLoading(false)
  }, [productId, router])

  useEffect(() => {
    load()
  }, [load])

  const handleSave = async () => {
    setMessage('')
    setErrorMessage('')

    if (!name.trim()) {
      setErrorMessage('물건 이름을 입력해 주세요.')
      return
    }
    if (expectedDays < 1) {
      setErrorMessage('사용 기간은 1일 이상이어야 해요.')
      return
    }
    if (remindBeforeDays < 0) {
      setErrorMessage('알림 시점은 0일 이상이어야 해요.')
      return
    }

    setSaving(true)
    const supabase = createClient()
    const { error } = await supabase
      .from('products')
      .update({
        name: name.trim(),
        category,
        icon,
        purchase_url: purchaseUrl.trim() || null,
        expected_days: expectedDays,
        remind_before_days: remindBeforeDays,
      })
      .eq('id', productId)

    if (error) {
      setErrorMessage(`변경 내용을 저장하지 못했어요: ${error.message}`)
    } else {
      setMessage('변경 내용을 저장했어요.')
    }
    setSaving(false)
  }

  const handleDeletePurchase = async (purchase: PurchaseRow) => {
    if (purchases.length <= 1) {
      alert('구매 기록이 하나뿐이라 지울 수 없어요. 필요 없으면 아래에서 물건을 삭제해 주세요.')
      return
    }
    if (!confirm(`${formatFullDate(purchase.purchased_at)} 구매 기록을 삭제할까요?`)) return

    const supabase = createClient()
    const { error } = await supabase.from('purchases').delete().eq('id', purchase.id)
    if (error) {
      setErrorMessage(`구매 기록을 삭제하지 못했어요: ${error.message}`)
      return
    }
    await load()
  }

  const handleDeleteProduct = async () => {
    if (!confirm(`'${name}'을(를) 삭제할까요? 구매 기록도 함께 지워져요.`)) return

    const supabase = createClient()
    const { error } = await supabase.from('products').delete().eq('id', productId)
    if (error) {
      setErrorMessage(`물건을 삭제하지 못했어요: ${error.message}`)
      return
    }
    router.replace('/dashboard')
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-ink/60">불러오는 중...</p>
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center gap-3 px-5 py-20 text-center">
        <span className="text-5xl" aria-hidden="true">🔍</span>
        <p className="font-semibold">물건을 찾을 수 없어요</p>
        <Link href="/dashboard" className="rounded-full bg-ink px-5 py-2.5 text-white">
          대시보드로 돌아가기
        </Link>
      </div>
    )
  }

  const preview = getSchedule({
    id: productId,
    name,
    category,
    icon,
    purchase_url: purchaseUrl || null,
    expected_days: expectedDays,
    remind_before_days: remindBeforeDays,
    snoozed_until: snoozedUntil,
    purchases,
  })

  return (
    <div className="min-h-screen pb-32">
      <header className="mx-auto flex max-w-xl items-center gap-3 px-5 pt-6">
        <Link
          href="/dashboard"
          aria-label="대시보드로 돌아가기"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-lg"
        >
          ←
        </Link>
        <h1 className="text-xl font-bold">물건 정보</h1>
      </header>

      <main className="mx-auto mt-6 flex max-w-xl flex-col gap-4 px-5">
        {/* 미리보기 */}
        <div className="flex items-center gap-4 rounded-2xl bg-tide p-5 text-white">
          <span
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-4xl"
            aria-hidden="true"
          >
            {icon ?? getProductEmoji(name, category)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-lg font-bold">{name.trim() || '이름 없음'}</p>
            {preview && (
              <>
                <p className="text-sm text-white/90">
                  {formatMonthDay(preview.nextPurchaseDate)}쯤 다시 살 때가 돼요
                </p>
                <p className="text-xs text-white/70">
                  1개를 약 {preview.cycleDays}일 동안 써요{' '}
                  {preview.cycleLearned ? '(구매 기록 기준)' : '(처음 입력한 값 기준)'}
                </p>
              </>
            )}
          </div>
        </div>

        {/* 물건 정보 */}
        <section className="flex flex-col gap-5 rounded-2xl bg-white p-5">
          <label className="flex flex-col gap-2">
            <span className="font-semibold">물건 이름</span>
            <input
              className={inputClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>

          <div className="flex flex-col gap-2">
            <span className="font-semibold">분류</span>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => setCategory(c.name)}
                  className={`rounded-full px-4 py-2 text-sm ${
                    category === c.name ? 'bg-ink text-white' : 'bg-mist text-ink'
                  }`}
                >
                  {c.emoji} {c.name}
                </button>
              ))}
            </div>
          </div>

          <IconPicker
            value={icon}
            autoIcon={getProductEmoji(name, category)}
            onChange={setIcon}
          />

          <label className="flex flex-col gap-2">
            <span className="font-semibold">구매처 링크 (선택)</span>
            <input
              className={inputClass}
              placeholder="쿠팡 등 상품 페이지 주소를 붙여넣으세요"
              value={purchaseUrl}
              onChange={(e) => setPurchaseUrl(e.target.value)}
            />
          </label>
        </section>

        {/* 사용 기간과 알림 */}
        <section className="flex flex-col gap-5 rounded-2xl bg-white p-5">
          <div className="flex flex-col gap-2">
            <span className="font-semibold">1개를 보통 며칠 쓰나요?</span>
            <div className="flex flex-wrap gap-2">
              {DAY_PRESETS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setExpectedDays(d)}
                  className={`rounded-full px-4 py-2 text-sm ${
                    expectedDays === d ? 'bg-ink text-white' : 'bg-mist text-ink'
                  }`}
                >
                  {d}일
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                className={`${inputClass} w-28`}
                value={String(expectedDays)}
                onChange={(e) => setExpectedDays(Number(e.target.value))}
              />
              <span>일</span>
            </div>
            <span className="text-sm text-ink/50">
              구매 기록이 2개 이상이면 이 값 대신 실제 구매 간격으로 계산해요.
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <span className="font-semibold">며칠 전에 알려드릴까요?</span>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                className={`${inputClass} w-28`}
                value={String(remindBeforeDays)}
                onChange={(e) => setRemindBeforeDays(Number(e.target.value))}
              />
              <span>일 전</span>
            </div>
          </div>
        </section>

        {errorMessage && (
          <p className="rounded-xl bg-out/10 px-4 py-3 text-out">{errorMessage}</p>
        )}
        {message && (
          <p className="rounded-xl bg-plenty/15 px-4 py-3 text-plenty">{message}</p>
        )}

        {/* 구매 기록 */}
        <section className="flex flex-col gap-3 rounded-2xl bg-white p-5">
          <h2 className="font-semibold">구매 기록 {purchases.length}건</h2>
          <ul className="flex flex-col">
            {purchases.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between border-b border-ink/5 py-3 last:border-b-0"
              >
                <span>
                  {formatFullDate(p.purchased_at)}
                  <span className="ml-2 text-ink/50">{p.quantity}개</span>
                </span>
                <button
                  onClick={() => handleDeletePurchase(p)}
                  className="text-sm text-ink/40 hover:text-out"
                >
                  삭제
                </button>
              </li>
            ))}
          </ul>
        </section>

        <button
          onClick={handleDeleteProduct}
          className="rounded-full border border-out/40 py-3 text-out hover:bg-out/10"
        >
          이 물건 삭제
        </button>
      </main>

      {/* 아래 고정 저장 버튼 */}
      <div className="fixed inset-x-0 bottom-0 bg-mist/90 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto max-w-xl">
          <button
            onClick={handleSave}
            disabled={saving}
            className="w-full rounded-full bg-ink py-4 font-semibold text-white disabled:opacity-50"
          >
            {saving ? '저장하는 중...' : '변경 내용 저장'}
          </button>
        </div>
      </div>
    </div>
  )
}