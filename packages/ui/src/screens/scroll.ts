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
  // If nothing mounts (a page that stays), do not leave it set for some later arrival.
  setTimeout(() => (comingBack = false), 400);
}

export function useScrollMemory(title: string) {
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el) return;
    el.scrollTop = comingBack ? (memory.get(title) ?? 0) : 0;
    comingBack = false;
    const keep = () => memory.set(title, el.scrollTop);
    el.addEventListener('scroll', keep, { passive: true });
    return () => el.removeEventListener('scroll', keep);
  }, [title]);
  return scroll;
}
