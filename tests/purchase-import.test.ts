// 구매 내역으로 채우기(베타) 시험: 붙여넣은 글자에서 품목·개수·낸 돈·산 날짜를 읽는지
// 시험 입력은 실제 영수증·주문 내역이 아니라, 개인정보 없이 비슷한 모양으로 만든 글자다.
// 결과 표와 알려진 한계는 docs/quality-test.md

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parsePurchaseText } from '../src/utils/purchaseImport/parseText.ts'
import { guessProduct } from '../src/utils/purchaseImport/guessProduct.ts'

const TODAY = '2026-11-14'
const pick = (text: string) =>
  parsePurchaseText(text, TODAY).items.map((i) => ({ name: i.name, quantity: i.quantity, price: i.price }))

test('쇼핑몰 주문 목록 붙여넣기: 배송 꼬리표를 지우고, 두 줄로 나뉜 이름을 잇고, 개수·낸 돈을 읽음', () => {
  const text = `2026. 11. 3 주문
배송완료
🚀로켓배송
코디 순수 3겹 데코 화장지 30m,
30롤, 1팩
15,900 원 1 개
장바구니 담기
탐사 샘물 2L, 12개
8,960원 2개`
  assert.equal(parsePurchaseText(text, TODAY).date, '2026-11-03')
  assert.deepEqual(pick(text), [
    { name: '코디 순수 3겹 데코 화장지 30m, 30롤, 1팩', quantity: 1, price: 15900 },
    { name: '탐사 샘물 2L, 12개', quantity: 2, price: 8960 },
  ])
})

test('마트 영수증: 단가·수량·금액 줄에서 금액을 낸 돈으로, 합계·카드 줄은 건너뜀', () => {
  const text = `이마트 OO점
2026-11-08 14:22
상품명 단가 수량 금액
다우니 섬유유연제 1L 8,900 1 8,900
CJ 햇반 210g*12 13,800 2 27,600
삼다수 2L 6입 5,980 1 5,980
합계 42,480
카드 승인`
  assert.equal(parsePurchaseText(text, TODAY).date, '2026-11-08')
  assert.deepEqual(pick(text), [
    { name: '다우니 섬유유연제 1L', quantity: 1, price: 8900 },
    { name: '햇반 210g*12', quantity: 2, price: 27600 },
    { name: '삼다수 2L 6입', quantity: 1, price: 5980 },
  ])
})

test('이름 → 가격 → 개수가 줄마다 나뉜 영수증: 개수와 가격을 앞 품목에 붙임', () => {
  const text = `11/10 구매
비트 세탁세제
12,900
2
치약 3개입
5,500
1`
  const parsed = parsePurchaseText(text, TODAY)
  assert.equal(parsed.date, '2026-11-10')
  const items = pick(text)
  assert.deepEqual(items.slice(-2), [
    { name: '비트 세탁세제', quantity: 2, price: 12900 },
    { name: '치약 3개입', quantity: 1, price: 5500 },
  ])
})

test('품목이 없는 글자는 빈 목록', () => {
  assert.deepEqual(pick('합계 12,000\n카드 승인\n감사합니다'), [])
})

test('이름으로 분류·사용 기간 추측', () => {
  assert.deepEqual(guessProduct('코디 순수 3겹 데코 화장지 30m, 30롤, 1팩'), { category: '생활용품', days: 60 })
  assert.deepEqual(guessProduct('치약 3개입'), { category: '생활용품', days: 30 })
  assert.deepEqual(guessProduct('삼다수 2L 6입'), { category: '식품', days: 14 })
})
