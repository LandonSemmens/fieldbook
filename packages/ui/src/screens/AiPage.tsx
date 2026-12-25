/** Ask AI, connecting an AI app, and what AI changed, on one page. */
import { type ComponentProps, useState } from 'react';
import { Segments } from '../components/Segments';
import { AiChanges } from './AiChanges';
import { AskAi } from './AskAi';
import { ConnectAi } from './ConnectAi';

export function AiPage({ changes = false, ...p }: ComponentProps<typeof AskAi> & { /** Opens on what was changed. */ changes?: boolean }) {
  const [at, setAt] = useState<'ask' | 'connect' | 'changes'>(changes ? 'changes' : 'ask');
  return (
    <>
      <Segments
        label="Ask AI"
        value={at}
        onChange={setAt}
        options={[
          { id: 'ask', label: 'Ask' },
          { id: 'connect', label: 'Connect' },
          { id: 'changes', label: 'AI changes' },
        ]}
      />
      {/* Kept, not closed, so a half-typed request is still there when he comes back. */}
      <div hidden={at !== 'ask'} className="fb-aipage">
        <AskAi {...p} />
      </div>
      {at === 'connect' ? <ConnectAi bridge={p.bridge} practice={p.live.practice} /> : null}
      {at === 'changes' ? <AiChanges rows={p.data.ai_changes} now={p.now} live={p.live} /> : null}
    </>
  );
}
