import { aiChangeLists, ASSISTANT_NAMES, keptOf } from '@fieldbook/core/ai-changes';
import { addDays, clockOf, dayShort, formatDay, formatTime, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import type { AiChange } from '@fieldbook/core/schema';
import { useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon } from '../components/icons';
import { Segments } from '../components/Segments';
import type { LiveData } from '../live';

export const AI_SUB = "What Claude, Gemini and Claude Code changed through your connector. Undo puts it back. They can't delete anything.";

/** "Today 9:12 am", "Sun 9:40 pm", then the date once it's a week old. */
function whenText(at: string, now: Date): string {
  const d = parseTimestamp(at);
  const [day, today] = [toISODate(d), toISODate(now)];
  const name = day === today ? 'Today' : day > addDays(today, -7) ? dayShort(day) : formatDay(day);
  return `${name} ${formatTime(clockOf(d))}`;
}

interface Said {
  id: string;
  /** Null when all of it went as asked. */
  kept: string[] | null;
  undone: boolean;
}

/** Everything his AI apps changed, newest first, with Undo and Redo (board: PhoneAIChanges). The same cards on the PC. */
export function AiChanges({ rows, now, live }: { rows: readonly AiChange[]; now: Date; live: LiveData }) {
  const { recent, undone } = useMemo(() => aiChangeLists(rows), [rows]);
  const [tab, setTab] = useState<'recent' | 'undone'>('recent');
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const [failed, setFailed] = useState(false);
  const show = tab === 'recent' ? recent : undone;
  const moved = said && !said.kept ? rows.find((r) => r.id === said.id) : undefined;

  const act = async (row: AiChange) => {
    setBusy(row.id);
    setFailed(false);
    try {
      const { done, kept } = await (tab === 'recent' ? live.undo(row) : live.redo(row));
      setSaid({ id: row.id, undone: tab === 'recent', kept: done ? null : kept });
    } catch {
      setSaid(null);
      setFailed(true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fb-ai">
      <Segments
        label="Show"
        value={tab}
        onChange={(t) => (setTab(t), setSaid(null), setFailed(false))}
        options={[
          { id: 'recent', label: <>Recent <span className="fb-mono">{recent.length}</span></> },
          { id: 'undone', label: <>Undone <span className="fb-mono">{undone.length}</span></> },
        ]}
      />
      <div role="status">
        {failed ? <div className="fb-result fb-result--bad">That couldn’t be saved, so nothing changed. Try again.</div> : null}
        {moved ? (
          <div className="fb-result fb-result--ok">
            {said!.undone ? (keptOf(moved).length ? 'Undone, except for what you changed since. It’s in Undone.' : 'Undone. It’s in Undone if you want it back.') : 'Back the way your AI app had it.'}
          </div>
        ) : null}
      </div>
      {show.map((row) => (
        <Entry key={row.id} row={row} now={now} busy={busy === row.id} stuck={said?.id === row.id ? said.kept : null} onAct={() => void act(row)} />
      ))}
      {show.length ? null : tab === 'undone' ? (
        <Empty title="Nothing undone" text="When you undo an AI change, it waits here. Tap Redo to bring it back." />
      ) : (
        <Empty title="No AI changes yet" text="When Claude, Gemini or Claude Code changes something for you, it shows here with an Undo button." />
      )}
    </div>
  );
}

function Entry({ row, now, busy, stuck, onAct }: { row: AiChange; now: Date; busy: boolean; stuck: string[] | null; onAct: () => void }) {
  const undone = Boolean(row.undone_at);
  const kept = stuck ?? (undone ? keptOf(row) : []);
  return (
    <article className="fb-card fb-ai__card" aria-label={row.summary}>
      <div className="fb-ai__top">
        <Chip tone="note">{ASSISTANT_NAMES[row.assistant]}</Chip>
        <span className="fb-mono fb-muted fb-ai__when">{whenText(row.created_at, now)}</span>
      </div>
      <h2 className="fb-ai__what">{row.summary}</h2>
      {row.before_text || row.after_text ? (
        <dl className="fb-mono fb-ai__diff">
          {row.before_text ? (
            <div>
              <dt className="fb-muted">Before</dt> <dd>{row.before_text}</dd>
            </div>
          ) : null}
          {row.after_text ? (
            <div>
              <dt className={row.kind === 'nothing' ? 'fb-muted' : 'fb-ai__after'}>{row.kind === 'nothing' ? 'It said' : 'After'}</dt> <dd>{row.after_text}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {kept.length ? (
        <div className="fb-result fb-ai__kept" role={stuck ? 'alert' : undefined}>
          <strong>{stuck ? (undone ? 'Can’t bring this back.' : 'Can’t undo this.') : 'Left alone:'}</strong>
          {kept.map((k) => (
            <p key={k}>{k}</p>
          ))}
        </div>
      ) : null}
      {row.kind === 'nothing' ? (
        <span>
          <Chip tone="note">Nothing changed</Chip>
        </span>
      ) : (
        <Button onClick={onAct} disabled={busy} aria-label={`${undone ? 'Redo' : 'Undo'}: ${row.summary}`}>
          <Icon name={undone ? 'redo' : 'undo'} size={18} strokeWidth={2} />
          {undone ? 'Redo' : 'Undo'}
        </Button>
      )}
    </article>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="fb-card fb-ai__empty">
      <strong>{title}</strong>
      <span className="fb-muted">{text}</span>
    </div>
  );
}
