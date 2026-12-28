/**
 * Review on the Windows app: the calls Call Review recorded, one call open at a time (board: DeskReview2).
 * Left, the list. Middle, the sound and the words. Right, what to remember, the numbers, the script check and where
 * this person is on your route. When Call Review can't be used, a plain page says why and what to do.
 */
import { isUnsure, routeCard, summaryOfRow, type CallDetail, type CallSummary, type SyncLine, type Waveform, callName, clockText, outcomeOf, whenText } from '@fieldbook/core/review';
import { cleanCoaching } from '@fieldbook/core/coaching';
import { bookingKind, coachedPushbacks, coachQuestion, gradeBooking, pushbacks } from '@fieldbook/core/grade';
import { pickScript, typesOf } from '@fieldbook/core/scripts';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, } from '../components/Button';
import { SureButton } from '../components/Sure';
import { type AppData, myName } from '../data';
import { useSettings } from '../settings';
import type { LiveData } from '../live';
import type { SheetBridge } from '../sheet/bridge';
import { ASSISTANT_NAME } from '../sheet/bridge';
import { type ReviewApi, ReviewError } from './api';
import { AgreedOffer } from './AgreedOffer';
import { CallCoaching, DayPage, SheetOffer } from './coach';
import { useReview } from './desk';
import { GoodToKnow } from './facts';
import { ImportPage } from './ImportPage';
import { PersonPicker } from './link';
import { CallList, CoachNotes, Ledger, type LedgerEdit, NotYet, NumberGrid, Objections, ProblemPage, RouteBlock, BookingSteps, ScriptCheck, TalkShare, WaveLanes } from './parts';
import { SyncedCalls } from './PhoneReview';

interface Props {
  data: AppData;
  now: Date;
  live: LiveData;
  bridge: SheetBridge;
  onOpenPerson: (leadId: string) => void;
}

export function ReviewPage(props: Props) {
  const desk = useReview();
  const [importing, setImporting] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<{ id: string; who: string; problem?: string } | null>(null);
  const down = desk.link.kind !== 'ready';
  const calls = desk.calls;
  // Nothing picked: the one page for the day.
  const selected = picked && calls?.some((c) => c.id === picked) ? picked : null;

  // Another call, or back to the day: start at its top, wherever he had scrolled to.
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    for (let el: HTMLElement | null = main.current; el; el = el.parentElement) if (el.scrollTop) el.scrollTop = 0;
  }, [selected]);

  if (importing) return <ImportPage data={props.data} now={props.now} live={props.live} onBack={() => setImporting(false)} />;
  return (
    <main className="fb-rv" ref={main}>
      {desk.problem ? (
        <div className="fb-rv__note fb-rv__note--bad" role="alert">
          <span>{desk.problem}</span>
          <button type="button" className="fb-rv__more" onClick={desk.clearProblem}>
            Dismiss
          </button>
        </div>
      ) : null}
      {deleted ? (
        <div className={deleted.problem ? 'fb-rv__note fb-rv__note--bad' : 'fb-rv__note'} role="status">
          <span>{deleted.problem ?? `Deleted the call with ${deleted.who}. It is erased for good in a day.`}</span>
          {deleted.problem ? null : (
            <button type="button" className="fb-rv__more" onClick={() => void desk.bringBack(deleted.id).then(() => (setPicked(deleted.id), setDeleted(null)), (e) => setDeleted({ ...deleted, problem: e instanceof ReviewError ? e.message : 'That did not work.' }))}>
              Undo
            </button>
          )}
          <button type="button" className="fb-rv__more" onClick={() => setDeleted(null)}>
            Dismiss
          </button>
        </div>
      ) : null}
      {desk.light.recording ? <LiveCard {...props} /> : null}
      {down ? (
        <div className="fb-rv__center">
          <ProblemPage
            link={desk.link}
            busy={desk.link.kind === 'starting'}
            onAction={(a) => (a === 'find' ? void desk.chooseFolder() : void desk.retry())}
          />
          {props.data.call_reviews.length ? (
            <section className="fb-rv__saved" aria-label="Calls saved in Fieldbook">
              <SyncedCalls data={props.data} now={props.now} live={props.live} onOpenPerson={props.onOpenPerson} heading="Calls saved in Fieldbook" note="You can read these without Call Review. The audio is only on the PC that recorded it." />
            </section>
          ) : null}
        </div>
      ) : calls === null ? (
        <div className="fb-rv__center">
          <p className="fb-muted" role="status">
            Loading your calls…
          </p>
        </div>
      ) : calls.length === 0 ? (
        <Empty recordingOn={desk.recordingOn} onImport={() => setImporting(true)} />
      ) : (
        <div className="fb-rv__grid">
          <CallList
            calls={calls}
            selected={selected}
            onSelect={setPicked}
            now={props.now}
            top={
              <button type="button" className={selected ? 'fb-rv__dayrow' : 'fb-rv__dayrow fb-rv__dayrow--on'} aria-current={!selected} onClick={() => setPicked(null)}>
                What to work on
              </button>
            }
            footer={
              <div className="fb-rv__foot">
                <Button onClick={() => setImporting(true)}>Bring over old follow-ups</Button>
              </div>
            }
          />
          {selected ? <CallView key={selected} id={selected} summary={calls.find((c) => c.id === selected)!} {...props} api={desk.api!} onDeleted={(who) => (setDeleted({ id: selected, who }), setPicked(null))} /> : (
            <div className="fb-rv__day">
              <DayPage data={props.data} now={props.now} update={props.live.update} api={desk.api} bridge={props.bridge} onOpen={setPicked} />
            </div>
          )}
        </div>
      )}
    </main>
  );
}

