/**
 * The one result format every day-sheet reader returns: Apple's on-device
 * reader, the PC model, Gemini, an AI app he pastes from, or him typing.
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
  /** Which model, for the accuracy test: "qwen3-vl-8b". */
  model: string | null;
  readAt: string;
  /** The date at the top of the sheet, when one is written. */
  sheetDate: { day: ISODate; confidence: number } | null;
  /** Only rows with something written on them, top to bottom. */
  rows: ReadRow[];
}

export class ReadingError extends Error {
  override name = 'ReadingError';
}

export const isBlankRow = (row: ReadRow) => CELLS.every((c) => !row.cells[c].text.trim());

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

function toCell(v: unknown, fallback: number): Cell {
  if (typeof v === 'string') return { text: v.trim(), confidence: fallback };
  if (typeof v === 'number') return { text: String(v), confidence: fallback };
  if (isObject(v)) {
    const text = typeof v['text'] === 'string' || typeof v['text'] === 'number' ? String(v['text']).trim() : '';
    const c = v['confidence'];
    return { text, confidence: typeof c === 'number' && Number.isFinite(c) ? clamp01(c) : fallback };
  }
  return { text: '', confidence: fallback };
}

function toQuad(v: unknown): Quad | null {
  if (!Array.isArray(v) || v.length !== 4) return null;
  const points = v.map((p) =>
    Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n))
      ? ([clamp01(p[0] as number), clamp01(p[1] as number)] as const)
      : null,
  );
  return points.every((p) => p !== null) ? (points as unknown as Quad) : null;
}

/** An AI app says nothing about how sure it is. Below the "Check" line on purpose. */
export const UNKNOWN_CONFIDENCE = 0.6;

/**
 * Turns whatever a reader sent back into a reading, or says in plain words what
 * is wrong. Text on the sheet is only ever data: extra keys are dropped.
 */
export function toReading(raw: unknown, from: { reader: Reader; model?: string | null; readAt: string; confidence?: number }): SheetReading {
  const body = Array.isArray(raw) ? { rows: raw } : raw;
  if (!isObject(body) || !Array.isArray(body['rows'])) throw new ReadingError('That has no rows in it. Copy the whole answer and try again.');
  if (body['rows'].length > 60) throw new ReadingError('That has more than 60 rows. One sheet at a time.');
  const fallback = from.confidence ?? UNKNOWN_CONFIDENCE;
  const rows = body['rows'].filter(isObject).map((r): ReadRow => {
    const cells = isObject(r['cells']) ? r['cells'] : r;
    return {
      slot: typeof r['slot'] === 'string' ? r['slot'].trim() : '',
      cells: Object.fromEntries(CELLS.map((c) => [c, toCell(cells[c], fallback)])) as Record<CellKey, Cell>,
      box: toQuad(r['box']),
    };
  });
  const d = body['sheetDate'];
  const day = typeof d === 'string' ? d : isObject(d) && typeof d['day'] === 'string' ? d['day'] : null;
  const dc = isObject(d) && typeof d['confidence'] === 'number' ? clamp01(d['confidence']) : fallback;
  return {
    format: 'fieldbook-sheet',
    version: 1,
    reader: from.reader,
    model: from.model ?? null,
    readAt: from.readAt,
    sheetDate: day && isISODate(day) ? { day, confidence: dc } : null,
    rows: rows.filter((r) => !isBlankRow(r)),
  };
}

/** Pulls the JSON out of a pasted answer: with or without a code fence, or words around it. */
export function readPasted(text: string, readAt: string): SheetReading {
  const start = text.search(/[[{]/);
  const end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  if (start < 0 || end <= start) throw new ReadingError('No answer found in that. Paste the whole reply, starting with the { sign.');
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new ReadingError('Part of the answer is missing. Copy the whole reply and paste it again.');
  }
  const reading = toReading(raw, { reader: 'assistant', readAt });
  if (!reading.rows.length) throw new ReadingError('The answer has no rows with anything written on them.');
  return reading;
}

/** How to read his sheet. Shared by every model, so all of them follow the same rules. */
export const READING_RULES = `The photo shows a printed day sheet with six columns: Time, Name, Address, Phone, Sponsor, Notes. The Time labels are printed; everything else is handwritten.
Copy what is written, letter for letter. Do not fix spelling, do not guess at missing parts and do not explain.
- Keep short forms exactly as written: Pos, P.O.S., CB, IDK, sis.
- Ignore anything scribbled out. If a new number or word is written above or beside the scribble, use the new one.
- Phone numbers are usually ten digits starting with 251, like 251-555-0123.
- "time" is only a time written by hand in or over the Time box, like 5:30. If half of the printed label is crossed out, write the half that is left. A circle means nothing.
- If words sit in two places in one box, separate them with " / ".
- Write "" for an empty box.`;

/** What he copies into the Claude or Gemini app with the photo. */
export const ASSISTANT_PROMPT = `Read the attached photo of my day sheet.
${READING_RULES}
Skip rows with nothing written on them. Answer with only this JSON:
{"sheetDate": "YYYY-MM-DD or null", "rows": [{"slot": "5pm-6pm", "time": "", "name": "", "address": "", "phone": "", "sponsor": "", "notes": ""}]}
"slot" is the printed time label. "sheetDate" is null unless a date is written on the sheet.`;
