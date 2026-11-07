'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase'
import { getSchedule } from '@/utils/restock'
import { getProductEmoji } from '@/utils/productEmoji'
import IconPicker from '@/components/IconPicker'
import PhotoPicker from '@/components/PhotoPicker'
import FieldLabel from '@/components/FieldLabel'
import TopNav from '@/components/TopNav'
import Wave from '@/components/Wave'
import ProductThumb from '@/components/ProductThumb'
import { getPhotoUrls, removeProductPhoto, uploadProductPhoto } from '@/utils/productPhoto'
import { useObjectUrl } from '@/utils/useObjectUrl'
import { cardClass, choiceClass, inputClass } from '@/utils/ui'

const CATEGORIES = [
  { name: '생활용품', emoji: '🏠' },
  { name: '화장품', emoji: '💄' },
  { name: '영양제', emoji: '💊' },
  { name: '식품', emoji: '🍽️' },
  { name: '기타', emoji: '📦' },
]

const DAY_PRESETS = [7, 14, 30, 60, 90]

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
  // 사진: 저장된 경로와 보기 주소, 아직 저장 안 한 새 사진, [사진 빼기]를 눌렀는지
  const [imagePath, setImagePath] = useState<string | null>(null)
  const [savedPhotoUrl, setSavedPhotoUrl] = useState<string | null>(null)
  const [newPhoto, setNewPhoto] = useState<Blob | null>(null)
  const [photoRemoved, setPhotoRemoved] = useState(false)
  const newPhotoUrl = useObjectUrl(newPhoto)
  const photoUrl = newPhotoUrl ?? (photoRemoved ? null : savedPhotoUrl)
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
        'id, name, category, icon, image_path, purchase_url, expected_days, remind_before_days, snoozed_until, purchases(id, purchased_at, quantity)'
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
    setImagePath(data.image_path)
    setSavedPhotoUrl(
      data.image_path
        ? ((await getPhotoUrls(supabase, [data.image_path]))[data.image_path] ?? null)
        : null
    )
    setNewPhoto(null)
    setPhotoRemoved(false)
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

    // 새 사진이 있으면 먼저 올림
    let nextImagePath = photoRemoved ? null : imagePath
    let uploadedPath: string | null = null
    if (newPhoto) {
      const { data: userData } = await supabase.auth.getUser()
      if (!userData.user) {
        setErrorMessage('로그인 정보를 확인할 수 없어요. 다시 로그인해 주세요.')
        setSaving(false)
        return
      }
      const { path, error: uploadError } = await uploadProductPhoto(
        supabase,
        userData.user.id,
        newPhoto
      )
      if (uploadError || !path) {
        setErrorMessage(`사진을 올리지 못했어요: ${uploadError?.message ?? ''}`)
        setSaving(false)
        return
      }
      uploadedPath = path
      nextImagePath = path
    }

    const { error } = await supabase
      .from('products')
      .update({
        name: name.trim(),
        category,
        icon,
        image_path: nextImagePath,
        purchase_url: purchaseUrl.trim() || null,
        expected_days: expectedDays,
        remind_before_days: remindBeforeDays,
      })
      .eq('id', productId)

    if (error) {
      // 저장이 안 됐으니 방금 올린 사진은 지우고, 예전 사진은 그대로 둔다
      if (uploadedPath) await removeProductPhoto(supabase, uploadedPath)
      setErrorMessage(`변경 내용을 저장하지 못했어요: ${error.message}`)
      setSaving(false)
      return
    }

    // 사진을 바꾸거나 뺐으면 예전 사진 파일을 지운다
    if (imagePath && imagePath !== nextImagePath) {
      await removeProductPhoto(supabase, imagePath)
    }
    if (imagePath !== nextImagePath) {
      setImagePath(nextImagePath)
      setSavedPhotoUrl(
        nextImagePath
          ? ((await getPhotoUrls(supabase, [nextImagePath]))[nextImagePath] ?? null)
          : null
      )
      setNewPhoto(null)
      setPhotoRemoved(false)
    }

    setMessage('변경 내용을 저장했어요.')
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
    // 물건이 지워진 뒤 사진 파일도 정리
    if (imagePath) await removeProductPhoto(supabase, imagePath)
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
        <p className="text-lg font-bold">물건을 찾을 수 없어요</p>
        <Link href="/dashboard" className="mt-2 rounded-full bg-ink px-5 py-2.5 font-medium text-white">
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
    image_path: imagePath,
    purchase_url: purchaseUrl || null,
    expected_days: expectedDays,
    remind_before_days: remindBeforeDays,
    snoozed_until: snoozedUntil,
    purchases,
  })

  const previewEmoji = icon ?? getProductEmoji(name, category)
  const previewTitle = name.trim() || '이름 없음'
  const nextText = preview
    ? `${formatMonthDay(preview.nextPurchaseDate)}쯤 다시 살 때가 돼요`
    : null
  const cycleText = preview
    ? `1개를 약 ${preview.cycleDays}일 동안 써요 ${
        preview.cycleLearned ? '(구매 기록 기준)' : '(처음 입력한 값 기준)'
      }`
    : null

  return (
    <div className="min-h-screen pb-32">
      {/* 휴대폰: [←] 제목 */}
      <header className="mx-auto flex max-w-xl items-center gap-3 px-5 pt-6 md:hidden">
        <Link
          href="/dashboard"
          aria-label="대시보드로 돌아가기"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-ink/10 bg-white text-lg"
        >
          ←
        </Link>
        <h1 className="text-xl font-bold">물건 정보</h1>
      </header>

      {/* 넓은 화면: 청록 헤더 + 위쪽 메뉴 + 가운데 미리보기 */}
      <div className="hidden md:block">
        <header className="bg-tide text-white">
          <TopNav current={null} />
          <div className="mx-auto flex max-w-5xl flex-col items-center px-5 pb-3 pt-10 text-center">
            <ProductThumb
              photoUrl={photoUrl}
              emoji={previewEmoji}
              className="h-16 w-16 rounded-xl bg-white/15 text-4xl"
            />
            <p className="mt-4 text-sm text-white/70">물건 정보</p>
            <h1 className="mt-1 text-3xl font-bold">{previewTitle}</h1>
            {nextText && <p className="mt-2 text-white/80">{nextText}</p>}
            {cycleText && <p className="mt-1 text-sm text-white/70">{cycleText}</p>}
          </div>
        </header>
        <Wave />
      </div>

      <main className="mx-auto mt-6 flex max-w-xl flex-col gap-4 px-5 md:mt-2 md:max-w-5xl">
        {/* 휴대폰 미리보기 */}
        <div className="flex items-center gap-4 rounded-xl bg-tide p-5 text-white md:hidden">
          <ProductThumb
            photoUrl={photoUrl}
            emoji={previewEmoji}
            className="h-16 w-16 rounded-xl bg-white/15 text-4xl"
          />
          <div className="min-w-0">
            <p className="truncate text-lg font-bold">{previewTitle}</p>
            {nextText && <p className="text-sm text-white/90">{nextText}</p>}
            {cycleText && <p className="text-sm text-white/70">{cycleText}</p>}
          </div>
        </div>

        {/* 물건 정보: 넓은 화면은 2열 */}
        <section className={`${cardClass} grid gap-5 md:grid-cols-2 md:gap-x-8`}>
          <label className="flex flex-col gap-2">
            <FieldLabel label="물건 이름" />
            <input
              className={inputClass}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>

          <label className="flex flex-col gap-2">
            <FieldLabel label="구매처 링크" hint="선택" />
            <input
              className={inputClass}
              placeholder="쿠팡 등 상품 페이지 주소를 붙여넣으세요"
              value={purchaseUrl}
              onChange={(e) => setPurchaseUrl(e.target.value)}
            />
          </label>

          <div className="flex flex-col gap-2">
            <FieldLabel label="분류" />
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => setCategory(c.name)}
                  aria-pressed={category === c.name}
                  className={`rounded-full px-4 py-2 text-sm ${choiceClass(category === c.name)}`}
                >
                  {c.emoji} {c.name}
                </button>
              ))}
            </div>
          </div>

          <PhotoPicker
            photoUrl={photoUrl}
            onPick={(blob) => {
              setNewPhoto(blob)
              setPhotoRemoved(false)
            }}
            onRemove={() => {
              setNewPhoto(null)
              setPhotoRemoved(true)
            }}
          />

          <div className="md:col-span-2">
            <IconPicker
              value={icon}
              autoIcon={getProductEmoji(name, category)}
              onChange={setIcon}
            />
          </div>
        </section>

        {/* 사용 기간과 알림: 넓은 화면은 2열 */}
        <section className={`${cardClass} grid gap-5 md:grid-cols-2 md:gap-x-8`}>
          <div className="flex flex-col gap-2">
            <FieldLabel label="1개를 보통 며칠 쓰나요?" hint="처음 입력한 값" />
            <div className="flex flex-wrap gap-2">
              {DAY_PRESETS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setExpectedDays(d)}
                  aria-pressed={expectedDays === d}
                  className={`rounded-full px-4 py-2 text-sm ${choiceClass(expectedDays === d)}`}
                >
                  {d}일
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                aria-label="1개 사용 기간(일)"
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

          <label className="flex flex-col gap-2">
            <FieldLabel label="며칠 전에 알려드릴까요?" hint="메일 알림" />
            <span className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                className={`${inputClass} w-28`}
                value={String(remindBeforeDays)}
                onChange={(e) => setRemindBeforeDays(Number(e.target.value))}
              />
              <span>일 전</span>
            </span>
          </label>
        </section>

        {errorMessage && (
          <p className="rounded-lg border border-out/30 bg-out/10 px-4 py-3 text-sm text-out">
            {errorMessage}
          </p>
        )}
        {message && (
          <p className="rounded-lg border border-plenty/30 bg-plenty/10 px-4 py-3 text-sm text-plenty">
            {message}
          </p>
        )}

        {/* 구매 기록 */}
        <section className={`${cardClass} flex flex-col gap-2`}>
          <h2 className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-lg font-bold">구매 기록 {purchases.length}건</span>
            <span className="text-sm text-ink/50">새로 산 것은 대시보드의 [샀어요]로 기록해요</span>
          </h2>
          <ul className="flex flex-col">
            {purchases.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between border-b border-ink/10 py-3 last:border-b-0"
              >
                <span>
                  {formatFullDate(p.purchased_at)}
                  <span className="ml-2 text-ink/50">{p.quantity}개</span>
                </span>
                <button
                  onClick={() => handleDeletePurchase(p)}
                  className="rounded-full px-3 py-1 text-sm text-ink/50 hover:bg-out/10 hover:text-out"
                >
                  삭제
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* 물건 삭제 */}
        <section className={`${cardClass} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <p className="font-semibold">이 물건 삭제</p>
            <p className="text-sm text-ink/50">구매 기록과 사진도 함께 지워져요.</p>
          </div>
          <button
            onClick={handleDeleteProduct}
            className="rounded-full border border-out/40 px-5 py-2 text-sm font-medium text-out hover:bg-out/10"
          >
            삭제하기
          </button>
        </section>
      </main>

      {/* 아래 고정 저장 버튼: 휴대폰은 꽉 차게, 넓은 화면은 오른쪽 */}
      <div className="fixed inset-x-0 bottom-0 border-t border-ink/10 bg-mist/90 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto flex max-w-xl justify-end md:max-w-5xl">
          <button
            onClick={handleSave}
            disabled={saving}
            className="w-full rounded-full bg-ink py-4 font-semibold text-white disabled:opacity-50 md:w-auto md:px-12 md:py-3"
          >
            {saving ? '저장하는 중...' : '변경 내용 저장'}
          </button>
        </div>
      </div>
    </div>
  )
}
