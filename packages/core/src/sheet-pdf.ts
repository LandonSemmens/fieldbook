/**
 * The day sheet as a PDF, for the iPhone: an app there can't open the print
 * window the way a browser can, but it can hand over a file, and iPhone's own
 * share list prints it. Same page as PrintSheet.tsx: Letter landscape, the
 * paper's columns and borders, one page a day. Plain letters only, so the
 * whole file can travel as text.
 */
import { type PrintRow, rowHeight } from './printsheet';

export interface SheetPage {
  rows: readonly PrintRow[];
  dateLine: string;
  madeLine: string;
  name: string;
  why: string;
}

/** The widths of the paper's columns, in percent. */
export const SHEET_COLS = [12, 16.5, 18.5, 14.5, 15, 23.5] as const;
export const SHEET_HEADS = ['Time', 'Name', 'Address', 'Phone', 'Sponsor', 'Notes'] as const;

type Font = 'F1' | 'F2' | 'F3';
// How wide each letter is, from space to ~, in thousandths. Every PDF reader has these fonts built in.
const WIDTHS: Record<Font, readonly number[]> = {
  // Helvetica
  F1: [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584],
  // Helvetica-Bold
  F2: [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584],
  // Times-Bold
  F3: [250, 333, 555, 500, 500, 1000, 833, 278, 333, 333, 500, 570, 250, 333, 250, 278, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 333, 333, 570, 570, 570, 500, 930, 722, 667, 722, 722, 667, 611, 778, 778, 389, 500, 778, 667, 944, 722, 778, 611, 778, 722, 556, 667, 722, 722, 1000, 722, 722, 667, 333, 278, 333, 581, 500, 333, 500, 556, 444, 556, 444, 333, 500, 556, 278, 333, 556, 278, 833, 556, 500, 556, 556, 444, 389, 333, 556, 500, 722, 500, 500, 444, 394, 220, 394, 520],
};

const CURLY: Record<string, string> = { '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u2013': '-', '\u2014': '-', '\u2026': '...', '\u2022': '-', '\u00a0': ' ' };
/** Only what those fonts can draw. An accent from another alphabet loses it; anything else leaves nothing behind. */
const drawable = (s: string): string =>
  [...s.replace(/\s+/g, ' ')]
    .map((c) => {
      if (CURLY[c] !== undefined) return CURLY[c];
      const n = c.codePointAt(0)!;
      if ((n >= 32 && n < 127) || (n >= 161 && n <= 255)) return c;
      return c.normalize('NFD').replace(/[^ -~]/g, '');
    })
    .join('');
const letter = (font: Font, c: string): number => {
  const plain = c.charCodeAt(0) < 127 ? c : c.normalize('NFD')[0]!;
  return WIDTHS[font][plain.charCodeAt(0) - 32] ?? 600;
};
const widthOf = (s: string, font: Font, size: number): number => [...s].reduce((w, c) => w + letter(font, c), 0) * (size / 1000);

