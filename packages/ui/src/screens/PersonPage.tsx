import { revertChanges } from '@fieldbook/core/apply';
import { type ChangeSet, RuleError } from '@fieldbook/core/booking';
import { formatDay, type HHMM, type ISODate, toISODate } from '@fieldbook/core/dates';
import { addFact } from '@fieldbook/core/facts';
import { addForm } from '@fieldbook/core/forms';
import { cancelCallback, editAppointment, editCallback, editFact, editPerson, personPatch, setCallbackFor } from '@fieldbook/core/person-edit';
import { cancelAppointment } from '@fieldbook/core/appointments';
import { FACT_KINDS, LEAD_TYPES, type Appointment, type Callback, type Fact, type FactKind, type Lead, type LeadType } from '@fieldbook/core/schema';
import { undoFact } from '@fieldbook/core/facts';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { SwitchRow } from '../components/Switch';
import { type AppData, makeCtx } from '../data';
import type { LiveData } from '../live';
import { bookingLine, callbackLine, FACT_KIND_WORDS, personPage, type PersonPageView } from '../person';
import { SheetFrame } from '../sheet/Frame';
import { directionsUrl } from '@fieldbook/core/settings';
import { useSettings } from '../settings';

/** Opens someone's page from anywhere a name is shown. Left as nothing where no page can open. */
export type OpenPerson = (leadId: string) => void;

const LEAD_TYPE_WORDS: Record<LeadType, string> = { referral: 'Referral', pos: 'Possible (POS)', callback: 'Callback', reschedule: 'Reschedule', door: 'Door knock' };

const isEmpty = (c: ChangeSet) => Object.values(c.insert).every((r) => r.length === 0) && Object.values(c.update).every((r) => r.length === 0);

/** Saves a change set, and keeps the last one so it can be taken back. */
function useSaver(data: AppData, live: Pick<LiveData, 'apply' | 'update'>) {
  const [last, setLast] = useState<{ label: string; changes: ChangeSet; before: AppData } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const save = (label: string, make: () => ChangeSet): boolean => {
    try {
      const changes = make();
      if (isEmpty(changes)) {
        setProblem(null);
        return true;
      }
      live.apply(changes);
      setLast({ label, changes, before: data });
      setProblem(null);
      return true;
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
      setProblem(e.message);
      return false;
    }
  };
  const undo = () => {
    if (!last) return;
    live.update((d) => revertChanges(d, last.changes, last.before));
    setLast(null);
    setProblem(null);
  };
  return { last, problem, save, undo, clear: () => setProblem(null) };
}

type Editing = { kind: 'details' } | { kind: 'booking'; id: string } | { kind: 'callback'; id: string | 'new' } | { kind: 'fact'; id: string | 'new' } | null;

