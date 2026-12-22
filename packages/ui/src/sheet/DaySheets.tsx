import type { ChangeSet } from '@fieldbook/core/booking';
import { formatDay, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import type { SourceDoc } from '@fieldbook/core/schema';
import { savedReading } from '@fieldbook/core/sheet/paste';
import type { SheetReading } from '@fieldbook/core/sheet/reading';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon } from '../components/icons';
import type { AppData } from '../data';
import type { Assistant, SheetBridge } from './bridge';
import { SheetFrame } from './Frame';
import { ReviewSheet } from './ReviewSheet';
import { usePhotoUrl, useSending } from './SendSheet';
import type { Draft, Sheet } from './store';
import { lineUp, readAnswer, useSheets } from './useSheets';

/** Day sheet photos: the "To read" list, then sending one to Claude, Gemini or ChatGPT, then checking it. */
export function DaySheets({
  layout,
  data,
  now,
  bridge,
  apply,
  backLabel,
  onBack,
}: {
  layout: 'phone' | 'desktop';
  data: AppData;
  now: Date;
  bridge: SheetBridge;
  apply: (c: ChangeSet) => void;
  backLabel: string;
  onBack: () => void;
}) {
  const { sheets, add, save, remove } = useSheets(data.ownerId, now);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const open = sheets?.find((s) => s.doc.id === openId);
  const saved = open?.doc.reading ?? null;
  const asSaved = useMemo(() => savedReading(saved), [saved]);
  const { reading, waiting } = useLinedUp(asSaved, open);
  const toList = () => setOpenId(null);
  const onDraft = useCallback(
    // His fixes go by row, so the rows are kept the way he saw them.
    (draft: Draft) => void (open && save({ ...open, draft, doc: reading === asSaved ? open.doc : { ...open.doc, reading: JSON.stringify(reading) } })),
    [open, save, reading, asSaved],
  );

  if (waiting) return null;
  if (open && reading)
    return (
      <ReviewSheet
        key={open.doc.id}
        layout={layout}
        sheet={open}
        reading={reading}
        reader={open.doc.reader ?? 'manual'}
        data={data}
        now={now}
        onBack={toList}
        onDraft={onDraft}
        onAdd={(changes) => {
          apply(changes);
          const confirmed = changes.update.source_docs.find((p) => p.id === open.doc.id);
          if (confirmed) void save({ ...open, doc: { ...open.doc, ...confirmed.patch } });
        }}
      />
    );
  if (open)
    return (
      <SendPage
        key={open.doc.id}
        layout={layout}
        sheet={open}
        bridge={bridge}
        onBack={toList}
        onRemove={() => {
          toList();
          void remove(open.doc.id);
        }}
        accept={async (text, app) => {
          const answer = await readAnswer(text, app, open.photo, now);
          await save({ ...open, doc: { ...open.doc, status: 'read', reader: app, sheet_date: answer.sheetDate, reading: JSON.stringify(answer), updated_at: now.toISOString() } });
        }}
      />
    );

  const pick = async (files: readonly File[]) => {
    if (!files.length) return;
    setBusy(true);
    setError(null);
    try {
      let last = '';
      for (const f of files) last = await add(f);
      // One photo goes straight on; several wait in the list.
      if (files.length === 1) setOpenId(last);
    } catch {
      setError('That photo couldn’t be opened. Try a JPEG, or a screenshot of it.');
    } finally {
      setBusy(false);
    }
  };

  const at = (status: SourceDoc['status']) => sheets?.filter((s) => s.doc.status === status) ?? [];
  const toRead = at('to_read');
  const toCheck = at('read');
  const finished = at('confirmed');
  return (
    <SheetFrame
      layout={layout}
      title="Day sheet photos"
      sub="Claude, Gemini or ChatGPT reads your paper sheet. You check it before anything is saved."
      backLabel={backLabel}
      onBack={onBack}
      bar={
        <Button variant="action" block disabled={busy} onClick={() => picker.current?.click()}>
          <Icon name="camera" />
          {busy ? 'Opening the photo…' : layout === 'phone' ? 'Take or pick a photo' : 'Pick a photo'}
        </Button>
      }
    >
      <input
        ref={picker}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label="Day sheet photo"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          void pick(files);
        }}
      />
      {error ? (
        <div className="fb-result fb-result--bad" role="alert">
          {error}
        </div>
      ) : null}
      {sheets && !sheets.length ? (
        <div className="fb-card fb-sheetpage__empty">
          <strong>No sheets waiting</strong>
          <span className="fb-muted">After Call Clinic, take a photo of your day sheet with all four corners showing. Everyone on it goes into Fieldbook once you’ve checked the rows.</span>
        </div>
      ) : null}
      {toRead.length ? <h2 className="fb-label fb-sheetpage__label">To read</h2> : null}
      {toRead.map((s) => (
        <SheetLine key={s.doc.id} sheet={s} onOpen={() => setOpenId(s.doc.id)} />
      ))}
      {toCheck.length ? <h2 className="fb-label fb-sheetpage__label">To check</h2> : null}
      {toCheck.map((s) => (
        <SheetLine key={s.doc.id} sheet={s} onOpen={() => setOpenId(s.doc.id)} />
      ))}
      {finished.length ? <h2 className="fb-label fb-sheetpage__label">Added</h2> : null}
      {finished.length ? <p className="fb-muted fb-sheetpage__sub fb-sheetpage__note">Until sync is set up, the people from a sheet stay only while the app is open. Open the sheet to add them again.</p> : null}
      {finished.map((s) => (
        <SheetLine key={s.doc.id} sheet={s} onOpen={s.doc.reading ? () => setOpenId(s.doc.id) : undefined} />
      ))}
    </SheetFrame>
  );
}

