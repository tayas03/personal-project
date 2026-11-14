// 휴대폰 알림(웹 푸시) 켜기·끄기
// - 브라우저가 알림 주소(구독)를 만들어 주면 Supabase push_subscriptions 테이블에 저장한다.
// - 알림 함수(supabase/functions/send-reminders)가 그 주소로 알림을 보낸다.
// - 기기마다 따로 켠다 (휴대폰과 컴퓨터는 각각).
// - 테이블 SQL 사본: supabase/sql/push_subscriptions.sql

import type { SupabaseClient } from '@supabase/supabase-js'
import { friendlyError } from '@/utils/errors'

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ''

export type PushState =
  | 'loading'
  | 'unconfigured' // 알림 열쇠(VAPID 공개키)가 아직 설정되지 않음
  | 'unsupported' // 이 브라우저는 알림을 못 받음
  | 'ios-needs-install' // 아이폰: 홈 화면에 추가한 앱에서만 가능
  | 'denied' // 사용자가 알림을 막음
  | 'off'
  | 'on'

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent)
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

const isSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

// 공개키 글자 → 브라우저가 원하는 바이트 배열
function keyToBytes(base64: string) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function getRegistration() {
  const existing = await navigator.serviceWorker.getRegistration('/')
  return existing ?? navigator.serviceWorker.register('/sw.js', { scope: '/' })
}

// 지금 이 기기의 알림 상태
export async function getPushState(): Promise<PushState> {
  if (!PUBLIC_KEY) return 'unconfigured'
  if (!isSupported()) return isIos() && !isStandalone() ? 'ios-needs-install' : 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const registration = await navigator.serviceWorker.getRegistration('/')
  const subscription = await registration?.pushManager.getSubscription()
  return subscription ? 'on' : 'off'
}

// 알림 켜기. 실패하면 안내 문구, 성공하면 null (버튼을 누를 때 불러야 아이폰에서 허용 창이 뜬다)
export async function enablePush(supabase: SupabaseClient, userId: string) {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return '알림을 허용하지 않아서 켜지 못했어요. 기기 설정에서 허용할 수 있어요.'

  try {
    const registration = await getRegistration()
    await navigator.serviceWorker.ready
    const subscription =
      (await registration.pushManager.getSubscription()) ??
      (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(PUBLIC_KEY) }))

    const json = subscription.toJSON()
    const { error } = await supabase.from('push_subscriptions').upsert(
      { user_id: userId, endpoint: subscription.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth },
      { onConflict: 'endpoint' }
    )
    if (error) {
      await subscription.unsubscribe()
      return friendlyError('알림 주소를 저장하지 못했어요.', error)
    }
    return null
  } catch (e) {
    return friendlyError('알림을 켜지 못했어요.', e)
  }
}

// 알림 끄기: 저장한 주소를 지우고 이 기기의 구독도 해지
export async function disablePush(supabase: SupabaseClient) {
  const registration = await navigator.serviceWorker.getRegistration('/')
  const subscription = await registration?.pushManager.getSubscription()
  if (!subscription) return null
  const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint)
  await subscription.unsubscribe()
  return error ? friendlyError('알림 주소를 지우지 못했어요.', error) : null
}

// 이 기기에서 알림이 어떻게 보이는지 바로 띄워 보기 (서버를 거치지 않음)
export async function showTestNotification() {
  const registration = await getRegistration()
  await navigator.serviceWorker.ready
  await registration.showNotification('RefillMe', {
    body: '알림이 이렇게 와요. 곧 다시 살 물건이 생기면 알려드릴게요.',
    icon: '/icons/192',
    tag: 'refillme-test',
    data: { url: '/dashboard' },
  })
}
