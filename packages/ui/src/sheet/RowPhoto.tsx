import type { Quad } from '@fieldbook/core/sheet/reading';
import { memo, useEffect, useRef, useState } from 'react';
import { cutRow, openPhoto, type Pixels } from './image';

/** The photo's pixels, opened once for all its rows. */
export function usePixels(photo: Blob | null): Pixels | null {
  const [pixels, setPixels] = useState<Pixels | null>(null);
  useEffect(() => {
    let live = true;
    if (photo)
      openPhoto(photo)
        .then((p) => live && setPixels(p))
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [photo]);
  return photo ? pixels : null;
}

const WHOLE: readonly (readonly [number, number])[] = [[0, 1]];
/** Time to Address, then Phone to Notes, with a little of both in each: a whole row is too small to read on a phone. */
const HALVES: readonly (readonly [number, number])[] = [[0, 0.5], [0.46, 1]];

/** One row of the photo, straightened. Two lines on a phone, one on the PC. */
export const RowPhoto = memo(function RowPhoto({ pixels, box, label, halves }: { pixels: Pixels; box: Quad; label: string; halves: boolean }) {
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const lines = (halves ? HALVES : WHOLE).map(([from, to]) => cutRow(pixels, box, { from, to, pad: 0.16, width: halves ? 1000 : 2000 }));
    holder.current?.replaceChildren(...lines);
  }, [pixels, box, halves]);
  return <div ref={holder} className="fb-rowphoto" role="img" aria-label={label} />;
});
