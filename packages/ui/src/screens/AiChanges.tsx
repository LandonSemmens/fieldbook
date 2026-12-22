import { aiChangeLists, ASSISTANT_NAMES, keptOf, type Override } from '@fieldbook/core/ai-changes';
import { addDays, clockOf, dayShort, formatDay, formatTime, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import type { AiChange } from '@fieldbook/core/schema';
import { useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon } from '../components/icons';
import { Segments } from '../components/Segments';
import type { LiveData } from '../live';

export const AI_SUB = "What Claude, Gemini, ChatGPT and Claude Code changed for you, and day sheets they read. Undo puts it back. They can't delete anything.";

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
  /** Undo anyway: the entry it is for, and what he would lose, shown before anything is written. */
  const [anyway, setAnyway] = useState<{ id: string; lose: Override[] } | null>(null);
  const show = tab === 'recent' ? recent : undone;
  const moved = said && !said.kept ? rows.find((r) => r.id === said.id) : undefined;

  const act = async (row: AiChange, force = false) => {
    setBusy(row.id);
    setFailed(false);
    setAnyway(null);
    try {
      const { done, kept } = await (tab === 'recent' ? live.undo(row, { force }) : live.redo(row));
      setSaid({ id: row.id, undone: tab === 'recent', kept: done ? null : kept });
    } catch {
      setSaid(null);
      setFailed(true);
    } finally {
      setBusy(null);
    }
  };

  /** Looks first: nothing is written until he has seen what would be lost. */
  const askAnyway = async (row: AiChange) => {
    setBusy(row.id);
    setFailed(false);
    try {
      setAnyway({ id: row.id, lose: await live.lose(row) });
    } catch {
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
        onChange={(t) => (setTab(t), setSaid(null), setFailed(false), setAnyway(null))}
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
        <Entry
          key={row.id}
          row={row}
          now={now}
          busy={busy === row.id}
          stuck={said?.id === row.id ? said.kept : null}
          onAct={() => void act(row)}
          lose={anyway?.id === row.id ? anyway.lose : null}
          onAnyway={() => void askAnyway(row)}
          onForce={() => void act(row, true)}
          onCancel={() => setAnyway(null)}
        />
      ))}
      {show.length ? null : tab === 'undone' ? (
        <Empty title="Nothing undone" text="When you undo an AI change, it waits here. Tap Redo to bring it back." />
      ) : (
        <Empty title="No AI changes yet" text="When Claude, Gemini, ChatGPT or Claude Code changes something for you, or you add a day sheet one of them read, it shows here with an Undo button." />
      )}
    </div>
  );
}

interface EntryProps {
  row: AiChange;
  now: Date;
  busy: boolean;
  stuck: string[] | null;
  onAct: () => void;
  /** What Undo anyway would write over, once he asked. Null: not asked. */
  lose: Override[] | null;
  onAnyway: () => void;
  onForce: () => void;
  onCancel: () => void;
}

function Entry({ row, now, busy, stuck, onAct, lose, onAnyway, onForce, onCancel }: EntryProps) {
  const undone = Boolean(row.undone_at);
  const kept = stuck ?? (undone ? keptOf(row) : []);
  // Undo anyway is for a change he has edited since: it follows a plain Undo that left something alone, or one that said it couldn't.
  const canForce = row.kind !== 'nothing' && kept.length > 0;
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
      {lose ? (
        <div className="fb-card fb-ai__anyway" role="alertdialog" aria-label="Undo anyway">
          {lose.length ? (
            <>
              <strong>Undo anyway puts the old values back over what you changed:</strong>
              <ul>
                {lose.map((o) => (
                  <li key={`${o.who}|${o.label}|${o.now}`}>
                    <span>
                      {o.who}, {o.label}
                    </span>
                    <span className="fb-mono fb-ai__lose">You have: {o.now}</span>
                    <span className="fb-mono fb-ai__back">It goes to: {o.back}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <strong>There is nothing of yours to lose here. Plain Undo already did everything it can.</strong>
          )}
          <div className="fb-row">
            <Button onClick={onCancel}>Keep mine</Button>
            {lose.length ? (
              <Button variant="action" onClick={onForce} disabled={busy}>
                Undo anyway
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {row.kind === 'nothing' ? (
        <span>
          <Chip tone="note">Nothing changed</Chip>
        </span>
      ) : lose ? null : (
        <div className="fb-row fb-ai__buttons">
          <Button onClick={onAct} disabled={busy} aria-label={`${undone ? 'Redo' : 'Undo'}: ${row.summary}`}>
            <Icon name={undone ? 'redo' : 'undo'} size={18} strokeWidth={2} />
            {undone ? 'Redo' : 'Undo'}
          </Button>
          {canForce ? (
            <Button onClick={onAnyway} disabled={busy} aria-label={`Undo anyway: ${row.summary}`}>
              Undo anyway
            </Button>
          ) : null}
        </div>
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
