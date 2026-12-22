self.addEventListener('push', (event) => {
  let payload = { title: 'Peringatan Stok Dapur', body: 'Ada stok menipis/habis.' };
  try {
    if (event.data) payload = event.data.json();
  } catch (_) {}
  event.waitUntil(
    self.registration.showNotification(payload.title || 'Peringatan Stok Dapur', {
      body: payload.body || '',
      tag: 'apk-low-stock',
      renotify: true,
      data: { url: payload.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
