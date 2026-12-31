/**
 * What he signed, and the message for the group, written as he taps. Each tap
 * is saved with the sale right away, so nothing is lost if the phone dies.
 */
import type { Ctx, SaleInput } from '@fieldbook/core/booking';
import { buildMessage, formatBb, type MessageInput, templateFor } from '@fieldbook/core/messages';
import { editSale } from '@fieldbook/core/sales';
import type { Appointment, MessageTemplate, Sale, VisitOutcome } from '@fieldbook/core/schema';
import type { Settings } from '@fieldbook/core/settings';
import { type Schedule, slotForAnyTime } from '@fieldbook/core/slots';
import { useState } from 'react';
import { Button } from '../components/Button';
import { useSchedule, useSettings } from '../settings';
import { DraftDate } from './DraftDate';
import { type Counts, MessageBox, SaleCounts } from './SalePieces';
import type { StopWork } from './useStopWork';

/**
 * What every message about this stop starts from: its slot, virtual, and his short words.
 * Closed leaves out the slot and virt: he took them off that message (2026-12-21).
 */
export function messageFor(outcome: VisitOutcome, a: Pick<Appointment, 'day' | 'slot' | 'exact_time' | 'kind'>, settings: Settings, schedule: Schedule, ottn: boolean): MessageInput {
  const closed = outcome === 'closed';
  const key = closed ? null : a.slot ?? (a.exact_time ? slotForAnyTime(a.day, a.exact_time, schedule).key : null);
  return { outcome, slot: key ? { day: a.day, key } : null, schedule, virtual: !closed && a.kind === 'virtual', ottn, words: { virt: settings.messages.virtWord, ottn: settings.messages.ottnWord } };
}

const OUTCOME = { new: 'closed', cod: 'cod_signed', opai: 'opai_signed' } as const;

/** ottn: on to begin with when he picks each time, settled when Settings says always or never. */
export function useOttn(start = true) {
  const { settings } = useSettings();
  const [pick, setPick] = useState(start);
  const mode = settings.messages.ottn;
  return { ottn: mode === 'ask' ? pick : mode === 'always', asks: mode === 'ask', word: settings.messages.ottnWord, setPick };
}

export function OttnButton({ on, word, onChange }: { on: boolean; word: string; onChange: (on: boolean) => void }) {
  return (
    <Button variant={on ? 'primary' : 'secondary'} aria-pressed={on} onClick={() => onChange(!on)}>
      {word}
    </Button>
  );
}

export function SaleEditor({ sale, appointment, templates, work, ctx, draftReady }: { draftReady: boolean; sale: Sale; appointment: Appointment; templates: readonly MessageTemplate[]; work: StopWork; ctx: () => Ctx }) {
  const { settings } = useSettings();
  const schedule = useSchedule();
  const kind = sale.kind as keyof typeof OUTCOME;
  const outcome = OUTCOME[kind];
  const { ottn, asks, word, setPick } = useOttn(sale.message === null || sale.message.split('\n').includes(settings.messages.ottnWord));
  const [bb, setBb] = useState(() => formatBb(sale.bb));

  const write = (v: Counts & { paper: boolean; bb: number | null }, on = ottn) => buildMessage({ ...messageFor(outcome, appointment, settings, schedule, on), ...v }, templateFor(outcome, templates));
  const now = { adp: sale.adp, dc: sale.dc, wk: sale.wk, refs: sale.refs, paper: Boolean(sale.paper), bb: sale.bb };
  const written = write(now);
  const text = sale.message ?? written;

  const put = (patch: Partial<typeof now>, on = ottn) => {
    const next = { ...now, ...patch };
    work.save(null, () => editSale(sale, { ...patch, message: write(next, on) } satisfies SaleInput, ctx()));
  };
  const typeBb = (typed: string) => {
    setBb(typed);
    const n = Number.parseFloat(typed);
    put({ bb: Number.isFinite(n) ? n : null });
  };
  return (
    <>
      <SaleCounts counts={now} paper={now.paper} bb={bb} onCounts={put} onPaper={(paper) => put({ paper })} onBb={typeBb} only={kind === 'new' ? undefined : 'bb'} />
      {kind === 'new' ? <DraftDate value={sale.draft_on} ready={draftReady} onChange={(draftOn) => work.save(null, () => editSale(sale, { draftOn }, ctx()))} /> : null}
      {asks ? <OttnButton on={ottn} word={word} onChange={(on) => (setPick(on), put({}, on))} /> : null}
      <MessageBox
        text={text}
        edited={text !== written}
        onEdit={(message) => work.save(null, () => editSale(sale, { message }, ctx()))}
        onStartOver={() => work.save(null, () => editSale(sale, { message: written }, ctx()))}
        empty="Nothing to say yet. Tap what they got."
      />
    </>
  );
}

