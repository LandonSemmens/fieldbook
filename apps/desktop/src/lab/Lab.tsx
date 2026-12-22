import { type CellKey, CELLS } from '@fieldbook/core/sheet/reading';
import { FIELDS } from '@fieldbook/core/sheet/clean';
import { readPasted } from '@fieldbook/core/sheet/paste';
import { Button } from '@fieldbook/ui/components/Button';
import { Segments } from '@fieldbook/ui/components/Segments';
import { ASSISTANT_NAME } from '@fieldbook/ui/sheet/bridge';
import { openPhoto, type Pixels, shrinkPhoto } from '@fieldbook/ui/sheet/image';
import { RowPhoto } from '@fieldbook/ui/sheet/RowPhoto';
import { useSending } from '@fieldbook/ui/sheet/SendSheet';
import { useEffect, useMemo, useState } from 'react';
import { shellSheets } from '../sheets';
import { answersFile, type Draft, photosIn, readingFile, type Result, score } from './bench';

const TITLE: Record<CellKey, string> = { time: 'Time by hand', name: 'Name', address: 'Address', phone: 'Phone', sponsor: 'Sponsor', notes: 'Notes' };
type Step = 'answers' | 'read' | 'scores';

/** Three steps: check my draft against the photo, get a reading from each app, see the scores. */
export function Lab() {
  const [step, setStep] = useState<Step>('answers');
  const [sheet, setSheet] = useState<{ name: string; photo: Blob; pixels: Pixels; answers: Draft } | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    void (async () => {
      const files = await window.lab.files();
      const name = photosIn(files).find((p) => files.includes(answersFile(p)));
      if (!name) {
        setMissing(true);
        return;
      }
      const [bytes, answers] = await Promise.all([window.lab.photo(name), window.lab.load<Draft>(answersFile(name))]);
      const pixels = await openPhoto(new Blob([bytes]));
      setSheet({ name, pixels, photo: await shrinkPhoto(pixels), answers: answers! });
    })();
  }, []);

  return (
    <div className="fb-sheetpage fb-sheetpage--desktop lab">
      <header className="fb-sheetpage__header">
        <h1 className="fb-phone__title">Sheet reading test</h1>
        <div className="fb-muted">Everything here stays on this PC, in FieldbookData. Only step 2 sends the photo, from your own Claude or Gemini account.</div>
        <div className="lab__steps">
          <Segments
            label="Step"
            value={step}
            onChange={setStep}
            options={[
              { id: 'answers', label: '1. Check the answers' },
              { id: 'read', label: '2. Claude and Gemini' },
              { id: 'scores', label: '3. Scores' },
            ]}
          />
        </div>
      </header>
      {missing ? <div className="fb-sheetpage__body">No test sheet with an answer file was found.</div> : null}
      {sheet && step === 'answers' ? <Answers key={sheet.name} {...sheet} onSaved={(answers) => setSheet({ ...sheet, answers })} onNext={() => setStep('read')} /> : null}
      {sheet && step === 'read' ? <Read name={sheet.name} photo={sheet.photo} onNext={() => setStep('scores')} /> : null}
      {step === 'scores' ? <Scores /> : null}
    </div>
  );
}

