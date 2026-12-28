/**
 * Pieces of Leads that the phone and the PC share: finding and ordering
 * people, possible duplicates (join with Undo), the 1-year buttons (Call, Book,
 * Later), and booking someone on the two-day board.
 */
import { addBooking, type BookAction, type ChangeSet, emptyChanges, RuleError } from '@fieldbook/core/booking';
import { addCallbackFor, canCall } from '@fieldbook/core/calls';
import { checkinLater } from '@fieldbook/core/checkin';
import { addDays, formatDay, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import { goingCold } from '@fieldbook/core/going-cold';
import { duplicatePairs, type DuplicatePair, leadMatches, mergeLeads, notTheSame, type LeadSort, sortLeads } from '@fieldbook/core/people';
import { setOffList } from '@fieldbook/core/person-edit';
import type { Lead } from '@fieldbook/core/schema';
import { useMemo, useState } from 'react';
import { CallLink } from '../calls/CallLink';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { type AppData, type CheckinCard, type LeadRow, makeCtx } from '../data';
import { PhoneBoard } from '../calls/PhoneBoard';
import { existingOf } from '../field/keep';
import { TeamDncNote } from '../team/context';
import { KnockStatus } from './Status';
import './knock.css';
import type { KnockWork } from './work';

/** How far Later pushes a check-in. */
export const LATER_DAYS = 14;

export const SORTS: [LeadSort, string][] = [
  ['name', 'A to Z'],
  ['met', 'Recently met'],
  ['added', 'Newest'],
];

/** The rows to show: the ones that match, in the order he picked. */
export function filterLeads(rows: readonly LeadRow[], query: string, clientsOnly: boolean, sort: LeadSort): LeadRow[] {
  const q = query.trim();
  const found = rows.filter((r) => (!clientsOnly || r.client) && (!q || leadMatches(r.lead, q, r.sentBy ? { name: r.sentBy } : null)));
  const order = new Map(sortLeads(found.map((r) => r.lead), sort).map((l, i) => [l.id, i]));
  return found.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
}

/** Does this 1-year card match what he typed (name, phone, address, who sent them)? */
export const cardMatches = (c: Pick<CheckinCard, 'lead'>, query: string): boolean => !query.trim() || leadMatches(c.lead, query.trim());

export function SortChips({ value, onChange }: { value: LeadSort; onChange: (s: LeadSort) => void }) {
  return (
    <div className="fb-leads__sort" role="group" aria-label="Put in order">
      {SORTS.map(([id, label]) => (
        <button key={id} type="button" className="fb-filter" aria-pressed={value === id} onClick={() => onChange(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ duplicates

/** "2 people may be the same" and the way to join them. Nothing shows when there are none. */
export function Duplicates({ data, now, work }: { data: AppData; now: Date; work: KnockWork }) {
  const pairs = useMemo(() => duplicatePairs(data.leads), [data.leads]);
  const [open, setOpen] = useState(false);
  if (!pairs.length) return null;
  return (
    <section className="fb-card fb-stack" aria-label="Possible duplicates">
      <div className="fb-phone__between" style={{ alignItems: 'center', gap: 8 }}>
        <span>
          <span className="fb-menu__label">{pairs.length === 1 ? '1 pair may be the same person' : `${pairs.length} pairs may be the same person`}</span>
          <span className="fb-muted fb-small" style={{ display: 'block' }}>
            Join them into one card. Undo puts them back.
          </span>
        </span>
        <Button aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide' : 'Look'}
        </Button>
      </div>
      {open ? pairs.slice(0, 20).map((p) => <Pair key={`${p.a.id}|${p.b.id}`} pair={p} data={data} now={now} work={work} />) : null}
      {open ? <KnockStatus work={work} /> : null}
    </section>
  );
}

const when = (l: Lead) => (l.last_met_at ? `Met ${formatDay(toISODate(parseTimestamp(l.last_met_at)))}` : 'Never met');

function Pair({ pair, data, now, work }: { pair: DuplicatePair; data: AppData; now: Date; work: KnockWork }) {
  // The older card is the one kept, unless he picks the other.
  const [keepA, setKeepA] = useState(pair.a.created_at <= pair.b.created_at);
  const [keep, drop] = keepA ? [pair.a, pair.b] : [pair.b, pair.a];
  const who = (l: Lead, mine: boolean) => (
    <label className="fb-dupe__who">
      <span className="fb-menu__label">{l.name}</span>
      <span className="fb-mono fb-small">{l.phone ?? 'No phone'}</span>
      <span className="fb-muted fb-small">{l.address ?? 'No address'}</span>
      <span className="fb-muted fb-small">{when(l)}</span>
      <span className="fb-small">
        <input type="radio" name={`keep-${pair.a.id}-${pair.b.id}`} checked={mine} onChange={() => setKeepA(l.id === pair.a.id)} /> Keep this card
      </span>
    </label>
  );
  return (
    <div className="fb-dupe">
      <div className="fb-label">{pair.why}</div>
      <div className="fb-dupe__pair">
        {who(pair.a, keepA)}
        {who(pair.b, !keepA)}
      </div>
      <div className="fb-row">
        <Button variant="action" onClick={() => work.save(`joined ${drop.name} into ${keep.name}`, () => mergeLeads(keep, drop, data, makeCtx(data, now)))}>
          Join them
        </Button>
        <Button onClick={() => work.save('said they are not the same person', () => notTheSame(pair.a, pair.b, makeCtx(data, now)))}>Not the same</Button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ met, and nothing set next

export function GoingCold({ data, now, work, onBook, onOpen }: { data: AppData; now: Date; work: KnockWork; onBook: (leadId: string) => void; onOpen: (leadId: string) => void }) {
  const today = toISODate(now);
  const cold = useMemo(() => goingCold(data, today), [data, today]);
  const [all, setAll] = useState(false);
  if (!cold.length) return null;
  const tomorrow = addDays(today, 1);
  return (
    <section className="fb-card fb-stack fb-cold" aria-label="Going cold">
      <div>
        <b>Going cold</b>
        <div className="fb-muted fb-small">You met them, and nothing is set next.</div>
      </div>
      {(all ? cold : cold.slice(0, 3)).map(({ lead: l, met }) => (
        <div key={l.id} className="fb-cold__row">
          <button type="button" className="fb-namelink fb-cold__who" onClick={() => onOpen(l.id)} aria-label={`Open ${l.name}`}>
            <span className="fb-line__name">{l.name}</span>
            <span className="fb-muted fb-line__sub">Met {formatDay(met)}</span>
          </button>
          {canCall(l) && l.phone ? <CallLink leadId={l.id} name={l.name} phone={l.phone} /> : null}
          <span className="fb-row fb-cold__acts">
            <Button onClick={() => onBook(l.id)}>Book</Button>
            {canCall(l) && l.phone ? (
              <Button onClick={() => work.save(`call ${l.name} back tomorrow`, () => addCallbackFor(l, { kind: 'callback', dueDate: tomorrow, dueTime: null, note: '' }, existingOf(data), makeCtx(data, now)))}>Call tomorrow</Button>
            ) : null}
          </span>
        </div>
      ))}
      {cold.length > 3 ? (
        <button type="button" className="fb-l__link" style={{ alignSelf: 'flex-start' }} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show ${cold.length - 3} more`}
        </button>
      ) : null}
    </section>
  );
}

// ------------------------------------------------------------------ people he took off

export function HiddenPeople({ rows, data, now, work, onOpen }: { rows: readonly LeadRow[]; data: AppData; now: Date; work: KnockWork; onOpen: (leadId: string) => void }) {
  const [open, setOpen] = useState(false);
  if (!rows.length) return null;
  return (
    <section className="fb-stack" aria-label="Taken off your list">
      <Button aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide' : `Off your list (${rows.length})`}
      </Button>
      {open
        ? rows.map((r) => (
            <div key={r.id} className="fb-line">
              <button type="button" className="fb-line__main fb-namelink" style={{ textAlign: 'left' }} onClick={() => onOpen(r.id)} aria-label={`Open ${r.name}`}>
                <span className="fb-line__name">{r.name}</span>
                <span className="fb-muted fb-line__sub">{r.sub || r.state}</span>
              </button>
              <Button onClick={() => work.save(`brought ${r.name} back`, () => setOffList(r.lead, false, data, makeCtx(data, now)))}>Bring back</Button>
            </div>
          ))
        : null}
    </section>
  );
}

// ------------------------------------------------------------------ the 1-year buttons

/** Call, Book and Later on a 1-year card. Do not call and Do not contact turn Call off. */
export function YearButtons({ card, data, now, work, onBook }: { card: CheckinCard; data: AppData; now: Date; work: KnockWork; onBook: (leadId: string) => void }) {
  const lead = card.lead;
  const off = lead.do_not_contact ? 'Do not contact' : lead.do_not_call ? 'Do not call' : null;
  return (
    <>
      {off ? null : <TeamDncNote phone={lead.phone} />}
      <div className="fb-row">
        {off || !card.phone ? (
          <Button disabled>{off ?? 'No phone yet'}</Button>
        ) : (
          <a className="fb-btn fb-btn--action" style={{ minHeight: 44 }} href={`tel:${card.phone}`}>
            Call
          </a>
        )}
        <Button disabled={Boolean(lead.do_not_contact)} onClick={() => onBook(card.id)}>
          Book
        </Button>
        <Button
          aria-label={`Later, in ${LATER_DAYS} days`}
          onClick={() => work.save(`pushed ${card.name} back ${LATER_DAYS} days`, () => checkinLater({ id: card.id }, addDays(toISODate(now), LATER_DAYS), makeCtx(data, now)))}
        >
          Later
        </Button>
      </div>
    </>
  );
}

/** The two-day board for one person. Saves the booking (with Undo) and says where it went. */
export function BookPerson({ lead, data, now, work, layout, onDone }: { lead: Lead; data: AppData; now: Date; work: KnockWork; layout: 'phone' | 'desktop'; onDone: (said: string) => void }) {
  const leadsById = useMemo(() => new Map(data.leads.map((l) => [l.id, l])), [data.leads]);
  return (
    <>
      <KnockStatus work={work} />
      <PhoneBoard
        data={data}
        leadsById={leadsById}
        name={lead.name}
        layout={layout}
        onBook={(s) => {
          const action: BookAction = { kind: 'book', day: s.day, slot: s.slot, seat: s.seat, exactTime: s.exact ?? null };
          const ok = work.save(`booked ${lead.name}`, () => {
            const changes: ChangeSet = emptyChanges();
            if (lead.do_not_contact) throw new RuleError(`${lead.name} is marked Do not contact.`);
            addBooking({ id: lead.id, address: lead.address }, action, { appointments: data.appointments, callbacks: data.callbacks, routeDays: data.route_days, routeStops: data.route_stops }, makeCtx(data, now), changes);
            return changes;
          });
          if (ok) onDone(`${lead.name} is booked for ${formatDay(s.day)}.`);
        }}
      />
    </>
  );
}

export const yearChip = (d: Pick<CheckinCard, 'isToday'>) => <Chip tone="check">{d.isToday ? 'Today' : '1 year'}</Chip>;
