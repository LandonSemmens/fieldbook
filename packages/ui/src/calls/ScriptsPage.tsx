import type { Dispatch, SetStateAction } from 'react';
import { useCallback, useState } from 'react';
import { Segments } from '../components/Segments';
import type { AppData } from '../data';
import { MessageMaker } from '../screens/MessageMaker';
import { ScriptEditor } from './ScriptEditor';

type Part = 'calls' | 'messages';

/** Scripts and messages in one place: what to say on a call, and what gets copied into a text. */
export function ScriptsPage({
  data,
  now,
  update,
  layout,
}: {
  data: AppData;
  now: Date;
  update: Dispatch<SetStateAction<AppData>>;
  layout: 'desktop' | 'phone';
}) {
  const [part, setPart] = useState<Part>('calls');
  const book = { scripts: data.scripts, steps: data.script_steps };
  const setBook = useCallback(
    (b: { scripts: AppData['scripts']; steps: AppData['script_steps'] }) => update((d) => ({ ...d, scripts: b.scripts, script_steps: b.steps })),
    [update],
  );
  return (
    <div className="fb-stack">
      <Segments
        label="Scripts or messages"
        value={part}
        onChange={setPart}
        options={[
          { id: 'calls', label: 'Call scripts' },
          { id: 'messages', label: 'Messages' },
        ]}
      />
      {part === 'calls' ? (
        <ScriptEditor book={book} onChange={setBook} now={now} ownerId={data.ownerId} layout={layout} />
      ) : (
        <MessageMaker templates={data.message_templates} now={now} />
      )}
    </div>
  );
}
