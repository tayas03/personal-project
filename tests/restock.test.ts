// 다시 살 날 계산 시험 (src/utils/restock.ts의 getSchedule)
// 실행: npm test
// 규칙: 1개는 사용 기간(expected_days)만큼 쓴다. 산 물건은 재고로 쌓인다
//   - 아직 남아 있을 때 더 사면 남은 기간 뒤에 이어 붙이고, 다 쓴 뒤에 사면 그날부터 새로 센다
//   - 같은 날 산 기록은 개수를 더해 한 번에 산 것으로 본다
//   - 알림 날짜 = 다 쓰는 날 - 며칠 전 알림. 단 마지막으로 산 날부터 남은 기간의 절반이 지나기 전에는 알리지 않는다
//   - [아직 남았어요]로 미룬 날짜가 더 늦으면 그 날짜까지 미룬다
//   - [다 썼어요]를 누르면 그날 다 떨어진 것으로 보고 바로 알린다

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addDays, getSchedule } from '../src/utils/restock.ts'
import { CASES, product } from './cases.ts'

for (const c of CASES) {
  test(c.name, () => {
    const s = getSchedule(c.product, c.today)
    assert.ok(s, '계산 결과가 있어야 해요')
    assert.deepEqual(
      { next: s.nextPurchaseDate, remind: s.remindDate, daysLeft: s.daysLeft, isDue: s.isDue, ranOut: s.ranOut },
      c.expected
    )
  })
}

test('18. 구매 기록이 없으면 계산하지 않음 (null)', () => {
  assert.equal(getSchedule(product([]), '2026-11-10'), null)
})

test('19. 날짜 더하기: 월말·연말·윤년', () => {
  assert.equal(addDays('2026-01-31', 1), '2026-02-01')
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2028-02-28', 1), '2028-02-29')
  assert.equal(addDays('2027-02-28', 1), '2027-03-01')
})

test('20. 게이지 기준 기간: 남아 있을 때 더 사면 처음 산 날부터, 다 쓴 뒤 사면 새로 산 날부터', () => {
  assert.equal(getSchedule(product([['2026-11-01', 1], ['2026-11-10', 2]]), '2026-11-10')?.totalDays, 90)
  assert.equal(getSchedule(product([['2026-11-01', 1], ['2026-12-20', 1]]), '2026-12-20')?.totalDays, 30)
})
