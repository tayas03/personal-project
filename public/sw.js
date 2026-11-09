// RefillMe 서비스 워커: 휴대폰 알림(웹 푸시)을 받아서 보여주고, 누르면 앱을 연다.
// 알림 함수(supabase/functions/send-reminders)가 보내는 내용: { title, body, url, tag }

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }

  event.waitUntil(
    self.registration.showNotification(data.title || 'RefillMe', {
      body: data.body || '곧 다시 살 물건이 있어요',
      icon: '/icons/192',
      badge: '/icons/192',
      tag: data.tag || 'refillme-reminder', // 같은 꼬리표면 새 알림이 이전 알림을 바꿔 끼움
      data: { url: data.url || '/dashboard' },
    })
  )
})

// 알림을 누르면 열려 있는 RefillMe 창으로 가고, 없으면 새로 연다
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/dashboard'

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const win of windows) {
        if ('focus' in win) {
          if ('navigate' in win) win.navigate(url).catch(() => {})
          return win.focus()
        }
      }
      return self.clients.openWindow(url)
    })
  )
})
