// 오류를 화면에 보여줄 쉬운 문구로 바꾼다
// - 원본 오류(DB 메시지, 제약 조건 이름, 코드)는 화면에 내지 않고 브라우저 콘솔(개발자 도구)에만 남긴다.
// - 데이터베이스 함수·트리거가 한국어로 직접 만든 문구(예: "초대 코드를 너무 많이 틀렸어요")는 그대로 보여준다.

type ErrorLike = { message?: unknown; code?: unknown }

// 알려진 원본 오류 → 쉬운 문구 (제약 조건 이름은 supabase/sql/security_fix_2.sql, 범위는 inputRules.ts)
const KNOWN: [RegExp, string][] = [
  [/products_name_length/, '물건 이름은 1~50자로 넣어 주세요.'],
  [/products_(category|icon)_length/, '분류나 아이콘을 다시 골라 주세요.'],
  [/products_expected_days/, '사용 기간은 1~3650일로 넣어 주세요.'],
  [/products_remind_before_days/, '알림 시점은 0~365일 전으로 넣어 주세요.'],
  [/products_purchase_url_format/, '구매처 링크는 http:// 또는 https://로 시작하는 주소만 넣을 수 있어요.'],
  [/purchases_quantity/, '개수는 1~999로 넣어 주세요.'],
  [/purchases_date_min/, '산 날짜를 다시 확인해 주세요.'],
  [/purchases_price/, '가격이 너무 커요. 다시 확인해 주세요.'],
  [/households_name/, '집 이름은 1~20자로 넣어 주세요.'],
  [/exceeded the maximum allowed size|payload too large/i, '사진이 너무 커요. 다른 사진을 골라 주세요.'],
  [/mime type/i, 'JPEG 사진만 올릴 수 있어요.'],
  [/JWT|session|not authenticated|refresh token/i, '로그인이 끝났어요. 다시 로그인해 주세요.'],
  [/permission denied|row-level security|violates row-level/i, '이 작업을 할 권한이 없어요.'],
  [/failed to fetch|load failed|networkerror|network request failed|fetch failed/i, '인터넷 연결을 확인하고 다시 시도해 주세요.'],
]

const DEFAULT_REASON = '잠시 뒤 다시 시도해 주세요.'

function rawMessage(error: unknown): string {
  if (typeof error === 'string') return error
  if (error && typeof error === 'object') {
    const { message, code } = error as ErrorLike
    if (typeof message === 'string' && message) return message
    if (typeof code === 'string') return code
  }
  return String(error ?? '')
}

// 이유 한 문장 (예: "인터넷 연결을 확인하고 다시 시도해 주세요.")
export function errorReason(error: unknown): string {
  const message = rawMessage(error)
  console.error('[RefillMe 오류]', error)

  // 데이터베이스 함수·트리거가 만든 한국어 문구: 영어가 섞이지 않았으면 그대로
  if (/[가-힣]/.test(message) && !/[A-Za-z]/.test(message)) {
    return /[.!?]$/.test(message) ? message : `${message}.`
  }
  for (const [pattern, text] of KNOWN) {
    if (pattern.test(message)) return text
  }
  return DEFAULT_REASON
}

// 무엇을 못 했는지 + 이유 (예: friendlyError('구매 기록을 저장하지 못했어요.', error))
export function friendlyError(action: string, error: unknown): string {
  return `${action} ${errorReason(error)}`
}