/** One person, with everything on it editable (board: PhonePerson2). Every save has an Undo. */
export function PersonPage({
  data,
  now,
  live,
  leadId,
  layout,
  backLabel,
  onBack,
}: {
  data: AppData;
  now: Date;
  live: Pick<LiveData, 'apply' | 'update'>;
  leadId: string;
  layout: 'phone' | 'desktop';
  backLabel: string;
  onBack: () => void;
}) {
  const { settings } = useSettings();
  const view = useMemo(() => personPage(data, leadId, now), [data, leadId, now]);
  const [editing, setEditing] = useState<Editing>(null);
  const { last, problem, save, undo, clear } = useSaver(data, live);
  const today = toISODate(now);
  const ctx = () => makeCtx(data, now);
  const existing = () => ({ appointments: data.appointments, callbacks: data.callbacks, routeDays: data.route_days, routeStops: data.route_stops });

  if (!view)
    return (
      <SheetFrame layout={layout} title="Not here" sub="This person isn't in your list." backLabel={backLabel} onBack={onBack}>
        <p className="fb-muted">They may have been hidden. Go back and pick someone else.</p>
      </SheetFrame>
    );
  const { lead } = view;
  const reach = lead.do_not_contact ? null : lead.phone;
  const sub = [lead.phone, lead.address].filter(Boolean).join(' · ') || 'No phone or address yet';
  const done = (label: string, make: () => ChangeSet) => {
    if (save(label, make)) setEditing(null);
  };

  return (
    <SheetFrame layout={layout} title={lead.name} sub={sub} backLabel={backLabel} onBack={onBack}>
      <div className="fb-person">
        <div className="fb-chips">
          {view.chips.map((c) => (
            <Chip key={c.text} tone={c.tone}>
              {c.text}
            </Chip>
          ))}
        </div>
        <div className="fb-row fb-person__actions">
          {reach && !lead.do_not_call ? (
            <a className="fb-btn fb-btn--action" href={`tel:${reach}`}>
              Call
            </a>
          ) : (
            <Button disabled>{lead.do_not_contact ? 'Do not contact' : lead.do_not_call ? 'Do not call' : 'No phone yet'}</Button>
          )}
          {lead.address ? (
            <a className="fb-btn" href={directionsUrl(settings.driving, lead.address)} target="_blank" rel="noreferrer">
              Directions
            </a>
          ) : (
            <Button disabled>No address</Button>
          )}
          <Button onClick={() => (clear(), setEditing(editing?.kind === 'details' ? null : { kind: 'details' }))} aria-expanded={editing?.kind === 'details'}>
            {editing?.kind === 'details' ? 'Close' : 'Edit'}
          </Button>
        </div>

        <div role="status" className="fb-person__status">
          {problem ? <div className="fb-result fb-result--bad">{problem}</div> : null}
          {last && !problem ? (
            <div className="fb-result fb-result--ok fb-person__saved">
              <span>Saved: {last.label}.</span>
              <Button onClick={undo} aria-label={`Undo: ${last.label}`}>
                Undo
              </Button>
            </div>
          ) : null}
        </div>

        {editing?.kind === 'details' ? (
          <DetailsForm
            lead={lead}
            hasBookings={view.bookings.length > 0}
            onCancel={() => (clear(), setEditing(null))}
            onSave={(edit) => done('details', () => editPerson(lead, edit, existing(), ctx()))}
          />
        ) : (
          <Details lead={lead} />
        )}

        <Section title="Booked and callbacks" action={<Button onClick={() => (clear(), setEditing({ kind: 'callback', id: 'new' }))}>Add a callback</Button>}>
          {view.bookings.map((a) =>
            editing?.kind === 'booking' && editing.id === a.id ? (
              <BookingForm
                key={a.id}
                a={a}
                onCancel={() => (clear(), setEditing(null))}
                onSave={(edit) => done('the booking', () => editAppointment(a, edit, existing(), ctx()))}
                onCancelBooking={() => done('cancelled the booking', () => cancelAppointment(a, existing(), ctx()))}
              />
            ) : (
              <Row key={a.id} {...bookingLine(a, today)} onEdit={() => (clear(), setEditing({ kind: 'booking', id: a.id }))} label={`Edit booking: ${bookingLine(a, today).title}`} />
            ),
          )}
          {editing?.kind === 'callback' && editing.id === 'new' ? (
            <CallbackForm
              onCancel={() => (clear(), setEditing(null))}
              onSave={(v) => done('a callback', () => setCallbackFor(lead, { dueDate: v.date, dueTime: v.time, note: v.note }, existing(), ctx()))}
            />
          ) : null}
          {view.callbacks.map((c) =>
            editing?.kind === 'callback' && editing.id === c.id ? (
              <CallbackForm
                key={c.id}
                cb={c}
                onCancel={() => (clear(), setEditing(null))}
                onSave={(v) => done('the callback', () => editCallback(c, { dueDate: v.date, dueTime: v.time, note: v.note }, ctx()))}
                onRemove={() => done('took off the callback', () => cancelCallback(c, ctx()))}
              />
            ) : (
              <Row key={c.id} {...callbackLine(c, today)} onEdit={() => (clear(), setEditing({ kind: 'callback', id: c.id }))} label={`Edit callback: ${callbackLine(c, today).title}`} />
            ),
          )}
          {view.bookings.length + view.callbacks.length === 0 && editing?.kind !== 'callback' ? <p className="fb-muted fb-person__none">Nothing booked, and no callback.</p> : null}
        </Section>

        <Section title="Good to know" action={<Button onClick={() => (clear(), setEditing({ kind: 'fact', id: 'new' }))}>Add</Button>}>
          {editing?.kind === 'fact' && editing.id === 'new' ? (
            <FactForm
              onCancel={() => (clear(), setEditing(null))}
              onSave={(v) =>
                done('something good to know', () => {
                  const r = addFact({ leadId: lead.id, kind: v.kind, text: v.text }, data.facts, ctx());
                  if (!r.saved) throw new RuleError(r.message);
                  return r.changes;
                })
              }
            />
          ) : null}
          {view.facts.map((f) =>
            editing?.kind === 'fact' && editing.id === f.id ? (
              <FactForm
                key={f.id}
                fact={f}
                onCancel={() => (clear(), setEditing(null))}
                onSave={(v) => done('what is good to know', () => editFact(f, v, data.facts, ctx()))}
                onRemove={() => done('removed it from good to know', () => undoFact(f, ctx()))}
              />
            ) : (
              <Row key={f.id} title={f.text} kind={FACT_KIND_WORDS[f.kind]} onEdit={() => (clear(), setEditing({ kind: 'fact', id: f.id }))} label={`Edit: ${f.text}`} />
            ),
          )}
          {view.facts.length === 0 && editing?.kind !== 'fact' ? <p className="fb-muted fb-person__none">Nothing yet. Add a pet, family, work or what they like.</p> : null}
          <p className="fb-muted fb-small fb-person__none">Something you remove here isn't added again by Call Review.</p>
        </Section>

        <Section title="History">
          {view.history.map((h) => (
            <div className="fb-person__hist" key={h.id}>
              <span className="fb-mono fb-muted">{h.when}</span>
              <span className="fb-label">{h.kind}</span>
              <span>{h.text}</span>
            </div>
          ))}
          {view.history.length === 0 ? <p className="fb-muted fb-person__none">No calls or visits yet.</p> : null}
        </Section>

        <div className="fb-row fb-person__foot">
          {view.client ? (
            <>
              <Button disabled={view.hasCodForm} onClick={() => save('COD form to sign, on today’s list', () => addForm('cod', { lead, day: today }, data.sales, existing(), ctx()))}>
                {view.hasCodForm ? 'COD form is on the list' : 'COD letter came'}
              </Button>
              <Button disabled={view.hasOpaiForm} onClick={() => save('OPAI form to sign, on today’s list', () => addForm('opai', { lead, day: today }, data.sales, existing(), ctx()))}>
                {view.hasOpaiForm ? 'OPAI form is on the list' : 'OPAI form to sign'}
              </Button>
            </>
          ) : null}
          <Button onClick={() => (clear(), setEditing({ kind: 'details' }))}>Add a note</Button>
        </div>
      </div>
    </SheetFrame>
  );
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="fb-card fb-person__section" aria-label={title}>
      <div className="fb-phone__between fb-person__head">
        <h2 className="fb-label">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Row({ title, sub, kind, onEdit, label }: { title: string; sub?: string; kind?: string; onEdit: () => void; label: string }) {
  return (
    <div className="fb-line fb-person__row">
      <span className="fb-line__main">
        {kind ? <span className="fb-label fb-person__kind">{kind}</span> : null}
        <span className="fb-person__title">{title}</span>
        {sub ? <span className="fb-muted fb-line__sub">{sub}</span> : null}
      </span>
      <Button onClick={onEdit} aria-label={label}>
        Edit
      </Button>
    </div>
  );
}

function Details({ lead }: { lead: Lead }) {
  const rows: [string, string | null][] = [
    ['Phone', lead.phone],
    ['Address', lead.address],
    ['Sponsor', lead.sponsor_text],
    ['Look for', lead.spot_it],
    ['Kind', LEAD_TYPE_WORDS[lead.lead_type]],
    ['Notes', lead.notes],
  ];
  return (
    <section className="fb-card fb-person__section" aria-label="Details">
      <dl className="fb-person__dl">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="fb-label">{k}</dt>
            <dd className={k === 'Phone' ? 'fb-mono' : undefined}>{v ?? <span className="fb-muted">None</span>}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Box({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="fb-person__box">
      <span className="fb-field-label">{label}</span>
      {children}
    </label>
  );
}

function DetailsForm({ lead, hasBookings, onSave, onCancel }: { lead: Lead; hasBookings: boolean; onSave: (e: Parameters<typeof personPatch>[1]) => void; onCancel: () => void }) {
  const [v, set] = useState({
    name: lead.name,
    phone: lead.phone ?? '',
    address: lead.address ?? '',
    sponsor: lead.sponsor_text ?? '',
    spotIt: lead.spot_it ?? '',
    notes: lead.notes ?? '',
    leadType: lead.lead_type,
    possible: Boolean(lead.possible),
    doNotCall: Boolean(lead.do_not_call),
    doNotContact: Boolean(lead.do_not_contact),
  });
  const up = <K extends keyof typeof v>(k: K, to: (typeof v)[K]) => set((s) => ({ ...s, [k]: to }));
  return (
    <form
      className="fb-card fb-stack fb-person__form"
      aria-label="Edit details"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ name: v.name, phone: v.phone, address: v.address, sponsor: v.sponsor, spotIt: v.spotIt, notes: v.notes, leadType: v.leadType, possible: v.possible, doNotCall: v.doNotCall, doNotContact: v.doNotContact });
      }}
    >
      <Box label="Name">
        <input className="fb-field" value={v.name} onChange={(e) => up('name', e.target.value)} autoComplete="off" />
      </Box>
      <div className="fb-two">
        <Box label="Phone">
          <input className="fb-field fb-mono" inputMode="tel" value={v.phone} onChange={(e) => up('phone', e.target.value)} autoComplete="off" />
        </Box>
        <Box label="Sponsor">
          <input className="fb-field" value={v.sponsor} onChange={(e) => up('sponsor', e.target.value)} autoComplete="off" />
        </Box>
      </div>
      <Box label="Address">
        <input className="fb-field" value={v.address} onChange={(e) => up('address', e.target.value)} autoComplete="off" />
      </Box>
      <Box label="What to look for (car, house)">
        <input className="fb-field" value={v.spotIt} onChange={(e) => up('spotIt', e.target.value)} autoComplete="off" />
      </Box>
      <Box label="Notes">
        <textarea className="fb-field" rows={4} value={v.notes} onChange={(e) => up('notes', e.target.value)} />
      </Box>
      <Box label="Kind of lead (picks the script)">
        <select className="fb-field" value={v.leadType} onChange={(e) => up('leadType', e.target.value as LeadType)}>
          {LEAD_TYPES.map((t) => (
            <option key={t} value={t}>
              {LEAD_TYPE_WORDS[t]}
            </option>
          ))}
        </select>
      </Box>
      <SwitchRow label="Possible" hint={v.possible ? 'Marked Possible' : 'Not marked'} on={v.possible} onChange={(on) => up('possible', on)} />
      <SwitchRow label="Do not call" hint={v.doNotCall ? 'No phone calls or callbacks. Visits are fine.' : 'You can call them'} on={v.doNotCall} onChange={(on) => up('doNotCall', on)} />
      <SwitchRow label="Do not contact" hint={v.doNotContact ? 'Leave them alone completely.' : 'You can reach them'} on={v.doNotContact} onChange={(on) => up('doNotContact', on)} />
      {(v.doNotCall || v.doNotContact) && hasBookings ? <p className="fb-said">They still have a booking. It stays until you cancel it below.</p> : null}
      <p className="fb-muted fb-small">Health details are never saved. Turning on Do not call or Do not contact closes their callbacks.</p>
      <div className="fb-row">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="action">
          Save
        </Button>
      </div>
    </form>
  );
}