function Answers({ name, pixels, answers, onSaved, onNext }: { name: string; pixels: Pixels; answers: Draft; onSaved: (a: Draft) => void; onNext: () => void }) {
  const [rows, setRows] = useState(answers.rows);
  const [error, setError] = useState(false);
  const save = async () => {
    const next = { ...answers, rows, checked: true };
    try {
      await window.lab.save(answersFile(name), next);
      onSaved(next);
      onNext();
    } catch {
      setError(true);
    }
  };
  return (
    <>
      <div className="fb-sheetpage__body">
        <div className={`fb-result ${answers.checked ? 'fb-result--ok' : 'fb-review__warn'}`}>
          {answers.checked ? 'You checked these. You can still fix them and save again.' : 'Fix anything that doesn’t match your handwriting. Type what the paper says, not what it means. Yellow is where I had to guess.'}
        </div>
        {rows.map((r, i) => (
          <section key={i} className="fb-card fb-review__row" aria-label={`Row ${i + 1}, ${r.slot}`}>
            {r.box ? <RowPhoto pixels={pixels} box={r.box} halves={false} label={`Photo of row ${i + 1}`} /> : null}
            <div className="fb-review__fields">
              {CELLS.map((c) => {
                const guess = !answers.checked && r.unsure?.includes(c);
                const id = `a${i}-${c}`;
                return (
                  <div key={c} className="fb-review__field">
                    <div className="fb-review__fieldhead">
                      <label htmlFor={id} className="fb-muted">
                        {c === 'time' ? `${r.slot}, by hand` : TITLE[c]}
                      </label>
                      {guess ? <span className="fb-chip fb-chip--check fb-review__check">Check</span> : null}
                    </div>
                    <textarea
                      id={id}
                      rows={1}
                      spellCheck={false}
                      className={`fb-field fb-review__input${guess ? ' fb-review__input--check' : ''}`}
                      value={r.cells[c]}
                      onChange={(e) => {
                        const text = e.target.value.replace(/\n/g, ' ');
                        setRows((all) => all.map((x, j) => (j === i ? { ...x, cells: { ...x.cells, [c]: text } } : x)));
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        ))}
        {error ? (
          <div className="fb-result fb-result--bad" role="alert">
            That didn’t save. Is the file open somewhere else?
          </div>
        ) : null}
      </div>
      <div className="fb-sheetpage__bar">
        <Button variant="action" onClick={save}>
          These are right, save
        </Button>
      </div>
    </>
  );
}

function Read({ name, photo, onNext }: { name: string; photo: Blob; onNext: () => void }) {
  const bridge = useMemo(() => shellSheets(window.lab.sheets), []);
  const [saved, setSaved] = useState<string[]>([]);
  const [round, setRound] = useState(0);
  return (
    <ReadOnce
      key={round}
      saved={saved}
      photo={photo}
      onNext={onNext}
      bridge={bridge}
      accept={async (text, app) => {
        // Kept as it came, so a row the answer missed counts as missed.
        await window.lab.save(readingFile(name, app), readPasted(text, { reader: app, readAt: new Date().toISOString() }));
        setSaved((s) => [...new Set([...s, ASSISTANT_NAME[app]])]);
        setRound((n) => n + 1);
      }}
    />
  );
}

function ReadOnce({ saved, photo, bridge, accept, onNext }: { saved: readonly string[]; photo: Blob; bridge: ReturnType<typeof shellSheets>; accept: Parameters<typeof useSending>[2]; onNext: () => void }) {
  const { body, bar } = useSending(photo, bridge, accept);
  return (
    <>
      <div className="fb-sheetpage__body">
        {saved.length ? (
          <div className="fb-result fb-result--ok" role="status">
            {saved.join(' and ')} saved. {saved.length === 1 ? 'Now do the other one.' : 'Both are in.'}
          </div>
        ) : null}
        {body}
      </div>
      <div className="fb-sheetpage__bar">
        {saved.length ? <Button onClick={onNext}>See the scores</Button> : null}
        {bar}
      </div>
    </>
  );
}

const share = (right: number, of: number) => `${right} of ${of}`;

function Scores() {
  const [results, setResults] = useState<Result[] | null>(null);
  useEffect(() => {
    void score().then(setResults);
  }, []);
  if (!results) return null;
  if (!results.length) return <div className="fb-sheetpage__body">Nothing to score yet. Do step 2 first.</div>;
  return (
    <div className="fb-sheetpage__body">
      {results.some((r) => r.provisional) ? <div className="fb-result fb-review__warn">These can change: step 1 isn’t saved yet.</div> : null}
      <section className="fb-card">
        <table className="lab__scores">
          <thead>
            <tr>
              <th>Fields right</th>
              {results.map((r) => (
                <th key={r.photo + r.reader}>{r.reader in ASSISTANT_NAME ? ASSISTANT_NAME[r.reader as 'claude'] : r.reader}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FIELDS.map((f) => (
              <tr key={f}>
                <td>{f[0]!.toUpperCase() + f.slice(1)}</td>
                {results.map((r) => (
                  <td key={r.photo + r.reader} className="fb-mono">
                    {share(r.score.fields[f].right, r.score.fields[f].of)}
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <th>All fields</th>
              {results.map((r) => (
                <th key={r.photo + r.reader} className="fb-mono">
                  {share(r.score.all.right, r.score.all.of)}
                </th>
              ))}
            </tr>
            <tr>
              <td>Wrong, and not marked “Check”</td>
              {results.map((r) => (
                <td key={r.photo + r.reader} className="fb-mono">
                  {r.score.all.silent}
                </td>
              ))}
            </tr>
            <tr>
              <td>Rows missed</td>
              {results.map((r) => (
                <td key={r.photo + r.reader} className="fb-mono">
                  {r.score.missedRows}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  );
}
