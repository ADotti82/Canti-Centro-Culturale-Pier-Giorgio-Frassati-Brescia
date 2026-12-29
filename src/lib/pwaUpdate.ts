import {registerSW} from 'virtual:pwa-register';

let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | null = null;

export function initServiceWorker(): void {
  updateSWFn = registerSW({
    immediate: true,
    onOfflineReady() {
      // Offline cache ready
    },
  });
}

/**
 * Forces a fresh PWA update by updating service workers, clearing static asset caches,
 * and reloading the app — while preserving 100% of user localStorage (favorites, setlists, settings).
 */
export async function forcePWAUpdate(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map(async (reg) => {
          try {
            await reg.update();
            if (reg.waiting) {
              reg.waiting.postMessage({type: 'SKIP_WAITING'});
            }
          } catch {
            // Ignore individual SW update errors
          }
        }),
      );
    }

    if ('caches' in window) {
      const cacheNames = await window.caches.keys();
      await Promise.all(cacheNames.map((name) => window.caches.delete(name)));
    }

    if (updateSWFn) {
      await updateSWFn(true);
    }
  } finally {
    // Hard reload preserving the current URL and user localStorage
    window.location.reload();
  }
}
