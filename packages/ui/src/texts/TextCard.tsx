/** One text, ready to send: what kind it is, what it says, and the one tap that opens it in Messages. */
import type { Ctx } from '@fieldbook/core/booking';
import { TEXT_STYLES } from '@fieldbook/core/schema';
import { openedText, pickStyle, type ReadyText, STYLE_NAMES, takeOff, type TextState } from '@fieldbook/core/texts';
import { useState } from 'react';
import { Button } from '../components/Button';
import { Chip, type ChipTone } from '../components/Chip';
import { Segments } from '../components/Segments';
import type { DeviceBridge } from '../device';
import { copyText } from '../screens/OtherMessages';
import type { useTextWork } from './marks';

export const STATE_CHIP: Partial<Record<TextState, { tone: ChipTone; words: string }>> = {
  approved: { tone: 'time', words: 'Approved' },
  handed: { tone: 'time', words: 'Your phone has it' },
  unsure: { tone: 'check', words: 'Check it went' },
  sent: { tone: 'spot', words: 'Sent' },
  opened: { tone: 'note', words: 'Opened' },
  off: { tone: 'note', words: 'Off' },
};

export function TextCard({ t, work, ctx, device, heading, when = t.when }: { t: ReadyText; work: ReturnType<typeof useTextWork>; ctx: () => Ctx; device: DeviceBridge; /** In place of their name, on their own page. */ heading?: string; when?: string }) {
  const [said, setSaid] = useState('');
  const chip = STATE_CHIP[t.state];
  const gone = t.state === 'sent' || t.state === 'handed';
  const name = heading ?? t.name;
  return (
    <article className="fb-text" data-state={t.state} aria-label={`${name}, ${when}`}>
      <div className="fb-text__top">
        <span className="fb-text__name">{name}</span>
        <span className="fb-muted">{when}</span>
        {chip ? <Chip tone={chip.tone}>{chip.words}</Chip> : null}
        {gone ? null : (
          <button type="button" className="fb-linkbtn fb-text__off" onClick={() => work.save(takeOff(t, t.state !== 'off', ctx()))}>
            {t.state === 'off' ? 'Put back' : 'Take off'}
          </button>
        )}
      </div>
      {t.state === 'off' ? null : (
        <>
          {t.style && !gone ? <Segments label={`What ${t.name}’s text asks`} options={TEXT_STYLES.map((s) => ({ id: s, label: STYLE_NAMES[s] }))} value={t.style} onChange={(s) => work.save(pickStyle(t, s, ctx()))} /> : null}
          <p className="fb-text__body">{t.body}</p>
          {t.state === 'unsure' ? <p className="fb-text__note">Your phone took this one but never said it went. Look in Messages before you send it again.</p> : null}
          {gone ? null : (
            <div className="fb-text__do">
              <a className="fb-btn" href={t.link} onClick={() => work.save(openedText(t, ctx()))}>
                {t.state === 'opened' ? 'Open it again' : 'Send this one'}
              </a>
              {device.kind === 'iphone' ? null : <Button onClick={() => void copyText(t.body).then((ok) => setSaid(ok ? 'Copied.' : 'Couldn’t copy. Select the words above and copy them.'))}>Copy</Button>}
              <span className="fb-muted fb-small" role="status">
                {said}
              </span>
            </div>
          )}
        </>
      )}
    </article>
  );
}
