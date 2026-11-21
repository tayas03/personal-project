'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase'
import { CATEGORIES } from '@/utils/categories'
import { QUICK_PRODUCTS } from '@/utils/quickProducts'
import { getProductEmoji } from '@/utils/productEmoji'
import { getTodayString } from '@/utils/restock'
import { registerProducts } from '@/utils/registerProducts'
import { cardClass, choiceClass, inputClass, wideWidth } from '@/utils/ui'
import { parsePrice, priceProblem } from '@/utils/money'
import { DATE_MIN, DAYS_MAX, NAME_MAX, QUANTITY_MAX, productProblem, purchaseDateQuantityProblem } from '@/utils/inputRules'
import PriceInput from '@/components/PriceInput'
import FieldLabel from '@/components/FieldLabel'
import TopNav from '@/components/TopNav'
import Wave from '@/components/Wave'
import PurchaseImport from '@/components/PurchaseImport'
import type { ParsedPurchase } from '@/utils/purchaseImport/parseText'
import type { ReadResult } from '@/utils/purchaseImport/readImage'
import {
  correctName,
  findSimilarProduct,
  guessProduct,
  type ExistingProduct,
} from '@/utils/purchaseImport/guessProduct'
import { friendlyError } from '@/utils/errors'

// 여러 개 한 번에 등록
// - 품목을 여러 줄로 넣고, 체크한 줄만 데이터베이스 함수 register_products 한 번으로 저장한다.
// - 하나라도 실패하면 아무것도 저장되지 않는다.
// - 구매 내역(영수증·주문 캡처·붙여넣기)으로 목록을 미리 채울 수 있다. 이미 등록된 물건과 이름이 비슷하면
//   "기존 물건에 샀어요 기록 추가"와 "새 물건으로 등록" 중 고른다.

type Row = {
  key: number // 화면에서 줄을 구분하는 번호 (저장하지 않음)
  checked: boolean
  name: string
  category: string
  expectedDays: number
  quantity: number
  purchasedAt: string
  priceText: string // 낸 돈 (선택, 입력 칸 글자 그대로)
  match: ExistingProduct | null // 이름이 비슷한 기존 물건 (구매 내역으로 채운 줄만)
  useExisting: boolean // true면 새 물건 대신 match에 구매 기록만 추가
  sourceImage: string | null // 사진에서 이 품목을 읽은 줄의 원본 조각 (브라우저 메모리에만, 저장 안 함)
}

const MAX_ROWS = 50 // 데이터베이스 함수의 한 번 저장 한도와 같음

// 줄 하나의 칸 배치
// - 휴대폰: 칸이 위아래로 하나씩
// - 태블릿·좁은 노트북(md, 768px~): 2열 (이름 | 분류, 사용 기간·개수 | 산 날짜·낸 돈). 9칸을 한 줄에 넣으면 이름 칸이 너무 좁아짐
// - 넓은 노트북(xl, 1280px~): 한 줄에 체크 | 아이콘 | 이름 | 분류 | 사용 기간 | 개수 | 산 날짜 | 낸 돈 | 삭제
const TABLE_COLS =
  'xl:grid-cols-[auto_2.5rem_minmax(0,1fr)_7.5rem_6.5rem_5.5rem_9.5rem_8.5rem_auto] xl:items-center xl:gap-3'
const ROW_GRID = `md:grid md:grid-cols-2 md:gap-3 ${TABLE_COLS}`

// 저장 전 줄 확인. 문제가 있으면 안내 문구, 없으면 null
function rowProblem(row: Row) {
  const purchasePrb = purchaseDateQuantityProblem(row.purchasedAt, row.quantity)
  if (purchasePrb) return purchasePrb
  const pricePrb = priceProblem(parsePrice(row.priceText))
  if (pricePrb) return pricePrb
  if (row.match && row.useExisting) return null // 기존 물건에 기록만 추가하면 이름·사용 기간은 안 씀
  return productProblem({ name: row.name, expectedDays: row.expectedDays })
}

