/** The made-up Call Review the app shows in a plain browser, and the one the Windows app is tested against. */
import { buildSeed } from '@fieldbook/core/seed';
import { describe, expect, it } from 'vitest';
import { demoReviewApi, ReviewError } from '../src/review/api';

const TODAY = '2027-01-11';
const leads = buildSeed(TODAY).leads;
const make = (o = {}) => demoReviewApi(TODAY, leads, o);
const named = async (api: ReturnType<typeof make>, who: string) => (await api.calls()).find((c) => c.link?.lead_name === who)!;

describe('the made-up Call Review', () => {
  it('lists calls, and a call opens with its words', async () => {
    const api = make();
    const calls = await api.calls();
    expect(calls.length).toBeGreaterThanOrEqual(8);
    const dana = await named(api, 'Dana Whitfield');
    const d = await api.detail(dana.id);
    expect(d.turns.length).toBeGreaterThan(5);
    expect((await api.waveform(dana.id)).you.length).toBeGreaterThan(10);
  });

  it('a fix keeps the original, and Restore puts every word back', async () => {
    const api = make();
    const id = (await named(api, 'Dana Whitfield')).id;
    const first = (await api.detail(id)).turns[0]!;
    await api.edit(id, first.i, { text: 'Hello, this is Riley.' });
    const fixed = (await api.detail(id)).turns[0]!;
    expect(fixed).toMatchObject({ text: 'Hello, this is Riley.', edited: true, was: first.text });
    await api.edit(id, first.i, { delete: true });
    expect((await api.detail(id)).turns.some((t) => t.i === first.i)).toBe(false);
    await api.restoreOriginal(id);
    const back = await api.detail(id);
    expect(back.turns[0]!.text).toBe(first.text);
    expect(back.edited).toBe(false);
  });

  it('marking a moment and removing it', async () => {
    const api = make();
    const id = (await named(api, 'Dana Whitfield')).id;
    const before = (await api.detail(id)).highlights.length;
    await api.addHighlight(id, { t: 12, text: 'Named her brother first', kind: 'good' });
    const d = await api.detail(id);
    expect(d.highlights).toHaveLength(before + 1);
    await api.removeHighlight(id, d.highlights.at(-1)!.id);
    expect((await api.detail(id)).highlights).toHaveLength(before);
  });

  it('linking a call to a person and taking it off again', async () => {
    const api = make();
    const call = (await api.calls()).find((c) => !c.link?.lead_id)!;
    await api.link(call.id, { lead_id: leads[0]!.id, lead_name: leads[0]!.name });
    expect((await api.detail(call.id)).link?.lead_id).toBe(leads[0]!.id);
    await api.unlink(call.id);
    expect((await api.detail(call.id)).link).toBeNull();
  });

  it('never records when Fieldbook says it is off, and records when on', async () => {
    const api = make();
    await api.setPolicy('off');
    await expect(api.startRecording({ lead_name: 'Dana Whitfield' })).rejects.toBeInstanceOf(ReviewError);
    expect((await api.snapshot()).state?.recording).toBeNull();
    await api.setPolicy('on');
    await api.startRecording({ lead_name: 'Dana Whitfield' });
    expect((await api.snapshot()).state?.recording).toMatchObject({ active: true, lead_name: 'Dana Whitfield' });
    await api.pauseRecording(true);
    expect((await api.snapshot()).state?.recording?.paused).toBe(true);
    await api.stopRecording();
    expect((await api.snapshot()).state?.recording).toBeNull();
  });

  it('a server that is not there answers plainly, and starting it brings it back', async () => {
    const api = make({ link: 'stopped' });
    expect((await api.snapshot()).link.kind).toBe('stopped');
    expect((await api.snapshot()).state).toBeNull();
    await expect(api.calls()).rejects.toBeInstanceOf(ReviewError);
    expect((await api.ensure()).link.kind).toBe('ready');
    expect((await api.calls()).length).toBeGreaterThan(0);
  });

  it('can start empty, or already recording', async () => {
    expect(await make({ empty: true }).calls()).toEqual([]);
    expect((await make({ recording: true }).snapshot()).state?.recording?.active).toBe(true);
  });

  it('the import preview is only a preview: it lists follow-ups and contacts and changes nothing', async () => {
    const api = make();
    const before = (await api.calls()).length;
    const p = await api.importPreview();
    expect(p.followups.length).toBeGreaterThan(0);
    expect(p.contacts.length).toBeGreaterThan(0);
    expect((await api.calls()).length).toBe(before);
  });
});
