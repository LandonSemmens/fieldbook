import { memo } from 'react';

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
 * Recording: red dot + word + time + You (blue) / Them (amber) levels. Idle: grey dot, "Not recording".
 */
export const RecorderPill = memo(function RecorderPill({ state, layout }: { state: RecorderState; layout: 'desktop' | 'phone' }) {
  const phone = layout === 'phone';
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
