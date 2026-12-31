import { CalledBeforeCard } from '../called/CalledBefore';
import { revertChanges } from '@fieldbook/core/apply';
import { type ChangeSet, RuleError } from '@fieldbook/core/booking';
import { formatDay, type HHMM, type ISODate, toISODate } from '@fieldbook/core/dates';
import { addFact } from '@fieldbook/core/facts';
import { addForm } from '@fieldbook/core/forms';
import { cancelCallback, editAppointment, editCallback, editFact, editPerson, personPatch, setCallbackFor, setOffList } from '@fieldbook/core/person-edit';
import { cancelAppointment } from '@fieldbook/core/appointments';
import { bringBackPerson, canDelete, deletePerson } from '@fieldbook/core/person-delete';
import { FACT_KINDS, LEAD_TYPES, type Appointment, type Callback, type Fact, type FactKind, type Lead, type LeadType, type TextKind } from '@fieldbook/core/schema';
import { undoFact } from '@fieldbook/core/facts';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { CallLink } from '../calls/CallLink';
import { Chip } from '../components/Chip';
import { SureButton } from '../components/Sure';
import { SwitchRow } from '../components/Switch';
import { TeamDncNote } from '../team/context';
import { type AppData, makeCtx } from '../data';
import type { LiveData } from '../live';
import { bookingLine, callbackLine, FACT_KIND_WORDS, personPage, type PersonPageView } from '../person';
import { setGone, useGone } from '../personUndo';
import { SheetFrame } from '../sheet/Frame';
import { directionsUrl } from '@fieldbook/core/settings';
import { smsLink } from '@fieldbook/core/confirm';
import { editSale } from '@fieldbook/core/sales';
import { textsForPerson } from '@fieldbook/core/texts';
import { addDays } from '@fieldbook/core/dates';
import { normalizePhone } from '@fieldbook/core/duplicates';
import { myName } from '../data';
import { WEB_DEVICE } from '../device';
import { DraftDate } from '../field/DraftDate';
import { useSettings } from '../settings';
import { useTextRows, useTextWork } from '../texts/marks';
import { STATE_CHIP, TextCard } from '../texts/TextCard';

/** Opens someone's page from anywhere a name is shown. Left as nothing where no page can open. */
export type OpenPerson = (leadId: string) => void;

const LEAD_TYPE_WORDS: Record<LeadType, string> = { referral: 'Referral', pos: 'Possible (POS)', callback: 'Callback', reschedule: 'Reschedule', door: 'Door knock' };

const isEmpty = (c: ChangeSet) => Object.values(c.insert).every((r) => r.length === 0) && Object.values(c.update).every((r) => r.length === 0);

