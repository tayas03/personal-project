// 같이 사면 좋은 물건 묶기
// - 아직 '곧 사야 해요'는 아니지만 BUNDLE_DAYS일 안에 다 쓸 물건은 이번에 같이 사 두면 좋다고 알려준다.
// - 구매처 링크 주소로 쇼핑몰 이름을 알아내 같은 곳끼리 묶는다 (한 번에 주문하면 배송도 한 번에).

import type { Schedule } from '@/utils/dday'

export const BUNDLE_DAYS = 14

// 곧 사야 해요는 아니지만 2주 안에 다 쓸 물건인지
export const isBundleCandidate = (schedule: Schedule) => !schedule.isDue && schedule.daysLeft <= BUNDLE_DAYS

// 주소 → 쇼핑몰 이름. 모르는 곳은 주소의 이름 부분(예: example.com), 링크가 없으면 null
const STORES: [RegExp, string][] = [
  [/(^|\.)coupang\.com$/, '쿠팡'],
  [/(^|\.)(smartstore\.naver\.com|shopping\.naver\.com|brand\.naver\.com|naver\.com|naver\.me)$/, '네이버'],
  [/(^|\.)oliveyoung\.co\.kr$/, '올리브영'],
  [/(^|\.)11st\.co\.kr$/, '11번가'],
  [/(^|\.)gmarket\.co\.kr$/, 'G마켓'],
  [/(^|\.)auction\.co\.kr$/, '옥션'],
  [/(^|\.)(ssg\.com|emart\.ssg\.com)$/, 'SSG'],
  [/(^|\.)kurly\.com$/, '컬리'],
  [/(^|\.)daiso(mall)?\.co\.kr$/, '다이소'],
  [/(^|\.)lotteon\.com$/, '롯데ON'],
]

export function storeName(url: string | null): string | null {
  if (!url) return null
  try {
    const host = new URL(url).hostname.replace(/^www\.|^m\./, '')
    for (const [pattern, name] of STORES) {
      if (pattern.test(host)) return name
    }
    return host
  } catch {
    return null
  }
}
