import type { Category } from '@/utils/categories'

// 영수증·주문 내역 글자에서 품목 이름, 개수, 산 날짜를 뽑는다.
// 사진에서 읽은 글자(글자 인식)와 복사해서 붙여넣은 글자 모두 이 함수를 거친다.
// 완벽하게 읽는 것이 목표가 아니라, 여러 개 등록 화면의 목록을 미리 채워서 입력을 줄이는 것이 목표다.

// lineIndex: 읽은 글자에서 몇 번째 줄(0부터)에서 나온 품목인지. 사진이면 그 줄의 원본 조각을 보여줄 때 쓴다. 모르면 -1
// price: 그 품목에 낸 돈 전체(원). 못 찾으면 null
// category, days: AI로 읽었을 때만 있는 분류·1개 사용 기간 추천 (없으면 화면이 이름으로 짐작)
export type ParsedItem = {
  name: string
  quantity: number
  lineIndex: number
  price: number | null
  category?: Category
  days?: number
}
export type ParsedPurchase = { date: string | null; items: ParsedItem[] }

// 이 낱말이 들어 있는 줄은 품목이 아니라고 보고 건너뛴다 (띄어쓰기 없이 비교)
const SKIP_WORDS = [
  '합계', '총액', '총금액', '결제', '카드', '승인', '할인', '배송', '도착', '부가세', '부가가치세',
  '과세', '면세', '공급가', '거스름', '받은금액', '받을금액', '영수증', '사업자', '대표', '전화',
  '주소', '포인트', '적립', '쿠폰', '바코드', '주문', '반품', '교환', '환불', '리뷰', '후기',
  '장바구니', '판매자', '단가', '금액', '상품명', '품명', '현금', '신용', '일시불', '할부', '회원',
  '멤버십', '계산', '감사합니다', 'http', 'www', '거래', '매장', '점포', '고객', '번호',
  '일시', '구매확정', '바로구매', '구매하기', '다시구매', '선물하기', '문의', '취소', '재구매', '다시담기', '상세', '옵션', '택배', '운송장', '합 계',
]

// 쇼핑몰 배송 꼬리표(이미지 배지를 글자로 읽은 것 포함). 줄에서 먼저 지운다.
// 예: '🚀로켓 새벽 탐사 샘물' → '탐사 샘물'. 지우지 않으면 '배송'이 들어간 품목 줄이 통째로 건너뛰어진다.
const BADGE_PATTERN =
  /🚀|판매자\s*로켓|로켓\s*(배송|프레시|새벽|와우|직구|설치|럭셔리)?|(새벽|당일|무료|일반)\s*배송|오늘\s*출발|내일\s*도착/g

// 영수증 맨 위에 매장 이름만 있는 줄
const STORE_NAMES = [
  '이마트', '이마트24', '홈플러스', '롯데마트', '코스트코', '트레이더스', '노브랜드', '다이소', '올리브영',
  'gs25', 'cu', '세븐일레븐', '7-eleven', '미니스톱', '하나로마트',
]

// 개수를 알려주는 줄 (예: '1 개', '수량 2', '옵션: 페퍼민트 / 2개')
const QUANTITY_PATTERNS = [/수량\s*[:：]?\s*(\d{1,2})/, /(\d{1,2})\s*개(?!월)/, /[x×]\s*(\d{1,2})\b/i]

function pad(n: number) {
  return String(n).padStart(2, '0')
}

function validDate(y: number, m: number, d: number) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  return `${y}-${pad(m)}-${pad(d)}`
}

// 한 줄에서 날짜 찾기. 연도가 없으면 올해로 보고, 오늘보다 뒤면 작년으로 본다.
function findDate(line: string, today: string): string | null {
  const full = line.match(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/)
  if (full) return validDate(Number(full[1]), Number(full[2]), Number(full[3]))

  const short = line.match(/(?:^|[^\d])(\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})(?:[^\d]|$)/)
  if (short && Number(short[1]) >= 20 && Number(short[1]) <= 39) {
    return validDate(2000 + Number(short[1]), Number(short[2]), Number(short[3]))
  }

  const monthDay = line.match(/(\d{1,2})\s*[./월]\s*(\d{1,2})\s*일?/)
  if (monthDay) {
    const year = Number(today.slice(0, 4))
    const date = validDate(year, Number(monthDay[1]), Number(monthDay[2]))
    if (date && date > today) return validDate(year - 1, Number(monthDay[1]), Number(monthDay[2]))
    return date
  }
  return null
}

