// 룸메이트·가족과 함께 쓰기: "우리 집"
// - 테이블·정책·함수 SQL 사본: supabase/sql/household.sql
// - 들어가기·나가기·만들기는 데이터베이스 함수로만 한다 (직접 추가·삭제 권한 없음)

import type { SupabaseClient } from '@supabase/supabase-js'

export type HouseholdMember = { user_id: string; display_name: string }
export type Household = { id: string; name: string; invite_code: string; members: HouseholdMember[] }

// 내가 들어가 있는 집 (없으면 null, 읽지 못하면 'error')
export async function getMyHousehold(supabase: SupabaseClient): Promise<Household | null | 'error'> {
  const { data: house, error } = await supabase.from('households').select('id, name, invite_code').maybeSingle()
  if (error) return 'error'
  if (!house) return null
  const { data: members, error: membersError } = await supabase
    .from('household_members')
    .select('user_id, display_name')
    .eq('household_id', house.id)
    .order('joined_at')
  if (membersError) return 'error'
  return { ...(house as Omit<Household, 'members'>), members: (members ?? []) as HouseholdMember[] }
}

// 함수 오류 문구에서 사람이 읽을 부분만 (데이터베이스 함수가 한국어로 raise한 문구)
const errorText = (message: string) => message.replace(/^.*?:\s*/, '') || message

export async function createHousehold(supabase: SupabaseClient, name: string) {
  const { error } = await supabase.rpc('create_household', { household_name: name })
  return error ? errorText(error.message) : null
}

export async function joinHousehold(supabase: SupabaseClient, code: string) {
  const { error } = await supabase.rpc('join_household', { code: code.trim().toUpperCase() })
  return error ? errorText(error.message) : null
}

export async function leaveHousehold(supabase: SupabaseClient) {
  const { error } = await supabase.rpc('leave_household')
  return error ? errorText(error.message) : null
}

export async function regenerateInviteCode(supabase: SupabaseClient) {
  const { data, error } = await supabase.rpc('regenerate_invite_code')
  return error ? { code: null, error: errorText(error.message) } : { code: data as string, error: null }
}

export async function renameHousehold(supabase: SupabaseClient, id: string, name: string) {
  const { error } = await supabase.from('households').update({ name: name.trim() }).eq('id', id)
  return error ? error.message : null
}

// 초대 링크: 열면 [들어가기]만 누르면 된다
export const inviteLink = (code: string) => `${window.location.origin}/join?code=${code}`