export default function BulkRegisterPage() {
  const router = useRouter()
  const nextKey = useRef(0)
  const [rows, setRows] = useState<Row[]>([])
  const [picked, setPicked] = useState<string[]>([]) // 고른 "자주 사는 물건" 칩 이름
  const [saving, setSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [errorKey, setErrorKey] = useState<number | null>(null) // 문제가 있는 줄
  const [existing, setExisting] = useState<ExistingProduct[]>([]) // 이미 등록된 물건 (예시 물건 제외)

  useEffect(() => {
    createClient()
      .from('products')
      .select('id, name')
      .eq('is_sample', false)
      .then(({ data }) => setExisting(data ?? []))
  }, [])

  const makeRow = (fields: Partial<Row> = {}): Row => ({
    key: nextKey.current++,
    checked: true,
    name: '',
    category: CATEGORIES[0].name,
    expectedDays: 30,
    quantity: 1,
    purchasedAt: getTodayString(),
    priceText: '',
    match: null,
    useExisting: false,
    sourceImage: null,
    ...fields,
  })

  const addRows = (newRows: Row[]) => {
    setErrorMessage('')
    setErrorKey(null)
    setRows((prev) => [...prev, ...newRows.slice(0, MAX_ROWS - prev.length)])
  }

  // 구매 내역에서 읽은 품목을 줄로 넣음. 분류·사용 기간은 이름으로 짐작하고, 비슷한 기존 물건이 있으면 연결
  const handleParsed = (result: ParsedPurchase, cropLine?: ReadResult['cropLine']) => {
    const room = MAX_ROWS - rows.length
    const existingNames = existing.map((p) => p.name)
    const newRows = result.items.slice(0, room).map((item) => {
      const name = correctName(item.name, existingNames) // 띄어쓰기·비슷한 글자 오타 고치기
      const guess = guessProduct(name)
      const match = findSimilarProduct(name, existing)
      return makeRow({
        name,
        quantity: item.quantity,
        category: item.category ?? guess.category, // AI로 읽었으면 AI 추천, 아니면 이름으로 짐작
        expectedDays: item.days ?? guess.days,
        purchasedAt: result.date ?? getTodayString(),
        priceText: item.price === null ? '' : item.price.toLocaleString('ko-KR'),
        match,
        useExisting: match !== null,
        sourceImage: cropLine?.(item.lineIndex) ?? null,
      })
    })
    addRows(newRows)
    return newRows.length
  }

  const togglePicked = (name: string) =>
    setPicked((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]))

  const addPicked = () => {
    addRows(
      QUICK_PRODUCTS.filter((q) => picked.includes(q.name)).map((q) =>
        makeRow({ name: q.name, category: q.category, expectedDays: q.days })
      )
    )
    setPicked([])
  }

  const updateRow = (key: number, fields: Partial<Row>) => {
    if (key === errorKey) {
      setErrorKey(null)
      setErrorMessage('')
    }
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...fields } : r)))
  }

  const removeRow = (key: number) => setRows((prev) => prev.filter((r) => r.key !== key))

  const checkedRows = rows.filter((r) => r.checked)
  const allChecked = rows.length > 0 && checkedRows.length === rows.length

  const toggleAll = () => setRows((prev) => prev.map((r) => ({ ...r, checked: !allChecked })))

  const handleSave = async () => {
    setErrorMessage('')
    setErrorKey(null)

    if (checkedRows.length === 0) {
      setErrorMessage('저장할 줄을 체크해 주세요.')
      return
    }
    for (const row of checkedRows) {
      const problem = rowProblem(row)
      if (problem) {
        setErrorMessage(`${rows.indexOf(row) + 1}번째 줄: ${problem}`)
        setErrorKey(row.key)
        return
      }
    }

    setSaving(true)
    const supabase = createClient()

    const { data: userData } = await supabase.auth.getUser()
    if (!userData.user) {
      setErrorMessage('로그인 정보를 확인할 수 없어요. 다시 로그인해 주세요.')
      setSaving(false)
      return
    }

    const { ids, error } = await registerProducts(
      supabase,
      checkedRows.map((r) =>
        r.match && r.useExisting
          ? {
              product_id: r.match.id,
              quantity: r.quantity,
              purchased_at: r.purchasedAt,
              price: parsePrice(r.priceText),
            }
          : {
              name: r.name.trim(),
              category: r.category,
              expected_days: r.expectedDays,
              quantity: r.quantity,
              purchased_at: r.purchasedAt,
              price: parsePrice(r.priceText),
            }
      )
    )

    if (error) {
      setErrorMessage(
        friendlyError('저장하지 못했어요. 아무것도 저장되지 않았어요.', error)
      )
      setSaving(false)
      return
    }

    // 대시보드에서 "N개를 저장했어요"를 보여줌
    router.push(`/dashboard?saved=${ids.length}`)
  }

  return (
    <div className="min-h-screen pb-32">
      {/* 휴대폰: [←] 제목 */}
      <header className="mx-auto flex max-w-xl items-center gap-3 px-5 pt-6 md:hidden">
        <Link
          href="/products/new"
          aria-label="물건 등록으로 돌아가기"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-ink/10 bg-white text-lg"
        >
          ←
        </Link>
        <h1 className="text-xl font-bold">여러 개 한 번에 등록</h1>
      </header>

      {/* 넓은 화면: 청록 헤더 + 위쪽 메뉴 + 가운데 제목 */}
      <div className="hidden md:block">
        <header className="bg-tide text-white">
          <TopNav current="new" wide />
          <div className={`mx-auto px-5 pb-3 pt-10 text-center ${wideWidth}`}>
            <h1 className="text-3xl font-bold">여러 개 한 번에 등록</h1>
            <p className="mt-2 text-white/80">
              체크한 품목만 한 번에 저장해요. 하나라도 실패하면 아무것도 저장되지 않아요.
            </p>
          </div>
        </header>
        <Wave />
      </div>

      <main className={`mx-auto mt-6 flex flex-col gap-4 px-5 md:mt-2 ${wideWidth}`}>
        <p className="text-sm text-ink/60 md:hidden">
          체크한 품목만 한 번에 저장해요. 하나라도 실패하면 아무것도 저장되지 않아요.
        </p>

        <PurchaseImport onParsed={handleParsed} />

        {/* 자주 사는 물건 여러 개 골라 넣기 */}
        <section className={`${cardClass} flex flex-col gap-3`}>
          <FieldLabel label="자주 사는 물건" hint="여러 개 골라 목록에 한꺼번에 넣어요" />
          <div className="flex flex-wrap gap-2">
            {QUICK_PRODUCTS.map((q) => {
              const selected = picked.includes(q.name)
              return (
                <button
                  key={q.name}
                  type="button"
                  onClick={() => togglePicked(q.name)}
                  aria-pressed={selected}
                  className={`rounded-full px-4 py-2 text-sm ${choiceClass(selected)}`}
                >
                  {selected && '✓ '}
                  {getProductEmoji(q.name, q.category)} {q.name}
                </button>
              )
            })}
          </div>
          <button
            type="button"
            onClick={addPicked}
            disabled={picked.length === 0 || rows.length >= MAX_ROWS}
            className="self-start rounded-full bg-ink px-5 py-2 text-sm font-medium text-white disabled:opacity-40"
          >
            {picked.length > 0 ? `고른 ${picked.length}개 목록에 넣기` : '목록에 넣기'}
          </button>
        </section>

        {/* 품목 목록 */}
        <section className={`${cardClass} flex flex-col gap-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-lg font-bold">품목 {rows.length}개</span>
              <span className="text-sm text-ink/50">체크한 {checkedRows.length}개를 저장해요</span>
            </h2>
            {rows.length > 0 && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={allChecked}
                  onChange={toggleAll}
                  className="h-4 w-4 accent-tide"
                />
                모두 선택
              </label>
            )}
          </div>

          {rows.length === 0 ? (
            <p className="rounded-lg border border-dashed border-ink/15 px-4 py-8 text-center text-sm text-ink/60">
              위에서 칩을 고르거나 [+ 줄 추가]를 눌러 품목을 넣어 주세요.
            </p>
          ) : (
            <>
              {/* 넓은 노트북(xl, 1280px~) 열 제목 */}
              <div
                className={`hidden border border-transparent px-3 text-sm text-ink/50 xl:grid ${TABLE_COLS}`}
                aria-hidden="true"
              >
                <span className="w-5" />
                <span />
                <span>이름</span>
                <span>분류</span>
                <span>사용 기간</span>
                <span>개수</span>
                <span>산 날짜</span>
                <span>낸 돈 (선택)</span>
                <span className="w-10" />
              </div>

              <ul className="flex flex-col gap-2">
                {rows.map((row, i) => (
                  <li
                    key={row.key}
                    className={`rounded-lg border p-3 ${
                      row.key === errorKey ? 'border-out' : 'border-ink/10'
                    } ${row.checked ? '' : 'bg-mist/60'}`}
                  >
                    <div className={`flex flex-col gap-3 ${ROW_GRID}`}>
                      {/* 휴대폰·태블릿: 체크·아이콘·번호·삭제가 한 줄, 노트북: 각자 칸 */}
                      <div className="flex items-center gap-3 md:col-span-2 xl:contents">
                        <input
                          type="checkbox"
                          checked={row.checked}
                          onChange={(e) => updateRow(row.key, { checked: e.target.checked })}
                          aria-label={`${i + 1}번째 줄 저장하기`}
                          className="h-5 w-5 accent-tide"
                        />
                        <span
                          className={`flex h-10 w-10 items-center justify-center rounded-lg bg-mist text-xl ${
                            row.checked ? '' : 'opacity-50'
                          }`}
                          aria-hidden="true"
                        >
                          {getProductEmoji(row.name, row.category)}
                        </span>
                        <span className="flex-1 text-sm text-ink/50 xl:hidden">{i + 1}번째</span>
                        <button
                          type="button"
                          onClick={() => removeRow(row.key)}
                          aria-label={`${i + 1}번째 줄 삭제`}
                          className="rounded-full px-3 py-1 text-sm text-ink/50 hover:bg-out/10 hover:text-out xl:order-last"
                        >
                          삭제
                        </button>
                      </div>

                      <label className="flex flex-col gap-1">
                        <span className="text-sm text-ink/60 xl:sr-only">이름</span>
                        <input
                          className={inputClass}
                          placeholder="예: 휴지 30롤"
                          maxLength={NAME_MAX}
                          value={row.name}
                          disabled={row.useExisting}
                          onChange={(e) => updateRow(row.key, { name: e.target.value })}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="text-sm text-ink/60 xl:sr-only">분류</span>
                        <select
                          className={inputClass}
                          value={row.category}
                          disabled={row.useExisting}
                          onChange={(e) => updateRow(row.key, { category: e.target.value })}
                        >
                          {CATEGORIES.map((c) => (
                            <option key={c.name} value={c.name}>
                              {c.emoji} {c.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      {/* 휴대폰·태블릿: 사용 기간과 개수를 나란히, 노트북: 각자 칸 */}
                      <div className="flex gap-3 xl:contents">
                        <label className="flex flex-1 flex-col gap-1">
                          <span className="text-sm text-ink/60 xl:sr-only">사용 기간 (일)</span>
                          <span className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={1}
                              max={DAYS_MAX}
                              className={`${inputClass} min-w-0`}
                              value={String(row.expectedDays)}
                              disabled={row.useExisting}
                              onChange={(e) =>
                                updateRow(row.key, { expectedDays: Number(e.target.value) })
                              }
                            />
                            <span className="text-sm text-ink/60">일</span>
                          </span>
                        </label>
                        <label className="flex flex-1 flex-col gap-1">
                          <span className="text-sm text-ink/60 xl:sr-only">개수</span>
                          <span className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={1}
                              max={QUANTITY_MAX}
                              className={`${inputClass} min-w-0`}
                              value={String(row.quantity)}
                              onChange={(e) =>
                                updateRow(row.key, { quantity: Number(e.target.value) })
                              }
                            />
                            <span className="text-sm text-ink/60">개</span>
                          </span>
                        </label>
                      </div>

                      {/* 휴대폰: 산 날짜 아래 낸 돈, 태블릿: 나란히, 넓은 노트북: 각자 칸 */}
                      <div className="flex flex-col gap-3 md:flex-row xl:contents">
                        <label className="flex flex-col gap-1 md:flex-1">
                          <span className="text-sm text-ink/60 xl:sr-only">산 날짜</span>
                          <input
                            type="date"
                            min={DATE_MIN}
                            max={getTodayString()}
                            className={inputClass}
                            value={row.purchasedAt}
                            onChange={(e) => updateRow(row.key, { purchasedAt: e.target.value })}
                          />
                        </label>
                        <div className="flex flex-col gap-1 md:flex-1">
                          <span className="text-sm text-ink/60 xl:sr-only">낸 돈 (선택)</span>
                          <PriceInput
                            value={row.priceText}
                            onChange={(v) => updateRow(row.key, { priceText: v })}
                            ariaLabel={`${i + 1}번째 줄 낸 돈(원)`}
                          />
                        </div>
                      </div>
                    </div>

                    {/* 사진에서 읽은 줄의 원본 조각: 읽은 이름과 비교해 오타를 찾기 쉽게 */}
                    {row.sourceImage && (
                      <div className="mt-3 flex flex-col gap-1 md:flex-row md:items-center md:gap-3">
                        <span className="shrink-0 text-sm text-ink/50">사진 원본</span>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={row.sourceImage}
                          alt={`${i + 1}번째 줄을 읽은 사진 부분`}
                          className="max-h-12 max-w-full self-start rounded border border-ink/10 bg-white object-contain"
                        />
                      </div>
                    )}

                    {row.match && (
                      <div className="mt-3 flex flex-col gap-2 rounded-lg border border-tide/30 bg-tide/5 p-3 text-sm md:flex-row md:items-center md:justify-between">
                        <span>
                          이미 등록된 <strong>‘{row.match.name}’</strong> 물건과 이름이 비슷해요.
                        </span>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => updateRow(row.key, { useExisting: true })}
                            aria-pressed={row.useExisting}
                            className={`rounded-full px-3 py-1.5 ${choiceClass(row.useExisting)}`}
                          >
                            기존 물건에 샀어요 기록 추가
                          </button>
                          <button
                            type="button"
                            onClick={() => updateRow(row.key, { useExisting: false })}
                            aria-pressed={!row.useExisting}
                            className={`rounded-full px-3 py-1.5 ${choiceClass(!row.useExisting)}`}
                          >
                            새 물건으로 등록
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}

          <button
            type="button"
            onClick={() => addRows([makeRow()])}
            disabled={rows.length >= MAX_ROWS}
            className="self-start rounded-full border border-ink/15 bg-white px-4 py-2 text-sm hover:border-ink/30 disabled:opacity-40"
          >
            + 줄 추가
          </button>
          {rows.length >= MAX_ROWS && (
            <span className="text-sm text-ink/50">한 번에 {MAX_ROWS}개까지 넣을 수 있어요.</span>
          )}
        </section>

        {errorMessage && (
          <p className="rounded-lg border border-out/30 bg-out/10 px-4 py-3 text-sm text-out">
            {errorMessage}
          </p>
        )}
      </main>

      {/* 아래 고정 저장 버튼: 휴대폰은 꽉 차게, 넓은 화면은 오른쪽 */}
      <div className="fixed inset-x-0 bottom-0 border-t border-ink/10 bg-mist/90 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className={`mx-auto flex items-center justify-end gap-4 ${wideWidth}`}>
          <span className="hidden text-sm text-ink/60 md:inline">
            체크한 {checkedRows.length}개를 저장해요
          </span>
          <button
            onClick={handleSave}
            disabled={saving || checkedRows.length === 0}
            className="w-full rounded-full bg-ink py-4 font-semibold text-white disabled:opacity-50 md:w-auto md:px-12 md:py-3"
          >
            {saving ? '저장하는 중...' : `${checkedRows.length}개 저장하기`}
          </button>
        </div>
      </div>
    </div>
  )
}
