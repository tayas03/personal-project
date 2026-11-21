// AI 기능 시험: 보내기 전 민감한 숫자 지우기, AI 답 검사 (실제 AI는 부르지 않는다)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { maskSensitive } from '../src/utils/ai/mask.ts'
import { validateGuess, validateQuickRecord, validateRead, validateSummary } from '../src/utils/ai/validate.ts'

test('지우기: 카드·승인·전화·사업자 번호는 지우고 가격·날짜·수량은 남김', () => {
  const text = [
    '이마트 OO점 TEL 02-123-4567',
    '사업자번호 123-45-67890',
    '2026-11-08 14:22',
    '다우니 섬유유연제 1L 8,900 1 8,900',
    '카드번호 1234-56**-****-7890',
    '승인번호: 30012345',
    '고객센터 1588-1234',
    '주문번호 202611080012345678',
  ].join('\n')
  const masked = maskSensitive(text)
  for (const secret of ['02-123-4567', '123-45-67890', '1234-56**-****-7890', '30012345', '1588-1234', '202611080012345678']) {
    assert.ok(!masked.includes(secret), `${secret}이(가) 남아 있으면 안 돼요`)
  }
  assert.ok(masked.includes('2026-11-08'), '날짜는 남아야 해요')
  assert.ok(masked.includes('다우니 섬유유연제 1L 8,900 1 8,900'), '품목 줄은 그대로여야 해요')
  assert.equal(masked.split('\n').length, 8, '줄 수는 그대로여야 해요(사진 조각 찾기)')
})

test('지우기: 휴대폰 번호와 * 섞인 카드 번호', () => {
  assert.equal(maskSensitive('연락처 010-1234-5678'), '연락처 [지움]')
  assert.ok(!maskSensitive('결제 ****-****-****-1234 일시불').includes('1234'))
})

test('AI 읽기 답 검사: 범위 밖 값은 고치거나 버림', () => {
  const result = validateRead(
    {
      date: '2026-11-08',
      items: [
        { name: '다우니 섬유유연제 1L', quantity: 1, price: 8900, line: 3, category: '생활용품', days: 60 },
        { name: '햇반 210g*12', quantity: '2', price: '27,600', line: 4, category: '식품', days: 14 },
        { name: '합', quantity: 1, price: 100, line: 5 }, // 이름이 너무 짧음 → 버림
        { name: '이상한 값', quantity: 5000, price: -1, line: 99, category: '무기', days: 99999 },
      ],
    },
    8,
    '2026-11-21'
  )
  assert.equal(result.date, '2026-11-08')
  assert.deepEqual(result.items, [
    { name: '다우니 섬유유연제 1L', quantity: 1, price: 8900, lineIndex: 3, category: '생활용품', days: 60 },
    { name: '햇반 210g*12', quantity: 2, price: 27600, lineIndex: 4, category: '식품', days: 14 },
    { name: '이상한 값', quantity: 1, price: null, lineIndex: -1, category: undefined, days: undefined },
  ])
})

test('AI 읽기 답 검사: 미래 날짜·이상한 모양은 버림', () => {
  assert.equal(validateRead({ date: '2027-01-01', items: [] }, 1, '2026-11-21').date, null)
  assert.deepEqual(validateRead('엉뚱한 답', 1, '2026-11-21'), { date: null, items: [] })
  assert.equal(validateRead({ items: Array.from({ length: 80 }, () => ({ name: '휴지 30롤' })) }, 1, '2026-11-21').items.length, 50)
})

test('사용 기간 추천 답 검사', () => {
  assert.deepEqual(validateGuess({ category: '영양제', days: 60 }), { category: '영양제', days: 60 })
  assert.equal(validateGuess({ category: '무기', days: 60 }), null)
  assert.equal(validateGuess({ category: '식품', days: 0 }), null)
  assert.equal(validateGuess({ category: '식품', days: 5000 }), null)
})

test('지출 요약 답 검사: 300자까지, 너무 짧으면 버림', () => {
  assert.equal(validateSummary({ summary: '이번 달은 41,000원을 썼어요.' }), '이번 달은 41,000원을 썼어요.')
  assert.equal(validateSummary({ summary: '네' }), null)
  assert.equal(validateSummary({ summary: '가'.repeat(500) })?.length, 300)
})

test('말로 기록 답 검사: 목록 밖 번호·중복은 버리고, 날짜·개수·가격은 범위 안으로', () => {
  const result = validateQuickRecord(
    {
      items: [
        { index: 0, quantity: 2, price: null, date: '2026-11-21' },
        { index: 1, quantity: '1', price: '15,000', date: '2026-11-20' },
        { index: 0, quantity: 5 }, // 같은 물건 두 번 → 버림
        { index: 7, quantity: 1 }, // 보낸 목록(3개) 밖 → 버림
        { index: 2, quantity: 500, price: -10, date: '2027-01-01' }, // 범위 밖 → 1개, 가격 없음, 오늘
      ],
      unknown: ['고양이 모래', '', 123],
    },
    3,
    '2026-11-21'
  )
  assert.deepEqual(result.items, [
    { index: 0, quantity: 2, price: null, date: '2026-11-21' },
    { index: 1, quantity: 1, price: 15000, date: '2026-11-20' },
    { index: 2, quantity: 1, price: null, date: '2026-11-21' },
  ])
  assert.deepEqual(result.unknown, ['고양이 모래'])
})
