/** Photo work in the browser view both apps share: open, cut rows out straight, shrink. No libraries. */
import type { Gray } from '@fieldbook/core/sheet/grid';
import type { Quad } from '@fieldbook/core/sheet/reading';

export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const canvasOf = (width: number, height: number) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  return c;
};

/** Full-size pixels, turned the right way up (phones store the turn beside the picture). */
export async function openPhoto(photo: Blob): Promise<Pixels> {
  const bmp = await createImageBitmap(photo, { imageOrientation: 'from-image' });
  // Bigger than this reads no better and can run a phone out of memory.
  const scale = Math.min(1, 3400 / Math.max(bmp.width, bmp.height));
  const c = canvasOf(bmp.width * scale, bmp.height * scale);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const { data } = g.getImageData(0, 0, c.width, c.height);
  return { data, width: c.width, height: c.height };
}

/** Averages the photo down to `width` in gray, for finding the ruled lines. */
export function toGray(p: Pixels, width: number): Gray {
  const k = Math.max(1, p.width / width);
  const w = Math.floor(p.width / k);
  const h = Math.floor(p.height / k);
  const data = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * k);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * k));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * k);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * k));
      let sum = 0;
      for (let yy = y0; yy < y1; yy++)
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * p.width + xx) * 4;
          sum += p.data[i]! * 0.3 + p.data[i + 1]! * 0.59 + p.data[i + 2]! * 0.11;
        }
      data[y * w + x] = sum / ((y1 - y0) * (x1 - x0));
    }
  }
  return { data, width: w, height: h };
}

export interface CutOptions {
  /** Part of the row to take, 0 to 1 across. */
  from?: number;
  to?: number;
  /** Extra above and below, as a share of the row's height: he writes over the lines. */
  pad?: number;
  /** Width of the result. */
  width: number;
}

/** One row (or one box of it) cut out of the photo and straightened. */
export function cutRow(p: Pixels, quad: Quad, { from = 0, to = 1, pad = 0.2, width }: CutOptions): HTMLCanvasElement {
  const pt = (q: readonly [number, number]) => [q[0] * p.width, q[1] * p.height] as const;
  const [tl, tr, br, bl] = [pt(quad[0]), pt(quad[1]), pt(quad[2]), pt(quad[3])];
  const rowW = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]) * (to - from);
  const rowH = (Math.hypot(bl[0] - tl[0], bl[1] - tl[1]) + Math.hypot(br[0] - tr[0], br[1] - tr[1])) / 2;
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round((width * rowH * (1 + pad * 2)) / rowW));
  const c = canvasOf(w, h);
  const g = c.getContext('2d')!;
  const out = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = ((y + 0.5) / h) * (1 + pad * 2) - pad;
    for (let x = 0; x < w; x++) {
      const u = from + ((x + 0.5) / w) * (to - from);
      const sx = (tl[0] + (tr[0] - tl[0]) * u) * (1 - v) + (bl[0] + (br[0] - bl[0]) * u) * v - 0.5;
      const sy = (tl[1] + (tr[1] - tl[1]) * u) * (1 - v) + (bl[1] + (br[1] - bl[1]) * u) * v - 0.5;
      const x0 = Math.min(p.width - 2, Math.max(0, Math.floor(sx)));
      const y0 = Math.min(p.height - 2, Math.max(0, Math.floor(sy)));
      const fx = Math.min(1, Math.max(0, sx - x0));
      const fy = Math.min(1, Math.max(0, sy - y0));
      const i = (y0 * p.width + x0) * 4;
      const j = i + p.width * 4;
      const o = (y * w + x) * 4;
      for (let k = 0; k < 3; k++)
        out.data[o + k] =
          (p.data[i + k]! * (1 - fx) + p.data[i + 4 + k]! * fx) * (1 - fy) + (p.data[j + k]! * (1 - fx) + p.data[j + 4 + k]! * fx) * fy;
      out.data[o + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
  return c;
}

/** The whole photo, no wider or taller than `max`. */
export function wholePhoto(p: Pixels, max: number): HTMLCanvasElement {
  const full = canvasOf(p.width, p.height);
  full.getContext('2d')!.putImageData(new ImageData(p.data as Uint8ClampedArray<ArrayBuffer>, p.width, p.height), 0, 0);
  const scale = Math.min(1, max / Math.max(p.width, p.height));
  if (scale === 1) return full;
  const c = canvasOf(p.width * scale, p.height * scale);
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(full, 0, 0, c.width, c.height);
  return c;
}

export const toJpeg = (c: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((done, fail) => c.toBlob((b) => (b ? done(b) : fail(new Error('The photo could not be saved.'))), 'image/jpeg', quality));

/** About how big a stored photo is (PLAN.md): one sheet, still easy to read. */
export const PHOTO_BYTES = 300_000;

/**
 * The size and quality to store at. Tries quality first, then size, and takes
 * the first that fits. `encode` is passed in so the choice can be tested.
 */
export async function shrinkTo<T extends { size: number }>(
  encode: (max: number, quality: number) => Promise<T>,
  limit = PHOTO_BYTES,
): Promise<T> {
  let last: T | null = null;
  for (const max of [2400, 2000, 1700, 1400])
    for (const quality of [0.8, 0.68, 0.56]) {
      last = await encode(max, quality);
      if (last.size <= limit) return last;
    }
  return last!;
}

/** The copy that is kept. Reading always uses the full photo, before this. */
export function shrinkPhoto(p: Pixels): Promise<Blob> {
  const at = new Map<number, HTMLCanvasElement>();
  return shrinkTo((max, quality) => {
    if (!at.has(max)) at.set(max, wholePhoto(p, max));
    return toJpeg(at.get(max)!, quality);
  });
}
