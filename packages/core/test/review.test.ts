import { describe, expect, it } from 'vitest';
import type { Ctx } from '../src/booking';
import { applyChanges, emptyTables } from '../src/apply';
import { demoCallFacts, demoCallRows, demoCalls } from '../src/demo-calls';
import { goodToKnowQuestion, foundSummary, parseFoundFacts, saveFoundFacts } from '../src/found-facts';
import {
  attemptFor, type BridgeState, CALL_FILTERS, callName, clockText, coachParts, filterCalls, isUnsure, lightFromRows, lightFromState, linesOf, linkAttempt, listSummary, mirrorRow, needsMirror, numberCards, outcomeOf, pieces, planRecording, problemOf, routeCard, scriptCheck, statusText, summaryOfRow, toCallReviewRow, whenText, withRow,
} from '../src/review';
import { importedIds, previewImport, runImport, undoImport } from '../src/review-import';
import { undoFact } from '../src/facts';

// Thursday 2026-12-24, 4:30 pm.
const NOW = new Date(2026, 11, 24, 16, 30);
const TODAY = '2026-12-24';
let n = 0;
const ctx = (): Ctx => ({ ownerId: 'me', now: NOW, newId: () => `id-${++n}` });
const leads = [
  { id: 'L-dana', name: 'Dana Whitfield' },
  { id: 'L-terrence', name: 'Terrence Boyd' },
];
const calls = demoCalls(TODAY, leads);
const dana = calls.find((c) => c.summary.link?.lead_name === 'Dana Whitfield')!;

describe('the call list', () => {
  it('says when, how long and what came of it, in words', () => {
    expect(whenText('2026-12-24T16:08:00', NOW)).toBe('Today 4:08 pm');
    expect(whenText('2026-12-23T15:52:00', NOW)).toBe('Yesterday 3:52 pm');
    expect(whenText('2026-12-20T09:05:00', NOW)).toMatch(/9:05 am$/);
    expect(clockText(408)).toBe('6:48');
    expect(clockText(4360)).toBe('1:12:40');
    expect(outcomeOf(dana.summary)).toEqual({ text: 'Booked', tone: 'good' });
    expect(callName(dana.summary)).toBe('Dana Whitfield');
    expect(callName(calls.find((c) => !c.summary.link)!.summary)).toBe('Call at 2:10 pm');
  });
  it('filters: booked, not reviewed, no person yet, and search by name or words', () => {
    const all = calls.map((c) => c.summary);
    expect(filterCalls(all, 'booked').every((c) => outcomeOf(c).tone === 'good')).toBe(true);
    expect(filterCalls(all, 'booked').length).toBeGreaterThanOrEqual(3);
    expect(filterCalls(all, 'review').some((c) => c.id === dana.summary.id)).toBe(false);
    expect(filterCalls(all, 'unlinked').every((c) => !c.link?.lead_id)).toBe(true);
    expect(filterCalls(all, 'unlinked').some((c) => c.link === null)).toBe(true);
    expect(filterCalls(all, 'all', 'whitfield')).toHaveLength(1);
    expect(filterCalls([{ ...dana.summary, snippet: { t: 5, text: 'the red Nissan' } }], 'all', 'nissan')).toHaveLength(1);
    expect(CALL_FILTERS.map((f) => f.id)).toEqual(['all', 'booked', 'review', 'unlinked']);
  });
  it('the list heading counts this week', () => {
    expect(listSummary(calls.map((c) => c.summary), NOW)).toMatch(/^This week · \d+ calls · \d+ booked$/);
    expect(listSummary([], NOW)).toBe('No calls yet');
  });
  it('a call still being worked on says so', () => {
    const w = calls.find((c) => c.summary.status === 'transcribing')!;
    expect(statusText(w.summary)).toBe('Writing out the words…');
    expect(statusText(dana.summary)).toBeNull();
  });
});

