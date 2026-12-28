/**
 * The day sheet on the phone. The same day, times and people as the paper, but
 * set for a narrow screen: each time is a heading, the people booked then are
 * under it with everything about them in sight, and nothing runs off the side.
 * What prints is still the paper (PrintSheet.tsx).
 */
import { cellText, LINE_FIELDS, LINE_ID, type LineField } from '@fieldbook/core/call-line';
import type { ISODate } from '@fieldbook/core/dates';
import type { SheetLine } from '@fieldbook/core/printsheet';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/icons';
import type { AppData } from '../data';
import { CallLink } from './CallLink';
import { FIELD_NAMES } from './Line';
import './simple.css';
import type { Desk } from './useLine';

export function PhoneSheet({ day, desk, data, onNeedsName, onSaved, onPerson }: { day: ISODate; desk: Desk; data: AppData; /** Add was tapped with no name on the line yet. */ onNeedsName: () => void; onSaved: () => void; onPerson: (leadId: string) => void }) {
  const { sheetOf, hints, leadsById, tapRow, enter, fix, off, clear, schedule, notice, moving, startMove, stopMove, place, line } = desk;
  const near = hints.get(day);
  const [open, setOpen] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => sheetOf(day), [sheetOf, day]);
  /** The times in order, each with who is in it. */
  const times = useMemo(() => {
    const out: { slot: SheetLine['slot']; words: string; people: SheetLine[] }[] = [];
    for (const l of lines) {
      if (out.at(-1)?.slot.key !== l.slot.key) out.push({ slot: l.slot, words: l.row.time, people: [] });
      if (l.id) out.at(-1)!.people.push(l);
    }
    return out;
  }, [lines]);
  const apptOf = useMemo(() => new Map(data.appointments.map((a) => [a.id, a])), [data.appointments]);

  useEffect(() => setOpen(null), [day, moving]);
  // Whoever he just added or moved is in sight, and so is where the one on the line would go.
  const show = lines.some((l) => l.id === LINE_ID) ? LINE_ID : notice?.appointmentId;
  useEffect(() => {
    if (show) list.current?.querySelector(`[data-id="${show}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [show, day]);

  const who = line.name.trim().split(/\s+/)[0] ?? '';
  return (
    <div className="fb-ps" ref={list}>
      {times.map(({ slot, words, people }) => {
        const taken = people.filter((l) => l.id !== moving && l.id !== LINE_ID).length;
        const room = taken < schedule.seats;
        const hint = room ? near?.get(slot.key) : undefined;
        const onLine = people.some((l) => l.id === LINE_ID);
        const mine = moving !== null && people.some((l) => l.id === moving);
        return (
          <section key={slot.key} className="fb-ps__time" aria-label={words}>
            <div className="fb-ps__head">
              <h2>{words}</h2>
              {hint ? (
                <span className="fb-ps__near">
                  {hint.minutes} min from {hint.who}
                </span>
              ) : null}
              {!room ? (
                <span className="fb-muted">Full</span>
              ) : moving ? (
                mine ? null : (
                  <button type="button" className="fb-ps__btn fb-ps__btn--main" aria-label={`Move to ${words}`} onClick={() => place(day, slot.key)}>
                    Move here
                  </button>
                )
              ) : onLine ? null : (
                <button type="button" className="fb-ps__btn fb-ps__btn--add" aria-label={who ? `Put ${who} at ${words}` : `Add someone at ${words}`} onClick={() => (tapRow(day, slot.key) ? onSaved() : onNeedsName())}>
                  {who ? (
                    `Put ${who} here`
                  ) : (
                    <>
                      <Icon name="plus" size={16} strokeWidth={2.2} />
                      Add
                    </>
                  )}
                </button>
              )}
            </div>
            {people.map((l) => {
              const id = l.id!;
              const a = apptOf.get(id);
              const lead = a && leadsById.get(a.lead_id);
              const name = l.row.name.trim() || 'No name yet';
              const unsaved = id === LINE_ID;
              const opened = open === id && !!a && !!lead;
              const about = (
                <>
                  <span className="fb-ps__name">
                    {l.row.exact ? <span className="fb-ps__exact">{l.row.exact}</span> : null}
                    {name}
                  </span>
                  {unsaved ? <span className="fb-ps__unsaved">Not on the sheet yet</span> : null}
                </>
              );
              const details = [
                ['addr', l.row.addr],
                ['phone', l.row.phone],
                ['sponsor', l.row.sponsor && `Sponsor: ${l.row.sponsor}`],
                ['notes', l.row.notes],
              ].filter(([, v]) => v?.trim()) as [string, string][];
              return (
                <div key={id} data-id={id} className="fb-ps__one" data-line={unsaved || undefined} data-fresh={(!unsaved && notice?.appointmentId === id) || undefined} data-moving={moving === id || undefined}>
                  <div className="fb-ps__top">
                    {unsaved || moving ? (
                      <span className="fb-ps__who">{about}</span>
                    ) : (
                      <button type="button" className="fb-ps__who" aria-expanded={opened} aria-label={`${name}: fix or open`} onClick={() => setOpen(opened ? null : id)}>
                        {about}
                      </button>
                    )}
                    {moving === id ? (
                      <button type="button" className="fb-ps__btn" onClick={stopMove}>
                        Cancel
                      </button>
                    ) : moving ? null : unsaved ? (
                      <>
                        <button type="button" className="fb-ps__btn fb-ps__btn--main" aria-label={`Add ${name}`} onClick={() => enter() && onSaved()}>
                          Add
                        </button>
                        <button type="button" className="fb-ps__btn fb-ps__btn--x" aria-label={`Clear ${name}, not saved yet`} onClick={clear}>
                          <Icon name="close" size={18} />
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="fb-ps__btn" aria-label={`Move ${name}`} onClick={() => startMove(id)}>
                          Move
                        </button>
                        <button type="button" className="fb-ps__btn fb-ps__btn--x" aria-label={`Remove ${name} from the sheet`} onClick={() => off(id)}>
                          <Icon name="close" size={18} />
                        </button>
                      </>
                    )}
                  </div>
                  {opened ? (
                    <div className="fb-ps__fix">
                      {LINE_FIELDS.map((f) => (
                        <FixBox key={f} field={f} text={cellText(a, lead, f)} onSave={(t) => fix(id, f, t)} />
                      ))}
                      <div className="fb-row">
                        {lead.phone && !lead.do_not_call && !lead.do_not_contact ? (
                          <CallLink leadId={lead.id} name={lead.name} phone={lead.phone} className="fb-btn">
                            Call
                          </CallLink>
                        ) : null}
                        <button type="button" className="fb-btn" onClick={() => onPerson(lead.id)}>
                          Their page
                        </button>
                        <button type="button" className="fb-btn fb-btn--action" onClick={() => setOpen(null)}>
                          Done
                        </button>
                      </div>
                    </div>
                  ) : details.length ? (
                    <div className="fb-ps__details">
                      {details.map(([k, v]) => (
                        <span key={k} data-part={k}>
                          {v}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

/** One thing about them. Leaving the box saves it; what can't be saved says why and stays as typed. */
function FixBox({ field, text, onSave }: { field: LineField; text: string; onSave: (t: string) => string | null }) {
  const [typed, setTyped] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const keep = () => {
    if (typed === null) return;
    const problem = onSave(typed);
    setWrong(problem);
    if (!problem) setTyped(null);
  };
  return (
    <label className="fb-ps__box" data-wide={field === 'address' || field === 'notes' || undefined}>
      <span className="fb-field-label">{FIELD_NAMES[field]}</span>
      <input
        className="fb-field"
        value={typed ?? text}
        type={field === 'phone' ? 'tel' : 'text'}
        placeholder={field === 'time' ? '5:30' : undefined}
        autoComplete="off"
        autoCapitalize={field === 'name' || field === 'address' ? 'words' : 'none'}
        enterKeyHint="done"
        aria-invalid={wrong ? true : undefined}
        onChange={(e) => (setTyped(e.target.value), setWrong(null))}
        onBlur={keep}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      {wrong ? (
        <span className="fb-l__problem" role="alert">
          {wrong}
        </span>
      ) : null}
    </label>
  );
}
