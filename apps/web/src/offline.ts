/** Turns on opening with no signal, and moves to a new version at the start of a visit, never in the middle of one. */
export async function startOffline(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js');
    if (reg.waiting && navigator.serviceWorker.controller) {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      reg.waiting.postMessage('switch');
    }
    // An app left open for days still hears about a new version, and has it ready for the next visit.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void reg.update().catch(() => {});
    });
  } catch {
    // Private windows can refuse. It still works with a signal.
  }
}
