/** The logo: a field notebook with a dark spine, a white label and a red band. The icon files are drawn by design/logo/make.mjs. */
import { useId } from 'react';

export function Logo({ size = 34 }: { size?: number }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" role="img" aria-label="Fieldbook" style={{ flex: '0 0 auto' }}>
      <clipPath id={id}>
        <rect width="512" height="512" rx="112" />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <rect width="512" height="512" fill="var(--fb-logo-cover)" />
        <rect width="104" height="512" fill="var(--fb-logo-spine)" />
        <rect x="372" width="44" height="512" fill="var(--fb-logo-band)" />
        <rect x="156" y="136" width="164" height="150" rx="20" fill="var(--fb-logo-label)" />
        <rect x="184" y="176" width="108" height="20" rx="10" fill="var(--fb-logo-spine)" />
        <rect x="184" y="222" width="70" height="20" rx="10" fill="var(--fb-logo-spine)" />
      </g>
    </svg>
  );
}
