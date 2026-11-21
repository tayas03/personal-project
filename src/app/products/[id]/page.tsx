'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase'
import { CATEGORIES } from '@/utils/categories'
import { getSchedule, getTodayString } from '@/utils/restock'
import { getProductEmoji } from '@/utils/productEmoji'
import IconPicker from '@/components/IconPicker'
import PhotoPicker from '@/components/PhotoPicker'
import FieldLabel from '@/components/FieldLabel'
import AiGuessButton from '@/components/AiGuessButton'
import TopNav from '@/components/TopNav'
import Wave from '@/components/Wave'
import { ProductFormSkeleton } from '@/components/LoadingSkeleton'
import ProductThumb from '@/components/ProductThumb'
import { getPhotoUrls, removeProductPhoto, uploadProductPhoto } from '@/utils/productPhoto'
import { useObjectUrl } from '@/utils/useObjectUrl'
import { cardClass, choiceClass, inputClass } from '@/utils/ui'
import { formatMonthDay } from '@/utils/dday'
import { formatWon, parsePrice, priceProblem } from '@/utils/money'
import { DATE_MIN, DAYS_MAX, NAME_MAX, REMIND_MAX, normalizeUrl, productProblem, purchaseDateQuantityProblem } from '@/utils/inputRules'
import PriceInput from '@/components/PriceInput'
import { getPriceInfo } from '@/utils/priceStats'
import { getMyHousehold, type Household } from '@/utils/household'
import { friendlyError } from '@/utils/errors'

const DAY_PRESETS = [7, 14, 30, 60, 90]

type PurchaseRow = {
  id: string
  purchased_at: string
  quantity: number
  price: number | null // 낸 돈 전체(원), 없으면 null
  created_at: string
  user_id: string // 기록한 사람
}


function formatFullDate(dateStr: string) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return `${y}년 ${m}월 ${d}일`
}

// 구매 기록 입력 확인. 문제가 있으면 안내 문구, 없으면 null
function purchaseProblem(date: string, quantity: number, price: number | null) {
  return purchaseDateQuantityProblem(date, quantity, 99) ?? priceProblem(price)
}

// 저장된 가격 → 입력 칸 글자 (예: 8490 → '8,490')
const priceToText = (price: number | null) => (price === null ? '' : price.toLocaleString('ko-KR'))

const sortPurchases = (list: PurchaseRow[]) =>
  // 최근 것부터. 같은 날이면 나중에 넣은 기록이 위
  [...list].sort((a, b) => b.purchased_at.localeCompare(a.purchased_at) || b.created_at.localeCompare(a.created_at))

