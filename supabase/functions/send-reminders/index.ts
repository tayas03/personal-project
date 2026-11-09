import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

type Purchase = { purchased_at: string; quantity: number }

type Product = {
  id: string
  user_id: string
  household_id: string | null // 값이 있으면 '우리 집과 함께' 쓰는 물건
  name: string
  category: string
  icon: string | null
  purchase_url: string | null
  expected_days: number
  remind_before_days: number
  snoozed_until: string | null
  ran_out_at: string | null // [다 썼어요]를 누른 날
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

// 한국 시간 기준 지금 몇 시인지 (0~23)
function hourKST() {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).getUTCHours()
}

// 알림 시간 기본값과 글자 (웹사이트 src/utils/userSettings.ts와 같음)
const DEFAULT_REMINDER_HOUR = 9

function hourLabel(hour: number) {
  if (hour === 0) return '밤 12시'
  if (hour < 6) return `새벽 ${hour}시`
  if (hour < 12) return `오전 ${hour}시`
  if (hour === 12) return '낮 12시'
  if (hour < 18) return `오후 ${hour - 12}시`
  if (hour < 21) return `저녁 ${hour - 12}시`
  return `밤 ${hour - 12}시`
}

// 같은 날 산 기록은 개수를 더해 하나로 합친다 (웹사이트의 restock.ts와 같음)
function mergeByDate(purchases: Purchase[]) {
  const byDate = new Map<string, number>()
  for (const p of purchases) byDate.set(p.purchased_at, (byDate.get(p.purchased_at) ?? 0) + p.quantity)
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([purchased_at, quantity]) => ({ purchased_at, quantity }))
}