// 산 날짜: 주문·결제·거래 같은 말이 있는 줄의 날짜를 먼저, 없으면 연도가 있는 첫 날짜
function findPurchaseDate(lines: string[], today: string) {
  for (const line of lines) {
    if (/주문|결제|구매|거래|일시|판매|승인/.test(line)) {
      const date = findDate(line, today)
      if (date && date <= today) return date
    }
  }
  for (const line of lines) {
    if (/20\d{2}/.test(line)) {
      const date = findDate(line, today)
      if (date && date <= today) return date
    }
  }
  return null
}

function findQuantity(text: string) {
  for (const pattern of QUANTITY_PATTERNS) {
    const m = text.match(pattern)
    if (m) {
      const n = Number(m[1])
      if (n >= 1 && n <= 99) return n
    }
  }
  return null
}

// 개수만 알려주는 줄인지 (가격이 함께 있거나, '수량'이 있거나, 'N개'만 있는 줄)
// '2L, 18개' 같은 규격 줄은 개수로 보지 않는다
function isQuantityLine(line: string) {
  return /\d{1,3}(,\d{3})+|\d\s*원|수량/.test(line) || /^\s*\d{1,2}\s*개\s*$/.test(line)
}

// 가격이 들어 있는 줄인지 (예: '15,900 원', '4480원')
const hasPrice = (line: string) => /\d{1,3}(,\d{3})+|\d\s*원/.test(line)

// 가격만 있는 줄인지 (예: '4,480', '8,960 원'). 휴대폰 글자 인식은 영수증의 이름·가격·개수를 각각 다른 줄로 줄 때가 있다.
const isPriceOnlyLine = (line: string) => /^[\d,.\s원]+$/.test(line) && /\d{1,3}(,\d{3})+|\d{3,}/.test(line)

// 규격으로 시작하는 줄 (예: '30롤, 1팩', '2L x 6병'). 바로 앞 품목 이름이 길어서 다음 줄로 넘어간 것으로 본다.
const SPEC_START = /^\d+(\.\d+)?\s*(롤|m|ml|mL|ML|L|l|g|kg|입|개입|매|팩|정|캡슐|포|병|캔|박스|세트|겹)(?![가-힣])/

// 숫자 뒤에 띄어 읽힌 단위 칸 (예: '18 개'의 '개')
const UNIT_TOKEN = /^(개|롤|입|개입|매|팩|정|캡슐|포|병|캔|ml|mL|L|l|g|kg|m)[,.]?$/

// 가격으로 볼 숫자: 쉼표가 있거나(8,490), '원'이 붙었거나(500원), 네 자리 이상(8490). '500'(ml일 수도 있음)은 아님
const PRICE_VALUE = /^(\d{1,3}(,\d{3})+|\d+(?=원)|\d{4,})원?$/
const toPrice = (t: string) => Number(t.replace(/[,원]/g, ''))

// 줄에 있는 가격 중 마지막 것 (영수증은 단가 → 개수 → 금액 순서라 마지막이 낸 돈). 없으면 null
function linePrice(line: string) {
  const prices = line
    .replace(/(\d)\s+원/g, '$1원')
    .split(/[\s·]+/)
    .filter((t) => PRICE_VALUE.test(t))
  return prices.length > 0 ? toPrice(prices[prices.length - 1]) : null
}

const isNumberToken = (t: string) => /^[\d,.]+(원)?$/.test(t)
const isPriceToken = (t: string) => /^\d{1,3}(,\d{3})+(원)?$/.test(t) || /^\d{3,}(원)?$/.test(t)
const hangulCount = (s: string) => (s.match(/[가-힣]/g) ?? []).length

