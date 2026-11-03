'use client'

import { ICON_CHOICES } from '@/utils/productEmoji'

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
      <span className="font-semibold">아이콘</span>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onChange(null)}
          className={`flex h-11 items-center gap-1 rounded-full px-3 text-sm ${
            value === null ? 'bg-ink text-white' : 'bg-mist text-ink'
          }`}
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
            className={`flex h-11 w-11 items-center justify-center rounded-full text-xl ${
              value === emoji ? 'bg-ink ring-2 ring-tide' : 'bg-mist'
            }`}
          >
            {emoji}
          </button>
        ))}
      </div>
      <span className="text-sm text-ink/50">
        자동은 물건 이름을 보고 골라요. 마음에 안 들면 직접 골라주세요.
      </span>
    </div>
  )
}