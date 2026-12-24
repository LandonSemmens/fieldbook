/**
 * Bringing over what the old Call Review holds: its follow-ups become callbacks, its contacts become leads.
 * One time, he starts it, he sees exactly what will happen first, and one tap puts it all back.
 */
import { previewImport, importedIds, runImport, undoImport, type ImportPreview, type ImportRun } from '@fieldbook/core/review-import';
import { formatDay } from '@fieldbook/core/dates';
import { toISODate } from '@fieldbook/core/dates';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { type AppData, makeCtx } from '../data';
import type { LiveData } from '../live';
import { ReviewError } from './api';
import { useReview } from './desk';

const KEY = 'fieldbook-review-import';
const remembered = (): { leadIds: string[]; callbackIds: string[] } | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
};

export function ImportPage({ data, now, live, onBack }: { data: AppData; now: Date; live: LiveData; onBack: () => void }) {
  const desk = useReview();
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const [contacts, setContacts] = useState<ReadonlySet<string>>(new Set());
  const [followups, setFollowups] = useState<ReadonlySet<string>>(new Set());
  const [done, setDone] = useState<ImportRun | null>(null);
  const [undone, setUndone] = useState(false);
  const before = useMemo(() => remembered(), []);

  useEffect(() => {
    if (!desk.api) return;
    desk.api.importPreview().then(
      (old) => {
        const p = previewImport(old, data.leads, toISODate(now));
        setPreview(p);
        setContacts(new Set(p.contacts.filter((c) => c.suggested && !c.duplicateOf).map((c) => c.key)));
        setFollowups(new Set(p.followups.filter((f) => !f.skip).map((f) => f.followup.id)));
      },
      (e) => setFail(e instanceof ReviewError ? e.message : 'Call Review could not be read.'),
    );
    // Looked at once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desk.api]);

  const toggle = (set: ReadonlySet<string>, put: (s: ReadonlySet<string>) => void, key: string) => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    put(next);
  };
  const start = () => {
    if (!preview) return;
    const run = runImport(preview, { contacts, followups }, data.leads, makeCtx(data, now));
    live.apply(run.changes);
    const ids = importedIds(run);
    localStorage.setItem(KEY, JSON.stringify(ids));
    setDone(run);
  };
  const undo = () => {
    const ids = remembered();
    if (!ids) return;
    live.apply(undoImport(ids, makeCtx(data, now)));
    localStorage.removeItem(KEY);
    setUndone(true);
  };

  return (
    <main className="fb-rv fb-rv--page">
      <Button onClick={onBack}>Back to Review</Button>
      <h2 className="fb-rv__h1">Bring over your old Call Review follow-ups and contacts</h2>
      <p style={{ margin: 0, maxWidth: '64ch' }}>
        Your follow-ups become callbacks. Your contacts become new people here. Nothing changes until you press the button below, and you can take it all back afterwards. The old Call Review is not changed.
      </p>
      {fail ? <p className="fb-rv__note fb-rv__note--bad" role="alert">{fail}</p> : null}
      {!preview && !fail ? <p className="fb-muted" role="status">Reading your old follow-ups and contacts…</p> : null}
      {done ? (
        <section className="fb-card fb-rv__problem" role="status">
          <h3 className="fb-title" style={{ margin: 0 }}>{undone ? 'Taken back' : 'Done'}</h3>
          <p style={{ margin: 0 }}>
            {undone
              ? 'Everything this import added is hidden again. Your old Call Review still has all of it.'
              : `Added ${done.leads} ${done.leads === 1 ? 'person' : 'people'} and ${done.callbacks} ${done.callbacks === 1 ? 'callback' : 'callbacks'}.`}
          </p>
          {!undone ? <Button onClick={undo}>Undo this import</Button> : null}
        </section>
      ) : null}
      {before && !done ? (
        <section className="fb-card fb-rv__problem">
          <p style={{ margin: 0 }}>An import was done before. You can take that one back.</p>
          <Button onClick={undo}>Undo the earlier import</Button>
        </section>
      ) : null}
      {preview && !done ? (
        <>
          <section className="fb-card fb-rv__import" aria-label="Follow-ups">
            <h3 className="fb-title" style={{ margin: 0 }}>Follow-ups → callbacks ({followups.size} of {preview.followups.length})</h3>
            {preview.followups.length === 0 ? <p className="fb-muted">No follow-ups to bring over.</p> : null}
            {preview.followups.map((f) => (
              <label key={f.followup.id} className={f.skip ? 'fb-rv__imp fb-rv__imp--skip' : 'fb-rv__imp'}>
                <input type="checkbox" checked={followups.has(f.followup.id)} disabled={Boolean(f.skip)} onChange={() => toggle(followups, setFollowups, f.followup.id)} />
                <span>
                  <b>{f.person ?? 'No one'}</b>: {f.followup.text}
                  <span className="fb-muted fb-small" style={{ display: 'block' }}>
                    {f.skip ?? `Callback on ${f.due ? formatDay(f.due) : 'the next workday'}${f.followup.due ? '' : ' (the old one had no date)'}`}
                  </span>
                </span>
              </label>
            ))}
          </section>
          <section className="fb-card fb-rv__import" aria-label="Contacts">
            <h3 className="fb-title" style={{ margin: 0 }}>Contacts → People ({contacts.size} of {preview.contacts.length})</h3>
            {preview.contacts.length === 0 ? <p className="fb-muted">No contacts to bring over.</p> : null}
            {preview.contacts.map((c) => (
              <label key={c.key} className={c.duplicateOf ? 'fb-rv__imp fb-rv__imp--skip' : 'fb-rv__imp'}>
                <input type="checkbox" checked={contacts.has(c.key)} disabled={Boolean(c.duplicateOf)} onChange={() => toggle(contacts, setContacts, c.key)} />
                <span>
                  <b>{c.contact.name}</b> <span className="fb-mono fb-muted">{c.contact.phone}</span>
                  <span className="fb-muted fb-small" style={{ display: 'block' }}>
                    {c.duplicateOf ? `Already in your leads as ${c.duplicateOf}. Nothing is added.` : `${c.contact.calls} ${c.contact.calls === 1 ? 'call' : 'calls'}${c.contact.sold ? ', sold' : ''}${c.suggested ? '' : '. Not ticked: no calls and no follow-up.'}`}
                  </span>
                </span>
              </label>
            ))}
          </section>
          <div className="fb-row">
            <Button variant="action" disabled={followups.size + contacts.size === 0} onClick={start}>
              Bring over {followups.size + contacts.size} {followups.size + contacts.size === 1 ? 'item' : 'items'}
            </Button>
          </div>
        </>
      ) : null}
    </main>
  );
}
