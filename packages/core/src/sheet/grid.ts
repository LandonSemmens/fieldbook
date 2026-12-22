/**
 * Finds the ruled table in a photo of the day sheet, so each row can be cut
 * out straight and read on its own. Plain arithmetic on a grayscale picture:
 * the same code runs on the phone, the PC and in the tests.
 *
 * A line is followed strip by strip across the photo, so a tilted or slightly
 * bent page still works, and handwriting (short strokes) is never a line.
 */
import type { Point, Quad } from './reading';

export interface Gray {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}

export interface Table {
  /** Between each pair of ruled lines, top to bottom. The first is the printed header. */
  rows: Quad[];
  /** For each row, how much ink sits in the Name to Sponsor boxes (0 to 1). Blank rows are near 0. */
  ink: number[];
  /** Column edges for each row: the x of every inside line, 0 to 1 across that row. */
  columns: number[][];
}

/** Best width to look at. Wider only makes it slower. */
export const GRID_WIDTH = 1400;

/** 1 where a pixel is clearly darker than the paper around it. Copes with shadows. */
export function inkMask({ data, width: w, height: h }: Gray): Uint8Array {
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += data[y * w + x]!;
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1]! + row;
    }
  }
  const r = Math.max(6, Math.round(w / 60));
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const mean =
        (sum[y1 * (w + 1) + x1]! - sum[y0 * (w + 1) + x1]! - sum[y1 * (w + 1) + x0]! + sum[y0 * (w + 1) + x0]!) / ((y1 - y0) * (x1 - x0));
      if (data[y * w + x]! < mean * 0.82 - 3) out[y * w + x] = 1;
    }
  }
  return out;
}

interface Line {
  /** Position across, one per strip; NaN before the start and after the end. */
  at: Float64Array;
  first: number;
  last: number;
}

/** Long lines running along the first axis. `get(a, b)`: a along the line, b across it. */
function traceLines(get: (a: number, b: number) => number, length: number, breadth: number, minShare: number): { lines: Line[]; strip: number } {
  const strips = 40;
  const strip = length / strips;
  const peaks: number[][] = [];
  for (let s = 0; s < strips; s++) {
    const a0 = Math.round(s * strip);
    const a1 = Math.round((s + 1) * strip);
    const score = new Float64Array(breadth);
    for (let b = 1; b < breadth - 1; b++) {
      let n = 0;
      // A line two pixels thick and slightly tilted still fills this three-pixel window.
      for (let a = a0; a < a1; a++) n += get(a, b - 1) | get(a, b) | get(a, b + 1);
      score[b] = n / (a1 - a0);
    }
    const found: number[] = [];
    for (let b = 1; b < breadth - 1; b++) {
      if (score[b]! < 0.8) continue;
      let end = b;
      while (end + 1 < breadth && score[end + 1]! >= 0.8) end++;
      // A thick dark patch (a scribble, the edge of the table under the paper) is not a line.
      if (end - b <= 9) found.push((b + end) / 2);
      b = end;
    }
    peaks.push(found);
  }

  const used = peaks.map((p) => p.map(() => false));
  const lines: Line[] = [];
  const follow = (line: Line, from: number, step: 1 | -1, seen: [number, number][]) => {
    let missed = 0;
    let at = line.at[from]!;
    let slope = 0;
    for (let s = from + step; s >= 0 && s < strips && missed < 5; s += step) {
      const want = at + slope;
      let best = -1;
      const p = peaks[s]!;
      for (let i = 0; i < p.length; i++) if (best < 0 || Math.abs(p[i]! - want) < Math.abs(p[best]! - want)) best = i;
      if (best >= 0 && Math.abs(p[best]! - want) <= 3 + missed) {
        const now = p[best]!;
        const steps = missed + 1;
        // Fill the strips that a word crossed.
        for (let k = 1; k <= steps; k++) line.at[s - step * (steps - k)] = at + ((now - at) * k) / steps;
        slope = slope * 0.6 + ((now - at) / steps) * 0.4;
        at = now;
        missed = 0;
        seen.push([s, best]);
        line.first = Math.min(line.first, s);
        line.last = Math.max(line.last, s);
      } else {
        missed++;
        at = want;
        // Step back to the last real point so filling in stays straight.
        if (missed >= 5) break;
        at -= slope;
      }
    }
  };
  const order = Array.from({ length: strips }, (_, i) => i).sort((a, b) => Math.abs(a - strips / 2) - Math.abs(b - strips / 2));
  for (const s of order) {
    for (let i = 0; i < peaks[s]!.length; i++) {
      if (used[s]![i]) continue;
      const line: Line = { at: new Float64Array(strips).fill(Number.NaN), first: s, last: s };
      line.at[s] = peaks[s]![i]!;
      const seen: [number, number][] = [[s, i]];
      follow(line, s, 1, seen);
      follow(line, s, -1, seen);
      if (seen.length < strips * minShare) continue;
      for (const [a, b] of seen) used[a]![b] = true;
      lines.push(line);
    }
  }
  return { lines, strip };
}

