'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase'
import { getSchedule, getTodayString, type ProductWithPurchases } from '@/utils/restock'
import { getProductEmoji } from '@/utils/productEmoji'
import { getPhotoUrls } from '@/utils/productPhoto'
import { registerProducts } from '@/utils/registerProducts'
import { parsePrice, priceProblem } from '@/utils/money'
import { badgeStyle, dDayText, type Schedule } from '@/utils/dday'
import { cardClass, pageWidth } from '@/utils/ui'
import { BUNDLE_DAYS, isBundleCandidate, storeName } from '@/utils/bundle'
import TopNav from '@/components/TopNav'
import Wave from '@/components/Wave'
import ProductThumb from '@/components/ProductThumb'
import PriceInput from '@/components/PriceInput'
import PriceHint from '@/components/PriceHint'
import { ProductCardSkeleton } from '@/components/LoadingSkeleton'
import { friendlyError } from '@/utils/errors'

// 장보기 목록
// - "곧 사야 해요" 물건을 체크리스트로 보여주고, 여유 있는 물건도 [+ 담기]로 넣을 수 있다.
// - 체크한 물건은 [체크한 N개 샀어요] 한 번으로 구매 기록을 남긴다 (register_products, 하나라도 실패하면 전부 취소).
// - 체크 상태·담은 물건·개수·낸 돈은 이 기기의 브라우저에만 저장한다 (마트에서 화면을 껐다 켜도 남게).

type Row = { product: ProductWithPurchases; schedule: Schedule; photoUrl: string | null }
type Entry = { checked: boolean; quantity: number; priceText: string }
type SavedList = { added: string[]; entries: Record<string, Entry> }

const EMPTY_ENTRY: Entry = { checked: false, quantity: 1, priceText: '' }
const storageKey = (userId: string) => `refillme-shopping-${userId}`

// 브라우저 저장소는 막혀 있을 수 있어서 실패해도 화면은 그대로 동작하게 한다
function loadSaved(userId: string): SavedList {
  try {
    const raw = localStorage.getItem(storageKey(userId))
    if (raw) {
      const parsed = JSON.parse(raw) as SavedList
      return { added: parsed.added ?? [], entries: parsed.entries ?? {} }
    }
  } catch {
    // 무시
  }
  return { added: [], entries: {} }
}

function storeSaved(userId: string, saved: SavedList) {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(saved))
  } catch {
    // 무시
  }
}

