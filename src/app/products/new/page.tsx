'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase'
import { CATEGORIES } from '@/utils/categories'
import { getProductEmoji } from '@/utils/productEmoji'
import IconPicker from '@/components/IconPicker'
import PhotoPicker from '@/components/PhotoPicker'
import FieldLabel from '@/components/FieldLabel'
import AiGuessButton from '@/components/AiGuessButton'
import TopNav from '@/components/TopNav'
import Wave from '@/components/Wave'
import ProductThumb from '@/components/ProductThumb'
import { addDays, getTodayString } from '@/utils/restock'
import { removeProductPhoto, uploadProductPhoto } from '@/utils/productPhoto'
import { useObjectUrl } from '@/utils/useObjectUrl'
import { registerProducts } from '@/utils/registerProducts'
import { cardClass, choiceClass, inputClass } from '@/utils/ui'
import { formatMonthDay } from '@/utils/dday'
import { QUICK_PRODUCTS, type QuickProduct } from '@/utils/quickProducts'
import PurchaseImport from '@/components/PurchaseImport'
import PriceInput from '@/components/PriceInput'
import { parsePrice, priceProblem } from '@/utils/money'
import { DATE_MIN, DAYS_MAX, NAME_MAX, REMIND_MAX, normalizeUrl, productProblem, purchaseDateQuantityProblem } from '@/utils/inputRules'
import type { ParsedPurchase } from '@/utils/purchaseImport/parseText'
import type { ReadResult } from '@/utils/purchaseImport/readImage'
import {
  correctName,
  findSimilarProduct,
  guessProduct,
  type ExistingProduct,
} from '@/utils/purchaseImport/guessProduct'
import { friendlyError } from '@/utils/errors'

const DAY_PRESETS = [7, 14, 30, 60, 90]

// 구매 내역에서 읽은 물건 하나 (입력 칸을 채울 값)
type Candidate = {
  name: string
  category: string
  expectedDays: number
  quantity: number
  purchasedAt: string
  price: number | null // 읽은 가격 (낸 돈 전체)
  match: ExistingProduct | null // 이름이 비슷한 기존 물건
  sourceImage: string | null // 사진에서 이 물건을 읽은 줄의 원본 조각 (브라우저 메모리에만, 저장 안 함)
}


