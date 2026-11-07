// 사용자 설정 (Supabase user_settings 테이블)
// - 한 사람당 한 줄. 줄이 없으면 기본값(메일 알림 받기)으로 본다.
// - 테이블 SQL 사본: supabase/sql/user_settings.sql

import type { SupabaseClient } from '@supabase/supabase-js'

// 메일 알림을 받는지. 확인하지 못하면 null
export async function getEmailReminders(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from('user_settings')
    .select('email_reminders')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) return null
  return (data?.email_reminders as boolean | undefined) ?? true
}

// 메일 알림 켜기/끄기. 실패하면 오류 문구, 성공하면 null
export async function setEmailReminders(supabase: SupabaseClient, userId: string, on: boolean) {
  const { error } = await supabase
    .from('user_settings')
    .upsert({ user_id: userId, email_reminders: on, updated_at: new Date().toISOString() })
  return error?.message ?? null
}