function BookingForm({ a, onSave, onCancel, onCancelBooking }: { a: Appointment; onSave: (e: { day: ISODate; time: HHMM | null; address: string; lengthMin: number; notes: string }) => void; onCancel: () => void; onCancelBooking: () => void }) {
  const [v, set] = useState({ day: a.day, time: a.exact_time ?? '', address: a.address ?? '', length: String(a.length_min), notes: a.notes ?? '' });
  const [sure, setSure] = useState(false);
  return (
    <form
      className="fb-card fb-stack fb-person__form"
      aria-label={`Edit booking on ${formatDay(a.day)}`}
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ day: v.day, time: v.time || null, address: v.address, lengthMin: Number(v.length) || 0, notes: v.notes });
      }}
    >
      <div className="fb-two">
        <Box label="Day">
          <input className="fb-field" type="date" value={v.day} onChange={(e) => e.target.value && set({ ...v, day: e.target.value })} />
        </Box>
        <Box label="Exact time">
          <input className="fb-field fb-mono" type="time" value={v.time} onChange={(e) => set({ ...v, time: e.target.value })} />
        </Box>
      </div>
      {a.kind === 'virtual' ? null : (
        <Box label="Address">
          <input className="fb-field" value={v.address} onChange={(e) => set({ ...v, address: e.target.value })} autoComplete="off" />
        </Box>
      )}
      <div className="fb-two">
        <Box label="Minutes">
          <input className="fb-field fb-mono" inputMode="numeric" value={v.length} onChange={(e) => set({ ...v, length: e.target.value.replace(/\D/g, '') })} />
        </Box>
      </div>
      <Box label="Notes">
        <input className="fb-field" value={v.notes} onChange={(e) => set({ ...v, notes: e.target.value })} autoComplete="off" />
      </Box>
      <div className="fb-row">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="action">
          Save
        </Button>
      </div>
      {sure ? (
        <div className="fb-said">
          <p>Cancel this booking? It frees the seat and stays in their history.</p>
          <div className="fb-row">
            <Button onClick={() => setSure(false)}>Keep it</Button>
            <Button variant="late" onClick={onCancelBooking}>
              Cancel booking
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="late" onClick={() => setSure(true)}>
          Cancel this booking
        </Button>
      )}
    </form>
  );
}

