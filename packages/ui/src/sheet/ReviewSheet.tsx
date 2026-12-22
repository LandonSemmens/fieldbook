import { type ChangeSet, RuleError } from '@fieldbook/core/booking';
import { dayShort, formatDay, formatTime } from '@fieldbook/core/dates';
import { type FieldKey, FIELDS, sheetKind, tidyRow } from '@fieldbook/core/sheet/clean';
import { CELLS, type Quad, type Reader, type ReadRow, type SheetReading, SURE } from '@fieldbook/core/sheet/reading';
import { confirmSheet, dayChoices, dayFits, type DuplicateChoice, openItems, type PlannedRow, planSheet, type ReviewRow } from '@fieldbook/core/sheet/review';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../components/Button';
import { Segments } from '../components/Segments';
import { type AppData, makeCtx, scheduleOfData } from '../data';
import { SheetFrame } from './Frame';
import type { Pixels } from './image';
import { RowPhoto, usePixels } from './RowPhoto';
import type { Draft, Sheet } from './store';

const LABEL: Record<FieldKey, string> = { time: 'Time', name: 'Name', address: 'Address', phone: 'Phone', sponsor: 'Sponsor', notes: 'Notes' };
/** Already said by the chip or the empty box, so not repeated under the field. */
const QUIET = new Set(['The reader wasn’t sure.', 'None written.', 'No name found.']);

const EMPTY_ROW: ReadRow = { slot: '', cells: Object.fromEntries(CELLS.map((c) => [c, { text: '', confidence: SURE }])) as ReadRow['cells'], box: null };

function flip(set: ReadonlySet<string>, key: string, on: boolean): ReadonlySet<string> {
  const next = new Set(set);
  if (on) next.add(key);
  else next.delete(key);
  return next;
}
const rowsWord = (n: number) => `${n} ${n === 1 ? 'row' : 'rows'}`;