/** Saves a change set, and keeps the last one so it can be taken back. */
export function useSaver(data: AppData, live: Pick<LiveData, 'apply' | 'update'>) {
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

type Editing = { kind: 'details' } | { kind: 'note' } | { kind: 'booking'; id: string } | { kind: 'callback'; id: string | 'new' } | { kind: 'fact'; id: string | 'new' } | null;

/** One person, with everything on it editable (board: PhonePerson2). Every save has an Undo. */
export function PersonPage({
  data,
  now,
  live,
  leadId,
  layout,
  backLabel,
  onBack,
  onOpen,
}: {
  data: AppData;
  now: Date;
  live: Pick<LiveData, 'apply' | 'update' | 'practice' | 'now'>;
  leadId: string;
  layout: 'phone' | 'desktop';
  backLabel: string;
  onBack: () => void;
  /** Opens someone else's page (who sent them, who they sent). Left out: names are not links. */
  onOpen?: OpenPerson;
}) {
  const { settings } = useSettings();
  const view = useMemo(() => personPage(data, leadId, now), [data, leadId, now]);
  const [editing, setEditing] = useState<Editing>(null);
  const { last, problem, save, undo, clear } = useSaver(data, live);
  const gone = useGone();
  const deleted = gone?.id === leadId ? gone : null;
  const today = toISODate(now);
  const { synced: textsOn } = useTextWork(data, live);
  const ctx = () => makeCtx(data, now);
  const existing = () => ({ appointments: data.appointments, callbacks: data.callbacks, routeDays: data.route_days, routeStops: data.route_stops });

  if (!view && deleted)
    return (
      <SheetFrame layout={layout} title="Deleted" sub={`${deleted.name} is gone, with their calls, bookings and notes.`} backLabel={backLabel} onBack={onBack}>
        <div role="status" className="fb-result fb-result--ok fb-person__saved">
          <span>Changed your mind? Undo brings everything back.</span>
          <Button onClick={() => (live.update((d) => bringBackPerson(d, deleted.what)), setGone(null))}>Undo</Button>
        </div>
      </SheetFrame>
    );
  if (!view)
    return (
      <SheetFrame layout={layout} title="Not here" sub="This person isn't in your list." backLabel={backLabel} onBack={onBack}>
        <p className="fb-muted">They may have been hidden. Go back and pick someone else.</p>
      </SheetFrame>
    );
  const { lead } = view;
  const sale = data.sales.filter((s) => s.lead_id === lead.id && s.kind === 'new').sort((a, b) => b.at.localeCompare(a.at))[0];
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
            <CallLink leadId={lead.id} name={lead.name} phone={reach} className="fb-btn fb-btn--action">
              Call
            </CallLink>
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

        {lead.do_not_call || lead.do_not_contact ? null : <TeamDncNote phone={lead.phone} />}
        <CalledBeforeCard data={data} number={lead.phone} skipLeadId={lead.id} onOpenLead={onOpen} />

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
            onCancel={() => (clear(), setEditing(null))}
            onSave={(edit) => done('details', () => editPerson(lead, edit, existing(), ctx()))}
          />
        ) : (
          <>
            <Details lead={lead} sentBy={view.sentBy} sent={view.sent} onOpen={onOpen} />
            {editing?.kind === 'note' ? (
              <NoteForm onCancel={() => (clear(), setEditing(null))} onSave={(text) => done('your note', () => editPerson(lead, { notes: [lead.notes, text.trim()].filter(Boolean).join('\n') }, existing(), ctx()))} />
            ) : (
              <Button style={{ alignSelf: 'flex-start' }} onClick={() => (clear(), setEditing({ kind: 'note' }))}>
                Add a note
              </Button>
            )}
          </>
        )}

        <Section title="Booked and callbacks" action={<Button onClick={() => (clear(), setEditing({ kind: 'callback', id: 'new' }))}>Add a callback</Button>}>
          {view.bookings.map((a) =>
            editing?.kind === 'booking' && editing.id === a.id ? (
              <BookingForm
                key={a.id}
                a={a}
                onCancel={() => (clear(), setEditing(null))}
                onSave={(edit) => done('the booking', () => editAppointment(a, edit, existing(), ctx()))}
              />
            ) : (
              <Row key={a.id} {...bookingLine(a, today)} onEdit={() => (clear(), setEditing({ kind: 'booking', id: a.id }))} label={`Move or edit: ${bookingLine(a, today).title}`} edit="Move" onRemove={() => (clear(), save('took them off the sheet', () => cancelAppointment(a, existing(), ctx())))} removeLabel={`Take off: ${bookingLine(a, today).title}`} />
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
              <Row key={c.id} {...callbackLine(c, today)} onEdit={() => (clear(), setEditing({ kind: 'callback', id: c.id }))} label={`Move or edit callback: ${callbackLine(c, today).title}`} edit="Move" onRemove={() => (clear(), save('took off the callback', () => cancelCallback(c, ctx())))} removeLabel={`Take off callback: ${callbackLine(c, today).title}`} />
            ),
          )}
          {view.bookings.length + view.callbacks.length === 0 && editing?.kind !== 'callback' ? <p className="fb-muted fb-person__none">Nothing booked, and no callback.</p> : null}
        </Section>

        <Texts data={data} now={now} live={live} lead={lead} phone={layout === 'phone'} />
        {sale ? (
          <Section title="First draft">
            <DraftDate value={sale.draft_on} ready={textsOn} onChange={(draftOn) => save('the first draft date', () => editSale(sale, { draftOn }, ctx()))} />
          </Section>
        ) : null}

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

        <Section title="Calls and visits">
          <div className="fb-marks">
            <MarkRow
              title="Do not call"
              on={Boolean(lead.do_not_call)}
              hint={lead.do_not_call ? 'No phone calls or callbacks. Visits are fine.' : 'You can call them.'}
              turnOn="Turn on Do not call"
              turnOff="Turn off Do not call"
              onSet={(on) => save(on ? 'Do not call on' : 'Do not call off', () => editPerson(lead, { doNotCall: on }, existing(), ctx()))}
            />
            <MarkRow
              title="Do not contact"
              on={Boolean(lead.do_not_contact)}
              hint={lead.do_not_contact ? 'Leave them alone completely. No calls, no visits.' : 'You can reach them.'}
              turnOn="Turn on Do not contact"
              turnOff="Turn off Do not contact"
              onSet={(on) => save(on ? 'Do not contact on' : 'Do not contact off', () => editPerson(lead, { doNotContact: on }, existing(), ctx()))}
            />
            <MarkRow
              title="On your list"
              on={Boolean(lead.archived_at)}
              onLabel="Off your list"
              offLabel="On your list"
              hint={lead.archived_at ? 'Hidden from People and Calls. Their history stays.' : 'Shows in People.'}
              turnOn="Take off my list"
              turnOff="Bring back"
              onSet={(off) => save(off ? 'took them off your list' : 'brought them back', () => setOffList(lead, off, existing(), ctx()))}
            />
            <div className="fb-marks__row">
              <span>
                <span className="fb-menu__label">Delete</span>
                <span className="fb-muted fb-small" style={{ display: 'block' }}>
                  {canDelete(lead) ? 'Erases them, with their calls, bookings and notes.' : 'Not while they are marked above: the mark would go with them. Take them off your list instead.'}
                </span>
              </span>
              {canDelete(lead) ? (
                <SureButton
                  sure={`Tap again to delete ${lead.name.split(' ')[0]}`}
                  onSure={() => {
                    setGone({ id: lead.id, name: lead.name, what: deletePerson(data, lead.id).deleted });
                    live.update((d) => (d.leads.some((l) => l.id === lead.id) ? deletePerson(d, lead.id).data : d));
                  }}
                >
                  Delete
                </SureButton>
              ) : null}
            </div>
          </div>
          {(lead.do_not_call || lead.do_not_contact) && view.bookings.length ? <p className="fb-said">They still have a booking. It stays until you take it off, under “Booked and callbacks”.</p> : null}
        </Section>

        {view.client ? (
          <div className="fb-row fb-person__foot">
              <Button disabled={view.hasCodForm} onClick={() => save('COD form to sign, on today’s list', () => addForm('cod', { lead, day: today }, data.sales, existing(), ctx()))}>
                {view.hasCodForm ? 'COD form is on the list' : 'COD letter came'}
              </Button>
              <Button disabled={view.hasOpaiForm} onClick={() => save('OPAI form to sign, on today’s list', () => addForm('opai', { lead, day: today }, data.sales, existing(), ctx()))}>
                {view.hasOpaiForm ? 'OPAI form is on the list' : 'OPAI form to sign'}
              </Button>
          </div>
        ) : null}
      </div>
    </SheetFrame>
  );
}