export default function ProductDetailPage() {
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const productId = params.id

  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  const [name, setName] = useState('')
  const [category, setCategory] = useState<string>(CATEGORIES[0].name)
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
  const [ranOutAt, setRanOutAt] = useState<string | null>(null) // [다 썼어요]를 누른 날
  const [purchases, setPurchases] = useState<PurchaseRow[]>([])

  // 우리 집과 함께 쓰기
  const [myId, setMyId] = useState<string | null>(null)
  const [ownerId, setOwnerId] = useState<string | null>(null) // 물건을 만든 사람
  const [householdId, setHouseholdId] = useState<string | null>(null) // 이 물건이 함께 쓰는 집
  const [myHousehold, setMyHousehold] = useState<Household | null>(null) // 내가 들어가 있는 집
  const isOwner = myId !== null && myId === ownerId

  // 구매 기록 고치기·추가하기 (누르면 바로 저장, 아래 [변경 내용 저장]과 따로)
  const [editingId, setEditingId] = useState<string | null>(null) // 고치는 중인 기록
  const [editDate, setEditDate] = useState('')
  const [editQuantity, setEditQuantity] = useState(1)
  const [editPrice, setEditPrice] = useState('')
  const [adding, setAdding] = useState(false) // [+ 지난 구매 추가] 입력 줄을 열었는지
  const [addDate, setAddDate] = useState('')
  const [addQuantity, setAddQuantity] = useState(1)
  const [addPrice, setAddPrice] = useState('')
  const [historyBusy, setHistoryBusy] = useState(false)
  const [historyNote, setHistoryNote] = useState<{ ok: boolean; text: string } | null>(null)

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
        'id, user_id, household_id, name, category, icon, image_path, purchase_url, expected_days, remind_before_days, snoozed_until, ran_out_at, purchases(id, purchased_at, quantity, price, created_at, user_id)'
      )
      .eq('id', productId)
      .maybeSingle()

    if (error) {
      setErrorMessage(friendlyError('물건 정보를 불러오지 못했어요.', error))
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
    setRanOutAt(data.ran_out_at)

    setPurchases(sortPurchases(data.purchases as PurchaseRow[]))
    setMyId(userData.user.id)
    setOwnerId(data.user_id)
    setHouseholdId(data.household_id)
    const house = await getMyHousehold(supabase)
    setMyHousehold(house && house !== 'error' ? house : null)
    setLoading(false)
  }, [productId, router])

  // 구매 기록만 다시 불러옴 (위에서 고치던 이름 등은 그대로 둠)
  const reloadPurchases = async () => {
    const { data, error } = await createClient()
      .from('purchases')
      .select('id, purchased_at, quantity, price, created_at, user_id')
      .eq('product_id', productId)
    if (error) {
      setHistoryNote({ ok: false, text: friendlyError('구매 기록을 불러오지 못했어요.', error) })
      return
    }
    setPurchases(sortPurchases(data as PurchaseRow[]))
  }

  useEffect(() => {
    load()
  }, [load])

  const handleSave = async () => {
    setMessage('')
    setErrorMessage('')

    const problem = productProblem({ name, expectedDays, remindBeforeDays, purchaseUrl })
    if (problem) {
      setErrorMessage(problem)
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
        setErrorMessage(friendlyError('사진을 올리지 못했어요.', uploadError))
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
        purchase_url: normalizeUrl(purchaseUrl),
        expected_days: expectedDays,
        remind_before_days: remindBeforeDays,
        // 함께 쓰기는 만든 사람만 바꿀 수 있다 (같은 집 사람이 저장할 때는 보내지 않음)
        ...(isOwner ? { household_id: householdId } : {}),
      })
      .eq('id', productId)

    if (error) {
      // 저장이 안 됐으니 방금 올린 사진은 지우고, 예전 사진은 그대로 둔다
      if (uploadedPath) await removeProductPhoto(supabase, uploadedPath)
      setErrorMessage(friendlyError('변경 내용을 저장하지 못했어요.', error))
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

    setHistoryBusy(true)
    const { error } = await createClient().from('purchases').delete().eq('id', purchase.id)
    if (error) {
      setHistoryNote({ ok: false, text: friendlyError('구매 기록을 삭제하지 못했어요.', error) })
    } else {
      setHistoryNote({ ok: true, text: '구매 기록을 삭제했어요.' })
      await reloadPurchases()
    }
    setHistoryBusy(false)
  }

  const startEdit = (purchase: PurchaseRow) => {
    setAdding(false)
    setEditingId(purchase.id)
    setEditDate(purchase.purchased_at)
    setEditQuantity(purchase.quantity)
    setEditPrice(priceToText(purchase.price))
    setHistoryNote(null)
  }

  // 구매 기록 고치기 저장
  const handleUpdatePurchase = async () => {
    if (!editingId) return
    const price = parsePrice(editPrice)
    const problem = purchaseProblem(editDate, editQuantity, price)
    if (problem) {
      setHistoryNote({ ok: false, text: problem })
      return
    }
    setHistoryBusy(true)
    const { error } = await createClient()
      .from('purchases')
      .update({ purchased_at: editDate, quantity: editQuantity, price })
      .eq('id', editingId)
    if (error) {
      setHistoryNote({ ok: false, text: friendlyError('구매 기록을 고치지 못했어요.', error) })
    } else {
      setHistoryNote({ ok: true, text: '구매 기록을 고쳤어요.' })
      setEditingId(null)
      await reloadPurchases()
    }
    setHistoryBusy(false)
  }

  const startAdd = () => {
    setEditingId(null)
    setAdding(true)
    setAddDate(getTodayString())
    setAddQuantity(1)
    setAddPrice('')
    setHistoryNote(null)
  }

  // 지난 구매 기록 추가
  const handleAddPurchase = async () => {
    const price = parsePrice(addPrice)
    const problem = purchaseProblem(addDate, addQuantity, price)
    if (problem) {
      setHistoryNote({ ok: false, text: problem })
      return
    }
    setHistoryBusy(true)
    const supabase = createClient()
    const { data: userData } = await supabase.auth.getUser()
    if (!userData.user) {
      setHistoryNote({ ok: false, text: '로그인 정보를 확인할 수 없어요. 다시 로그인해 주세요.' })
      setHistoryBusy(false)
      return
    }
    const { error } = await supabase.from('purchases').insert({
      product_id: productId,
      user_id: userData.user.id,
      purchased_at: addDate,
      quantity: addQuantity,
      price,
    })
    if (error) {
      setHistoryNote({ ok: false, text: friendlyError('구매 기록을 추가하지 못했어요.', error) })
    } else {
      setHistoryNote({ ok: true, text: '구매 기록을 추가했어요.' })
      setAdding(false)
      await reloadPurchases()
    }
    setHistoryBusy(false)
  }

  const handleDeleteProduct = async () => {
    if (!confirm(`'${name}'을(를) 삭제할까요? 구매 기록도 함께 지워져요.`)) return

    const supabase = createClient()
    const { error } = await supabase.from('products').delete().eq('id', productId)
    if (error) {
      setErrorMessage(friendlyError('물건을 삭제하지 못했어요.', error))
      return
    }
    // 물건이 지워진 뒤 사진 파일도 정리
    if (imagePath) await removeProductPhoto(supabase, imagePath)
    router.replace('/dashboard')
  }

  if (loading) return <ProductFormSkeleton />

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
    ran_out_at: ranOutAt,
    purchases,
  })

  const previewEmoji = icon ?? getProductEmoji(name, category)
  const previewTitle = name.trim() || '이름 없음'
  const nextText = preview
    ? preview.ranOut
      ? '다 썼다고 기록했어요. 지금 사야 해요'
      : `${formatMonthDay(preview.nextPurchaseDate)}쯤 다시 살 때가 돼요`
    : null
  const cycleText = preview ? `1개를 약 ${preview.cycleDays}일 동안 써요` : null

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
              maxLength={NAME_MAX}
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

          {/* 우리 집과 함께 쓰기: 만든 사람은 고를 수 있고, 같은 집 사람에게는 안내만 */}
          {householdId && !isOwner ? (
            <div className="flex flex-col gap-2 md:col-span-2">
              <FieldLabel label="누구와 쓰나요?" />
              <p className="rounded-lg bg-mist px-4 py-3 text-sm">
                🏠 함께 쓰는 물건이에요 · {myHousehold?.name ?? '우리 집'}. 만든 사람:{' '}
                <b>{myHousehold?.members.find((m) => m.user_id === ownerId)?.display_name ?? '같은 집 사람'}</b>
              </p>
            </div>
          ) : (
            isOwner &&
            myHousehold && (
              <div className="flex flex-col gap-2 md:col-span-2">
                <FieldLabel label="누구와 쓰나요?" hint="저장하면 바뀌어요" />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setHouseholdId(null)}
                    aria-pressed={!householdId}
                    className={`rounded-full px-4 py-2 text-sm ${choiceClass(!householdId)}`}
                  >
                    🙋 나만 보기
                  </button>
                  <button
                    type="button"
                    onClick={() => setHouseholdId(myHousehold.id)}
                    aria-pressed={!!householdId}
                    className={`rounded-full px-4 py-2 text-sm ${choiceClass(!!householdId)}`}
                  >
                    🏠 함께 쓰기 · {myHousehold.name}
                  </button>
                </div>
              </div>
            )
          )}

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
            <FieldLabel label="1개를 보통 며칠 쓰나요?" hint="대략이면 충분해요" />
            <AiGuessButton
              name={name}
              onGuess={(c, d) => {
                setCategory(c)
                setExpectedDays(d)
              }}
            />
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
                max={DAYS_MAX}
                aria-label="1개 사용 기간(일)"
                className={`${inputClass} w-28`}
                value={String(expectedDays)}
                onChange={(e) => setExpectedDays(Number(e.target.value))}
              />
              <span>일</span>
            </div>
            <span className="text-sm text-ink/50">
              산 개수만큼 이 기간이 쌓여요. 다 쓰기 전에 더 사면 남은 기간 뒤에 이어 붙여요.
            </span>
          </div>

          <label className="flex flex-col gap-2">
            <FieldLabel label="며칠 전에 알려드릴까요?" hint="메일 알림" />
            <span className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                max={REMIND_MAX}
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

        {/* 구매 기록: 고치기·추가하기·삭제는 누르면 바로 저장 */}
        <section className={`${cardClass} flex flex-col gap-2`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-lg font-bold">구매 기록 {purchases.length}건</span>
              <span className="text-sm text-ink/50">고치면 바로 저장돼요</span>
            </h2>
            {!adding && (
              <button
                type="button"
                onClick={startAdd}
                disabled={historyBusy}
                className="rounded-full border border-ink/15 bg-white px-4 py-2 text-sm hover:border-ink/30 disabled:opacity-50"
              >
                + 지난 구매 추가
              </button>
            )}
          </div>

          {/* 1개 가격 요약 (가격을 넣은 기록이 있을 때) */}
          {(() => {
            const info = getPriceInfo(purchases)
            if (!info) return null
            return (
              <p className="rounded-lg bg-mist px-4 py-3 text-sm">
                <span className="font-semibold">1개 가격</span>
                {' · '}지난번 <b>{formatWon(info.lastUnit)}</b>
                {info.count > 1 && (
                  <>
                    {' · '}가장 쌀 때 <b>{formatWon(info.lowestUnit)}</b>
                    {' · '}평균 <b>{formatWon(info.averageUnit)}</b>
                  </>
                )}
              </p>
            )
          })()}

          {adding && (
            <PurchaseEditor
              title="지난 구매 추가"
              date={addDate}
              quantity={addQuantity}
              price={addPrice}
              busy={historyBusy}
              saveLabel="추가"
              onDate={setAddDate}
              onQuantity={setAddQuantity}
              onPrice={setAddPrice}
              onSave={handleAddPurchase}
              onCancel={() => setAdding(false)}
            />
          )}

          {historyNote && (
            <p
              className={`rounded-lg border px-4 py-3 text-sm ${
                historyNote.ok ? 'border-plenty/30 bg-plenty/10 text-plenty' : 'border-out/30 bg-out/10 text-out'
              }`}
            >
              {historyNote.text}
            </p>
          )}

          <ul className="flex flex-col">
            {purchases.map((p) =>
              editingId === p.id ? (
                <li key={p.id} className="border-b border-ink/10 py-3 last:border-b-0">
                  <PurchaseEditor
                    title="구매 기록 고치기"
                    date={editDate}
                    quantity={editQuantity}
                    price={editPrice}
                    busy={historyBusy}
                    saveLabel="저장"
                    onDate={setEditDate}
                    onQuantity={setEditQuantity}
                    onPrice={setEditPrice}
                    onSave={handleUpdatePurchase}
                    onCancel={() => setEditingId(null)}
                  />
                </li>
              ) : (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-2 border-b border-ink/10 py-3 last:border-b-0"
                >
                  <span>
                    {formatFullDate(p.purchased_at)}
                    <span className="ml-2 text-ink/50">
                      {p.quantity}개{p.price !== null && ` · ${formatWon(p.price)}`}
                      {/* 함께 쓰는 물건은 다른 사람이 산 기록에 이름을 붙임 */}
                      {householdId && p.user_id !== myId && (
                        <> · {myHousehold?.members.find((m) => m.user_id === p.user_id)?.display_name ?? '같은 집 사람'}</>
                      )}
                    </span>
                  </span>
                  <span className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(p)}
                      disabled={historyBusy}
                      className="rounded-full px-3 py-1 text-sm text-ink/60 hover:bg-mist hover:text-ink disabled:opacity-50"
                    >
                      고치기
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePurchase(p)}
                      disabled={historyBusy}
                      className="rounded-full px-3 py-1 text-sm text-ink/50 hover:bg-out/10 hover:text-out disabled:opacity-50"
                    >
                      삭제
                    </button>
                  </span>
                </li>
              )
            )}
          </ul>
          <p className="text-sm text-ink/50">오늘 새로 산 것은 대시보드의 [샀어요]로도 기록할 수 있어요.</p>
        </section>

        {/* 물건 삭제: 만든 사람만 */}
        {isOwner ? (
          <section className={`${cardClass} flex flex-wrap items-center justify-between gap-3`}>
            <div>
              <p className="font-semibold">이 물건 삭제</p>
              <p className="text-sm text-ink/50">
                구매 기록과 사진도 함께 지워져요.{householdId && ' 같은 집 사람에게서도 사라져요.'}
              </p>
            </div>
            <button
              onClick={handleDeleteProduct}
              className="rounded-full border border-out/40 px-5 py-2 text-sm font-medium text-out hover:bg-out/10"
            >
              삭제하기
            </button>
          </section>
        ) : (
          <p className="text-center text-sm text-ink/50">함께 쓰는 물건은 만든 사람만 삭제할 수 있어요.</p>
        )}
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

