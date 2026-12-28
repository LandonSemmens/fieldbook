/** The pieces of a stop's page: who it is, whether the address is right, its place in the day, and what follows. */
import { type Ctx, isForm, RuleError } from '@fieldbook/core/booking';
import { noteVisit } from '@fieldbook/core/person-edit';
import { offerTimes } from '@fieldbook/core/call-line';
import { callRecap } from '@fieldbook/core/call-insights';
import { addCallbackFor, canCall, nearHints } from '@fieldbook/core/calls';
import { missedText, smsLink } from '@fieldbook/core/confirm';
import { addDays, formatDay, formatTime, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import type { PlannedStop } from '@fieldbook/core/day-plan';
import { canFind } from '@fieldbook/core/geocode';
import { buildMessage, templateFor } from '@fieldbook/core/messages';
import type { Appointment, Lead, Visit, VisitOutcome } from '@fieldbook/core/schema';
import { outcomeName } from '@fieldbook/core/settings';
import { nextBookingDays } from '@fieldbook/core/slots';
import { readVisitTalk, type TalkOutcome, type VisitTalk } from '@fieldbook/core/visit-talk';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { CallbackPicker } from '../calls/Pieces';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon } from '../components/icons';
import { type AppData, askLine, makeCtx, myName } from '../data';
import { stateOf, timeNote } from '../field';
import { useSchedule, useSettings } from '../settings';
import { GoButton } from './GoButton';
import { existingOf } from './keep';
import { newCallback } from './Reschedule';
import { MessageBox } from './SalePieces';
import { messageFor, OttnButton, useOttn } from './SaleEditor';
import { FieldContext, type Look, lookOf, useFieldNews } from './services';
import type { StopWork } from './useStopWork';

/** What to remember for next time. It saves when he leaves the box, and shows the next time he is on his way there. */
export function VisitNote({ visit, draft, onDraft, work, ctx }: { visit: Visit; draft: string; onDraft: (note: string) => void; work: StopWork; ctx: () => Ctx }) {
  const [text, setText] = useState(draft || visit.notes || '');
  const [said, setSaid] = useState<[ok: boolean, text: string] | null>(null);
  const kept = useRef(visit.notes ?? '');
  const save = () => {
    if (text.trim() === kept.current) return;
    try {
      const changes = noteVisit(visit, text, ctx());
      kept.current = text.trim();
      work.save(work.label ? null : 'your note', () => changes);
      onDraft('');
      setSaid([true, text.trim() ? 'Note saved.' : 'Note taken off.']);
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
      setSaid([false, `${e.message} Your words are still here to fix.`]);
    }
  };
  // A tap on Next can take this page away while he is still in the box. Nothing he typed goes with it.
  const last = useRef(save);
  last.current = save;
  useEffect(() => () => last.current(), []);
  return (
    <section className="fb-stack" aria-label="Visit note">
      <label className="fb-stack fb-f-note">
        <b>Note for next time</b>
        <textarea className="fb-field" rows={2} value={text} placeholder="Wants to see the will kit. Come after 5." onChange={(e) => (setText(e.target.value), onDraft(e.target.value), setSaid(null))} onBlur={save} />
      </label>
      <div role="status" className={said && !said[0] ? 'fb-result fb-result--bad' : 'fb-muted fb-phone__small'}>
        {said?.[1]}
      </div>
    </section>
  );
}

