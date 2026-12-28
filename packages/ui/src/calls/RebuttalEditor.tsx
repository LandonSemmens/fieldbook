/** His rebuttals: the switch, the AI line, and what to say for each kind. In Settings, and under his scripts. */
import { BUTTONS, linesFor, type RebuttalKind, type RebuttalSettings, USUAL } from '@fieldbook/core/rebuttals';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { SwitchRow } from '../components/Switch';
import type { AiStatus } from '../review/api';
import { useReview } from '../review/desk';
import { useSettings } from '../settings';

export const KEY_PAGE = 'https://aistudio.google.com/apikey';

/** The free Gemini key. Only on the PC, where it is kept. */
export function AiLine() {
  const ai = useReview().api?.ai;
  const id = useId();
  const [s, setS] = useState<AiStatus | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    void ai?.status().then((v) => on && setS(v), () => {});
    return () => {
      on = false;
    };
  }, [ai]);
  if (!ai) return <p className="fb-settings__hint">The AI line is set up in Fieldbook on your Windows PC. The lines below work everywhere.</p>;
  if (!s) return null;
  const save = async () => {
    setBusy(true);
    setSaid('Trying it…');
    const r = await ai.saveKey(key).catch(() => ({ ok: false, why: 'That didn’t work. Try again.' }));
    // Whatever happened, the key doesn't stay on the screen.
    setKey('');
    setBusy(false);
    setSaid(r.ok ? 'It works. The AI line is on.' : (r.why ?? 'That didn’t work. Try again.'));
    setS(await ai.status());
  };
  return (
    <div className="fb-stack" style={{ gap: 10 }}>
      {s.hasKey ? (
        <>
          <SwitchRow
            label="Add an AI line under yours"
            hint={s.on ? 'On. It shows up a moment after your own line, on this PC.' : 'Off. Nothing is sent.'}
            on={s.on}
            onChange={(on) => void ai.turn(on).then(setS)}
          />
          {s.problem ? <p className="fb-settings__problem">{s.problem === 'key' ? 'Google stopped taking your key. Remove it and put in a new one.' : 'The free limit is used up for now. It starts again by itself.'}</p> : null}
          <div>
            <Button onClick={() => void ai.remove().then((v) => (setS(v), setSaid('The key is off this PC.')))}>Remove my key</Button>
          </div>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (key.trim() && !busy) void save();
          }}
        >
          <label className="fb-field-label" htmlFor={id}>
            Your free Gemini key
          </label>
          <div className="fb-row">
            <input id={id} className="fb-field" type="password" style={{ flex: 1, minHeight: 'var(--fb-target)' }} value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} />
            <Button type="submit" variant="action" style={{ flex: 'none' }} disabled={busy || !key.trim()}>
              Save
            </Button>
          </div>
          <p className="fb-settings__hint">
            <a href={KEY_PAGE} target="_blank" rel="noreferrer">
              Get one from Google
            </a>
            . It’s free. Don’t add a card or turn on billing there, and it can’t charge you.
          </p>
        </form>
      )}
      <p className="fb-muted fb-small" role="status" style={{ margin: 0 }}>
        {said ?? ''}
      </p>
      <p className="fb-settings__hint">
        When someone pushes back, what they just said goes to Google with names, numbers and addresses taken out. Google may use what its free version is sent to improve its products. Anything about health, a death, or being asked to stop is never sent.
      </p>
    </div>
  );
}

/** One box, one thing per line. Saves when he stops typing or leaves it. */
function Lines({ label, value, rows, onCommit }: { label: string; value: string[]; rows: number; onCommit: (v: string[]) => void }) {
  const id = useId();
  const stored = value.join('\n');
  const [draft, setDraft] = useState(stored);
  const at = useRef({ dirty: false, draft, onCommit, timer: undefined as ReturnType<typeof setTimeout> | undefined });
  at.current.onCommit = onCommit;
  useEffect(() => {
    if (!at.current.dirty) setDraft(stored);
  }, [stored]);
  const flush = useCallback(() => {
    const a = at.current;
    clearTimeout(a.timer);
    if (!a.dirty) return;
    a.dirty = false;
    a.onCommit(a.draft.split('\n').map((l) => l.trim()).filter(Boolean));
  }, []);
  useEffect(() => flush, [flush]);
  return (
    <div>
      <label className="fb-field-label" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        className="fb-field"
        rows={rows}
        maxLength={1600}
        value={draft}
        onBlur={flush}
        onChange={(e) => {
          const a = at.current;
          a.dirty = true;
          a.draft = e.target.value;
          setDraft(e.target.value);
          clearTimeout(a.timer);
          a.timer = setTimeout(flush, 800);
        }}
      />
    </div>
  );
}

export function RebuttalLines() {
  const { settings, save } = useSettings();
  const v = settings.rebuttals;
  const put = (part: 'lines' | 'heard', kind: RebuttalKind, list: string[]) => {
    const next: RebuttalSettings = { ...v, [part]: { ...v[part], [kind]: list } };
    // The usual ones again, or none: his copy goes, so a better usual one can still reach him.
    if (!list.length || (part === 'lines' && list.join('\n') === USUAL[kind].lines.join('\n'))) delete next[part][kind];
    save('rebuttals', next);
  };
  return (
    <div className="fb-reb__list">
      {BUTTONS.map((k) => (
        <details key={k}>
          <summary>
            <span className="fb-reb__sum">
              <b>{USUAL[k].label}</b>
              <span className="fb-muted fb-small">{linesFor(k, v, true)[0]}</span>
            </span>
            {v.lines[k] || v.heard[k] ? <Chip tone="note">Yours</Chip> : null}
          </summary>
          <div className="fb-stack" style={{ gap: 10, paddingBottom: 14 }}>
            <p className="fb-settings__hint">{USUAL[k].when}</p>
            <Lines label="What you say (one on each line)" rows={5} value={v.lines[k] ?? USUAL[k].lines} onCommit={(l) => put('lines', k, l)} />
            <Lines label="Other things people say that mean this (one on each line)" rows={2} value={v.heard[k] ?? []} onCommit={(l) => put('heard', k, l)} />
          </div>
        </details>
      ))}
      <p className="fb-settings__hint">{'{day}, {time1} and {time2} are the day and times you have open. {first} is their name, {sponsor} is who sent them, {me} is you.'}</p>
    </div>
  );
}
