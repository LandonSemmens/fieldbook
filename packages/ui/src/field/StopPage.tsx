/**
 * One stop (boards: PhoneOutcome2, PhoneClosed): who it is, what to ask about,
 * the way there, and how it went. An outcome is saved on the tap. What comes
 * next shows after it, and Undo takes all of it back.
 */
import { cancelAppointment } from '@fieldbook/core/appointments';
import { isForm, recordVisit } from '@fieldbook/core/booking';
import { canCall } from '@fieldbook/core/calls';
import { checkinDate } from '@fieldbook/core/checkin';
import { formatDay, formatTime, type ISODate, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import { headTo, holdStop, withStop } from '@fieldbook/core/day-plan';
import { editAppointment } from '@fieldbook/core/person-edit';
import type { Appointment, Lead, VisitOutcome } from '@fieldbook/core/schema';
import { buildMessage, templateFor } from '@fieldbook/core/messages';
import { type ExtraOutcome, outcomeName } from '@fieldbook/core/settings';
import { readVisitTalk } from '@fieldbook/core/visit-talk';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../components/Button';
import { Icon, type IconName } from '../components/icons';
import { type AppData, makeCtx } from '../data';
import { KIND } from '../field';
import type { LiveData } from '../live';
import { type CopyResult, copyWords, useGroupMeCopy } from '../groupme';
import { useSchedule, useSettings } from '../settings';
import { SheetFrame } from '../sheet/Frame';
import { GoButton } from './GoButton';
import { existingOf, useDayPlan, useKeepDay } from './keep';
import { type Move, Reschedule } from './Reschedule';
import { messageFor, OttnButton, SaleEditor } from './SaleEditor';
import { useTextsReady } from '../texts/marks';
import { DraftDate } from './DraftDate';
import { SaleCounts } from './SalePieces';
import { useDraft } from './useDraft';
import { droveOff } from '../widgets/signs';
import { After, Hold, TalkIn, VisitNote, Where, Who } from './StopParts';
import { useStopWork } from './useStopWork';
import './field.css';

interface Choice {
  key: string;
  label: string;
  hint: string;
  icon: IconName;
  outcome: VisitOutcome | null;
  /** A button he added himself. */
  extra?: ExtraOutcome;
  main?: boolean;
}

const HINTS: Record<VisitOutcome, [hint: string, icon: IconName]> = {
  closed: ['Copies your message', 'check'],
  no_show: ['Goes to your try-again list', 'noshow'],
  thinking: ['Set a callback', 'think'],
  reschedule: ['Pick a new time', 'day'],
  cod_signed: ['Clears the form', 'sign'],
  opai_signed: ['Extra coverage added', 'sign'],
};
const VISIT: VisitOutcome[] = ['closed', 'no_show', 'thinking', 'reschedule', 'cod_signed', 'opai_signed'];

function useChoices(kind: Appointment['kind']): Choice[] {
  const { outcomes } = useSettings().settings;
  const make = (o: VisitOutcome, over: Partial<Choice> = {}): Choice => ({ key: o, label: outcomeName(outcomes, o), hint: HINTS[o][0], icon: HINTS[o][1], outcome: o, ...over });
  // A form always keeps the button that clears it, whatever is hidden.
  if (isForm(kind))
    return [
      make(kind === 'cod' ? 'cod_signed' : 'opai_signed', { main: true, hint: 'Takes it off the list' }),
      make('no_show', { label: 'Not home', hint: 'Stays on the list' }),
      make('reschedule', { label: 'Another day', hint: 'Pick the day' }),
    ];
  return [
    ...VISIT.filter((o) => !outcomes.hidden.includes(o)).map((o) => make(o, { main: o === 'closed' })),
    ...outcomes.extra.map((e): Choice => ({ key: e.id, label: e.label, hint: 'Your own button', icon: 'chat', outcome: null, extra: e })),
  ];
}

export interface StopPageProps {
  data: AppData;
  now: Date;
  live: Pick<LiveData, 'apply' | 'update' | 'now' | 'practice'>;
  /** The day whose list it was opened from. */
  day: ISODate;
  stopId: string;
  layout: 'phone' | 'desktop';
  backLabel: string;
  onBack: () => void;
  onPerson: (leadId: string) => void;
  onStop: (stopId: string) => void;
  /** Put or move its pin on a map. */
  onPin: (stopId: string) => void;
  /** It opens on picking a new time. */
  moving?: boolean;
  /** Part of the day's own page, not a page by itself. */
  inline?: {
    /** Open its own page, on picking a new time when `move` is on. */
    open: (move?: boolean) => void;
    /** An outcome was saved: keep showing this one until he drives on. */
    marked: () => void;
  };
}

export function StopPage(props: StopPageProps) {
  const a = props.data.appointments.find((x) => x.id === props.stopId);
  const lead = props.data.leads.find((l) => l.id === a?.lead_id);
  if (!a || !lead)
    return (
      <SheetFrame layout={props.layout} title="Not here" sub="This stop isn’t on your list any more." backLabel={props.backLabel} onBack={props.onBack}>
        <p className="fb-muted">Go back and pick another one.</p>
      </SheetFrame>
    );
  return <Stop key={a.id} {...props} appointment={a} lead={lead} />;
}

function Stop({ data, now, live, day, layout, backLabel, onBack, onPerson, onStop, onPin, moving: startMoving = false, inline, appointment: a, lead }: StopPageProps & { appointment: Appointment; lead: Lead }) {
  const { settings } = useSettings();
  const plan = useDayPlan(data, now, day);
  useKeepDay(plan, data, live);
  const work = useStopWork(a.id, data, live);
  const spot = useStopWork(`place ${a.id}`, data, live);
  const choices = useChoices(a.kind);
  const [moving, setMoving] = useState(startMoving);
  const { draft, put: keepDraft } = useDraft(a.id);
  const draftReady = useTextsReady(live);
  const [copied, setCopied] = useState<CopyResult | null>(null);
  const { copy } = useGroupMeCopy();
  const schedule = useSchedule();
  /** One of his own buttons, waiting for "did you meet them?". */
  const [asking, setAsking] = useState<ExtraOutcome | null>(null);

  // The buttons he pressed go away with the press: what was saved, and its Undo, come into sight.
  const status = useRef<HTMLDivElement>(null);
  const saved = Boolean(inline && work.label);
  useEffect(() => {
    if (saved) status.current?.scrollIntoView?.({ block: 'nearest' });
  }, [saved]);

  const stop = plan.stops.find((s) => s.id === a.id) ?? null;
  const today = toISODate(now);
  const ctx = () => makeCtx(data, now);
  const visit = data.visits.filter((v) => v.appointment_id === a.id).sort((x, y) => x.at.localeCompare(y.at)).at(-1) ?? null;
  // A form that wasn't signed comes back tomorrow, so only today's try counts as said.
  const said = visit !== null && (a.status !== 'booked' || toISODate(parseTimestamp(visit.at)) === today);
  const over = said || a.status !== 'booked';
  const sale = said ? data.sales.find((s) => s.visit_id === visit.id) : undefined;
  const upNext = plan.stops.find((s) => s.id !== a.id && s.state === 'now') ?? plan.stops.find((s) => s.id !== a.id && s.state === 'ahead') ?? null;
  const upNextAt = upNext?.time ?? upNext?.arrival;
  const door = data.doors.find((d) => d.lead_id === lead.id);

  /** Typing their numbers says he is with them, so the clock can't put someone else here before he is done. */
  const putDraft: typeof keepDraft = (patch) => {
    keepDraft(patch);
    if (plan.isToday && a.day === today && (stop?.state === 'now' || (inline && stop?.state === 'ahead')) && data.route_days.find((r) => r.day === day)?.heading_id !== a.id) live.apply(withStop(day, a.id, existingOf(data), ctx()));
  };

  /** What he said, for whichever button saves it. */
  const talked = () => {
    const heard = readVisitTalk(draft.talk, today);
    return {
      notes: heard.note,
      ...(heard.callback && canCall(lead) ? { next: { kind: 'callback' as const, dueDate: heard.callback.day, dueTime: heard.callback.time, note: '' } } : {}),
    };
  };
  const record = (outcome: VisitOutcome, label?: string) => {
    const signed = outcome === 'closed' || outcome === 'cod_signed' || outcome === 'opai_signed';
    const name = label ?? choices.find((c) => c.outcome === outcome)?.label ?? outcomeName(settings.outcomes, outcome);
    const bb = Number.parseFloat(draft.bb);
    const counts = { adp: draft.adp, dc: draft.dc, wk: draft.wk, refs: draft.refs, paper: draft.paper, bb: Number.isFinite(bb) ? bb : null };
    const draftOn = outcome === 'closed' && draftReady && draft.draftOn ? { draftOn: draft.draftOn } : {};
    const { ottn: when } = settings.messages;
    const ottn = when === 'ask' ? draft.ottn : when === 'always';
    const message = outcome === 'closed' ? buildMessage({ ...messageFor(outcome, a, settings, schedule, ottn), ...counts }, templateFor(outcome, data.message_templates)) : null;
    const sale = message === null ? {} : { ...counts, ...draftOn, message };
    if (!work.save(name, () => recordVisit({ lead, appointment: a, outcome, label, doorId: door?.id ?? null, ...talked(), ...(signed ? { sale } : {}) }, existingOf(data), ctx()))) return;
    setAsking(null);
    inline?.marked();
    if (!message) return;
    // Still inside his tap, so the phone lets the copy through. GroupMe opens after it.
    void copy(message).then(setCopied);
  };
  const move = (m: Move) => {
    if ('day' in m) {
      if (work.save(`moved to ${formatDay(m.day)}`, () => editAppointment(a, { day: m.day }, existingOf(data), ctx()))) setMoving(false);
    } else if (work.save(outcomeName(settings.outcomes, 'reschedule'), () => recordVisit({ lead, appointment: a, outcome: 'reschedule', met: m.met, notes: talked().notes, next: m.next }, existingOf(data), ctx()))) setMoving(false);
  };
  /** They called it off: gone from the day, and Undo is right there. */
  const cancel = () => {
    if (work.save('off your day', () => cancelAppointment(a, existingOf(data), ctx()))) inline?.marked();
  };
  const pick = (c: Choice) => {
    work.clear();
    if (c.extra) setAsking(asking?.id === c.extra.id ? null : c.extra);
    else if (c.outcome === 'reschedule') inline ? inline.open(true) : setMoving(true);
    else if (c.outcome) record(c.outcome);
  };
  /** Driving somewhere makes that the stop he is on. */
  const goTo = (to: typeof stop) => () => {
    if (!plan.isToday || (to?.state !== 'ahead' && to?.state !== 'now')) return;
    live.apply((plan.started ? headTo : withStop)(day, to.id, existingOf(data), ctx()));
    droveOff();
  };

  if (moving) return <Reschedule data={data} now={now} appointment={a} lead={lead} layout={layout} problem={work.problem} onMove={move} onBack={() => (work.clear(), setMoving(false))} />;

  const address = a.address ?? lead.address;
  const time = a.exact_time ?? a.slot;
  const when = [a.day === today ? null : formatDay(a.day), time ? formatTime(time) : null, KIND[a.kind].label].filter(Boolean).join(', ');
  const drives = a.kind !== 'virtual';
  const after = over ? nextWords(a, lead, visit?.outcome ?? null, data) : '';
  const firstAhead = plan.stops.findIndex((s) => s.state === 'ahead') + 1;

  let bar = null;
  // Copying the message or setting the callback comes first, so leaving is the quieter button.
  const more = sale !== undefined || (visit?.outcome === 'thinking' && !data.callbacks.some((c) => c.lead_id === lead.id && c.status === 'open'));
  const nextLabel = upNext ? `Next: ${upNext.lead?.name ?? 'Unknown'}${upNextAt ? `, ${formatTime(upNextAt)}` : ''}` : '';
  if (over)
    bar = upNext && plan.isToday && upNext.state === 'ahead' && upNext.appointment.kind !== 'virtual' && (upNext.at || upNext.appointment.address || upNext.lead?.address) ? (
      <GoButton main={!more || copied?.copied === true} label={nextLabel} address={upNext.appointment.address ?? upNext.lead?.address ?? null} at={upNext.at} onGo={() => (goTo(upNext)(), onStop(upNext.id))} />
    ) : upNext ? (
      <Button variant={more ? 'primary' : 'action'} block onClick={() => onStop(upNext.id)}>
        {nextLabel}
      </Button>
    ) : (
      <Button variant={more ? 'primary' : 'action'} block onClick={onBack}>
        Back to the day
      </Button>
    );
  else if (drives && stop?.state === 'ahead') bar = <GoButton main address={address} at={stop.at} onGo={goTo(stop)} />;

  const closed = choices.find((c) => c.outcome === 'closed');
  const copyWord = copyWords(copied) ?? (copied?.copied ? 'Message copied.' : null);
  const body = (
      <div className="fb-f-page">
        <div role="status" className="fb-f-status" ref={status}>
          {work.problem ? <div className="fb-result fb-result--bad">{work.problem}</div> : null}
          {work.label && !work.problem ? (
            <div className="fb-result fb-result--ok fb-f-saved">
              <span>
                Saved: {work.label}. {after} {sale ? copyWord : null}
              </span>
              <Button onClick={() => (leaveBox(), work.undo(), setCopied(null))} aria-label={`Undo: ${work.label}`}>
                Undo
              </Button>
            </div>
          ) : over ? (
            <div className="fb-result">
              {visit ? `Marked: ${visit.label ?? outcomeName(settings.outcomes, visit.outcome)}.` : 'Already done.'} {after}
            </div>
          ) : null}
        </div>

        {!over && (spot.label || spot.problem) ? (
          <div role="status">
            {spot.problem ? (
              <div className="fb-result fb-result--bad">{spot.problem}</div>
            ) : (
              <div className="fb-result fb-result--ok fb-f-saved">
                <span>Saved: {spot.label}.</span>
                <Button onClick={spot.undo} aria-label={`Undo: ${spot.label}`}>
                  Undo
                </Button>
              </div>
            )}
          </div>
        ) : null}
        {over ? null : <Who data={data} now={now} stop={stop} lead={lead} address={address} drives={drives} isToday={plan.isToday} onPerson={inline ? undefined : onPerson} />}
        {over || !drives || !stop || (inline && stop.at) ? null : <Where stop={stop} lead={lead} address={address} onPin={onPin} onPerson={onPerson} />}

        {over ? null : a.day <= today ? (
          <section aria-label="How did it go?">
            {inline ? null : <h2 className="fb-f-h2">How did it go?</h2>}
            {isForm(a.kind) ? null : (
              <TalkIn
                text={draft.talk}
                today={today}
                canSave={(o) => choices.find((c) => c.outcome === o)?.label ?? null}
                onText={(talk, { counts }) => putDraft({ talk, ...counts })}
                onSave={(o) => (work.clear(), record(o))}
              />
            )}
            {closed ? (
              <div className="fb-f-close">
                <SaleCounts counts={draft} paper={draft.paper} bb={draft.bb} onCounts={putDraft} onPaper={(paper) => putDraft({ paper })} onBb={(bb) => putDraft({ bb })} />
                <DraftDate value={draft.draftOn || null} ready={draftReady} onChange={(day) => putDraft({ draftOn: day ?? '' })} />
                <div className="fb-row">
                  {settings.messages.ottn === 'ask' ? <OttnButton on={draft.ottn} word={settings.messages.ottnWord} onChange={(ottn) => putDraft({ ottn })} /> : null}
                  <Button variant={stop?.state === 'ahead' ? 'secondary' : 'action'} style={{ flex: 1, minHeight: 52 }} onClick={() => pick(closed)}>
                    <Icon name="check" />
                    {closed.label}
                  </Button>
                </div>
              </div>
            ) : null}
            <div className="fb-f-outs">
              {choices.filter((c) => c !== closed).map((c) => (
                <button key={c.key} type="button" className={c.main ? 'fb-f-out fb-f-out--main' : 'fb-f-out'} aria-expanded={c.extra ? asking?.id === c.extra.id : undefined} onClick={() => pick(c)}>
                  <Icon name={c.icon} size={24} />
                  <span>
                    <b>{c.label}</b>
                    <span className="fb-f-out__hint">{c.hint}</span>
                  </span>
                </button>
              ))}
              {isForm(a.kind) ? null : (
                <button type="button" className="fb-f-out" onClick={cancel}>
                  <Icon name="close" size={24} />
                  <span>
                    <b>They cancelled</b>
                    <span className="fb-f-out__hint">Takes them off the day</span>
                  </span>
                </button>
              )}
            </div>
            {asking ? (
              <div className="fb-card fb-stack" role="group" aria-label={`${asking.label}: did you meet them?`}>
                <b>{asking.label}: did you meet them?</b>
                <div className="fb-two">
                  <Button variant="primary" onClick={() => record('thinking', asking.label)}>
                    We met
                  </Button>
                  <Button onClick={() => record('no_show', asking.label)}>They weren’t there</Button>
                </div>
              </div>
            ) : null}
          </section>
        ) : (
          <div className="fb-row">
            <Button style={{ flex: 1 }} onClick={() => (work.clear(), setMoving(true))}>
              <Icon name="day" />
              {isForm(a.kind) ? 'Move to another day' : 'Move'}
            </Button>
            <Button style={{ flex: 1 }} onClick={cancel}>
              <Icon name="close" />
              {isForm(a.kind) ? 'Take it off' : 'They cancelled'}
            </Button>
          </div>
        )}

        {!inline && !over && stop?.state === 'ahead' && !stop.time && drives && plan.stops.length > 1 ? (
          <Hold stop={stop} count={plan.stops.length} first={firstAhead} onHold={(place) => spot.save(place === null ? 'it can move again' : `held as stop ${place}`, () => holdStop(a, day, place, existingOf(data), ctx()))} />
        ) : null}

        {said ? <VisitNote key={visit.id} visit={visit} draft={draft.note} onDraft={(note) => keepDraft({ note })} work={work} ctx={ctx} /> : null}
        {sale ? <SaleEditor draftReady={draftReady} sale={sale} appointment={a} templates={data.message_templates} work={work} ctx={ctx} /> : null}
        {said && !sale ? <After data={data} now={now} a={a} lead={lead} outcome={visit.outcome} label={visit.label} work={work} /> : null}
        {over ? (
          <Button onClick={() => onPerson(lead.id)}>
            <Icon name="leads" />
            Their page
          </Button>
        ) : null}
      </div>
  );
  if (inline)
    return (
      <section className="fb-f-here" aria-label={lead.name}>
        <button type="button" className="fb-namelink fb-f-now__big" onClick={() => inline.open()}>
          {lead.name}
        </button>
        <div className="fb-muted">{when}</div>
        {body}
      </section>
    );
  return (
    <SheetFrame layout={layout} title={lead.name} sub={when} backLabel={backLabel} onBack={onBack} bar={bar}>
      {body}
    </SheetFrame>
  );
}

/** A box he is still in saves first, so Undo takes that back too. */
const leaveBox = () => document.activeElement instanceof HTMLTextAreaElement && document.activeElement.blur();

const dayAndTime = (day: ISODate, time: string | null) => `${formatDay(day)}${time ? `, ${formatTime(time)}` : ''}`;

/** What the tap set in motion, in one line. */
export function nextWords(a: Appointment, lead: Lead, outcome: VisitOutcome | null, data: Pick<AppData, 'appointments' | 'callbacks'>): string {
  if (a.status === 'cancelled') return 'Their page still has everything.';
  if (outcome === 'closed') {
    const on = checkinDate(lead);
    return on ? `Now a client. 1-year check-in set for ${formatDay(on)}, ${on.slice(0, 4)}.` : 'Now a client.';
  }
  if (outcome === 'cod_signed' || outcome === 'opai_signed') return 'The form is off the list.';
  if (outcome === 'no_show') {
    if (isForm(a.kind)) return 'The form stays on the list.';
    const listed = !lead.do_not_contact && (a.kind !== 'virtual' || canCall(lead));
    return listed ? 'On your try-again list.' : '';
  }
  const to = outcome === 'reschedule' ? data.appointments.find((x) => x.rescheduled_from === a.id && x.status !== 'cancelled') : undefined;
  if (to) return `Now ${dayAndTime(to.day, to.exact_time ?? to.slot)}.`;
  const cb = data.callbacks.find((c) => c.lead_id === lead.id && c.status === 'open');
  return cb ? `Callback ${dayAndTime(cb.due_date, cb.due_time)}.` : '';
}
