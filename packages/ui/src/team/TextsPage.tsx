import { toISODate } from '@fieldbook/core/dates';
import type { TextKind } from '@fieldbook/core/schema';
import { approveTexts, type SkippedText, type TextList, textsFor, unapproveTexts, waiting } from '@fieldbook/core/texts';
import { useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { makeCtx, myName } from '../data';
import { useSettings } from '../settings';
import { useTextRows, useTextWork } from '../texts/marks';
import { RUN_SHORTCUT, ShortcutSetup } from '../texts/Shortcut';
import { TextCard } from '../texts/TextCard';
import { useTeam } from './context';
import type { PageProps } from './pages';

const TITLES: Record<TextKind, string> = { thanks: 'Thank yous', day_before: 'Tomorrow’s visits', day_of: 'Today’s visits', draft_day: 'First draft today', draft_soon: 'First draft coming up' };
const ORDER: readonly TextKind[] = ['thanks', 'day_before', 'day_of', 'draft_day', 'draft_soon'];

/** Everyone who gets a text today, each one written. He sends them one tap at a time, or approves them all for his phone. */
export default function TextsPage({ data: all, now, live, device }: PageProps) {
  const { settings } = useSettings();
  const s = settings.confirm;
  const data = useTextRows(all);
  const work = useTextWork(all, live);
  const { api } = useTeam();
  const [setup, setSetup] = useState(false);
  const ctx = () => makeCtx(all, live.now());
  const { evening, morning } = textsFor(toISODate(now), data, s, myName(data), data.ownerId, now);
  const halves = [
    { title: 'For this morning', list: morning },
    { title: 'For tonight', list: evening },
  ];
  // What he needs next is on top.
  if (now.getHours() >= 14) halves.reverse();
  const ready = halves.flatMap((h) => waiting(h.list));
  const approved = halves.flatMap((h) => h.list.ready.filter((t) => t.state === 'approved'));
  const off = !s.on && !s.dayOf && !s.thanks && !s.draft;
  const nobody = halves.every((h) => !h.list.ready.length && !h.list.skipped.length);
  const linked = Boolean(work.online?.linkMade);

  if (setup && api && work.online)
    return (
      <div className="fb-stack">
        <div>
          <Button onClick={() => setSetup(false)}>Back to the texts</Button>
        </div>
        <ShortcutSetup api={api} online={work.online} onOnline={work.setOnline} />
      </div>
    );
  return (
    <div className="fb-texts">
      {off ? <p className="fb-muted">Every text is turned off. Turn one on below, under Change the texts.</p> : null}
      {!off && nobody ? <p className="fb-muted">No texts today. They show up here for tomorrow’s visits, today’s visits, anyone you closed today, and first drafts.</p> : null}
      {halves.map(({ title, list }) => (list.ready.length || list.skipped.length ? <Half key={title} title={title} list={list} card={(t) => <TextCard key={t.id} t={t} work={work} ctx={ctx} device={device} />} /> : null))}

      {ready.length || approved.length ? (
        <div className="fb-texts__foot">
          {approved.length ? (
            <>
              <p role="status" style={{ margin: 0, flex: 1 }}>
                <b>{approved.length === 1 ? '1 text is approved.' : `${approved.length} texts are approved.`}</b> {device.kind === 'iphone' ? 'Send them now with your Shortcut.' : 'Run your Fieldbook texts Shortcut on your iPhone to send them.'}
              </p>
              <Button onClick={() => work.save(unapproveTexts(approved, ctx()))}>Take it back</Button>
              {device.kind === 'iphone' ? (
                <a className="fb-btn fb-btn--action" href={RUN_SHORTCUT}>
                  Send now
                </a>
              ) : null}
            </>
          ) : linked ? (
            <Button variant="action" block onClick={() => work.save(approveTexts(ready, ctx()))}>
              {ready.length === 1 ? 'Approve it' : `Approve all ${ready.length}`}
            </Button>
          ) : work.online ? (
            <Button block onClick={() => setSetup(true)}>
              Send them all at once: set it up
            </Button>
          ) : (
            <p className="fb-muted fb-small" style={{ margin: 0 }}>Sending them all at once turns on after Fieldbook’s online part is updated. One at a time works now.</p>
          )}
        </div>
      ) : null}
      <p className="fb-muted fb-small" style={{ margin: 0 }}>
        “Opened” means the text opened in Messages. Fieldbook can’t see if you pressed send.
        {device.kind === 'windows' ? ' On a PC, Send this one needs Phone Link.' : ''}
        {linked ? (
          <>
            {' '}
            <button type="button" className="fb-linkbtn" onClick={() => setSetup(true)}>
              Your iPhone Shortcut
            </button>
          </>
        ) : null}
      </p>
    </div>
  );
}

function Half({ title, list, card }: { title: string; list: TextList; card: (t: TextList['ready'][number]) => React.ReactNode }) {
  return (
    <section className="fb-texts__half" aria-label={title}>
      <h2>{title}</h2>
      {ORDER.map((kind) => {
        const texts = list.ready.filter((t) => t.kind === kind);
        const none = list.skipped.filter((t) => t.kind === kind);
        return texts.length || none.length ? (
          <div key={kind}>
            <h3>{TITLES[kind]}</h3>
            {texts.map(card)}
            {none.map((k) => (
              <Skipped key={k.leadId} s={k} />
            ))}
          </div>
        ) : null;
      })}
    </section>
  );
}

const Skipped = ({ s }: { s: SkippedText }) => (
  <div className="fb-text">
    <div className="fb-text__top">
      <span className="fb-text__name">{s.name}</span>
      <Chip tone={s.why === 'No phone number' ? 'note' : 'late'}>{s.why}</Chip>
      <span className="fb-muted">No text</span>
    </div>
  </div>
);