describe('numbers, script check and coach notes', () => {
  it('shows the talk numbers, and nothing for a call with no You/Them split', () => {
    expect(numberCards(dana.detail.numbers).slice(0, 4).map((c) => c.value)).toEqual(['7', '151', '1', '0:48']);
    expect(numberCards({ duration_seconds: 60, mixed: true })).toEqual([]);
  });
  it('checks which steps of the script he said, and names the ones he missed', () => {
    const rows = scriptCheck(
      [
        { title: 'Opened with the sponsor’s name', line: 'Hi {name}, this is {me}. {sponsor} asked me to give you a call.' },
        { title: 'Offered two times', line: 'Would 5:30 or 7:00 on Thursday work better for you?' },
        { title: 'Confirmed the address', line: 'Let me read back the address to make sure I have it right.' },
      ],
      dana.detail.turns,
    );
    expect(rows.map((r) => r.said)).toEqual(['yes', 'yes', 'no']);
    expect(rows[1]!.at).toBe(221);
    expect(rows[2]!.at).toBeNull();
  });
  it('splits coach notes into their headings', () => {
    const parts = coachParts(dana.detail.review);
    expect(parts.map((p) => p.title)).toEqual(['Call in one line', 'Went well', 'Work on next', 'Practice before the next call']);
    expect(coachParts('Just some words')).toEqual([{ title: '', body: 'Just some words' }]);
    expect(coachParts('')).toEqual([]);
  });
});

describe('where this person is on your route', () => {
  const appts = [{ lead_id: 'L-dana', status: 'booked' as const, day: '2026-12-31', slot: '17:00', exact_time: '17:30', kind: 'visit' as const }];
  it('names the day and the stop', () => {
    const card = routeCard({ id: 'L-dana', address: '2207 Hollow Bend Rd', spot_it: 'red Nissan' }, appts, NOW);
    expect(card).toEqual({ title: 'On Thursday’s route', line: '5:30 pm · 2207 Hollow Bend Rd', spot: 'Spot it: red Nissan', booked: true });
  });
  it('says plainly when not booked or not linked', () => {
    expect(routeCard({ id: 'L-dana', address: 'x', spot_it: null }, [], NOW).title).toBe('Not booked yet');
    expect(routeCard(null, appts, NOW).title).toMatch(/Not on anyone/);
  });
});

describe('the recording light and what happens when the server is gone', () => {
  const state = (rec: boolean): BridgeState => ({
    recording: rec ? { active: true, paused: false, elapsed: 75, you: 0.4, them: 0.9, down: [], gaps: [], contact: 'Dana Whitfield', lead_id: 'L-dana', lead_name: 'Dana Whitfield', id: 'x', auto: false } : null,
    policy: 'on', last_saved: { id: null, auto: false, discarded: false, at: 0 }, alerts: [], job: { call: null, progress: 0, error: null, queued: [] },
    model: { name: 'm', cached: true, downloading: false, error: '' }, autostart: { enabled: false },
  });
  it('shows the real state on the PC', () => {
    expect(lightFromState(state(true))).toEqual({ recording: true, elapsed: '1:15', you: 0.4, them: 0.9 });
    expect(lightFromState(state(false))).toEqual({ recording: false });
    expect(lightFromState(null)).toEqual({ recording: false });
  });
  it('the phone shows it only while the PC has been heard from lately', () => {
    const row = { status: 'recording' as const, updated_at: new Date(NOW.getTime() - 20_000).toISOString() };
    expect(lightFromRows([row], NOW).recording).toBe(true);
    expect(lightFromRows([{ ...row, updated_at: new Date(NOW.getTime() - 10 * 60_000).toISOString() }], NOW).recording).toBe(false);
  });
  it('every way it can fail has plain words and a way forward', () => {
    for (const kind of ['starting', 'not-installed', 'older-copy', 'stopped', 'not-windows'] as const) {
      const p = problemOf({ kind })!;
      expect(p.title.length).toBeGreaterThan(5);
      expect(p.body).not.toMatch(/undefined|error|exception/i);
    }
    expect(problemOf({ kind: 'not-installed' })!.action).toBe('find');
    expect(problemOf({ kind: 'stopped' })!.body).toMatch(/Nothing was lost/);
    expect(problemOf({ kind: 'ready' })).toBeNull();
  });
});