export function ReviewSheet({
  layout,
  sheet,
  reading,
  reader,
  data,
  now,
  onDraft,
  onAdd,
  onBack,
}: {
  layout: 'phone' | 'desktop';
  sheet: Sheet;
  reading: SheetReading;
  reader: Reader;
  data: AppData;
  now: Date;
  /** Keeps his fixes with the photo. */
  onDraft: (d: Draft) => void;
  /** Saves everything at once. */
  onAdd: (changes: ChangeSet) => void;
  onBack: () => void;
}) {
  const { id } = sheet.doc;
  const kind = useMemo(() => sheetKind(reading.rows), [reading]);
  const { days, guess } = useMemo(() => dayChoices(sheet.taken, reading.sheetDate, kind, scheduleOfData(data)), [sheet.taken, reading, kind, data]);
  const [draft, setDraft] = useState<Draft>(
    () => sheet.draft ?? { day: guess, dayOk: false, edits: {}, seen: new Set(), choices: {}, skipped: new Set(), added: 0 },
  );
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const page = useRef<HTMLFieldSetElement>(null);
  const change = (make: (d: Draft) => Partial<Draft>) => {
    setError(null);
    setDraft((d) => ({ ...d, ...make(d) }));
  };
  const first = useRef(draft);
  useEffect(() => {
    if (draft === first.current) return;
    const wait = setTimeout(() => onDraft(draft), 400);
    return () => clearTimeout(wait);
  }, [draft, onDraft]);

  const pixels = usePixels(sheet.photo);
  const read = useMemo(() => [...reading.rows, ...Array.from({ length: draft.added }, () => EMPTY_ROW)], [reading, draft.added]);
  const rows = useMemo(
    () =>
      read.map((r, i): ReviewRow => {
        const rowId = `r${i}`;
        const tidy = tidyRow(r, draft.day);
        const check = Object.fromEntries(Object.entries(tidy.check).filter(([f]) => !draft.seen.has(`${rowId}.${f}`)));
        return { ...tidy, id: rowId, fields: { ...tidy.fields, ...draft.edits[rowId] }, check, choice: draft.choices[rowId], skip: draft.skipped.has(rowId) };
      }),
    [read, draft],
  );
  const plan = useMemo(() => planSheet(rows, draft.day, data), [rows, draft.day, data]);
  const byId = useMemo(() => new Map(plan.map((p) => [p.row.id, p])), [plan]);
  const open = openItems(plan);
  const adding = plan.filter((p) => !p.folds).length;
  const dayName = formatDay(draft.day);
  const choices = days.includes(draft.day) ? days : [...days.slice(0, 2), draft.day];

  let label = adding ? `Add ${rowsWord(adding)} to ${dayName}` : `Finish, ${rowsWord(plan.length)} merged`;
  let ready = true;
  if (!draft.dayOk) label = 'Confirm the date first';
  else if (open.duplicates) {
    label = `Settle the ${open.duplicates === 1 ? 'duplicate' : `${open.duplicates} duplicates`} first`;
    ready = false;
  } else if (open.problems) {
    label = `Fix ${open.problems === 1 ? 'the row' : `the ${open.problems} rows`} in red first`;
    ready = false;
  } else if (!plan.length) {
    label = 'No rows to add';
    ready = false;
  }

  const act = () => {
    if (done) return;
    if (!draft.dayOk) {
      change(() => ({ dayOk: true }));
      return;
    }
    if (!ready) {
      // Not a dead button: it goes to what is in the way.
      page.current?.querySelector('[data-stuck]')?.scrollIntoView({ block: 'center' });
      return;
    }
    try {
      const result = confirmSheet({ docId: id, reader, day: draft.day, rows, doc: sheet.doc }, data, makeCtx(data, now));
      setDone(result.added ? `Added ${rowsWord(result.added)} to ${dayName}` : `Merged ${rowsWord(plan.length)}`);
      onAdd(result.changes);
    } catch (e) {
      setError(e instanceof RuleError ? e.message : 'Nothing was saved. Try again.');
    }
  };

  return (
    <SheetFrame
      layout={layout}
      title="Check the sheet"
      sub="Each row next to the fields the reader found. Yellow fields need a look."
      pill={`${sheet.photo ? '1 photo · ' : ''}${rowsWord(rows.filter((r) => !r.skip).length)}`}
      backLabel="Day sheets"
      onBack={() => {
        if (!done && draft !== first.current) onDraft(draft);
        onBack();
      }}
      bar={
        done ? (
          <>
            <span className="fb-sheetpage__done" role="status">
              {done}
            </span>
            <Button variant="action" onClick={onBack}>
              Done
            </Button>
          </>
        ) : (
          <Button variant={ready ? 'action' : 'secondary'} className={ready ? undefined : 'fb-sheetpage__wait'} block onClick={act}>
            {label}
          </Button>
        )
      }
    >
      <fieldset ref={page} className="fb-review" disabled={done !== null}>
        <section className="fb-card fb-review__date" aria-label="Sheet date">
          <div className="fb-review__between">
            <span className="fb-review__ask">Which day is this sheet?</span>
            <span className={`fb-chip ${draft.dayOk ? 'fb-chip--spot' : 'fb-chip--check'}`}>{draft.dayOk ? 'Confirmed' : 'Check'}</span>
          </div>
          <Segments label="Sheet date" value={draft.day} onChange={(day) => change(() => ({ day, dayOk: false }))} options={choices.map((d) => ({ id: d, label: formatDay(d) }))} />
          {dayFits(draft.day, kind) ? null : (
            <div className="fb-result fb-review__warn">{kind === 'saturday' ? 'These are Saturday times. Pick a Saturday.' : 'These are weekday times. Pick a weekday.'}</div>
          )}
          <div className="fb-review__between">
            <span className="fb-muted fb-sheetpage__sub">
              {reading.sheetDate ? 'Read from the top of the photo.' : 'No date on the sheet, so this is a guess from the photo.'} The photo is deleted 90 days after you confirm.
            </span>
            <label className="fb-review__other">
              <span className="fb-muted fb-small">Another day</span>
              <input
                type="date"
                className="fb-field fb-mono"
                value={draft.day}
                onChange={(e) => {
                  const day = e.target.value;
                  if (day) change(() => ({ day, dayOk: false }));
                }}
              />
            </label>
          </div>
        </section>
        {reading.warnings.length ? (
          <div className="fb-result fb-review__warn" role="status">
            {reading.warnings.join(' ')}
          </div>
        ) : null}
        {pixels && !reading.rows.some((r) => r.box) ? <RowPhoto pixels={pixels} box={WHOLE_PHOTO} halves={false} label="The whole day sheet" /> : null}
        {rows.map((r) =>
          r.skip ? (
            <div key={r.id} className="fb-review__out">
              <span>{r.fields.name || 'A row'} is left out.</span>
              <Button onClick={() => change((d) => ({ skipped: flip(d.skipped, r.id, false) }))}>Undo</Button>
            </div>
          ) : (
            <Row
              key={r.id}
              row={r}
              // Once added, the plan would find these very people again.
              plan={done ? undefined : byId.get(r.id)}
              rows={rows}
              pixels={pixels}
              layout={layout}
              onEdit={(f, text) => change((d) => ({ edits: { ...d.edits, [r.id]: { ...d.edits[r.id], [f]: text } }, seen: flip(d.seen, `${r.id}.${f}`, true), choices: { ...d.choices, [r.id]: undefined } }))}
              onSeen={(f) => {
                if (r.check[f]) change((d) => ({ seen: flip(d.seen, `${r.id}.${f}`, true) }));
              }}
              onChoose={(c) => change((d) => ({ choices: { ...d.choices, [r.id]: c } }))}
              onSkip={() => change((d) => ({ skipped: flip(d.skipped, r.id, true) }))}
            />
          ),
        )}
        {error ? (
          <div className="fb-result fb-result--bad" role="alert">
            {error}
          </div>
        ) : null}
        {done ? null : (
          <Button variant="dashed" onClick={() => change((d) => ({ added: d.added + 1 }))}>
            Add a row that’s missing
          </Button>
        )}
      </fieldset>
    </SheetFrame>
  );
}

