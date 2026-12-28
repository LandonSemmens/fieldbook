import { readFileSync } from 'node:fs';
import type { SyncState } from '@fieldbook/core/sync/store';
import { describe, expect, it } from 'vitest';
import { headline, pillWords } from '../src/online/words';

const gone = (more: Partial<SyncState> = {}): SyncState => ({ is: 'offline', waiting: 0, why: null, notes: [], lastSynced: null, signal: true, said: null, ...more });

describe('saying it is offline', () => {
  it('only when the device has no internet', () => {
    expect(pillWords(gone())).toBe('Reconnecting');
    expect(pillWords(gone({ waiting: 2 }))).toBe('Reconnecting, 2 waiting');
    expect(headline(gone(), 0)).not.toMatch(/signal/i);
    expect(pillWords(gone({ signal: false }))).toBe('Offline');
    expect(headline(gone({ signal: false }), 1)).toBe('No signal. 1 change safe on this device');
  });
});

describe('the phone never zooms', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  it('the page says so', () => {
    expect(read('../../../apps/ios/index.html')).toMatch(/maximum-scale=1, user-scalable=no/);
    expect(read('../../../apps/web/index.html')).toMatch(/maximum-scale=1/);
  });
  it('and no typing box goes under 16px, whatever the text size: that is what makes an iPhone zoom in', () => {
    const css = read('../src/fieldbook.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const boxes = [...css.matchAll(/(\.fb-phone [^{}]*(?:\.fb-field|__input)[^{}]*)\{([^}]*)\}/g)].filter(([, , body]) => /font-size/.test(body!));
    expect(boxes.length).toBeGreaterThan(2);
    for (const [, name, body] of boxes) expect(body, name).toMatch(/font-size: max\(16px,/);
  });
});
