// 사용자 설정 (Supabase user_settings 테이블)
// - 한 사람당 한 줄. 줄이 없으면 기본값(메일 알림 받기, 오전 9시)으로 본다.
// - 테이블 SQL 사본: supabase/sql/user_settings.sql
// - 알림 시간 글자(hourLabel)와 기본 시간은 알림 함수(supabase/functions/send-reminders)에도 똑같이 들어 있다.

import type { SupabaseClient } from '@supabase/supabase-js'
import { errorReason } from '@/utils/errors'

export const DEFAULT_REMINDER_HOUR = 9
export const REMINDER_HOURS = [7, 9, 12, 18, 21] // 계정 메뉴에서 고를 수 있는 시간 (한국 시간)

export type UserSettings = { emailReminders: boolean; reminderHour: number }

// 9 → '오전 9시', 12 → '낮 12시', 18 → '저녁 6시'
export function hourLabel(hour: number) {
  if (hour === 0) return '밤 12시'
  if (hour < 6) return `새벽 ${hour}시`
  if (hour < 12) return `오전 ${hour}시`
  if (hour === 12) return '낮 12시'
  if (hour < 18) return `오후 ${hour - 12}시`
  if (hour < 21) return `저녁 ${hour - 12}시`
  return `밤 ${hour - 12}시`
}

// 설정 읽기. 확인하지 못하면 null
export async function getUserSettings(supabase: SupabaseClient, userId: string): Promise<UserSettings | null> {
  const { data, error } = await supabase
    .from('user_settings')
    .select('email_reminders, reminder_hour')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) return null
  return {
    emailReminders: (data?.email_reminders as boolean | undefined) ?? true,
    reminderHour: (data?.reminder_hour as number | undefined) ?? DEFAULT_REMINDER_HOUR,
  }
}

// 설정 일부 저장 (넘긴 칸만 바뀌고, 줄이 없으면 나머지는 기본값으로 만들어짐). 실패하면 오류 문구, 성공하면 null
async function saveSettings(
  supabase: SupabaseClient,
  userId: string,
  fields: { email_reminders?: boolean; reminder_hour?: number }
) {
  const { error } = await supabase
    .from('user_settings')
    .upsert({ user_id: userId, ...fields, updated_at: new Date().toISOString() })
  return error ? errorReason(error) : null
}

export const setEmailReminders = (supabase: SupabaseClient, userId: string, on: boolean) =>
  saveSettings(supabase, userId, { email_reminders: on })

export const setReminderHour = (supabase: SupabaseClient, userId: string, hour: number) =>
  saveSettings(supabase, userId, { reminder_hour: hour })

// 캘린더 구독 주소용 비밀 토큰 읽기. 설정 줄이 없으면 만든다 (토큰은 데이터베이스가 자동으로 채움). 실패하면 null
export async function getCalendarToken(supabase: SupabaseClient, userId: string) {
  const read = () =>
    supabase.from('user_settings').select('calendar_token').eq('user_id', userId).maybeSingle()
  let { data, error } = await read()
  if (!error && !data) {
    const created = await supabase.from('user_settings').insert({ user_id: userId })
    if (created.error) return null
    ;({ data, error } = await read())
  }
  return error ? null : ((data?.calendar_token as string | undefined) ?? null)
}

// 캘린더 주소 새로 만들기 (예전 주소는 더 이상 안 열림). 실패하면 null
export async function resetCalendarToken(supabase: SupabaseClient, userId: string) {
  const token = crypto.randomUUID()
  const { error } = await supabase
    .from('user_settings')
    .update({ calendar_token: token, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
  return error ? null : token
}
