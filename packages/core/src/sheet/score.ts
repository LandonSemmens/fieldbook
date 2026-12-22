/**
 * The accuracy test: a reader's sheet against the correct answers, field by
 * field, on what he would see on the review screen. The number that matters
 * most is `silent`: wrong and not marked "Check", so he could miss it.
 *
 * Scores hold no names or text, so they can be shown anywhere. The answers
 * themselves never leave C:\Users\lando\FieldbookData.
 */
import type { ISODate } from '../dates';
import { type FieldKey, FIELDS, type TidyRow, tidyRow } from './clean';
import type { CellKey, ReadRow } from './reading';

export interface AnswerSheet {
  format: 'fieldbook-answers';
  /** False until someone has checked every row against the paper. Scores are provisional until then. */
  checked: boolean;
  /** Which kind of day, so slots line up: any date that fits the sheet. */
  day: ISODate;
  rows: { slot: string; cells: Record<CellKey, string>; box: ReadRow['box'] }[];
}

export interface FieldScore {
  /** Rows compared. */
  of: number;
  right: number;
  /** Not right, but at least 80% of the letters are. */
  close: number;
  /** Wrong and not marked "Check". */
  silent: number;
  /** Right, but marked "Check" anyway. */
  extraChecks: number;
  /** Average letters right, 0 to 1. */
  letters: number;
}

export interface SheetScore {
  fields: Record<FieldKey, FieldScore>;
  all: FieldScore;
  /** Rows on the paper the reader didn't return, and rows it made up. */
  missedRows: number;
  madeUpRows: number;
}

const plain = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');

function distance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j]!;
      prev[j] = Math.min(up + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return prev[b.length]!;
}

/** 1 = the same letters and digits. Capitals, dots and dashes don't count. */
export function likeness(a: string, b: string): number {
  const [x, y] = [plain(a), plain(b)];
  const long = Math.max(x.length, y.length);
  return long === 0 ? 1 : 1 - distance(x, y) / long;
}

/** Order doesn't matter between the pieces of Notes. */
const ordered = (field: FieldKey, s: string) => (field === 'notes' || field === 'sponsor' ? s.split(' · ').map(plain).sort().join(' ') : s);

/** Pairs rows up in order, so one missed row doesn't throw off the rest. */
export function pairRows<T>(truth: readonly T[], got: readonly T[], like: (a: T, b: T) => number): [number | null, number | null][] {
  const n = truth.length;
  const m = got.length;
  const best: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      best[i]![j] = Math.max(best[i + 1]![j]!, best[i]![j + 1]!, best[i + 1]![j + 1]! + like(truth[i]!, got[j]!) - 0.25);
  const out: [number | null, number | null][] = [];
  let [i, j] = [0, 0];
  while (i < n || j < m) {
    if (i < n && j < m && best[i]![j] === best[i + 1]![j + 1]! + like(truth[i]!, got[j]!) - 0.25 && best[i]![j]! > Math.max(best[i + 1]![j]!, best[i]![j + 1]!) - 1e-9) out.push([i++, j++]);
    else if (i < n && (j >= m || best[i + 1]![j]! >= best[i]![j + 1]!)) out.push([i++, null]);
    else out.push([null, j++]);
  }
  return out;
}

const empty = (): FieldScore => ({ of: 0, right: 0, close: 0, silent: 0, extraChecks: 0, letters: 0 });
const ROW_WEIGHT: Partial<Record<FieldKey, number>> = { name: 0.4, address: 0.3, phone: 0.3 };

export function scoreSheet(rows: readonly ReadRow[], answers: Pick<AnswerSheet, 'rows' | 'day'>): SheetScore {
  const truth = answers.rows.map((r) =>
    tidyRow({ slot: r.slot, box: r.box, cells: Object.fromEntries(Object.entries(r.cells).map(([k, text]) => [k, { text, confidence: 1 }])) as ReadRow['cells'] }, answers.day),
  );
  const got = rows.map((r) => tidyRow(r, answers.day));
  const like = (a: TidyRow, b: TidyRow) =>
    Object.entries(ROW_WEIGHT).reduce((sum, [f, w]) => sum + w * likeness(a.fields[f as FieldKey], b.fields[f as FieldKey]), 0);
  const fields = Object.fromEntries(FIELDS.map((f) => [f, empty()])) as Record<FieldKey, FieldScore>;
  let missedRows = 0;
  let madeUpRows = 0;
  for (const [t, g] of pairRows(truth, got, like)) {
    if (t === null) {
      madeUpRows++;
      continue;
    }
    if (g === null) missedRows++;
    for (const f of FIELDS) {
      const s = fields[f];
      const want = ordered(f, truth[t]!.fields[f]);
      const have = g === null ? '' : ordered(f, got[g]!.fields[f]);
      const l = g === null ? 0 : likeness(want, have);
      const marked = g !== null && got[g]!.check[f] !== undefined;
      s.of++;
      s.letters += l;
      if (l === 1) {
        s.right++;
        // "None written" on an empty phone is a real thing to look at, not a false alarm.
        if (marked && truth[t]!.check[f] === undefined) s.extraChecks++;
      } else {
        if (l >= 0.8) s.close++;
        if (!marked) s.silent++;
      }
    }
  }
  const all = empty();
  for (const f of FIELDS) for (const k of Object.keys(all) as (keyof FieldScore)[]) all[k] += fields[f][k];
  for (const s of [...FIELDS.map((f) => fields[f]), all]) s.letters = s.of ? s.letters / s.of : 0;
  return { fields, all, missedRows, madeUpRows };
}
