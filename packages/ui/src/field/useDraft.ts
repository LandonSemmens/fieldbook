/** The counts he taps before he marks Closed. Kept by stop, so a locked phone or another page loses nothing. */
import { useState } from 'react';
import type { Counts } from './SalePieces';

export type Draft = Counts & { paper: boolean; bb: string; ottn: boolean };
export const BLANK_DRAFT: Draft = { adp: 0, dc: 0, wk: 0, refs: 0, paper: false, bb: '', ottn: true };
const keyOf = (stopId: string) => `fieldbook.sale.${stopId}`;

function read(stopId: string): Draft {
  try {
    return { ...BLANK_DRAFT, ...(JSON.parse(localStorage.getItem(keyOf(stopId)) ?? '{}') as Partial<Draft>) };
  } catch {
    return BLANK_DRAFT;
  }
}

export function useDraft(stopId: string) {
  const [draft, setDraft] = useState(() => read(stopId));
  const put = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    try {
      localStorage.setItem(keyOf(stopId), JSON.stringify(next));
    } catch {
      // Private window or a full disk: it still works until the app closes.
    }
  };
  const forget = () => {
    try {
      localStorage.removeItem(keyOf(stopId));
    } catch {
      // Nothing was kept.
    }
  };
  return { draft, put, forget };
}