/** When the ruled lines can't be found, the whole photo stands in for the row pictures. */
const WHOLE_PHOTO: Quad = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

function Row({
  row,
  plan,
  rows,
  pixels,
  layout,
  onEdit,
  onSeen,
  onChoose,
  onSkip,
}: {
  row: ReviewRow;
  plan: PlannedRow | undefined;
  rows: readonly ReviewRow[];
  pixels: Pixels | null;
  layout: 'phone' | 'desktop';
  onEdit: (f: FieldKey, text: string) => void;
  onSeen: (f: FieldKey) => void;
  onChoose: (c: DuplicateChoice | undefined) => void;
  onSkip: () => void;
}) {
  const who = row.fields.name || 'this row';
  const duplicate = plan?.duplicate;
  const problem = plan?.problem;
  const stuck = Boolean(problem || (duplicate && !row.choice));
  return (
    <section className="fb-card fb-review__row" aria-label={who} data-stuck={stuck ? '' : undefined}>
      {pixels && row.box ? <RowPhoto pixels={pixels} box={row.box} halves={layout === 'phone'} label={`Photo of the row for ${who}`} /> : null}
      {duplicate ? <Duplicate duplicate={duplicate} choice={row.choice} name={who} rows={rows} onChoose={onChoose} /> : null}
      {problem ? (
        <div className="fb-result fb-result--bad" role="status">
          {problem.text}
        </div>
      ) : null}
      <div className="fb-review__fields">
        {FIELDS.map((f) => {
          const why = row.check[f];
          const fieldId = `${row.id}-${f}`;
          return (
            <div key={f} className={`fb-review__field fb-review__field--${f}`}>
              <div className="fb-review__fieldhead">
                <label htmlFor={fieldId} className="fb-muted">
                  {LABEL[f]}
                </label>
                {why ? <span className="fb-chip fb-chip--check fb-review__check">Check</span> : null}
              </div>
              <textarea
                id={fieldId}
                rows={1}
                className={`fb-field fb-review__input${f === 'time' || f === 'phone' ? ' fb-mono' : ''}${why ? ' fb-review__input--check' : ''}`}
                value={row.fields[f]}
                placeholder={why && !row.fields[f] ? 'None written' : ''}
                inputMode={f === 'phone' ? 'tel' : undefined}
                autoComplete="off"
                spellCheck={false}
                aria-describedby={why ? `${fieldId}-why` : undefined}
                onChange={(e) => onEdit(f, e.target.value.replace(/\n/g, ' '))}
                onBlur={() => onSeen(f)}
              />
              {why ? (
                <span id={`${fieldId}-why`} className={QUIET.has(why) ? 'fb-visually-hidden' : 'fb-review__why'}>
                  {why}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      <button type="button" className="fb-review__skip" onClick={onSkip} aria-label={`Leave out ${who}`}>
        Leave this row out
      </button>
    </section>
  );
}

function Duplicate({
  duplicate: d,
  choice,
  name,
  rows,
  onChoose,
}: {
  duplicate: NonNullable<PlannedRow['duplicate']>;
  choice: DuplicateChoice | undefined;
  name: string;
  rows: readonly ReviewRow[];
  onChoose: (c: DuplicateChoice | undefined) => void;
}) {
  const a = d.appointment;
  const time = a ? (a.exact_time ?? a.slot) : null;
  const when = a ? `${dayShort(a.day)}${time ? ` ${formatTime(time)}` : ''}` : null;
  const twin = d.rowId ? rows.find((r) => r.id === d.rowId) : null;
  if (choice)
    return (
      <div className="fb-review__settled" role="status">
        <span>{choice === 'both' ? 'Kept both.' : `Merged with ${when ?? (twin ? `the ${twin.fields.time} row` : (d.lead?.name ?? 'the first one'))}.`}</span>
        <Button className="fb-review__undo" onClick={() => onChoose(undefined)}>
          Undo
        </Button>
      </div>
    );
  return (
    <div className="fb-review__dup" role="status">
      <div>
        Possible duplicate: {twin ? `${name} is also on this sheet at ${twin.fields.time}.` : `${d.lead?.name ?? name} is already ${when ? `booked ${when}` : 'in your leads'}.`}
      </div>
      <div className="fb-review__pair">
        <Button variant="late" onClick={() => onChoose('merge')}>
          Same person, merge
        </Button>
        <Button onClick={() => onChoose('both')}>Keep both</Button>
      </div>
    </div>
  );
}
