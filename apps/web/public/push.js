self.addEventListener('push', (event) => {
  const message = event.data?.text() || 'Riwaq';
  event.waitUntil(
    self.registration.showNotification('Riwaq · رواق', {
      body: message,
      icon: 'icons/icon-192.png',
      tag: 'riwaq-daily',
    }),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow(self.registration.scope));
});