// ------------------------------------------------------------------ nothing yet

function Empty({ recordingOn, onImport }: { recordingOn: boolean; onImport: () => void }) {
  return (
    <div className="fb-rv__center">
      <section className="fb-card fb-rv__problem">
        <h2 className="fb-title" style={{ margin: 0 }}>
          No calls recorded yet
        </h2>
        <p style={{ margin: 0, maxWidth: '62ch' }}>
          {recordingOn
            ? 'Call someone from Fieldbook and the call is recorded, then written out here. Fieldbook warns you first when someone looks to be in Florida. The Recording light stays on the whole time.'
            : 'Recording is off, and nothing is recorded while it is off. To record your calls, turn on “Record my calls” in Settings, under Call recording.'}
        </p>
        <div className="fb-row">
          <Button onClick={onImport}>Bring over old follow-ups</Button>
        </div>
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ a recording in progress

function LiveCard({ data, live }: Props) {
  const desk = useReview();
  const rec = desk.state?.recording;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!rec || !desk.api) return null;
  const api = desk.api;
  const go = async (work: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await work();
      await desk.refresh();
    } catch (e) {
      setErr(e instanceof ReviewError ? e.message : 'That did not work.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="fb-rv__live" aria-label="Recording now">
      <div className="fb-rv__live-top">
        <span className="fb-pill__dot fb-pill__dot--on" aria-hidden="true" />
        <b>Recording{rec.lead_name ? ` ${rec.lead_name}` : ''}</b>
        <span className="fb-mono">{clockText(rec.elapsed)}</span>
        {rec.paused ? <span className="fb-rv__tag">Paused</span> : null}
        <span className="fb-rv__live-btns">
          <Button disabled={busy} onClick={() => go(() => api.pauseRecording(!rec.paused))}>
            {rec.paused ? 'Resume' : 'Pause'}
          </Button>
          <SureButton sure="Tap again to stop" onSure={() => void go(() => api.stopRecording())}>
            Stop recording
          </SureButton>
        </span>
      </div>
      {!rec.lead_id && !rec.lead_name ? (
        <PersonPicker
          leads={data.leads}
          label="This recording has no name yet. Who is it?"
          onPick={(l) => void go(() => api.setRecordingPerson({ lead_id: l.id, lead_name: l.name, phone: l.phone ?? '', hints: desk.hints(l.id) }))}
        />
      ) : null}
      {err ? <p className="fb-small" role="alert" style={{ margin: 0, color: 'var(--fb-red-deep)' }}>{err}</p> : null}
    </section>
  );
}

// ------------------------------------------------------------------ one call

type Tab = 'words' | 'coach' | 'objections';

/** What it wasn't sure it heard or couldn't make out at all, and one button to go through it by ear. */
export function Unsure({ lines, unheard = [], at, canPlay, onPlay }: { lines: CallDetail['turns']; unheard?: CallDetail['unheard']; at: number; canPlay: boolean; onPlay: (t: number) => void }) {
  const [last, setLast] = useState<number | null>(null);
  const marked = lines.filter(isUnsure);
  const check = [...marked.map((l) => l.t), ...(unheard ?? []).map((u) => u.t)].sort((a, b) => a - b);
  if (!check.length) return null;
  // The one after the one he just heard, or the first one after the playhead. After the last, back to the first.
  const next = check.find((t) => (last === null ? t >= at : t > last)) ?? check[0]!;
  const spots = unheard?.length ?? 0;
  return (
    <div className="fb-rv__edited">
      <span className="fb-small">
        {marked.length ? (
          <>
            <mark className="fb-rv__unsure">Marked words</mark> are ones it wasn’t sure it heard right, on {marked.length === 1 ? '1 line' : `${marked.length} lines`}.{' '}
          </>
        ) : null}
        {spots ? `Someone may have spoken at ${unheard!.slice(0, 4).map((u) => clockText(u.t)).join(', ')}${spots > 4 ? ` and ${spots - 4} more` : ''}, but no words came out. ` : null}
        It can still miss some, so check numbers and addresses yourself.
      </span>
      {canPlay ? <Button onClick={() => (setLast(next), onPlay(Math.max(0, next - 0.5)))}>Play {check.length === 1 ? 'it' : 'the next one'}</Button> : null}
    </div>
  );
}

function CallView({ id, summary, data, now, live, bridge, api, onOpenPerson, onDeleted }: Props & { id: string; summary: CallSummary; api: ReviewApi; onDeleted: (who: string) => void }) {
  const desk = useReview();
  const [detail, setDetail] = useState<CallDetail | null>(null);
  const [wave, setWave] = useState<Waveform | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  // Coaching first when there is some.
  const [tab, setTab] = useState<Tab>(summary.coached_at && !summary.junk ? 'coach' : 'words');
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const audio = useRef<HTMLAudioElement>(null);

  const reload = useCallback(async () => {
    try {
      setDetail(await api.detail(id));
      setFail(null);
    } catch (e) {
      setFail(e instanceof ReviewError ? e.message : 'This call could not be opened.');
    }
  }, [api, id]);
  useEffect(() => {
    void reload();
    api.waveform(id).then(setWave, () => setWave(null));
    api.audioUrl(id).then(setSrc, () => setSrc(null));
  }, [api, id, reload, summary.status, summary.transcribed]);

  // Follow the sound.
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => audio.current && setT(audio.current.currentTime), 150);
    return () => clearInterval(timer);
  }, [playing]);

  const seek = useCallback((to: number) => {
    setT(to);
    if (audio.current && audio.current.readyState > 0) audio.current.currentTime = to;
  }, []);
  const turns = detail?.turns ?? [];
  const active = useMemo(() => {
    let found: number | null = null;
    for (const l of turns) if (l.t <= t + 0.2) found = l.i;
    return found;
  }, [turns, t]);

  const link = detail?.link ?? summary.link;
  const lead = link?.lead_id ? data.leads.find((l) => l.id === link.lead_id) : undefined;
  const who = callName({ ...summary, link });
  const o = outcomeOf({ ...summary, link });
  const seconds = Math.max(summary.seconds, wave?.seconds ?? 0);
  const script = useMemo(() => {
    const book = { scripts: data.scripts, steps: data.script_steps };
    const named = link?.script_name ? data.scripts.find((s) => s.name === link.script_name) : undefined;
    const picked = named ? { script: named } : pickScript(book, lead?.lead_type);
    return picked ? { name: link?.script_name || picked.script.name, types: named ? typesOf(named) : null, steps: data.script_steps.filter((s) => s.script_id === picked.script.id).sort((a, b) => a.ord - b.ord) } : { name: null, types: null, steps: [] };
  }, [data.scripts, data.script_steps, link?.script_name, lead?.lead_type]);
  const working = summary.status === 'transcribing' || summary.status === 'queued' || summary.status === 'finishing';
  // Nothing about a call is judged until its words are written out.
  const ready = !working && turns.length > 0;
  const { rebuttals } = useSettings().settings;
  const outcome = link?.outcome ?? null;
  const row = data.call_reviews.find((r) => r.callreview_call_id === id);
  const coaching = useMemo(() => cleanCoaching(detail?.coaching, summary.started.slice(0, 10)), [detail?.coaching, summary.started]);
  const back = useMemo(() => {
    const them = { me: myName(data), name: lead?.name ?? link?.lead_name ?? null, sponsor: lead?.sponsor_text ?? null };
    return !ready ? [] : coaching ? coachedPushbacks(coaching, rebuttals, them) : pushbacks(turns, rebuttals, them);
  }, [ready, turns, coaching, rebuttals, data, lead, link?.lead_name]);
  const kind = bookingKind(script.types, lead?.lead_type);
  const grade = useMemo(() => (ready && kind ? gradeBooking({ lines: turns, kind, day: summary.started.slice(0, 10), outcome, coaching }) : null), [ready, turns, kind, summary.started, outcome, coaching]);
  const question = () => coachQuestion({ name: who, seconds: summary.seconds, outcome: o.text, kind, lines: turns, grade, pushbacks: back, numbers: detail?.numbers ?? null, script: script.name ? { name: script.name, steps: script.steps } : null });
  const syncLines: SyncLine[] = turns.map((l) => ({ t: l.t, who: l.who, text: l.text }));

  const act = async (work: () => Promise<void>, again = true) => {
    try {
      await work();
      if (again) await Promise.all([reload(), desk.refresh()]);
      void desk.mirror(id);
    } catch (e) {
      setFail(e instanceof ReviewError ? e.message : 'That did not work.');
    }
  };
  const remove = async () => {
    // Let go of the sound first: Windows won't move a file that is playing.
    audio.current?.pause();
    audio.current?.removeAttribute('src');
    audio.current?.load();
    try {
      await desk.remove(id);
      onDeleted(who);
    } catch (e) {
      setFail(e instanceof ReviewError ? e.message : 'That did not work.');
      api.audioUrl(id).then((url) => audio.current && url && (audio.current.src = url), () => {});
    }
  };
  const edit = (e: LedgerEdit) => act(() => api.edit(id, e.i, e.remove ? { delete: true } : { text: e.text, who: e.who }));

  const rest = detail && !working;

  const coachBox = <Coach id={id} api={api} text={detail?.review ?? ''} bridge={bridge} onSaved={() => act(async () => {})} who={who} question={question} />;
  const unwritten = (
    <div className="fb-rv__ledger fb-rv__ledger--empty">
      <p style={{ margin: 0 }}>This call has not been written out yet.</p>
      <div className="fb-row">
        <Button variant="primary" onClick={() => void act(() => api.transcribe(id))}>Write out the words</Button>
      </div>
    </div>
  );
  /** What a tab shows while there are no words. */
  const waiting = working ? (
    <Working summary={summary} />
  ) : !detail ? (
    <p className="fb-muted fb-rv__none">{fail ? 'This call could not be opened.' : 'Opening the call…'}</p>
  ) : summary.transcribed ? (
    <p className="fb-muted fb-rv__none">No words were heard on this call.</p>
  ) : (
    unwritten
  );

  return (
    <>
      <div className="fb-rv__main">
        <div className="fb-rv__titlebar">
          <div>
            <h2 className="fb-rv__h1">Call with {who}</h2>
            <div className="fb-muted">
              {whenText(summary.started, now)} · {clockText(summary.seconds)} ·{' '}
              <span className={o.tone === 'good' ? 'fb-rv__outcome fb-rv__outcome--good' : 'fb-rv__outcome'}>{o.text || 'No outcome yet'}</span>
            </div>
          </div>
          <div className="fb-rv__titlebtns">
            {lead ? <Button onClick={() => onOpenPerson(lead.id)}>Open {lead.name.split(' ')[0]}</Button> : null}
            <Button aria-pressed={summary.keep} onClick={() => void act(() => api.keep(id, !summary.keep))}>
              {summary.keep ? 'Kept forever' : 'Keep forever'}
            </Button>
            <Button onClick={() => void remove()}>Delete</Button>
          </div>
        </div>

        {fail ? (
          <p className="fb-rv__note fb-rv__note--bad" role="alert">
            {fail}
          </p>
        ) : null}
        {detail?.notices.map((n, i) => (
          <p key={i} className={n.level === 'bad' ? 'fb-rv__note fb-rv__note--bad' : 'fb-rv__note'} role="status">
            {n.text}
          </p>
        ))}
        {!link?.lead_id ? (
          <section className="fb-card fb-rv__nobody">
            <PersonPicker
              leads={data.leads}
              label={link?.phone ? 'Not on your list yet. Book them and this call goes on their page. Already have them? Pick the person:' : link?.lead_name ? `Linked by name only (${link.lead_name}). Pick the person:` : 'No person yet. Link this call to one:'}
              onPick={(l) => void act(() => api.link(id, { lead_id: l.id, lead_name: l.name, phone: l.phone ?? '', hints: desk.hints(l.id) }))}
            />
          </section>
        ) : null}

        <section className="fb-rv__player" aria-label="Recording">
          <div className="fb-rv__controls">
            <button
              type="button"
              className="fb-rv__play"
              disabled={!src}
              aria-label={playing ? 'Pause' : 'Play'}
              title={src ? undefined : 'The audio is not on this PC any more'}
              onClick={() => (playing ? audio.current?.pause() : void audio.current?.play())}
            >
              {playing ? (
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 2v10M11 2v10" stroke="currentColor" strokeWidth="2.4" /></svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5l9 5.5-9 5.5z" fill="currentColor" /></svg>
              )}
            </button>
            <span className="fb-mono">
              {clockText(t)} / {clockText(seconds)}
            </span>
            <button type="button" className="fb-rv__more" onClick={() => { const next = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1; setRate(next); if (audio.current) audio.current.playbackRate = next; }} aria-label={`Speed ${rate} times`}>
              {rate}×
            </button>
            <span className="fb-rv__legend">
              <span><i style={{ background: 'var(--fb-blue)' }} />You</span>
              <span><i style={{ background: 'var(--fb-amber)' }} />Them</span>
            </span>
          </div>
          {src ? (
            <audio
              ref={audio}
              src={src}
              preload="metadata"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
              onTimeUpdate={(e) => !playing && setT(e.currentTarget.currentTime)}
              onError={() => setSrc(null)}
            />
          ) : null}
          <WaveLanes wave={wave} t={t} seconds={seconds} marks={detail?.highlights ?? []} onSeek={seek} />
          {!src ? <p className="fb-muted fb-small" style={{ margin: 0 }}>{summary.audio_deleted ? 'The audio was cleared from this PC. The words are still here.' : 'The audio can’t be played right now.'}</p> : wave?.source === 'transcript' ? <p className="fb-muted fb-small" style={{ margin: 0 }}>The picture is drawn from the words, not the sound.</p> : null}
          <div className="fb-rv__chips">
            {(detail?.highlights ?? []).map((h) => (
              <span key={h.id} className={h.kind === 'good' ? 'fb-rv__chip fb-rv__chip--good' : 'fb-rv__chip'}>
                <button type="button" className="fb-rv__chip-go" onClick={() => seek(h.t)}>
                  <span className="fb-mono">{clockText(h.t)}</span> · {h.text || (h.kind === 'good' ? 'Went well' : 'To learn from')}
                </button>
                <button type="button" className="fb-rv__chip-x" aria-label={`Remove the marker at ${clockText(h.t)}`} onClick={() => void act(() => api.removeHighlight(id, h.id))}>
                  ×
                </button>
              </span>
            ))}
            {rest ? (
              <details className="fb-rv__marks">
                <summary className="fb-rv__more">Mark this moment</summary>
                <button type="button" className="fb-rv__more" onClick={() => void act(() => api.addHighlight(id, { t, text: turns.find((l) => l.i === active)?.text.slice(0, 80) ?? '', kind: 'good' }))}>
                  Went well
                </button>
                <button type="button" className="fb-rv__more" onClick={() => void act(() => api.addHighlight(id, { t, text: turns.find((l) => l.i === active)?.text.slice(0, 80) ?? '', kind: 'learn' }))}>
                  To learn from
                </button>
              </details>
            ) : null}
          </div>
        </section>

        <AgreedOffer
          data={data}
          now={now}
          update={live.update}
          row={row}
          {...(src
            ? {
                onPlay: (to: number) => {
                  seek(Math.max(0, to - 0.5));
                  void audio.current?.play().catch(() => {});
                },
              }
            : {})}
        />
        {row ? <SheetOffer data={data} now={now} update={live.update} row={row} /> : null}
        <div role="tablist" aria-label="View" className="fb-rv__tabs">
          {(
            [
              ['coach', 'Coaching'],
              ['words', 'Transcript'],
              ['objections', `Objections${back?.length ? ` (${back.length})` : ''}`],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'fb-rv__tab fb-rv__tab--on' : 'fb-rv__tab'} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>

        {tab === 'words' ? (
          working ? (
            <Working summary={summary} />
          ) : !summary.transcribed && !turns.length ? (
            unwritten
          ) : (
            <>
              {detail?.edited ? (
                <div className="fb-rv__edited">
                  <span className="fb-muted fb-small">You fixed some lines. The original words are kept.</span>
                  <SureButton sure="Tap again to bring back the original" onSure={() => void act(() => api.restoreOriginal(id))}>
                    Bring back the original
                  </SureButton>
                </div>
              ) : null}
              <Unsure
                lines={turns}
                unheard={detail?.unheard ?? []}
                at={t}
                canPlay={Boolean(src)}
                onPlay={(to) => {
                  seek(to);
                  void audio.current?.play().catch(() => {});
                }}
              />
              <Ledger lines={turns} active={playing ? active : active} follow={playing} onSeek={seek} onEdit={edit} empty={<p style={{ margin: 0 }} className="fb-muted">No words were heard on this call.</p>} />
            </>
          )
        ) : null}
        {tab === 'coach' ? (
          coaching ? (
            <>
              <CallCoaching callId={id} c={coaching} api={src ? api : null} />
              <details className="fb-co__his">
                <summary>Your notes on this call</summary>
                {coachBox}
              </details>
            </>
          ) : ready || detail?.review.trim() ? (
            coachBox
          ) : (
            waiting
          )
        ) : null}
        {tab === 'objections' ? ready ? <Objections items={back} onSeek={seek} /> : waiting : null}
        {detail?.job_error ? <p className="fb-rv__note fb-rv__note--bad" role="alert">{detail.job_error}</p> : null}
      </div>

      <aside className="fb-rv__side" aria-label="About this call">
        <GoodToKnow lead={lead ? { id: lead.id, name: lead.name } : null} callId={id} lines={syncLines} data={data} live={live} bridge={bridge} onSeek={seek} />
        {!ready ? (
          <NotYet label="Booking steps">{working ? 'These show once the words are written out.' : detail ? 'There are no words to check yet.' : 'Opening the call…'}</NotYet>
        ) : !kind ? (
          <ScriptCheck name={script.name} steps={script.steps} lines={turns} onSeek={seek} />
        ) : grade ? (
          <BookingSteps grade={grade} onSeek={seek}>
            {script.name && script.steps.length ? <ScriptCheck name={script.name} steps={script.steps} lines={turns} onSeek={seek} /> : null}
          </BookingSteps>
        ) : (
          <NotYet label="Booking steps">There wasn’t enough of a conversation to check.</NotYet>
        )}
        <RouteBlock card={routeCard(lead ?? null, data.appointments, now)} />
        <details className="fb-rv__numbers">
          <summary className="fb-rv__more">Talk time and speed</summary>
          <TalkShare pct={detail?.numbers?.you_talk_share_pct ?? summary.talk_share} />
          <NumberGrid numbers={detail?.numbers ?? null} />
        </details>
        {link?.lead_id ? (
          <SureButton sure="Tap again to unlink" onSure={() => void act(() => api.unlink(id))}>
            This is not {link.lead_name ?? 'them'}
          </SureButton>
        ) : null}
      </aside>
    </>
  );
}

function Working({ summary }: { summary: CallSummary }) {
  const desk = useReview();
  const job = desk.state?.job;
  const mine = job?.call === summary.id;
  return (
    <div className="fb-rv__ledger fb-rv__ledger--empty" role="status">
      <p style={{ margin: 0 }}>
        <b>{summary.status === 'queued' ? 'Waiting to be written out' : 'Writing out the words…'}</b>
        {mine && job ? ` ${Math.round(job.progress * 100)}% done.` : ''}
      </p>
      <p className="fb-muted" style={{ margin: 0 }}>
        {summary.seconds > 1800 ? 'This is a long call, so it takes a while. You can leave this page. ' : 'This takes a few minutes. '}
        The sound is saved and you can play it now.
      </p>
      {mine && job ? <progress className="fb-rv__progress" max={1} value={job.progress} aria-label="Progress writing out the words" /> : null}
    </div>
  );
}

/** Coach notes: shown if there are some; otherwise written by his own AI app from the call's words. */
function Coach({ id, api, text, bridge, onSaved, who, question }: { id: string; api: ReviewApi; text: string; bridge: SheetBridge; onSaved: () => void; who: string; /** What his AI app is asked. */ question: () => string }) {
  const [mode, setMode] = useState<'view' | 'paste'>('view');
  const [draft, setDraft] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const ask = async () => {
    try {
      await bridge.copyText(question());
      await bridge.open('claude');
      setMode('paste');
    } catch (e) {
      setErr(e instanceof ReviewError ? e.message : 'The question could not be copied.');
    }
  };
  if (mode === 'paste')
    return (
      <div className="fb-rv__coach-edit">
        <label className="fb-field-label" htmlFor="rv-coach">
          Paste the coach notes for the call with {who}
        </label>
        <textarea id="rv-coach" className="fb-field" rows={9} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <div className="fb-row">
          <Button onClick={async () => setDraft(await bridge.paste().catch(() => draft))}>Paste</Button>
          <Button variant="primary" disabled={!draft.trim()} onClick={async () => (await api.saveCoach(id, draft), setMode('view'), onSaved())}>
            Save notes
          </Button>
          <Button onClick={() => setMode('view')}>Cancel</Button>
        </div>
      </div>
    );
  return (
    <div className="fb-rv__coach-wrap">
      {text.trim() ? <CoachNotes text={text} /> : <p className="fb-muted fb-rv__none">Not coached yet. Claude does it at night while your PC is on. To do just this one now, copy the question, paste it into your own {ASSISTANT_NAME.claude}, Gemini or ChatGPT, then paste the notes back.</p>}
      <div className="fb-row">
        <Button onClick={ask}>{text.trim() ? 'Write them again with my AI' : 'Write them with my AI'}</Button>
        {text.trim() ? <Button onClick={() => (setDraft(text), setMode('paste'))}>Edit</Button> : null}
      </div>
      {err ? <p className="fb-small" role="alert" style={{ margin: 0, color: 'var(--fb-red-deep)' }}>{err}</p> : null}
    </div>
  );
}