const TEXT_NAMES: Record<TextKind, string> = { day_before: 'Day before reminder', day_of: 'Day of reminder', thanks: 'Thank you', draft_soon: 'First draft coming up', draft_day: 'First draft today' };

/** Every text about them, soonest first. One opens to change it or send it now. */
function Texts({ data: all, now, live, lead, phone }: { data: AppData; now: Date; live: Pick<LiveData, 'apply' | 'practice' | 'now'>; lead: Lead; phone: boolean }) {
  const { settings, me } = useSettings();
  const data = useTextRows(all);
  const work = useTextWork(all, live);
  const [open, setOpen] = useState<string | null>(null);
  const today = toISODate(now);
  const list = useMemo(() => textsForPerson(lead.id, data, settings.confirm, myName(data), data.ownerId, now), [lead.id, data, settings.confirm, now]);
  const number = normalizePhone(lead.phone ?? '');
  const can = number && !lead.do_not_call && !lead.do_not_contact;
  const day = (on: ISODate) => (on === today ? 'Today' : on === addDays(today, 1) ? 'Tomorrow' : formatDay(on));
  return (
    <Section
      title="Texts"
      action={
        can ? (
          <a className="fb-btn" href={smsLink(number, `Hi ${lead.name.trim().split(/\s+/)[0]}, it’s ${me.trim().split(/\s+/)[0] ?? ''}. `)}>
            Write one
          </a>
        ) : null
      }
    >
      {list.ready.map((t) =>
        open === t.id ? (
          <TextCard key={t.id} t={t} work={work} ctx={() => makeCtx(all, live.now())} device={phone ? { ...WEB_DEVICE, kind: 'iphone' } : WEB_DEVICE} heading={TEXT_NAMES[t.kind]} when={day(t.on)} />
        ) : (
          <button key={t.id} type="button" className="fb-line" onClick={() => setOpen(t.id)}>
            <span className="fb-line__main">
              <span className="fb-person__title">{TEXT_NAMES[t.kind]}</span>
            </span>
            {t.state === 'ready' ? <span className="fb-muted">{day(t.on)}</span> : <Chip tone={STATE_CHIP[t.state]!.tone}>{STATE_CHIP[t.state]!.words}</Chip>}
          </button>
        ),
      )}
      {list.ready.length ? null : <p className="fb-muted fb-person__none">{can ? 'None coming up. Reminders show here once they’re booked, and first draft texts once they have a date.' : list.skipped[0] ? `${list.skipped[0].why}, so they get no texts.` : lead.do_not_contact ? 'Do not contact, so they get no texts.' : lead.do_not_call ? 'Do not call, so they get no texts.' : 'No phone number, so they get no texts.'}</p>}
    </Section>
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

function Row({ title, sub, kind, onEdit, label, edit = 'Edit', onRemove, removeLabel }: { title: string; sub?: string; kind?: string; onEdit: () => void; label: string; edit?: string; onRemove?: () => void; removeLabel?: string }) {
  return (
    <div className="fb-line fb-person__row">
      <span className="fb-line__main">
        {kind ? <span className="fb-label fb-person__kind">{kind}</span> : null}
        <span className="fb-person__title">{title}</span>
        {sub ? <span className="fb-muted fb-line__sub">{sub}</span> : null}
      </span>
      <Button onClick={onEdit} aria-label={label}>
        {edit}
      </Button>
      {onRemove ? (
        <Button onClick={onRemove} aria-label={removeLabel}>
          Take off
        </Button>
      ) : null}
    </div>
  );
}

function Details({ lead, sentBy, sent, onOpen }: { lead: Lead; sentBy: PersonPageView['sentBy']; sent: PersonPageView['sent']; onOpen?: OpenPerson }) {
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
      {sentBy || sent.length ? (
        <dl className="fb-person__dl fb-sent">
          {sentBy ? (
            <div>
              <dt className="fb-label">Sent by</dt>
              <dd>
                {sentBy.leadId && onOpen ? (
                  <button type="button" className="fb-namelink" onClick={() => onOpen(sentBy.leadId!)}>
                    {sentBy.name}
                  </button>
                ) : (
                  sentBy.name
                )}
              </dd>
            </div>
          ) : null}
          {sent.length ? (
            <div>
              <dt className="fb-label">They sent</dt>
              <dd>
                {sent.map((p, i) => (
                  <span key={p.id}>
                    {i ? ', ' : ''}
                    {onOpen ? (
                      <button type="button" className="fb-namelink" onClick={() => onOpen(p.id)}>
                        {p.name}
                      </button>
                    ) : (
                      p.name
                    )}
                  </span>
                ))}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </section>
  );
}

/** A mark he turns on or off by hand. The first tap asks, the second does it. */
function MarkRow({ title, on, onLabel = 'On', offLabel = 'Off', hint, turnOn, turnOff, onSet }: { title: string; on: boolean; onLabel?: string; offLabel?: string; hint: string; turnOn: string; turnOff: string; onSet: (on: boolean) => void }) {
  return (
    <div className="fb-marks__row">
      <span>
        <span className="fb-menu__label">
          {onLabel === 'On' ? `${title}: ${on ? onLabel : offLabel}` : on ? onLabel : offLabel}
        </span>
        <span className="fb-muted fb-small" style={{ display: 'block' }}>
          {hint}
        </span>
      </span>
      <SureButton sure={`Tap again: ${(on ? turnOff : turnOn).toLowerCase()}`} onSure={() => onSet(!on)}>
        {on ? turnOff : turnOn}
      </SureButton>
    </div>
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

/** One box and Save. What is already there stays, and this goes under it. */
function NoteForm({ onSave, onCancel }: { onSave: (text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState('');
  return (
    <form className="fb-card fb-stack" aria-label="Add a note" onSubmit={(e) => (e.preventDefault(), onSave(text))}>
      <Box label="Your note">
        {/* eslint-disable-next-line jsx-a11y/no-autofocus -- he just asked for it */}
        <textarea className="fb-field" rows={3} autoFocus value={text} onChange={(e) => setText(e.target.value)} />
      </Box>
      <div className="fb-row">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="action" disabled={!text.trim()}>
          Save
        </Button>
      </div>
    </form>
  );
}

function DetailsForm({ lead, onSave, onCancel }: { lead: Lead; onSave: (e: Parameters<typeof personPatch>[1]) => void; onCancel: () => void }) {
  const [v, set] = useState({
    name: lead.name,
    phone: lead.phone ?? '',
    address: lead.address ?? '',
    sponsor: lead.sponsor_text ?? '',
    spotIt: lead.spot_it ?? '',
    notes: lead.notes ?? '',
    leadType: lead.lead_type,
    possible: Boolean(lead.possible),
  });
  const up = <K extends keyof typeof v>(k: K, to: (typeof v)[K]) => set((s) => ({ ...s, [k]: to }));
  return (
    <form
      className="fb-card fb-stack fb-person__form"
      aria-label="Edit details"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ name: v.name, phone: v.phone, address: v.address, sponsor: v.sponsor, spotIt: v.spotIt, notes: v.notes, leadType: v.leadType, possible: v.possible });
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
      <p className="fb-muted fb-small">Health details are never saved. Do not call, Do not contact and taking someone off your list are under “Calls and visits”.</p>
      <div className="fb-row">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="action">
          Save
        </Button>
      </div>
    </form>
  );
}

function BookingForm({ a, onSave, onCancel }: { a: Appointment; onSave: (e: { day: ISODate; time: HHMM | null; address: string; lengthMin: number; notes: string }) => void; onCancel: () => void }) {
  const [v, set] = useState({ day: a.day, time: a.exact_time ?? '', address: a.address ?? '', length: String(a.length_min), notes: a.notes ?? '' });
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