export default function ShoppingPage() {
  const router = useRouter()
  const [userId, setUserId] = useState<string | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [saved, setSaved] = useState<SavedList>({ added: [], entries: {} })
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
    setUserId(userData.user.id)

    const { data, error } = await supabase
      .from('products')
      .select(
        'id, name, category, icon, image_path, purchase_url, expected_days, remind_before_days, snoozed_until, ran_out_at, purchases(purchased_at, quantity, price, created_at)'
      )
    if (error) {
      setErrorMessage(friendlyError('물건 목록을 불러오지 못했어요.', error))
      setLoading(false)
      return
    }

    const products = (data ?? []) as ProductWithPurchases[]
    const photoUrls = await getPhotoUrls(
      supabase,
      products.flatMap((p) => (p.image_path ? [p.image_path] : []))
    )
    const result: Row[] = []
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
    load()
  }, [load])

  // 로그인한 사람이 정해지면 이 기기에 저장해 둔 목록을 불러옴
  useEffect(() => {
    if (userId) setSaved(loadSaved(userId))
  }, [userId])

  const updateSaved = (next: SavedList) => {
    setSaved(next)
    if (userId) storeSaved(userId, next)
  }

  const entryOf = (id: string) => saved.entries[id] ?? EMPTY_ENTRY
  const setEntry = (id: string, fields: Partial<Entry>) => {
    setErrorMessage('')
    updateSaved({ ...saved, entries: { ...saved.entries, [id]: { ...entryOf(id), ...fields } } })
  }

  // 목록: 곧 사야 하는 물건 + 직접 담은 물건 / 나머지는 [+ 담기] 후보
  const listRows = rows.filter((r) => r.schedule.isDue || saved.added.includes(r.product.id))
  const otherRows = rows.filter((r) => !r.schedule.isDue && !saved.added.includes(r.product.id))
  const bundleRows = otherRows.filter((r) => isBundleCandidate(r.schedule)) // 2주 안에 다 쓸 물건
  const restRows = otherRows.filter((r) => !isBundleCandidate(r.schedule))

  // 살 물건을 구매처별로 묶음 (물건이 많은 곳부터, 구매처 없는 물건은 맨 뒤)
  const NO_STORE = '구매처 링크 없음'
  const groups = new Map<string, Row[]>()
  for (const row of listRows) {
    const key = storeName(row.product.purchase_url) ?? NO_STORE
    groups.set(key, [...(groups.get(key) ?? []), row])
  }
  const groupList = [...groups.entries()].sort(
    ([a, ra], [b, rb]) => Number(a === NO_STORE) - Number(b === NO_STORE) || rb.length - ra.length
  )
  const showGroupTitles = groupList.length > 1 || (groupList.length === 1 && groupList[0][0] !== NO_STORE)
  const checkedRows = listRows.filter((r) => entryOf(r.product.id).checked)

  const addToList = (id: string) => updateSaved({ ...saved, added: [...saved.added, id] })
  const removeFromList = (id: string) => {
    const entries = { ...saved.entries }
    delete entries[id]
    updateSaved({ added: saved.added.filter((a) => a !== id), entries })
  }

  // [목록 복사]: 아직 안 산 물건 이름을 글자로 복사
  const handleCopy = async () => {
    const names = listRows.filter((r) => !entryOf(r.product.id).checked).map((r) => r.product.name)
    if (names.length === 0) {
      setMessage('복사할 물건이 없어요. 모두 체크했어요.')
      return
    }
    const text = ['🛒 장보기 목록', ...names.map((n) => `- ${n}`)].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setMessage(`${names.length}개를 복사했어요. 메시지 앱에 붙여넣어 보세요.`)
    } catch {
      setErrorMessage('복사하지 못했어요. 이 브라우저에서는 복사가 막혀 있을 수 있어요.')
    }
  }

  // [체크한 N개 샀어요]: 오늘 날짜로 구매 기록을 한 번에 저장
  const handleSave = async () => {
    setMessage('')
    setErrorMessage('')
    if (checkedRows.length === 0) return

    for (const row of checkedRows) {
      const entry = entryOf(row.product.id)
      if (!Number.isInteger(entry.quantity) || entry.quantity < 1 || entry.quantity > 99) {
        setErrorMessage(`‘${row.product.name}’: 개수는 1~99로 넣어 주세요.`)
        return
      }
      const problem = priceProblem(parsePrice(entry.priceText))
      if (problem) {
        setErrorMessage(`‘${row.product.name}’: ${problem}`)
        return
      }
    }

    setSaving(true)
    const today = getTodayString()
    const { error } = await registerProducts(
      createClient(),
      checkedRows.map((row) => {
        const entry = entryOf(row.product.id)
        return {
          product_id: row.product.id,
          quantity: entry.quantity,
          purchased_at: today,
          price: parsePrice(entry.priceText),
        }
      })
    )
    if (error) {
      setErrorMessage(friendlyError('기록하지 못했어요. 아무것도 저장되지 않았어요.', error))
      setSaving(false)
      return
    }

    // 산 물건은 목록에서 정리
    const doneIds = checkedRows.map((r) => r.product.id)
    const entries = { ...saved.entries }
    for (const id of doneIds) delete entries[id]
    updateSaved({ added: saved.added.filter((a) => !doneIds.includes(a)), entries })
    setMessage(`${doneIds.length}개를 샀어요로 기록했어요. 다음 구매일이 새로 계산됐어요.`)
    await load()
    setSaving(false)
  }

  return (
    <div className="min-h-screen pb-32">
      <header className="bg-tide text-white">
        <TopNav current="shopping" />
        <div className={`mx-auto px-5 pb-3 pt-6 md:pt-12 md:text-center ${pageWidth}`}>
          <h1 className="text-2xl font-bold leading-snug md:text-3xl">장보기 목록</h1>
          <p className="mt-1 text-white/80 md:mt-2">
            {loading ? '불러오는 중...' : `살 물건 ${listRows.length}개`}
          </p>
        </div>
      </header>
      <Wave />

      <main className={`mx-auto flex flex-col gap-4 px-5 ${pageWidth}`}>
        {message && (
          <p className="rounded-lg border border-plenty/30 bg-plenty/10 px-4 py-3 text-sm text-plenty">{message}</p>
        )}
        {errorMessage && (
          <p className="rounded-lg border border-out/30 bg-out/10 px-4 py-3 text-sm text-out">{errorMessage}</p>
        )}

        {loading ? (
          <div className="flex flex-col gap-3" aria-busy="true">
            <p className="sr-only" role="status">
              불러오는 중...
            </p>
            <ProductCardSkeleton />
            <ProductCardSkeleton />
          </div>
        ) : (
          <>
            <section className={`${cardClass} flex flex-col gap-3`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-lg font-bold">살 물건</span>
                  <span className="text-sm text-ink/50">산 것을 체크하고 아래 버튼을 눌러요</span>
                </h2>
                {listRows.length > 0 && (
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="rounded-full border border-ink/15 bg-white px-4 py-2 text-sm hover:border-ink/30"
                  >
                    📋 목록 복사
                  </button>
                )}
              </div>

              {listRows.length === 0 ? (
                <p className="rounded-lg border border-dashed border-ink/15 px-4 py-8 text-center text-ink/60">
                  지금 살 물건이 없어요. 필요한 물건은 아래에서 담아 주세요.
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  {groupList.map(([store, groupRows]) => (
                    <div key={store}>
                      {showGroupTitles && (
                        <h3 className="border-b border-ink/10 pb-2 text-sm font-semibold text-ink/60">
                          {store === NO_STORE ? store : `🏬 ${store}`} · {groupRows.length}개
                          {store !== NO_STORE && groupRows.length > 1 && (
                            <span className="font-normal text-ink/50"> · 한 번에 주문하면 배송도 한 번에</span>
                          )}
                        </h3>
                      )}
                      <ul className="flex flex-col">
                        {groupRows.map((row) => (
                          <ShoppingItem
                            key={row.product.id}
                            row={row}
                            entry={entryOf(row.product.id)}
                            added={!row.schedule.isDue}
                            onChange={(fields) => setEntry(row.product.id, fields)}
                            onRemove={() => removeFromList(row.product.id)}
                          />
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {bundleRows.length > 0 && (
              <section className={`${cardClass} flex flex-col gap-3`}>
                <h2 className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-lg font-bold">같이 사 두면 좋은 물건</span>
                  <span className="text-sm text-ink/50">{BUNDLE_DAYS}일 안에 다 쓸 것 같아요</span>
                </h2>
                <div className="flex flex-wrap gap-2">
                  {bundleRows.map(({ product, schedule }) => {
                    const store = storeName(product.purchase_url)
                    return (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => addToList(product.id)}
                        className="rounded-full border border-tide/40 bg-tide/5 px-4 py-2 text-sm hover:border-tide"
                      >
                        + {product.icon ?? getProductEmoji(product.name, product.category)} {product.name}
                        <span className="ml-1 text-ink/50">
                          {dDayText(schedule.daysLeft)}
                          {store && ` · ${store}`}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </section>
            )}

            {restRows.length > 0 && (
              <section className={`${cardClass} flex flex-col gap-3`}>
                <h2 className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-lg font-bold">다른 물건도 담기</span>
                  <span className="text-sm text-ink/50">아직 여유 있는 물건이에요</span>
                </h2>
                <div className="flex flex-wrap gap-2">
                  {restRows.map(({ product, schedule }) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => addToList(product.id)}
                      className="rounded-full border border-ink/15 bg-white px-4 py-2 text-sm hover:border-ink/30"
                    >
                      + {product.icon ?? getProductEmoji(product.name, product.category)} {product.name}
                      <span className="ml-1 text-ink/50">{dDayText(schedule.daysLeft)}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {rows.length === 0 && (
              <p className="text-center text-sm text-ink/60">
                아직 등록한 물건이 없어요.{' '}
                <Link href="/products/new" className="font-semibold text-tide underline underline-offset-2">
                  물건 등록하기
                </Link>
              </p>
            )}
          </>
        )}
      </main>

      {/* 아래 고정 버튼: 휴대폰은 꽉 차게, 넓은 화면은 오른쪽 */}
      <div className="fixed inset-x-0 bottom-0 border-t border-ink/10 bg-mist/90 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className={`mx-auto flex items-center justify-end gap-4 ${pageWidth}`}>
          <button
            onClick={handleSave}
            disabled={saving || checkedRows.length === 0}
            className="w-full rounded-full bg-ink py-4 font-semibold text-white disabled:opacity-50 md:w-auto md:px-12 md:py-3"
          >
            {saving
              ? '기록하는 중...'
              : checkedRows.length > 0
                ? `체크한 ${checkedRows.length}개 샀어요`
                : '산 물건을 체크해 주세요'}
          </button>
        </div>
      </div>
    </div>
  )
}

// 장보기 목록 한 줄: 체크, 사진·아이콘, 이름, D-day, 구매처. 체크하면 개수·낸 돈 칸이 나온다
function ShoppingItem({
  row,
  entry,
  added,
  onChange,
  onRemove,
}: {
  row: Row
  entry: Entry
  added: boolean // 직접 담은 물건이면 [빼기]를 보여줌
  onChange: (fields: Partial<Entry>) => void
  onRemove: () => void
}) {
  const { product, schedule, photoUrl } = row
  return (
    <li className="flex flex-col gap-3 border-b border-ink/10 py-3 last:border-b-0">
      <div className="flex items-center gap-3">
        <input
          type="checkbox"
          checked={entry.checked}
          onChange={(e) => onChange({ checked: e.target.checked })}
          aria-label={`${product.name} 샀어요`}
          className="h-6 w-6 shrink-0 accent-tide"
        />
        <ProductThumb
          photoUrl={photoUrl}
          emoji={product.icon ?? getProductEmoji(product.name, product.category)}
          className={`h-11 w-11 shrink-0 rounded-lg bg-mist text-xl ${entry.checked ? 'opacity-50' : ''}`}
        />
        <div className="min-w-0 flex-1">
          <p className={`truncate font-semibold ${entry.checked ? 'text-ink/40 line-through' : ''}`}>
            {product.name}
          </p>
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink/60">
            {product.category}
            {product.purchase_url && (
              <a
                href={product.purchase_url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-tide underline-offset-2 hover:underline"
              >
                🛒 구매처 열기
              </a>
            )}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${badgeStyle(schedule)}`}>
          {schedule.ranOut ? '다 씀' : dDayText(schedule.daysLeft)}
        </span>
        {added && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`${product.name} 목록에서 빼기`}
            className="shrink-0 rounded-full px-2 py-1 text-sm text-ink/50 hover:bg-mist hover:text-ink"
          >
            빼기
          </button>
        )}
      </div>

      {entry.checked && (
        <div className="ml-9 flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-sm text-ink/60">개수</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChange({ quantity: Math.max(1, entry.quantity - 1) })}
                aria-label="개수 줄이기"
                className="h-9 w-9 rounded-full border border-ink/15 bg-white hover:border-ink/30"
              >
                −
              </button>
              <span className="w-6 text-center font-bold">{entry.quantity}</span>
              <button
                type="button"
                onClick={() => onChange({ quantity: Math.min(99, entry.quantity + 1) })}
                aria-label="개수 늘리기"
                className="h-9 w-9 rounded-full border border-ink/15 bg-white hover:border-ink/30"
              >
                +
              </button>
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-sm text-ink/60">낸 돈 (선택)</span>
            <PriceInput
              value={entry.priceText}
              onChange={(v) => onChange({ priceText: v })}
              ariaLabel={`${product.name} 낸 돈(원)`}
              className="w-44"
            />
            <PriceHint purchases={product.purchases} priceText={entry.priceText} quantity={entry.quantity} />
          </div>
        </div>
      )}
    </li>
  )
}
