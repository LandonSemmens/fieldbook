import { describe, expect, it, vi } from 'vitest';
import { copyForGroupMe, copyWords, GROUPME_URL, groupMeBridge } from '../src/groupme';

const phone = (installed: boolean, openFails = false) => ({
  canOpenUrl: vi.fn(async () => ({ value: installed })),
  openUrl: vi.fn(async () => {
    if (openFails) throw new Error('no');
  }),
});

describe('Copy also opens GroupMe on the iPhone', () => {
  it('copies first, then opens GroupMe when it is installed', async () => {
    const app = phone(true);
    const order: string[] = [];
    const copy = vi.fn(async () => (order.push('copy'), true));
    app.openUrl.mockImplementation(async () => void order.push('open'));
    const r = await copyForGroupMe('Met with a couple', groupMeBridge(app), copy);
    expect(r).toEqual({ copied: true, groupMe: 'opened' });
    expect(order).toEqual(['copy', 'open']);
    expect(app.openUrl).toHaveBeenCalledWith({ url: GROUPME_URL });
    expect(copyWords(r)).toMatch(/GroupMe is open/);
  });

  it('still copies and says so when GroupMe is not installed', async () => {
    const app = phone(false);
    const r = await copyForGroupMe('hi', groupMeBridge(app), async () => true);
    expect(r).toEqual({ copied: true, groupMe: 'missing' });
    expect(app.openUrl).not.toHaveBeenCalled();
    expect(copyWords(r)).toMatch(/Copied\. GroupMe didn’t open/);
  });

  it('treats a failing open as missing, never as a crash', async () => {
    const r = await copyForGroupMe('hi', groupMeBridge(phone(true, true)), async () => true);
    expect(r.groupMe).toBe('missing');
  });

  it('does not open GroupMe when the copy failed', async () => {
    const app = phone(true);
    const r = await copyForGroupMe('hi', groupMeBridge(app), async () => false);
    expect(r).toEqual({ copied: false, groupMe: 'off' });
    expect(app.openUrl).not.toHaveBeenCalled();
    expect(copyWords(r)).toMatch(/Couldn’t copy/);
  });

  it('on the PC and the web only copies', async () => {
    const r = await copyForGroupMe('hi', null, async () => true);
    expect(r).toEqual({ copied: true, groupMe: 'off' });
    expect(copyWords(r)).toBeNull();
  });
});
