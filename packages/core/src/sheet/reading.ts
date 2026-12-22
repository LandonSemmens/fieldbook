/**
 * The one result format every day-sheet reader returns. Today that is his own
 * Claude or Gemini app: he pastes the answer (paste.ts). In Phase 4 the
 * connector hands the same thing straight to toReading().
 *
 * A reading is what is WRITTEN on the paper, cell by cell. Nothing is sorted
 * out here ("Pos", "CB Monday" and "IDK" stay as written): clean.ts does that,
 * once, for every reader.
 */
import type { ISODate } from '../dates';
import { isISODate } from '../dates';
import { READERS } from '../schema';

export type Reader = (typeof READERS)[number];

/** Written columns, left to right. `time` is only what he wrote by hand in or over the time box. */
export const CELLS = ['time', 'name', 'address', 'phone', 'sponsor', 'notes'] as const;
export type CellKey = (typeof CELLS)[number];

export interface Cell {
  /** As written. Empty when nothing is written. */
  text: string;
  /** 0 to 1: how sure the reader is. */
  confidence: number;
}

/** A point on the photo, 0 to 1 from its top left corner. */
export type Point = readonly [x: number, y: number];
/** A row's corners on the photo: top left, top right, bottom right, bottom left. Photos are never perfectly straight. */
export type Quad = readonly [Point, Point, Point, Point];

export interface ReadRow {
  /** The printed label, like "5pm-6pm" or "8am-9am". */
  slot: string;
  cells: Record<CellKey, Cell>;
  /** Where the row sits in the photo. Null when the reader can't say. */
  box: Quad | null;
}

export interface SheetReading {
  format: 'fieldbook-sheet';
  version: 1;
  reader: Reader;
  /** Which model, when the reader says. */
  model: string | null;
  readAt: string;
  /** The date at the top of the sheet, when one is written. */
  sheetDate: ISODate | null;
  /** Only rows with something written on them, top to bottom. */
  rows: ReadRow[];
  /** Things to tell him before he checks the rows, in plain words. */
  warnings: string[];
}

export class ReadingError extends Error {
  override name = 'ReadingError';
}

export const isBlankRow = (row: ReadRow) => CELLS.every((c) => !row.cells[c].text.trim());

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Above and below the "Check" line (clean.ts): the reader only says which fields it is unsure of. */
export const SURE = 0.95;
export const UNSURE = 0.4;
/** Nobody writes more than this in one box. A longer one is not from the sheet. */
const CELL_LIMIT = 200;
const ROW_LIMIT = 60;

/** Other names a reader may give a column. */
const ALIASES: Record<string, CellKey | 'slot'> = {
  slot: 'slot', timeslot: 'slot', printedtime: 'slot',
  time: 'time', exacttime: 'time', writtentime: 'time', handwrittentime: 'time',
  name: 'name', names: 'name', fullname: 'name',
  address: 'address', street: 'address', streetaddress: 'address',
  phone: 'phone', phonenumber: 'phone', number: 'phone',
  sponsor: 'sponsor', sponsors: 'sponsor', referredby: 'sponsor',
  notes: 'notes', note: 'notes',
};
export const columnFor = (key: string): CellKey | 'slot' | null => ALIASES[key.toLowerCase().replace(/[^a-z]/g, '')] ?? null;

/** Plain text on one line. Everything in it is data: it is shown and saved, never followed. */
const asText = (v: unknown): string => {
  const raw = typeof v === 'string' ? v : typeof v === 'number' ? String(v) : Array.isArray(v) ? v.map(asText).filter(Boolean).join(' / ') : isObject(v) ? asText(v['text'] ?? v['value']) : '';
  const text = raw.replace(/\s*\r?\n\s*/g, ' / ').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').trim();
  return /^(?:null|none|n\/a|empty|blank|undefined|-+|\u2014)$/i.test(text) ? '' : text.slice(0, CELL_LIMIT);
};

