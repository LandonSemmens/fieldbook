/**
 * Coaching a recorded call. Only on the PC that holds the recording (LOCAL_TOOLS in tools.ts): the online connector
 * doesn't offer it. Claude reads the words with get_calls, then sends what it found here in one go.
 */
import { cleanCoaching, coachingNotes, coachingOf, healthIn, SKILL_IDS } from '@fieldbook/core/coaching';
import { RuleError } from '@fieldbook/core/booking';
import { waitingForCoaching } from '@fieldbook/core/call-insights';
import { bookingKind, stepsFor } from '@fieldbook/core/grade';
import { REBUTTAL_KINDS, USUAL } from '@fieldbook/core/rebuttals';
import type { CallReview } from '@fieldbook/core/schema';
import { typesOf } from '@fieldbook/core/scripts';
import { z } from 'zod';
import { type Call, Refused, type ToolResult } from './call';

const seconds = z.number().min(0).describe('Seconds into the call, from the transcript.');
const moment = z.object({
  seconds,
  end_seconds: z.number().min(0).optional().describe('Where to stop playing. 5 to 30 seconds is right.'),
  quote: z.string().max(300).describe('The exact words from the transcript.'),
  why: z.string().max(300).describe('One short, plain sentence.'),
  better_line: z.string().max(300).optional().describe('For the worst moment: what he could say instead, in his own way of talking.'),
  weight: z.number().int().min(1).max(3).optional().describe('How much it mattered to the call. 3 is most.'),
});

export const coachingInput = z.object({
  call_id: z.string().max(100),
  nobody_to_coach: z.boolean().optional().describe('True for a voicemail, a phone menu, a wrong number or a call with no real talk. Leave the rest out then.'),
  recap: z.string().max(300).optional().describe('One or two plain sentences he can read before he knocks: who, what was settled, what matters to them.'),
  outcome: z.enum(['booked', 'callback', 'no', 'unclear']).optional().describe('What really happened on the call. booked: they agreed on a day and a time.'),
  fix: z.object({ skill: z.enum(SKILL_IDS as [string, ...string[]]), what: z.string().max(300), better_line: z.string().max(300).optional() }).optional().describe('The ONE thing to work on next. Leave it out if there is nothing.'),
  best: moment.optional(),
  worst: moment.optional(),
  steps: z.array(z.object({ id: z.string().max(30), done: z.enum(['yes', 'partly', 'no']), seconds: z.number().min(0).optional() })).max(30).optional().describe('One for each step in stepsToCheck from get_calls. Go by what was meant, not by exact words.'),
  agreed: z
    .object({ kind: z.enum(['visit', 'virtual', 'callback']), day: z.string().describe('YYYY-MM-DD, worked out from the day of the call.'), time: z.string().optional().describe('24-hour HH:MM. A visit needs one.'), seconds, quote: z.string().max(300) })
    .optional()
    .describe('What both of them settled on. Leave it out when nothing was.'),
  sheet: z
    .object({ address: z.string().max(160).optional(), car: z.string().max(80).optional().describe('Like "white Ford truck".'), dogs: z.string().max(80).optional().describe('Like "2 dogs, friendly".'), spouse: z.string().max(80).optional().describe('Their name, and when they are home if it was said.') })
    .optional()
    .describe('Only what the client said on this call. Never a guess.'),
  pushbacks: z
    .array(
      z.object({
        kind: z.enum(REBUTTAL_KINDS).describe(REBUTTAL_KINDS.map((k) => `${k}: ${USUAL[k].label}`).join('. ')),
        seconds,
        they_said: z.string().max(300),
        he_said: z.string().max(400).optional().describe('His answer. Leave it out if he gave none.'),
        he_said_seconds: z.number().min(0).optional(),
        still_booked: z.boolean().describe('True only if he answered it and they still set a visit.'),
        reusable_line: z.string().max(300).optional().describe('Only when still_booked: his answer as one or two clean sentences he can say to anyone. No names, days or times: use {day}, {time1}, {time2} or {first} for those.'),
      }),
    )
    .max(12)
    .optional(),
  promises: z.array(z.string().max(160)).max(6).optional().describe('What either of them said they would do.'),
  watch_out: z.string().max(300).optional().describe('Anything he said that could be an overpromise.'),
});

