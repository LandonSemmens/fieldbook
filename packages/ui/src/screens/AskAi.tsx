import type { Lead } from '@fieldbook/core/schema';
import { useContext, useMemo, useRef, useState } from 'react';
import { ASSISTANT_NAMES } from '@fieldbook/core/ai-changes';
import { type AskAnswer, AskContext, type AskEngine, isAskError, type AskTrial } from '../ask';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import type { AppData } from '../data';
import type { LiveData } from '../live';
import { type Assistant, ASSISTANT_NAME, ASSISTANTS, type SheetBridge } from '../sheet/bridge';
import { ChatGptNotice } from '../sheet/chatgpt';

type Stage = 'ask' | 'waiting' | 'check' | 'saved';

const EXAMPLES = ['Move Dana Whitfield to Friday at 5.', 'Set a callback for Will Ames next Tuesday and add a note that he is thinking it over.', 'Mark Terrence Boyd as Do not call.'];

/**
 * He says what he wants; Fieldbook copies a question with only the people he
 * named; he pastes it into his own AI app and pastes the answer back. He sees
 * old next to new, taps Save, and each change lands in AI changes with Undo.
 */
export function AskAi({ data, now, live, bridge, layout }: { data: AppData; now: Date; live: LiveData; bridge: SheetBridge; layout: 'phone' | 'desktop' }) {
  const load = useContext(AskContext);
  const [engine, setEngine] = useState<AskEngine | null>(null);
  const [stage, setStage] = useState<Stage>('ask');
  const [request, setRequest] = useState('');
  const [leftOut, setLeftOut] = useState<ReadonlySet<string>>(new Set());
  const [question, setQuestion] = useState<ReturnType<AskEngine['buildQuestion']> | null>(null);
  const [app, setApp] = useState<Assistant>('claude');
  const [typed, setTyped] = useState(false);
  const [answer, setAnswer] = useState<{ parsed: AskAnswer; trial: AskTrial } | null>(null);
  const [saved, setSaved] = useState(0);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  const rows = useMemo(() => ({ leads: data.leads, appointments: data.appointments, callbacks: data.callbacks }), [data.leads, data.appointments, data.callbacks]);
  const fail = (e: unknown, fallback: string) => setNote({ bad: true, text: isAskError(e) ? e.message : fallback });

  const loaded = async () => {
    if (engine) return engine;
    if (!load) throw new Error('missing');
    const e = await load();
    setEngine(e);
    return e;
  };
  const source = async (assistant: Assistant) => ({ ownerId: (await live.tables()).ownerId, assistant, now: live.now, data: live.tables, commit: live.commit });

  const write = async (skip: ReadonlySet<string> = leftOut) => {
    setBusy(true);
    setNote(null);
    try {
      const e = await loaded();
      const everyone = e.buildQuestion(request, rows, now);
      const only = everyone.context.people.filter((p) => !skip.has(p.id)).map((p) => p.id);
      setQuestion(only.length === everyone.context.people.length ? everyone : e.buildQuestion(request, rows, now, undefined, only));
    } catch (e) {
      setQuestion(null);
      fail(e, 'The question couldn’t be written. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const toggle = (p: Lead, on: boolean) => {
    const next = new Set(leftOut);
    if (on) next.delete(p.id);
    else next.add(p.id);
    setLeftOut(next);
    void write(next);
  };
  const reset = () => {
    setStage('ask');
    setQuestion(null);
    setAnswer(null);
    setNote(null);
    setTyped(false);
    setLeftOut(new Set());
  };

  const send = async (to: Assistant) => {
    if (!question) return;
    setApp(to);
    setNote(null);
    setStage('waiting');
    try {
      await bridge.copyText(question.prompt);
      setNote({ bad: false, text: 'The question is copied.' });
    } catch {
      setNote({ bad: true, text: 'The question couldn’t be copied. Use “Copy the question” below.' });
    }
    try {
      await bridge.open(to);
    } catch {
      setNote({ bad: true, text: `${ASSISTANT_NAME[to]} didn’t open. Open it yourself, paste the question, and come back.` });
    }
  };

  const check = async (text: string) => {
    if (busy || !question) return;
    setBusy(true);
    setNote(null);
    try {
      const e = await loaded();
      const parsed = e.parseAnswer(text, question.context);
      const trial = await e.tryAnswer(parsed, await source(app));
      setAnswer({ parsed, trial });
      setStage('check');
    } catch (e) {
      fail(e, 'That couldn’t be read. Copy the whole answer and paste it again.');
      setTyped(true);
    } finally {
      setBusy(false);
    }
  };
  const paste = async () => {
    let text: string;
    try {
      text = await bridge.paste();
    } catch {
      setTyped(true);
      setNote({ bad: true, text: 'Fieldbook wasn’t allowed to paste. Paste the answer in the box below instead.' });
      setTimeout(() => box.current?.focus(), 0);
      return;
    }
    await check(text);
  };

  const save = async () => {
    if (!answer || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const e = await loaded();
      const r = await e.saveAnswer(answer.parsed, await source(app));
      if (!r.saved) {
        setAnswer({ ...answer, trial: r });
        setNote({ bad: true, text: 'Something was turned down, so nothing was saved.' });
      } else {
        setSaved(r.steps.length);
        setStage('saved');
      }
    } catch (e) {
      fail(e, 'That couldn’t be saved, so nothing changed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!load)
    return (
      <div className="fb-card fb-ask__empty">
        <strong>Ask AI isn’t in this build</strong>
        <span className="fb-muted">Use Claude, Gemini or ChatGPT through the connector instead.</span>
      </div>
    );

  const noteBox = (
    <div role={note?.bad ? 'alert' : 'status'}>
      {note ? <div className={`fb-result ${note.bad ? 'fb-result--bad' : 'fb-result--ok'}`}>{note.text}</div> : null}
    </div>
  );

  if (stage === 'saved')
    return (
      <div className="fb-ask fb-stack">
        <div className="fb-result fb-result--ok" role="status">
          Saved {saved === 1 ? '1 change' : `${saved} changes`}. {saved === 1 ? 'It’s' : 'They’re'} in AI changes under {ASSISTANT_NAMES[app]}, each with an Undo.
        </div>
        <Button variant="action" onClick={() => (reset(), setRequest(''))}>
          Ask something else
        </Button>
      </div>
    );

  if (stage === 'check' && answer) {
    const { trial, parsed } = answer;
    return (
      <div className="fb-ask fb-stack">
        {parsed.say ? (
          <p className="fb-ask__said">
            <span className="fb-muted">{ASSISTANT_NAME[app]} says: </span>
            {parsed.say}
          </p>
        ) : null}
        {trial.steps.length ? (
          trial.steps.map((s, i) => (
            <article key={i} className="fb-card fb-ai__card" aria-label={s.summary}>
              <h2 className="fb-ai__what">{s.summary}</h2>
              {s.problem ? (
                <div className="fb-result fb-result--bad" role="alert">
                  {s.problem}
                </div>
              ) : (
                <dl className="fb-mono fb-ai__diff">
                  {s.before ? (
                    <div>
                      <dt className="fb-muted">Now</dt> <dd>{s.before}</dd>
                    </div>
                  ) : null}
                  {s.after ? (
                    <div>
                      <dt className="fb-ai__after">Will be</dt> <dd>{s.after}</dd>
                    </div>
                  ) : null}
                </dl>
              )}
            </article>
          ))
        ) : (
          <div className="fb-card fb-ask__empty">
            <strong>Nothing to change</strong>
            <span className="fb-muted">The answer didn’t ask for any change.</span>
          </div>
        )}
        {noteBox}
        {!trial.ok && trial.steps.length ? <div className="fb-result fb-result--bad">Nothing can be saved while a step is turned down. Start over and ask it another way.</div> : null}
        <div className="fb-row fb-ask__buttons">
          <Button onClick={reset}>Start over</Button>
          {trial.ok && trial.steps.length ? (
            <Button variant="action" onClick={() => void save()} disabled={busy}>
              {busy ? 'Saving…' : trial.steps.length === 1 ? 'Save this change' : `Save these ${trial.steps.length} changes`}
            </Button>
          ) : null}
        </div>
        <span className="fb-muted fb-small">Each change is saved in AI changes as {ASSISTANT_NAME[app]}, with an Undo.</span>
      </div>
    );
  }

  if (stage === 'waiting')
    return (
      <div className="fb-ask fb-stack">
        <section className="fb-card fb-send" aria-label={`In ${ASSISTANT_NAME[app]}`}>
          <h2 className="fb-send__title">In {ASSISTANT_NAME[app]}</h2>
          <ol className="fb-send__steps">
            <li>Paste. The question is already copied. Then send it.</li>
            <li>Copy the whole answer and come back here.</li>
            <li>Tap Paste the answer.</li>
          </ol>
          <ChatGptNotice app={app} />
          {noteBox}
          {typed ? (
            <label>
              <span className="fb-field-label">Or paste the answer here</span>
              <textarea ref={box} className="fb-field fb-send__box" rows={5} onPaste={(e) => void check(e.clipboardData.getData('text'))} />
            </label>
          ) : null}
          <div className="fb-send__more">
            <Button onClick={() => void bridge.copyText(question!.prompt).then(() => setNote({ bad: false, text: 'The question is copied.' }), () => setNote({ bad: true, text: 'It couldn’t be copied.' }))}>Copy the question</Button>
            <Button onClick={() => void bridge.open(app)}>Open {ASSISTANT_NAME[app]}</Button>
            <Button onClick={() => setStage('ask')}>Change my request</Button>
          </div>
        </section>
        <Button variant="action" block={layout === 'phone'} onClick={() => void paste()} disabled={busy}>
          {busy ? 'Checking…' : 'Paste the answer'}
        </Button>
      </div>
    );

  return (
    <div className="fb-ask fb-stack">
      <label>
        <span className="fb-field-label">What do you want changed?</span>
        <textarea
          className="fb-field fb-ask__request"
          rows={4}
          value={request}
          placeholder={EXAMPLES[0]}
          onChange={(e) => (setRequest(e.target.value), setQuestion(null), setLeftOut(new Set()))}
          maxLength={1500}
        />
      </label>
      <span className="fb-muted fb-small">Use full names, so only the right people go in the question. Nothing is sent by Fieldbook: you paste it into your own AI app.</span>
      {question ? null : (
        <Button variant="action" onClick={() => void write()} disabled={busy || !request.trim()}>
          {busy ? 'Writing…' : 'Write the question'}
        </Button>
      )}
      {noteBox}
      {question ? (
        <section className="fb-card fb-ask__who" aria-label="Who is in the question">
          <h2 className="fb-send__title">The AI app will see</h2>
          {question.context.people.length ? (
            <ul className="fb-ask__people">
              {question.context.people.map((p) => (
                <li key={p.id}>
                  <label className="fb-ask__person">
                    <input type="checkbox" checked onChange={() => toggle(p, false)} />
                    <span>
                      <strong>{p.name}</strong>
                      <span className="fb-muted fb-small"> their phone, address, notes and what is booked</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="fb-muted">Nobody from your leads. Only open seats on {question.context.days.join(', ')}.</p>
          )}
          {leftOut.size ? (
            <div className="fb-small">
              <span className="fb-muted">Left out:</span>{' '}
              {data.leads
                .filter((l) => leftOut.has(l.id))
                .map((l) => (
                  <label key={l.id} className="fb-ask__out">
                    <input type="checkbox" checked={false} onChange={() => toggle(l, true)} /> {l.name}
                  </label>
                ))}
            </div>
          ) : null}
          <details className="fb-ask__exact">
            <summary>See exactly what is copied</summary>
            <pre className="fb-mono fb-ask__pre">{question.prompt}</pre>
          </details>
          <div className="fb-ask__apps">
            {ASSISTANTS.map((a) => (
              <Button key={a} variant="action" onClick={() => void send(a)}>
                Copy and open {ASSISTANT_NAME[a]}
              </Button>
            ))}
          </div>
        </section>
      ) : (
        <ul className="fb-ask__examples fb-muted fb-small">
          {EXAMPLES.map((x) => (
            <li key={x}>
              <button type="button" className="fb-ask__example" onClick={() => setRequest(x)}>
                {x}
              </button>
            </li>
          ))}
        </ul>
      )}
      {question?.context.people.length === 0 ? <Chip tone="note">No one named</Chip> : null}
    </div>
  );
}
