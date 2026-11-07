import { createClient } from 'npm:@supabase/supabase-js@2'

type Purchase = { purchased_at: string; quantity: number }

type Product = {
  id: string
  user_id: string
  name: string
  purchase_url: string | null
  expected_days: number
  remind_before_days: number
  snoozed_until: string | null
  last_notified_at: string | null
  purchases: Purchase[]
}

const DAY_MS = 24 * 60 * 60 * 1000

function toDay(dateStr: string) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / DAY_MS
}

function fromDay(day: number) {
  return new Date(day * DAY_MS).toISOString().slice(0, 10)
}

// 한국 시간 기준 오늘 날짜
function todayKST() {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

// 1개를 며칠 쓰는지 (웹사이트의 restock.ts와 같은 계산)
function getCycleDays(product: Product, sorted: Purchase[]) {
  if (sorted.length < 2) return product.expected_days

  const gaps: number[] = []
  for (let i = 1; i < sorted.length; i++) {
    const gap = toDay(sorted[i].purchased_at) - toDay(sorted[i - 1].purchased_at)
    if (gap > 0) gaps.push(gap / sorted[i - 1].quantity)
  }
  if (gaps.length === 0) return product.expected_days

  const recent = gaps.slice(-3)
  return Math.max(1, Math.round(recent.reduce((s, v) => s + v, 0) / recent.length))
}

function getSchedule(product: Product) {
  const sorted = [...product.purchases].sort((a, b) =>
    a.purchased_at.localeCompare(b.purchased_at)
  )
  const last = sorted[sorted.length - 1]
  if (!last) return null

  const nextDay = toDay(last.purchased_at) + getCycleDays(product, sorted) * last.quantity
  let remindDay = nextDay - product.remind_before_days
  if (product.snoozed_until) {
    remindDay = Math.max(remindDay, toDay(product.snoozed_until))
  }
  return { nextDay, remindDay }
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

Deno.serve(async (req) => {
  // 예약 작업이 보낸 암호가 맞는지 확인 (맞지 않으면 실행하지 않음)
  const cronSecret = Deno.env.get('CRON_SECRET')
  if (!cronSecret || req.headers.get('x-cron-secret') !== cronSecret) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  const resendKey = Deno.env.get('RESEND_API_KEY')
  if (!resendKey) {
    return Response.json({ error: 'RESEND_API_KEY가 설정되지 않았어요.' }, { status: 500 })
  }

  // 모든 사용자의 제품을 읽어야 해서 관리자 권한 키로 접속 (서버 안에서만 사용)
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  )

  const appUrl = Deno.env.get('APP_URL') ?? 'http://localhost:3043'
  const today = todayKST()
  const todayDay = toDay(today)

  const { data: products, error } = await supabase
    .from('products')
    .select(
      'id, user_id, name, purchase_url, expected_days, remind_before_days, snoozed_until, last_notified_at, purchases(purchased_at, quantity)'
    )
    .eq('is_sample', false) // 대시보드에서 넣은 예시 물건은 알리지 않음

  if (error) {
    return Response.json({ error: error.message }, { status: 500 })
  }

  // 사용자별로 알릴 제품 모으기
  const byUser = new Map<string, { product: Product; nextDate: string; daysLeft: number }[]>()

  for (const product of (products ?? []) as Product[]) {
    const schedule = getSchedule(product)
    if (!schedule) continue

    const isDue = todayDay >= schedule.remindDay
    // [샀어요]·[아직 남았어요]를 누를 때까지 매일 보낸다. 오늘 이미 보냈으면 건너뜀 (하루에 두 번 실행돼도 한 번만)
    const alreadyNotified =
      product.last_notified_at !== null && toDay(product.last_notified_at) >= todayDay

    if (!isDue || alreadyNotified) continue

    const items = byUser.get(product.user_id) ?? []
    items.push({
      product,
      nextDate: fromDay(schedule.nextDay),
      daysLeft: schedule.nextDay - todayDay,
    })
    byUser.set(product.user_id, items)
  }

  const results: unknown[] = []

  for (const [userId, items] of byUser) {
    const { data: userData, error: userError } = await supabase.auth.admin.getUserById(userId)
    const email = userData?.user?.email
    if (userError || !email) {
      results.push({ userId, sent: false, reason: '이메일을 찾지 못함' })
      continue
    }

    const listHtml = items
      .map(({ product, nextDate, daysLeft }) => {
        const status =
          daysLeft > 0 ? `${daysLeft}일 남음` : daysLeft === 0 ? '오늘 소진 예상' : `${-daysLeft}일 지남`
        const link = product.purchase_url
          ? ` · <a href="${escapeHtml(product.purchase_url)}">구매처 열기</a>`
          : ''
        return `<li><strong>${escapeHtml(product.name)}</strong> — 다음 구매 예상 ${nextDate} (${status})${link}</li>`
      })
      .join('')

    const html = `
      <p>곧 다시 사야 할 제품이 있어요.</p>
      <ul>${listHtml}</ul>
      <p><a href="${appUrl}/dashboard">RefillMe에서 확인하기</a></p>
    `

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'RefillMe <onboarding@resend.dev>',
        to: [email],
        subject: `[RefillMe] 곧 다시 살 제품 ${items.length}개`,
        html,
      }),
    })

    if (!res.ok) {
      results.push({ email, sent: false, reason: await res.text() })
      continue
    }

    // 보낸 날짜 기록
    await supabase
      .from('products')
      .update({ last_notified_at: today })
      .in('id', items.map((i) => i.product.id))

    results.push({ email, sent: true, count: items.length })
  }

  return Response.json({ today, users: byUser.size, results })
})
