import { memo, useContext } from 'react';
import { SyncPageContext, useSyncState } from '../online/context';
import { pillWords } from '../online/words';

export interface RecorderState {
  recording: boolean;
  /** 'mm:ss' */
  elapsed?: string;
  /** 0..1 input levels */
  you?: number;
  them?: number;
}

/**
 * The PC recorder's state (Call Review). On the phone it only mirrors the PC.
 * Recording: red dot + word + time + You (blue) / Them (amber) levels. Idle: grey dot, "Not recording" on the PC,
 * which is the one that records. The phone shows where his work is instead.
 */
export const RecorderPill = memo(function RecorderPill({ state, layout }: { state: RecorderState; layout: 'desktop' | 'phone' }) {
  const phone = layout === 'phone';
  const sync = useSyncState();
  // Nothing to say about recording, and something of his needs him: that comes first.
  if (!state.recording && (phone || sync?.is === 'problem')) return <SavedPill device={phone ? 'phone' : 'PC'} />;
  return (
    <span className={phone ? 'fb-pill fb-pill--phone' : 'fb-pill'} role="status">
      <span className={state.recording ? 'fb-pill__dot fb-pill__dot--on' : 'fb-pill__dot'} />
      <span className="fb-pill__state">{state.recording ? 'Recording' : 'Not recording'}</span>
      {state.recording && !phone ? (
        <>
          <span className="fb-pill__time">{state.elapsed ?? '00:00'}</span>
          <Level label="You" value={state.you ?? 0} color="var(--fb-blue)" />
          <Level label="Them" value={state.them ?? 0} color="var(--fb-amber)" />
        </>
      ) : null}
    </span>
  );
});

function Level({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <span className="fb-level">
      {label}
      <span className="fb-level__track">
        <span className="fb-level__fill" style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%`, background: color }} />
      </span>
    </span>
  );
}

const DOT = { saved: 'saved', syncing: 'busy', offline: 'hollow', problem: 'on' } as const;

/** Every other tab's pill: where his work is and what is still waiting. It opens the page that says more. */
export const SavedPill = memo(function SavedPill({ device }: { device: 'phone' | 'PC' }) {
  const s = useSyncState();
  const open = useContext(SyncPageContext);
  const look = device === 'phone' ? 'fb-pill fb-pill--phone' : 'fb-pill';
  const inside = (
    <>
      <span className={`fb-pill__dot fb-pill__dot--${s ? DOT[s.is] : 'hollow'}`} />
      <span className="fb-pill__state">{pillWords(s)}</span>
    </>
  );
  return open ? (
    <button type="button" className={`${look} fb-pill--button`} onClick={open} title="More about sync">
      {inside}
    </button>
  ) : (
    <span className={look}>{inside}</span>
  );
});
