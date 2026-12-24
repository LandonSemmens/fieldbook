/** A new time or a callback for someone he was meant to see (board: PhoneReschedule). A form only needs another day. */
import { type BookAction, type CallbackAction, isForm } from '@fieldbook/core/booking';
import { boardPairs, callbackDayChoices, canCall, nearHints } from '@fieldbook/core/calls';
import { dayShort, formatDay, formatTime, type ISODate, toISODate } from '@fieldbook/core/dates';
import type { Appointment, Lead } from '@fieldbook/core/schema';
import { useMemo, useState } from 'react';
import { AnyTime } from '../calls/AnyTime';
import { CallbackPicker, Legend } from '../calls/Pieces';
import type { CallbackEditor } from '../calls/useCallDesk';
import { BookingBoard, type SeatRef } from '../components/BookingBoard';
import { Button } from '../components/Button';
import { Segments } from '../components/Segments';
import { SwitchRow } from '../components/Switch';
import type { AppData } from '../data';
import { useSchedule } from '../settings';
import { SheetFrame } from '../sheet/Frame';

export type Move = { next: BookAction | CallbackAction; met: boolean } | { day: ISODate };

/** Starts on tomorrow: he has just been with them. */
export const newCallback = (today: ISODate): CallbackEditor => ({ mode: 'new', date: callbackDayChoices(today)[1]!.date, time: null, note: '', error: null });

export function Reschedule({ data, now, appointment, lead, layout, problem, onMove, onBack }: { data: AppData; now: Date; appointment: Appointment; lead: Lead; layout: 'phone' | 'desktop'; problem: string | null; onMove: (m: Move) => void; onBack: () => void }) {
  const today = toISODate(now);
  const schedule = useSchedule();
  const form = isForm(appointment.kind);
  const canRing = canCall(lead);
  const [how, setHow] = useState<'seat' | 'callback'>('seat');
  const pairs = useMemo(() => boardPairs(today, 3, schedule), [today, schedule]);
  const [pair, setPair] = useState(0);
  const [seat, setSeat] = useState<SeatRef | null>(null);
  const [exact, setExact] = useState('');
  const [address, setAddress] = useState(appointment.address ?? lead.address ?? '');
  const [met, setMet] = useState(false);
  const [peek, setPeek] = useState<string | null>(null);
  const [cb, setCb] = useState(() => newCallback(today));
  const leadsById = useMemo(() => new Map(data.leads.map((l) => [l.id, l])), [data.leads]);
  const others = useMemo(() => data.appointments.filter((a) => a.id !== appointment.id), [data.appointments, appointment.id]);
  const days = pairs[pair] ?? pairs[0]!;
  const hints = useMemo(
    () => new Map(days.map((d) => [d, nearHints(d, { lat: lead.lat, lng: lead.lng }, others, leadsById, schedule)])),
    [days, others, leadsById, lead.lat, lead.lng, schedule],
  );
  const first = lead.name.split(' ')[0]!;
  const title = form ? 'Another day' : `Reschedule ${lead.name}`;

  if (form)
    return (
      <SheetFrame layout={layout} title={title} sub={`The form for ${lead.name} stays on the list until it is signed.`} backLabel="Back" onBack={onBack}>
        <div className="fb-f-page">
          <div className="fb-c-grid3">
            {callbackDayChoices(today).map((d) => (
              <button key={d.date} type="button" className="fb-c-pick" onClick={() => onMove({ day: d.date })}>
                {d.label}
              </button>
            ))}
          </div>
          {problem ? <div className="fb-result fb-result--bad" role="alert">{problem}</div> : null}
        </div>
      </SheetFrame>
    );

  const move = () => {
    if (!seat) return;
    onMove({ met, next: { kind: 'book', day: seat.day, slot: seat.slot, seat: seat.seat, exactTime: exact || null, address: address.trim() || null, lengthMin: appointment.length_min } });
  };
  const words = seat ? `${dayShort(seat.day)}, ${formatTime(exact || seat.slot)}` : '';
  return (
    <SheetFrame
      layout={layout}
      title={title}
      sub={`Was ${formatDay(appointment.day)}${appointment.exact_time ? `, ${formatTime(appointment.exact_time)}` : ''}. That stays in their history.`}
      backLabel="Back"
      onBack={onBack}
      bar={
        how === 'seat' ? (
          seat ? (
            <Button variant="action" block onClick={move}>
              Move to {words}
            </Button>
          ) : (
            <p className="fb-f-hint">
              <b>Tap a seat for {first}.</b> A new time puts them on that day’s sheet.
            </p>
          )
        ) : null
      }
    >
      <div className="fb-f-page">
        <Segments
          label="New time or callback"
          value={how}
          onChange={setHow}
          options={[{ id: 'seat', label: 'Pick a seat' }, ...(canRing ? [{ id: 'callback' as const, label: 'Set a callback' }] : [])]}
        />
        {problem ? <div className="fb-result fb-result--bad" role="alert">{problem}</div> : null}
        <section className="fb-card fb-f-switch">
          <SwitchRow label="We met in person" hint={met ? 'Their 1-year date starts over today' : 'Off if they called or texted'} on={met} onChange={setMet} />
        </section>
        {how === 'callback' ? (
          <section className="fb-card">
            <CallbackPicker
              today={today}
              cb={cb}
              onEdit={(p) => setCb({ ...cb, ...p, error: null })}
              onCancel={onBack}
              onSave={() => onMove({ met, next: { kind: 'callback', dueDate: cb.date, dueTime: cb.time, note: cb.note } })}
            />
          </section>
        ) : (
          <>
            {seat ? (
              <section className="fb-card fb-two" aria-label="Exact time and address">
                <label>
                  <span className="fb-field-label">Exact time</span>
                  <input type="time" className="fb-field" value={exact} onChange={(e) => setExact(e.target.value)} />
                </label>
                {appointment.kind === 'virtual' ? null : (
                  <label>
                    <span className="fb-field-label">Address</span>
                    <input className="fb-field" value={address} autoComplete="off" onChange={(e) => setAddress(e.target.value)} />
                  </label>
                )}
              </section>
            ) : null}
            <div className="fb-seg" role="group" aria-label="Days on the board">
              {pairs.map((p, i) => (
                <button key={p.join()} type="button" className="fb-seg__btn" aria-pressed={i === pair} onClick={() => setPair(i)}>
                  {p.map((d) => dayShort(d)).join(' & ')}
                </button>
              ))}
            </div>
            <Legend />
            {peek ? <div className="fb-c-peek" role="status">{peek}</div> : null}
            <BookingBoard
              days={days}
              appointments={others}
              leadsById={leadsById}
              added={seat}
              addedName={lead.name}
              onPick={(s) => (setSeat(s), setExact(s.exact ?? ''), setPeek(null))}
              onPeek={setPeek}
              hints={hints}
              layout={layout}
            />
            <AnyTime today={today} appointments={others} onBook={(s) => (setSeat(s), setExact(s.exact ?? ''))} />
          </>
        )}
      </div>
    </SheetFrame>
  );
}
