/** When their first payment comes out. The texts about it come from this one date. */
import { addDays, formatDay, type ISODate } from '@fieldbook/core/dates';
import { useId, useState } from 'react';
import { useSettings } from '../settings';

/** Half-typed years ("0002") are not a day yet. */
const whole = (v: string) => v >= '2020-01-01' && v < '2100-01-01';

export function DraftDate({ value, onChange, ready }: { value: ISODate | null; onChange: (day: ISODate | null) => void; /** False until the account knows about first draft dates (texts/marks.ts). */ ready: boolean }) {
  const { draft, draftDays } = useSettings().settings.confirm;
  const id = useId();
  const [typed, setTyped] = useState(value ?? '');
  const [saved, setSaved] = useState(value);
  // Changed somewhere else (another device, Undo): that shows.
  if (saved !== value) {
    setSaved(value);
    setTyped(value ?? '');
  }
  const put = (v: string) => {
    setTyped(v);
    if (v && !whole(v)) return;
    setSaved(v || null);
    if ((v || null) !== value) onChange(v || null);
  };
  const says = !ready
    ? 'Turns on once Fieldbook’s online part is updated.'
    : !draft
      ? 'First draft texts are off in Settings, so none get made.'
      : value
        ? draftDays
          ? `Texts get ready ${formatDay(addDays(value, -draftDays))} and ${formatDay(value)}.`
          : `A text gets ready ${formatDay(value)}.`
        : 'No date yet, so no first draft texts. You can add it later on their page.';
  return (
    <section className="fb-card fb-draftdate">
      <label htmlFor={id}>First draft date</label>
      <input id={id} className="fb-field fb-mono" type="date" value={typed} disabled={!ready} onChange={(e) => put(e.target.value)} aria-describedby={`${id}s`} />
      <span className="fb-muted fb-small" id={`${id}s`} role="status">
        {says}
      </span>
    </section>
  );
}
