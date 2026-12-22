import { addDays, formatDay, type ISODate, toISODate } from '@fieldbook/core/dates';
import { sheetMeta, sheetRows } from '@fieldbook/core/printsheet';
import { holdsSeat, isBookingDay, nextBookingDays } from '@fieldbook/core/slots';
import { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../components/Button';
import { Icon } from '../components/icons';
import { Segments } from '../components/Segments';
import { type AppData, scheduleOfData } from '../data';
import { useSettings } from '../settings';
import { PrintSheet } from './PrintSheet';
import './calls.css';

/** Before there were settings, these two stayed on one device. They are read from there once, then kept in his settings. */
const LEGACY = { name: 'fieldbook.name', why: 'fieldbook.why' } as const;
const legacy = (field: 'name' | 'why') => {
  try {
    return localStorage.getItem(LEGACY[field]) ?? '';
  } catch {
    return '';
  }
};

/** His name or "Your why": typed here, kept in Settings (Printed sheet). Saved when he leaves the box, not on every letter. */
function usePrinted(field: 'name' | 'why'): [string, (v: string) => void, () => void] {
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

/** Days worth printing: today, the days he has booked people on, and the next bookable days. */
export function sheetDays(data: AppData, today: ISODate): ISODate[] {
  const schedule = scheduleOfData(data);
  const set = new Set<ISODate>();
  if (isBookingDay(today, schedule)) set.add(today);
  for (const a of data.appointments) if (holdsSeat(a) && a.day >= addDays(today, -3)) set.add(a.day);
  for (const d of nextBookingDays(today, 2, schedule)) set.add(d);
  return [...set].sort().slice(0, 6);
}

/** Print or save the day sheet. Works the same in both apps: the page is a real Letter landscape page. */
export function PrintPage({ data, now, layout }: { data: AppData; now: Date; layout: 'desktop' | 'phone' }) {
  const today = toISODate(now);
  const schedule = scheduleOfData(data);
  const usual = useMemo(() => sheetDays(data, today), [data, today]);
  const [day, setDay] = useState<ISODate>(() => (isBookingDay(today, schedule) ? today : usual[0]!));
  const days = usual.includes(day) ? usual : [...usual, day].sort();
  const [fill, setFill] = useState<'filled' | 'blank'>('filled');
  const [why, setWhy, keepWhy] = usePrinted('why');
  const [name, setName, keepName] = usePrinted('name');
  const whyId = useId();
  const nameId = useId();
  const leadsById = useMemo(() => new Map(data.leads.map((l) => [l.id, l])), [data.leads]);
  const blank = fill === 'blank';
  const rows = useMemo(() => sheetRows(day, data.appointments, leadsById, { blank, schedule }), [day, data.appointments, leadsById, blank, schedule]);
  const meta = sheetMeta(day, rows, blank, today);
  const sheet = <PrintSheet rows={rows} dateLine={meta.dateLine} madeLine={meta.madeLine} name={name.trim()} why={why} />;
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
          {sheet}
        </div>
      </div>
      <div className="fb-muted fb-small">
        Letter landscape · 1 page · {blank ? `blank, ${meta.rows} rows` : `${meta.people} ${meta.people === 1 ? 'person' : 'people'}, ${meta.rows} rows`}
      </div>
      {!blank && meta.people === 0 ? <div className="fb-muted">Nobody is on this day yet. People go on the sheet when they pick a time. Print it blank to write on.</div> : null}
      <div>
        <label htmlFor={nameId} className="fb-field-label" style={{ fontWeight: 600, fontSize: 'var(--fb-size-13)', color: 'var(--fb-ink)' }}>
          Your name <span style={{ fontWeight: 400, color: 'var(--fb-muted)' }}>· prints at the top</span>
        </label>
        <input id={nameId} className="fb-field" value={name} onChange={(e) => setName(e.target.value)} onBlur={keepName} placeholder="Kept in Settings" autoComplete="name" />
      </div>
      <div>
        <label htmlFor={whyId} className="fb-field-label" style={{ fontWeight: 600, fontSize: 'var(--fb-size-13)', color: 'var(--fb-ink)' }}>
          Your why <span style={{ fontWeight: 400, color: 'var(--fb-muted)' }}>· prints at the top</span>
        </label>
        <input id={whyId} className="fb-field" value={why} onChange={(e) => setWhy(e.target.value)} onBlur={keepWhy} placeholder="Kept in Settings" autoComplete="off" />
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
      {host ? createPortal(sheet, host) : null}
    </div>
  );
}