export function Who({ data, now, stop, lead, address, drives, isToday, onPerson }: { data: AppData; now: Date; stop: PlannedStop | null; lead: Lead; address: string | null; drives: boolean; isToday: boolean; /** Left out where the name itself opens them. */ onPerson?: (id: string) => void }) {
  const { outcomes, rebuttals } = useSettings().settings;
  const recap = useMemo(() => callRecap(lead.id, data.call_reviews, rebuttals), [lead.id, data.call_reviews, rebuttals]);
  const ask = askLine(data.facts, lead.id);
  const today = toISODate(now);
  const last = data.visits.filter((v) => v.lead_id === lead.id && toISODate(parseTimestamp(v.at)) < today).sort((x, y) => x.at.localeCompare(y.at)).at(-1);
  const note = stop ? timeNote(stop) : null;
  const [state, tone] = stop && stop.state !== 'unmarked' ? stateOf(stop, isToday) : [null, 'note' as const];
  return (
    <section className="fb-card fb-stack" aria-label="Who it is">
      <div className="fb-chips fb-f-chips">
        {state ? <Chip tone={tone}>{state}</Chip> : null}
        {lead.do_not_contact ? <Chip tone="late">Do not contact</Chip> : lead.do_not_call ? <Chip tone="late">Do not call</Chip> : null}
        {lead.possible ? <Chip tone="interest">Possible</Chip> : null}
        {lead.sponsor_text ? <Chip tone="note">Sponsor: {lead.sponsor_text}</Chip> : null}
        {lead.spot_it ? (
          <Chip tone="spot" kind="Look for">
            {lead.spot_it}
          </Chip>
        ) : null}
      </div>
      {note ? <div>{note}</div> : null}
      {drives ? <div className="fb-f-address">{address ?? 'No address yet'}</div> : null}
      {stop?.state === 'ahead' && stop.legMin !== null ? (
        <div className="fb-muted">
          <span className="fb-mono">
            {stop.legMin} min{stop.legKm ? `, ${(stop.legKm * 0.6214).toFixed(1)} mi` : ''}
          </span>{' '}
          drive
        </div>
      ) : null}
      {ask ? (
        <div className="fb-ask">
          <b>Ask about</b> {ask}
        </div>
      ) : null}
      {recap ? (
        <div className="fb-f-recap">
          <b>On the phone, {formatDay(recap.day)}</b> {recap.line}
          {recap.pushed ? <div>{recap.pushed}</div> : null}
        </div>
      ) : null}
      {stop?.appointment.notes ? <div>{stop.appointment.notes}</div> : null}
      {last ? (
        <div className="fb-muted">
          Last time, {formatDay(toISODate(parseTimestamp(last.at)))}: {last.label ?? outcomeName(outcomes, last.outcome)}
          {last.notes ? `. ${last.notes}` : ''}
        </div>
      ) : null}
      <div className="fb-f-acts">
        {lead.phone && canCall(lead) ? (
          <a className={drives ? 'fb-btn' : 'fb-btn fb-btn--action'} href={`tel:${lead.phone}`} aria-label={`Call ${lead.name}`}>
            <Icon name="calls" />
            Call
          </a>
        ) : null}
        {drives && stop && stop.state !== 'ahead' ? <GoButton address={address} at={stop.at} /> : null}
        {onPerson ? (
          <Button onClick={() => onPerson(lead.id)}>
            <Icon name="leads" />
            Their page
          </Button>
        ) : null}
      </div>
    </section>
  );
}

function whereWords(address: string | null, look: Look | null, canAsk: boolean, first: string): [title: string, text: string] {
  if (!address) return ['No address yet', `Add it on ${first}’s page, or put the pin on the map yourself.`];
  if (!canFind(address)) return ['This address can’t be looked up', 'It needs a house number and a street. Fix the address, or put the pin on the map yourself.'];
  if (!canAsk) return ['Not on the map yet', 'This version can’t look up addresses. Put the pin on the map yourself.'];
  if (look?.state === 'unsure') return ['Is this the right place?', 'This is the closest match. Look before you drive.'];
  if (look?.state === 'none') return ['This address wasn’t found', 'Check the spelling, or put the pin on the map yourself. It helps to have your starting address, with the city and state, in Settings, Driving.'];
  if (look?.state === 'offline') return ['No signal to find this address', 'Fieldbook tries again by itself. The rest of the day still works.'];
  return ['Finding this address', 'It goes on the map as soon as it is found.'];
}

