'use client'

import { inputClass } from '@/utils/ui'

// 가격 입력 칸 (선택). 글자로 받아서 저장할 때 parsePrice로 숫자로 바꾼다.
// 휴대폰에서는 숫자 자판이 뜨고, 쉼표나 '원'을 넣어도 괜찮다.
export default function PriceInput({
  value,
  onChange,
  ariaLabel = '낸 돈(원)',
  className = '',
}: {
  value: string
  onChange: (value: string) => void
  ariaLabel?: string
  className?: string
}) {
  return (
    <span className={`flex items-center gap-1.5 ${className}`}>
      <input
        type="text"
        inputMode="numeric"
        aria-label={ariaLabel}
        placeholder="모르면 비워 두세요"
        className={`${inputClass} min-w-0`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <span className="text-sm text-ink/60">원</span>
    </span>
  )
}
