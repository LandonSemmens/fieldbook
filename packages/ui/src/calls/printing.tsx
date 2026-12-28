/** Getting a day sheet to the printer: one press, one page for each day. */
import { type ISODate, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import { sheetMeta, sheetRows } from '@fieldbook/core/printsheet';
import type { SheetPage } from '@fieldbook/core/sheet-pdf';
import { peopleOn } from '@fieldbook/core/call-line';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { type AppData, myName, scheduleOfData } from '../data';
import { useSettings } from '../settings';
import { printPages } from './printer';
import { PrintSheet } from './PrintSheet';

/** Before there were settings, these two stayed on one device. They are read from there once, then kept in his settings. */
const LEGACY = { name: 'fieldbook.name', why: 'fieldbook.why' } as const;
const legacy = (field: 'name' | 'why') => {
  try {
    return localStorage.getItem(LEGACY[field]) ?? '';
  } catch {
    return '';
  }
};

/** His name or "Your why": typed on the sheet, kept in Settings (Printed sheet). Saved when he leaves the box, not on every letter. */
export function usePrinted(field: 'name' | 'why'): [string, (v: string) => void, () => void] {
  const { settings, save, me } = useSettings();
  const kept = settings.printed[field] || legacy(field) || (field === 'name' ? me : '');
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null || draft === settings.printed[field]) return setDraft(null);
    save('printed', { ...settings.printed, [field]: draft });
    setDraft(null);
  };
  return [draft ?? kept, setDraft, commit];
}

/**
 * The days Print prints: the ones on the screen with someone on them, and any
 * other day he booked someone on today. Nobody anywhere: the day in front, to
 * write on.
 */
export function daysToPrint(data: Pick<AppData, 'appointments'>, shown: readonly ISODate[], active: ISODate, today: ISODate): ISODate[] {
  const days = new Set(shown.filter((d) => peopleOn(d, data.appointments) > 0));
  for (const a of data.appointments) if (a.status === 'booked' && a.slot && a.day > today && toISODate(parseTimestamp(a.created_at)) === today) days.add(a.day);
  return days.size ? [...days].sort() : [active];
}

/** One press opens the print window with a page for each day. The pages live outside the app, so nothing else can print with them. */
export function usePrintDays(data: AppData, now: Date): (days: readonly ISODate[]) => void {
  const { settings, me } = useSettings();
  const latest = useRef({ data, now, settings, me });
  latest.current = { data, now, settings, me };
  const made = useRef<{ host: HTMLElement; root: Root } | null>(null);
  const clear = useCallback((which = made.current) => {
    if (!which) return;
    if (made.current === which) made.current = null;
    setTimeout(() => (which.root.unmount(), which.host.remove()));
  }, []);
  useEffect(() => () => clear(), [clear]);
  return useMemo(
    () => (days) => {
      const { data, now, settings, me } = latest.current;
      const schedule = scheduleOfData(data);
      const leads = new Map(data.leads.map((l) => [l.id, l]));
      if (made.current) (made.current.root.unmount(), made.current.host.remove());
      const host = document.createElement('div');
      host.className = 'fb-c-printroot';
      document.body.appendChild(host);
      const root = createRoot(host);
      const mine = { host, root };
      made.current = mine;
      const name = (settings.printed.name || legacy('name') || me || myName(data)).trim();
      const why = settings.printed.why || legacy('why');
      const pages = days.map((day): SheetPage => {
        const rows = sheetRows(day, data.appointments, leads, { schedule });
        const { dateLine, madeLine } = sheetMeta(day, rows, false, toISODate(now));
        return { rows, dateLine, madeLine, name, why };
      });
      flushSync(() => root.render(pages.map((p) => <PrintSheet key={p.dateLine} {...p} />)));
      // The pages stay until the print window is done with them. (In Safari, print() comes back before the sheet is even up.)
      printPages(pages, () => made.current === mine && clear(mine));
    },
    [clear],
  );
}
