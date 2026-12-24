/** "Good to know about Dana": what was found in this call, with the minute it came from and Undo. */
import { undoFact } from '@fieldbook/core/facts';
import { foundSummary, goodToKnowQuestion, parseFoundFacts, saveFoundFacts } from '@fieldbook/core/found-facts';
import { clockText, type SyncLine } from '@fieldbook/core/review';
import { useState } from 'react';
import { Button } from '../components/Button';
import { type AppData, makeCtx } from '../data';
import type { LiveData } from '../live';
import { ASSISTANT_NAME, ASSISTANTS, type Assistant, type SheetBridge } from '../sheet/bridge';

const KIND: Record<string, string> = { family: 'Family', pet: 'Pet', work: 'Work', hobby: 'Hobby', date: 'Date', other: 'Other' };

export function GoodToKnow({
  lead,
  callId,
  lines,
  data,
  live,
  bridge,
  onSeek,
}: {
  lead: { id: string; name: string } | null;
  callId: string;
  lines: readonly SyncLine[];
  data: AppData;
  live: LiveData;
  /** Left out on the phone: finding new ones happens on the PC. */
  bridge?: SheetBridge;
  onSeek?: (t: number) => void;
}) {
  const [step, setStep] = useState<'idle' | 'waiting'>('idle');
  const [app, setApp] = useState<Assistant>('claude');
  const [answer, setAnswer] = useState('');
  const [note, setNote] = useState<string | null>(null);
  if (!lead)
    return (
      <section className="fb-rv__facts" aria-label="Good to know">
        <h3 className="fb-title" style={{ margin: 0 }}>
          Good to know
        </h3>
        <p className="fb-muted fb-small" style={{ margin: 0 }}>
          Link this call to a person and what they mention (family, pets, work, hobbies, dates) can be saved here.
        </p>
      </section>
    );
  const first = lead.name.split(/\s+/)[0];
  const mine = data.facts.filter((f) => f.lead_id === lead.id && f.callreview_call_id === callId);
  const shown = [...mine].sort((a, b) => (a.call_at_s ?? 1e9) - (b.call_at_s ?? 1e9));

  const copy = async () => {
    await bridge!.copyText(goodToKnowQuestion(lead.name, lines));
    setNote(`Copied. Paste it into ${ASSISTANT_NAME[app]}.`);
  };
  const open = async () => {
    await copy();
    await bridge!.open(app);
    setStep('waiting');
  };
  const save = async () => {
    const found = parseFoundFacts(answer);
    if (!found.length) return setNote('Nothing to save in that. Paste the answer exactly as it came, one fact to a line.');
    const all = await live.tables();
    const r = saveFoundFacts(lead.id, callId, found, all.facts.filter((f) => f.lead_id === lead.id), makeCtx(all, live.now()));
    live.apply(r.changes);
    setNote(foundSummary(r));
    setAnswer('');
    setStep('idle');
  };
  const pasteIn = async () => setAnswer(await bridge!.paste().catch(() => ''));

  return (
    <section className="fb-rv__facts" aria-label="Good to know">
      <div>
        <h3 className="fb-title" style={{ margin: 0 }}>
          Good to know about {first}
        </h3>
        <div className="fb-muted fb-small">Saved from this call</div>
      </div>
      {shown.length === 0 ? <p className="fb-muted fb-small" style={{ margin: 0 }}>Nothing saved from this call yet.</p> : null}
      <ul className="fb-rv__factlist">
        {shown.map((f) => (
          <li key={f.id} className={f.undone_at ? 'fb-rv__fact fb-rv__fact--undone' : 'fb-rv__fact'}>
            <span className="fb-rv__fact-body">
              <span className="fb-muted fb-small">
                {KIND[f.kind] ?? f.kind}{' '}
                {f.call_at_s != null ? (
                  onSeek ? (
                    <button type="button" className="fb-mono fb-rv__at" onClick={() => onSeek(f.call_at_s!)}>
                      {clockText(f.call_at_s)}
                    </button>
                  ) : (
                    <span className="fb-mono">{clockText(f.call_at_s)}</span>
                  )
                ) : null}
              </span>
              <span className={f.undone_at ? 'fb-rv__struck' : undefined}>{f.text}</span>
            </span>
            {f.undone_at ? (
              <span className="fb-muted fb-small">Undone</span>
            ) : (
              <Button onClick={() => live.apply(undoFact(f, makeCtx(data, live.now())))} aria-label={`Undo: ${f.text}`}>
                Undo
              </Button>
            )}
          </li>
        ))}
      </ul>
      {bridge ? (
        step === 'idle' ? (
          <div className="fb-rv__find">
            <div className="fb-row">
              <select className="fb-field" value={app} onChange={(e) => setApp(e.target.value as Assistant)} aria-label="Which AI app">
                {ASSISTANTS.map((a) => (
                  <option key={a} value={a}>
                    {ASSISTANT_NAME[a]}
                  </option>
                ))}
              </select>
              <Button disabled={!lines.length} onClick={open}>
                Find more with my AI
              </Button>
            </div>
            <p className="fb-muted fb-small" style={{ margin: 0 }}>
              Copies this call’s words with a question, and opens your own {ASSISTANT_NAME[app]}. Nothing is sent from here. Health, money and ID numbers are never saved.
            </p>
          </div>
        ) : (
          <div className="fb-rv__find">
            <label className="fb-field-label" htmlFor="rv-answer">
              Paste the answer here
            </label>
            <textarea id="rv-answer" className="fb-field fb-mono" rows={5} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="pet | 2:12 | Beagle named Scout" />
            <div className="fb-row">
              <Button onClick={pasteIn}>Paste</Button>
              <Button variant="primary" disabled={!answer.trim()} onClick={save}>
                Save these
              </Button>
              <Button onClick={() => (setStep('idle'), setAnswer(''))}>Cancel</Button>
            </div>
          </div>
        )
      ) : null}
      {note ? (
        <p className="fb-small" role="status" style={{ margin: 0 }}>
          {note}
        </p>
      ) : null}
    </section>
  );
}
