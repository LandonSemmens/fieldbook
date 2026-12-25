import { buildMessage, templateFor } from '@fieldbook/core/messages';
import type { MessageTemplate } from '@fieldbook/core/schema';
import { useState } from 'react';
import { OttnButton, useOttn } from '../field/SaleEditor';
import { MessageBox, SaleCounts } from '../field/SalePieces';
import { useSettings } from '../settings';
import { OtherMessages } from './OtherMessages';

/**
 * The Closed message, written as he taps. The app only copies; he pastes it
 * into the group himself. After a visit in Field the same pieces fill
 * themselves in and are saved with the sale (field/SaleEditor.tsx).
 */
export function MessageMaker({ templates, now }: { templates: readonly MessageTemplate[]; now: Date }) {
  const [counts, setCounts] = useState({ adp: 1, dc: 1, wk: 0, refs: 5 });
  const [bb, setBb] = useState('13.15');
  const [paper, setPaper] = useState(false);
  const { settings } = useSettings();
  const { ottn, asks, word, setPick } = useOttn();
  const closedShown = !settings.outcomes.hidden.includes('closed');
  /** His edited version, until a count changes. */
  const [edited, setEdited] = useState<string | null>(null);
  const written = buildMessage({ outcome: 'closed', ...counts, paper, bb: Number.parseFloat(bb) || 0, ottn, words: { virt: settings.messages.virtWord, ottn: settings.messages.ottnWord } }, templateFor('closed', templates));
  const change = (fn: () => void) => (fn(), setEdited(null));

  return (
    <div className="fb-stack fb-mm">
      {closedShown ? (
        <div className="fb-stack fb-mm__closed">
          <SaleCounts counts={counts} paper={paper} bb={bb} onCounts={(p) => change(() => setCounts({ ...counts, ...p }))} onPaper={(p) => change(() => setPaper(p))} onBb={(v) => change(() => setBb(v))} />
          {asks ? <OttnButton on={ottn} word={word} onChange={(on) => change(() => setPick(on))} /> : null}
          <MessageBox text={edited ?? written} edited={edited !== null} onEdit={setEdited} onStartOver={() => setEdited(null)} />
        </div>
      ) : null}
      <div className="fb-stack fb-mm__other">
        <div className="fb-label">The other messages</div>
        <OtherMessages templates={templates} now={now} ottn={ottn} />
      </div>
    </div>
  );
}
