/** The Closed counts and the group message, shared by the GroupMe page and the Closed screen. */
import { useId, useState } from 'react';
import { Button } from '../components/Button';
import { Counter } from '../components/Counter';
import { type CopyResult, copyWords, useGroupMeCopy } from '../groupme';

export interface Counts {
  adp: number;
  dc: number;
  wk: number;
  refs: number;
}
const COUNTS = [
  ['adp', 'Accidental death policy'],
  ['dc', 'Discount card'],
  ['wk', 'Will kit'],
  ['refs', 'Referrals'],
] as const;

export function SaleCounts({
  counts,
  paper,
  bb,
  onCounts,
  onPaper,
  onBb,
  only,
}: {
  counts: Counts;
  paper: boolean;
  bb: string;
  onCounts: (patch: Partial<Counts>) => void;
  onPaper: (paper: boolean) => void;
  onBb: (bb: string) => void;
  /** COD and OPAI: only the amount. */
  only?: 'bb';
}) {
  const id = useId();
  return (
    <section className="fb-card" style={{ padding: '2px 14px' }}>
      {only ? null : COUNTS.map(([key, name]) => (
        <Counter
          key={key}
          name={name}
          value={counts[key]}
          onChange={(n) => onCounts({ [key]: n })}
          extra={
            key === 'refs' ? (
              <Button variant={paper ? 'primary' : 'secondary'} aria-label="Paper referrals" aria-pressed={paper} style={{ padding: '0 12px' }} onClick={() => onPaper(!paper)}>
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
          autoComplete="off"
          style={{ width: 134, textAlign: 'right', fontSize: 'calc(18px * var(--fb-text))', fontWeight: 600 }}
          value={bb}
          onFocus={(e) => e.target.select()}
          onChange={(e) => onBb(e.target.value.replace(/[^\d.]/g, ''))}
        />
      </div>
    </section>
  );
}

/** The words, exactly as Copy copies them. `text` is his version once he edits. */
export function MessageBox({
  title = 'Your message',
  text,
  edited = false,
  onEdit,
  onStartOver,
  empty = 'Nothing yet. Type an amount.',
  quiet,
}: {
  title?: string;
  text: string;
  /** He has changed the words himself. */
  edited?: boolean;
  /** Left out: this one can only be copied. */
  onEdit?: (text: string) => void;
  onStartOver?: () => void;
  empty?: string;
  /** Copy isn't the main button here. */
  quiet?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState<{ text: string; result: CopyResult } | null>(null);
  const { copy, opens } = useGroupMeCopy();
  // Changing anything makes "Copied" untrue.
  const said = copied?.text === text ? copied.result : null;
  return (
    <section className="fb-card fb-stack" style={{ gap: 8 }} aria-label={title}>
      <div className="fb-phone__between" style={{ alignItems: 'center' }}>
        <b>{title}</b>
        {onEdit ? (
          <span className="fb-row">
            {edited && onStartOver ? <Button onClick={() => (onStartOver(), setEditing(false))}>Start over</Button> : null}
            <Button onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit'}</Button>
          </span>
        ) : null}
      </div>
      {editing && onEdit ? (
        <textarea className="fb-field" rows={6} aria-label="Edit your message" style={{ fontSize: 'calc(17px * var(--fb-text))', lineHeight: 1.4 }} value={text} onChange={(e) => onEdit(e.target.value)} />
      ) : (
        <div className="fb-message">{text || empty}</div>
      )}
      <Button variant={quiet ? 'secondary' : 'action'} onClick={async () => setCopied({ text, result: await copy(text) })} disabled={!text}>
        {said?.copied ? 'Copied' : opens ? 'Copy and open GroupMe' : 'Copy message'}
      </Button>
      {said && (said.groupMe !== 'off' || !said.copied) ? (
        <div className="fb-said" role="status">
          {copyWords(said)}
        </div>
      ) : null}
    </section>
  );
}
