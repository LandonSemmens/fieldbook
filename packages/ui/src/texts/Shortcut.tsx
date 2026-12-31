/** Setting up the free Shortcut that sends approved texts from his own iPhone. Once, about five minutes. */
import type { TeamApi } from '@fieldbook/core/team';
import { formatDay, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import type { TextsOnline } from '@fieldbook/core/texts';
import { useState } from 'react';
import { Button } from '../components/Button';
import { copyText } from '../screens/OtherMessages';
import { useRun } from '../team/context';

/** What the steps tell him to name it. The Send now button opens it by this name. */
export const SHORTCUT_NAME = 'Fieldbook texts';
export const RUN_SHORTCUT = `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}`;

const STEPS: readonly (readonly [string, string])[] = [
  ['Start it', `On your iPhone open Shortcuts, tap +, and name it ${SHORTCUT_NAME}. Spell it just like that.`],
  ['Get the texts', 'Add “Get Contents of URL”. Paste your private link where it says URL.'],
  ['Open the list', 'Add “Get Dictionary Value”. Get Value for: texts.'],
  ['Go through them', 'Add “Repeat with Each”. The next three steps go inside it.'],
  ['Pick out two things', 'Add “Get Dictionary Value” for: words, from Repeat Item. Add another one for: to, from Repeat Item.'],
  ['Send it', 'Add “Send Message”. The message is the words, the recipient is the to. Tap the arrow and turn off “Show When Run”.'],
  ['Say it went', 'Add “Get Dictionary Value” for: done, from Repeat Item. Then “Get Contents of URL” with that as the URL.'],
];

export function ShortcutSetup({ api, online, onOnline }: { api: TeamApi; online: TextsOnline; onOnline: (o: TextsOnline) => void }) {
  const { busy, problem, run } = useRun();
  /** Only ever on this screen, and only right after it is made. */
  const [link, setLink] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const refresh = async () => {
    const now = await api.texts.state();
    if (now) onOnline(now);
  };
  const make = () =>
    run(async () => {
      setLink(await api.texts.newLink());
      await refresh();
    });
  const day = (iso: string) => formatDay(toISODate(parseTimestamp(iso)));
  return (
    <div className="fb-stack">
      <p style={{ margin: 0 }}>Shortcuts is a free app already on your iPhone. Set this up once, and Approve all sends every text you approved from your own number. It takes about five minutes.</p>
      {link ? (
        <div className="fb-stack" style={{ gap: 8 }}>
          <p className="fb-team__box fb-mono" style={{ overflowWrap: 'anywhere' }}>{link}</p>
          <div className="fb-row">
            <Button variant="action" onClick={() => void copyText(link).then((ok) => setSaid(ok ? 'Copied.' : 'Couldn’t copy. Select it and copy it.'))}>
              Copy my link
            </Button>
            <span className="fb-muted" role="status">{said}</span>
          </div>
          <p className="fb-muted fb-small" style={{ margin: 0 }}>This is the only time it shows. Anyone with it can read the texts you approved, so keep it to yourself.</p>
        </div>
      ) : (
        <div className="fb-row">
          <Button variant={online.linkMade ? 'secondary' : 'action'} disabled={busy} onClick={() => void make()}>
            {online.linkMade ? 'Make a new link' : 'Make my link'}
          </Button>
          {online.linkMade ? (
            <Button disabled={busy} onClick={() => void run(async () => (await api.texts.linkOff(), await refresh()))}>
              Turn it off
            </Button>
          ) : null}
        </div>
      )}
      {problem ? <p className="fb-settings__problem" role="alert" style={{ margin: 0 }}>{problem}</p> : null}
      {online.linkMade && !link ? (
        <p className="fb-muted" style={{ margin: 0 }}>
          {online.linkUsed ? `Working. Your phone last asked on ${day(online.linkUsed)}.` : `Your link was made ${day(online.linkMade)}. Your phone hasn’t used it yet.`} A new link stops the old one.
        </p>
      ) : null}
      <ol className="fb-text__steps">
        {STEPS.map(([title, words]) => (
          <li key={title}>
            <b>{title}.</b> {words}
          </li>
        ))}
      </ol>
      <p className="fb-muted" style={{ margin: 0 }}>Try it once with a text to yourself. The first time, your iPhone asks if it may send messages: say Always Allow.</p>
    </div>
  );
}
