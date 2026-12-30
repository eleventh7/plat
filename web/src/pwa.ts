/** Installing PLAT as an app, and keeping what was seen for use without a connection. */
type InstallEvent = Event & { prompt(): Promise<{ outcome: string }> };
let offer: InstallEvent | undefined;

const seen = () => performance.getEntriesByType('resource').map(entry => new URL(entry.name))
  .filter(url => url.origin === location.origin && /^\/(api|images|data)\//.test(url.pathname))
  .map(url => url.pathname + url.search);

export function startPwa(onInstallChange: () => void) {
  // Chrome and Edge announce that the app can be installed. Safari only has its share menu.
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    offer = event as InstallEvent;
    onInstallChange();
  });
  window.addEventListener('appinstalled', () => { offer = undefined; onInstallChange(); });
  // Vite's development server has no built files to keep.
  if (!('serviceWorker' in navigator) || document.querySelector('script[src^="/src/"]')) return;
  const register = async () => {
    try {
      const first = !navigator.serviceWorker.controller;
      await navigator.serviceWorker.register('/sw.js');
      const { active } = await navigator.serviceWorker.ready;
      if (first) setTimeout(() => active?.postMessage({ keep: seen() }), 3000);
    } catch (error) { console.warn('오프라인 저장을 켜지 못했습니다.', error); }
  };
  if (document.readyState === 'complete') void register();
  else window.addEventListener('load', () => void register(), { once: true });
}
export const canInstall = () => offer !== undefined;
export async function install() {
  const event = offer;
  offer = undefined; // The browser accepts each offer only once.
  await event?.prompt();
}
