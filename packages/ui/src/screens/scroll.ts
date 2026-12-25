/**
 * Where a page is scrolled. A page he opens starts at its top. Going back with
 * the Back button returns to where he was on the page he comes back to. Tapping
 * a tab again, or any other way of arriving, starts at the top.
 */
import { useLayoutEffect, useRef } from 'react';

const memory = new Map<string, number>();
let comingBack = false;

/** Call this when Back is tapped, before the page changes. */
export function goingBack() {
  comingBack = true;
  // Every page that comes up in the next moment is one he is coming back to. After that, arriving is new again.
  setTimeout(() => (comingBack = false), 300);
}

export function useScrollMemory(title: string) {
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const want = comingBack ? (memory.get(title) ?? 0) : 0;
    el.scrollTop = want;
    // A long list may fill in a moment later (it shows its first rows, then the rest): keep trying for about a quarter second.
    let tries = 0;
    let frame = 0;
    const settle = () => {
      if (want > 0 && Math.abs(el.scrollTop - want) > 1 && tries++ < 15) {
        el.scrollTop = want;
        frame = requestAnimationFrame(settle);
      }
    };
    if (want > 0) frame = requestAnimationFrame(settle);
    let moved = false;
    // Only his own scrolling is kept, not what the page does while it settles.
    const keep = () => {
      if (!want || moved || Math.abs(el.scrollTop - want) <= 1 || tries >= 15) memory.set(title, el.scrollTop);
    };
    const touch = () => (moved = true);
    el.addEventListener('scroll', keep, { passive: true });
    el.addEventListener('pointerdown', touch, { passive: true });
    el.addEventListener('wheel', touch, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll', keep);
      el.removeEventListener('pointerdown', touch);
      el.removeEventListener('wheel', touch);
    };
  }, [title]);
  return scroll;
}
