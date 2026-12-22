import { buildMessage, templateFor } from '@fieldbook/core/messages';
import type { MessageTemplate } from '@fieldbook/core/schema';
import { useId, useState } from 'react';
import { Button } from '../components/Button';
import { Counter } from '../components/Counter';
import { type CopyResult, copyWords, useGroupMeCopy } from '../groupme';
import { OtherMessages } from './OtherMessages';

const COUNTS = [
  ['adp', 'Accidental death policy'],
  ['dc', 'Discount card'],
  ['wk', 'Will kit'],
  ['refs', 'Referrals'],
] as const;

/**
 * The Closed message, written as he taps. The app only copies; he pastes it
 * into the group himself. (Phase 6 puts this on the Closed screen.)
 */
export function MessageMaker({ templates, now }: { templates: readonly MessageTemplate[]; now: Date }) {
  const id = useId();
  const [counts, setCounts] = useState({ adp: 1, dc: 1, wk: 0, refs: 5 });
  const [bb, setBb] = useState('13.15');
  const [paper, setPaper] = useState(false);
  const [ottn, setOttn] = useState(true);
  /** His edited version, until a count changes. */
  const [edited, setEdited] = useState<string | null>(null);
  const [copied, setCopied] = useState<CopyResult | null>(null);
  const { copy: copyOut, opens } = useGroupMeCopy();

  const written = buildMessage({ outcome: 'closed', ...counts, paper, bb: Number.parseFloat(bb) || 0, ottn }, templateFor('closed', templates));
  const text = edited ?? written;

  const change = (fn: () => void) => {
    fn();
    setEdited(null);
    setCopied(null);
  };
  const copy = async () => setCopied(await copyOut(text));

  return (
    <div className="fb-stack">
      <section className="fb-card" style={{ padding: '2px 14px' }}>
        {COUNTS.map(([key, name]) => (
          <Counter
            key={key}
            name={name}
            value={counts[key]}
            onChange={(n) => change(() => setCounts({ ...counts, [key]: n }))}
            extra={
              key === 'refs' ? (
                <Button variant={paper ? 'primary' : 'secondary'} aria-label="Paper referrals" aria-pressed={paper} style={{ padding: '0 12px' }} onClick={() => change(() => setPaper(!paper))}>
                  Paper
                </Button>
              ) : null
            }
          />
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
      <Button variant={ottn ? 'primary' : 'secondary'} aria-pressed={ottn} onClick={() => change(() => setOttn(!ottn))}>
        ottn
      </Button>
      <section className="fb-card fb-stack" style={{ gap: 8 }}>
        <div className="fb-phone__between" style={{ alignItems: 'center' }}>
          <b>Your message</b>
          <Button onClick={() => setEdited(edited === null ? written : null)}>{edited === null ? 'Edit' : 'Start over'}</Button>
        </div>
        {edited === null ? (
          <div className="fb-message">{written || 'Nothing yet. Type an amount.'}</div>
        ) : (
          <textarea className="fb-field" rows={6} aria-label="Edit your message" style={{ fontSize: 17, lineHeight: 1.4 }} value={edited} onChange={(e) => (setEdited(e.target.value), setCopied(null))} />
        )}
        <Button variant="action" onClick={copy} disabled={!text}>
          {copied?.copied ? 'Copied' : opens ? 'Copy and open GroupMe' : 'Copy message'}
        </Button>
        {copied && (copied.groupMe !== 'off' || !copied.copied) ? (
          <div className="fb-said" role="status">
            {copyWords(copied)}
          </div>
        ) : null}
      </section>
      <div className="fb-label">The other messages</div>
      <OtherMessages templates={templates} now={now} ottn={ottn} />
    </div>
  );
}
