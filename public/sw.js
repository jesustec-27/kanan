// Service worker de Kanan Lu'um: solo recibe notificaciones (no guarda copias
// de la app). El mensaje lo arma la ingesta con compartido/notificaciones.ts.
self.addEventListener('push', (evento) => {
  let m = {};
  try {
    m = evento.data ? evento.data.json() : {};
  } catch {
    m = { cuerpo: evento.data ? evento.data.text() : '' };
  }
  evento.waitUntil(
    self.registration.showNotification(m.titulo || "Kanan Lu'um", {
      body: m.cuerpo || 'There is a new project under public consultation.',
      icon: '/icono-192.png',
      lang: 'en',
      // Un mismo aviso no se apila dos veces.
      tag: m.url || 'kanan',
      data: { url: m.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  evento.waitUntil(self.clients.openWindow(evento.notification.data.url));
});