// 다 쓰는 날과 알림 날짜 (웹사이트의 restock.ts와 같은 계산: 재고를 쌓는 방식)
// 1개는 입력한 사용 기간(expected_days)만큼 쓴다. 아직 남아 있을 때 더 사면 남은 기간 뒤에 이어 붙이고,
// 다 쓴 뒤에 사면 그날부터 새로 센다.
function getSchedule(product: Product) {
  const merged = mergeByDate(product.purchases)
  const last = merged[merged.length - 1]
  if (!last) return null

  const cycleDays = Math.max(1, product.expected_days)
  const ranOutDay = product.ran_out_at ? toDay(product.ran_out_at) : null
  let ranOutPassed = false
  let runOutDay = -Infinity
  for (const p of merged) {
    const day = toDay(p.purchased_at)
    // [다 썼어요]를 누른 날 뒤에 산 기록이면 그 전 재고는 그날 다 쓴 것 (웹사이트와 같음)
    if (ranOutDay !== null && !ranOutPassed && day > ranOutDay) {
      runOutDay = ranOutDay
      ranOutPassed = true
    }
    runOutDay = Math.max(runOutDay, day) + cycleDays * p.quantity
  }

  const lastDay = toDay(last.purchased_at)
  const ranOut = ranOutDay !== null && ranOutDay >= lastDay
  if (ranOut) runOutDay = ranOutDay
  const nextDay = runOutDay
  // 다 썼으면 바로, 아니면 마지막으로 산 날부터 남은 기간의 절반이 지나기 전에는 알리지 않음 (웹사이트와 같음)
  let remindDay = ranOut
    ? nextDay
    : Math.max(nextDay - product.remind_before_days, lastDay + Math.ceil((nextDay - lastDay) / 2))
  if (product.snoozed_until) {
    remindDay = Math.max(remindDay, toDay(product.snoozed_until))
  }
  return { nextDay, remindDay, ranOut }
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// ── 알림 메일 모양 ──
// 메일 프로그램은 웹사이트 스타일 파일을 못 읽어서, 표(table)와 글자 안 스타일(style="...")로 만든다.
// 색은 웹사이트 globals.css의 색상 토큰과 같은 값이다.
const COLOR = {
  ink: '#1d2b3a',
  mist: '#eef3f1',
  tide: '#2f7f86',
  soon: '#f2a93b',
  out: '#e2574c',
  gray: '#6b7680',
  line: '#d8dfe3',
}
const FONT = "-apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif"

// 아이콘을 직접 고르지 않은 물건은 분류 아이콘을 쓴다 (웹사이트 categories.ts와 같음)
const CATEGORY_EMOJI: Record<string, string> = {
  생활용품: '🏠',
  화장품: '💄',
  영양제: '💊',
  식품: '🍽️',
  기타: '📦',
}

type MailItem = { product: Product; nextDate: string; daysLeft: number; ranOut: boolean }

// '2026-11-11' → '11월 11일'. 올해(한국 시간)가 아니면 연도도 붙인다 (웹사이트 dday.ts와 같음)
function formatMonthDay(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return y === Number(todayKST().slice(0, 4)) ? `${m}월 ${d}일` : `${y}년 ${m}월 ${d}일`
}

// 대시보드와 같은 글자
function dDayText(daysLeft: number) {
  if (daysLeft > 0) return `D-${daysLeft}`
  if (daysLeft === 0) return 'D-DAY'
  return `D+${Math.abs(daysLeft)}`
}

function remainingText(daysLeft: number) {
  if (daysLeft > 0) return `약 ${daysLeft}일분 남았어요`
  if (daysLeft === 0) return '오늘쯤 다 쓸 것 같아요'
  return `예상보다 ${Math.abs(daysLeft)}일 지났어요`
}

// 구매처 링크는 http/https 주소일 때만 버튼으로 넣는다
const isWebUrl = (url: string | null): url is string => !!url && /^https?:\/\//i.test(url)

function mailButton(href: string, label: string, primary: boolean) {
  const look = primary
    ? `background:${COLOR.ink};color:#ffffff;border:1px solid ${COLOR.ink};`
    : `background:#ffffff;color:${COLOR.ink};border:1px solid ${COLOR.line};`
  return `<a href="${escapeHtml(href)}" style="display:inline-block;margin:0 6px 6px 0;padding:10px 18px;border-radius:999px;font-size:14px;font-weight:600;text-decoration:none;${look}">${label}</a>`
}

function buildEmail(items: MailItem[], appUrl: string, hour: number) {
  const list = [...items].sort((a, b) => a.daysLeft - b.daysLeft) // 급한 것부터
  const firstName = list[0].product.name
  const subject =
    list.length === 1
      ? `[RefillMe] ${firstName}, 곧 다시 살 때예요`
      : `[RefillMe] ${firstName} 외 ${list.length - 1}개, 곧 다시 살 때예요`
  const footerText = `[샀어요]나 [아직 남았어요]를 누르기 전까지 매일 ${hourLabel(hour)}에 알려드려요.`

  const cards = list
    .map(({ product, nextDate, daysLeft, ranOut }) => {
      const over = daysLeft <= 0 || ranOut
      const accent = over ? COLOR.out : COLOR.soon
      const icon = escapeHtml(product.icon ?? CATEGORY_EMOJI[product.category] ?? '📦')
      const buttons =
        (isWebUrl(product.purchase_url) ? mailButton(product.purchase_url, '🛒 구매처 열기', true) : '') +
        mailButton(`${appUrl}/products/${product.id}`, '자세히 보기', !isWebUrl(product.purchase_url))
      return `
        <tr><td style="padding:0 0 12px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid ${accent};border-radius:12px;">
            <tr><td style="padding:16px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
                <td width="48" style="width:48px;height:48px;background:${COLOR.mist};border-radius:10px;text-align:center;font-size:24px;line-height:48px;">${icon}</td>
                <td style="padding-left:12px;">
                  <div style="font-size:16px;font-weight:700;color:${COLOR.ink};">${escapeHtml(product.name)}</div>
                  <div style="font-size:13px;color:${COLOR.gray};">${escapeHtml(product.category)}</div>
                </td>
                <td align="right" style="white-space:nowrap;vertical-align:top;">
                  <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${accent};color:${over ? '#ffffff' : COLOR.ink};font-size:13px;font-weight:700;">${ranOut ? '다 씀' : dDayText(daysLeft)}</span>
                </td>
              </tr></table>
              <p style="margin:12px 0 0;font-size:14px;line-height:1.5;color:${COLOR.ink};">
                <strong>${ranOut ? '다 썼다고 기록했어요' : remainingText(daysLeft)}</strong>
                <span style="color:${COLOR.gray};"> · ${ranOut ? '지금 사야 해요' : `${formatMonthDay(nextDate)}쯤 다시 사기`}</span>
              </p>
              <div style="margin-top:12px;">${buttons}</div>
            </td></tr>
          </table>
        </td></tr>`
    })
    .join('')

  const html = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:${COLOR.mist};">
  <div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(list.map((i) => i.product.name).join(', '))} · ${list[0].ranOut ? '다 썼다고 기록했어요' : remainingText(list[0].daysLeft)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLOR.mist};">
    <tr><td align="center" style="padding:24px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;font-family:${FONT};word-break:keep-all;">
        <tr><td style="background:${COLOR.tide};border-radius:16px;padding:24px;color:#ffffff;">
          <div style="font-size:18px;font-weight:800;letter-spacing:-0.3px;">RefillMe</div>
          <div style="margin-top:16px;font-size:22px;font-weight:700;line-height:1.4;">곧 다시 살 물건이 ${list.length}개 있어요</div>
          <div style="margin-top:4px;font-size:14px;color:#d7ecee;">떨어지기 전에 미리 챙겨 두세요.</div>
        </td></tr>
        <tr><td style="padding:16px 0 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${cards}</table>
        </td></tr>
        <tr><td align="center" style="padding:4px 0 0;">${mailButton(`${appUrl}/dashboard`, 'RefillMe에서 모두 보기', true)}</td></tr>
        <tr><td style="padding:20px 8px 0;font-size:12px;line-height:1.6;color:${COLOR.gray};text-align:center;">
          ${footerText}<br>버튼은 RefillMe 대시보드에 있어요.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`

  // 글자만 보이는 메일 프로그램용
  const text = [
    `곧 다시 살 물건이 ${list.length}개 있어요.`,
    '',
    ...list.map(({ product, nextDate, daysLeft, ranOut }) => {
      const link = isWebUrl(product.purchase_url) ? `\n  구매처: ${product.purchase_url}` : ''
      const status = ranOut
        ? '다 썼다고 기록했어요 · 지금 사야 해요'
        : `${remainingText(daysLeft)} · ${formatMonthDay(nextDate)}쯤 다시 사기`
      return `- ${product.name} (${ranOut ? '다 씀' : dDayText(daysLeft)}): ${status}${link}`
    }),
    '',
    `RefillMe에서 모두 보기: ${appUrl}/dashboard`,
    footerText,
  ].join('\n')

  return { subject, html, text }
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
      'id, user_id, household_id, name, category, icon, purchase_url, expected_days, remind_before_days, snoozed_until, ran_out_at, last_notified_at, purchases(purchased_at, quantity)'
    )
    .eq('is_sample', false) // 대시보드에서 넣은 예시 물건은 알리지 않음

  if (error) {
    return Response.json({ error: error.message }, { status: 500 })
  }

  // 사용자 설정: 메일 알림을 껐는지, 몇 시에 받을지 (user_settings에 줄이 없으면 받음, 오전 9시)
  // 설정을 읽지 못해도 알림은 기본값으로 보낸다 (설정 때문에 알림 전체가 멈추지 않게)
  const { data: settingRows, error: settingsError } = await supabase
    .from('user_settings')
    .select('user_id, email_reminders, reminder_hour')
  type SettingRow = { user_id: string; email_reminders: boolean; reminder_hour: number | null }
  const settings = new Map(((settingRows ?? []) as SettingRow[]).map((r) => [r.user_id, r]))
  const mailOff = new Set([...settings.values()].filter((r) => !r.email_reminders).map((r) => r.user_id))
  const reminderHour = (userId: string) => settings.get(userId)?.reminder_hour ?? DEFAULT_REMINDER_HOUR

  // 휴대폰 알림 주소 (기기마다 한 줄). 알림 열쇠(VAPID)가 설정돼 있을 때만 보낸다
  const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY')
  const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY')
  const pushReady = !!(vapidPublic && vapidPrivate)
  if (pushReady) {
    webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:refillme@example.com', vapidPublic!, vapidPrivate!)
  }
  type SubRow = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string }
  const { data: subRows, error: subsError } = pushReady
    ? await supabase.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth')
    : { data: [], error: null }
  const subsByUser = new Map<string, SubRow[]>()
  for (const sub of (subRows ?? []) as SubRow[]) {
    subsByUser.set(sub.user_id, [...(subsByUser.get(sub.user_id) ?? []), sub])
  }
  const wantsEmail = (userId: string) => !mailOff.has(userId)
  const hasPush = (userId: string) => (subsByUser.get(userId)?.length ?? 0) > 0

  // 우리 집: 집마다 사람 목록. 함께 쓰는 물건은 같은 집 사람 모두에게 알린다
  const { data: memberRows, error: membersError } = await supabase
    .from('household_members')
    .select('user_id, household_id')
  const membersByHouse = new Map<string, string[]>()
  for (const m of (memberRows ?? []) as { user_id: string; household_id: string }[]) {
    membersByHouse.set(m.household_id, [...(membersByHouse.get(m.household_id) ?? []), m.user_id])
  }
  // 이 물건의 알림을 받을 사람들 (메일이나 휴대폰 알림 중 하나라도 받는 사람만)
  const recipientsOf = (product: Product) => {
    const people = product.household_id ? (membersByHouse.get(product.household_id) ?? [product.user_id]) : [product.user_id]
    return people.filter((uid) => wantsEmail(uid) || hasPush(uid))
  }

  // Cron이 매시 정각에 부른다. 고른 시간이 지났고 오늘 아직 안 보낸 사람에게 보낸다.
  // (어떤 시간에 실행이 실패해도 다음 정각에 보냄, 오늘 보냈는지는 last_notified_at으로 확인)
  const nowHour = hourKST()

  // 사용자별로 알릴 제품 모으기
  const byUser = new Map<string, MailItem[]>()

  for (const product of (products ?? []) as Product[]) {
    const recipients = recipientsOf(product)
    if (recipients.length === 0) continue // 메일도 휴대폰 알림도 안 받음
    // 아직 고른 시간이 아님 (함께 쓰는 물건은 같은 집 사람 중 가장 이른 시간에 모두에게 한 번에)
    if (nowHour < Math.min(...recipients.map(reminderHour))) continue

    const schedule = getSchedule(product)
    if (!schedule) continue

    const isDue = todayDay >= schedule.remindDay
    // [샀어요]·[아직 남았어요]를 누를 때까지 매일 보낸다. 오늘 이미 보냈으면 건너뜀 (하루에 두 번 실행돼도 한 번만)
    const alreadyNotified =
      product.last_notified_at !== null && toDay(product.last_notified_at) >= todayDay

    if (!isDue || alreadyNotified) continue

    for (const uid of recipients) {
      const items = byUser.get(uid) ?? []
      items.push({
        product,
        nextDate: fromDay(schedule.nextDay),
        daysLeft: schedule.nextDay - todayDay,
        ranOut: schedule.ranOut,
      })
      byUser.set(uid, items)
    }
  }

  const results: unknown[] = []

  for (const [userId, items] of byUser) {
    const { subject, html, text } = buildEmail(items, appUrl, reminderHour(userId))
    const result: Record<string, unknown> = { userId }

    // 1) 메일 (메일 알림을 끄지 않았을 때)
    let emailSent = false
    if (wantsEmail(userId)) {
      const { data: userData, error: userError } = await supabase.auth.admin.getUserById(userId)
      const email = userData?.user?.email
      if (userError || !email) {
        result.email = '이메일을 찾지 못함'
      } else {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: 'RefillMe <onboarding@resend.dev>',
            to: [email],
            subject,
            html,
            text,
          }),
        })
        emailSent = res.ok
        result.email = res.ok ? 'sent' : await res.text()
      }
    }

    // 2) 휴대폰 알림 (켜 둔 기기마다)
    let pushSent = 0
    const pushErrors: string[] = []
    const payload = JSON.stringify({
      title: 'RefillMe',
      body: subject.replace('[RefillMe] ', ''),
      url: `${appUrl}/dashboard`,
      tag: 'refillme-reminder',
    })
    for (const sub of subsByUser.get(userId) ?? []) {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload)
        pushSent++
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode
        // 404·410: 앱을 지웠거나 알림을 끈 기기 → 주소 정리
        if (status === 404 || status === 410) {
          await supabase.from('push_subscriptions').delete().eq('id', sub.id)
          pushErrors.push(`${status} 주소 정리함`)
        } else {
          pushErrors.push(`${status ?? ''} ${e instanceof Error ? e.message : String(e)}`.trim())
        }
      }
    }
    result.push = pushSent
    if (pushErrors.length > 0) result.pushErrors = pushErrors

    // 메일이나 휴대폰 알림 중 하나라도 갔으면 오늘 보냄으로 기록
    if (emailSent || pushSent > 0) {
      await supabase
        .from('products')
        .update({ last_notified_at: today })
        .in('id', items.map((i) => i.product.id))
    }
    results.push(result)
  }

  return Response.json({
    today,
    hour: nowHour,
    users: byUser.size,
    mailOff: mailOff.size,
    pushReady,
    pushDevices: subRows?.length ?? 0,
    settingsError: settingsError?.message ?? null,
    subsError: subsError?.message ?? null,
    membersError: membersError?.message ?? null,
    results,
  })
})