export default function NewProductPage() {
  const router = useRouter()

  const [name, setName] = useState('')
  const [icon, setIcon] = useState<string | null>(null)
  const [photo, setPhoto] = useState<Blob | null>(null) // 줄여 둔 사진, 등록할 때 올림
  const photoPreviewUrl = useObjectUrl(photo)
  const [category, setCategory] = useState<string>(CATEGORIES[0].name)
  const [purchaseUrl, setPurchaseUrl] = useState('')
  const [purchasedAt, setPurchasedAt] = useState(getTodayString())
  const [quantity, setQuantity] = useState(1)
  const [priceText, setPriceText] = useState('') // 낸 돈 (선택)
  const [expectedDays, setExpectedDays] = useState(30)
  const [remindBeforeDays, setRemindBeforeDays] = useState(7)

  const [saving, setSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  // 구매 내역으로 채우기
  const [existing, setExisting] = useState<ExistingProduct[]>([]) // 이미 등록된 물건 (예시 물건 제외)
  const [candidates, setCandidates] = useState<Candidate[]>([]) // 읽은 물건이 여러 개일 때 고를 목록
  const [chosen, setChosen] = useState<number | null>(null) // 고른 물건 번호
  const [match, setMatch] = useState<ExistingProduct | null>(null) // 채운 물건과 이름이 비슷한 기존 물건
  const [useExisting, setUseExisting] = useState(false) // true면 새 물건 대신 match에 구매 기록만 추가
  const [sourceImage, setSourceImage] = useState<string | null>(null)
  const [householdName, setHouseholdName] = useState<string | null>(null) // 들어가 있는 '우리 집' 이름 (없으면 null)
  const [shared, setShared] = useState(false) // 우리 집과 함께 쓰기

  useEffect(() => {
    const supabase = createClient()
    supabase
      .from('products')
      .select('id, name')
      .eq('is_sample', false)
      .then(({ data }) => setExisting(data ?? []))
    supabase
      .from('households')
      .select('name')
      .maybeSingle()
      .then(({ data }) => setHouseholdName((data?.name as string | undefined) ?? null))
  }, [])

  // 입력 중인 값으로 다음 구매 예상일 미리 계산
  const nextDate =
    purchasedAt && expectedDays >= 1 && quantity >= 1
      ? addDays(purchasedAt, expectedDays * quantity)
      : null

  // 자주 사는 물건 칩: 이름·분류·사용 기간을 채우고, 아이콘은 새 이름에 맞게 자동으로 돌림
  const applyQuickProduct = (q: QuickProduct) => {
    setName(q.name)
    setCategory(q.category)
    setExpectedDays(q.days)
    setIcon(null)
    setErrorMessage('')
    setChosen(null)
    setMatch(null)
    setUseExisting(false)
    setSourceImage(null)
  }

  // 읽은 물건 하나로 입력 칸 채우기
  const applyCandidate = (c: Candidate, index: number | null) => {
    setName(c.name)
    setCategory(c.category)
    setExpectedDays(c.expectedDays)
    setQuantity(c.quantity)
    setPurchasedAt(c.purchasedAt)
    setPriceText(c.price === null ? '' : c.price.toLocaleString('ko-KR'))
    setIcon(null)
    setMatch(c.match)
    setUseExisting(c.match !== null)
    setSourceImage(c.sourceImage)
    setChosen(index)
    setErrorMessage('')
  }

  // 구매 내역을 읽은 결과: 1개면 바로 채우고, 여러 개면 고르게 한다. 찾은 개수를 돌려준다.
  const handleParsed = (result: ParsedPurchase, cropLine?: ReadResult['cropLine']) => {
    const existingNames = existing.map((p) => p.name)
    const list: Candidate[] = result.items.map((item) => {
      const fixedName = correctName(item.name, existingNames) // 띄어쓰기·비슷한 글자 오타 고치기
      const guess = guessProduct(fixedName)
      return {
        name: fixedName,
        category: item.category ?? guess.category, // AI로 읽었으면 AI 추천, 아니면 이름으로 짐작
        expectedDays: item.days ?? guess.days,
        quantity: item.quantity,
        purchasedAt: result.date ?? getTodayString(),
        price: item.price,
        match: findSimilarProduct(fixedName, existing),
        sourceImage: cropLine?.(item.lineIndex) ?? null,
      }
    })
    setCandidates(list.length > 1 ? list : [])
    setChosen(null)
    if (list.length === 1) applyCandidate(list[0], null)
    return list.length
  }

  // 이미 등록된 물건에 구매 기록만 추가 ([샀어요]와 같은 효과)
  const handleAddToExisting = async (product: ExistingProduct) => {
    setErrorMessage('')
    const price = parsePrice(priceText)
    const pricePrb = priceProblem(price)
    if (pricePrb) {
      setErrorMessage(pricePrb)
      return
    }
    const purchasePrb = purchaseDateQuantityProblem(purchasedAt, quantity)
    if (purchasePrb) {
      setErrorMessage(purchasePrb)
      return
    }

    setSaving(true)
    const supabase = createClient()
    const { data: userData, error: userError } = await supabase.auth.getUser()
    if (userError || !userData.user) {
      setErrorMessage('로그인 정보를 확인할 수 없어요. 다시 로그인해 주세요.')
      setSaving(false)
      return
    }

    const { error: saveError } = await registerProducts(supabase, [
      { product_id: product.id, quantity, purchased_at: purchasedAt, price },
    ])
    if (saveError) {
      setErrorMessage(friendlyError('기록하지 못했어요.', saveError))
      setSaving(false)
      return
    }
    router.push('/dashboard')
  }

  const handleSave = async () => {
    if (match && useExisting) {
      await handleAddToExisting(match)
      return
    }
    setErrorMessage('')

    const problem =
      productProblem({ name, expectedDays, remindBeforeDays, purchaseUrl }) ??
      purchaseDateQuantityProblem(purchasedAt, quantity)
    if (problem) {
      setErrorMessage(problem)
      return
    }
    const price = parsePrice(priceText)
    const pricePrb = priceProblem(price)
    if (pricePrb) {
      setErrorMessage(pricePrb)
      return
    }

    setSaving(true)
    const supabase = createClient()

    const { data: userData, error: userError } = await supabase.auth.getUser()
    if (userError || !userData.user) {
      setErrorMessage('로그인 정보를 확인할 수 없어요. 다시 로그인해 주세요.')
      setSaving(false)
      return
    }
    const userId = userData.user.id

    // 사진을 먼저 올려 두고, 물건을 저장할 때 경로를 함께 넣는다
    let imagePath: string | null = null
    if (photo) {
      const { path, error: uploadError } = await uploadProductPhoto(supabase, userId, photo)
      if (uploadError || !path) {
        setErrorMessage(friendlyError('사진을 올리지 못했어요.', uploadError))
        setSaving(false)
        return
      }
      imagePath = path
    }

    // 물건과 첫 구매 기록을 데이터베이스 함수 하나로 저장 (하나라도 실패하면 둘 다 저장 안 됨)
    const { error: saveError } = await registerProducts(supabase, [
      {
        name: name.trim(),
        category,
        icon,
        image_path: imagePath,
        purchase_url: normalizeUrl(purchaseUrl),
        expected_days: expectedDays,
        remind_before_days: remindBeforeDays,
        quantity,
        purchased_at: purchasedAt,
        price,
        shared: householdName !== null && shared,
      },
    ])

    if (saveError) {
      if (imagePath) await removeProductPhoto(supabase, imagePath) // 쓰이지 않을 사진 정리
      setErrorMessage(friendlyError('등록하지 못했어요.', saveError))
      setSaving(false)
      return
    }

    router.push('/dashboard')
  }

  const previewEmoji = icon ?? getProductEmoji(name, category)
  const previewTitle = name.trim() || '어떤 물건인가요?'
  const previewText = nextDate
    ? `${formatMonthDay(nextDate)}쯤 다시 살 때가 돼요`
    : '사용 기간을 입력해 주세요'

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
        <h1 className="text-xl font-bold">물건 등록</h1>
      </header>

      {/* 넓은 화면: 청록 헤더 + 위쪽 메뉴 + 가운데 미리보기 */}
      <div className="hidden md:block">
        <header className="bg-tide text-white">
          <TopNav current="new" />
          <div className="mx-auto flex max-w-5xl flex-col items-center px-5 pb-3 pt-10 text-center">
            <ProductThumb
              photoUrl={photoPreviewUrl}
              emoji={previewEmoji}
              className="h-16 w-16 rounded-xl bg-white/15 text-4xl"
            />
            <p className="mt-4 text-sm text-white/70">새 물건 등록</p>
            <h1 className="mt-1 text-3xl font-bold">{previewTitle}</h1>
            <p className="mt-2 text-white/80">{previewText}</p>
          </div>
        </header>
        <Wave />
      </div>

      <main className="mx-auto mt-6 flex max-w-xl flex-col gap-4 px-5 md:mt-2 md:max-w-5xl">
        {/* 휴대폰 미리보기 */}
        <div className="flex items-center gap-4 rounded-xl bg-tide p-5 text-white md:hidden">
          <ProductThumb
            photoUrl={photoPreviewUrl}
            emoji={previewEmoji}
            className="h-16 w-16 rounded-xl bg-white/15 text-4xl"
          />
          <div className="min-w-0">
            <p className="truncate text-lg font-bold">{previewTitle}</p>
            <p className="text-sm text-white/80">{previewText}</p>
          </div>
        </div>

        {/* 자주 사는 물건: 휴대폰은 칩, 넓은 화면은 4열 타일 */}
        <section className={`${cardClass} flex flex-col gap-3`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <FieldLabel label="자주 사는 물건" hint="누르면 아래 칸이 채워져요" />
            <Link
              href="/products/bulk"
              className="text-sm font-semibold text-tide underline-offset-4 hover:underline"
            >
              여러 개 한 번에 등록 →
            </Link>
          </div>
          <div className="flex flex-wrap gap-2 md:grid md:grid-cols-4">
            {QUICK_PRODUCTS.map((q) => (
              <button
                key={q.name}
                type="button"
                onClick={() => applyQuickProduct(q)}
                aria-pressed={name === q.name}
                className={`rounded-full px-4 py-2 text-sm md:flex md:flex-col md:items-start md:gap-0.5 md:rounded-lg md:py-3 md:text-left ${choiceClass(
                  name === q.name
                )}`}
              >
                <span>
                  {getProductEmoji(q.name, q.category)} {q.name}
                </span>
                <span className="hidden font-normal text-ink/50 md:block">약 {q.days}일</span>
              </button>
            ))}
          </div>
        </section>

        {/* 구매 내역으로 채우기 (처음에는 접혀 있음) */}
        <PurchaseImport onParsed={handleParsed} target="form" collapsible />

        {/* 읽은 물건이 여러 개면 하나 고르기 */}
        {candidates.length > 1 && (
          <section className={`${cardClass} flex flex-col gap-3`}>
            <FieldLabel label="읽은 물건" hint="등록할 물건을 하나 골라 주세요" />
            <div className="flex flex-wrap gap-2">
              {candidates.map((c, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => applyCandidate(c, i)}
                  aria-pressed={chosen === i}
                  className={`rounded-full px-4 py-2 text-sm ${choiceClass(chosen === i)}`}
                >
                  {getProductEmoji(c.name, c.category)} {c.name} · {c.quantity}개
                </button>
              ))}
            </div>
            <p className="text-sm text-ink/50">
              모두 등록하려면{' '}
              <Link href="/products/bulk" className="font-semibold text-tide underline underline-offset-2">
                여러 개 한 번에 등록
              </Link>
              에서 같은 사진이나 글자로 다시 읽어 주세요.
            </p>
          </section>
        )}

        {/* 물건 정보: 넓은 화면은 2열 */}
        <section className={`${cardClass} grid gap-5 md:grid-cols-2 md:gap-x-8`}>
          <label className="flex flex-col gap-2">
            <FieldLabel label="물건 이름" />
            <input
              className={inputClass}
              placeholder="예: 휴지 30롤, 샴푸"
              maxLength={NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            {sourceImage && (
              <span className="flex items-start gap-2">
                <span className="shrink-0 text-sm text-ink/50">사진 원본</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={sourceImage}
                  alt="이 물건을 읽은 사진 부분"
                  className="max-h-12 max-w-full rounded border border-ink/10 bg-white object-contain"
                />
              </span>
            )}
          </label>

          {match && (
            <div className="flex flex-col gap-2 rounded-lg border border-tide/30 bg-tide/5 p-3 text-sm md:col-span-2 md:flex-row md:items-center md:justify-between">
              <span>
                이미 등록된 <strong>‘{match.name}’</strong> 물건과 이름이 비슷해요.
                {useExisting && ' 아래 산 날짜와 개수로 구매 기록만 추가하고, 다른 칸은 쓰지 않아요.'}
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setUseExisting(true)}
                  aria-pressed={useExisting}
                  className={`rounded-full px-3 py-1.5 ${choiceClass(useExisting)}`}
                >
                  기존 물건에 샀어요 기록 추가
                </button>
                <button
                  type="button"
                  onClick={() => setUseExisting(false)}
                  aria-pressed={!useExisting}
                  className={`rounded-full px-3 py-1.5 ${choiceClass(!useExisting)}`}
                >
                  새 물건으로 등록
                </button>
              </div>
            </div>
          )}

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
            photoUrl={photoPreviewUrl}
            onPick={setPhoto}
            onRemove={() => setPhoto(null)}
          />

          {/* 우리 집에 들어가 있을 때만: 나만 보기 / 함께 쓰기 */}
          {householdName && (
            <div className="flex flex-col gap-2 md:col-span-2">
              <FieldLabel label="누구와 쓰나요?" hint="함께 쓰면 같은 집 사람도 보고 기록할 수 있어요" />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShared(false)}
                  aria-pressed={!shared}
                  className={`rounded-full px-4 py-2 text-sm ${choiceClass(!shared)}`}
                >
                  🙋 나만 보기
                </button>
                <button
                  type="button"
                  onClick={() => setShared(true)}
                  aria-pressed={shared}
                  className={`rounded-full px-4 py-2 text-sm ${choiceClass(shared)}`}
                >
                  🏠 함께 쓰기 · {householdName}
                </button>
              </div>
            </div>
          )}

          <div className="md:col-span-2">
            <IconPicker
              value={icon}
              autoIcon={getProductEmoji(name, category)}
              onChange={setIcon}
            />
          </div>
        </section>

        {/* 구매와 사용 기간: 넓은 화면은 2열 */}
        <section className={`${cardClass} grid gap-5 md:grid-cols-2 md:gap-x-8`}>
          {/* 산 날짜와 낸 돈은 한 칸에 위아래로 (넓은 화면 2열 배치를 맞추려고) */}
          <div className="flex flex-col gap-5">
            <label className="flex flex-col gap-2">
              <FieldLabel label="산 날짜" />
              <input
                type="date"
                min={DATE_MIN}
                max={getTodayString()}
                className={inputClass}
                value={purchasedAt}
                onChange={(e) => setPurchasedAt(e.target.value)}
              />
            </label>
            <div className="flex flex-col gap-2">
              <FieldLabel label="낸 돈" hint="선택 · 한 달 지출에 더해져요" />
              <PriceInput value={priceText} onChange={setPriceText} />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <FieldLabel label="산 개수" hint="묶음 수" />
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="개수 줄이기"
                className="h-11 w-11 rounded-full border border-ink/15 bg-white text-xl hover:border-ink/30"
              >
                −
              </button>
              <span className="w-10 text-center text-lg font-bold">{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity((q) => q + 1)}
                aria-label="개수 늘리기"
                className="h-11 w-11 rounded-full border border-ink/15 bg-white text-xl hover:border-ink/30"
              >
                +
              </button>
            </div>
            <span className="text-sm text-ink/50">
              2묶음을 샀다면 2로 해주세요. 다음 구매 시점이 그만큼 늦어져요.
            </span>
          </div>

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
            <span className="text-sm text-ink/50">산 개수만큼 이 기간이 쌓여요. 나중에 물건 정보에서 바꿀 수 있어요.</span>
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
      </main>

      {/* 아래 고정 등록 버튼: 휴대폰은 꽉 차게, 넓은 화면은 오른쪽 */}
      <div className="fixed inset-x-0 bottom-0 border-t border-ink/10 bg-mist/90 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto flex max-w-xl justify-end md:max-w-5xl">
          <button
            onClick={handleSave}
            disabled={saving}
            className="w-full rounded-full bg-ink py-4 font-semibold text-white disabled:opacity-50 md:w-auto md:px-12 md:py-3"
          >
            {match && useExisting
              ? saving
                ? '기록하는 중...'
                : '샀어요 기록 추가하기'
              : saving
                ? '등록하는 중...'
                : '등록하기'}
          </button>
        </div>
      </div>
    </div>
  )
}
