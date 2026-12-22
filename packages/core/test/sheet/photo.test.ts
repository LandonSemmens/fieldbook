/** Finding the ruled lines and lining rows up, on a drawn sheet: tilted, shaded and scribbled on. */
import { describe, expect, it } from 'vitest';
import { BLANK_INK, findTable, type Gray, type Table } from '../../src/sheet/grid';
import { placeRows } from '../../src/sheet/place';
import type { Quad } from '../../src/sheet/reading';
import { readRow } from './helpers';

/** `written`: which rows (1 = first under the header) have writing. */
function drawSheet(rows: number, written: readonly number[], tilt: number): Gray {
  const [width, height] = [1400, 900];
  const data = new Uint8ClampedArray(width * height);
  // A shadow across the page.
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[y * width + x] = 215 - (x / width) * 90;
  const dot = (x: number, y: number) => {
    const yy = Math.round(y + (x - width / 2) * tilt);
    if (yy >= 0 && yy < height) data[yy * width + Math.round(x)] = 40;
  };
  const [x0, x1, top, rowH] = [90, 1290, 90, 48];
  for (let r = 0; r <= rows + 1; r++) for (let x = x0; x < x1; x++) for (let k = 0; k < 3; k++) dot(x, top + r * rowH + k);
  for (const c of [0.12, 0.285, 0.47, 0.615, 0.765]) for (let y = top; y < top + (rows + 1) * rowH; y++) for (let k = 0; k < 3; k++) dot(x0 + (x1 - x0) * c + k, y);
  for (const r of written)
    for (let i = 0; i < 40; i++) {
      const x = 260 + i * 18;
      for (let y = 12; y < 36; y++) for (let k = 0; k < 2; k++) dot(x + k + (y % 7), top + r * rowH + y);
    }
  return { data, width, height };
}

describe('finding the table', () => {
  for (const tilt of [0, 0.02, -0.03])
    it(`finds every row and the written ones at a tilt of ${tilt}`, () => {
      const t = findTable(drawSheet(14, [2, 5, 7, 8], tilt))!;
      expect(t.rows).toHaveLength(15);
      expect(t.columns[3]).toHaveLength(5);
      expect(t.ink.map((n, i) => (i > 0 && n > BLANK_INK ? i : 0)).filter(Boolean)).toEqual([2, 5, 7, 8]);
      const [tl, tr] = t.rows[5]!;
      expect(Math.sign(Math.round((tr[1] - tl[1]) * 100))).toBe(Math.sign(tilt));
    });
  it('says so when there is no table', () => {
    expect(findTable({ data: new Uint8ClampedArray(400 * 300).fill(200), width: 400, height: 300 })).toBeNull();
  });
});

const box = (i: number): Quad => [[0, i / 20], [1, i / 20], [1, (i + 1) / 20], [0, (i + 1) / 20]];
const table = (inks: Record<number, number>, rows = 14): Table => ({
  rows: Array.from({ length: rows + 1 }, (_, i) => box(i)),
  ink: Array.from({ length: rows + 1 }, (_, i) => inks[i] ?? 0.001),
  columns: Array.from({ length: rows + 1 }, () => []),
});

describe('lining rows up with the photo', () => {
  const five = readRow('5pm-6pm', { name: 'Jamal Price' });
  const five2 = readRow('5pm-6pm', { name: 'Dana Whitfield' });
  const eight = readRow('8pm-9pm', { name: 'Will Ames' });
  it('uses the printed slot and the order', () => {
    // Weekday rows: 1-2 are 12 to 3, 7-8 are 5 to 6, 13-14 are 8 to 9.
    const { rows, leftOut } = placeRows([five, five2, eight], table({ 7: 0.09, 8: 0.09, 14: 0.1 }));
    expect(rows.map((r) => [r.cells.name.text, r.box?.[0][1]])).toEqual([['Jamal Price', 7 / 20], ['Dana Whitfield', 8 / 20], ['Will Ames', 14 / 20]]);
    expect(leftOut).toBe(0);
  });
  it('shows a written row the reader left out, but not a speck', () => {
    const { rows, leftOut } = placeRows([eight], table({ 5: 0.08, 7: 0.01, 14: 0.1 }));
    expect(leftOut).toBe(1);
    expect(rows[0]).toMatchObject({ slot: '4pm-5pm', box: box(5) });
    expect(rows).toHaveLength(2);
  });
  it('knows a Saturday sheet by its 16 rows', () => {
    const { rows } = placeRows([readRow('8am-9am', { name: 'Brianna Cole' })], table({ 1: 0.1, 9: 0.1 }, 16));
    expect(rows.map((r) => r.slot)).toEqual(['8am-9am', '12pm-1pm']);
  });
  it('keeps every row when the photo can’t be lined up', () => {
    expect(placeRows([five, eight], null).rows).toEqual([five, eight]);
    expect(placeRows([five, eight], table({ 1: 0.1 }, 11)).rows).toEqual([five, eight]);
    // Three in one slot, and a label nobody can read.
    const odd = readRow('?', { name: 'Tina Park' });
    expect(placeRows([five, five2, eight, odd], table({ 7: 0.1, 14: 0.1 })).rows).toHaveLength(4);
  });
});
