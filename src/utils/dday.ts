// D-day 글자와 상태 색 (대시보드, 장보기 목록이 같이 씀)
// 알림 메일(supabase/functions/send-reminders)에도 같은 글자가 있다. 바꾸면 같이 맞춘다.

import type { getSchedule } from '@/utils/restock'

export type Schedule = NonNullable<ReturnType<typeof getSchedule>>

// '2026-12-03' → '12월 3일'. 올해가 아니면 연도도 붙인다 ('2027년 5월 2일')
export function formatMonthDay(dateStr: string) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return y === new Date().getFullYear() ? `${m}월 ${d}일` : `${y}년 ${m}월 ${d}일`
}

export function dDayText(daysLeft: number) {
  if (daysLeft > 0) return `D-${daysLeft}`
  if (daysLeft === 0) return 'D-DAY'
  return `D+${Math.abs(daysLeft)}`
}

export function remainingText(daysLeft: number) {
  if (daysLeft > 0) return `약 ${daysLeft}일분 남았어요`
  if (daysLeft === 0) return '오늘쯤 다 쓸 것 같아요'
  return `예상보다 ${Math.abs(daysLeft)}일 지났어요`
}

// 게이지 색: 넉넉함(초록) → 곧 떨어짐(주황) → 다 씀(빨강)
export function levelColor(schedule: Schedule) {
  if (schedule.daysLeft <= 0) return 'bg-out'
  if (schedule.isDue) return 'bg-soon'
  return 'bg-plenty'
}

// D-day 배지 색
export function badgeStyle(schedule: Schedule) {
  if (schedule.daysLeft <= 0) return 'bg-out text-white'
  if (schedule.isDue) return 'bg-soon text-ink'
  return 'bg-plenty/15 text-plenty'
}
