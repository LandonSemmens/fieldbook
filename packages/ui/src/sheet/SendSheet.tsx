import { SHEET_PROMPT } from '@fieldbook/core/sheet/paste';
import { ReadingError } from '@fieldbook/core/sheet/reading';
import { type ReactNode, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Button } from '../components/Button';
import { type Assistant, ASSISTANT_NAME, ASSISTANTS, type SheetBridge } from './bridge';
import { ChatGptNotice } from './chatgpt';

const LAST = 'fieldbook.assistant';
const lastUsed = (): Assistant => ASSISTANTS.find((a) => a === localStorage.getItem(LAST)) ?? 'claude';

export function usePhotoUrl(photo: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!photo) return;
    const made = URL.createObjectURL(photo);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [photo]);
  return photo ? url : null;
}

export interface Sending {
  /** Goes in the page. */
  body: ReactNode;
  /** Goes in the action bar, in thumb reach. */
  bar: ReactNode;
}

/**
 * The whole trip: pick Claude, Gemini or ChatGPT (the question is copied and the photo
 * goes along), then paste the answer. `accept` checks the answer and throws a
 * ReadingError in plain words when it can't be read.
 */
export function useSending(photo: Blob | null, bridge: SheetBridge, accept: (text: string, app: Assistant) => Promise<void>): Sending {
  const [app, setApp] = useState<Assistant | null>(null);
  /** Claude's Windows app: the question is typed for him, so there are fewer steps. */
  const [inApp, setInApp] = useState(false);
  const [typed, setTyped] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const url = usePhotoUrl(photo);
  const box = useRef<HTMLTextAreaElement>(null);
  const phone = bridge.device === 'phone';
  const name = app ? ASSISTANT_NAME[app] : '';

  /** Runs one step and says so in plain words when it doesn't work. */
  const attempt = async (step: () => Promise<unknown>, done: string | null, failed: string) => {
    try {
      await step();
      setNote(done ? { bad: false, text: done } : null);
    } catch {
      setNote({ bad: true, text: failed });
    }
  };
  const copyQuestion = () => attempt(() => bridge.copyText(SHEET_PROMPT), 'The question is copied.', 'The question couldn’t be copied. Try again.');

  const send = async (to: Assistant) => {
    localStorage.setItem(LAST, to);
    setApp(to);
    setInApp(false);
    setNote(null);
    try {
      await bridge.copyText(SHEET_PROMPT);
    } catch {
      setNote({ bad: true, text: 'The question couldn’t be copied. Use “Copy the question” below.' });
    }
    try {
      if (photo && bridge.sharePhoto) await bridge.sharePhoto(photo);
      else await bridge.open(to);
    } catch {
      setNote({ bad: true, text: bridge.sharePhoto ? `The share list didn’t open. Save the photo, then open ${ASSISTANT_NAME[to]}.` : `${ASSISTANT_NAME[to]} didn’t open. Open it yourself, then come back.` });
    }
  };

  const sendToClaudeApp = async () => {
    localStorage.setItem(LAST, 'claude');
    setApp('claude');
    setInApp(true);
    const copied = await (photo && bridge.copyPhoto ? bridge.copyPhoto(photo).then(() => true, () => false) : false);
    await attempt(
      () => bridge.openClaudeApp!(SHEET_PROMPT),
      copied ? null : 'The question is typed. Save the photo below and add it in Claude, then send.',
      'The Claude app didn’t open. Use “Open Claude” for the browser instead.',
    );
  };

  const check = async (text: string, quiet = false) => {
    if (busy) return;
    setBusy(true);
    try {
      await accept(text, app ?? lastUsed());
    } catch (e) {
      if (quiet) return;
      setNote({ bad: true, text: e instanceof ReadingError ? e.message : 'That couldn’t be read. Copy the whole answer and paste it again.' });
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

  // On the PC, copying the answer and coming back is enough.
  const onReturn = useEffectEvent(async () => {
    if (!app || !bridge.autoPaste) return;
    const text = await bridge.paste().catch(() => '');
    if (text.includes('"rows"') && text.trim() !== SHEET_PROMPT.trim()) await check(text, true);
  });
  useEffect(() => {
    const listen = () => void onReturn();
    window.addEventListener('focus', listen);
    return () => window.removeEventListener('focus', listen);
  }, []);

  const steps: readonly ReactNode[] = !app
    ? []
    : inApp
      ? ['The Claude app opens with the question typed.', 'Press Ctrl+V there to add the photo, then send.', 'Copy the answer and come back. Fieldbook picks it up by itself.']
    : phone
      ? [
          bridge.sharePhoto ? `Pick ${name} in the share list. The photo goes with it.` : `Save the photo below, then add it in ${name}.`,
          'Paste. The question is already copied. Then send it.',
          'Copy the answer and come back here.',
        ]
      : [
          `${name} is open in your browser. Press Ctrl+V there: the question is already copied.`,
          photo && bridge.copyPhoto ? (
            <>
              Come back, copy the photo, paste it there too, and send.
              <Button
                className="fb-send__inline"
                onClick={() => attempt(() => bridge.copyPhoto!(photo), `The photo is copied. Paste it in ${name} and send.`, 'The photo couldn’t be copied. Save it instead.')}
              >
                Copy the photo
              </Button>
            </>
          ) : (
            'Add the photo there too, and send.'
          ),
          bridge.autoPaste ? 'Copy the answer and come back. Fieldbook picks it up by itself.' : 'Copy the answer and come back here.',
        ];

  const body = (
    <>
      {url ? <img src={url} alt="Your day sheet" className="fb-send__photo" /> : null}
      <section className="fb-card fb-send" aria-label={app ? `In ${name}` : 'Who should read it?'}>
        <h2 className="fb-send__title">{app ? `In ${name}` : 'Who should read it?'}</h2>
        {app ? (
          <ol className="fb-send__steps">
            {steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        ) : (
          <span className="fb-muted fb-sheetpage__sub">
            Fieldbook copies the question for you and {bridge.sharePhoto ? 'opens the share list with the photo' : 'opens the one you pick'}. It goes from your own account, so there’s nothing extra to pay.
          </span>
        )}
        <ChatGptNotice app={app} />
        {note ? (
          <div role={note.bad ? 'alert' : 'status'} className={`fb-result ${note.bad ? 'fb-result--bad' : 'fb-result--ok'}`}>
            {note.text}
          </div>
        ) : null}
        {typed ? (
          <label>
            <span className="fb-field-label">Or paste the answer here</span>
            <textarea ref={box} className="fb-field fb-send__box" rows={5} onPaste={(e) => void check(e.clipboardData.getData('text'))} />
          </label>
        ) : null}
        {app ? (
          <div className="fb-send__more">
            <Button onClick={copyQuestion}>Copy the question</Button>
            {photo ? <Button onClick={() => attempt(() => bridge.savePhoto(photo), phone ? 'The photo is saved.' : null, 'The photo couldn’t be saved.')}>Save the photo</Button> : null}
            <Button onClick={() => attempt(() => bridge.open(app), null, `${name} didn’t open.`)}>Open {name}</Button>
            <Button
              onClick={() => {
                setApp(null);
                setNote(null);
              }}
            >
              Pick a different app
            </Button>
          </div>
        ) : bridge.openClaudeApp ? (
          <div className="fb-send__more">
            <Button onClick={sendToClaudeApp}>Use the Claude app on this PC</Button>
            <span className="fb-muted fb-small">Fewest steps: the question is typed for you, so you only paste the photo.</span>
          </div>
        ) : null}
      </section>
    </>
  );
  const bar = app ? (
    <Button variant="action" block onClick={paste} disabled={busy}>
      {busy ? 'Checking…' : 'Paste the answer'}
    </Button>
  ) : (
    ASSISTANTS.map((a) => (
      <Button key={a} variant="action" block onClick={() => send(a)}>
        {ASSISTANT_NAME[a]}
      </Button>
    ))
  );
  return { body, bar };
}