// 한 줄을 품목 이름과 개수로 나눈다. 품목이 아니면 name이 ''.
function parseLine(raw: string) {
  let line = raw
    .replace(/^\s*[[(（【][^\])）】]{0,12}[\])）】]\s*/, '') // 앞쪽 [무료배송], (광고) 같은 꼬리표
    .replace(/\b\d{8,14}\b/g, ' ') // 바코드
    .replace(/^[^0-9a-zA-Z가-힣[(（【]+/, '') // 앞쪽 점·기호 (상품 사진 옆 점, ·, * 등)
    .replace(/\s+/g, ' ')
    .trim()

  // 한글이 없고 기호가 절반 이상인 조각은 사진·아이콘을 잘못 읽은 것으로 보고 지움 (예: '|', '©)', '=EP')
  const tokens = line
    .split(' ')
    .filter(Boolean)
    .filter((t) => {
      if (hangulCount(t) > 0) return true
      const symbols = (t.match(/[^0-9a-zA-Z가-힣%.,]/g) ?? []).length
      return symbols * 2 < t.length
    })
  // 한글 이름 앞의 군더더기 조각을 지움. 뒤에 한글이 남아 있을 때만 지운다.
  // - 번호: '001', '1.', '2'
  // - 기호: '*', '#', 'P' 같은 면세·행사 표시
  // - 짧은 영문·괄호 조각: 배지·점을 잘못 읽은 것 (예: 'AE', '(ME)', 'e')
  // - 짧은 괄호 꼬리표: '[새벽]', '(광고)'
  const isJunk = (t: string) =>
    /^\d{1,3}[.)]?$/.test(t) ||
    /^([*#•·\-]+|P)$/.test(t) ||
    /^[(（[]?[A-Za-z]{1,3}[)）\]]?[.,:]?$/.test(t) ||
    /^[[(（【][^\])）】]{1,6}[\])）】]$/.test(t)
  while (tokens.length > 1 && isJunk(tokens[0]) && tokens.slice(1).some((t) => hangulCount(t) > 0)) {
    tokens.shift()
  }
  // 이름 맨 앞에 붙은 면세·행사 표시 (예: '002 *오뚜기' → '오뚜기')
  if (tokens.length > 0) tokens[0] = tokens[0].replace(/^[*#•·]+/, '')

  // 앞에서부터 숫자 칸이 나오기 전까지가 이름
  // 단, 이름 뒤에 '18 개'처럼 숫자와 단위가 띄어 읽힌 규격은 붙여서 이름에 넣는다
  const nameTokens: string[] = []
  let i = 0
  while (i < tokens.length) {
    const t = tokens[i]
    if (!isNumberToken(t)) {
      nameTokens.push(t)
      i++
    } else if (nameTokens.length > 0 && !isPriceToken(t) && UNIT_TOKEN.test(tokens[i + 1] ?? '')) {
      nameTokens.push(t + tokens[i + 1])
      i += 2
    } else {
      break
    }
  }
  const restTokens = tokens.slice(i)

  // 이름 뒤 숫자들 중 가격 옆의 작은 수를 개수로 본다 (예: '9,900 1 9,900' / '1 23,900 23,900')
  let quantity: number | null = null
  const hasPrice = restTokens.some(isPriceToken)
  if (hasPrice) {
    const small = restTokens.find((t) => /^\d{1,2}$/.test(t) && Number(t) >= 1)
    if (small) quantity = Number(small)
  }

  line = nameTokens.join(' ').replace(/[,·/\s]+$/, '').trim()
  // 이름 뒤 숫자들 중 마지막 가격을 낸 돈으로 본다
  const price = linePrice(restTokens.join(' '))
  return { name: line, quantity, price }
}

export function parsePurchaseText(text: string, today: string): ParsedPurchase {
  // NFKC: 전각 글자(예: '２Ｌ')와 단위 기호(예: '㎖')를 보통 글자로 바꾼다. 줄 수는 그대로다.
  const allLines = text.normalize('NFKC').split(/\r?\n/).map((l) => l.trim()) // 줄 번호를 지키려고 빈 줄도 남겨 둠
  const lines = allLines.filter(Boolean)

  const date = findPurchaseDate(lines, today)
  const items: ParsedItem[] = []
  let sinceItem = Infinity // 마지막 품목 줄 뒤로 지나간 줄 수 (빈 줄 제외)
  let prevRaw = '' // 바로 앞 줄
  let prevPriceOnly = false // 바로 앞 줄이 가격만 있는 줄인지

  for (const [lineIndex, original] of allLines.entries()) {
    const raw = original.replace(BADGE_PATTERN, ' ').trim()
    if (!raw) continue

    const result = readLine(raw, lineIndex)
    if (result === 'item') sinceItem = 0
    else if (result !== 'continued') sinceItem++
    prevRaw = raw
    prevPriceOnly = isPriceOnlyLine(raw)
  }

  // 한 줄을 보고 품목이면 items에 넣는다. 'item'(새 품목), 'continued'(앞 품목 이름에 이어 붙임), 'other'
  function readLine(raw: string, lineIndex: number): 'item' | 'continued' | 'other' {
    const last = items[items.length - 1]

    // 가격만 있는 줄 (예: '8,960'): 품목 바로 뒤 몇 줄 안이면 그 품목의 낸 돈 (마지막 것이 금액이라 덮어씀)
    if (isPriceOnlyLine(raw)) {
      const value = linePrice(raw)
      if (last && value !== null && sinceItem <= 3) last.price = value
      return 'other'
    }

    // 숫자만 있는 줄 (예: '2'): 이름 → 가격 → 개수, 또는 이름 → 개수 → 가격 순서로 줄이 나뉜 영수증의 개수
    if (/^\d{1,2}$/.test(raw)) {
      const nextLine = allLines.slice(lineIndex + 1).find(Boolean) ?? ''
      const n = Number(raw)
      if (last && n >= 1 && ((sinceItem === 1 && prevPriceOnly) || (sinceItem === 0 && isPriceOnlyLine(nextLine)))) {
        last.quantity = n
      }
      return 'other'
    }

    const compact = raw.toLowerCase().replace(/\s/g, '')
    const tagless = compact.replace(/^[[(（【][^\])）】]{0,12}[\])）】]/, '')

    // 건너뛸 줄. 단, 개수만 알려주는 줄이면 바로 앞 품목의 개수로 쓴다.
    if (SKIP_WORDS.some((w) => tagless.includes(w.replace(/\s/g, '')))) {
      const q = /옵션|수량/.test(compact) ? findQuantity(raw) : null
      if (q && items.length > 0) items[items.length - 1].quantity = q
      return 'other'
    }

    // 앞 품목 이름이 다음 줄로 넘어간 경우 이어 붙임 (예: '코디 순수 3겹 데코 화장지 30m,' + '30롤, 1팩')
    if (last && sinceItem === 0 && !hasPrice(raw) && !isQuantityLine(raw) && (/,$/.test(prevRaw) || SPEC_START.test(raw))) {
      last.name = `${last.name}, ${raw.replace(/[,·/\s]+$/, '')}`.replace(/,\s*,/g, ',').slice(0, 60)
      return 'continued'
    }

    const { name, quantity, price } = parseLine(raw)

    // 한글이 2글자 미만이면 품목으로 보지 않음 (가격 줄, 사진 속 영문 'PEPSI' 등)
    // 대신 개수·가격 줄인지 확인 (예: '15,900 원 1 개' → 개수 1, 낸 돈 15,900)
    if (hangulCount(name) < 2) {
      if (isQuantityLine(raw) && last) {
        const q = findQuantity(raw)
        if (q) last.quantity = q
        const value = linePrice(raw)
        if (value !== null && sinceItem <= 3) last.price = value
      }
      return 'other'
    }

    // 글자보다 기호가 너무 많으면 글자 인식 찌꺼기로 보고 버림
    const symbols = (name.match(/[^0-9a-zA-Z가-힣\s]/g) ?? []).length
    if (symbols > name.length * 0.3) return 'other'

    // 영수증 맨 위 매장 이름 (예: '이마트 성수점', 'GS25')
    if (/(점|지점|본점)$/.test(name) || STORE_NAMES.includes(name.replace(/\s/g, '').toLowerCase())) {
      return 'other'
    }

    items.push({ name: name.slice(0, 60), quantity: quantity ?? 1, lineIndex, price })
    return 'item'
  }

  // 같은 품목이 여러 번 나오면 개수를 더해서 하나로 (예: 같은 물건을 분리 배송으로 3번 받음)
  const merged: ParsedItem[] = []
  for (const item of items) {
    const key = item.name.replace(/\s/g, '')
    const same = merged.find((m) => m.name.replace(/\s/g, '') === key)
    if (same) {
      same.quantity = Math.min(99, same.quantity + item.quantity)
      // 가격은 둘 다 있을 때만 더한다 (하나라도 모르면 합계도 모름)
      same.price = same.price !== null && item.price !== null ? same.price + item.price : null
    } else merged.push({ ...item })
  }

  return { date, items: merged }
}
