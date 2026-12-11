import { Capacitor } from '@capacitor/core';

/**
 * Version 1 of the Android app registered a service worker, which would go on serving
 * that version's files after an update. The records saved on the phone are not touched.
 */
export async function removeOldServiceWorker(): Promise<void> {
  if (!Capacitor.isNativePlatform() || !('serviceWorker' in navigator)) return;
  try {
    const old = await navigator.serviceWorker.getRegistrations();
    await Promise.all(old.map((r) => r.unregister()));
    for (const name of await caches.keys()) if (name.startsWith('ngsw:')) await caches.delete(name);
  } catch {
    // Nothing to clean up, or not allowed: the app works either way.
  }
}