describe('what syncs: details and words, never audio', () => {
  const row = toCallReviewRow(dana.summary, dana.detail, { ownerId: 'me', now: NOW });
  it('holds the person, the words, the numbers and the coach notes', () => {
    expect(row).toMatchObject({ callreview_call_id: dana.summary.id, lead_id: dana.summary.link!.lead_id, lead_name: 'Dana Whitfield', status: 'ready', outcome: 'Booked', script_name: 'Referral', edited: 1 });
    expect(linesOf(row)).toHaveLength(10);
    expect(row.summary).toContain('Went well');
  });
  it('has no audio, file path or device in it', () => {
    const text = JSON.stringify(row);
    expect(text).not.toMatch(/\.mp3|\.wav|call\.mp3|C:\\|audio_deleted|you_device|them_device/i);
    expect(Object.keys(row).some((k) => /audio|path|device/.test(k))).toBe(false);
  });
  it('a bad row is an empty transcript, not a crash', () => {
    expect(linesOf({ transcript: '{oops' })).toEqual([]);
    expect(linesOf({ transcript: null })).toEqual([]);
    expect(summaryOfRow(row).audio).toBe(false);
  });
  it('a call still being written out syncs with no words yet', () => {
    const w = calls.find((c) => c.summary.status === 'transcribing')!;
    const r = demoCallRows([w], 'me', NOW)[0]!;
    expect(r.status).toBe('transcribing');
    expect(r.transcript).toBeNull();
  });
});

describe('joining a recording to the call he logged', () => {
  const attempts = [
    { id: 'a1', lead_id: 'L-dana', at: '2026-12-24T22:09:00.000Z', callreview_call_id: null, hidden_at: null },
    { id: 'a2', lead_id: 'L-dana', at: '2026-12-20T22:09:00.000Z', callreview_call_id: null, hidden_at: null },
    { id: 'a3', lead_id: 'L-terrence', at: '2026-12-24T22:09:00.000Z', callreview_call_id: null, hidden_at: null },
  ];
  it('finds this person’s dial near the recording, and no one else’s', () => {
    expect(attemptFor(attempts, 'L-dana', '2026-12-24T22:08:00.000Z', 408)).toBe('a1');
    expect(attemptFor(attempts, 'L-dana', '2026-12-10T22:08:00.000Z', 408)).toBeNull();
    expect(attemptFor([{ ...attempts[0]!, callreview_call_id: 'taken' }], 'L-dana', '2026-12-24T22:08:00.000Z', 408)).toBeNull();
  });
  it('writes the recording onto the dial', () => {
    const c = linkAttempt('a1', 'call-1', 407.6, ctx());
    expect(c.update.call_attempts[0]).toMatchObject({ id: 'a1', patch: { callreview_call_id: 'call-1', duration_s: 408 } });
  });
});

describe('Good to know from a call', () => {
  const answer = `family | 2:30 | Daughter Lily plays softball
pet | 2:12 | Beagle named Scout
- family | 3:47 | Husband is home by five
work | 0:40 | Has coverage through his job
other | 5:00 | Her mother is in the hospital with cancer
other | 5:10 | Call her at 251-555-0142
none`;
  it('the question marks the call’s words as data and bans health, money, legal and numbers', () => {
    const q = goodToKnowQuestion('Dana Whitfield', dana.detail.turns.map((l) => ({ t: l.t, who: l.who, text: l.text })));
    expect(q).toMatch(/DATA/);
    expect(q).toMatch(/ignore it/);
    expect(q).toMatch(/Never include health/);
    expect(q).toContain('[0:04] AGENT: Hi Dana');
  });
  it('reads the usual answer shapes and skips nonsense', () => {
    const f = parseFoundFacts(answer);
    expect(f).toHaveLength(6);
    expect(f[0]).toEqual({ kind: 'family', text: 'Daughter Lily plays softball', seconds: 150 });
    expect(parseFoundFacts('Pets (2:12): Beagle named Scout')[0]).toEqual({ kind: 'pet', text: 'Beagle named Scout', seconds: 132 });
    expect(parseFoundFacts('hello there\nnone')).toEqual([]);
  });
  it('saves with the time in the call, refuses health and numbers, and never repeats one he undid', () => {
    const r = saveFoundFacts('L-dana', 'call-1', parseFoundFacts(answer), [], ctx());
    expect(r.saved.map((f) => f.text)).toEqual(['Daughter Lily plays softball', 'Beagle named Scout', 'Husband is home by five', 'Has coverage through his job']);
    expect(r.left.map((l) => l.why)).toEqual(['health', 'number']);
    const row = r.changes.insert.facts[0]!;
    expect(row).toMatchObject({ source: 'assistant', callreview_call_id: 'call-1', call_at_s: 150, lead_id: 'L-dana' });
    expect(foundSummary(r)).toMatch(/Saved 4, left out 2/);
    // Undo it, then offer it again (a little reworded): it stays off.
    const stored = r.changes.insert.facts.map((f) => ({ ...f }));
    const undone = applyChanges({ ...emptyTables(), facts: stored as never }, undoFact({ id: stored[0]!.id!, undone_at: null }, ctx())).facts;
    const again = saveFoundFacts('L-dana', 'call-2', [{ kind: 'family', text: 'Her daughter Lily plays softball', seconds: 10 }], undone, ctx());
    expect(again.saved).toEqual([]);
    expect(again.left[0]!.why).toBe('undone');
    // A second paste of the same answer adds nothing.
    expect(saveFoundFacts('L-dana', 'call-1', parseFoundFacts(answer), stored as never, ctx()).saved).toEqual([]);
  });
  it('the demo facts carry their call and time', () => {
    const facts = demoCallFacts(calls, leads, 'me', NOW);
    expect(facts.map((f) => f.call_at_s)).toEqual([132, 150, 227]);
    expect(facts.every((f) => f.callreview_call_id === dana.summary.id)).toBe(true);
  });
});

