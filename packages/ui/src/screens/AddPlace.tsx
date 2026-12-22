import type { ChangeSet } from '@fieldbook/core/booking';
import { RuleError } from '@fieldbook/core/booking';
import { addPlaceFromForm } from '@fieldbook/core/lookup';
import type { Place } from '@fieldbook/core/schema';
import { type ReactNode, useState } from 'react';
import { Button } from '../components/Button';
import { Segments } from '../components/Segments';
import { type AppData, makeCtx } from '../data';
import { SheetFrame } from '../sheet/Frame';

/**
 * "Add an apartment complex" and "+ Add a complex or street": its own page
 * with name, address, buildings and apartment numbers. Search and Look online
 * stay where they were; this is for a place he knows and types himself.
 */
export function AddPlace({
  data,
  now,
  apply,
  layout,
  kind: first = 'complex',
  onDone,
  onCancel,
}: {
  data: AppData;
  now: Date;
  apply: (c: ChangeSet) => void;
  layout: 'phone' | 'desktop';
  kind?: Place['kind'];
  /** Saved (or already there). `said` is a sentence for the page it goes back to. */
  onDone: (placeId: string, said: string, kind: Place['kind']) => void;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState<Place['kind']>(first);
  const [v, set] = useState({ name: '', address: '', buildings: '', units: '' });
  const [problem, setProblem] = useState<string | null>(null);
  const complex = kind === 'complex';

  const submit = () => {
    try {
      const r = addPlaceFromForm({ kind, ...v }, data.places, data.doors, makeCtx(data, now));
      apply(r.changes);
      const what = r.doors ? `, with ${r.doors} ${complex ? 'apartment' : 'house'}${r.doors === 1 ? '' : 's'}` : '';
      onDone(r.placeId, r.existed ? `You already had ${v.name.trim()}${what ? `. Added ${r.doors} more` : ''}. Opened it.` : `Saved ${v.name.trim()}${what}.`, kind);
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
      setProblem(e.message);
    }
  };

  return (
    <SheetFrame
      layout={layout}
      title={complex ? 'Add a complex' : 'Add a street'}
      sub="Type what you know. You can add more later."
      backLabel="Knock"
      onBack={onCancel}
      bar={
        layout === 'phone' ? (
          <Button variant="action" block onClick={submit}>
            Save {complex ? 'complex' : 'street'}
          </Button>
        ) : undefined
      }
    >
      <form
        className="fb-addplace fb-stack"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Segments
          label="What are you adding"
          value={kind}
          onChange={(k) => (setKind(k), setProblem(null))}
          options={[
            { id: 'complex', label: 'Apartment complex' },
            { id: 'street', label: 'Street of houses' },
          ]}
        />
        <Box label={complex ? 'Name of the complex' : 'Name of the street'} hint={complex ? 'Like Magnolia Pointe Apartments' : 'Like Laurel Ln'}>
          <input className="fb-field" value={v.name} onChange={(e) => (setProblem(null), set({ ...v, name: e.target.value }))} autoComplete="off" autoFocus />
        </Box>
        {complex ? (
          <>
            <Box label="Street address" hint="Each apartment's address starts with this. Optional.">
              <input className="fb-field" value={v.address} onChange={(e) => set({ ...v, address: e.target.value })} autoComplete="off" />
            </Box>
            <Box label="Buildings" hint="A, B, C or A-D or 1-4. Leave empty for one building.">
              <input className="fb-field fb-mono" value={v.buildings} onChange={(e) => (setProblem(null), set({ ...v, buildings: e.target.value }))} autoComplete="off" />
            </Box>
          </>
        ) : null}
        <Box label={complex ? 'Apartment numbers' : 'House numbers'} hint={complex ? '101-112, 201-212. Added to every building. Leave empty to add them as you knock.' : '410, 412, 414. Leave empty to add them as you knock.'}>
          <input className="fb-field fb-mono" value={v.units} onChange={(e) => (setProblem(null), set({ ...v, units: e.target.value }))} autoComplete="off" inputMode="text" />
        </Box>
        <div role="alert">{problem ? <div className="fb-result fb-result--bad">{problem}</div> : null}</div>
        <div className="fb-row fb-addplace__buttons">
          <Button onClick={onCancel}>Cancel</Button>
          {layout === 'desktop' ? (
            <Button type="submit" variant="action">
              Save {complex ? 'complex' : 'street'}
            </Button>
          ) : null}
        </div>
      </form>
    </SheetFrame>
  );
}

function Box({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <label className="fb-person__box">
      <span className="fb-menu__label">{label}</span>
      <span className="fb-muted fb-menu__hint">{hint}</span>
      {children}
    </label>
  );
}
