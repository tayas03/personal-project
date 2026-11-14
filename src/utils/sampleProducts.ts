// 대시보드의 [예시 물건 넣어보기]로 넣는 예시 물건
// 넣는 날을 기준으로 "며칠 전에 샀는지"를 정해서, 곧 사야 함·예상보다 지남·여유 있음이 골고루 보이게 한다.
// 예시 물건은 products.is_sample = true로 저장된다.
// - 대시보드의 [예시 물건 지우기]로 한 번에 지운다.
// - 알림 메일은 보내지 않는다(알림 함수가 is_sample = false인 물건만 읽음).

import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays, getTodayString } from '@/utils/restock'
import { removeProductPhoto } from '@/utils/productPhoto'
import { errorReason } from '@/utils/errors'

export const SAMPLE_PRODUCTS = [
  { name: '휴지 30롤', category: '생활용품', expectedDays: 60, boughtDaysAgo: 55 }, // D-5, 곧 사야 해요
  { name: '렌즈', category: '기타', expectedDays: 30, boughtDaysAgo: 32 }, // D+2, 예상보다 지남
  { name: '샴푸', category: '생활용품', expectedDays: 45, boughtDaysAgo: 10 }, // D-35, 여유 있어요
]

export const REMOVE_SAMPLES_CONFIRM = '예시 물건을 모두 지울까요? 직접 등록한 물건은 그대로 남아요.'

// 예시 물건이 몇 개 있는지 (계정 메뉴에서 [넣어보기]/[지우기] 중 무엇을 보여줄지 정할 때 사용)
export async function countSampleProducts(supabase: SupabaseClient, userId: string) {
  const { count, error } = await supabase
    .from('products')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('is_sample', true)
  return error ? null : (count ?? 0)
}

// 예시 물건과 첫 구매 기록 넣기. 실패하면 오류 문구를 돌려준다.
export async function addSampleProducts(supabase: SupabaseClient, userId: string) {
  const { data: products, error } = await supabase
    .from('products')
    .insert(
      SAMPLE_PRODUCTS.map((s) => ({
        user_id: userId,
        name: s.name,
        category: s.category,
        expected_days: s.expectedDays,
        is_sample: true,
      }))
    )
    .select('id, name')

  if (error || !products) return errorReason(error)

  const today = getTodayString()
  const { error: purchaseError } = await supabase.from('purchases').insert(
    products.map((p) => {
      const sample = SAMPLE_PRODUCTS.find((s) => s.name === p.name)!
      return {
        user_id: userId,
        product_id: p.id,
        purchased_at: addDays(today, -sample.boughtDaysAgo),
        quantity: 1,
      }
    })
  )

  if (purchaseError) {
    // 구매 기록 없는 물건은 대시보드에 안 보이므로 되돌림
    await supabase
      .from('products')
      .delete()
      .in(
        'id',
        products.map((p) => p.id)
      )
    return errorReason(purchaseError)
  }
  return null
}

// 예시 물건 모두 지우기 (구매 기록은 함께 지워지고, 사진을 넣었다면 사진 파일도 지움)
export async function removeSampleProducts(supabase: SupabaseClient, userId: string) {
  const { data: samples, error: selectError } = await supabase
    .from('products')
    .select('image_path')
    .eq('user_id', userId)
    .eq('is_sample', true)
  if (selectError) return errorReason(selectError)

  const { error } = await supabase
    .from('products')
    .delete()
    .eq('user_id', userId)
    .eq('is_sample', true)
  if (error) return errorReason(error)

  for (const s of samples ?? []) {
    if (s.image_path) await removeProductPhoto(supabase, s.image_path)
  }
  return null
}