function CallbackForm({ cb, onSave, onCancel, onRemove }: { cb?: Callback; onSave: (v: { date: ISODate; time: HHMM | null; note: string }) => void; onCancel: () => void; onRemove?: () => void }) {
  const [v, set] = useState({ date: cb?.due_date ?? toISODate(new Date()), time: cb?.due_time ?? '', note: cb?.note ?? '' });
  return (
    <form
      className="fb-card fb-stack fb-person__form"
      aria-label={cb ? 'Edit callback' : 'New callback'}
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ date: v.date, time: v.time || null, note: v.note });
      }}
    >
      <div className="fb-two">
        <Box label="Call back on">
          <input className="fb-field" type="date" value={v.date} onChange={(e) => e.target.value && set({ ...v, date: e.target.value })} />
        </Box>
        <Box label="Time (if they said one)">
          <input className="fb-field fb-mono" type="time" value={v.time} onChange={(e) => set({ ...v, time: e.target.value })} />
        </Box>
      </div>
      <Box label="Note">
        <input className="fb-field" value={v.note} onChange={(e) => set({ ...v, note: e.target.value })} autoComplete="off" />
      </Box>
      <div className="fb-row">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="action">
          Save
        </Button>
      </div>
      {onRemove ? (
        <Button variant="late" onClick={onRemove}>
          Take this callback off the list
        </Button>
      ) : null}
    </form>
  );
}