/** Words onto lines no wider than `room`. A word too long for a line is cut where the line ends. */
function wrap(text: string, font: Font, size: number, room: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (let word of text.split(' ').filter(Boolean)) {
    if (line && widthOf(`${line} ${word}`, font, size) <= room) {
      line += ` ${word}`;
      continue;
    }
    if (line) lines.push(line);
    while (widthOf(word, font, size) > room) {
      let n = word.length;
      while (n > 1 && widthOf(word.slice(0, n), font, size) > room) n--;
      lines.push(word.slice(0, n));
      word = word.slice(n);
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}
const oneLine = (text: string, font: Font, size: number, room: number): string => {
  if (widthOf(text, font, size) <= room) return text;
  let s = text;
  while (s && widthOf(`${s}...`, font, size) > room) s = s.slice(0, -1);
  return `${s.trimEnd()}...`;
};

// The page is laid out in the same pixels as PrintSheet: 1056 x 816, from the top left.
const PX = 0.75;
const [LEFT, TABLE_TOP, TABLE_WIDTH, HEAD] = [44, 80, 968, 50];
const num = (n: number) => String(Math.round(n * 100) / 100);
const escaped = (s: string) => [...s].map((c) => (c === '\\' || c === '(' || c === ')' ? `\\${c}` : c.charCodeAt(0) > 126 ? `\\${c.charCodeAt(0).toString(8)}` : c)).join('');

function draw(page: SheetPage): string {
  const out: string[] = ['0.067 g 0.067 G 1.1 w'];
  const text = (s: string, x: number, baseline: number, font: Font, size: number) => {
    if (s) out.push(`BT /${font} ${num(size * PX)} Tf ${num(x * PX)} ${num((816 - baseline) * PX)} Td (${escaped(s)}) Tj ET`);
  };
  const rule = (x1: number, y1: number, x2: number, y2: number) => out.push(`${num(x1 * PX)} ${num((816 - y1) * PX)} m ${num(x2 * PX)} ${num((816 - y2) * PX)} l S`);
  /** Lines in the middle of a box. Smaller type before anything runs out of it. */
  const cell = (raw: string, x: number, top: number, width: number, height: number, font: Font) => {
    const s = drawable(raw).trim();
    if (!s) return;
    let size = 13;
    let lines = wrap(s, font, size, width - 16);
    while (size > 6 && lines.length * size * 1.25 > height - 4) lines = wrap(s, font, (size -= 0.5), width - 16);
    const first = top + (height - lines.length * size * 1.25) / 2;
    lines.forEach((l, i) => text(l, x + 8, first + i * size * 1.25 + size * 0.96, font, size));
  };

  text('Appointments for', LEFT, 49, 'F1', 12);
  if (page.dateLine) text(oneLine(drawable(page.dateLine), 'F2', 12, 220), LEFT, 64, 'F2', 12);
  else rule(LEFT, 67, LEFT + 180, 67);
  const right = (s: string, y: number, font: Font) => {
    const fit = oneLine(drawable(s), font, 12, 220);
    text(fit, LEFT + TABLE_WIDTH - widthOf(fit, font, 12), y, font, 12);
  };
  right(page.name, 49, 'F2');
  right(`Made ${page.madeLine}`, 64, 'F1');
  const label = widthOf('Your why:', 'F3', 18);
  const why = oneLine(drawable(page.why).trim(), 'F1', 14, 510 - label - 6);
  const line = Math.max(220, widthOf(why, 'F1', 14));
  const x = 528 - (label + 6 + line) / 2;
  text('Your why:', x, 64, 'F3', 18);
  text(why, x + label + 6, 63, 'F1', 14);
  rule(x + label + 6, 67, x + label + 6 + line, 67);

  const edges = SHEET_COLS.reduce<number[]>((e, w) => [...e, e.at(-1)! + (w / 100) * TABLE_WIDTH], [LEFT]);
  const h = rowHeight(page.rows.length);
  const bottom = TABLE_TOP + HEAD + h * page.rows.length;
  for (const e of edges) rule(e, TABLE_TOP, e, bottom);
  rule(LEFT, TABLE_TOP, LEFT + TABLE_WIDTH, TABLE_TOP);
  SHEET_HEADS.forEach((t, i) => text(t, edges[i]! + 8, TABLE_TOP + 32, 'F3', 20));
  page.rows.forEach((r, i) => {
    const top = TABLE_TOP + HEAD + h * i;
    rule(LEFT, top, LEFT + TABLE_WIDTH, top);
    const size = Math.min(17, h * 0.55);
    text(drawable(r.time), LEFT + 8, r.exact ? top + h / 2 - h * 0.05 : top + h / 2 + size * 0.33, 'F3', size);
    if (r.exact) text(`at ${drawable(r.exact)}`, LEFT + 8, top + h / 2 + Math.min(14, h * 0.38), 'F1', Math.min(12, h * 0.36));
    [r.name, r.addr, r.phone, r.sponsor, r.notes].forEach((v, c) => cell(v, edges[c + 1]!, top, edges[c + 2]! - edges[c + 1]!, h, c === 0 ? 'F2' : 'F1'));
  });
  rule(LEFT, bottom, LEFT + TABLE_WIDTH, bottom);
  return out.join('\n');
}

/** The file, one page for each day. Every character in it is plain ASCII, so its length is its size. */
export function sheetPdf(pages: readonly SheetPage[]): string {
  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] /MediaBox [0 0 792 612] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> >>`,
    ...['Helvetica', 'Helvetica-Bold', 'Times-Bold'].map((f) => `<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`),
  ];
  for (const p of pages) {
    const body = draw(p);
    objects.push(`<< /Type /Page /Parent 2 0 R /Contents ${objects.length + 2} 0 R >>`, `<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
  }
  let file = '%PDF-1.4\n';
  const at = objects.map((o, i) => {
    const start = file.length;
    file += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return start;
  });
  const table = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`;
  return `${file}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
}

/** "Day sheet, Monday, Dec 28, 2026.pdf". More than one day: the first says enough. */
export const sheetFileName = (pages: readonly SheetPage[]): string => `Day sheet${pages[0]?.dateLine ? `, ${pages[0].dateLine.replaceAll('/', '-')}` : ''}.pdf`;
