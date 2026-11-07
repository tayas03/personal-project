// 물건 등록 화면 위쪽의 "자주 사는 물건" 칩 목록
// 칩을 누르면 이름·분류·사용 기간이 등록 폼에 채워지고, 사용자가 그 뒤에 바꿀 수 있다.
// 칩을 추가·수정·삭제하려면 이 목록만 고치면 된다.
// - category는 categories.ts의 분류 다섯 가지 중 하나로 쓴다.
// - days는 1개를 쓰는 대략적인 기간(일)이다.
// - 아이콘은 따로 적지 않는다. 이름을 보고 자동으로 고른다(productEmoji.ts).

import type { Category } from '@/utils/categories'

export type QuickProduct = {
  name: string
  category: Category
  days: number
}

export const QUICK_PRODUCTS: QuickProduct[] = [
  { name: '휴지 30롤', category: '생활용품', days: 60 },
  { name: '샴푸', category: '생활용품', days: 45 },
  { name: '치약', category: '생활용품', days: 30 },
  { name: '세제', category: '생활용품', days: 60 },
  { name: '렌즈', category: '기타', days: 30 },
  { name: '비타민', category: '영양제', days: 30 },
  { name: '클렌징폼', category: '화장품', days: 45 },
  { name: '생수', category: '식품', days: 14 },
]
