// 물건 분류 다섯 가지 (등록, 여러 개 등록, 물건 정보 화면이 같이 씀)
export const CATEGORIES = [
  { name: '생활용품', emoji: '🏠' },
  { name: '화장품', emoji: '💄' },
  { name: '영양제', emoji: '💊' },
  { name: '식품', emoji: '🍽️' },
  { name: '기타', emoji: '📦' },
] as const

export type Category = (typeof CATEGORIES)[number]['name']