/**
 * He talks instead of tapping: the mic on the phone's keyboard writes the words, and what was understood shows under them.
 * The counts go in the boxes below by themselves. One tap saves all of it.
 */
export function TalkIn({ text, today, canSave, onText, onSave }: { text: string; today: string; canSave: (o: TalkOutcome) => string | null; onText: (text: string, heard: VisitTalk) => void; onSave: (o: TalkOutcome) => void }) {
  const heard = useMemo(() => readVisitTalk(text, today), [text, today]);
  const { counts: c, callback: cb, outcome } = heard;
  const label = outcome && canSave(outcome);
  const chips = [
    c.adp !== undefined ? `${c.adp} adp` : null,
    c.dc !== undefined ? `${c.dc} dc` : null,
    c.wk !== undefined ? `${c.wk} wk` : null,
    c.refs !== undefined ? `${c.refs} ${c.paper ? 'paper ' : ''}refs` : null,
    c.bb !== undefined ? `${c.bb} bb` : null,
    cb ? `Call back ${formatDay(cb.day)}${cb.time ? `, ${formatTime(cb.time)}` : ''}` : null,
    heard.note ? 'Note' : null,
  ].filter((x): x is string => x !== null);
  return (
    <section className="fb-stack fb-f-talk" aria-label="Say how it went">
      <label className="fb-stack fb-f-note">
        <b>Say how it went</b>
        <textarea className="fb-field" rows={2} value={text} placeholder="Tap the keyboard’s mic: Closed, two will kits, six referrals, 52.50. Call back Tuesday at 6." onChange={(e) => onText(e.target.value, readVisitTalk(e.target.value, today))} />
      </label>
      {chips.length ? (
        <div className="fb-chips" role="status">
          {chips.map((t) => (
            <Chip key={t} tone="note">
              {t}
            </Chip>
          ))}
        </div>
      ) : null}
      {heard.health ? <div className="fb-muted fb-phone__small">The part about health is left out. That is never saved.</div> : null}
      {label ? (
        <Button variant="action" style={{ minHeight: 48 }} onClick={() => onSave(outcome!)}>
          <Icon name="check" />
          Save: {label}
        </Button>
      ) : text.trim() ? (
        <div className="fb-muted fb-phone__small">Now tap how it ended.</div>
      ) : null}
    </section>
  );
}

/** Only speaks up when the address needs him: not found, more than one, or no signal. */
export function Where({ stop, lead, address, onPin, onPerson }: { stop: PlannedStop; lead: Lead; address: string | null; onPin: (id: string) => void; onPerson: (id: string) => void }) {
  useFieldNews();
  const { find } = useContext(FieldContext);
  if (stop.state !== 'ahead' && stop.state !== 'now') return null;
  if (stop.at)
    return (
      <Button onClick={() => onPin(stop.id)}>
        <Icon name="field" />
        Check or move the pin
      </Button>
    );
  const look = lookOf(address);
  const [title, text] = whereWords(address, look, find !== null, lead.name.split(' ')[0]!);
  return (
    <section className="fb-card fb-stack fb-f-check" aria-label={title}>
      <b>{title}</b>
      {look?.state === 'unsure' ? <div className="fb-f-address">{plainAddress(look.at.address)}</div> : null}
      <div>{text}</div>
      <div className="fb-f-acts">
        <Button variant="primary" onClick={() => onPin(stop.id)}>
          {look?.state === 'unsure' ? 'Look at the map' : 'Put the pin'}
        </Button>
        <Button onClick={() => onPerson(lead.id)}>Fix the address</Button>
      </div>
    </section>
  );
}

/** "205 GOVERNMENT ST, MOBILE, AL, 36602" -> "205 Government St, Mobile, AL, 36602" */
export const plainAddress = (s: string): string =>
  s
    .split(', ')
    .map((part) => (/^[A-Z]{2}$/.test(part) ? part : part.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())))
    .join(', ');