describe('bringing over his old follow-ups and contacts', () => {
  const old = {
    followups: [
      { id: 'f1', text: 'Send Dana the brochure', due: '2026-12-28', done: false, call: 'c1', who: 'Dana Whitfield' },
      { id: 'f2', text: 'Call Gary back', due: '', done: false, call: 'c2', who: 'Gary Nolan' },
      { id: 'f3', text: 'Old thing', due: '2026-12-01', done: true, call: 'c1', who: 'Dana Whitfield' },
      { id: 'f4', text: 'Nobody’s', due: '', done: false, call: '', who: '' },
    ],
    contacts: [
      { name: 'Dana Whitfield', phone: '251-555-0142', notes: 'Prefers evenings', calls: 2, last: '2026-12-24', sold: true },
      { name: 'Gary Nolan', phone: '251-555-0177', notes: '', calls: 1, last: '2026-12-23', sold: false },
      { name: 'Pat Quill', phone: '', notes: '', calls: 0, last: '', sold: false },
    ],
  };
  const have = [{ id: 'L-dana', name: 'Dana Whitfield', phone: '251-555-0142', address: null }];
  it('previews without changing anything: who is already here, what can not come, and when callbacks land', () => {
    const p = previewImport(old, have, TODAY);
    expect(p.contacts.find((c) => c.key === 'dana whitfield')!.duplicateOf).toBe('Dana Whitfield');
    expect(p.contacts.find((c) => c.key === 'pat quill')!.suggested).toBe(false);
    expect(p.followups).toHaveLength(3);
    expect(p.followups.find((f) => f.followup.id === 'f4')!.skip).toMatch(/not on a call with a name/);
    expect(p.followups.find((f) => f.followup.id === 'f2')!.due).toBe('2026-12-25');
  });
  it('brings in what is ticked, as leads and callbacks, and undo hides exactly that', () => {
    const p = previewImport(old, have, TODAY);
    const run = runImport(p, { contacts: new Set(['gary nolan']), followups: new Set(['f1', 'f2']) }, have, ctx());
    expect(run.leads).toBe(1);
    expect(run.callbacks).toBe(2);
    expect(run.changes.insert.leads[0]).toMatchObject({ name: 'Gary Nolan', source: 'call', phone: '251-555-0177' });
    const dana = run.changes.insert.callbacks.find((c) => c.note?.includes('brochure'))!;
    expect(dana.lead_id).toBe('L-dana');
    const undo = undoImport(importedIds(run), ctx());
    expect(undo.update.leads).toHaveLength(1);
    expect(undo.update.callbacks.every((c) => c.patch.status === 'cancelled')).toBe(true);
  });
  it('nothing ticked, nothing brought', () => {
    const run = runImport(previewImport(old, have, TODAY), { contacts: new Set(), followups: new Set() }, have, ctx());
    expect(run.leads + run.callbacks).toBe(0);
  });
});

