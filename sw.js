// Service worker بسيط: كل شيء يمرّ عبر الشبكة (البيانات لا تُخزَّن محلياً)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(() => new Response('لا يوجد اتصال بالإنترنت', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })));
});

self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.title || 'عقارات سوف', {
    body: d.body || '', icon: 'icon-192.png', badge: 'badge-96.png', image: d.image || undefined, tag: d.tag, dir: 'rtl', lang: 'ar', data: { url: d.url || '/' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const u = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => {
    for (const c of l) if ('focus' in c) { c.navigate(u); return c.focus(); }
    return clients.openWindow(u);
  }));
});
