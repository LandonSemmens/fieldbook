/** Coaching calls from Claude Code on the PC: what it is asked, what is kept, and that the online tools don't offer it. */
import type { Coaching } from '@fieldbook/core/coaching';
import { demoCallRows, demoCalls } from '@fieldbook/core/demo-calls';
import { buildSeed } from '@fieldbook/core/seed';
import { expect, it } from 'vitest';
import { type LocalSource, localStore } from '../src/store';
import { LOCAL_TOOLS, runTool, TOOLS } from '../src/tools';

const DAY = '2027-01-12';
const now = new Date(`${DAY}T21:30:00`);
const data = buildSeed(DAY) as ReturnType<typeof buildSeed>;
Object.assign(data, { call_reviews: demoCallRows(demoCalls(DAY, data.leads), data.ownerId, now) });
const kept: { id: string; coaching: Coaching; notes: string }[] = [];
const source: LocalSource = { ownerId: data.ownerId, assistant: 'claude_code', now: () => now, data: () => data, commit: () => {}, saveCoaching: async (id, coaching, notes) => (kept.push({ id, coaching, notes }), { keptHis: false }) };
const run = async (tool: string, args: object, s = source) => {
  const r = await runTool(localStore(s), tool, args);
  return { error: Boolean(r.isError), text: r.content.map((c) => ('text' in c ? c.text : '')).join('\n') };
};
const terrence = data.call_reviews.find((r) => r.lead_name === 'Terrence Boyd')!.callreview_call_id;

it('lists only real calls with no coaching, with how to do it', async () => {
  const { text } = await run('get_calls', { needs_coaching: true });
  expect(text).toContain('Terrence Boyd');
  expect(text).toContain('Pick only one thing to fix');
  for (const n of ['Keisha Monroe', 'Dana Whitfield']) expect(text).not.toContain(n);
  const one = await run('get_calls', { call_id: terrence });
  expect(one.text).toContain('two_times');
  expect(one.text).toContain('Tue, Jan 12');
});

it('saves what it found, and refuses health', async () => {
  const good = { call_id: terrence, recap: 'Terrence is at work. Call him Wednesday at noon.', outcome: 'callback', agreed: { kind: 'callback', day: '2027-01-13', time: '12:00', seconds: 18, quote: 'Noon works.' }, steps: [{ id: 'who', done: 'yes', seconds: 3 }], pushbacks: [{ kind: 'badtime', seconds: 8, they_said: 'I’m at work.', he_said: 'Sure. Wednesday around noon?', still_booked: false, reusable_line: 'Sure.' }] };
  expect(await run('save_coaching', good)).toMatchObject({ error: false });
  expect(kept[0]).toMatchObject({ id: terrence, coaching: { outcome: 'callback', agreed: { day: '2027-01-13', time: '12:00' }, steps: [{ id: 'who', said: 'yes', at: 3 }] } });
  expect(kept[0]!.coaching.pushbacks[0]!.line).toBeUndefined();
  expect(kept[0]!.notes).toContain('Call him Wednesday at noon');
  const bad = await run('save_coaching', { ...good, recap: 'He just had surgery.' });
  expect(bad).toMatchObject({ error: true });
  expect(bad.text).toContain('recap');
  expect(await run('save_coaching', { call_id: terrence })).toMatchObject({ error: true });
  expect(await run('save_coaching', { call_id: 'nope', recap: 'x' })).toMatchObject({ error: true });
  expect(kept).toHaveLength(1);
});

it('is not offered online, and says so if it is asked anyway', async () => {
  expect(TOOLS.map((t) => t.name)).not.toContain('save_coaching');
  expect(LOCAL_TOOLS.map((t) => t.name)).toEqual(['save_coaching']);
  const { saveCoaching: _, ...online } = source;
  const r = await run('save_coaching', { call_id: terrence, recap: 'x' }, online);
  expect(r).toMatchObject({ error: true });
  expect(r.text).toContain('on the PC');
});
