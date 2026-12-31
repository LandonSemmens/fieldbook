/** The Record button: this one call, and nothing else. It turns into the light and the way to stop. */
import { useState } from 'react';
import { Button } from '../components/Button';
import { useReview } from './desk';

export function RecordButton() {
  const { api, light, record, stop } = useReview();
  const [busy, setBusy] = useState(false);
  if (!api) return null;
  const on = light.recording;
  const press = async () => {
    setBusy(true);
    await (on ? stop() : record());
    setBusy(false);
  };
  return (
    <Button className={on ? 'fb-rec fb-rec--on' : 'fb-rec'} disabled={busy} onClick={() => void press()}>
      <span className="fb-rec__dot" aria-hidden="true" />
      {on ? (
        <span>
          Recording <span className="fb-mono">{light.elapsed ?? '00:00'}</span>. Stop
        </span>
      ) : busy ? (
        'Starting…'
      ) : (
        'Record'
      )}
    </Button>
  );
}
