import { addDays, formatDay, type ISODate, toISODate } from '@fieldbook/core/dates';
import { sheetMeta, sheetRows } from '@fieldbook/core/printsheet';
import { holdsSeat, isBookingDay, nextBookingDays } from '@fieldbook/core/slots';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../components/Button';
import { Icon } from '../components/icons';
import { Segments } from '../components/Segments';
import type { AppData } from '../data';
import { PrintSheet } from './PrintSheet';
import './calls.css';

const WHY_KEY = 'fieldbook.why';

/** "Your why" is typed once and stays on this device. */
function useWhy(): [string, (v: string) => void] {
  const [why, setWhy] = useState(() => {
    try {
      return localStorage.getItem(WHY_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const save = useCallback((v: string) => {
    setWhy(v);
    try {
      localStorage.setItem(WHY_KEY, v);
    } catch {
      /* Private mode: it just is not remembered. */
    }
  }, []);
  return [why, save];
}

/** Days worth printing: today, the days he has booked people on, and the next bookable days. */
export function sheetDays(data: AppData, today: ISODate): ISODate[] {
  const set = new Set<ISODate>();
  if (isBookingDay(today)) set.add(today);
  for (const a of data.appointments) if (holdsSeat(a) && a.day >= addDays(today, -3)) set.add(a.day);
  for (const d of nextBookingDays(today, 2)) set.add(d);
  return [...set].sort().slice(0, 6);
}

/** Print or save the day sheet. Works the same in both apps: the page is a real Letter landscape page. */
export function PrintPage({ data, now, layout }: { data: AppData; now: Date; layout: 'desktop' | 'phone' }) {
  const today = toISODate(now);
  const usual = useMemo(() => sheetDays(data, today), [data, today]);
  const [day, setDay] = useState<ISODate>(() => (isBookingDay(today) ? today : usual[0]!));
  const days = usual.includes(day) ? usual : [...usual, day].sort();
  const [fill, setFill] = useState<'filled' | 'blank'>('filled');
  const [why, setWhy] = useWhy();
  const whyId = useId();
  const leadsById = useMemo(() => new Map(data.leads.map((l) => [l.id, l])), [data.leads]);
  const blank = fill === 'blank';
  const rows = useMemo(() => sheetRows(day, data.appointments, leadsById, { blank }), [day, data.appointments, leadsById, blank]);
  const meta = sheetMeta(day, rows, blank);
  const dateLine = meta.dateLine;
  const phone = layout === 'phone';

  const print = () => window.print();
  // The page that goes to the printer lives outside the app, so nothing else can print with it.
  const [host] = useState(() => (typeof document === 'undefined' ? null : document.createElement('div')));
  useEffect(() => {
    if (!host) return;
    host.className = 'fb-c-printroot';
    document.body.appendChild(host);
    return () => void host.remove();
  }, [host]);

  return (
    <div className="fb-c-printpage">
      <div className="fb-c-daypick" role="group" aria-label="Day">
        {days.map((d) => (
          <button key={d} type="button" className="fb-c-pick" aria-pressed={d === day} onClick={() => setDay(d)}>
            {formatDay(d)}
          </button>
        ))}
        <label className="fb-c-anyday">
          <span>Any day</span>
          <input type="date" className="fb-field" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
        </label>
      </div>
      <Segments
        label="Fill"
        value={fill}
        onChange={setFill}
        options={[
          { id: 'filled', label: 'Filled in' },
          { id: 'blank', label: 'Blank' },
        ]}
      />
      <div className="fb-c-preview" role="img" aria-label="Preview of the printed sheet">
        <div className="fb-c-previewinner">
          <PrintSheet rows={rows} dateLine={dateLine} why={why} />
        </div>
      </div>
      <div className="fb-muted fb-small">
        Letter landscape · 1 page · {blank ? `blank, ${meta.rows} rows` : `${meta.people} ${meta.people === 1 ? 'person' : 'people'}, ${meta.rows} rows`}
      </div>
      {!blank && meta.people === 0 ? <div className="fb-muted">Nobody is on this day yet. People go on the sheet when they pick a time. Print it blank to write on.</div> : null}
      <div>
        <label htmlFor={whyId} className="fb-field-label" style={{ fontWeight: 600, fontSize: 'var(--fb-size-13)', color: 'var(--fb-ink)' }}>
          Your why <span style={{ fontWeight: 400, color: 'var(--fb-muted)' }}>· prints at the top</span>
        </label>
        <input id={whyId} className="fb-field" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Type it once, it stays" autoComplete="off" />
      </div>
      <div className={phone ? 'fb-row fb-c-printbtns' : 'fb-row'}>
        {phone ? (
          <Button style={{ flex: 1 }} onClick={print}>
            <Icon name="print" /> Print
          </Button>
        ) : null}
        <Button variant="action" style={{ flex: 1.3 }} onClick={print}>
          <Icon name="print" /> {phone ? 'Save or share PDF' : 'Print or save as PDF'}
        </Button>
      </div>
      <div className="fb-muted fb-small">{phone ? 'This opens the print sheet. Choose Save to Files, AirDrop or a printer.' : 'In the print window, pick "Save as PDF" or your printer. Turn headers and footers off.'}</div>
      {host ? createPortal(<PrintSheet rows={rows} dateLine={dateLine} why={why} />, host) : null}
    </div>
  );
}