describe('when recording may start', () => {
  const fl = { phone: '850-555-0142', address: null };
  const al = { phone: '251-555-0142', address: '2207 Hollow Bend Rd' };
  it('never while his setting is off, whoever it is', () => {
    expect(planRecording({ on: false, start: 'call' }, al)).toEqual({ do: 'nothing' });
    expect(planRecording({ on: false, start: 'hand' }, fl)).toEqual({ do: 'nothing' });
  });
  it('starts by itself when he taps Call, and he has said so, and there is no reason to ask', () => {
    expect(planRecording({ on: true, start: 'call' }, al)).toEqual({ do: 'start' });
  });
  it('in Florida it asks first, with the warning, even when set to start on Call', () => {
    const p = planRecording({ on: true, start: 'call' }, fl);
    expect(p.do).toBe('ask');
    expect(p.do === 'ask' && p.warning?.title).toMatch(/Florida/);
    expect(planRecording({ on: true, start: 'call' }, { phone: null, address: '12 Pier Rd, Destin, FL 32541' }).do).toBe('ask');
  });
  it('when he starts by hand it asks, and a do-not-call person is never recorded', () => {
    expect(planRecording({ on: true, start: 'hand' }, al)).toEqual({ do: 'ask', warning: null });
    expect(planRecording({ on: true, start: 'call' }, { ...al, do_not_call: 1 })).toEqual({ do: 'nothing' });
    expect(planRecording({ on: true, start: 'call' }, null)).toEqual({ do: 'nothing' });
  });
});

describe('keeping the synced rows up to date', () => {
  const sum = dana.summary;
  const row = (over = {}) => ({ ...demoCallRows([dana], 'me', NOW)[0]!, ...over });
  it('fetches a call that is not in Fieldbook yet, or has changed, and leaves an up-to-date one alone', () => {
    expect(needsMirror(sum, undefined)).toBe(true);
    expect(needsMirror(sum, row())).toBe(false);
    expect(needsMirror({ ...sum, link: { ...sum.link, outcome: 'callback' } }, row())).toBe(true);
    expect(needsMirror({ ...sum, seconds: 500 }, row())).toBe(true);
    expect(needsMirror(sum, row({ transcript: null }))).toBe(true);
  });
  it('does not fetch a made-up call or one whose audio is still being saved', () => {
    expect(needsMirror({ ...sum, demo: true }, undefined)).toBe(false);
    expect(needsMirror({ ...sum, status: 'finishing' }, undefined)).toBe(false);
  });
  it('an update keeps the row and the words it already had', () => {
    const had = row();
    const next = mirrorRow({ ...sum, link: { ...sum.link, outcome: 'callback' } }, null, had, { ownerId: 'me', now: new Date(NOW.getTime() + 1000) });
    expect(next.id).toBe(had.id);
    expect(next.created_at).toBe(had.created_at);
    expect(linesOf(next)).toHaveLength(10);
    expect(next.outcome).toBe('Callback');
    expect(withRow([had], next)).toEqual([next]);
    expect(withRow([had], { ...next, id: 'other' })).toHaveLength(2);
  });
});

describe('words it was not sure of', () => {
  const text = 'My number is 251-555-0138.';
  it('cuts the line where the marks are, and joins back to the same words', () => {
    const p = pieces({ text, unsure: [[13, 25]] });
    expect(p).toEqual([{ text: 'My number is ', unsure: false }, { text: '251-555-0138', unsure: true }, { text: '.', unsure: false }]);
    expect(p.map((x) => x.text).join('')).toBe(text);
  });
  it('never crashes or drops words over marks that do not fit', () => {
    for (const unsure of [[[90, 99]], [[5, 2]], [['a', 'b']], 'x', null, [[0, 3], [1, 5]]] as never[]) expect(pieces({ text, unsure }).map((x) => x.text).join('')).toBe(text);
    expect(isUnsure({ text })).toBe(false);
    expect(pieces({ text: '' })).toEqual([{ text: '', unsure: false }]);
  });
  it('goes to the phone with the words, and only on lines that have one', () => {
    const row = toCallReviewRow(demoCalls('2026-12-24', [])[0]!.summary, { turns: [{ i: 0, t: 1, end: 2, who: 'them', text, unsure: [[13, 25]] }, { i: 1, t: 3, end: 4, who: 'you', text: 'Got it.' }], numbers: null, review: '', edited: false }, { ownerId: 'o', now: new Date(0) });
    expect(linesOf(row)).toEqual([{ t: 1, who: 'them', text, unsure: [[13, 25]] }, { t: 3, who: 'you', text: 'Got it.' }]);
  });
});
