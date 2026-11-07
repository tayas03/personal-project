'use client'

import { ICON_CHOICES } from '@/utils/productEmoji'
import { choiceClass } from '@/utils/ui'
import FieldLabel from '@/components/FieldLabel'

// 고르지 않은 아이콘은 테두리 없이 연한 배경, 고른 아이콘은 연한 청록 배경 + 청록 테두리
function iconButtonClass(selected: boolean) {
  return selected ? choiceClass(true) : 'border border-transparent bg-mist hover:border-ink/15'
}

// 아이콘 선택: null = 자동(이름을 보고 고름), 그 외 = 사용자가 고른 아이콘
export default function IconPicker({
  value,
  autoIcon,
  onChange,
}: {
  value: string | null
  autoIcon: string
  onChange: (icon: string | null) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <FieldLabel label="아이콘" hint="사진이 없을 때 보여요 · 자동은 이름을 보고 골라요" />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-pressed={value === null}
          className={`flex h-11 items-center gap-1 rounded-full px-3 text-sm ${iconButtonClass(
            value === null
          )}`}
        >
          <span className="text-lg" aria-hidden="true">{autoIcon}</span>
          자동
        </button>
        {ICON_CHOICES.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => onChange(emoji)}
            aria-label={`아이콘 ${emoji} 고르기`}
            aria-pressed={value === emoji}
            className={`flex h-11 w-11 items-center justify-center rounded-full text-xl ${iconButtonClass(
              value === emoji
            )}`}
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  )
}
