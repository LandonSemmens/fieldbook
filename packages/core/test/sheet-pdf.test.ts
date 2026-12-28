import { describe, expect, it } from 'vitest';
import type { PrintRow } from '../src/printsheet';
import { sheetFileName, type SheetPage, sheetPdf } from '../src/sheet-pdf';

const row = (over: Partial<PrintRow> = {}): PrintRow => ({ time: '5pm-6pm', exact: '', name: '', addr: '', phone: '', sponsor: '', notes: '', ...over }) as PrintRow;
const page = (rows: PrintRow[], over: Partial<SheetPage> = {}): SheetPage => ({ rows, dateLine: 'Monday, Dec 28, 2026', madeLine: 'Dec 27, 2026', name: 'Morgan Ellis', why: '', ...over });

describe('the sheet as a file', () => {
  it('is plain ASCII, and every part is where its table says', () => {
    const f = sheetPdf([page([row({ name: 'Jos\u00e9 O\u2019Neil (Pos) \u{1f600}', exact: '5:30' })]), page([row()])]);
    expect(f).toMatch(/^%PDF-1\.4\n[\n -~]*%%EOF\n$/);
    const table = Number(/startxref\n(\d+)/.exec(f)![1]);
    expect(f.slice(table, table + 4)).toBe('xref');
    const starts = [...f.slice(table).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(starts).toHaveLength(9);
    starts.forEach((s, i) => expect(f.slice(s).startsWith(`${i + 1} 0 obj\n`)).toBe(true));
    for (const m of f.matchAll(/\/Length (\d+) >>\nstream\n/g)) expect(f.slice(m.index + m[0].length + Number(m[1])).startsWith('\nendstream')).toBe(true);
    expect(f).toContain("(Jos\\351 O'Neil \\(Pos\\))");
    expect(f).toContain('/Count 2');
  });
  it('works with nobody on it, and with no day', () => {
    expect(sheetPdf([page([row(), row()])])).toContain('(5pm-6pm)');
    expect(sheetFileName([page([])])).toBe('Day sheet, Monday, Dec 28, 2026.pdf');
    expect(sheetFileName([page([], { dateLine: '' })])).toBe('Day sheet.pdf');
  });
  it('keeps every word of long notes, inside the page', () => {
    const words = Array.from({ length: 60 }, (_, i) => `word${i}`);
    const f = sheetPdf([page(Array.from({ length: 21 }, () => row({ notes: words.join(' ') })))]);
    for (const w of words) expect(f).toMatch(new RegExp(`\\b${w}\\b`));
    for (const m of f.matchAll(/ ([\d.-]+) Td /g)) expect(Number(m[1])).toBeGreaterThan(0);
  });
});
