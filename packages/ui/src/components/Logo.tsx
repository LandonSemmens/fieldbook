/** The ruled-square logo: three blue rules and a red margin line. */
export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 22 22" role="img" aria-label="Fieldbook" style={{ flex: '0 0 auto' }}>
      <rect x="1.5" y="1.5" width="19" height="19" rx="3" fill="none" stroke="var(--fb-ink)" strokeWidth="1.6" />
      <path d="M5 8h12M5 12h12M5 16h8" stroke="var(--fb-blue)" strokeWidth="1.6" />
      <path d="M8 1.5v19" stroke="var(--fb-red)" strokeWidth="1.2" />
    </svg>
  );
}