// 구매 기록 입력 줄 (고치기·추가하기 공용): 산 날짜, 개수, 낸 돈(선택), [저장/추가], [취소]
function PurchaseEditor({
  title,
  date,
  quantity,
  price,
  busy,
  saveLabel,
  onDate,
  onQuantity,
  onPrice,
  onSave,
  onCancel,
}: {
  title: string
  date: string
  quantity: number
  price: string
  busy: boolean
  saveLabel: string
  onDate: (value: string) => void
  onQuantity: (value: number) => void
  onPrice: (value: string) => void
  onSave: () => void
  onCancel: () => void
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-tide/30 bg-tide/5 p-3">
      <p className="text-sm font-semibold">{title}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm text-ink/60">산 날짜</span>
          <input
            type="date"
            className={inputClass}
            value={date}
            min={DATE_MIN}
            max={getTodayString()}
            onChange={(e) => onDate(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-ink/60">개수</span>
          <span className="flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={99}
              className={`${inputClass} w-24`}
              value={String(quantity)}
              onChange={(e) => onQuantity(Number(e.target.value))}
            />
            <span className="text-sm text-ink/60">개</span>
          </span>
        </label>
        <div className="flex flex-col gap-1">
          <span className="text-sm text-ink/60">낸 돈 (선택)</span>
          <PriceInput value={price} onChange={onPrice} className="w-44" />
        </div>
        <span className="flex gap-2">
          <button
            type="button"
            onClick={onSave}
            disabled={busy}
            className="rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {busy ? '저장하는 중...' : saveLabel}
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-full border border-ink/15 bg-white px-4 py-2.5 text-sm hover:border-ink/30 disabled:opacity-50"
          >
            취소
          </button>
        </span>
      </div>
    </div>
  )
}
