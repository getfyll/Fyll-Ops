import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

// The web app remembers the last number here so the push worker (public/onesignal/fyll-badge.js) can add to it
// while the app is closed. Keep the names the same in both files.
const DB_NAME = 'fyll-badge';
const STORE = 'badge';
const KEY = 'count';

// null = signed out: forget the number, so the worker leaves the icon alone.
const rememberForPushWorker = (count: number | null): Promise<void> => new Promise((resolve) => {
  if (typeof indexedDB === 'undefined') {
    resolve();
    return;
  }
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => { request.result.createObjectStore(STORE); };
  request.onerror = () => resolve();
  request.onsuccess = () => {
    const db = request.result;
    const done = () => { db.close(); resolve(); };
    try {
      const tx = db.transaction(STORE, 'readwrite');
      if (count === null) tx.objectStore(STORE).delete(KEY);
      else tx.objectStore(STORE).put(count, KEY);
      tx.oncomplete = done;
      tx.onerror = done;
      tx.onabort = done;
    } catch {
      done();
    }
  };
});

// Puts a number on the installed app's icon. Browsers and phones without badges skip it.
export const setAppIconBadge = async (count: number | null): Promise<void> => {
  const value = Math.max(0, count ?? 0);
  try {
    if (Platform.OS !== 'web') {
      await Notifications.setBadgeCountAsync(value);
      return;
    }
    if (typeof navigator === 'undefined') return;
    await rememberForPushWorker(count === null ? null : value);
    if (value > 0) await navigator.setAppBadge?.(value);
    else await navigator.clearAppBadge?.();
  } catch {
    // Not supported or notifications not allowed.
  }
};