/** A reading the connector saved hasn't been matched to the photo yet. That happens here, before he sees the rows. */
function useLinedUp(reading: SheetReading | null, sheet: Sheet | undefined): { reading: SheetReading | null; waiting: boolean } {
  const [placed, setPlaced] = useState<{ from: SheetReading; reading: SheetReading } | null>(null);
  const photo = sheet?.photo ?? null;
  // Once he has started, the rows stay in the order he has them.
  const unplaced = reading && photo && !sheet?.draft && !reading.rows.some((r) => r.box) ? reading : null;
  useEffect(() => {
    if (!unplaced) return;
    let live = true;
    const done = (r: SheetReading) => live && setPlaced({ from: unplaced, reading: r });
    lineUp(unplaced, photo).then(done, () => done(unplaced));
    return () => {
      live = false;
    };
  }, [unplaced, photo]);
  if (placed && placed.from === reading) return { reading: placed.reading, waiting: false };
  return { reading, waiting: Boolean(unplaced) };
}

function lineText({ doc, photo }: Sheet): string {
  if (doc.status === 'to_read') return 'Send it to Claude, Gemini or ChatGPT';
  if (doc.status === 'read') return 'Check the rows next';
  if (doc.delete_after && photo) return `Photo is deleted ${formatDay(doc.delete_after)}`;
  return `Added ${formatDay(toISODate(parseTimestamp(doc.confirmed_at ?? doc.updated_at)))}`;
}

function SheetLine({ sheet, onOpen }: { sheet: Sheet; onOpen?: () => void }) {
  const { doc, photo, taken } = sheet;
  const url = usePhotoUrl(photo);
  const body = (
    <>
      {url ? <img src={url} alt="" className="fb-sheetline__photo" /> : <span className="fb-sheetline__photo" />}
      <span className="fb-line__main">
        <span className="fb-line__name">{doc.sheet_date && doc.status === 'confirmed' ? formatDay(doc.sheet_date) : `Photo from ${formatDay(taken)}`}</span>
        <span className="fb-muted fb-line__sub">{lineText(sheet)}</span>
      </span>
    </>
  );
  const chip = doc.status === 'confirmed' ? <Chip tone="spot">Added</Chip> : doc.status === 'read' ? <Chip tone="check">Check</Chip> : <Chip tone="time">To read</Chip>;
  return onOpen ? (
    <button type="button" className="fb-line fb-sheetline" onClick={onOpen}>
      {body}
      {chip}
      <Icon name="chevron" />
    </button>
  ) : (
    <div className="fb-line fb-sheetline">
      {body}
      {chip}
    </div>
  );
}

function SendPage({
  layout,
  sheet,
  bridge,
  accept,
  onBack,
  onRemove,
}: {
  layout: 'phone' | 'desktop';
  sheet: Sheet;
  bridge: SheetBridge;
  accept: (text: string, app: Assistant) => Promise<void>;
  onBack: () => void;
  onRemove: () => void;
}) {
  const { body, bar } = useSending(sheet.photo, bridge, accept);
  return (
    <SheetFrame layout={layout} title="Read this sheet" sub="Send it to Claude, Gemini or ChatGPT, then paste the answer." backLabel="Day sheets" onBack={onBack} bar={bar}>
      {body}
      <button type="button" className="fb-review__skip" onClick={onRemove}>
        Delete this photo
      </button>
    </SheetFrame>
  );
}
