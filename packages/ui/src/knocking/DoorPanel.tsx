/**
 * What he does at one door, the same on the phone and the PC: name and phone
 * (both optional), the four quick results, a day for "Come back", and the two
 * ways to keep going (Book another day, Sit down now). A door marked "Don't
 * knock" shows that instead of the results, with a clear way to lift it.
 */
import { addDays, type ISODate, toISODate, weekday } from '@fieldbook/core/dates';
import type { DoorAction } from '@fieldbook/core/knock';
import { type ReactNode, useId, useState } from 'react';
import { Button } from '../components/Button';
import { SureButton } from '../components/Sure';
import { CalledBeforeCard } from '../called/CalledBefore';
import type { AppData } from '../data';
import { TeamDncNote, TeamDoorNote } from '../team/context';

export type Contact = { name: string; phone: string };
export const NOBODY: Contact = { name: '', phone: '' };

/** The next time this weekday comes round, never today. */
function nextWeekday(from: ISODate, wd: number): ISODate {
  let d = addDays(from, 1);
  while (weekday(d) !== wd) d = addDays(d, 1);
  return d;
}

export function DoorPanel({
  contact,
  onContact,
  blocked,
  address,
  fresh,
  now,
  onResult,
  onBook,
  onSit,
  onLift,
  onRemove,
  remove,
  inline = true,
  data,
  onOpenPerson,
  children,
}: {
  contact: Contact;
  onContact: (c: Contact) => void;
  /** The address is marked Don't knock. */
  blocked: boolean;
  address: string;
  /** Nobody has knocked here yet, so a teammate's warning is worth showing. */
  fresh: boolean;
  now: Date;
  onResult: (action: DoorAction) => void;
  onBook: () => void;
  onSit: () => void;
  onLift: () => void;
  /** Takes this house or apartment off the list. Left out for a house he has not added. */
  onRemove?: () => void;
  /** What the remove button says. */
  remove?: string;
  /** Book and Sit down here. Off where the screen has them in its own bar. */
  inline?: boolean;
  /** His data, so a number he typed that he has called before comes up. */
  data?: AppData;
  /** Opens a saved person from the called-before card. */
  onOpenPerson?: (leadId: string) => void;
  children?: ReactNode;
}) {
  const id = useId();
  const [asking, setAsking] = useState(false);
  const [day, setDay] = useState('');
  const today = toISODate(now);
  const tomorrow = addDays(today, 1);

  if (blocked)
    return (
      <div className="fb-stack">
        <div className="fb-result fb-result--bad" role="alert">
          <b>Don’t knock at {address}.</b> It stays marked even if you add the street or complex again.
        </div>
        {children}
        <SureButton sure="Tap again to lift Don’t knock" onSure={onLift}>
          Lift Don’t knock
        </SureButton>
        {onRemove ? (
          <SureButton sure={`Tap again: ${remove ?? 'take off the list'}`} onSure={onRemove}>
            {remove ?? 'Take off the list'}
          </SureButton>
        ) : null}
      </div>
    );

  const comeBack = (date: ISODate | null) => {
    setAsking(false);
    setDay('');
    onResult({ kind: 'come_back', date });
  };

  return (
    <div className="fb-stack">
      {fresh ? <TeamDoorNote address={address} /> : null}
      <div className="fb-two">
        <div>
          <label className="fb-field-label" htmlFor={`${id}n`}>
            Name
          </label>
          <input id={`${id}n`} className="fb-field" autoComplete="off" value={contact.name} onChange={(e) => onContact({ ...contact, name: e.target.value })} />
        </div>
        <div>
          <label className="fb-field-label" htmlFor={`${id}p`}>
            Phone
          </label>
          <input id={`${id}p`} className="fb-field fb-mono" inputMode="tel" autoComplete="off" value={contact.phone} onChange={(e) => onContact({ ...contact, phone: e.target.value })} />
        </div>
      </div>
      <TeamDncNote phone={contact.phone || null} />
      {data ? (
        <CalledBeforeCard
          data={data}
          number={contact.phone}
          skipAddress={address}
          onOpenLead={onOpenPerson}
          onUseCaller={(name) => onContact({ ...contact, name: contact.name.trim() ? contact.name : (name ?? '') })}
        />
      ) : null}
      <div className="fb-two fb-knock__results">
        <Button onClick={() => onResult({ kind: 'not_home' })}>Not home</Button>
        <Button aria-expanded={asking} onClick={() => setAsking(!asking)}>
          Come back
        </Button>
        <Button onClick={() => onResult({ kind: 'not_interested' })}>Not interested</Button>
        <Button onClick={() => onResult({ kind: 'dont_knock' })}>Don’t knock</Button>
      </div>
      {asking ? (
        <div className="fb-card fb-stack fb-knock__when" role="group" aria-label="What day should you come back">
          <div className="fb-label">What day?</div>
          <div className="fb-three">
            <Button onClick={() => comeBack(tomorrow)}>Tomorrow</Button>
            <Button onClick={() => comeBack(nextWeekday(today, 6))}>Saturday</Button>
            <Button onClick={() => comeBack(null)}>Any day</Button>
          </div>
          <div className="fb-numgo">
            <div>
              <label className="fb-field-label" htmlFor={`${id}d`}>
                Another day
              </label>
              <input id={`${id}d`} className="fb-field" type="date" min={today} value={day} onChange={(e) => setDay(e.target.value)} />
            </div>
            <Button disabled={!day} onClick={() => comeBack(day as ISODate)}>
              Set
            </Button>
          </div>
          <p className="fb-muted fb-small fb-knock__hint">{contact.name.trim() ? 'With a name and a day, they go on your callback list.' : 'Add a name and a day to put them on your callback list. Without a name it stays on this door.'}</p>
        </div>
      ) : null}
      {inline ? (
        <div className="fb-row fb-knock__bar">
          <Button variant="primary" style={{ flex: 1.2, minHeight: 48 }} onClick={onBook}>
            Book another day
          </Button>
          <Button variant="action" onClick={onSit}>
            Sit down now
          </Button>
        </div>
      ) : null}
      {children}
      {onRemove ? (
        <SureButton sure={`Tap again: ${remove ?? 'take off the list'}`} onSure={onRemove}>
          {remove ?? 'Take off the list'}
        </SureButton>
      ) : null}
    </div>
  );
}
