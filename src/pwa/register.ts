/**
 * Registers the generated Workbox service worker (`sw.js`) strictly in Web/PWA builds.
 * In desktop AppImage builds (`VITE_APP_TARGET=desktop`), registration is disabled and
 * any stray service worker is avoided so loopback HTTP always serves fresh local files.
 */
export function registerIsobarServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  const env = (import.meta as { env?: Record<string, string | boolean | undefined> }).env;
  const target = env?.VITE_APP_TARGET;
  const pwaEnabled = env?.VITE_ENABLE_PWA === 'true';

  if (target === 'desktop' || !pwaEnabled) {
    return;
  }

  const base = typeof env?.BASE_URL === 'string' && env.BASE_URL.length > 0 ? env.BASE_URL : '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const swUrl = `${normalizedBase}sw.js`;

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(swUrl, { scope: normalizedBase })
      .then((registration) => {
        if (registration.active && navigator.serviceWorker.controller) {
          window.dispatchEvent(new CustomEvent('isobar:sw-offline-ready'));
        }

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed') {
              if (navigator.serviceWorker.controller) {
                window.dispatchEvent(
                  new CustomEvent('isobar:sw-need-refresh', {
                    detail: {
                      update: () => {
                        installing.postMessage({ type: 'SKIP_WAITING' });
                        window.location.reload();
                      },
                    },
                  })
                );
              } else {
                window.dispatchEvent(new CustomEvent('isobar:sw-offline-ready'));
              }
            }
          });
        });
      })
      .catch(() => {
        /* Fail silently in restricted/dev contexts without claiming offline ready */
      });
  });
}
