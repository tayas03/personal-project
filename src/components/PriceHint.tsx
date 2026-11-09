import { formatWon, parsePrice } from '@/utils/money'
import { comparePrice, getPriceInfo } from '@/utils/priceStats'
import type { Purchase } from '@/utils/restock'

// 낸 돈 칸 아래 안내: 지난번·가장 쌀 때 1개 가격, 지금 넣은 값과 비교
// 가격을 넣은 지난 기록이 없으면 아무것도 보여주지 않는다
export default function PriceHint({
  purchases,
  priceText,
  quantity,
}: {
  purchases: Purchase[]
  priceText: string
  quantity: number
}) {
  const info = getPriceInfo(purchases)
  if (!info) return null

  const compare = comparePrice(info, parsePrice(priceText), quantity)
  const toneClass =
    compare?.tone === 'cheaper' ? 'text-plenty' : compare?.tone === 'pricier' ? 'text-out' : 'text-ink/60'

  return (
    <p className="text-sm text-ink/50" aria-live="polite">
      지난번 1개 {formatWon(info.lastUnit)}
      {info.count > 1 && ` · 가장 쌀 때 ${formatWon(info.lowestUnit)}`}
      {compare && <span className={`mt-0.5 block font-semibold ${toneClass}`}>{compare.text}</span>}
    </p>
  )
}
