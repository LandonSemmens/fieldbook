import { toISODate } from '@fieldbook/core/dates';
import { buildMessage, slotShort, templateFor } from '@fieldbook/core/messages';
import type { MessageTemplate, VisitOutcome } from '@fieldbook/core/schema';
import { slotForTime } from '@fieldbook/core/slots';
import { useId, useState } from 'react';
import { Button } from '../components/Button';
import { Counter } from '../components/Counter';

const COUNTS = [
  ['adp', 'Accidental death policy'],
  ['dc', 'Discount card'],
  ['wk', 'Will kit'],
  ['refs', 'Referrals'],
] as const;

/** Sample wording for the other outcomes, so he can see each one. */
const OTHERS: [VisitOutcome, string][] = [
  ['no_show', 'No show'],
  ['thinking', 'Thinking'],
  ['reschedule', 'Reschedule'],
  ['cod_signed', 'COD signed'],
  ['opai_signed', 'OPAI signed'],
];

/**
 * The Closed message, written as he taps. The app only copies; he pastes it
 * into the group himself. (Phase 6 puts this on the Closed screen.)
 */
export function MessageMaker({ templates, now }: { templates: readonly MessageTemplate[]; now: Date }) {
  const id = useId();
  const [counts, setCounts] = useState({ adp: 1, dc: 1, wk: 0, refs: 5 });
  const [bb, setBb] = useState('13.15');
  const [slot, setSlot] = useState(false);
  const [virtual, setVirtual] = useState(false);
  const [ottn, setOttn] = useState(true);
  /** His edited version, until a count changes. */
  const [edited, setEdited] = useState<string | null>(null);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);

  const day = toISODate(now);
  const slotNow = slotForTime(day, '16:00') ?? slotForTime(day, '15:00');
  const slotRef = slotNow ? { day, key: slotNow.key } : null;
  const written = buildMessage({ outcome: 'closed', ...counts, bb: Number.parseFloat(bb) || 0, slot: slot ? slotRef : null, virtual, ottn }, templateFor('closed', templates));
  const text = edited ?? written;

  const change = (fn: () => void) => {
    fn();
    setEdited(null);
    setCopied(null);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied('yes');
    } catch {
      setCopied('no');
    }
  };
  const toggles: [string, boolean, (v: boolean) => void][] = [
    ...(slotRef ? [[`Add ${slotShort(day, slotRef.key)}`, slot, setSlot] as [string, boolean, (v: boolean) => void]] : []),
    ['Virtual', virtual, setVirtual],
    ['ottn', ottn, setOttn],
  ];

  return (
    <div className="fb-stack">
      <section className="fb-card" style={{ padding: '2px 14px' }}>
        {COUNTS.map(([key, name]) => (
          <Counter key={key} name={name} value={counts[key]} onChange={(n) => change(() => setCounts({ ...counts, [key]: n }))} />
        ))}
        <div className="fb-phone__row" style={{ minHeight: 56, gap: 8 }}>
          <label htmlFor={`${id}bb`} style={{ flex: 1, fontWeight: 600 }}>
            Sale{' '}
            <span className="fb-muted" style={{ fontWeight: 400 }}>
              (bb)
            </span>
          </label>
          <input
            id={`${id}bb`}
            className="fb-field fb-mono"
            inputMode="decimal"
            style={{ width: 134, textAlign: 'right', fontSize: 18, fontWeight: 600 }}
            value={bb}
            onChange={(e) => change(() => setBb(e.target.value))}
          />
        </div>
      </section>
      <div className="fb-row">
        {toggles.map(([label, on, set]) => (
          <Button key={label} variant={on ? 'primary' : 'secondary'} aria-pressed={on} style={{ padding: '0 4px' }} onClick={() => change(() => set(!on))}>
            {label}
          </Button>
        ))}
      </div>
      <section className="fb-card fb-stack" style={{ gap: 8 }}>
        <div className="fb-phone__between" style={{ alignItems: 'center' }}>
          <b>Your message</b>
          <Button onClick={() => setEdited(edited === null ? written : null)}>{edited === null ? 'Edit' : 'Start over'}</Button>
        </div>
        {edited === null ? (
          <div className="fb-message">{written || 'Nothing yet. Tap a count.'}</div>
        ) : (
          <textarea className="fb-field" rows={6} aria-label="Edit your message" style={{ fontSize: 17, lineHeight: 1.4 }} value={edited} onChange={(e) => (setEdited(e.target.value), setCopied(null))} />
        )}
        <Button variant="action" onClick={copy} disabled={!text}>
          {copied === 'yes' ? 'Copied' : 'Copy message'}
        </Button>
        {copied === 'no' ? (
          <div className="fb-said" role="status">
            Couldn't copy. Tap Edit, then select the words and copy them.
          </div>
        ) : null}
      </section>
      <div className="fb-label">The other messages</div>
      <section className="fb-card" style={{ padding: '0 14px' }}>
        {OTHERS.map(([outcome, label]) => (
          <div className="fb-switchrow" key={outcome}>
            <span className="fb-menu__label">{label}</span>
            <span style={{ whiteSpace: 'pre-line', textAlign: 'right', padding: '8px 0' }}>
              {buildMessage({ outcome, slot: slotRef, ottn: true, bb: outcome === 'cod_signed' ? 50 : 5.44, callbackDay: day }, templateFor(outcome, templates))}
            </span>
          </div>
        ))}
      </section>
    </div>
  );
}
