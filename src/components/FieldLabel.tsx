// 입력 칸 라벨 + 옆에 회색 짧은 설명 (좁으면 다음 줄로 넘어감)
export default function FieldLabel({ label, hint }: { label: string; hint?: string }) {
  return (
    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className="font-semibold">{label}</span>
      {hint && <span className="text-sm text-ink/50">{hint}</span>}
    </span>
  )
}
