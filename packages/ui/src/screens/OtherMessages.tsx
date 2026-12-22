import { addDays, clockOf, formatDay, toISODate } from '@fieldbook/core/dates';
import { buildMessage, slotShort, templateFor } from '@fieldbook/core/messages';
import type { MessageTemplate, VisitOutcome } from '@fieldbook/core/schema';
import { type Slot, slotAt, slotForTime } from '@fieldbook/core/slots';
import { type ReactNode, useId, useState } from 'react';
import { Button } from '../components/Button';
import { type CopyResult, copyWords, useGroupMeCopy } from '../groupme';
import { useSchedule } from '../settings';

type Other = Exclude<VisitOutcome, 'closed'>;
/** What each one needs from him besides the shared ottn. */
const OTHERS: [Other, string, 'time' | 'time and day' | 'amount'][] = [
  ['no_show', 'No show', 'time'],
  ['thinking', 'Thinking', 'time and day'],
  ['reschedule', 'Reschedule', 'time'],
  ['cod_signed', 'COD signed', 'amount'],
  ['opai_signed', 'OPAI signed', 'amount'],
];

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** 8 am to 11 pm, so a visit outside the usual times can be written too. */
const HOURS = Array.from({ length: 15 }, (_, i) => `${String(i + 8).padStart(2, '0')}:00`);

/** The five short messages. Each shows exactly what its Copy button copies. */
export function OtherMessages({ templates, now, ottn }: { templates: readonly MessageTemplate[]; now: Date; ottn: boolean }) {
  const today = toISODate(now);
  const schedule = useSchedule();
  const slots = HOURS.map((h) => slotAt(today, h, schedule)).filter((s): s is Slot => s !== null);
  /** Null until he picks one: the time slot it is now. An empty pick leaves the time out. */
  const [picked, setPicked] = useState<string | null>(null);
  const slot = picked ?? slotForTime(today, clockOf(now), schedule)?.key ?? '';
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i + 1));
  const [day, setDay] = useState(days[0]!);
  const [amounts, setAmounts] = useState<Partial<Record<Other, string>>>({});
  const [copied, setCopied] = useState<{ outcome: Other; text: string; result: CopyResult } | null>(null);
  const { copy: copyOut, opens } = useGroupMeCopy();

  return (
    <section className="fb-card" style={{ padding: '0 14px' }} aria-label="The other messages">
      {OTHERS.map(([outcome, label, needs]) => {
        const text = buildMessage(
          { outcome, slot: slot ? { day: today, key: slot } : null, schedule, ottn, bb: Number.parseFloat(amounts[outcome] ?? '') || 0, callbackDay: day },
          templateFor(outcome, templates),
        );
        // Changing anything makes "Copied" untrue.
        const last = copied?.outcome === outcome && copied.text === text ? copied : null;
        return (
          <div key={outcome} className="fb-othermsg">
            <div className="fb-phone__between" style={{ alignItems: 'center' }}>
              <b>{label}</b>
              <Button aria-label={last?.result.copied ? `${label} copied` : opens ? `Copy ${label} and open GroupMe` : `Copy ${label}`} onClick={async () => setCopied({ outcome, text, result: await copyOut(text) })}>
                {last?.result.copied ? 'Copied' : opens ? 'Copy and open' : 'Copy'}
              </Button>
            </div>
            <div className="fb-two">
              {needs !== 'amount' && slots.length ? (
                <Pick label="Time" value={slot} onChange={setPicked}>
                  <option value="">No time</option>
                  {slots.map((s) => (
                    <option key={s.key} value={s.key}>
                      {slotShort(today, s.key, schedule)}
                    </option>
                  ))}
                </Pick>
              ) : null}
              {needs === 'time and day' ? (
                <Pick label="Call back" value={days.includes(day) ? day : days[0]!} onChange={setDay}>
                  {days.map((d) => (
                    <option key={d} value={d}>
                      {formatDay(d)}
                    </option>
                  ))}
                </Pick>
              ) : null}
              {needs === 'amount' ? <Amount value={amounts[outcome] ?? ''} onChange={(v) => setAmounts({ ...amounts, [outcome]: v })} /> : null}
            </div>
            <div className="fb-message">{text}</div>
            {last && (last.result.groupMe !== 'off' || !last.result.copied) ? (
              <div className="fb-said" role="status">
                {copyWords(last.result)}
              </div>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

function Pick({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  const id = useId();
  return (
    <div>
      <label className="fb-field-label" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="fb-field" value={value} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
    </div>
  );
}

function Amount({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div>
      <label className="fb-field-label" htmlFor={id}>
        Amount (bb)
      </label>
      <input id={id} className="fb-field fb-mono" inputMode="decimal" autoComplete="off" placeholder="0" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))} />
    </div>
  );
}