/** For a stop with no exact time: he can say where it goes in the list. */
export function Hold({ stop, count, first, onHold }: { stop: PlannedStop; count: number; /** The first place that is still ahead of him. */ first: number; onHold: (place: number | null) => void }) {
  return (
    <section className="fb-card fb-stack" aria-label="Its place in the day">
      <div>
        <b>
          Stop {stop.place} of {count}
        </b>
        <div className="fb-muted">{stop.held ? 'Held here. The rest of the day plans around it.' : 'Fieldbook picked this place. Booked times never move.'}</div>
      </div>
      <div className="fb-f-acts">
        <Button disabled={stop.place <= first} onClick={() => onHold(stop.place - 1)}>
          Earlier
        </Button>
        <Button disabled={stop.place >= count} onClick={() => onHold(stop.place + 1)}>
          Later
        </Button>
        <Button variant={stop.held ? 'primary' : 'secondary'} aria-pressed={stop.held} onClick={() => onHold(stop.held ? null : stop.place)}>
          <Icon name="lock" />
          Hold here
        </Button>
      </div>
    </section>
  );
}

/** After anything but a sale: a callback if it helps, and the short message for the group. */
export function After({ data, now, a, lead, outcome, label, work }: { data: AppData; now: Date; a: Appointment; lead: Lead; outcome: VisitOutcome; label: string | null; work: StopWork }) {
  const { settings } = useSettings();
  const schedule = useSchedule();
  const today = toISODate(now);
  const { ottn, asks, word, setPick } = useOttn();
  const open = data.callbacks.find((c) => c.lead_id === lead.id && c.status === 'open') ?? null;
  const [cb, setCb] = useState(() => newCallback(today));
  const [skipped, setSkipped] = useState(false);
  const missed = useMemo(() => {
    if (outcome !== 'no_show' || isForm(a.kind) || !lead.phone || !canCall(lead)) return null;
    const leadsById = new Map(data.leads.map((l) => [l.id, l]));
    for (const day of nextBookingDays(addDays(today, 1), 3, schedule)) {
      const times = offerTimes(day, data.appointments, nearHints(day, { lat: lead.lat, lng: lead.lng }, data.appointments, leadsById, schedule), now, schedule);
      if (times) return missedText({ name: lead.name, me: myName(data) ?? '', today: a.day === today, offer: { day, times } });
    }
    return missedText({ name: lead.name, me: myName(data) ?? '', today: a.day === today, offer: null });
    // The words stay the same while he looks at them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outcome, a.id, lead, data.appointments, today, schedule]);
  const own = label ? settings.outcomes.extra.find((e) => e.label === label) : undefined;
  const text = buildMessage({ ...messageFor(outcome, a, settings, schedule, ottn), callbackDay: open?.due_date ?? null }, own?.body ?? templateFor(outcome, data.message_templates));
  return (
    <>
      {outcome === 'thinking' && !open && canCall(lead) && !skipped ? (
        <section className="fb-card fb-stack" aria-label="Set a callback">
          <b>When should you call back?</b>
          <CallbackPicker
            today={today}
            cb={cb}
            onEdit={(p) => setCb({ ...cb, ...p, error: null })}
            onCancel={() => setSkipped(true)}
            onSave={() => work.save(null, () => addCallbackFor(lead, { kind: 'callback', dueDate: cb.date, dueTime: cb.time, note: cb.note }, existingOf(data), makeCtx(data, now)))}
          />
        </section>
      ) : null}
      {missed ? (
        <section className="fb-card fb-stack" aria-label="Text them a new time">
          <div>“{missed}”</div>
          <a className="fb-btn fb-btn--action" style={{ minHeight: 48 }} href={smsLink(lead.phone!, missed)}>
            <Icon name="chat" />
            Text {lead.name.split(' ')[0]} a new time
          </a>
        </section>
      ) : null}
      {asks ? <OttnButton on={ottn} word={word} onChange={setPick} /> : null}
      <MessageBox title="Message for the group" text={text} quiet />
    </>
  );
}
