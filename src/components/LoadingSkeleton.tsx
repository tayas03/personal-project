import Link from 'next/link'
import { cardClass } from '@/utils/ui'
import TopNav from '@/components/TopNav'
import Wave from '@/components/Wave'

// 불러오는 동안 보여주는 회색 자리 표시
// - 진짜 화면과 같은 배치로 그려서, 다 불러온 뒤 화면이 튀지 않게 한다.
// - 움직임 줄이기를 켠 기기에서는 깜빡이지 않는다(motion-safe).

const pulse = 'motion-safe:animate-pulse'

// 회색 막대 (흰 카드 위)
function Bar({ className }: { className: string }) {
  return <span className={`block rounded bg-ink/10 ${pulse} ${className}`} />
}

// 흰색 막대 (청록 헤더 위)
function LightBar({ className }: { className: string }) {
  return <span className={`block rounded bg-white/20 ${pulse} ${className}`} />
}

// 대시보드 물건 카드 자리
export function ProductCardSkeleton() {
  return (
    <div className="flex flex-col rounded-xl border border-ink/10 bg-white p-4" aria-hidden="true">
      <div className="flex items-center gap-3">
        <Bar className="h-12 w-12 shrink-0 rounded-lg" />
        <div className="flex flex-1 flex-col gap-2">
          <Bar className="h-4 w-2/3" />
          <Bar className="h-3 w-1/4" />
        </div>
        <Bar className="h-7 w-12 shrink-0 rounded-full" />
      </div>
      <Bar className="mt-4 h-2 w-full rounded-full" />
      <div className="mt-3 flex justify-between gap-2">
        <Bar className="h-4 w-1/3" />
        <Bar className="h-4 w-1/4" />
      </div>
      <div className="mt-4 flex gap-2">
        <Bar className="h-9 w-20 rounded-full" />
        <Bar className="h-9 w-28 rounded-full" />
      </div>
    </div>
  )
}

// 대시보드 헤더의 큰 문구 자리 (청록 헤더 위)
export function HeadlineSkeleton() {
  return (
    <div className="flex flex-col gap-2 md:items-center" aria-hidden="true">
      <LightBar className="h-8 w-60 md:h-9 md:w-80" />
      <LightBar className="h-4 w-36" />
    </div>
  )
}

// 입력 칸 하나 자리 (라벨 + 칸)
function FieldSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      <Bar className="h-4 w-24" />
      <Bar className="h-11 w-full rounded-lg" />
    </div>
  )
}

// 물건 정보 화면 전체 자리
export function ProductFormSkeleton() {
  return (
    <div className="min-h-screen pb-32" aria-busy="true">
      <p className="sr-only" role="status">
        불러오는 중...
      </p>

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

      {/* 넓은 화면: 청록 헤더 + 가운데 미리보기 자리 */}
      <div className="hidden md:block">
        <header className="bg-tide text-white">
          <TopNav current={null} />
          <div className="mx-auto flex max-w-5xl flex-col items-center gap-3 px-5 pb-3 pt-10" aria-hidden="true">
            <LightBar className="h-16 w-16 rounded-xl" />
            <LightBar className="mt-1 h-4 w-20" />
            <LightBar className="h-9 w-64" />
            <LightBar className="h-4 w-52" />
          </div>
        </header>
        <Wave />
      </div>

      <main className="mx-auto mt-6 flex max-w-xl flex-col gap-4 px-5 md:mt-2 md:max-w-5xl" aria-hidden="true">
        {/* 휴대폰 미리보기 자리 */}
        <div className="flex items-center gap-4 rounded-xl bg-tide p-5 md:hidden">
          <LightBar className="h-16 w-16 shrink-0 rounded-xl" />
          <div className="flex flex-1 flex-col gap-2">
            <LightBar className="h-5 w-2/3" />
            <LightBar className="h-4 w-1/2" />
          </div>
        </div>

        {[0, 1].map((i) => (
          <section key={i} className={`${cardClass} grid gap-5 md:grid-cols-2 md:gap-x-8`}>
            <FieldSkeleton />
            <FieldSkeleton />
            <FieldSkeleton />
            <FieldSkeleton />
          </section>
        ))}
      </main>
    </div>
  )
}
