// 캘린더 구독 주소: /api/calendar/<비밀 토큰>.ics
// 캘린더 앱은 로그인을 못 해서, 사람마다 다른 비밀 토큰으로 그 사람의 물건만 읽는다.
// 데이터베이스 함수 calendar_products(토큰)가 토큰이 맞을 때만 물건과 구매 기록을 돌려준다 (SQL 사본: supabase/sql/calendar.sql).

import { createClient } from '@supabase/supabase-js'
import { buildCalendar } from '@/utils/ics'
import type { ProductWithPurchases } from '@/utils/restock'

export const dynamic = 'force-dynamic' // 매번 최신 기록으로 만든다

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// 한국 시간 기준 오늘 (서버는 다른 시간대일 수 있음)
const todayKST = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10)

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/i, '')
  if (!UUID.test(token)) return new Response('Not found', { status: 404 })

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  })
  const { data, error } = await supabase.rpc('calendar_products', { feed_token: token })
  if (error) return new Response('Calendar is not available', { status: 500 })

  const appUrl = new URL(request.url).origin
  const body = buildCalendar((data ?? []) as ProductWithPurchases[], appUrl, todayKST())
  return new Response(body, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="refillme.ics"',
      'Cache-Control': 'no-store',
    },
  })
}
