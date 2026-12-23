// Notices of the WorkEasy on a device whose site is closed (plan FD-10). The service worker that vite-plugin-pwa
// generates imports this file (pwa.config.ts). It stores nothing and asks the network for nothing.

// The only screens a notice may open: the same list as NOTIFICATION_ROUTES in
// supabase/functions/_shared/notifications.ts (test/platform/push-sw.test.ts compares them)
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const ROUTES = [
  new RegExp(`^/pedidos/${UUID}$`),
  new RegExp(`^/atendimentos/${UUID}$`),
  new RegExp(`^/pro/pedidos(\\?pedido=${UUID})?$`),
  /^\/pro\/cadastro$/,
  /^\/corridas$/,
  /^\/motorista$/,
];
const safeRoute = route => (typeof route === 'string' && ROUTES.some(pattern => pattern.test(route)) ? route : '/');

self.addEventListener('push', event => {
  let message = {};
  try {
    message = event.data?.json() ?? {};
  } catch {
    // Not one of ours: the browser still requires something on the screen
  }
  event.waitUntil(
    self.registration.showNotification(typeof message.title === 'string' ? message.title : 'WorkEasy', {
      body: typeof message.body === 'string' ? message.body : 'Toque para ver no WorkEasy.',
      tag: typeof message.tag === 'string' ? message.tag : undefined,
      icon: '/icons/icon-192.png',
      lang: 'pt-BR',
      data: { route: safeRoute(message.route) },
    }),
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL(safeRoute(event.notification.data?.route), self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // A screen that is already there comes to the front. Another one is left alone: it may hold a form being filled in
      const open = windows.find(client => client.url === url);
      if (open) return open.focus();
      return self.clients.openWindow(url);
    })(),
  );
});
