const CACHE_NAME = 'fyll-pwa-v7';
// On a developer's computer the app's files keep the same names after every change, so serving them
// from the cache shows old code. There the worker caches nothing and clears what it had.
const IS_LOCAL_DEV = /^(localhost|127\.0\.0\.1)$|\.localhost$/.test(self.location.hostname);
const APP_SHELL = [
  '/',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon-180.png',
  '/OneSignalSDK.sw.js',
  '/onesignal/OneSignalSDKWorker.js',
  '/onesignal/OneSignalSDKUpdaterWorker.js',
];

// OneSignal push notifications are handled exclusively by the dedicated OneSignal
// service workers at /onesignal/ scope (OneSignalSDKWorker.js + OneSignalSDKUpdaterWorker.js).
// DO NOT importScripts OneSignal here — doing so causes push events to be processed
// by multiple service workers, resulting in duplicate notifications per message.

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => IS_LOCAL_DEV || key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (IS_LOCAL_DEV) return;
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const responseClone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match('/')))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (!response || response.status !== 200 || response.type !== 'basic') {
            return response;
          }
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
          return response;
        })
        // With nothing cached either, return a real (error) Response: respondWith() throws on undefined.
        .catch(() => cached || Response.error());

      return cached || networkFetch;
    })
  );
});
