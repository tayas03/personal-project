// 캘린더 파일(.ics, iCalendar) 만들기
// 물건마다 "다 쓸 때쯤" 하루 종일 일정 하나. 캘린더 앱이 구독 주소로 몇 시간마다 다시 가져간다.

import { getSchedule, type ProductWithPurchases } from '@/utils/restock'

// 일정 글자 안의 특수 문자 처리 (iCalendar 규칙)
const escapeText = (text: string) =>
  text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;')

// 한 줄이 75바이트를 넘으면 접는다 (한글은 한 글자 3바이트라 글자 수로 세면 넘친다)
function foldLine(line: string) {
  const encoder = new TextEncoder()
  const parts: string[] = []
  let current = ''
  for (const ch of line) {
    const limit = parts.length === 0 ? 75 : 74 // 이어지는 줄은 맨 앞 공백 1바이트를 뺀다
    if (encoder.encode(current + ch).length > limit) {
      parts.push(current)
      current = ch
    } else {
      current += ch
    }
  }
  parts.push(current)
  return parts.join('\r\n ')
}

const compactDate = (date: string) => date.replace(/-/g, '') // '2026-11-09' → '20261109'

function nextDate(date: string) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

export function buildCalendar(products: ProductWithPurchases[], appUrl: string, today: string) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RefillMe//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:RefillMe',
    'X-WR-TIMEZONE:Asia/Seoul',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H', // 6시간마다 새로 가져가 달라는 요청 (앱마다 다르게 따름)
    'X-PUBLISHED-TTL:PT6H',
  ]

  for (const product of products) {
    const schedule = getSchedule(product, today)
    if (!schedule) continue
    const day = schedule.nextPurchaseDate
    const summary = schedule.ranOut ? `🛒 ${product.name} 다 썼어요 · 지금 사기` : `🛒 ${product.name} 다 쓸 때쯤`
    const description = [
      `1개를 약 ${schedule.cycleDays}일 쓰는 걸로 계산했어요.`,
      `RefillMe에서 [샀어요]를 누르면 다음 날짜로 옮겨져요.`,
      `${appUrl}/products/${product.id}`,
    ].join('\n')

    lines.push(
      'BEGIN:VEVENT',
      `UID:${product.id}@refillme`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compactDate(day)}`,
      `DTEND;VALUE=DATE:${compactDate(nextDate(day))}`,
      `SUMMARY:${escapeText(summary)}`,
      `DESCRIPTION:${escapeText(description)}`,
      `URL:${appUrl}/products/${product.id}`,
      'TRANSP:TRANSPARENT', // 바쁨으로 표시하지 않음
      'END:VEVENT'
    )
  }

  lines.push('END:VCALENDAR')
  return lines.map(foldLine).join('\r\n') + '\r\n'
}
