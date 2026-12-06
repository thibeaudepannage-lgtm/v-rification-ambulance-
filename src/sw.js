// Service worker : met toute l'application en cache pour un fonctionnement 100 % hors connexion.
import { precacheAndRoute, createHandlerBoundToURL, cleanupOutdatedCaches } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { clientsClaim } from 'workbox-core';
import { pushOutbox } from './lib/syncCore.js';

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// Toutes les pages (/, /v/conducteur, /chef…) sont servies depuis le cache, même sans réseau.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//] }));

// Android/Chrome : synchronisation en arrière-plan, même application fermée.
self.addEventListener('sync', (event) => {
  if (event.tag === 'vsav-sync') {
    event.waitUntil(
      pushOutbox().then((r) => {
        if (r.restants > 0) throw new Error('restant'); // le navigateur réessaiera plus tard
      })
    );
  }
});

// Notifications : signalements du service, péremptions
self.addEventListener('push', (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = { body: event.data && event.data.text() };
  }
  event.waitUntil(
    self.registration.showNotification(d.title || 'VSAV 082', {
      body: d.body || '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: d.tag,
      data: { url: d.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) {
          c.navigate(url).catch(() => {});
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
