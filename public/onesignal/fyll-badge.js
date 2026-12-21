// Adds one to the app icon's number when a push arrives while Fyll is closed or in the background.
// OneSignal still shows the notification itself. The app saves the real number each time it is open
// (src/lib/app-icon-badge.ts); with no saved number (signed out, or the partner portal) this does nothing.
function fyllNextBadgeCount() {
  return new Promise((resolve) => {
    const request = indexedDB.open('fyll-badge', 1);
    request.onupgradeneeded = () => { request.result.createObjectStore('badge'); };
    request.onerror = () => resolve(null);
    request.onsuccess = () => {
      const db = request.result;
      let next = null;
      const tx = db.transaction('badge', 'readwrite');
      const store = tx.objectStore('badge');
      const saved = store.get('count');
      saved.onsuccess = () => {
        if (typeof saved.result !== 'number') return;
        next = saved.result + 1;
        store.put(next, 'count');
      };
      tx.oncomplete = () => { db.close(); resolve(next); };
      tx.onerror = tx.onabort = () => { db.close(); resolve(null); };
    };
  });
}

async function fyllBumpBadge() {
  try {
    if (!('setAppBadge' in self.navigator)) return;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (windows.some((client) => client.visibilityState === 'visible')) return;
    const next = await fyllNextBadgeCount();
    if (next !== null) await self.navigator.setAppBadge(next);
  } catch (error) {
    // Never let the badge get in the way of the notification.
  }
}

self.addEventListener('push', (event) => { event.waitUntil(fyllBumpBadge()); });
