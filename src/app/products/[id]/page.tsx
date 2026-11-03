'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase'
import { getSchedule } from '@/utils/restock'

const CATEGORIES = ['생활용품', '화장품', '영양제', '식품', '기타']

type PurchaseRow = {
  id: string
  purchased_at: string
  quantity: number
}

export default function ProductDetailPage() {
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const productId = params.id

  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  // 수정 폼 값
  const [name, setName] = useState('')
  const [category, setCategory] = useState(CATEGORIES[0])
  const [purchaseUrl, setPurchaseUrl] = useState('')
  const [expectedDays, setExpectedDays] = useState(30)
  const [remindBeforeDays, setRemindBeforeDays] = useState(7)
  const [snoozedUntil, setSnoozedUntil] = useState<string | null>(null)

  const [purchases, setPurchases] = useState<PurchaseRow[]>([])

  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  // 제품 정보와 구매 기록 불러오기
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
        'id, name, category, purchase_url, expected_days, remind_before_days, snoozed_until, purchases(id, purchased_at, quantity)'
      )
      .eq('id', productId)
      .maybeSingle()

    if (error) {
      setErrorMessage(`불러오지 못했어요: ${error.message}`)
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
    setPurchaseUrl(data.purchase_url ?? '')
    setExpectedDays(data.expected_days)
    setRemindBeforeDays(data.remind_before_days)
    setSnoozedUntil(data.snoozed_until)

    // 최근 구매가 위로 오도록 정렬
    const sorted = [...(data.purchases as PurchaseRow[])].sort((a, b) =>
      b.purchased_at.localeCompare(a.purchased_at)
    )
    setPurchases(sorted)
    setLoading(false)
  }, [productId, router])

  useEffect(() => {
    load()
  }, [load])

  // 제품 정보 저장
  const handleSave = async () => {
    setMessage('')
    setErrorMessage('')

    if (!name.trim()) {
      setErrorMessage('제품명을 입력해 주세요.')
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
        purchase_url: purchaseUrl.trim() || null,
        expected_days: expectedDays,
        remind_before_days: remindBeforeDays,
      })
      .eq('id', productId)

    if (error) {
      setErrorMessage(`저장에 실패했어요: ${error.message}`)
    } else {
      setMessage('저장했어요.')
    }
    setSaving(false)
  }

  // 구매 기록 하나 삭제
  const handleDeletePurchase = async (purchase: PurchaseRow) => {
    if (purchases.length <= 1) {
      alert('구매 기록이 하나뿐이라 지울 수 없어요. 필요 없으면 아래에서 제품을 삭제해 주세요.')
      return
    }
    if (!confirm(`${purchase.purchased_at} 구매 기록을 삭제할까요?`)) return

    const supabase = createClient()
    const { error } = await supabase.from('purchases').delete().eq('id', purchase.id)
    if (error) {
      setErrorMessage(`구매 기록 삭제에 실패했어요: ${error.message}`)
      return
    }
    await load()
  }

  // 제품 삭제 (구매 기록도 함께 삭제됨)
  const handleDeleteProduct = async () => {
    if (!confirm(`'${name}'을(를) 삭제할까요? 구매 기록도 함께 지워져요.`)) return

    const supabase = createClient()
    const { error } = await supabase.from('products').delete().eq('id', productId)
    if (error) {
      setErrorMessage(`제품 삭제에 실패했어요: ${error.message}`)
      return
    }
    router.replace('/dashboard')
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-gray-500">불러오는 중...</p>
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <p>제품을 찾을 수 없어요.</p>
        <Link href="/dashboard" className="underline">
          대시보드로 돌아가기
        </Link>
      </div>
    )
  }

  // 입력 중인 값 기준으로 다음 구매일 미리보기
  const preview = getSchedule({
    id: productId,
    name,
    category,
    purchase_url: purchaseUrl || null,
    expected_days: expectedDays,
    remind_before_days: remindBeforeDays,
    snoozed_until: snoozedUntil,
    purchases,
  })

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col gap-6 p-6">
      <Link href="/dashboard" className="text-sm underline">
        ← 대시보드로
      </Link>

      <h1 className="text-2xl font-bold">제품 정보</h1>

      {preview && (
        <div className="rounded border p-4">
          <p>다음 구매 예상: {preview.nextPurchaseDate}</p>
          <p className="text-sm text-gray-500">
            1개당 약 {preview.cycleDays}일
            {preview.cycleLearned ? ' (구매 기록 기준)' : ' (입력한 값 기준)'}
          </p>
        </div>
      )}

      <section className="flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          <span className="font-medium">제품명</span>
          <input
            className="rounded border px-3 py-2"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="font-medium">분류</span>
          <select
            className="rounded border px-3 py-2"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="font-medium">구매처 링크 (선택)</span>
          <input
            className="rounded border px-3 py-2"
            value={purchaseUrl}
            onChange={(e) => setPurchaseUrl(e.target.value)}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="font-medium">1개를 보통 며칠 쓰나요?</span>
          <input
            type="number"
            min={1}
            className="rounded border px-3 py-2"
            value={String(expectedDays)}
            onChange={(e) => setExpectedDays(Number(e.target.value))}
          />
          <span className="text-sm text-gray-500">
            구매 기록이 2개 이상이면 이 값 대신 실제 구매 간격이 쓰여요.
          </span>
        </label>

        <label className="flex flex-col gap-1">
          <span className="font-medium">며칠 전에 알려드릴까요?</span>
          <input
            type="number"
            min={0}
            className="rounded border px-3 py-2"
            value={String(remindBeforeDays)}
            onChange={(e) => setRemindBeforeDays(Number(e.target.value))}
          />
        </label>

        {errorMessage && <p className="text-red-600">{errorMessage}</p>}
        {message && <p className="text-green-700">{message}</p>}

        <button
          onClick={handleSave}
          disabled={saving}
          className="rounded bg-black px-4 py-2 text-white disabled:opacity-50"
        >
          {saving ? '저장 중...' : '변경 내용 저장'}
        </button>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">구매 기록 ({purchases.length})</h2>
        {purchases.map((p) => (
          <div key={p.id} className="flex items-center justify-between rounded border px-3 py-2">
            <span>
              {p.purchased_at} · {p.quantity}개
            </span>
            <button
              onClick={() => handleDeletePurchase(p)}
              className="text-sm text-red-600 underline"
            >
              삭제
            </button>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-2 border-t pt-6">
        <button
          onClick={handleDeleteProduct}
          className="rounded border border-red-600 px-4 py-2 text-red-600"
        >
          이 제품 삭제
        </button>
      </section>
    </div>
  )
}