function toQuad(v: unknown): Quad | null {
  if (!Array.isArray(v) || v.length !== 4) return null;
  const ok = v.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && n >= 0 && n <= 1));
  return ok ? (v as unknown as Quad) : null;
}

function toRow(raw: Record<string, unknown>): { row: ReadRow; saidUnsure: boolean } {
  const cells = Object.fromEntries(CELLS.map((c) => [c, { text: '', confidence: SURE }])) as Record<CellKey, Cell>;
  let slot = '';
  const given = isObject(raw['cells']) ? { ...raw, ...raw['cells'] } : raw;
  for (const [key, value] of Object.entries(given)) {
    const c = columnFor(key);
    if (c === 'slot') slot = asText(value);
    else if (c) {
      const sure = isObject(value) && typeof value['confidence'] === 'number' ? Math.max(0, Math.min(1, value['confidence'])) : SURE;
      cells[c] = { text: asText(value), confidence: sure };
    }
  }
  const unsure = raw['unsure'] ?? raw['uncertain'] ?? raw['check'];
  const list = Array.isArray(unsure) ? unsure : typeof unsure === 'string' ? unsure.split(/[,;]/) : null;
  for (const u of list ?? []) {
    const c = columnFor(asText(u));
    if (c === 'slot') cells.time.confidence = UNSURE;
    else if (c) cells[c].confidence = UNSURE;
  }
  // A question mark is another way of saying it. "IDK" is his own word, not the reader's.
  for (const c of CELLS)
    if (/\(\?\)|\[\?\]|\?{2,}|\w\?(?=\s|$)/.test(cells[c].text)) cells[c] = { text: cells[c].text.replace(/\s*[([]?\?+[)\]]?/g, ' ').trim(), confidence: UNSURE };
  // A reader that puts the printed label under "time".
  if (/\d\s*(?:am|pm)?\s*[-\u2013\u2014]\s*\d/i.test(cells.time.text)) {
    slot ||= cells.time.text;
    cells.time = { text: '', confidence: cells.time.confidence };
  }
  return { row: { slot, cells, box: toQuad(raw['box']) }, saidUnsure: list !== null };
}

/**
 * Turns whatever a reader sent back into a reading, or says in plain words what
 * is wrong. The one way in: a paste today, the connector in Phase 4.
 */
export function toReading(raw: unknown, from: { reader: Reader; model?: string | null; readAt: string }): SheetReading {
  // A list of rows, {rows: [...]}, or either one wrapped once more ({"sheet": {...}}).
  let body: unknown = Array.isArray(raw) ? { rows: raw } : raw;
  if (isObject(body) && !Array.isArray(body['rows'])) {
    const inside = Object.values(body).find((v) => (isObject(v) && Array.isArray(v['rows'])) || (Array.isArray(v) && v.some(isObject)));
    body = Array.isArray(inside) ? { ...body, rows: inside } : (inside ?? body);
  }
  if (!isObject(body) || !Array.isArray(body['rows'])) throw new ReadingError('There are no rows in that answer. Copy the whole answer and paste it again.');
  if (body['rows'].length > ROW_LIMIT) throw new ReadingError(`That has more than ${ROW_LIMIT} rows. Do one sheet at a time.`);

  const read = body['rows'].filter(isObject).map(toRow);
  const rows = read.filter(({ row }) => !isBlankRow(row));
  if (!rows.length) throw new ReadingError('The answer has no rows with anything written on them. Check that the photo went with it, then ask again.');
  const warnings: string[] = [];
  if (!rows.some((r) => r.saidUnsure)) warnings.push('The answer didn\u2019t say which fields it was unsure of. Look at every field.');

  const day = asText(body['sheetDate'] ?? body['date']).slice(0, 10);
  return {
    format: 'fieldbook-sheet',
    version: 1,
    reader: from.reader,
    model: from.model ?? null,
    readAt: from.readAt,
    sheetDate: isISODate(day) ? day : null,
    rows: rows.map((r) => r.row),
    warnings,
  };
}