/** How to do it, sent with the list of calls that need it, so a short ask is enough. */
export const HOW_TO_COACH = `For each call below: read its words with get_calls and the call_id, then send one save_coaching. If a person_id is there and the client mentioned family, pets, work, hobbies or dates, also send save_facts.
You are coaching a life insurance agent. His calls book a visit. They never sell on the phone, so don't mark him down for not giving a price. Be specific, honest and kind, and use short plain words. Tie every point to a line that is really in the transcript. It is automatic, so if a line looks misheard, don't criticize it. Pick only one thing to fix. Never put anything about health in any field, and no phone, card or ID numbers. If nobody really talked, send nobody_to_coach. Don't book, change or cancel anything: he does that himself. Go one call at a time until the list is empty.`;

export const kindOfCall = async (call: Call, row: Pick<CallReview, 'lead_id' | 'script_name'>) => {
  const [scripts, leads] = await Promise.all([row.script_name ? call.read('scripts', { is: { name: row.script_name } }) : [], row.lead_id ? call.read('leads', { is: { id: row.lead_id } }) : []]);
  return bookingKind(scripts[0] ? typesOf(scripts[0]) : null, leads[0]?.lead_type);
};
export const stepsToCheck = (kind: Awaited<ReturnType<typeof kindOfCall>>) => (kind ? stepsFor(kind).map((s) => ({ id: s.id, step: s.label, onlyIfBooked: s.onlyWhenBooked || undefined })) : undefined);

export const needCoaching = (rows: readonly CallReview[], now: Date) => waitingForCoaching(rows, now);

export async function saveCoaching(call: Call, a: z.infer<typeof coachingInput>): Promise<ToolResult> {
  if (!call.store.saveCoaching) throw new RuleError('Coaching is saved on the PC that recorded the call. Use the Fieldbook tools in Claude Code there.');
  const [row] = await call.read('call_reviews', { is: { callreview_call_id: a.call_id } });
  if (!row) throw new RuleError('There is no recorded call with that id. Look it up with get_calls first.');
  if (!a.nobody_to_coach && !a.recap?.trim()) throw new RuleError('Write the recap, or send nobody_to_coach.');
  const m = (x: z.infer<typeof moment> | undefined) => x && { t: x.seconds, end: x.end_seconds, quote: x.quote, why: x.why, say: x.better_line, weight: x.weight };
  const c = cleanCoaching(
    {
      junk: a.nobody_to_coach,
      recap: a.recap,
      outcome: a.outcome,
      fix: a.fix && { skill: a.fix.skill, what: a.fix.what, say: a.fix.better_line },
      best: m(a.best),
      worst: m(a.worst),
      steps: a.steps?.map((s) => ({ id: s.id, said: s.done, at: s.seconds ?? null })),
      agreed: a.agreed && { ...a.agreed, t: a.agreed.seconds },
      sheet: a.sheet,
      pushbacks: a.pushbacks?.map((p) => ({ kind: p.kind, t: p.seconds, said: p.they_said, reply: p.he_said ? { t: p.he_said_seconds ?? p.seconds, text: p.he_said } : null, won: p.still_booked, line: p.still_booked ? p.reusable_line : undefined })),
      promises: a.promises,
      watchOut: a.watch_out,
    },
    row.started_at.slice(0, 10),
  )!;
  const health = healthIn(c);
  if (health.length) throw new Refused(`Health details are never saved in Fieldbook. Nothing was saved. Take it out of: ${health.join(', ')}. Then send it again.`, 'Didn’t save something about health from a recorded call');
  const dropped = a.agreed && !c.agreed ? ' What was agreed was left out: the day has to be on or after the call, and a visit needs a time.' : '';
  const again = Boolean(coachingOf(row));
  const { keptHis } = await call.store.saveCoaching(a.call_id, c, coachingNotes(c));
  return { say: `${c.junk ? 'Marked: nobody to coach on this call.' : again ? 'Saved over the last coaching for this call.' : 'Saved the coaching for this call.'}${keptHis && !c.junk ? ' His own notes on it were kept as they are.' : ''}${dropped}` };
}
