self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {
    title: 'Velvet Hour — Live Moment 📸',
    body: 'Time to share a small real-life snapshot of this hour.',
    url: '/live-moments?capture=1',
  };
  try {
    const parsed = event.data.json();
    payload = { ...payload, ...parsed };
  } catch {
    payload.body = event.data.text() || payload.body;
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag || 'velvet-hour-live-moment',
      data: { url: payload.url || '/live-moments?capture=1' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) ||
    '/live-moments?capture=1';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientsList) => {
        for (const client of clientsList) {
          if ('focus' in client) {
            client.navigate(targetUrl);
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
