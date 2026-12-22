/**
 * Puts the reader's rows next to the right place on the photo, and notices
 * writing on the paper that the reader left out. The assistant doesn't say
 * where a row sits; the ruled lines (grid.ts) and the printed slots do.
 */
import { BLANK_INK, type Table } from './grid';
import { parseSlotLabel } from './clean';
import { CELLS, type Quad, type ReadRow, SURE } from './reading';

/** Printed rows on his two sheets, header left out: two per slot. */
const WEEKDAY = [12, 15, 16, 17, 18, 19, 20];
const SATURDAY = [8, 9, 10, 11, 12, 13, 14, 15];
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
const label = (h: number, to: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}-${to % 12 || 12}${to < 12 ? 'am' : 'pm'}`;

/** Clearly written on, not a speck or a shadow. Used before saying a row was left out. */
const SURELY_WRITTEN = 0.03;

export interface Placed {
  rows: ReadRow[];
  /** Rows with writing that the reader didn't return. They are in `rows`, empty, for him to fill in or leave out. */
  leftOut: number;
}

export function placeRows(rows: readonly ReadRow[], table: Table | null): Placed {
  const asIs = { rows: [...rows], leftOut: 0 };
  if (!table) return asIs;
  const bands = table.rows.slice(1).map((box, i) => ({ box, ink: table.ink[i + 1]! }));
  const hours = bands.length === WEEKDAY.length * 2 ? WEEKDAY : bands.length === SATURDAY.length * 2 ? SATURDAY : null;

  if (!hours) {
    // Not every line was found. Only line up when the counts agree.
    const written = bands.filter((b) => b.ink > BLANK_INK);
    return written.length === rows.length ? { rows: rows.map((r, i) => ({ ...r, box: written[i]!.box })), leftOut: 0 } : asIs;
  }

  const out: ReadRow[] = [];
  let leftOut = 0;
  const left = [...rows];
  hours.forEach((h, s) => {
    const here = bands.slice(s * 2, s * 2 + 2).filter((b) => b.ink > BLANK_INK);
    const mine = left.filter((r) => parseSlotLabel(r.slot)?.start === hh(h));
    for (const r of mine) left.splice(left.indexOf(r), 1);
    // A speck can pass for writing. When there are more bands than rows, the ones with more ink win.
    const spare = here.length - mine.length;
    const byInk = [...here].sort((a, b) => a.ink - b.ink);
    const extra = new Set<{ box: Quad; ink: number }>(spare > 0 ? byInk.slice(0, spare) : []);
    let m = 0;
    for (const b of here) {
      if (!extra.has(b)) out.push({ ...mine[m++]!, box: b.box });
      else if (b.ink > SURELY_WRITTEN) {
        leftOut++;
        out.push({
          slot: label(h, h === 12 && hours === WEEKDAY ? 15 : h + 1),
          cells: Object.fromEntries(CELLS.map((c) => [c, { text: '', confidence: SURE }])) as ReadRow['cells'],
          box: b.box,
        });
      }
    }
    // More rows than bands (three in one slot): the rest have no picture of their own.
    for (; m < mine.length; m++) out.push(mine[m]!);
  });
  return { rows: [...out, ...left], leftOut };
}
