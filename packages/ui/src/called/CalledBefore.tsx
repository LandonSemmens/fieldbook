/**
 * "You've called this number before": the card that shows, as soon as a whole
 * number is typed, pasted or tapped, who it was. It is self-contained: give it
 * the number and what to do with a pick, and it shows nothing when nothing is
 * known. It only reads what is on the device, so it needs no signal.
 */
import { type CalledBefore, type CallLine, calledBefore, hasHistory, type Known } from '@fieldbook/core/called-before';
import { formatDay, formatTime, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import { type ReactNode, useMemo } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { SureButton } from '../components/Sure';
import type { AppData } from '../data';
import { useSettings } from '../settings';
import './called.css';

const ENDED = { booked: 'Booked', callback: 'Call back', no_answer: 'No answer', voicemail: 'Voicemail', not_interested: 'Not interested', wrong_number: 'Wrong number' } as const;

/** Who has this number, worked out once per change to what he typed or to his data. */
export function useCalledBefore(number: string | null | undefined, data: AppData): CalledBefore | null {
  const { call_attempts, leads, doors, facts, settings } = data;
  return useMemo(() => {
    const c = calledBefore(number, { call_attempts, leads, doors, facts, settings });
    return c !== null && hasHistory(c) ? c : null;
  }, [number, call_attempts, leads, doors, facts, settings]);
}

const when = (iso: string): string => {
  const d = parseTimestamp(iso);
  return `${formatDay(toISODate(d))} ${formatTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)}`;
};

function Calls({ calls }: { calls: readonly CallLine[] }) {
  if (!calls.length) return null;
  return (
    <ul className="fb-before__calls">
      {calls.map((c) => (
        <li key={c.id}>
          <span className="fb-mono fb-small">{when(c.at)}</span> <b>{ENDED[c.outcome]}</b>
          {c.notes ? <span className="fb-muted">: {c.notes}</span> : null}
        </li>
      ))}
    </ul>
  );
}

export interface CalledBeforeProps {
  data: AppData;
  /** The number as typed. */
  number: string | null | undefined;
  /** Open a saved person (their page, or the call card for them). */
  onOpenLead?: (leadId: string) => void;
  /** Carry what was typed for someone called but never saved onto the call card. */
  onUseCaller?: (name: string | null) => void;
  /** Carry a door's name and address onto the call card. */
  onUseDoor?: (door: { name: string | null; address: string }) => void;
  /** A person already on the screen: they are not listed again. */
  skipLeadId?: string | null;
  /** The door he is standing at: it is not listed as "someone at a door". */
  skipAddress?: string | null;
  /** Shown above the card's rows. */
  children?: ReactNode;
}

export function CalledBeforeCard({ data, number, onOpenLead, onUseCaller, onUseDoor, skipLeadId, skipAddress, children }: CalledBeforeProps) {
  const c = useCalledBefore(number, data);
  const { settings, save } = useSettings();
  if (!c) return null;
  const people = c.people.filter((p) => !(p.kind === 'lead' && p.id === skipLeadId) && !(p.kind === 'door' && skipAddress && p.address === skipAddress));
  // On a person's own page, only other people with the same number are news.
  if (skipLeadId && !people.length) return null;
  if (!people.length && !c.stop && !c.wrongNumber && c.calls === 0) return null;
  // Saved with his other settings: the number and when he said so. What came before it is not brought up again.
  const release = () => save('history', { ...settings.history, released: { ...settings.history.released, [c.number]: new Date().toISOString() } });
  return (
    <section className="fb-before" aria-label="You've called this number before" data-stop={c.stop ?? undefined}>
      {c.stop ? (
        <div className="fb-before__stop" role="alert">
          <b>{c.stop === 'contact' ? 'Do not contact' : 'Do not call'}</b>
          <span>{c.stopWho}. Don’t call this number.</span>
        </div>
      ) : null}
      <div className="fb-before__head">
        <b>You’ve called this number before</b>
        <span className="fb-muted fb-small">
          {c.calls ? `${c.calls} ${c.calls === 1 ? 'call' : 'calls'}${c.last ? `, last ${when(c.last.at)}: ${ENDED[c.last.outcome].toLowerCase()}` : ''}` : 'Saved, not called yet'}
        </span>
      </div>
      {c.wrongNumber ? <p className="fb-before__wrong">Marked wrong number last time.</p> : null}
      {children}
      {c.shared ? <p className="fb-muted fb-small">More than one person has this number. Pick who you are calling.</p> : null}
      {people.map((p) => (
        <Person key={p.kind === 'caller' ? `c:${p.key}` : p.id} p={p} onOpenLead={onOpenLead} onUseCaller={onUseCaller} onUseDoor={onUseDoor} />
      ))}
      <SureButton sure="Tap again: start fresh for this number" onSure={release}>
        Someone else has this number now
      </SureButton>
    </section>
  );
}

function Person({ p, onOpenLead, onUseCaller, onUseDoor }: { p: Known } & Pick<CalledBeforeProps, 'onOpenLead' | 'onUseCaller' | 'onUseDoor'>) {
  if (p.kind === 'lead')
    return (
      <div className="fb-before__who">
        <div className="fb-before__row">
          <span>
            <b>{p.name}</b> {p.client ? <Chip tone="spot">Client</Chip> : <Chip tone="note">Not a client</Chip>} {p.off ? <Chip tone="note">Off your list</Chip> : null}
            {p.doNotContact ? <Chip tone="late">Do not contact</Chip> : p.doNotCall ? <Chip tone="late">Do not call</Chip> : null}
          </span>
          {onOpenLead ? <Button onClick={() => onOpenLead(p.id)}>Open</Button> : null}
        </div>
        {p.address ? <span className="fb-muted fb-small">{p.address}</span> : null}
        <Calls calls={p.calls} />
        {p.ask.length ? (
          <div className="fb-ask">
            <b>Ask about</b> {p.ask.join('; ')}
          </div>
        ) : null}
      </div>
    );
  if (p.kind === 'caller')
    return (
      <div className="fb-before__who">
        <div className="fb-before__row">
          <span>
            <b>{p.name ?? 'No name typed'}</b> <Chip tone="note">Never saved</Chip>
          </span>
          {onUseCaller ? <Button onClick={() => onUseCaller(p.name)}>Open</Button> : null}
        </div>
        <Calls calls={p.calls} />
      </div>
    );
  return (
    <div className="fb-before__who">
      <div className="fb-before__row">
        <span>
          <b>{p.name ?? 'Someone'}</b> <Chip tone="note">At a door you knocked</Chip>
        </span>
        {onUseDoor ? <Button onClick={() => onUseDoor({ name: p.name, address: p.address })}>Open</Button> : null}
      </div>
      <span className="fb-muted fb-small">{p.address}</span>
    </div>
  );
}