function FactForm({ fact, onSave, onCancel, onRemove }: { fact?: Fact; onSave: (v: { text: string; kind: FactKind }) => void; onCancel: () => void; onRemove?: () => void }) {
  const [v, set] = useState({ text: fact?.text ?? '', kind: fact?.kind ?? ('family' as FactKind) });
  const id = useId();
  return (
    <form
      className="fb-card fb-stack fb-person__form"
      aria-label={fact ? 'Edit' : 'Add something good to know'}
      onSubmit={(e) => {
        e.preventDefault();
        onSave(v);
      }}
    >
      <Box label="What to ask about">
        <input className="fb-field" value={v.text} onChange={(e) => set({ ...v, text: e.target.value })} autoComplete="off" placeholder="Grandson Eli, 6" />
      </Box>
      <label htmlFor={id} className="fb-person__box">
        <span className="fb-field-label">Kind</span>
        <select id={id} className="fb-field" value={v.kind} onChange={(e) => set({ ...v, kind: e.target.value as FactKind })}>
          {FACT_KINDS.map((k) => (
            <option key={k} value={k}>
              {FACT_KIND_WORDS[k]}
            </option>
          ))}
        </select>
      </label>
      <p className="fb-muted fb-small">Never health, money or legal trouble, or an ID or bank number.</p>
      <div className="fb-row">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="action">
          Save
        </Button>
      </div>
      {onRemove ? (
        <Button variant="late" onClick={onRemove}>
          Remove
        </Button>
      ) : null}
    </form>
  );
}
