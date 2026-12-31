/**
 * Every color pair the app uses, measured from fieldbook.css in light and dark.
 * Text needs 4.5:1, control edges and state fills need 3:1 (WCAG AA).
 * The numbers in design/DESIGN.md come from here: CONTRAST_TABLE=1 npm run test -w @fieldbook/ui
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const src = new URL('../src/', import.meta.url);
const css = readFileSync(new URL('fieldbook.css', src), 'utf8').replace(/\r\n/g, '\n');

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  expect(start, selector).toBeGreaterThan(-1);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return Object.fromEntries([...body.matchAll(/--fb-([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1]!, m[2]!]));
}

const light = tokens(".fb-live,\n.fb-print {");
const dark = { ...light, ...tokens(":root[data-theme='dark'] {") };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const TEXT: [fg: string, bg: string][] = [
  ['ink', 'paper'], ['ink', 'surface'], ['ink', 'sand'],
  ['muted', 'paper'], ['muted', 'surface'], ['muted', 'sand'],
  ['surface', 'ink'], // selected: tabs, segments, menu, primary buttons
  ['blue', 'paper'], ['blue', 'surface'],
  ['blue-deep', 'blue-tint'],
  ['red', 'paper'], ['red', 'surface'],
  ['red-deep', 'red-tint'], ['red-deep', 'surface'],
  ['booked-green', 'paper'], ['booked-green', 'surface'],
  ['green-deep', 'green-tint'], ['green-deep', 'paper'],
  ['amber-ink', 'amber-tint'], ['amber-ink', 'surface'],
  ['on-fill', 'blue-fill'], ['on-fill', 'green-fill'],
];
const EDGES: [fg: string, bg: string][] = [
  ['edge', 'paper'], ['edge', 'surface'],
  ['ink', 'surface'], ['ink', 'paper'], // the selected fill against what is around it
  ['blue-fill', 'surface'], ['blue-fill', 'paper'],
  ['green-fill', 'surface'], ['green-fill', 'paper'],
  ['blue', 'blue-tint'], ['booked-green', 'green-tint'], ['red', 'red-tint'],
  ['amber', 'surface'],
  ['knob', 'green-fill'], ['knob', 'edge'],
];

if (process.env.CONTRAST_TABLE) {
  const row = ([fg, bg]: [string, string]) => `| ${fg} on ${bg} | ${ratio(light[fg]!, light[bg]!).toFixed(1)} | ${ratio(dark[fg]!, dark[bg]!).toFixed(1)} |`;
  console.log(['| Text | Light | Dark |', '|---|---|---|', ...TEXT.map(row), '', '| Edge or fill | Light | Dark |', '|---|---|---|', ...EDGES.map(row)].join('\n'));
}

describe.each([['light', light], ['dark', dark]] as const)('%s', (_, t) => {
  it.each(TEXT)('text: %s on %s is 4.5:1 or better', (fg, bg) => {
    expect(ratio(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(EDGES)('edge: %s on %s is 3:1 or better', (fg, bg) => {
    expect(ratio(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(3);
  });
});

describe('theme rules', () => {
  it('dark changes every color except the printed sheet’s ink and white', () => {
    const own = tokens(":root[data-theme='dark'] {");
    const kept = Object.keys(light).filter((k) => !(k in own));
    expect(kept.sort()).toEqual(['knob', 'logo-band', 'logo-cover', 'logo-label', 'logo-spine', 'on-fill', 'print-ink']);
  });

  it('no component has a hard-coded color', () => {
    const rules = css.slice(css.indexOf('/* tokens end */'));
    expect(rules).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
    for (const dir of ['components/', 'screens/'])
      for (const f of readdirSync(new URL(dir, src)))
        expect({ f, hit: readFileSync(new URL(dir + f, src), 'utf8').match(/['"]#[0-9a-f]{3,8}['"]|rgba?\(/i) }).toEqual({ f, hit: null });
  });
});

// Settings, Look: every accent he can pick, in light and in dark, must pass the same pairs the blue does.
import { ACCENTS, STYLES } from '@fieldbook/core/settings';

const STYLE_SETS = STYLES.filter((s) => s !== 'paper').map((s) => {
  const isDark = s === 'navy';
  return [s, { ...(isDark ? dark : light), ...tokens(isDark ? `:root[data-theme='dark'][data-style='${s}'] {` : `:root:not([data-theme='dark'])[data-style='${s}'] {`) }, isDark] as const;
});
describe.each(STYLE_SETS)('style %s', (_, t, isDark) => {
  // In each accent too: a color he picked has to work in every style.
  const sets = ACCENTS.map((a) => [a, a === 'blue' ? t : { ...t, ...tokens(isDark ? `:root[data-theme='dark'][data-accent='${a}'] {` : `:root:not([data-theme='dark'])[data-accent='${a}'] {`) }] as const);
  describe.each(sets)('in %s', (_a, c) => {
    it.each(TEXT)('text: %s on %s is 4.5:1 or better', (fg, bg) => {
      expect(ratio(c[fg]!, c[bg]!)).toBeGreaterThanOrEqual(4.5);
    });
    it.each(EDGES)('edge: %s on %s is 3:1 or better', (fg, bg) => {
      expect(ratio(c[fg]!, c[bg]!)).toBeGreaterThanOrEqual(3);
    });
  });
});

describe.each(ACCENTS.filter((a) => a !== 'blue'))('accent %s', (accent) => {
  const lightSet = { ...light, ...tokens(`:root:not([data-theme='dark'])[data-accent='${accent}'] {`) };
  const darkSet = { ...dark, ...tokens(`:root[data-theme='dark'][data-accent='${accent}'] {`) };
  const BLUE_TEXT = TEXT.filter(([fg, bg]) => fg.startsWith('blue') || (fg === 'on-fill' && bg === 'blue-fill'));
  const BLUE_EDGES = EDGES.filter(([fg, bg]) => fg.startsWith('blue') || bg.startsWith('blue'));
  describe.each([['light', lightSet], ['dark', darkSet]] as const)('%s', (_, t) => {
    it.each(BLUE_TEXT)('text: %s on %s is 4.5:1 or better', (fg, bg) => {
      expect(ratio(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(4.5);
    });
    it.each(BLUE_EDGES)('edge: %s on %s is 3:1 or better', (fg, bg) => {
      expect(ratio(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(3);
    });
    it('changes all four blues, so nothing is left blue on a teal page', () => {
      for (const k of ['blue', 'blue-deep', 'blue-tint', 'blue-fill']) expect(t[k]).not.toBe((t === lightSet ? light : dark)[k]);
    });
  });
});
