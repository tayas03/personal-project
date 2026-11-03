'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase'

const CATEGORIES = ['생활용품', '화장품', '영양제', '식품', '기타']

// 오늘 날짜를 'YYYY-MM-DD' 형식으로 (한국 시간 기준)
function getToday() {
  const now = new Date()
  const offset = now.getTimezoneOffset() * 60000
  return new Date(now.getTime() - offset).toISOString().slice(0, 10)
}

export default function NewProductPage() {
  const router = useRouter()

  const [name, setName] = useState('')
  const [category, setCategory] = useState(CATEGORIES[0])
  const [purchaseUrl, setPurchaseUrl] = useState('')
  const [purchasedAt, setPurchasedAt] = useState(getToday())
  const [quantity, setQuantity] = useState(1)
  const [expectedDays, setExpectedDays] = useState(30)
  const [remindBeforeDays, setRemindBeforeDays] = useState(7)

  const [saving, setSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const handleSave = async () => {
    setErrorMessage('')

    // 입력값 확인
    if (!name.trim()) {
      setErrorMessage('제품명을 입력해 주세요.')
      return
    }
    if (quantity < 1) {
      setErrorMessage('수량은 1 이상이어야 해요.')
      return
    }
    if (expectedDays < 1) {
      setErrorMessage('사용 기간은 1일 이상이어야 해요.')
      return
    }

    setSaving(true)
    const supabase = createClient()

    // 로그인한 사용자 확인
    const { data: userData, error: userError } = await supabase.auth.getUser()
    if (userError || !userData.user) {
      setErrorMessage(
        `로그인 정보를 확인할 수 없어요: ${userError?.message ?? '다시 로그인해 주세요'}`
      )
      setSaving(false)
      return
    }
    const userId = userData.user.id

    // 1) 제품 저장
    const { data: product, error: productError } = await supabase
      .from('products')
      .insert({
        user_id: userId,
        name: name.trim(),
        category,
        purchase_url: purchaseUrl.trim() || null,
        expected_days: expectedDays,
        remind_before_days: remindBeforeDays,
      })
      .select('id')
      .single()

    if (productError || !product) {
      setErrorMessage(`제품 저장에 실패했어요: ${productError?.message ?? ''}`)
      setSaving(false)
      return
    }

    // 2) 첫 구매 기록 저장
    const { error: purchaseError } = await supabase.from('purchases').insert({
      user_id: userId,
      product_id: product.id,
      purchased_at: purchasedAt,
      quantity,
    })

    if (purchaseError) {
      setErrorMessage(`구매 기록 저장에 실패했어요: ${purchaseError.message}`)
      setSaving(false)
      return
    }

    router.push('/dashboard')
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col gap-5 p-6">
      <h1 className="text-2xl font-bold">제품 등록</h1>

      <label className="flex flex-col gap-1">
        <span className="font-medium">제품명</span>
        <input
          className="rounded border px-3 py-2"
          placeholder="예: 휴지 30롤"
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
          placeholder="쿠팡 등 상품 페이지 주소"
          value={purchaseUrl}
          onChange={(e) => setPurchaseUrl(e.target.value)}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="font-medium">구매일</span>
        <input
          type="date"
          className="rounded border px-3 py-2"
          value={purchasedAt}
          onChange={(e) => setPurchasedAt(e.target.value)}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="font-medium">구매 수량</span>
        <input
          type="number"
          min={1}
          className="rounded border px-3 py-2"
          value={String(quantity)}
          onChange={(e) => setQuantity(Number(e.target.value))}
        />
        <span className="text-sm text-gray-500">
          같은 제품을 2묶음 샀다면 2. 다음 구매 시점이 그만큼 늦게 계산돼요.
        </span>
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
          대략이면 충분해요. 다시 살 때마다 실제 간격으로 자동 보정돼요.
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

      <div className="flex gap-2">
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex-1 rounded bg-black px-4 py-2 text-white disabled:opacity-50"
        >
          {saving ? '저장 중...' : '저장하기'}
        </button>
        <button
          onClick={() => router.push('/dashboard')}
          className="rounded border px-4 py-2"
        >
          취소
        </button>
      </div>
    </div>
  )
}