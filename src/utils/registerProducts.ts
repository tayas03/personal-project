// 여러 품목을 한 번에 저장 (Supabase 데이터베이스 함수 register_products 호출)
// 함수 SQL 사본: supabase/sql/register_products.sql
// 한 번의 호출이 하나의 트랜잭션이라, 하나라도 실패하면 아무것도 저장되지 않는다.

import type { SupabaseClient } from '@supabase/supabase-js'

// 새 물건 + 첫 구매 기록
export type NewProductItem = {
  name: string
  category: string
  expected_days: number
  quantity: number
  purchased_at: string // 'YYYY-MM-DD'
  icon?: string | null
  image_path?: string | null
  purchase_url?: string | null
  remind_before_days?: number
  shared?: boolean // true면 내가 속한 '우리 집'과 함께 쓰는 물건으로
  price?: number | null // 그 구매에서 낸 돈 전체(원)
}

// 기존 물건에 구매 기록 추가 ([샀어요]와 같은 효과)
export type ExistingPurchaseItem = {
  product_id: string
  quantity: number
  purchased_at: string
  price?: number | null
}

export type RegisterItem = NewProductItem | ExistingPurchaseItem

export async function registerProducts(supabase: SupabaseClient, items: RegisterItem[]) {
  const { data, error } = await supabase.rpc('register_products', { items })
  return { ids: (data ?? []) as string[], error }
}