/** Straight-line guess outside the part that was followed, so every line spans the table. */
function valueAt(line: Line, s: number): number {
  if (s >= line.first && s <= line.last) {
    const lo = Math.max(line.first, Math.min(line.last, Math.floor(s)));
    const hi = Math.min(line.last, lo + 1);
    return line.at[lo]! + (line.at[hi]! - line.at[lo]!) * (s - lo);
  }
  const span = Math.min(12, line.last - line.first) || 1;
  const [edge, inner] = s < line.first ? [line.first, line.first + span] : [line.last, line.last - span];
  return line.at[edge]! + ((line.at[edge]! - line.at[inner]!) / (edge - inner)) * (s - edge);
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]!;

export function findTable(gray: Gray): Table | null {
  const { width: w, height: h } = gray;
  const mask = inkMask(gray);
  const across = traceLines((x, y) => mask[y * w + x]!, w, h, 0.45);
  const mid = 20;
  let lines = across.lines.sort((a, b) => valueAt(a, mid) - valueAt(b, mid));
  // Two traces of one thick line.
  lines = lines.filter((l, i) => i === 0 || valueAt(l, mid) - valueAt(lines[i - 1]!, mid) > h / 120);
  if (lines.length < 4) return null;

  // Keep the longest run of evenly spaced lines: the table, not "Your why: ____" or the paper's edge.
  const gaps = lines.slice(1).map((l, i) => valueAt(l, mid) - valueAt(lines[i]!, mid));
  const usual = median(gaps);
  let best: [number, number] = [0, 0];
  for (let i = 0; i < gaps.length; ) {
    let j = i;
    while (j < gaps.length && gaps[j]! > usual * 0.55 && gaps[j]! < usual * 1.7) j++;
    if (j - i > best[1] - best[0]) best = [i, j];
    i = Math.max(j, i + 1);
  }
  lines = lines.slice(best[0], best[1] + 1);
  if (lines.length < 4) return null;

  // Ends: the widest any line gets, a little generous. The paper has no outside edges, and writing can run past the last line.
  const left = Math.max(0, Math.min(...lines.map((l) => l.first)) - 1);
  const right = Math.min(40, Math.max(...lines.map((l) => l.last)) + 2);
  const px = (s: number) => Math.min(w, Math.max(0, s * across.strip));
  const top = valueAt(lines[0]!, mid);
  const bottom = valueAt(lines.at(-1)!, mid);

  const down = traceLines((y, x) => mask[(Math.round(top) + y) * w + x]!, Math.max(1, Math.floor(bottom - top)), w, 0.45);
  // Longest first, so a run of letters next to a ruled line never takes its place.
  const uprights: Line[] = [];
  for (const u of down.lines.sort((a, b) => b.last - b.first - (a.last - a.first)))
    if (uprights.every((o) => Math.abs(valueAt(o, 20) - valueAt(u, 20)) > w * 0.04)) uprights.push(u);
  uprights.sort((a, b) => valueAt(a, 20) - valueAt(b, 20));

  const rows: Quad[] = [];
  const ink: number[] = [];
  const columns: number[][] = [];
  const norm = (x: number, y: number): Point => [Math.min(1, Math.max(0, x / w)), Math.min(1, Math.max(0, y / h))];
  for (let i = 0; i + 1 < lines.length; i++) {
    const a = lines[i]!;
    const b = lines[i + 1]!;
    // Strip centers sit half a strip in.
    const y = (l: Line, s: number) => valueAt(l, s - 0.5);
    rows.push([norm(px(left), y(a, left)), norm(px(right), y(a, right)), norm(px(right), y(b, right)), norm(px(left), y(b, left))]);
    const yMid = (y(a, mid) + y(b, mid)) / 2;
    const s = (yMid - top) / down.strip - 0.5;
    const xs = uprights.map((u) => (valueAt(u, s) - px(left)) / (px(right) - px(left))).filter((x) => x > 0.03 && x < 0.97);
    columns.push(xs);

    // Ink between the first and last upright, clear of the ruled lines. The far right is left out: page edges and copier specks.
    const from = xs[0] !== undefined && xs[0] < 0.25 ? xs[0] : 0.16;
    const to = xs.length > 2 ? xs.at(-1)! : 0.8;
    let n = 0;
    let all = 0;
    for (let k = 0; k < 600; k++) {
      const t = from + 0.012 + ((to - from - 0.024) * k) / 600;
      if (xs.some((x) => Math.abs(x - t) < 0.008)) continue;
      const sx = left + (right - left) * t;
      const y0 = y(a, sx);
      const y1 = y(b, sx);
      const x = Math.min(w - 1, Math.round(px(sx)));
      for (let yy = Math.ceil(y0 + (y1 - y0) * 0.15); yy < y1 - (y1 - y0) * 0.15; yy++) {
        if (yy < 0 || yy >= h) continue;
        n += mask[yy * w + x]!;
        all++;
      }
    }
    ink.push(all ? n / all : 0);
  }
  return { rows, ink, columns };
}

/** A row with less ink than this has nothing written on it. Specks and shadows stay under it. */
export const BLANK_INK = 0.006;
