/** What he tapped outside the app: a widget or the live card (a link), or one of Fieldbook's own buttons (an action). */
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { openBox, parseAction, parseOpen } from '@fieldbook/ui/widgets/open';
import { FieldbookLive } from './live';

export const phoneOpens = openBox();

const LAUNCH = 'fieldbook.launch';

if (Capacitor.isNativePlatform()) {
  let last = { url: '', at: 0 };
  const open = (url: string) => {
    // Opening from nothing can hand over the same link twice: as an event and as the launch link.
    if (url === last.url && Date.now() - last.at < 3000) return;
    last = { url, at: Date.now() };
    phoneOpens.put(parseOpen(url));
  };
  void App.addListener('appUrlOpen', ({ url }) => open(url));
  // Kept for this run of the app: the page can reload (an update) without being opened again.
  if (!sessionStorage.getItem(LAUNCH)) {
    sessionStorage.setItem(LAUNCH, '1');
    void App.getLaunchUrl().then((l) => l?.url && open(l.url));
  }
  const act = () =>
    void FieldbookLive.takeAction()
      .then(({ action }) => action && phoneOpens.put(parseAction(action)))
      .catch(() => {});
  void FieldbookLive.addListener('action', act);
  act();
} else if (import.meta.env.DEV) {
  // On this PC: ?open=fieldbook://stop/abc or ?do=copy-last
  const q = new URLSearchParams(location.search);
  phoneOpens.put(parseOpen(q.get('open') ?? '') ?? parseAction(q.get('do') ?? ''));
}
