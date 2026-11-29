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
