// 다시 살 날 계산 시험 표 (restock.test.ts와 reminder-same.test.ts가 함께 쓴다)
// 규칙은 restock.test.ts 맨 위 설명, 결과 표는 docs/quality-test.md

import type { ProductWithPurchases } from '../src/utils/restock.ts'

// 시험용 물건 만들기: 기본은 30일 쓰는 물건, 7일 전에 알림
export function product(
  purchases: [string, number][],
  options: Partial<Pick<ProductWithPurchases, 'expected_days' | 'remind_before_days' | 'snoozed_until' | 'ran_out_at'>> = {}
): ProductWithPurchases {
  return {
    id: 'p',
    name: '시험 물건',
    category: '생활용품',
    icon: null,
    image_path: null,
    purchase_url: null,
    expected_days: 30,
    remind_before_days: 7,
    snoozed_until: null,
    ran_out_at: null,
    ...options,
    purchases: purchases.map(([purchased_at, quantity]) => ({ purchased_at, quantity })),
  }
}

// 시험 표: 이름, 물건, 오늘, 기대 결과 (docs/quality-test.md에 같은 표가 있다)
export const CASES = [
  {
    name: '1. 구매 기록 1개',
    product: product([['2026-11-01', 1]]),
    today: '2026-11-10',
    expected: { next: '2026-12-01', remind: '2026-11-24', daysLeft: 21, isDue: false, ranOut: false },
  },
  {
    name: '2. 2개 묶음을 한 번에 삼',
    product: product([['2026-11-01', 2]]),
    today: '2026-11-10',
    expected: { next: '2026-12-31', remind: '2026-12-24', daysLeft: 51, isDue: false, ranOut: false },
  },
  {
    name: '3. 같은 날 1개씩 두 번 기록 → 2개로 합침',
    product: product([['2026-11-01', 1], ['2026-11-01', 1]]),
    today: '2026-11-10',
    expected: { next: '2026-12-31', remind: '2026-12-24', daysLeft: 51, isDue: false, ranOut: false },
  },
  {
    name: '4. 아직 남았을 때 더 삼 → 남은 기간 뒤에 이어 붙임',
    product: product([['2026-11-01', 1], ['2026-11-10', 2]]),
    today: '2026-11-10',
    expected: { next: '2027-01-30', remind: '2027-01-23', daysLeft: 81, isDue: false, ranOut: false },
  },
  {
    name: '5. 다 쓴 뒤에 삼 → 산 날부터 새로 셈',
    product: product([['2026-11-01', 1], ['2026-12-20', 1]]),
    today: '2026-12-20',
    expected: { next: '2027-01-19', remind: '2027-01-12', daysLeft: 30, isDue: false, ranOut: false },
  },
  {
    name: '6. 구매 기록 4개 (45일 물건, 11/3~11/9에 1개씩) → 45일 × 4개',
    product: product(
      [['2026-11-03', 1], ['2026-11-05', 1], ['2026-11-07', 1], ['2026-11-09', 1]],
      { expected_days: 45 }
    ),
    today: '2026-11-10',
    expected: { next: '2027-05-02', remind: '2027-04-25', daysLeft: 173, isDue: false, ranOut: false },
  },
  {
    name: '7. 알림 날짜 하루 전 → 아직 아님',
    product: product([['2026-11-01', 1]]),
    today: '2026-11-23',
    expected: { next: '2026-12-01', remind: '2026-11-24', daysLeft: 8, isDue: false, ranOut: false },
  },
  {
    name: '8. 알림 날짜 당일 → 곧 사야 해요',
    product: product([['2026-11-01', 1]]),
    today: '2026-11-24',
    expected: { next: '2026-12-01', remind: '2026-11-24', daysLeft: 7, isDue: true, ranOut: false },
  },
  {
    name: '9. 다 쓰는 날 당일 (D-DAY)',
    product: product([['2026-11-01', 1]]),
    today: '2026-12-01',
    expected: { next: '2026-12-01', remind: '2026-11-24', daysLeft: 0, isDue: true, ranOut: false },
  },
  {
    name: '10. 다 쓰는 날이 지남',
    product: product([['2026-11-01', 1]]),
    today: '2026-12-05',
    expected: { next: '2026-12-01', remind: '2026-11-24', daysLeft: -4, isDue: true, ranOut: false },
  },
  {
    name: '11. [아직 남았어요]로 12/5까지 미룸 → 그 전에는 알리지 않음',
    product: product([['2026-11-01', 1]], { snoozed_until: '2026-12-05' }),
    today: '2026-11-30',
    expected: { next: '2026-12-01', remind: '2026-12-05', daysLeft: 1, isDue: false, ranOut: false },
  },
  {
    name: '12. 미룬 날짜 당일 → 다시 알림',
    product: product([['2026-11-01', 1]], { snoozed_until: '2026-12-05' }),
    today: '2026-12-05',
    expected: { next: '2026-12-01', remind: '2026-12-05', daysLeft: -4, isDue: true, ranOut: false },
  },
  {
    name: '13. 알림 시점 0일 → 다 쓰는 날 당일에 알림',
    product: product([['2026-11-01', 1]], { remind_before_days: 0 }),
    today: '2026-11-30',
    expected: { next: '2026-12-01', remind: '2026-12-01', daysLeft: 1, isDue: false, ranOut: false },
  },
  {
    name: '14. 사용 기간(5일)이 알림 시점(7일)보다 짧음 → 사자마자 알리지 않고 절반 지나서',
    product: product([['2026-11-01', 1]], { expected_days: 5 }),
    today: '2026-11-01',
    expected: { next: '2026-11-06', remind: '2026-11-04', daysLeft: 5, isDue: false, ranOut: false },
  },
  {
    name: '15. [다 썼어요]를 누름 → 그날 떨어진 것으로 보고 바로 알림',
    product: product([['2026-11-01', 1]], { ran_out_at: '2026-11-20' }),
    today: '2026-11-21',
    expected: { next: '2026-11-20', remind: '2026-11-20', daysLeft: -1, isDue: true, ranOut: true },
  },
  {
    name: '16. [다 썼어요] 뒤에 다시 삼 → 다시 산 날부터 셈',
    product: product([['2026-11-01', 1], ['2026-11-25', 1]], { ran_out_at: '2026-11-20' }),
    today: '2026-11-25',
    expected: { next: '2026-12-25', remind: '2026-12-18', daysLeft: 30, isDue: false, ranOut: false },
  },
  {
    name: '17. 사용 기간이 0으로 들어와도 최소 1일로 계산',
    product: product([['2026-11-01', 1]], { expected_days: 0 }),
    today: '2026-11-01',
    expected: { next: '2026-11-02', remind: '2026-11-02', daysLeft: 1, isDue: false, ranOut: false },
  },
]
