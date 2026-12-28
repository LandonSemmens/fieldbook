/**
 * The calls your PC saved, read from Fieldbook's own copy: the details and the words. The audio never leaves the PC,
 * so there is no player here. Used on the phone (More, Call Review) and on the PC when Call Review isn't running.
 */
import { isUnsure, callName, clockText, linesOf, numbersOf, outcomeOf, routeCard, summaryOfRow, whenText } from '@fieldbook/core/review';
import { coachingOf } from '@fieldbook/core/coaching';
import { useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { AgreedOffer } from './AgreedOffer';
import { CallCoaching, DayPage, SheetOffer } from './coach';
import type { AppData } from '../data';
import type { LiveData } from '../live';
import { GoodToKnow } from './facts';
import { CallList, CoachNotes, Ledger, NumberGrid, RouteBlock, TalkShare } from './parts';

export function SyncedCalls({
  data,
  now,
  live,
  onOpenPerson,
  heading = 'Calls from your PC',
  note,
}: {
  data: AppData;
  now: Date;
  live: LiveData;
  onOpenPerson?: (leadId: string) => void;
  heading?: string;
  note?: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(() => [...data.call_reviews].sort((a, b) => b.started_at.localeCompare(a.started_at)), [data.call_reviews]);
  const calls = useMemo(() => rows.map(summaryOfRow), [rows]);
  const row = rows.find((r) => r.callreview_call_id === open);

  if (!row)
    return (
      <div className="fb-rv__phone">
        {rows.length ? <DayPage data={data} now={now} update={live.update} api={null} onOpen={setOpen} /> : null}
        {note ? <p className="fb-muted fb-small">{note}</p> : null}
        {rows.length === 0 ? (
          <section className="fb-card fb-rv__problem">
            <h2 className="fb-title" style={{ margin: 0 }}>
              No calls from your PC yet
            </h2>
            <p style={{ margin: 0 }}>When your PC records a call, its details and words show up here. The audio stays on the PC.</p>
          </section>
        ) : (
          <CallList calls={calls} selected={null} onSelect={setOpen} now={now} heading={heading} />
        )}
      </div>
    );

  const lead = row.lead_id ? data.leads.find((l) => l.id === row.lead_id) : undefined;
  const lines = linesOf(row).map((l, i) => ({ ...l, i }));
  const s = summaryOfRow(row);
  const coaching = coachingOf(row);
  const o = outcomeOf(s);
  return (
    <div className="fb-rv__phone fb-rv__phone--detail">
      <Button onClick={() => setOpen(null)}>Back to calls</Button>
      <div>
        <h2 className="fb-rv__h1">Call with {callName(s)}</h2>
        <div className="fb-muted">
          {whenText(row.started_at, now)} · {clockText(row.seconds)} ·{' '}
          <span className={o.tone === 'good' ? 'fb-rv__outcome fb-rv__outcome--good' : 'fb-rv__outcome'}>{o.text || 'No outcome yet'}</span>
        </div>
        {row.script_name ? <div className="fb-muted fb-small">Script: {row.script_name}</div> : null}
      </div>
      {lead && onOpenPerson ? <Button onClick={() => onOpenPerson(lead.id)}>Open {lead.name.split(' ')[0]}</Button> : null}
      <p className="fb-muted fb-small" style={{ margin: 0 }}>
        The audio stays on your PC. This is the written call.
      </p>
      {row.status !== 'ready' ? (
        <p className="fb-rv__note" role="status">
          {row.status === 'recording' ? 'This call is being recorded right now.' : 'The words are still being written out on your PC.'}
        </p>
      ) : null}
      <AgreedOffer data={data} now={now} update={live.update} row={row} />
      <SheetOffer data={data} now={now} update={live.update} row={row} />
      {coaching ? (
        <CallCoaching callId={row.callreview_call_id} c={coaching} notes={row.summary ?? ''} api={null} />
      ) : row.summary ? (
        <section className="fb-rv__side-block">
          <div className="fb-label">Coach notes</div>
          <CoachNotes text={row.summary} />
        </section>
      ) : null}
      <GoodToKnow lead={lead ? { id: lead.id, name: lead.name } : null} callId={row.callreview_call_id} lines={linesOf(row)} data={data} live={live} />
      <RouteBlock card={routeCard(lead ?? null, data.appointments, now)} />
      <details className="fb-rv__numbers">
        <summary className="fb-rv__more">Talk time and speed</summary>
        <TalkShare pct={row.talk_share} />
        <NumberGrid numbers={numbersOf(row)} />
      </details>
      <div className="fb-label">Transcript{row.edited ? ' (fixed by hand)' : ''}</div>
      {lines.some(isUnsure) ? (
        <p className="fb-small" style={{ margin: 0 }}>
          <mark className="fb-rv__unsure">Marked words</mark> are ones it wasn’t sure it heard right. You can listen to them on your PC.
        </p>
      ) : null}
      <Ledger lines={lines} empty={<p className="fb-muted" style={{ margin: 0 }}>{row.status === 'ready' ? 'No words were heard on this call.' : 'Not written out yet.'}</p>} />
    </div>
  );
}
