import { confirmList } from '@fieldbook/core/confirm';
import { formatDay, toISODate } from '@fieldbook/core/dates';
import { useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { SwitchRow } from '../components/Switch';
import { myName } from '../data';
import { copyText } from '../screens/OtherMessages';
import { useSettings } from '../settings';
import type { PageProps } from './pages';

const KEY = 'fieldbook.texts.opened';
const openedFor = (day: string): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { day?: string; ids?: string[] };
    return v.day === day ? (v.ids ?? []) : [];
  } catch {
    return [];
  }
};

/** Tomorrow's visits, a text ready for each. He sends them, one tap at a time. */
export default function TextsPage({ data, now, device }: PageProps) {
  const { settings, save } = useSettings();
  const list = confirmList(data.appointments, data.leads, settings.confirm, myName(data), toISODate(now));
  const [opened, setOpened] = useState(() => openedFor(list.day));
  const [said, setSaid] = useState<{ id: string; text: string } | null>(null);
  const mark = (id: string) => {
    const ids = [...new Set([...opened, id])];
    setOpened(ids);
    localStorage.setItem(KEY, JSON.stringify({ day: list.day, ids }));
  };
  return (
    <div className="fb-team">
      <SwitchRow label="Texts for tomorrow" hint={settings.confirm.on ? 'On. Change the words in Settings, Texts for tomorrow.' : 'Off. No texts are made.'} on={settings.confirm.on} onChange={(on) => save('confirm', { ...settings.confirm, on })} />
      {settings.confirm.on ? (
        <section className="fb-team__part" aria-label={`Visits on ${formatDay(list.day)}`}>
          <h2>{formatDay(list.day)}</h2>
          {list.ready.length === 0 && list.skipped.length === 0 ? <p className="fb-muted">Nobody is booked tomorrow. When someone is, their text shows here.</p> : null}
          {list.ready.map((t) => (
            <div key={t.appointmentId} className="fb-team__row">
              <div className="fb-team__top">
                <span className="fb-team__name">{t.name}</span>
                <span className="fb-mono">
                  {t.time}
                  {t.virtual ? ' virtual' : ''}
                </span>
              </div>
              <p className="fb-team__box">{t.text}</p>
              <div className="fb-team__buttons">
                <a className="fb-btn fb-btn--action" href={t.link} onClick={() => mark(t.appointmentId)}>
                  Open in Messages
                </a>
                <Button onClick={() => void copyText(t.text).then((ok) => setSaid({ id: t.appointmentId, text: ok ? 'Copied.' : 'Couldn’t copy. Select the words above and copy them.' }))}>Copy</Button>
                {opened.includes(t.appointmentId) ? <Chip tone="note">Opened</Chip> : null}
              </div>
              <span className="fb-muted fb-small" role="status">
                {said?.id === t.appointmentId ? said.text : ''}
              </span>
            </div>
          ))}
          {list.skipped.map((s) => (
            <div key={s.leadId} className="fb-team__row">
              <div className="fb-team__top">
                <span className="fb-team__name">{s.name}</span>
                <Chip tone={s.why === 'No phone number' ? 'note' : 'late'}>{s.why}</Chip>
              </div>
              <span className="fb-muted">No text is made for them.</span>
            </div>
          ))}
          <p className="fb-muted fb-small">
            “Opened” means you opened the text, not that it was sent. Fieldbook can’t see your messages.
            {device.kind === 'windows' ? ' On a PC, Open in Messages needs Phone Link. Copy works anywhere.' : ''}
          </p>
        </section>
      ) : null}
    </div>
  );
}
